// Real browsers, real WebRTC, local signalling server. Needs Playwright (npm i -g playwright).
// Set SHOTS=<folder> to save screenshots.
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');

const APP = 'http://127.0.0.1:5199/';
const PEER_PORT = '9199';
const children = [];

function run(bin, args, env = {}) {
  const child = spawn(process.execPath, [bin, ...args], { env: { ...process.env, ...env }, stdio: 'ignore' });
  children.push(child);
  return child;
}
async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error(`${url} never came up`);
}
const startPeerServer = async () => {
  const child = run('node_modules/peer/dist/bin/peerjs.js', ['--host', '127.0.0.1', '--port', PEER_PORT, '--path', '/']);
  await waitFor(`http://127.0.0.1:${PEER_PORT}/`);
  return child;
};
const step = (text) => console.log(`ok - ${text}`);

(async () => {
  let peerServer = await startPeerServer();
  run('node_modules/vite/bin/vite.js', ['--port', '5199', '--strictPort', '--host', '127.0.0.1'], {
    VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: PEER_PORT, VITE_PEER_SECURE: 'false',
  });
  await waitFor(APP);
  const browser = await chromium.launch();
  const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

  const host = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errors = [];
  host.on('pageerror', (e) => errors.push(e));
  await host.goto(APP);
  await host.getByText('Host a game').click();
  const code = await host.getByTestId('code').innerText();
  const startButton = host.getByRole('button', { name: 'Start game' });
  const away = host.locator('.players .away');

  async function joinAs(name, { typed = false, roomCode = code } = {}) {
    const page = await (await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined })).newPage();
    page.on('pageerror', (e) => errors.push(e));
    await page.goto(typed ? APP : `${APP}?room=${roomCode}`);
    if (typed) await page.getByLabel('Room code').fill(roomCode.toLowerCase());
    await page.getByLabel('Your name').fill(name);
    if (name === 'Ann') await shot(page, 'join');
    await page.getByRole('button', { name: 'Join' }).click();
    return page;
  }
  const aboard = (page) => page.getByText("You're aboard").waitFor();

  const ann = await joinAs('Ann', { typed: true });
  await aboard(ann);
  const bob = await joinAs('Bob');
  await aboard(bob);
  const cat = await joinAs('Cat');
  await aboard(cat);
  assert(await startButton.isDisabled());
  step('phones join by typed code and by link');

  const copycat = await joinAs('bob');
  await copycat.getByText('already has that name').waitFor();
  const lost = await joinAs('Lost', { roomCode: code === 'BBBB' ? 'CCCC' : 'BBBB' });
  await lost.getByText("Can't find that room").waitFor();
  step('duplicate names and wrong codes explain themselves');

  await copycat.getByLabel('Your name').fill('Dan');
  await copycat.getByRole('button', { name: 'Join' }).click();
  await aboard(copycat);
  const dan = copycat;
  await shot(host, 'lobby');
  await shot(ann, 'phone');

  await dan.getByRole('button', { name: 'Leave' }).click();
  await host.locator('.players li').nth(3).waitFor({ state: 'detached' });
  await dan.getByLabel('Room code').fill(code);
  await dan.getByRole('button', { name: 'Join' }).click();
  await aboard(dan);
  step('a player can leave and come back');

  await startButton.click();
  await ann.getByText('The hatch is sealed').waitFor();
  const late = await joinAs('Late');
  await late.getByText('already started').waitFor();
  step('game starts and new players are refused');

  await ann.reload();
  await ann.getByText('The hatch is sealed').waitFor();
  assert.equal(await host.locator('.players li').count(), 4);
  step('a refreshed phone gets its seat back mid-game');

  const url = bob.url();
  await bob.goto('about:blank');
  await away.waitFor({ timeout: 15000 });
  await shot(host, 'away');
  await bob.goto(url);
  await bob.getByText('The hatch is sealed').waitFor();
  await away.waitFor({ state: 'detached' });
  step('a phone that vanished is shown as away, then rejoins');

  await host.reload();
  await host.getByText('The hatch is sealed').waitFor();
  await host.waitForFunction(() => document.querySelectorAll('.players li:not(.away)').length === 4, null, { timeout: 40000 });
  step('a refreshed host keeps the room and every phone reconnects by itself');

  // Same ID and token held by a dead connection, as after a Wi-Fi drop.
  const { peerToken } = await host.evaluate(() => JSON.parse(sessionStorage.getItem('mattbox:host')));
  await host.goto('about:blank');
  const stale = new WebSocket(`ws://127.0.0.1:${PEER_PORT}/peerjs?key=peerjs&id=mattbox-v1-${code}&token=${peerToken}`);
  await new Promise((resolve, reject) => { stale.onmessage = resolve; stale.onerror = reject; });
  await host.goto(APP);
  await host.getByText('The hatch is sealed').waitFor();
  await host.waitForFunction(() => document.querySelectorAll('.players li:not(.away)').length === 4, null, { timeout: 40000 });
  stale.close();
  step('the host recovers when the server still holds its old connection');

  peerServer.kill('SIGKILL'); // a polite stop waits for open sockets
  await host.getByText("Can't reach the connection server").waitFor();
  await new Promise((r) => setTimeout(r, 9000));
  assert.equal(await away.count(), 0);
  peerServer = await startPeerServer();
  await host.getByText("Can't reach the connection server").waitFor({ state: 'detached', timeout: 20000 });
  await cat.reload();
  await cat.getByText('The hatch is sealed').waitFor();
  step('losing the signalling server does not end the game, and rejoining works after');

  await host.getByRole('button', { name: 'Back to lobby' }).click();
  await host.getByRole('button', { name: 'Remove Dan' }).click();
  await dan.getByText('no longer in that room').waitFor();
  step('the host can remove a player');

  host.on('dialog', (d) => d.accept());
  await host.getByRole('button', { name: 'End room' }).click();
  await ann.getByText('no longer in that room').waitFor();
  assert.deepEqual(errors, []);
  step('ending the room tells everyone');
  await browser.close();
})()
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => { children.forEach((c) => c.kill('SIGKILL')); process.exit(); });
