import { test, expect } from '@playwright/test';
import {
  DEMO,
  expectNotice,
  findAndOpenOrder,
  loginDemo,
  switchDemo,
} from '../support/helpers';

test.describe('Демо-вход и разграничение ролей', () => {
  test('анонимный посетитель видит вход и быстрый демо-вход', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'С возвращением' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Быстрый вход для показа' })).toBeVisible();
    for (const label of Object.values(DEMO)) {
      await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Нет аккаунта? Зарегистрироваться' })).toBeVisible();
  });

  test('клиент видит свои заявки и согласовывает стоимость', async ({ page }) => {
    await loginDemo(page, DEMO.client);
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await expect(nav.getByRole('button', { name: 'Заявки' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toHaveCount(0);

    const card = await findAndOpenOrder(page, 'ДЕМО · Цена ждёт решения клиента');
    await expect(card.getByText('Ожидает решения клиента', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: /Согласовать/ })).toBeVisible();

    await card.getByRole('button', { name: /Согласовать/ }).click();

    await expectNotice(page, 'Стоимость согласована.');
    await expect(card.getByText('Согласована клиентом', { exact: true })).toBeVisible();
    await expect(card.getByRole('region', { name: 'История действий' })).toContainText(
      'Клиент согласовал стоимость',
    );
  });

  test('переключение демо-аккаунтов меняет доступные разделы', async ({ page }) => {
    await loginDemo(page, DEMO.client);
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toHaveCount(0);

    await switchDemo(page, DEMO.worker1);
    await expect(nav.getByRole('button', { name: 'Мой слот' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Контроль качества' })).toHaveCount(0);

    await switchDemo(page, DEMO.dispatcher);
    await expect(nav.getByRole('button', { name: 'Специалисты' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Контроль качества' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toHaveCount(0);

    await switchDemo(page, DEMO.superadmin);
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Центр управления заявками' })).toBeVisible();
    await expect(page.locator('.admin-queue')).toHaveCount(4);

    await switchDemo(page, DEMO.client);
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Мой слот' })).toHaveCount(0);
  });
});
