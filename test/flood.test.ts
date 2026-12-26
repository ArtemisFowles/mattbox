import { describe, expect, it } from 'vitest';
import { PROMPTS, type RoomKind } from '../src/games/flood/prompts';
import { TIMES, act, privateGame, publicGame, revealedAnswers, setPaused, tick, newGame, type Action, type Answer, type Table as State } from '../src/games/flood/engine';
import { parseAction } from '../src/games/flood/actions';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function started(count: number, seed = 1): State {
  const players = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, connected: true }));
  const state: State = { players, usedPrompts: [], game: null };
  return { ...state, game: newGame(state, seeded(seed)) };
}

const setConnected = (state: State, id: string, connected: boolean): State => ({
  ...state,
  players: state.players.map((p) => (p.id === id ? { ...p, connected } : p)),
});

/** Small driver so tests read as a sequence of moves. */
class Table {
  rng = seeded(7);
  constructor(public state: State) {}
  get game() { return this.state.game!; }
  get kind() { return this.game.phase.kind; }
  get mimics() { return this.game.order.filter((id) => this.game.roles[id] === 'mimic'); }
  get crew() { return this.game.order.filter((id) => this.game.roles[id] === 'crew'); }
  do(id: string, action: Action): boolean {
    const before = this.state;
    this.state = act(this.state, id, action, this.rng);
    return this.state !== before;
  }
  wait(ms: number) { this.state = tick(this.state, ms, this.rng); }
  timeUp() { this.wait(this.game.timeMs); }
  begin() { this.game.order.forEach((id) => this.do(id, { type: 'ready' })); return this; }
  pick(kind: RoomKind, tested: string[]) { return this.do(this.game.captain, { type: 'pick', room: kind, tested }); }
  me(id: string) { return privateGame(this.game, id); }
}
const table = (count: number) => new Table(started(count)).begin();
const text = (t: string): Answer => ({ kind: 'text', text: t });

describe('a round', () => {
  it('goes from pick to discussion and rotates the captain', () => {
    const t = table(4);
    const captain = t.game.captain;
    const tested = [t.mimics[0]!, t.crew[0]!];
    const outsider = t.game.order.find((id) => id !== captain)!;
    expect(t.do(outsider, { type: 'pick', room: 'comms', tested })).toBe(false);
    expect(t.pick('comms', tested.slice(1))).toBe(false);
    expect(t.pick('comms', tested)).toBe(true);
    expect(t.kind).toBe('seal');
    t.timeUp();

    const prompt = PROMPTS.find((p) => p.crew === t.me(t.crew[0]!).prompt?.text)!;
    expect(t.me(t.mimics[0]!).prompt?.text).toBe(prompt.mimic);
    expect(t.me(t.crew[1]!).prompt).toBeNull();

    expect(t.do(tested[0]!, { type: 'answer', answer: { kind: 'choice', index: 0 } })).toBe(false);
    t.do(tested[0]!, { type: 'answer', answer: text('A') });
    expect(t.do(tested[0]!, { type: 'answer', answer: text('again') })).toBe(false);
    t.do(tested[1]!, { type: 'answer', answer: text('B') });
    expect(t.kind).toBe('reveal');
    expect(revealedAnswers(t.game).map((r) => r.text)).toEqual(['A']);
    expect(publicGame(t.game).prompt).toBeNull();
    t.timeUp();
    t.timeUp();
    expect(publicGame(t.game).prompt).toBe(prompt.crew);
    t.timeUp();
    expect(t.kind).toBe('discuss');
    t.do(captain, { type: 'endDiscussion' });
    expect(t.kind).toBe('pick');
    expect(t.game.captain).not.toBe(captain);
    expect(t.pick('comms', tested)).toBe(false); // same room twice running
  });

  it('carries on when nobody does anything', () => {
    const t = new Table(started(6));
    for (let i = 0; i < 40; i++) t.timeUp();
    expect(t.game.round).toBeGreaterThan(3);
  });
});

describe('tampering', () => {
  it('swaps prompts both ways and is limited', () => {
    const t = table(5);
    const [mimic, crew] = [t.mimics[0]!, t.crew[0]!];
    t.pick('ethics', [mimic, crew]);
    expect(t.do(crew, { type: 'tamper', target: mimic })).toBe(false);
    expect(t.do(mimic, { type: 'tamper', target: t.crew[1]! })).toBe(false);
    expect(t.do(mimic, { type: 'tamper', target: crew })).toBe(true);
    expect(t.do(mimic, { type: 'tamper', target: crew })).toBe(false);
    expect(t.do(mimic, { type: 'tamper', target: mimic })).toBe(true);
    expect(t.game.tampersLeft).toBe(2);
    t.timeUp();
    const prompt = PROMPTS.find((p) => p.crew === t.me(mimic).prompt?.text)!;
    expect(t.me(crew).prompt?.text).toBe(prompt.mimic);
  });
});

describe('accusing', () => {
  it('lets the crew win by naming every mimic', () => {
    const t = table(5);
    const [a, b, c] = t.crew as [string, string, string];
    expect(t.do(a, { type: 'pull', accused: [t.mimics[0]!] })).toBe(false);
    t.do(a, { type: 'pull', accused: t.mimics });
    expect(t.do(t.mimics[0]!, { type: 'vote', yes: false })).toBe(false);
    t.do(b, { type: 'vote', yes: true });
    expect(publicGame(t.game).vote?.result).toBeNull();
    t.do(c, { type: 'vote', yes: true });
    t.timeUp();
    expect(t.game.phase).toMatchObject({ kind: 'over', winner: 'crew', reason: 'caught' });
  });

  it('lets the mimics win if any crew are named', () => {
    const t = table(5);
    const accused = [t.mimics[0]!, t.crew[0]!];
    t.do(t.crew[1]!, { type: 'pull', accused });
    for (const id of t.game.order) t.do(id, { type: 'vote', yes: true });
    t.timeUp();
    expect(t.game.phase).toMatchObject({ kind: 'over', winner: 'mimic', reason: 'wrong' });
  });

  it('fails on one no, spends the pull, holds the oxygen and resumes', () => {
    const t = table(4);
    const [a, b] = t.crew as [string, string];
    t.wait(TIMES.pick - 1_000);
    const { oxygenMs } = t.game;
    t.do(a, { type: 'pull', accused: t.mimics });
    t.wait(5_000);
    t.do(b, { type: 'vote', yes: false });
    t.timeUp(); // the last voter stays silent
    t.timeUp();
    expect(t.kind).toBe('pick');
    expect(t.game.oxygenMs).toBe(oxygenMs);
    expect(t.game.timeMs).toBe(TIMES.afterVote);
    expect(t.do(a, { type: 'pull', accused: t.mimics })).toBe(false);
  });

  it('treats silence as no, but a missing phone as abstaining', () => {
    const outcome = (connected: boolean) => {
      const t = table(4);
      const [a, b, c] = t.crew as [string, string, string];
      t.do(a, { type: 'pull', accused: t.mimics });
      t.do(b, { type: 'vote', yes: true });
      t.state = setConnected(t.state, c, connected);
      t.timeUp();
      return publicGame(t.game).vote?.result?.passed;
    };
    expect(outcome(true)).toBe(false);
    expect(outcome(false)).toBe(true);
  });

  it('ends the game when every pull is spent', () => {
    const t = table(4);
    for (const id of t.game.order) {
      t.do(id, { type: 'pull', accused: [t.game.order.find((other) => other !== id)!] });
      t.timeUp();
      t.timeUp();
    }
    expect(t.game.phase).toMatchObject({ winner: 'mimic', reason: 'pulls' });
  });
});

it('ends when the oxygen runs out', () => {
  const t = table(4);
  t.wait(t.game.oxygenMs);
  expect(t.game.phase).toMatchObject({ winner: 'mimic', reason: 'oxygen' });
});

it('stops the clocks and refuses moves while paused', () => {
  const t = table(4);
  t.state = setPaused(t.state, true);
  const before = t.state;
  t.wait(99_000);
  expect(t.pick('comms', t.game.order.slice(0, 2))).toBe(false);
  expect(t.state).toBe(before);
});

it('plays full random games at every size without leaking secrets', () => {
  for (let count = 4; count <= 12; count++) {
    const t = new Table(started(count, count));
    const rng = seeded(count * 31);
    const any = <T,>(items: T[]) => items[Math.floor(rng() * items.length)]!;
    const some = (n: number) => [...t.game.order].sort(() => rng() - 0.5).slice(0, n);
    for (let step = 0; step < 5_000; step++) {
      const id = any(t.game.order);
      t.do(id, any<Action>([
        { type: 'ready' },
        { type: 'pick', room: any<RoomKind>(['comms', 'control', 'ethics', 'sketch']), tested: some(t.game.setup.tested) },
        { type: 'tamper', target: any(t.game.order) },
        { type: 'answer', answer: any<Answer>([text('hi'), { kind: 'choice', index: 1 }, { kind: 'scale', index: 2 }, { kind: 'drawing', strokes: [[1, 2]] }]) },
        ...(rng() < 0.02 ? [{ type: 'pull', accused: some(t.game.setup.mimics) } as Action] : []),
        { type: 'vote', yes: rng() < 0.8 },
      ]));
      t.wait(500);
      if (t.kind === 'over') break;
      expect(publicGame(t.game).over).toBeNull();
      const shape = JSON.stringify(['role', 'prompt', 'answered', 'myVote']);
      for (const crew of t.crew) expect(JSON.stringify(Object.keys(t.me(crew)))).toBe(shape);
      // Phones never hold the alternative wording or the answers.
      const phase = t.game.phase;
      if ('test' in phase) {
        const prompt = PROMPTS.find((p) => p.id === phase.test.promptId)!;
        expect(JSON.stringify(publicGame(t.game))).not.toContain(prompt.mimic);
      }
    }
    expect(t.kind).toBe('over');
  }
});

it('has usable prompts', () => {
  expect(new Set(PROMPTS.map((p) => p.id)).size).toBe(PROMPTS.length);
  for (const p of PROMPTS) {
    expect(p.crew).not.toBe(p.mimic);
    expect(p.options?.length ?? 0).toBe(p.room === 'control' ? 4 : 0);
  }
});

it('rejects malformed answers', () => {
  const parse = (answer: unknown) => parseAction({ type: 'answer', answer });
  for (const bad of [null, { kind: 'text', text: '  ' }, { kind: 'choice', index: -1 }, { kind: 'scale', index: 1.5 },
    { kind: 'drawing', strokes: [] }, { kind: 'drawing', strokes: [[1]] }, { kind: 'drawing', strokes: [[1, 2000]] },
    { kind: 'drawing', strokes: [Array(6002).fill(1)] }]) {
    expect(parse(bad)).toBeNull();
  }
  expect(parse({ kind: 'text', text: ' a\n b ' })).toMatchObject({ answer: { text: 'a b' } });
});
