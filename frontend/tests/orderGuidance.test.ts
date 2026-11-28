import test from 'node:test';
import assert from 'node:assert/strict';
import { orderGuidance, workflowFaq } from '../src/orderGuidance.ts';

const order = { status: 'workerOnTheWay' as const, priceStatus: 'proposed' as const, initiatorId: 'client', executorId: 'worker' };
const client = { id: 'client', roles: ['User'], roleName: 'User' };
const worker = { id: 'worker', roles: ['Worker'], roleName: 'Worker' };

test('подсказки соответствуют владельцу, назначению и согласованию цены', () => {
  assert.match(orderGuidance(order, client)!, /Проверьте сумму/);
  assert.match(orderGuidance(order, worker)!, /Дождитесь решения/);
  assert.match(orderGuidance({ ...order, priceStatus: 'none' }, client)!, /Дождитесь предложения/);
  assert.match(orderGuidance({ ...order, priceStatus: 'rejected' }, client)!, /уточнённого предложения/);
  assert.match(orderGuidance({ ...order, priceStatus: 'none' }, worker)!, /Укажите полную стоимость/);
  assert.match(orderGuidance({ ...order, priceStatus: 'accepted' }, worker)!, /отметьте начало/);
  assert.equal(orderGuidance(order, { ...worker, id: 'other-worker' }), undefined);
  assert.equal(orderGuidance(order, { ...client, id: 'other-client' }), undefined);
  assert.equal(orderGuidance(order, { ...worker, roles: ['Dispatcher'] }), undefined);
});

test('возврат требует нового отчёта, завершённая работа доступна для просмотра', () => {
  assert.match(orderGuidance({ ...order, status: 'rework' }, worker)!, /замечание клиента/);
  assert.match(orderGuidance({ ...order, status: 'rework' }, client)!, /повторной проверки/);
  assert.match(orderGuidance({ ...order, status: 'completed' }, client)!, /Работа принята/);
  assert.equal(orderGuidance({ ...order, status: 'cancelled' }, worker), undefined);
  assert.equal(orderGuidance({ ...order, status: 'workFinished' }, worker), undefined);
  assert.equal(new Set(workflowFaq.map(item => item.question)).size, workflowFaq.length);
});
