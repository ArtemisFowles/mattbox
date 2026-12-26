const assert = require('node:assert/strict');
const { withTable } = require('./harness.cjs');

withTable(async ({ app, peerPort, host, code, joinAs, aboard, shot, step, peerServer, startPeerServer }) => {
  const away = host.locator('.chip.off');
  const everyoneBack = () => host.waitForFunction(() => document.querySelectorAll('.chip:not(.off)').length === 3, null, { timeout: 40000 });

  const ann = await joinAs('Ann');
  await aboard(ann);
  const [bob, cat] = await Promise.all([joinAs('Bob'), joinAs('Cat')]);
  await Promise.all([aboard(bob), aboard(cat)]);
  await shot(host, 'lobby');
  await shot(ann, 'phone-lobby');
  step('phones join');

  const copycat = await joinAs('bob');
  await copycat.getByText('already has that name').waitFor();
  await host.getByRole('button', { name: 'Lock room' }).click();
  await copycat.getByLabel('Your name').fill('Dan');
  await copycat.getByRole('button', { name: 'Join' }).click();
  await copycat.getByText('This room is locked').waitFor();
  await host.getByRole('button', { name: 'Unlock room' }).click();
  await copycat.getByRole('button', { name: 'Join' }).click();
  await aboard(copycat);
  await host.getByRole('button', { name: 'Remove Dan' }).click();
  await copycat.getByText('no longer in this room').waitFor();
  step('taken names, locking and removing');

  await bob.getByRole('button', { name: 'Leave' }).click();
  await bob.getByText('no longer in this room').waitFor();
  await bob.getByRole('button', { name: 'Join' }).click();
  await aboard(bob);
  step('a player can leave and come back');

  // Same Brain, skipping the introduction.
  await host.locator('#stage [data-v="same-brain"]').click();
  await host.getByRole('button', { name: 'Play Same Brain' }).click();
  const skipTo = async (text) => {
    for (let i = 0; i < 30 && !(await host.locator('#where').innerText()).includes(text); i++) {
      await host.locator('#skip').click();
      await new Promise((r) => setTimeout(r, 150));
    }
    await host.locator('#where', { hasText: text }).waitFor();
  };
  await skipTo('question 1');
  for (const page of [ann, bob, cat]) {
    await page.getByLabel('Your answer').fill('zebra crossing');
    await page.getByRole('button', { name: 'Send' }).click();
  }
  await host.getByText('One giant brain!').waitFor({ timeout: 15000 });
  await host.locator('.chip b', { hasText: '600' }).first().waitFor();
  await skipTo('question 2');
  await ann.getByLabel('Your answer').waitFor();
  const question = await host.locator('.ask').innerText();
  step('a game scores and moves on');

  await host.getByRole('button', { name: 'Pause' }).click();
  await ann.locator('body.paused').waitFor();
  const frozen = await host.locator('#timer').innerText();
  await new Promise((r) => setTimeout(r, 2200));
  assert.equal(await host.locator('#timer').innerText(), frozen);
  await host.getByRole('button', { name: 'Resume' }).click();
  await ann.locator('body:not(.paused)').waitFor();
  step('pausing stops the timer');

  await ann.reload();
  await ann.getByLabel('Your answer').waitFor();
  const url = bob.url();
  await bob.goto('about:blank');
  await away.waitFor({ timeout: 15000 });
  await bob.goto(url);
  await bob.getByLabel('Your answer').waitFor();
  await away.waitFor({ state: 'detached' });
  step('phones that refresh or vanish get their seat back mid-game');

  await host.reload();
  await everyoneBack();
  await host.locator('#where', { hasText: 'question 2' }).waitFor();
  assert.equal(await host.locator('.ask').innerText(), question);
  assert.equal(await host.locator('.chip b', { hasText: '600' }).count(), 3);
  step('a refreshed TV carries on with the same question and scores');

  // Same ID and token held by a dead connection, as after a Wi-Fi drop.
  const { peerToken } = await host.evaluate(() => JSON.parse(sessionStorage.getItem('mb-room')));
  await host.goto('about:blank');
  const stale = new WebSocket(`ws://127.0.0.1:${peerPort}/peerjs?key=peerjs&id=mattbox-v2-${code}&token=${peerToken}`);
  await new Promise((resolve, reject) => { stale.onmessage = resolve; stale.onerror = reject; });
  await host.goto(`${app}#host`);
  await everyoneBack();
  stale.close();
  step('the TV recovers when the server still holds its old connection');

  const offline = host.getByText("Can't reach the connection server");
  peerServer.kill('SIGKILL'); // a polite stop waits for open sockets
  await offline.waitFor();
  await new Promise((r) => setTimeout(r, 11000));
  assert.equal(await away.count(), 0);
  await startPeerServer();
  await offline.waitFor({ state: 'hidden', timeout: 20000 });
  await cat.reload();
  await cat.getByLabel('Your answer').waitFor({ timeout: 20000 });
  step('losing the connection server does not end the game');

  await host.getByRole('button', { name: 'End game' }).click();
  await aboard(ann);
  host.on('dialog', (d) => d.accept());
  await host.getByRole('button', { name: 'Close room' }).click();
  await ann.getByText('The room has closed').waitFor();
  const lost = await joinAs('Lost', { roomCode: code === 'BBBB' ? 'CCCC' : 'BBBB' });
  await lost.getByText("There's no room called").waitFor({ timeout: 40000 });
  step('closing the room, and wrong codes, explain themselves');
});
