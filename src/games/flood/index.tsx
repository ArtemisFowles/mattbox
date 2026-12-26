import { render } from 'preact';
import { h, sfx, store } from '../../util.js';
import { parseAction } from './actions';
import {
  act,
  newGame,
  privateGame,
  publicGame,
  revealedAnswers,
  setPaused,
  tick,
  type PhaseKind,
  type PublicGame,
  type Table,
} from './engine';
import type { PhoneView } from './Phone';
import { Screen } from './Screen';

const SEEN = 'gn-seen-flood';
const TICK_MS = 200;
/** If the laptop slept, the clocks lose at most this much. */
const MAX_TICK_MS = 2_000;
const WIN_POINTS = 1_000;

/** Plugs the rules in engine.ts into the party's host, which provides ctx (see host.js). */
export default {
  id: 'flood',
  name: 'Flood the Lock',
  color: '#8fd3e8',
  min: 4,
  blurb: 'Find the mimics before the air runs out.',
  how: [
    'Some of you are secretly mimics. Each round, the captain sends a few people to a test. Crew all get the same prompt. Mimics get a different one, and have to bluff.',
    'Mimics can also tamper with a test, so an innocent person may get the wrong prompt without knowing.',
    'When you are sure, pull the lever and accuse as many people as there are mimics. Everyone else must agree.',
    'Flood the lock with an innocent inside, or run out of oxygen, and the mimics win.',
  ],

  async run(ctx: any): Promise<void> {
    let table: Table = ctx.data ?? { players: [], usedPrompts: store.get(SEEN, []), game: null };
    const seats = () => table.players.map(({ id }) => ({ id, connected: !!ctx.all.get(id)?.online }));
    if (!table.game) {
      table.players = ctx.players.map((p: any) => ({ id: p.pid, connected: true }));
      table.game = newGame(table, Math.random, ctx.length);
    }
    table = setPaused(table, false);

    const name = (id: string): string => ctx.all.get(id)?.name ?? '?';
    // The Timers setting works by running the game's clocks faster or slower, so scale what people see.
    const scaled = (game: PublicGame): PublicGame => ({
      ...game,
      timeMs: game.timeMs * ctx.pace,
      oxygenMs: game.oxygenMs * ctx.pace,
    });
    const people = () => table.players.map(({ id }) => ({ id, name: name(id) }));

    const phoneView = (p: any): PhoneView | object => {
      const game = table.game!;
      if (!game.roles[p.pid]) {
        return { type: 'wait', emoji: '🤿', title: 'Watch this one', sub: 'You can join the next game.' };
      }
      return { type: 'flood', you: p.pid, players: people(), game: scaled(publicGame(game)), me: privateGame(game, p.pid) };
    };

    const stage: HTMLElement = ctx.stage(h`<div class="ftl"></div>`).querySelector('.ftl');
    const draw = () => {
      const game = table.game!;
      render(<Screen game={scaled(publicGame(game))} answers={revealedAnswers(game)} name={name} />, stage);
    };

    let shownPhase: PhaseKind | null = null;
    const changed = () => {
      const game = table.game!;
      ctx.data = table;
      store.set(SEEN, table.usedPrompts);
      ctx.where(game.round ? `Flood the Lock: round ${game.round}` : 'Flood the Lock');
      draw();
      ctx.refresh();
      if (game.phase.kind !== shownPhase) {
        shownPhase = game.phase.kind;
        announce(ctx, publicGame(game), name);
      }
      ctx.check();
    };
    const move = (next: Table) => {
      const isNew = next.game!.rev !== table.game!.rev;
      table = next;
      if (isNew) changed();
    };

    let last = Date.now();
    let lastSave = 0;
    const timer = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.min(now - last, MAX_TICK_MS) / ctx.pace;
      last = now;
      table = { ...table, players: seats() };
      move(tick(table, elapsed, Math.random));
      if (now - lastSave > 1_000) {
        lastSave = now;
        ctx.data = table;
      }
    }, TICK_MS);

    try {
      // Give each phone a fresh view, then let phase() keep it up to date through live().
      ctx.views(phoneView);
      changed();
      while (table.game!.phase.kind !== 'over') {
        const why: string = await ctx.phase({
          secs: Infinity,
          timer: false,
          complete: () => table.game!.phase.kind === 'over',
          live: phoneView,
          onPause: (on: boolean) => move(setPaused(table, on)),
          onInput: (p: any, data: unknown) => {
            const action = parseAction(data);
            if (!action) return;
            const before = table;
            move(act(table, p.pid, action, Math.random));
            if (table !== before && action.type === 'answer') sfx.lock();
          },
        });
        if (why === 'skip') move(tick(table, table.game!.timeMs, Math.random));
      }

      const { winner } = publicGame(table.game!).over!;
      for (const [id, role] of Object.entries(table.game!.roles)) {
        const p = ctx.all.get(id);
        if (p && role === winner) ctx.award(p, WIN_POINTS);
      }
      ctx.views(phoneView);
      await ctx.pause(20);
    } finally {
      clearInterval(timer);
      render(null, stage);
    }
  },
};

/** Sounds and remarks as the game moves from one phase to the next. */
function announce(ctx: any, game: PublicGame, name: (id: string) => string): void {
  switch (game.phase) {
    case 'seal':
      return ctx.quip('sealed', {}, { mood: 'smirk', move: 'wobble' });
    case 'reveal':
      return sfx.reveal();
    case 'discuss':
      return ctx.quip('suspicious', {}, { mood: 'smirk', aloud: false });
    case 'vote':
      sfx.silly();
      return ctx.quip('lever', { name: name(game.vote!.accuser) }, { mood: 'wow', move: 'jump' });
    case 'verdict':
      if (game.vote!.result!.passed) return sfx.reveal();
      sfx.wrong();
      return ctx.quip('dry', {}, { mood: 'sad' });
    case 'over':
      sfx.win();
      return ctx.quip(game.over!.winner === 'crew' ? 'crewwin' : 'mimicwin', {}, { mood: 'wow', move: 'dance' });
  }
}
