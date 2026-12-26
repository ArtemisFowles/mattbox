const assert = require('node:assert/strict');
const { withTable } = require('./harness.cjs');

withTable(async ({ app, peerPort, host, code, joinAs, aboard, shot, step, peerServer, startPeerServer }) => {
  const startButton = host.getByRole('button', { name: 'Start game' });
  const away = host.locator('.players .away');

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
  await ann.getByText('Hold to see your role').waitFor();
  const late = await joinAs('Late');
  await late.getByText('already started').waitFor();
  step('game starts and new players are refused');

  await ann.reload();
  await ann.getByText('Hold to see your role').waitFor();
  assert.equal(await host.locator('.players li').count(), 4);
  step('a refreshed phone gets its seat back mid-game');

  const url = bob.url();
  await bob.goto('about:blank');
  await away.waitFor({ timeout: 15000 });
  await shot(host, 'away');
  await bob.goto(url);
  await bob.getByText('Hold to see your role').waitFor();
  await away.waitFor({ state: 'detached' });
  step('a phone that vanished is shown as away, then rejoins');

  await host.reload();
  await host.getByRole('button', { name: 'Resume' }).waitFor();
  await host.waitForFunction(() => document.querySelectorAll('.players li:not(.away)').length === 4, null, { timeout: 40000 });
  step('a refreshed host keeps the room and every phone reconnects by itself');

  // Same ID and token held by a dead connection, as after a Wi-Fi drop.
  const { peerToken } = await host.evaluate(() => JSON.parse(sessionStorage.getItem('mattbox:host:2')));
  await host.goto('about:blank');
  const stale = new WebSocket(`ws://127.0.0.1:${peerPort}/peerjs?key=peerjs&id=mattbox-v1-${code}&token=${peerToken}`);
  await new Promise((resolve, reject) => { stale.onmessage = resolve; stale.onerror = reject; });
  await host.goto(app);
  await host.getByRole('button', { name: 'Resume' }).waitFor();
  await host.waitForFunction(() => document.querySelectorAll('.players li:not(.away)').length === 4, null, { timeout: 40000 });
  stale.close();
  step('the host recovers when the server still holds its old connection');

  host.on('dialog', (d) => d.accept());
  await host.getByRole('button', { name: 'Resume' }).click();
  await ann.getByText('Hold to see your role').waitFor();
  peerServer.kill('SIGKILL'); // a polite stop waits for open sockets
  await host.getByText("Can't reach the connection server").waitFor();
  await new Promise((r) => setTimeout(r, 9000));
  assert.equal(await away.count(), 0);
  await startPeerServer();
  await host.getByText("Can't reach the connection server").waitFor({ state: 'detached', timeout: 20000 });
  await cat.reload();
  await cat.getByText('Hold to see your role').waitFor();
  step('losing the signalling server does not end the game, and rejoining works after');

  await host.getByRole('button', { name: 'Lobby', exact: true }).click();
  await host.getByRole('button', { name: 'Remove Dan' }).click();
  await dan.getByText('no longer in that room').waitFor();
  step('the host can remove a player');

  await host.getByRole('button', { name: 'End room' }).click();
  await ann.getByText('no longer in that room').waitFor();
  step('ending the room tells everyone');
});
