import { test, expect } from '@playwright/test';
import {
  DEMO,
  createOrder,
  expectNotice,
  expectStatus,
  findAndOpenOrder,
  loginDemo,
  switchDemo,
  unique,
} from '../support/helpers';

test.describe('Модерация и отмена заявки', () => {
  test('клиент редактирует заявку, администратор отклоняет, клиент отменяет свою', async ({ page }) => {
    const title = unique('E2E · модерация');
    const cancelledTitle = unique('E2E · отмена');

    await loginDemo(page, DEMO.client);
    let card = await createOrder(
      page,
      title,
      'Проверка редактирования описания до публикации и решения администратора.',
    );
    await expectStatus(card, 'На модерации');

    await card.getByRole('button', { name: 'Редактировать описание' }).click();
    await card.getByLabel('Описание').fill(
      'Обновлённое описание: заменить смеситель и проверить крепление под раковиной.',
    );
    await card.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expectNotice(page, 'Описание изменено.');
    await expect(card.getByText('Обновлённое описание')).toBeVisible();

    await switchDemo(page, DEMO.admin);
    card = await findAndOpenOrder(page, title);
    await card.getByRole('button', { name: 'Отклонить', exact: true }).click();
    await expectNotice(page, 'Заявка отклонена.');
    await expectStatus(card, 'Отменена');
    await expect(card.getByRole('button', { name: 'Отменить заявку' })).toHaveCount(0);

    await switchDemo(page, DEMO.client);
    card = await createOrder(
      page,
      cancelledTitle,
      'Проверка отмены клиентом до начала работ и до назначения специалиста.',
    );
    await expectStatus(card, 'На модерации');
    page.once('dialog', (dialog) => dialog.accept());
    await card.getByRole('button', { name: 'Отменить заявку' }).click();
    await expectNotice(page, 'Заявка отменена.');
    await expectStatus(card, 'Отменена');
  });
});
