import { expect, type Locator, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const DEMO = {
  client: 'Клиент',
  worker1: 'Исполнитель №1',
  worker2: 'Исполнитель №2',
  dispatcher: 'Диспетчер',
  admin: 'Администратор',
  superadmin: 'Суперадминистратор',
} as const;

export const REPORT_PHOTO = fileURLToPath(new URL('../fixtures/report.png', import.meta.url));

export function unique(prefix: string) {
  return `${prefix} ${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export async function closeOpenDialogs(page: Page) {
  for (let i = 0; i < 5; i++) {
    if (!(await page.locator('dialog[open]').count())) return;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  await expect(page.locator('dialog[open]')).toHaveCount(0);
}

async function chooseDemoAccount(page: Page, label: string) {
  const current = page.getByText(`ДЕМО · ${label}`, { exact: true });
  if (await current.isVisible().catch(() => false)) return;

  const loginHeading = page.getByRole('heading', { name: 'Быстрый вход для показа' });
  if (await loginHeading.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: label, exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Сменить аккаунт' }).click();
    const dialog = page.getByRole('dialog', { name: 'Демонстрационные аккаунты' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: label, exact: true }).click();
  }
  await expect(current).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toBeVisible();
}

export async function loginDemo(page: Page, label: string) {
  await page.goto('/');
  await chooseDemoAccount(page, label);
}

export async function switchDemo(page: Page, label: string) {
  await closeOpenDialogs(page);
  await chooseDemoAccount(page, label);
}

export async function logout(page: Page) {
  await closeOpenDialogs(page);
  await page.getByRole('button', { name: 'Выйти' }).click();
  // After a password form the auth screen can keep the register tab selected.
  await expect(
    page.getByRole('heading', { name: 'С возвращением' })
      .or(page.getByRole('heading', { name: 'Создать аккаунт' })),
  ).toBeVisible();
}

export async function loginWithPassword(page: Page, email: string, password: string) {
  await page.goto('/');
  if (await page.getByRole('navigation', { name: 'Основная навигация' }).isVisible().catch(() => false))
    await logout(page);
  await page.getByLabel('Почта', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
}

export async function expectNotice(page: Page, text: string) {
  await expect(page.locator('p.success')).toHaveText(text, { timeout: 20_000 });
}

export async function expectStatus(card: Locator, text: string) {
  await expect(card.locator('.badge').first()).toHaveText(text, { timeout: 20_000 });
}

export async function createOrder(page: Page, title: string, comment: string) {
  await closeOpenDialogs(page);
  await page.getByRole('button', { name: 'Создать заявку', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Новая заявка' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Короткое название').fill(title);
  await dialog.getByLabel('Описание').fill(comment);
  await dialog.getByRole('button', { name: 'Создать заявку' }).click();
  const card = page.getByRole('dialog', { name: title });
  await expect(card).toBeVisible({ timeout: 20_000 });
  return card;
}

export async function findAndOpenOrder(page: Page, title: string) {
  const search = page.getByLabel('Поиск по заявкам');
  await expect(search).toBeVisible();
  await search.fill(title);
  const row = page.locator('.order-row').filter({ hasText: title });
  await expect(row).toHaveCount(1, { timeout: 25_000 });
  await row.click();
  const card = page.getByRole('dialog', { name: title });
  await expect(card).toBeVisible();
  return card;
}

export async function fillReport(card: Locator, summary: string, photo = false) {
  await card.getByLabel('Что было сделано?').fill(summary);
  for (const label of [
    'Работа выполнена в полном объёме',
    'Результат проверен вместе с клиентом',
    'Рабочее место убрано',
  ]) {
    await card.getByRole('checkbox', { name: label }).check();
  }
  if (photo) {
    await card.locator('input[type=file]').setInputFiles(REPORT_PHOTO);
    await expect(card.locator('.photo-grid.editable img')).toHaveCount(1);
  }
}

export async function findOrderFromApi(page: Page, title: string) {
  const response = await page.request.get(
    `/api/order/page?page=1&pageSize=20&scope=all&search=${encodeURIComponent(title)}&quality=false`,
  );
  expect(response.ok()).toBeTruthy();
  const data = (await response.json()) as { items: { id: string; title: string; updated: string; status: string }[] };
  const order = data.items.find((item) => item.title === title);
  expect(order, `Заявка «${title}» должна быть доступна через API`).toBeTruthy();
  return order!;
}
