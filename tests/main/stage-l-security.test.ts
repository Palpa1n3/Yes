/* Stage L: bypass attempts against the real phone companion server. */
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RemoteServer } from '../../src/main/services/remote-server';

const status = () => ({
  name: 'Alton',
  pc: { cpu: 1, memPct: 1, cpuTemp: 1, uptimeHours: 1 },
  playing: null,
  gaming: null,
  agent: { state: 'idle', task: '', last: '', question: null },
  notices: [],
  approvals: [],
  history: [],
});

let srv: RemoteServer | null = null;
afterEach(() => srv?.stop());

async function start() {
  const dir = mkdtempSync(join(tmpdir(), 'arc-l-'));
  const route = vi.fn(async () => ({ json: { ok: true } }));
  srv = new RemoteServer({
    status,
    message: vi.fn(async () => 'hi'),
    emergencyStop: vi.fn(),
    agentAnswer: vi.fn(),
    approve: vi.fn(),
    uploadDir: () => join(dir, 'up'),
    file: join(dir, 'paired.json'),
    route,
    pingOrigin: () => 'https://good.example',
  } as never);
  await srv.start(0);
  const base = `http://127.0.0.1:${srv.port()}`;
  const code = srv.pairingCode();
  const { token } = (await (
    await fetch(`${base}/api/pair`, { method: 'POST', body: JSON.stringify({ code }) })
  ).json()) as { token: string };
  return { base, dir, token, route, code };
}

/** Every /api path the server and the phone routes handle, read from their source. */
function allPaths(): string[] {
  const root = join(__dirname, '..', '..', 'src', 'main');
  const out = new Set<string>();
  const server = readFileSync(join(root, 'services', 'remote-server.ts'), 'utf8');
  for (const m of server.matchAll(/pathname === '(\/api\/[a-z0-9/_-]+)'/g)) out.add(m[1] as string);
  const api = readFileSync(join(root, 'ipc', 'remote-api.ts'), 'utf8');
  for (const m of api.matchAll(/\ba === '([a-z0-9-]+)'/g)) out.add(`/api/${m[1]}`);
  for (const m of api.matchAll(/'(\/api\/[a-z0-9/_-]+)'/g)) out.add(m[1] as string);
  return [...out];
}

describe('Stage L: security and bypass attempts', () => {
  it('finds the API routes to attack (so the checks below cover them all)', () => {
    expect(allPaths().length).toBeGreaterThan(25);
  });

  it('refuses every API route without a pairing token, whatever the method', async () => {
    const { base } = await start();
    const open = new Set(['/api/pair', '/api/ping']);
    for (const p of allPaths().filter((x) => !open.has(x)))
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        const r = await fetch(`${base}${p}`, {
          method,
          ...(method === 'GET' ? {} : { body: '{}' }),
        });
        expect([p, method, r.status]).toEqual([p, method, 401]);
      }
  });

  it('refuses tokens that are wrong in any way', async () => {
    const { base, dir, token } = await start();
    const stored = JSON.parse(readFileSync(join(dir, 'paired.json'), 'utf8')) as string[];
    const hdrs: Array<Record<string, string>> = [
      { authorization: `Bearer ${'0'.repeat(64)}` },
      { authorization: `Bearer ${token.toUpperCase()}` },
      { authorization: `bearer ${token}` },
      { authorization: `Bearer ${token}x` },
      { authorization: `Basic ${token}` },
      { authorization: token },
      { authorization: `Bearer ${stored[0]}` }, // what the file holds: only a hash, no use
      { 'x-token': token },
      { cookie: `token=${token}` },
    ];
    for (const h of hdrs)
      expect([
        JSON.stringify(h).slice(0, 40),
        (await fetch(`${base}/api/status`, { headers: h })).status,
      ]).toEqual([JSON.stringify(h).slice(0, 40), 401]);
    // A token in the address is ignored too.
    expect((await fetch(`${base}/api/status?token=${token}`)).status).toBe(401);
    // And the real one still works.
    expect(
      (await fetch(`${base}/api/status`, { headers: { authorization: `Bearer ${token}` } })).status,
    ).toBe(200);
  });

  it('keeps no usable secret on disk', async () => {
    const { dir, token } = await start();
    for (const f of readdirSync(dir))
      if (f.endsWith('.json')) expect(readFileSync(join(dir, f), 'utf8')).not.toContain(token);
  });

  it('does not let path tricks reach files or other routes', async () => {
    const { base } = await start();
    for (const p of [
      '/../../etc/passwd',
      '/%2e%2e/%2e%2e/windows/win.ini',
      '/api/../package.json',
      '/api/%2e%2e/package.json',
      '/.env',
      '/api/upload/../../x',
      '//evil.example/x',
    ]) {
      const r = await fetch(`${base}${p}`);
      expect([p, [401, 404].includes(r.status) || r.status === 200]).toEqual([p, true]);
      if (r.status === 200) expect(await r.text()).not.toMatch(/root:|\[fonts\]|"name": "arc"/);
    }
  });

  it('survives oversized and broken bodies', async () => {
    const { base } = await start();
    // Too big: the connection is dropped (or answered with an error), never accepted.
    const big = await fetch(`${base}/api/pair`, { method: 'POST', body: 'x'.repeat(50_000) }).catch(
      () => null,
    );
    expect(big === null || [400, 401, 413].includes(big.status)).toBe(true);
    const junk = await fetch(`${base}/api/pair`, { method: 'POST', body: '{not json' });
    expect([400, 401].includes(junk.status)).toBe(true);
    expect((await fetch(`${base}/api/ping`)).status).toBe(200); // still up
  });

  it('uses a code once, and locks pairing after repeated wrong guesses', async () => {
    const { base, code } = await start();
    const again = await fetch(`${base}/api/pair`, {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    expect(again.status).toBe(401); // that code was used up
    const wrong = srv?.pairingCode() === '999999' ? '000000' : '999999';
    for (let i = 0; i < 12; i++)
      await fetch(`${base}/api/pair`, { method: 'POST', body: JSON.stringify({ code: wrong }) });
    const right = await fetch(`${base}/api/pair`, {
      method: 'POST',
      body: JSON.stringify({ code: srv?.pairingCode() }),
    });
    expect(right.status).toBe(401); // locked until the PC makes a new code
    srv?.newCode();
    const fresh = await fetch(`${base}/api/pair`, {
      method: 'POST',
      body: JSON.stringify({ code: srv?.pairingCode() }),
    });
    expect(fresh.status).toBe(200);
  });

  it('only opens CORS to the phone app’s own origin', async () => {
    const { base, token } = await start();
    const evil = await fetch(`${base}/api/status`, {
      headers: { origin: 'https://evil.example', authorization: `Bearer ${token}` },
    });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    const pre = await fetch(`${base}/api/status`, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' },
    });
    expect(pre.status).toBe(403);
    const good = await fetch(`${base}/api/ping`, { headers: { origin: 'https://good.example' } });
    expect(good.headers.get('access-control-allow-origin')).toBe('https://good.example');
  });

  it('cannot save an upload outside its folder', async () => {
    const { base, dir, token } = await start();
    for (const name of [
      '../../escape.txt',
      '..\\..\\escape2.txt',
      'a/../../escape3.txt',
      'run.bat',
    ]) {
      const r = await fetch(`${base}/api/upload`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'x-file-name': encodeURIComponent(name) },
        body: 'x',
      });
      expect(r.status).toBe(200);
    }
    const up = readdirSync(join(dir, 'up'));
    expect(up.every((f) => !/^\.\./.test(f))).toBe(true);
    expect(readdirSync(dir).filter((f) => /escape/.test(f))).toEqual([]);
    expect(up.some((f) => /\.bat$/i.test(f))).toBe(false); // made harmless
  });
});
