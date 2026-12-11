import { test, expect } from '@playwright/test';
import {
  DEMO,
  REPORT_PHOTO,
  createOrder,
  expectNotice,
  expectStatus,
  fillReport,
  findAndOpenOrder,
  loginDemo,
  switchDemo,
  unique,
} from '../support/helpers';

test.describe('Полный жизненный цикл заявки', () => {
  test('публикация, цена, работа, фотоотчёт, доработка и приёмка', async ({ page }) => {
    test.setTimeout(300_000);
    const title = unique('E2E · цикл');
    const summary = 'Заменили смеситель и проверили соединения. Течей нет, результат показан клиенту.';
    const feedback = 'Добавьте, пожалуйста, фото крепления крупным планом.';

    await loginDemo(page, DEMO.client);
    let card = await createOrder(
      page,
      title,
      'Полный сценарий: замена смесителя, проверка герметичности и фотоотчёт.',
    );
    await expectStatus(card, 'На модерации');

    await switchDemo(page, DEMO.admin);
    card = await findAndOpenOrder(page, title);
    await card.getByRole('button', { name: 'Опубликовать' }).click();
    await expectNotice(page, 'Заявка опубликована.');
    await expectStatus(card, 'Доступна');

    await switchDemo(page, DEMO.worker1);
    card = await findAndOpenOrder(page, title);
    await expect(card.getByRole('button', { name: 'Взять заявку' })).toBeEnabled();
    await card.getByRole('button', { name: 'Взять заявку' }).click();
    await expectNotice(page, 'Заявка закреплена за вами.');
    await expectStatus(card, 'В пути');
    await expect(card).toContainText('Исполнитель №1 Демо');

    await card.getByLabel('Полная стоимость, ₽').fill('0');
    await card.getByLabel('Что входит в стоимость').fill('Работа и расходные материалы.');
    await card.getByRole('button', { name: 'Предложить стоимость' }).click();
    await expect(card.getByRole('alert')).toContainText('Укажите сумму');

    await card.getByLabel('Полная стоимость, ₽').fill('3300');
    await card.getByLabel('Что входит в стоимость').fill(
      'Замена смесителя, уплотнители и проверка герметичности. Дополнительных платежей нет.',
    );
    await card.getByRole('button', { name: 'Предложить стоимость' }).click();
    await expectNotice(page, 'Стоимость отправлена клиенту.');
    await expect(card.getByText('Ожидает решения клиента', { exact: true })).toBeVisible();

    await switchDemo(page, DEMO.client);
    card = await findAndOpenOrder(page, title);
    await expect(card.getByRole('button', { name: /Согласовать/ })).toBeVisible();
    await card.getByRole('button', { name: /Согласовать/ }).click();
    await expectNotice(page, 'Стоимость согласована.');
    await expect(card.getByText('Согласована клиентом', { exact: true })).toBeVisible();

    await card.getByLabel('Сообщение').fill('Проверьте, пожалуйста, крепление смесителя.');
    await card.getByRole('button', { name: 'Отправить' }).click();
    await expectNotice(page, 'Сообщение отправлено.');
    await expect(card.getByText('Проверьте, пожалуйста, крепление смесителя.')).toBeVisible();

    await switchDemo(page, DEMO.worker1);
    card = await findAndOpenOrder(page, title);
    const start = card.getByRole('button', { name: 'Я на месте · начать работу' });
    await expect(start).toBeEnabled();
    await start.click();
    await expectNotice(page, 'Работа начата.');
    await expectStatus(card, 'В работе');

    await card.getByRole('button', { name: 'Заполнить отчёт' }).click();
    let report = page.getByRole('dialog', { name: 'Отчёт о работе' });
    await expect(report).toBeVisible();
    await fillReport(report, summary);
    await report.getByRole('button', { name: 'Отправить клиенту' }).click();
    await expect(report.getByRole('alert')).toContainText('Добавьте хотя бы одну фотографию');

    await report.locator('input[type=file]').setInputFiles(REPORT_PHOTO);
    await expect(report.locator('.photo-grid.editable img')).toHaveCount(1);
    await report.getByRole('button', { name: 'Отправить клиенту' }).click();
    await expectNotice(page, 'Отчёт отправлен клиенту.');
    await expectStatus(card, 'Приёмка клиентом');

    await switchDemo(page, DEMO.client);
    card = await findAndOpenOrder(page, title);
    await expect(card.getByRole('region', { name: 'История действий' })).toContainText(
      'Отправлен фотоотчёт',
    );
    await expect(card.getByRole('button', { name: 'Принять работу' })).toBeVisible();
    await card.getByRole('button', { name: 'На доработку' }).click();
    await card.getByLabel('Что нужно исправить?').fill(feedback);
    await card.getByRole('button', { name: 'Вернуть на доработку' }).click();
    await expectNotice(page, 'Отчёт возвращён на доработку.');
    await expectStatus(card, 'На доработке');
    await expect(card).toContainText(`Замечание к отчёту: ${feedback}`);

    await switchDemo(page, DEMO.worker1);
    card = await findAndOpenOrder(page, title);
    await card.getByRole('button', { name: 'Заполнить отчёт' }).click();
    report = page.getByRole('dialog', { name: 'Отчёт о работе' });
    await expect(report.getByText(`Замечание клиента — ${feedback}`)).toBeVisible();
    await expect(report.locator('.photo-grid.editable img')).toHaveCount(1);
    await fillReport(report, `${summary} Добавлено фото крепления.`);
    await report.getByRole('button', { name: 'Отправить клиенту' }).click();
    await expectNotice(page, 'Отчёт отправлен клиенту.');
    await expectStatus(card, 'Приёмка клиентом');

    await switchDemo(page, DEMO.client);
    card = await findAndOpenOrder(page, title);
    await expect(card.getByRole('button', { name: 'Принять работу' })).toBeVisible();
    await card.getByRole('button', { name: 'Принять работу' }).click();
    await expectNotice(page, 'Работа принята. Заявка завершена.');
    await expectStatus(card, 'Закрыта');
    await expect(card.getByText('Работа принята клиентом. Отчёт, согласованная стоимость и история доступны в карточке.')).toBeVisible();
    await expect(card.getByRole('region', { name: 'История действий' })).toContainText(
      'Клиент принял работу. Заявка завершена',
    );
    await expect(card.getByRole('button', { name: 'Принять работу' })).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Отменить заявку' })).toHaveCount(0);
    await expect(card.locator('.photo-grid img')).toHaveCount(1);
  });
});
