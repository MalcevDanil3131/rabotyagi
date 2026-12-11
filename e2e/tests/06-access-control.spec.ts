import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { DEMO, loginDemo, unique } from '../support/helpers';

const SUPERADMIN_ID = 'd3000000-0000-0000-0000-000000000006';

type OrderRow = { id: string; title: string; status: string; updated: string };

async function findOrder(request: APIRequestContext, title: string) {
  const response = await request.get(
    `/api/order/page?page=1&pageSize=50&scope=all&quality=false&search=${encodeURIComponent(title)}`,
  );
  expect(response.ok(), `Поиск заявки «${title}» должен быть доступен`).toBeTruthy();
  const data = (await response.json()) as { items: OrderRow[] };
  const order = data.items.find((item) => item.title === title);
  expect(order, `Заявка «${title}» должна существовать`).toBeTruthy();
  return order!;
}

async function demoLogin(page: Page, key: string) {
  const response = await page.request.post(`/api/demo/login/${key}`, {
    headers: { 'X-Rabotyagi-Demo': '1' },
  });
  expect(response.ok(), `Демо-вход «${key}» должен работать`).toBeTruthy();
}

test.describe('Контроль доступа к API и чужим данным', () => {
  test('анонимные запросы получают 401', async ({ request }) => {
    for (const path of [
      '/api/account',
      '/api/user',
      '/api/order',
      '/api/order/page?page=1&pageSize=20&scope=all&quality=false',
      '/api/order/queues',
    ]) {
      const response = await request.get(path);
      expect(response.status(), `GET ${path}`).toBe(401);
    }

    const status = await request.patch('/api/order/status', {
      data: { orderId: '10000000-0000-0000-0000-000000000001', status: 'cancelled' },
    });
    expect(status.status()).toBe(401);
  });

  test('клиент не управляет пользователями и служебными очередями', async ({ page }) => {
    await loginDemo(page, DEMO.client);
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Контроль качества' })).toHaveCount(0);

    const users = await page.request.get('/api/user');
    expect(users.status()).toBe(403);

    const role = await page.request.put(`/api/user/${SUPERADMIN_ID}/role`, {
      data: { role: 'User' },
    });
    expect(role.status()).toBe(403);

    const queues = await page.request.get('/api/order/queues');
    expect(queues.status()).toBe(403);
  });

  test('чужой клиент не читает заявку и не отменяет её', async ({ page, request }) => {
    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const email = `e2e+isolation-${stamp}@example.com`;
    const password = 'IsoPass!2345';
    const title = unique('E2E · чужой клиент');

    const register = await request.post('/api/account/register', {
      data: {
        name: 'Второй',
        surname: 'Клиент',
        phoneNumber: '+7 900 555-44-33',
        email,
        password,
        isPersistent: false,
      },
    });
    expect(register.status()).toBe(200);

    const address = await request.post('/api/address', {
      data: {
        country: 'Россия',
        city: 'Екатеринбург',
        street: 'Изолированная',
        houseNumber: '9',
        apartmentNumber: '4',
        floorNumber: 2,
        intercomNumber: null,
      },
    });
    expect(address.ok()).toBeTruthy();

    const created = await request.post('/api/order', {
      data: {
        orderType: 'Other',
        title,
        comment: 'Заявка второго клиента для проверки изоляции данных между аккаунтами.',
        addressText: 'Екатеринбург, Изолированная, 9, кв. 4',
        scheduledAt: null,
      },
    });
    expect(created.status()).toBe(201);
    const order = (await created.json()) as OrderRow;

    const own = await request.get(`/api/order/${order.id}`);
    expect(own.status()).toBe(200);

    await demoLogin(page, 'client');
    const foreign = await page.request.get(`/api/order/${order.id}`);
    expect(foreign.status()).toBe(404);

    const history = await page.request.get(`/api/order/${order.id}/history`);
    expect(history.status()).toBe(404);

    const messages = await page.request.get(`/api/order/${order.id}/messages`);
    expect(messages.status()).toBe(404);

    const cancel = await page.request.patch('/api/order/status', {
      data: { orderId: order.id, status: 'cancelled' },
    });
    expect(cancel.status()).toBe(403);

    const stillThere = await request.get(`/api/order/${order.id}`);
    expect(stillThere.status()).toBe(200);
    expect(((await stillThere.json()) as OrderRow).status).toBe('created');
  });

  test('исполнитель не видит чужие и немодерированные заявки', async ({ page }) => {
    await demoLogin(page, 'client');
    const created = await findOrder(page.request, 'ДЕМО · Новая заявка на модерации');
    const foreignWork = await findOrder(page.request, 'ДЕМО · Клиенту: принять работу');
    const published = await findOrder(page.request, 'ДЕМО · Взять заявку и предложить цену');

    await demoLogin(page, 'worker1');

    for (const id of [created.id, foreignWork.id]) {
      const order = await page.request.get(`/api/order/${id}`);
      expect(order.status(), `Чужая заявка ${id}`).toBe(404);
      const history = await page.request.get(`/api/order/${id}/history`);
      expect(history.status(), `История чужой заявки ${id}`).toBe(404);
      const messages = await page.request.get(`/api/order/${id}/messages`);
      expect(messages.status(), `Обсуждение чужой заявки ${id}`).toBe(404);
    }

    const publishedOrder = await page.request.get(`/api/order/${published.id}`);
    expect(publishedOrder.status()).toBe(200);
    const review = await page.request.post(`/api/order/${foreignWork.id}/review`, {
      data: { approved: true, expectedUpdated: foreignWork.updated },
    });
    expect(review.status()).toBe(404);

    const visibleReview = await page.request.post(`/api/order/${published.id}/review`, {
      data: { approved: true, expectedUpdated: published.updated },
    });
    expect(visibleReview.status()).toBe(403);
  });
});
