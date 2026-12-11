const requestHeaderNames = ['accept', 'content-type', 'cookie', 'origin', 'sec-fetch-site'];
const responseHeaderNames = ['content-type', 'content-disposition', 'retry-after', 'x-content-type-options'];
const maxBodyBytes = 45 * 1024 * 1024;

function problem(status, error, retryAfter) {
  const headers = { 'Cache-Control': 'no-store' };
  if (retryAfter) headers['Retry-After'] = retryAfter;
  return Response.json({ error }, { status, headers });
}

export async function forwardApi(request, origin, key, fetchUpstream = fetch) {
  if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(origin ?? '') || !key || key.length < 32) {
    return problem(503, 'Сервер заявок ещё не подключён.');
  }

  const source = new URL(request.url);
  if (!source.pathname.startsWith('/api/')) return problem(404, 'Запрошенный раздел не найден.');
  if (Number(request.headers.get('content-length')) > maxBodyBytes) return problem(413, 'Превышен размер запроса.');

  const target = new URL(origin);
  target.pathname = source.pathname;
  target.search = source.search;
  const headers = new Headers({ 'X-Rabotyagi-Proxy-Key': key });
  for (const name of requestHeaderNames) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  try {
    const upstream = await fetchUpstream(target, {
      method: request.method,
      headers,
      ...(request.body ? { body: request.body, duplex: 'half' } : {}),
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(17_000)]),
    });
    const type = upstream.headers.get('content-type') ?? '';
    if (upstream.status >= 500 || (upstream.status >= 300 && upstream.status < 400)
      || type.startsWith('text/html')) {
      await upstream.body?.cancel();
      return problem(503, 'Сервер запускается или временно недоступен. Повторите попытку через минуту.', '60');
    }

    const responseHeaders = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    for (const name of responseHeaderNames) {
      const value = upstream.headers.get(name);
      if (value !== null) responseHeaders.set(name, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append('Set-Cookie', cookie);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return problem(503, 'Сервер запускается или временно недоступен. Повторите попытку через минуту.', '60');
  }
}
