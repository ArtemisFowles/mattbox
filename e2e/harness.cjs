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
    const file = join(folder, path === '/' ? 'index.html' : path);
    try {
      const body = await readFile(file);
      res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(port, '127.0.0.1');
}

async function withTable(test) {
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
  const watch = (page) => page.on('pageerror', (e) => errors.push(e));

  try {
    const peerServer = await startPeerServer();
    serve(dist, Number(appPort));
    await waitFor(app);
    browser = await chromium.launch();

    const host = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    watch(host);
    await host.goto(app);
    await host.getByText('Host a game').click();
    const code = await host.getByTestId('code').innerText();

    const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
    const joinAs = async (name, { typed = false, roomCode = code } = {}) => {
      const page = await (await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined })).newPage();
      watch(page);
      await page.goto(typed ? app : `${app}?room=${roomCode}`);
      if (typed) await page.getByLabel('Room code').fill(roomCode.toLowerCase());
      await page.getByLabel('Your name').fill(name);
      await page.getByRole('button', { name: 'Join' }).click();
      return page;
    };
    const aboard = (page) => page.getByText("You're aboard").waitFor();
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
