const assert = require('node:assert/strict');
const { withTable } = require('./harness.cjs');

withTable(async ({ host, joinAs, aboard, shot, step }) => {
  const names = ['Ann', 'Bob', 'Cat', 'Dan'];
  const pages = await Promise.all(names.map((n) => joinAs(n)));
  await Promise.all(pages.map(aboard));
  await host.locator('#stage [data-v="flood"]').click();
  await host.getByRole('button', { name: 'Play Flood the Lock' }).click();
  await host.locator('.intro h1').waitFor();
  await shot(host, 'flood-rules');
  await host.locator('#skip').click(); // the introduction

  // Everyone peeks at their role.
  let mimic;
  for (const page of pages) {
    const card = page.getByRole('button', { name: 'Hold to see your role' });
    await card.waitFor();
    assert(await page.getByRole('button', { name: 'Ready' }).isDisabled());
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.getByText(/You are (crew|a mimic)/).waitFor();
    if (await page.getByText('You are a mimic').count()) mimic = page;
    await page.mouse.up();
    await card.waitFor();
  }
  assert(mimic);
  await shot(host, 'intro');
  await shot(pages[0], 'phone-intro');
  for (const page of pages) await page.getByRole('button', { name: 'Ready' }).click();
  step('roles are dealt and hidden until held');

  const mimicName = names[pages.indexOf(mimic)];
  const crew = pages.filter((p) => p !== mimic);
  const crewName = names[pages.indexOf(crew[0])];

  async function round(room, answer, { tamper = false } = {}) {
    await host.getByText('is choosing a test').waitFor();
    const name = (await host.getByRole('heading', { level: 1 }).innerText()).split(' ')[1];
    const captain = pages[names.indexOf(name)];
    await captain.getByRole('button', { name: room }).click();
    await captain.getByRole('button', { name: mimicName, exact: true }).click();
    await captain.getByRole('button', { name: crewName, exact: true }).click();
    await shot(captain, `phone-pick`);
    await captain.getByRole('button', { name: 'Start the test' }).click();
    await mimic.getByText('Swap whose prompt?').waitFor();
    await crew[0].getByText('Who do you suspect?').waitFor();
    if (tamper) {
      await mimic.getByRole('button', { name: crewName, exact: true }).click();
      await crew[1].getByRole('button', { name: mimicName }).click();
      await shot(mimic, 'phone-tamper');
      await shot(crew[1], 'phone-suspect');
    }
    const prompts = [];
    for (const page of [mimic, crew[0]]) {
      await page.getByTestId('prompt').waitFor({ timeout: 15000 });
      prompts.push(await page.getByTestId('prompt').innerText());
      await answer(page);
      await shot(page, `phone-${room.split(' ')[0]}`);
      await page.getByRole('button', { name: 'Send' }).click();
    }
    await host.getByText("Whose answer doesn't fit?").waitFor({ timeout: 25000 });
    await shot(host, `discuss-${room.split(' ')[0]}`);
    return { captain, prompts, shown: await host.getByRole('heading', { level: 1 }).innerText() };
  }

  const draw = async (page) => {
    const box = await page.getByTestId('pad').boundingBox();
    const at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
    await page.mouse.move(...at(0.2, 0.7));
    await page.mouse.down();
    for (let i = 1; i <= 30; i++) await page.mouse.move(...at(0.2 + i * 0.02, 0.7 - Math.sin(i / 5) * 0.4));
    await page.mouse.up();
  };
  const first = await round('Sketch Bay', draw);
  assert.equal(first.shown, first.prompts[1]);
  assert.notEqual(first.prompts[0], first.prompts[1]);
  assert.equal(await host.locator('.answers path').count(), 2);
  await first.captain.getByRole('button', { name: 'End discussion' }).click();
  step('a drawing round: mimic and crew get different prompts');

  const second = await round('Comms', (page) => page.getByLabel('Your answer').fill('A very suspicious sandwich'), { tamper: true });
  assert.equal(second.prompts[0], second.prompts[1]);
  assert.notEqual(second.shown, second.prompts[1]);
  step('tampering gives a crew member the wrong prompt');

  await host.getByRole('button', { name: 'Pause' }).click();
  await crew[1].locator('body.paused').waitFor();
  const frozen = await host.getByTestId('oxygen').innerText();
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await host.getByTestId('oxygen').innerText(), frozen);
  await host.getByRole('button', { name: 'Resume' }).click();
  await host.reload();
  await host.getByText('A very suspicious sandwich').first().waitFor({ timeout: 30000 });
  step('pausing holds the oxygen, and a host refresh keeps the round');

  await crew[1].getByRole('button', { name: 'Pull the lever' }).click();
  await crew[1].getByRole('button', { name: mimicName }).click();
  await shot(crew[1], 'phone-accuse');
  await crew[1].getByRole('button', { name: 'Pull the lever' }).click();
  await mimic.getByText('is accusing you').waitFor();
  await crew[0].getByRole('button', { name: 'Yes, flood it' }).waitFor();
  await shot(host, 'vote');
  await shot(crew[0], 'phone-vote');
  for (const page of [crew[0], crew[2]]) await page.getByRole('button', { name: 'Yes, flood it' }).click();
  await host.getByText('The crew survive!').waitFor();
  await crew[0].getByText('You win!').waitFor();
  await mimic.getByText('You lose').waitFor();
  await shot(host, 'over');
  step('a unanimous, correct accusation wins the game');

  await host.locator('#skip').click();
  await host.locator('.podium').waitFor();
  assert.equal(await host.locator('.podium b', { hasText: '1000' }).count(), 3);
  await shot(host, 'flood-podium');
  await host.locator('#skip').click();
  await aboard(pages[0]);
  assert.equal(await host.locator('#where').innerText(), '');
  step('the crew take the points and everyone returns to the lobby');
});
