// FigCraft without a window, over MCP: commands run in one session that may only touch `dir`.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { figcraftPath } from './config.mjs';
export async function mcp(dir) {
  const p = spawn(figcraftPath(), ['mcp', '--headless', '--automation-read-root', dir, '--automation-write-root', dir], { stdio: ['pipe', 'pipe', 'ignore'] });
  let id = 0;
  const w = new Map();
  createInterface({ input: p.stdout }).on('line', (l) => {
    const m = JSON.parse(l);
    if (w.has(m.id)) {
      w.get(m.id)(m);
      w.delete(m.id);
    }
  });
  const rpc = (method, params) =>
    new Promise((r) => {
      const i = ++id;
      w.set(i, r);
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n');
    });
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'opendoist', version: '1' } });
  p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const call = async (name, a = {}) => {
    const m = await rpc('tools/call', { name, arguments: a });
    const r = m.result;
    if (m.error || r.isError) throw new Error(name + ': ' + JSON.stringify(m.error ?? r.content).slice(0, 1500));
    const t = r.content.find((c) => c.type === 'text')?.text;
    try {
      return JSON.parse(t);
    } catch {
      return t;
    }
  };
  const cmd = (command, params = {}) => call('run_command', { command, params });
  return { rpc, call, cmd, kill: () => p.kill() };
}
