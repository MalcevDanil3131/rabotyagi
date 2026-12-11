import { test, expect, type Page } from '@playwright/test';
import {
  DEMO,
  closeOpenDialogs,
  createOrder,
  expectNotice,
  expectStatus,
  findAndOpenOrder,
  loginDemo,
  switchDemo,
  unique,
} from '../support/helpers';

async function expectRowStatus(page: Page, title: string, status: string) {
  const row = page.locator('.order-row').filter({ hasText: title });
  await expect(row).toHaveCount(1, { timeout: 25_000 });
  await expect(row.locator('.badge').first()).toHaveText(status);
}

test.describe('Демонстрационные сценарии и работа диспетчера', () => {
  test('клиент видит учебные заявки на всех этапах', async ({ page }) => {
    test.setTimeout(240_000);
    await loginDemo(page, DEMO.client);

    for (const [title, status] of [
      ['ДЕМО · Новая заявка на модерации', 'На модерации'],
      ['ДЕМО · Цена согласована: можно начинать', 'В пути'],
      ['ДЕМО · Работа по согласованной цене', 'В работе'],
      ['ДЕМО · Клиенту: принять работу', 'Приёмка клиентом'],
      ['ДЕМО · Исправить замечания клиента', 'На доработке'],
      ['ДЕМО · Клиенту: вернуть работу на доработку', 'Приёмка клиентом'],
      ['ДЕМО · Работа принята клиентом', 'Закрыта'],
      ['ДЕМО · Клиент отменил заявку', 'Отменена'],
    ] as const) {
      await expectRowStatus(page, title, status);
    }

    let card = await findAndOpenOrder(page, 'ДЕМО · Работа принята клиентом');
    await expectStatus(card, 'Закрыта');
    await expect(card.getByRole('button', { name: 'Принять работу' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Отменить заявку' })).toHaveCount(0);
    await expect(card.locator('.photo-grid img')).toHaveCount(1);
    await expect(card.getByRole('region', { name: 'История действий' })).toContainText(
      'Клиент принял работу. Заявка завершена',
    );

    await closeOpenDialogs(page);
    card = await findAndOpenOrder(page, 'ДЕМО · Клиент отменил заявку');
    await expectStatus(card, 'Отменена');
    await expect(card.getByRole('button', { name: 'Отменить заявку' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Принять работу' })).toHaveCount(0);
    await expect(card.getByRole('region', { name: 'История действий' })).toContainText(
      'Учебная отмена: работа больше не нужна.',
    );

    await closeOpenDialogs(page);
    card = await findAndOpenOrder(page, 'ДЕМО · Исправить замечания клиента');
    await expectStatus(card, 'На доработке');
    await expect(card).toContainText('Замечание к отчёту: Добавьте понятное фото результата.');
    await expect(card.getByRole('button', { name: 'Принять работу' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Отменить заявку' })).toHaveCount(0);
  });

  test('исполнитель не может принять отчёт чужой заявки', async ({ page }) => {
    await loginDemo(page, DEMO.worker2);
    const card = await findAndOpenOrder(page, 'ДЕМО · Клиенту: принять работу');

    await expectStatus(card, 'Приёмка клиентом');
    await expect(
      card.getByText(
        'Отчёт ожидает решения клиента. Только владелец заявки может принять работу или вернуть её на доработку.',
      ),
    ).toBeVisible();
    await expect(card.getByRole('button', { name: 'Принять работу' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'На доработку' })).toHaveCount(0);
    await expect(card.locator('.photo-grid img')).toHaveCount(1);
  });

  test('диспетчер назначает и заменяет исполнителя', async ({ page }) => {
    test.setTimeout(240_000);
    const title = unique('E2E · диспетчер');

    await loginDemo(page, DEMO.client);
    let card = await createOrder(
      page,
      title,
      'Проверка назначения специалиста диспетчером и замены исполнителя с причиной.',
    );
    await expectStatus(card, 'На модерации');

    await switchDemo(page, DEMO.admin);
    card = await findAndOpenOrder(page, title);
    await card.getByRole('button', { name: 'Опубликовать' }).click();
    await expectNotice(page, 'Заявка опубликована.');
    await expectStatus(card, 'Доступна');

    await switchDemo(page, DEMO.dispatcher);
    card = await findAndOpenOrder(page, title);
    const assign = card.getByLabel('Назначить специалиста с открытым слотом');
    await expect(assign).toBeVisible();
    await assign.selectOption({ label: 'Исполнитель №2 Демо' });
    await card.getByRole('button', { name: 'Назначить', exact: true }).click();
    await expectNotice(page, 'Специалист назначен.');
    await expectStatus(card, 'В пути');
    await expect(card).toContainText('Исполнитель №2 Демо');

    await card.getByRole('button', { name: 'Заменить исполнителя' }).click();
    const reassign = card.locator('form').filter({ hasText: 'Причина замены' });
    await expect(reassign).toBeVisible();
    await reassign
      .getByLabel('Новый исполнитель')
      .selectOption({ label: 'Исполнитель №1 Демо' });
    await reassign
      .getByLabel('Причина замены')
      .fill('Клиент перенёс время, передаём заявку свободному специалисту.');
    await reassign.getByRole('button', { name: 'Подтвердить замену' }).click();
    await expectNotice(page, 'Исполнитель заменён. Заявка возвращена в статус «В пути».');
    await expectStatus(card, 'В пути');
    await expect(card).toContainText('Исполнитель №1 Демо');
    await expect(card.getByRole('region', { name: 'История действий' })).toContainText(
      'Клиент перенёс время, передаём заявку свободному специалисту.',
    );
  });

  test('исполнитель открывает и закрывает рабочий слот', async ({ page }) => {
    await loginDemo(page, DEMO.worker1);
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await nav.getByRole('button', { name: 'Мой слот' }).click();
    await expect(page.getByRole('heading', { name: 'Мой рабочий слот' })).toBeVisible();
    await expect(page.locator('.slot-panel')).toContainText('Принимаю заявки до');

    await page.getByRole('button', { name: 'Настроить слот' }).click();
    let slot = page.getByRole('dialog', { name: 'Мой рабочий слот' });
    await expect(slot).toBeVisible();
    await slot.getByRole('button', { name: '2 ч', exact: true }).click();
    await slot.getByRole('button', { name: 'Открыть на 2 ч' }).click();
    await expectNotice(page, 'Слот открыт.');
    await expect(page.locator('.slot-panel')).toContainText('Принимаю заявки до');

    await page.getByRole('button', { name: 'Настроить слот' }).click();
    slot = page.getByRole('dialog', { name: 'Мой рабочий слот' });
    await slot.getByRole('button', { name: 'Закрыть слот' }).click();
    await expectNotice(page, 'Слот закрыт.');
    await expect(page.locator('.slot-panel')).toContainText('Слот закрыт');
    await expect(page.getByRole('button', { name: 'Открыть слот' })).toBeVisible();

    await page.getByRole('button', { name: 'Настроить слот' }).click();
    slot = page.getByRole('dialog', { name: 'Мой рабочий слот' });
    await slot.getByRole('button', { name: '4 ч', exact: true }).click();
    await slot.getByRole('button', { name: 'Открыть на 4 ч' }).click();
    await expectNotice(page, 'Слот открыт.');
    await expect(page.locator('.slot-panel')).toContainText('Принимаю заявки до');
  });
});
