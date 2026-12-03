// HTTP for the renderer, made from the main process: no CORS, no Origin header, redirects
// not followed (so the bearer token never travels to another host). Plain Node, no Electron,
// so the contract tests run the very same code (tests/contract).
//
// Node's fetch, not Electron's net.fetch: net.fetch goes through Chromium, which adds
// Sec-Fetch-Site, and the server then refuses the session-cookie write that mints the
// API token at sign-in (403 bad_origin).

/** One request; the whole body comes back as text. */
async function request(env) {
  const r = await fetch(env.url, {
    method: env.method,
    headers: env.headers,
    body: env.body ?? undefined,
    redirect: 'manual',
  });
  const headers = {};
  r.headers.forEach((v, k) => (headers[k] = v));
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) headers['set-cookie'] = sc.join('\n');
  return { status: r.status, headers, body: await r.text() };
}

/**
 * A response that keeps coming (the server's live channel, text/event-stream): `send` gets
 * {type:'open', status}, then {type:'text', text} as it arrives, and finally {type:'end', error?}.
 * Returns close().
 */
function stream(env, send) {
  const ac = new AbortController();
  void (async () => {
    try {
      const r = await fetch(env.url, {
        method: env.method,
        headers: env.headers,
        body: env.body ?? undefined,
        redirect: 'manual',
        signal: ac.signal,
      });
      send({ type: 'open', status: r.status });
      if (r.status === 200 && r.body) {
        const dec = new TextDecoder();
        for await (const chunk of r.body) send({ type: 'text', text: dec.decode(chunk, { stream: true }) });
      } else ac.abort();
      send({ type: 'end' });
    } catch (err) {
      send({ type: 'end', error: String(err && err.message ? err.message : err) });
    }
  })();
  return () => ac.abort();
}

module.exports = { request, stream };
