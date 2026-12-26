// The TV. It owns all game state; phones only show what it sends them.
import Peer from 'peerjs';
import { renderSVG } from 'uqr';
import { h, shuffle, sfx, store, wakeAudio, keepAwake, fmt } from './util.js';
import { createBot, readingTime, STUNTS, VOICES, confetti } from './bot.js';
import lines from './data/lines.js';
import closeEnough from './games/close-enough.js';
import doodleGuess from './games/doodle-guess.js';
import fibber from './games/fibber.js';
import oddArtist from './games/odd-artist.js';
import sameBrain from './games/same-brain.js';
import zoomedIn from './games/zoomed-in.js';
import flood from './games/flood/index.tsx';
import { hostPeerId, newCode, newToken, peerOptions } from './net.ts';
import { MAX, takeSeat } from './seats.js';

export const GAMES = [closeEnough, fibber, oddArtist, zoomedIn, sameBrain, doodleGuess, flood];
const LENGTHS = { short: 0.5, normal: 1, long: 1.75 };
const PACES = { quick: 0.7, normal: 1, relaxed: 1.6 };
const SPEED = Number(new URLSearchParams(location.search).get('speed')) || 1; // for testing
class Quit extends Error {}

export function startHost(app) {
  const saved = store.get('mb-room', null, sessionStorage);
  let code = saved?.code ?? newCode(), locked = saved?.locked ?? false;
  // Until a code has been ours once, a clash just means picking another. After that it must not change.
  let ours = !!saved;
  const peerToken = saved?.peerToken ?? newToken(); // gets us the same code back after a refresh
  const players = new Map((saved?.players ?? []).map(p => [p.pid, { score: 0, ...p, online: false, k: 0, view: null }]));
  const cfg = { game: 'close-enough', length: 'normal', pace: 'normal', ...store.get('gn-cfg', {}) };
  if (!GAMES.some(g => g.id === cfg.game)) cfg.game = GAMES[0].id;
  let greeted = false, lastChat = Date.now(), lastPoke = 0;
  let crash = '', peer, opening, playing = null, phase = null, paused = false, keySeq = Date.now(), netOk = false;

  document.documentElement.className = 'tv';
  app.innerHTML = h`<header><b class="brand">Game Night</b><small class="brand voicecredit">Voices: Jenny (Dioco), VCTK (CC BY 4.0)</small><span class="botslot"></span><span class="bubslot"></span><span id="where"></span><span id="timer" hidden></span>
    <span class="tools"><button id="pause" hidden>Pause</button><button id="skip" hidden>Skip</button><button id="quit" hidden>End game</button><button id="voice"></button><button id="full">Full screen</button><button id="lock"></button><button id="close">Close room</button></span></header>
    <p id="offline" hidden>Can't reach the connection server. Players already here can carry on, but nobody can join until it's back.</p>
    <main id="stage"></main><footer id="strip"></footer>`;
  const $ = id => document.getElementById(id);
  let voiceState = 'loading', voicePct = 0;
  const bot = createBot(app, (state, pct = 0) => { voiceState = state; voicePct = pct; showVoice(); }), bags = {}, introduced = new Set();
  // Works through every line before repeating one.
  const line = (key, fill = {}, list = lines[key]) => {
    if (!bags[key]?.length) bags[key] = shuffle(list);
    const original = bags[key].pop(), text = original.replace(/\{(\w+)\}/g, (_, k) => fill[k] ?? '');
    if (text !== original) bot.cameFrom(text, original);
    return text;
  };
  function showVoice() { $('voice').textContent = bot.voice === 'off' ? 'Voice: off' : bot.voice === 'gent' ? 'Voice: Gent' : voiceState === 'loading' ? `Voice: Jenny ${voicePct}%` : voiceState === 'failed' ? 'Voice: Jenny (recorded)' : 'Voice: Jenny'; }
  function setVoice(v) {
    bot.setVoice(v); showVoice();
    if (playing) return;
    lastChat = Date.now(); lobby(); if (v !== 'off') bot.say(line('hello'), { move: 'boing' });
  }
  function greet() { if (!playing && netOk) bot.say(line('hello'), { move: 'boing' }); }
  $('voice').onclick = () => setVoice(VOICES[(VOICES.indexOf(bot.voice) + 1) % VOICES.length]);
  showVoice();
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
  $('pause').onclick = () => control('pause');
  $('lock').onclick = () => { locked = !locked; save(); lobby(); };
  $('skip').onclick = () => control('skip');
  $('quit').onclick = () => control('quit');
  $('close').onclick = () => {
    if (!confirm('Close this room for everyone?')) return;
    ours = false; sessionStorage.removeItem('mb-room');
    online().forEach(p => refuse(p.conn, 'closed'));
    setTimeout(() => location.replace(location.pathname + location.search), 400);
  };
  addEventListener('pointerdown', wakeAudio); addEventListener('keydown', wakeAudio); addEventListener('click', wakeAudio);
  wakeAudio(); keepAwake();

  const save = () => ours && store.set('mb-room', {
    code, locked, peerToken, playing: playing && { game: playing.game, at: playing.at, data: playing.data, scores: playing.scores, over: playing.over },
    players: [...players.values()].map(({ pid, token, name, avatar, color, wins }) => ({ pid, token, name, avatar, color, wins })),
  }, sessionStorage);
  const online = () => [...players.values()].filter(p => p.online);
  const captain = () => online()[0];

  // ---------- Connections ----------
  function openPeer() {
    const mine = peer = new Peer(hostPeerId(code), { ...peerOptions(), token: peerToken });
    watchOpening();
    mine.on('open', () => { clearTimeout(opening); ours = true; if (!greeted) { greeted = true; setTimeout(greet, 600); } net(true); save(); if (!playing) lobby(); });
    mine.on('connection', accept);
    // Phones already connected stay connected; this only stops new ones finding us.
    mine.on('disconnected', () => { net(false); retry(); });
    mine.on('error', e => {
      if (e.type === 'unavailable-id') {
        if (!ours) code = newCode();
        mine.destroy(); retry(ours ? 1500 : 0);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        net(false); if (!playing) lobby();
        if (mine.destroyed) retry(3000);
      } else if (e.type === 'browser-incompatible') {
        $('stage').innerHTML = h`<div class="center"><h1>This browser can't host</h1><p>Try Chrome or Edge on a laptop plugged into the TV.</p></div>`;
      } else console.warn('peer', e.type, e.message);
    });
  }
  let again;
  function retry(ms = 2000) {
    clearTimeout(again);
    again = setTimeout(() => { if (peer.destroyed) openPeer(); else if (peer.disconnected) { watchOpening(); peer.reconnect(); } }, ms);
  }
  // If the server still holds our old, dead connection (say the Wi-Fi dropped), it takes the new one but
  // never says "open". Hanging up clears the old one, so the next try works.
  function watchOpening() {
    clearTimeout(opening);
    opening = setTimeout(() => { if (!peer.open && !peer.disconnected) peer.disconnect(); }, 5000);
  }
  function net(ok) { netOk = ok; $('offline').hidden = ok || !ours; }

  function accept(conn) {
    let p;
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') { p = hello(conn, m); return; }
      if (!p || p.conn !== conn) return;
      p.seen = Date.now();
      if (!p.online) { p.online = true; rosterChanged(); }
      if (m.t === 'ping') conn.send({ t: 'pong' });
      else if (m.t === 'poke') poke(p);
      else if (m.t === 'leave') { if (!playing) remove(p); }
      else if (m.t === 'ctl' && p === captain()) control(m.do, m.v);
      else if (m.t === 'in' && m.k === p.k && phase?.onInput) {
        if (paused) ctx.note(p, 'Paused. Try again in a moment.'); else phase.onInput(p, m.d ?? {});
      }
    });
    conn.on('close', () => { if (p?.conn === conn) drop(p); });
    conn.on('error', e => console.warn('conn', e));
  }

  // Says goodbye with a reason, then hangs up once it has had time to arrive.
  function refuse(conn, why) { try { conn?.send({ t: 'no', why }); } catch { /* gone */ } setTimeout(() => conn?.close(), 500); }

  function hello(conn, m) {
    const { p, isNew, no } = takeSeat(players, m, { playing: !!playing, locked });
    if (no) { refuse(conn, no); return; }
    if (p.conn?.open && p.conn !== conn) refuse(p.conn, 'replaced');
    Object.assign(p, { conn, online: true, seen: Date.now() });
    if (isNew) sfx.join();
    if (playing && !p.view) setView(p, { type: 'wait', emoji: '👋', title: "You're in!", sub: isNew ? 'You will join at the next round.' : 'Back in a moment.' });
    save(); rosterChanged(); send(p);
    if (isNew && !playing) { lastChat = Date.now(); bot.say(line('join', { name: p.name }), { mood: 'wow', move: 'wave' }); }
    return p;
  }
  function remove(p) {
    players.delete(p.pid); p.online = false;
    refuse(p.conn, 'removed');
    save(); rosterChanged();
  }
  function poke(p) {
    if (playing || Date.now() - lastPoke < 900) return;
    lastPoke = lastChat = Date.now(); bot.poke(p.name, line('poke', { name: p.name }));
  }
  // Idle nonsense in the lobby: written, not spoken, so it never nags.
  setInterval(() => {
    if (playing || !netOk || Date.now() - lastChat < 13000) return;
    lastChat = Date.now();
    bot.wear('', shuffle(['', '🦆', '🎩', '🍍', '🧇', '🫖', '🧦', '🌵'])[0]);
    bot.say(line('idle'), { mood: shuffle(['happy', 'smirk', 'wow'])[0], move: shuffle(['wobble', 'boing', 'dance', 'spin'])[0], aloud: false });
  }, 1000);
  function drop(p) { if (p.online) { p.online = false; rosterChanged(); } }
  setInterval(() => { for (const p of players.values()) if (p.online && Date.now() - p.seen > 10000) drop(p); }, 2000);

  let lastCaptain;
  function rosterChanged() {
    if (!playing) lobby(); else strip();
    if (captain() !== lastCaptain) { lastCaptain = captain(); online().forEach(send); }
    phase?.check();
  }

  function setView(p, view) { p.view = view; p.k = ++keySeq; send(p); }
  function send(p) {
    if (phase?.live) p.view = phase.live(p);
    if (!p.online || !p.conn?.open || !p.view) return;
    try {
      p.conn.send({ t: 'view', k: p.k, view: p.view, cap: p === captain(), playing: !!playing, paused,
        left: phase?.deadline ? Math.max(0, phase.deadline - phase.now()) : null,
        me: { name: p.name, avatar: p.avatar, color: p.color, score: p.score } });
    } catch (e) { console.warn('send', e); }
  }

  // ---------- Lobby ----------
  function lobby() {
    const url = `${location.origin}${location.pathname}?room=${code}`;
    const game = GAMES.find(g => g.id === cfg.game), here = online();
    const need = game.min - here.length;
    app.classList.remove('playing');
    $('where').textContent = crash; $('timer').hidden = true; $('pause').hidden = $('skip').hidden = $('quit').hidden = true; $('close').hidden = $('lock').hidden = false;
    $('lock').textContent = locked ? 'Unlock room' : 'Lock room';
    document.body.style.setProperty('--game', game.color);
    const seg = (key, options) => h`<div class="seg">${Object.keys(options).map(o => h`<button data-set="${key}" data-v="${o}" aria-pressed="${cfg[key] === o}">${o}</button>`)}</div>`;
    $('stage').innerHTML = h`<div class="lobby">
      <section class="card joinbox"><h2>${locked ? 'Room locked' : 'Scan to join'}</h2><div class="qr">${netOk ? null : h`<p>Connecting…</p>`}</div>
        <p>or go to <b>${location.host + location.pathname.replace(/index\.html$/, '')}</b> and type</p><div class="roomcode">${code}</div>${['localhost', '127.0.0.1'].includes(location.hostname) && h`<p>Phones can't use this address.</p>`}</section>
      <section class="choose"><div class="hostrow"><span class="botslot"></span><span class="bubslot"></span></div><div class="games">${GAMES.map(g => h`<button class="game" data-set="game" data-v="${g.id}" aria-pressed="${g.id === cfg.game}" style="--c:${g.color}"><b>${g.name}</b><span>${g.blurb}</span></button>`)}</div>
        <div class="opts"><label>Length ${seg('length', LENGTHS)}</label><label>Timers ${seg('pace', PACES)}</label></div>
        <button class="btn big" id="go" ${need > 0 ? 'disabled' : ''}>${need > 0 ? `${game.name} needs ${need} more ${need === 1 ? 'player' : 'players'}` : `Play ${game.name}`}</button>
      </section></div>`;
    if (netOk) $('stage').querySelector('.qr').innerHTML = renderSVG(url, { border: 2, ecc: 'M' });
    $('stage').querySelectorAll('[data-set]').forEach(b => b.onclick = () => control(b.dataset.set, b.dataset.v));
    $('go').onclick = () => control('start');
    bot.place();
    strip();
    const view = { type: 'lobby', cfg: { ...cfg, voice: bot.voice }, voices: VOICES, need, games: GAMES.map(({ id, name, blurb, color }) => ({ id, name, blurb, color })), lengths: Object.keys(LENGTHS), paces: Object.keys(PACES), captain: captain()?.name };
    here.forEach(p => { if (JSON.stringify(p.view) !== JSON.stringify(view)) setView(p, view); });
  }

  function control(action, value) {
    if (playing) {
      if (action === 'pause') { setPaused(!paused); return; }
      if (action === 'skip') { setPaused(false); bot.hush(); phase?.end('skip'); }
      if (action === 'quit') { playing.quit = true; setPaused(false); phase?.end('quit'); }
      return;
    }
    if (action === 'game' && GAMES.some(g => g.id === value)) cfg.game = value;
    else if (action === 'length' && value in LENGTHS) cfg.length = value;
    else if (action === 'pace' && value in PACES) cfg.pace = value;
    else if (action === 'voice' && VOICES.includes(value)) { setVoice(value); return; }
    else if (action === 'start') { play(); return; }
    else return;
    store.set('gn-cfg', cfg); lobby();
  }

  function setPaused(on) {
    if (on === paused) return;
    paused = on; document.body.classList.toggle('paused', on);
    $('pause').textContent = on ? 'Resume' : 'Pause';
    if (on) bot.hush();
    phase?.freeze(on);
    online().forEach(send);
  }

  function strip(done) {
    const has = done ?? phase?.done;
    $('strip').innerHTML = h`${[...players.values()].map(p => h`<div class="chip ${p.online ? '' : 'off'} ${has?.has(p.pid) ? 'done' : ''}" style="--c:${p.color}">
      <i>${p.avatar}</i><div><span>${p.name}</span><b>${playing ? fmt(p.score) : p.wins ? '🏆'.repeat(Math.min(p.wins, 5)) : ''}</b></div>${!playing && h`<button data-remove="${p.pid}" aria-label="Remove ${p.name}">×</button>`}</div>`)}`;
    $('strip').querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { const p = players.get(b.dataset.remove); if (p) remove(p); });
  }

  // ---------- What each game is given to work with ----------
  const ctx = {
    get players() { return online(); },
    all: players,
    stage(html) { $('stage').innerHTML = html; bot.place(); return $('stage'); },
    where(text) { $('where').textContent = text; },
    view: setView,
    views(fn) { online().forEach(p => setView(p, fn(p))); },
    note(p, text, good = false) { if (p.conn?.open) p.conn.send({ t: 'note', text, good }); },
    award(p, points) { p.score += points; strip(); },
    // Sends every phone its view again; for phases with live().
    refresh() { online().forEach(send); },
    // Real milliseconds per game millisecond, from the Timers setting.
    get pace() { return PACES[cfg.pace] / SPEED; },
    get length() { return LENGTHS[cfg.length]; },

    // ---- Surviving a refresh of this page ----
    // Whatever a game puts in ctx.data is still there if the page reloads and the game starts again.
    get data() { return playing.data; },
    set data(value) { playing.data = value; save(); },
    // The questions (or whatever make() returns) for this game: the same ones again after a refresh.
    deck(make) { ctx.data ??= make(); return ctx.data; },
    // Call at the start of each round. True means it was finished before the refresh, so skip it.
    done(round) {
      if (round < playing.at) return true;
      playing.at = round; playing.scores = [...players.values()].map(p => [p.pid, p.score]); save();
      return false;
    },
    rounds: base => Math.max(2, Math.round(base * LENGTHS[cfg.length])),

    // Claude chips in without holding up the game.
    quip(key, fill, opts) { bot.say(line(key, fill), opts); },
    read(text) { bot.say(text, { show: false }); },
    prepare: bot.prepare,
    // Claude talks and everyone waits for him (or skips him).
    async speak(text, opts) {
      let over = false;
      const wait = ctx.phase({ secs: readingTime(text) * 2, timer: false, timed: false, complete: () => over });
      bot.say(text, opts).then(() => { over = true; ctx.check(); });
      return wait;
    },
    // Once per game, halfway through, the host loses control of the show.
    async stunt(round, total) {
      if (round !== Math.floor(total / 2)) return;
      if (!bags.stunt?.length) bags.stunt = shuffle(STUNTS);
      const s = bags.stunt.pop();
      ctx.where('We interrupt this game…');
      ctx.views(() => ({ type: 'wait', emoji: '🙃', title: 'Oh no', sub: 'Claude is doing something silly on the TV.' }));
      ctx.stage(h`<div class="show"><h2>${s.say}</h2>${s.html(online())}</div>`);
      bot.away(true); sfx.silly();
      try { if (await ctx.speak(s.say, { show: false }) !== 'skip') await ctx.pause(2.5); } finally { bot.away(false); }
    },

    // Picks unseen items first, remembering across evenings on this TV.
    deal(name, items, count, id = x => x.id) {
      const seen = new Set(store.get('gn-seen-' + name, []));
      let fresh = items.filter(x => !seen.has(id(x)));
      let picked = shuffle(fresh).slice(0, count);
      if (picked.length < count) { seen.clear(); picked = [...picked, ...shuffle(items.filter(x => !picked.includes(x))).slice(0, count - picked.length)]; }
      picked.forEach(x => seen.add(id(x)));
      store.set('gn-seen-' + name, [...seen]);
      return picked;
    },

    // One timed step. Ends on time-up, skip, or when complete() says so. live(p) gives a phone's view
    // afresh every time it is sent, for games whose phones update without starting a new step.
    phase({ secs, onInput, complete, done, live, onPause, timer = true, timed = true }) {
      if (playing.quit) return Promise.reject(new Quit());
      const ms = secs * 1000 * (timed ? PACES[cfg.pace] : 1) / SPEED;
      return new Promise((resolve, reject) => {
        let stop, stoppedAt = 0, shown;
        const me = phase = {
          start: Date.now(), until: Date.now() + ms, done, onInput, live,
          get deadline() { return timer ? me.until : null; },
          // The time, except that it stands still while paused.
          now: () => stoppedAt || Date.now(),
          check() { if (!paused && complete?.()) me.end('done'); },
          freeze(on) {
            if (on) { stoppedAt = Date.now(); clearTimeout(stop); } else if (stoppedAt) {
              const gap = Date.now() - stoppedAt;
              me.start += gap; me.until += gap; stoppedAt = 0; countdown();
              me.check();
            }
            onPause?.(on);
          },
          end(why) {
            if (phase !== me) return;
            phase = null; clearInterval(tick); clearTimeout(stop); $('timer').hidden = true;
            why === 'quit' || playing.quit ? reject(new Quit()) : resolve(why);
          },
        };
        // Browsers can't wait longer than about 24 days, and fire at once if asked to.
        const countdown = () => { if (ms !== Infinity) stop = setTimeout(() => me.end('time'), me.until - Date.now()); };
        const paint = () => {
          const left = Math.max(0, Math.ceil((me.until - me.now()) / 1000));
          if (left === shown) return;
          shown = left; $('timer').hidden = false; $('timer').textContent = left; $('timer').classList.toggle('low', left <= 5);
          if (left <= 5 && left > 0) sfx.tick();
        };
        const tick = timer ? setInterval(paint, 200) : 0;
        if (timer) paint();
        countdown();
        if (paused) me.freeze(true);
        online().forEach(send); strip();
      });
    },
    check() { phase?.check(); },
    // How far through the current step we are, from 0 to 1.
    progress: () => phase ? Math.min(1, Math.max(0, (phase.now() - phase.start) / (phase.until - phase.start))) : 1,
    pause(secs) { return ctx.phase({ secs, timer: false, timed: false }); },

    // Ask people for one answer each. accept() returns {v} to take it or {err} to explain why not.
    async ask({ to = online(), secs, view, accept, after }) {
      const answers = new Map(), done = new Set();
      const take = (p, d) => {
        if (done.has(p.pid) || !to.includes(p)) return;
        const r = accept(p, d, answers);
        if (r.err) { ctx.note(p, r.err); return; }
        answers.set(p.pid, r.v); done.add(p.pid); sfx.lock();
        setView(p, after?.(p, r.v) ?? { type: 'wait', emoji: '✅', title: 'Got it!', sub: 'Waiting for the others…' });
        strip();
      };
      const complete = () => done.size > 0 && to.every(p => done.has(p.pid) || !p.online);
      to.forEach(p => setView(p, view(p)));
      const why = await ctx.phase({ secs, done, complete, onInput: (p, d) => { take(p, d); phase?.check(); } });
      if (why !== 'done') {
        // Time's up: collect whatever people had typed but not sent.
        to.forEach(p => { if (!done.has(p.pid) && p.conn?.open) p.conn.send({ t: 'flush', k: p.k }); });
        await ctx.phase({ secs: 0.8 * SPEED, timer: false, timed: false, done, complete, onInput: (p, d) => { take(p, d); phase?.check(); } });
      }
      return answers;
    },
  };

  // before: what was saved when this page was refreshed in the middle of a game.
  async function play(before) {
    const game = GAMES.find(g => g.id === (before?.game ?? cfg.game));
    if (!before && online().length < game.min) return;
    crash = ''; playing = { game: game.id, at: 0, data: null, scores: [], ...before };
    const scores = new Map(playing.scores);
    players.forEach(p => { p.score = scores.get(p.pid) ?? 0; });
    $('pause').hidden = $('skip').hidden = $('quit').hidden = false; $('close').hidden = $('lock').hidden = true;
    save();
    try {
      ctx.where(game.name);
      ctx.views(() => ({ type: 'wait', emoji: '📺', title: game.name, sub: 'Look at the TV for how to play.' }));
      app.classList.add('playing');
      if (before) await welcomeBack(game); else await intro(game);
      await game.run(ctx);
      await podium(game);
    } catch (e) {
      // A TV has no console, so the lobby shows what went wrong.
      if (!(e instanceof Quit)) { console.error(e); crash = `The game stopped. ${e} (Chrome ${navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? 'unknown'})`; }
    }
    setPaused(false);
    playing = null; phase = null; lastChat = Date.now(); bot.hush(); bot.away(false); bot.wear(); save(); lobby();
  }

  async function welcomeBack(game) {
    const missing = () => [...players.values()].filter(p => !p.online);
    ctx.stage(h`<div class="center"><h1 class="ask">Welcome back!</h1><p class="hint">Waiting for everyone's phones, then ${game.name} carries on. Press Skip to start without them.</p></div>`);
    bot.wear(game.id);
    await ctx.phase({ secs: 30, timed: false, complete: () => players.size > 0 && !missing().length });
  }

  async function intro(game) {
    if (!introduced.has(game.id)) bot.prepare(...game.how); bot.wear(game.id); sfx.reveal();
    ctx.stage(h`<div class="intro"><span class="botslot"></span><div><span class="bubslot"></span><h1>${game.name}</h1></div></div>`);
    let why = await ctx.speak(line('intro-' + game.id, {}, lines.intro[game.id]), { move: 'spin' });
    const rules = now => ctx.stage(h`<div class="intro"><span class="botslot"></span><div><h1>${game.name}</h1><ol>${game.how.map((x, i) => h`<li class="${now < 0 || i === now ? 'now' : ''}">${x}</li>`)}</ol></div></div>`);
    if (introduced.has(game.id)) { if (why !== 'skip') { rules(-1); await ctx.pause(5); } }
    else for (const [i, rule] of game.how.entries()) { if (why === 'skip') break; rules(i); why = await ctx.speak(rule, { show: false, move: ['wave', 'boing', 'dance'][i] }); }
    introduced.add(game.id); bot.hush();
  }

  async function podium(game) {
    const rank = [...players.values()].filter(p => p.online || p.score > 0).sort((a, b) => b.score - a.score);
    const place = p => rank.findIndex(x => x.score === p.score) + 1;
    const winners = rank.filter(p => place(p) === 1 && p.score > 0);
    winners.forEach(p => p.wins++);
    playing.over = true; save(); // so a refresh now doesn't count the win twice
    ctx.where(`${game.name}: final scores`);
    ctx.stage(h`${confetti()}<div class="podium"><span class="botslot"></span><div><span class="bubslot"></span><h1>${winners.length ? `${winners.map(p => p.name).join(' & ')} ${winners.length > 1 ? 'win' : 'wins'}!` : 'Nobody scored!'}</h1>
      <ol>${rank.map(p => h`<li class="${winners.length <= 2 && winners.includes(p) ? 'first' : ''}" style="--c:${p.color}"><em>${place(p)}</em><i>${p.avatar}</i><span>${p.name}</span><b>${fmt(p.score)}</b></li>`)}</ol></div></div>`);
    bot.wear('party');
    ctx.views(p => ({ type: 'wait', emoji: place(p) === 1 ? '🏆' : p.avatar, title: place(p) === 1 ? 'You won!' : `You came ${ordinal(place(p))}`, sub: `${fmt(p.score)} points` }));
    sfx.win();
    const champs = winners.map(p => p.name).join(' and ');
    bot.say(line(!winners.length ? 'zero' : winners.length > 1 ? 'tie' : 'win', { name: champs }), { mood: 'wow', move: 'dance' });
    await ctx.pause(20);
  }
  const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

  if (saved?.playing && !saved.playing.over) play(saved.playing); else lobby();
  openPeer();
}
