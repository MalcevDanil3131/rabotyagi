import assert from 'node:assert/strict';
import test from 'node:test';
import { forwardApi } from './proxy.mjs';

const origin = 'https://rabotyagi-test.onrender.com';
const key = 'fixture-proxy-key-32-characters-minimum';
const site = 'https://rabotyagi.appwrite.network';

test('preserves session cookie and business errors without trusting supplied proxy headers', async () => {
  const request = new Request(`${site}/api/order?page=2`, {
    headers: { Cookie: 'existing=session', 'X-Rabotyagi-Proxy-Key': 'foreign', 'X-Forwarded-For': '203.0.113.1' },
  });
  const response = await forwardApi(request, origin, key, async (url, options) => {
    assert.equal(url.href, `${origin}/api/order?page=2`);
    assert.equal(options.headers.get('Cookie'), 'existing=session');
    assert.equal(options.headers.get('X-Rabotyagi-Proxy-Key'), key);
    assert.equal(options.headers.has('X-Forwarded-For'), false);
    const headers = new Headers({ 'Retry-After': '60' });
    headers.append('Set-Cookie', 'first=a; Secure; HttpOnly; SameSite=Lax');
    headers.append('Set-Cookie', 'second=b; Secure; HttpOnly; SameSite=Lax');
    return new Response('limited', { status: 429, headers });
  });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '60');
  assert.equal(response.headers.getSetCookie().length, 2);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('photo multipart and binary photo response survive proxying', async () => {
  const sample = new Uint8Array([137, 80, 78, 71, 0, 255]);
  const form = new FormData();
  form.append('Photos', new Blob([sample], { type: 'image/png' }), 'fixture.png');
  const request = new Request(`${site}/api/order/fixture/report`, { method: 'POST', body: form, headers: { Origin: site } });
  const response = await forwardApi(request, origin, key, async (url, options) => {
    const passed = new Request(url, options);
    assert.equal(passed.headers.get('Origin'), site);
    assert.deepEqual(new Uint8Array(await (await passed.formData()).get('Photos').arrayBuffer()), sample);
    return new Response(sample, { headers: { 'Content-Type': 'image/png' } });
  });
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), sample);
});

test('cold starts return retryable errors without replaying writes', async () => {
  let calls = 0;
  const response = await forwardApi(new Request(`${site}/api/account/login`, { method: 'POST', body: '{}' }), origin, key, async () => {
    calls++;
    return new Response('<html>Starting…</html>', { headers: { 'Content-Type': 'text/html' } });
  });
  assert.equal(calls, 1);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Retry-After'), '60');
});
