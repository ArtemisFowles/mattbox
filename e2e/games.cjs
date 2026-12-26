const assert = require('node:assert/strict');
const { withTable } = require('./harness.cjs');

// Plays every Game Night game from start to podium at high speed, with phones that press everything.
withTable(async ({ host, joinAs, aboard, shot, step }) => {
  const first = await joinAs('Ann');
  await aboard(first);
  const phones = [first, ...(await Promise.all(['Bob', 'Cat'].map((n) => joinAs(n))))];
  await Promise.all(phones.map(aboard));
  await host.locator('#stage [data-v="short"]').click();

  for (const [i, page] of phones.entries()) {
    await page.evaluate((n) => {
      const words = ['cat', 'dog', 'fish'];
      setInterval(() => {
        if (document.querySelector('.v-lobby')) return;
        const input = document.querySelector('[data-draft]');
        const send = document.querySelector('form .btn[type=submit]');
        if (input && !send?.disabled) {
          input.value = input.inputMode === 'decimal' ? String(n * 7) : words[n] + Math.floor(Math.random() * 9);
          send.click();
        }
        const picks = document.querySelectorAll('.picks button');
        if (picks.length) picks[Math.floor(Math.random() * picks.length)].click();
        const peek = document.querySelector('.v-secret .peek');
        if (peek) { peek.onpointerdown(); document.querySelector('#ok').click(); }
        const svg = document.querySelector('.canvas svg');
        if (svg?.onpointerdown) {
          svg.setPointerCapture = () => {};
          const box = svg.getBoundingClientRect();
          const at = (x, y) => ({ pointerId: 1, clientX: box.left + x, clientY: box.top + y, preventDefault() {} });
          svg.onpointerdown(at(20 + n * 30, 20));
          for (let k = 1; k < 12; k++) svg.onpointermove(at(20 + n * 30 + k * 9, 20 + k * 6));
          svg.onpointerup(at(150, 90));
          const keep = document.querySelector('#keep');
          if (keep && !keep.disabled) keep.click();
        }
      }, 120);
    }, i);
  }

  for (const game of ['close-enough', 'fibber', 'odd-artist-out', 'zoomed-in', 'same-brain', 'doodle-guess']) {
    await host.locator(`#stage [data-v="${game}"]`).click();
    await host.locator('#go').click();
    await host.locator('#where', { hasText: ' of ' }).waitFor({ timeout: 20000 });
    await host.locator('.podium').waitFor({ timeout: 60000 });
    if (game === 'odd-artist-out') await shot(host, 'podium');
    await host.locator('.lobby').waitFor({ timeout: 20000 });
    assert.equal(await host.locator('#where').innerText(), '');
    step(`${game} plays through to the podium`);
  }
}, { query: '?speed=10' });
