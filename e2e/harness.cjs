const { spawn } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { extname, join } = require('node:path');
const { chromium, devices } = require('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

/** Serves the build that run.cjs made for this test. */
function serve(folder, port) {
  createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    const file = path === '/' ? 'index.html' : path;
    try {
      const body = await readFile(join(folder, file)).catch(() => readFile(join('public', file)));
      res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1');
}

async function withTable(test, { query = '' } = {}) {
  const { E2E_DIST: dist, E2E_APP_PORT: appPort, E2E_PEER_PORT: peerPort } = process.env;
  const app = `http://127.0.0.1:${appPort}/`;
  const children = [];
  const errors = [];
  let browser;

  const run = (bin, args) => {
    const child = spawn(process.execPath, [bin, ...args], { stdio: 'ignore' });
    children.push(child);
    return child;
  };
  const waitFor = async (url) => {
    for (let i = 0; i < 100; i++) {
      try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
    throw new Error(`${url} never came up`);
  };
  const startPeerServer = async () => {
    const child = run('node_modules/peer/dist/bin/peerjs.js', ['--host', '127.0.0.1', '--port', String(peerPort), '--path', '/']);
    await waitFor(`http://127.0.0.1:${peerPort}/`);
    return child;
  };

  try {
    const peerServer = await startPeerServer();
    serve(dist, Number(appPort));
    await waitFor(app);
    browser = await chromium.launch();

    // No voice: it is a 63 MB download, and nobody is listening.
    const open = async (options) => {
      const context = await browser.newContext(options);
      await context.addInitScript(() => { if (location.protocol === 'http:') localStorage.setItem('gn-voice', '"off"'); });
      await context.route(/\.onnx$|fonts\.googleapis/, (route) => route.abort());
      context.setDefaultTimeout(12_000);
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e));
      return page;
    };
    const host = await open({ viewport: { width: 1366, height: 768 } });
    await host.goto(`${app}${query}`);
    await host.getByRole('button', { name: 'Start a room' }).click();
    await host.locator('.qr svg').waitFor();
    const code = await host.locator('.roomcode').innerText();

    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    const joinAs = async (name, { roomCode = code } = {}) => {
      const page = await open({ ...devices['iPhone 13'], defaultBrowserType: undefined });
      await page.goto(`${app}?room=${roomCode}`);
      await page.getByLabel('Your name').fill(name);
      await page.getByRole('button', { name: 'Join' }).click();
      return page;
    };
    /** In the lobby: the first player gets the controls, everyone else gets a welcome. */
    const aboard = (page) => page.locator('.v-lobby').waitFor();
    const step = (text) => console.log(`ok - ${text}`);

    await test({ app, peerPort, host, code, joinAs, aboard, shot, step, peerServer, startPeerServer });
    if (errors.length) throw errors[0];
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    children.forEach((c) => c.kill('SIGKILL'));
    process.exit();
  }
}

module.exports = { withTable };
