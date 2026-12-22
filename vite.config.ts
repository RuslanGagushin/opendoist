import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Dev-only proxy so the browser build can talk to any OpenTodo server without CORS.
 * The client sends POST /__ot with a JSON envelope {url, method, headers, body};
 * the dev server performs the request from Node (no Origin header, like the native apps).
 */
function otProxy(): Plugin {
  return {
    name: 'opendoist-dev-proxy',
    configureServer(server) {
      // The same for a response that keeps coming (the live channel): piped through as it arrives.
      server.middlewares.use('/__ot_stream', async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const ac = new AbortController();
        res.on('close', () => ac.abort());
        try {
          const env = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const r = await fetch(env.url, { method: env.method, headers: env.headers, body: env.body ?? undefined, redirect: 'manual', signal: ac.signal });
          res.statusCode = r.status;
          res.setHeader('content-type', r.headers.get('content-type') ?? 'text/plain');
          res.setHeader('cache-control', 'no-cache');
          res.flushHeaders();
          if (r.status === 200 && r.body) for await (const c of r.body) res.write(c);
          res.end();
        } catch (e) {
          if (!res.headersSent) res.statusCode = 502;
          res.end();
        }
      });
      server.middlewares.use('/__ot', async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        try {
          const env = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const r = await fetch(env.url, {
            method: env.method,
            headers: env.headers,
            body: env.body ?? undefined,
            redirect: 'manual',
          });
          const headers: Record<string, string> = {};
          r.headers.forEach((v, k) => (headers[k] = v));
          const sc = r.headers.getSetCookie?.() ?? [];
          if (sc.length) headers['set-cookie'] = sc.join('\n');
          const text = await r.text();
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ status: r.status, headers, body: text }));
        } catch (e) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: String(e) }));
        }
      });
    },
  };
}

// Content-Security-Policy for packaged builds (dev needs Vite's inline preamble, so it is added at build time only).
function csp(): Plugin {
  return {
    name: 'opendoist-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; connect-src 'self' ipc: https: http:";
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), otProxy(), csp()],
  server: { port: 5180, watch: { ignored: ['**/release/**', '**/android/**', '**/dist/**', '**/src-tauri/**'] } },
});
