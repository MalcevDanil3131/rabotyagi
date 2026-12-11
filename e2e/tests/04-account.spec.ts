import { test, expect } from '@playwright/test';
import {
  DEMO,
  closeOpenDialogs,
  createOrder,
  expectNotice,
  expectStatus,
  loginDemo,
  loginWithPassword,
  logout,
  switchDemo,
  unique,
} from '../support/helpers';

test.describe('Аккаунт клиента и управление пользователями', () => {
  test('регистрация, адрес, заявка, смена пароля, роль и блокировка', async ({ page }) => {
    test.setTimeout(300_000);

    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const name = `Иван ${stamp}`;
    const surname = 'Проверкин';
    const email = `e2e+${stamp}@example.com`;
    const phone = '+7 900 123-45-67';
    const firstPassword = 'E2ePass!2345';
    const secondPassword = 'E2eNew!6789';
    const orderTitle = unique('E2E · аккаунт');

    await page.goto('/');
    await page.getByRole('button', { name: 'Нет аккаунта? Зарегистрироваться' }).click();
    await expect(page.getByRole('heading', { name: 'Создать аккаунт' })).toBeVisible();
    await page.getByLabel('Имя', { exact: true }).fill(name);
    await page.getByLabel('Фамилия', { exact: true }).fill(surname);
    await page.getByLabel('Телефон', { exact: true }).fill(phone);
    await page.getByLabel('Почта', { exact: true }).fill(email);
    await page.getByLabel('Пароль', { exact: true }).fill(firstPassword);
    await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click();

    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await expect(nav).toBeVisible({ timeout: 30_000 });
    await expect(nav.getByRole('button', { name: 'Пользователи' })).toHaveCount(0);
    await expect(page.getByText(`Здравствуйте, ${name}`, { exact: false })).toBeVisible();

    await nav.getByRole('button', { name: 'Настройки' }).click();
    await expect(page.getByRole('heading', { name: `${name} ${surname}` })).toBeVisible();
    await expect(page.getByText(email, { exact: false })).toBeVisible();
    await expect(page.getByText('Адрес пока не заполнен')).toBeVisible();

    await page.getByRole('button', { name: 'Изменить адрес' }).click();
    const address = page.getByRole('dialog', { name: 'Адрес для выезда' });
    await expect(address).toBeVisible();
    await address.getByLabel('Страна', { exact: true }).fill('Россия');
    await address.getByLabel('Город', { exact: true }).fill('Екатеринбург');
    await address.getByLabel('Улица', { exact: true }).fill('Тестовая');
    await address.getByLabel('Дом', { exact: true }).fill('7');
    await address.getByLabel('Квартира / офис', { exact: true }).fill('12');
    await address.getByLabel('Этаж', { exact: true }).fill('3');
    await address.getByLabel('Домофон', { exact: true }).fill('777');
    await address.getByRole('button', { name: 'Сохранить адрес' }).click();
    await expectNotice(page, 'Адрес сохранён.');
    await expect(page.getByText('Екатеринбург, Тестовая, 7, кв. 12')).toBeVisible();

    await nav.getByRole('button', { name: 'Заявки' }).click();
    let card = await createOrder(
      page,
      orderTitle,
      'Заявка зарегистрированного клиента: проверить работу нового аккаунта и адреса.',
    );
    await expectStatus(card, 'На модерации');
    await expect(card).toContainText('Екатеринбург, Тестовая, 7, кв. 12');

    await closeOpenDialogs(page);
    await nav.getByRole('button', { name: 'Настройки' }).click();
    await page.getByRole('button', { name: 'Сменить пароль' }).click();
    const passwordDialog = page.getByRole('dialog', { name: 'Изменить пароль' });
    await expect(passwordDialog).toBeVisible();
    await passwordDialog.getByLabel('Текущий пароль').fill(firstPassword);
    await passwordDialog.getByLabel('Новый пароль', { exact: true }).fill(secondPassword);
    await passwordDialog.getByLabel('Повторите новый пароль').fill(secondPassword);
    await passwordDialog.getByRole('button', { name: 'Изменить пароль' }).click();
    await expectNotice(page, 'Пароль изменён.');

    await logout(page);
    await loginWithPassword(page, email, secondPassword);
    await expect(nav).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(`Здравствуйте, ${name}`, { exact: false })).toBeVisible();

    await switchDemo(page, DEMO.superadmin);
    await nav.getByRole('button', { name: 'Пользователи' }).click();
    const users = page.locator('.users-list');
    const search = page.getByLabel('Поиск пользователей');
    await search.fill(email);
    await page.getByRole('button', { name: 'Найти', exact: true }).click();
    const row = users.locator('article').filter({ hasText: email });
    await expect(row).toHaveCount(1, { timeout: 20_000 });

    await row.getByLabel(`Роль ${name}`).selectOption('Worker');
    await expectNotice(page, 'Пользователь обновлён. Ему потребуется войти снова.');
    await expect(row.getByLabel(`Роль ${name}`)).toHaveValue('Worker');

    await row.getByRole('button', { name: 'Заблокировать' }).click();
    await expectNotice(page, 'Пользователь обновлён. Ему потребуется войти снова.');
    await expect(row.getByRole('button', { name: 'Разблокировать' })).toBeVisible();

    await logout(page);
    await loginWithPassword(page, email, secondPassword);
    await expect(page.getByRole('alert')).toContainText('Не удалось войти');

    await loginDemo(page, DEMO.superadmin);
    await nav.getByRole('button', { name: 'Пользователи' }).click();
    await page.getByLabel('Поиск пользователей').fill(email);
    await page.getByRole('button', { name: 'Найти', exact: true }).click();
    await expect(row).toHaveCount(1, { timeout: 20_000 });
    await row.getByRole('button', { name: 'Разблокировать' }).click();
    await expectNotice(page, 'Пользователь обновлён. Ему потребуется войти снова.');
    await expect(row.getByRole('button', { name: 'Заблокировать' })).toBeVisible();

    await logout(page);
    await loginWithPassword(page, email, secondPassword);
    await expect(nav).toBeVisible({ timeout: 30_000 });
    await expect(nav.getByRole('button', { name: 'Мой слот' })).toBeVisible();
    await nav.getByRole('button', { name: 'Настройки' }).click();
    await expect(page.locator('.profile-panel').getByText('Работяга', { exact: true })).toBeVisible();
    await expect(page.locator('.profile-panel').getByText(email, { exact: false })).toBeVisible();
  });
});
