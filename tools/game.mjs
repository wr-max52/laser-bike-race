// Opens the game in a headless browser for the bench and the shots. Starts a dev server
// of its own from this checkout on a free port, unless it is given a url. Playwright is
// expected to be installed on the machine; it is not a dependency of the game.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// `--name value` and bare `--flag` arguments.
export function args() {
  const out = {}, av = process.argv.slice(2);
  for (let i = 0; i < av.length; i++) {
    if (!av[i].startsWith('--')) continue;
    out[av[i].slice(2)] = av[i + 1] && !av[i + 1].startsWith('--') ? av[++i] : true;
  }
  return out;
}

async function serve(port) {
  const { createServer } = await import('vite');
  const server = await createServer({
    root: ROOT, logLevel: 'error',
    // Each checkout keeps its own cache, so several can be tested at once even when they
    // share one node_modules; and a file saved half-way must not reload the page.
    cacheDir: path.join(os.tmpdir(), 'lbr-vite-' + createHash('md5').update(ROOT).digest('hex').slice(0, 8)),
    server: { port, strictPort: false, hmr: false, watch: null, fs: { strict: false } },
  });
  await server.listen();
  return { url: `http://localhost:${server.httpServer.address().port}/`, close: () => server.close() };
}

export async function openGame({ url, port = 5300, width = 1280, height = 720 } = {}) {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { throw new Error('Playwright is not installed on this machine (npm i -g playwright, and set NODE_PATH).'); }
  const server = url ? { url, close: () => {} } : await serve(Number(port));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  // A fresh page with nothing saved, so every run starts the same.
  const page = async ({ store = {}, w = width, h = height, seed = 1, phone = false } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    const p = await ctx.newPage();
    p.setDefaultTimeout(180000);
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(({ store, seed }) => {
      for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
      let a = seed;
      Math.random = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
    }, { store, seed });
    await p.goto(server.url);
    await p.waitForFunction(() => window.__bench && window.__race && window.__race() && !document.getElementById('loading'));
    return p;
  };
  return { page, errors, url: server.url, close: async () => { await browser.close(); await server.close(); } };
}
