import { PROMPTS, ROOMS, SCALE, type Prompt, type RoomKind } from './prompts';

/**
 * The rules of the game. Pure: time arrives as elapsed milliseconds and randomness as a function,
 * so pausing is simply not ticking and tests are repeatable.
 */

export type Rng = () => number;
export type Role = 'crew' | 'mimic';

/** The people playing and the game in front of them. */
export interface Table {
  players: { id: string; connected: boolean }[];
  /** Kept between games so prompts don't repeat all evening. */
  usedPrompts: string[];
  game: Game | null;
}

export interface Setup {
  mimics: number;
  tested: number;
  oxygenMinutes: number;
}

const SETUPS: Record<number, Setup> = {
  4: { mimics: 1, tested: 2, oxygenMinutes: 12 },
  5: { mimics: 2, tested: 2, oxygenMinutes: 14 },
  6: { mimics: 2, tested: 3, oxygenMinutes: 16 },
  7: { mimics: 2, tested: 3, oxygenMinutes: 18 },
  8: { mimics: 3, tested: 3, oxygenMinutes: 19 },
  9: { mimics: 3, tested: 4, oxygenMinutes: 20 },
  10: { mimics: 3, tested: 4, oxygenMinutes: 20 },
  11: { mimics: 4, tested: 4, oxygenMinutes: 22 },
  12: { mimics: 4, tested: 4, oxygenMinutes: 22 },
};
const TAMPERS_PER_MIMIC = 2;

export const TIMES = {
  intro: 90_000,
  pick: 45_000,
  seal: 10_000,
  revealStep: 4_000,
  discuss: 60_000,
  vote: 30_000,
  verdict: 5_000,
  /** Discussion guaranteed after a failed vote. */
  afterVote: 20_000,
};

export const MAX_ANSWER_LENGTH = 80;
/** Drawings are lists of strokes; each stroke is x,y,x,y… on a 0-1000 grid. */
export const MAX_DRAWING_NUMBERS = 6_000;
export const DRAWING_SIZE = 1_000;

export type Answer =
  | { kind: 'text'; text: string }
  | { kind: 'choice'; index: number }
  | { kind: 'scale'; index: number }
  | { kind: 'drawing'; strokes: number[][] };

const ANSWER_KIND: Record<RoomKind, Answer['kind']> = {
  comms: 'text',
  sketch: 'drawing',
  control: 'choice',
  ethics: 'scale',
};

export type Action =
  | { type: 'ready' }
  | { type: 'pick'; room: RoomKind; tested: string[] }
  | { type: 'tamper'; target: string }
  | { type: 'answer'; answer: Answer }
  | { type: 'endDiscussion' }
  | { type: 'pull'; accused: string[] }
  | { type: 'vote'; yes: boolean };

interface Test {
  room: RoomKind;
  promptId: string;
  tested: string[];
  tampered: string[];
  answers: Record<string, Answer>;
}

type TalkPhase = { kind: 'pick' } | { kind: 'discuss'; test: Test };

interface Ballot {
  accuser: string;
  accused: string[];
  votes: Record<string, boolean>;
  resume: { phase: TalkPhase; timeMs: number };
}

export type OverReason = 'caught' | 'wrong' | 'oxygen' | 'pulls';

type Phase =
  | { kind: 'intro'; ready: string[] }
  | TalkPhase
  | { kind: 'seal'; test: Test }
  | { kind: 'test'; test: Test }
  | { kind: 'reveal'; test: Test; step: number }
  | { kind: 'vote'; ballot: Ballot }
  | { kind: 'verdict'; ballot: Ballot; passed: boolean }
  | { kind: 'over'; winner: Role; reason: OverReason; accused: string[] };

export type PhaseKind = Phase['kind'];

export interface Game {
  /** Goes up whenever something other than the clocks changes. */
  rev: number;
  setup: Setup;
  roles: Record<string, Role>;
  /** Captain rotation. */
  order: string[];
  captain: string;
  round: number;
  lastRoom: RoomKind | null;
  oxygenMs: number;
  /** Time left in the current phase. */
  timeMs: number;
  paused: boolean;
  tampersLeft: number;
  tampers: { round: number; by: string; target: string }[];
  pullsUsed: string[];
  phase: Phase;
}

const OXYGEN_RUNS: PhaseKind[] = ['pick', 'seal', 'test', 'reveal', 'discuss'];

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const promptOf = (test: Test): Prompt => PROMPTS.find((p) => p.id === test.promptId)!;
const isMimic = (game: Game, id: string) => game.roles[id] === 'mimic';
const isConnected = (table: Table, id: string) =>
  table.players.some((p) => p.id === id && p.connected);

/** `length` scales the oxygen, for shorter or longer games. */
export function newGame(table: Table, rng: Rng, length = 1): Game {
  const ids = table.players.map((p) => p.id);
  const setup = SETUPS[ids.length];
  if (!setup) throw new Error(`No setup for ${ids.length} players`);
  const mimics = new Set(shuffle(ids, rng).slice(0, setup.mimics));
  const order = shuffle(ids, rng);
  return {
    rev: 1,
    setup,
    roles: Object.fromEntries(ids.map((id) => [id, mimics.has(id) ? 'mimic' : 'crew'])),
    order,
    captain: order[0]!,
    round: 0,
    lastRoom: null,
    oxygenMs: setup.oxygenMinutes * 60_000 * length,
    timeMs: TIMES.intro,
    paused: false,
    tampersLeft: setup.mimics * TAMPERS_PER_MIMIC,
    tampers: [],
    pullsUsed: [],
    phase: { kind: 'intro', ready: [] },
  };
}

/** Runs `change` on a copy. If it returns false the move was illegal and nothing happens. */
function edit(table: Table, change: (table: Table, game: Game) => boolean | void): Table {
  if (!table.game) return table;
  const copy = structuredClone(table);
  if (change(copy, copy.game!) === false) return table;
  copy.game!.rev++;
  return copy;
}

export function setPaused(table: Table, paused: boolean): Table {
  return edit(table, (_, game) => {
    if (game.phase.kind === 'over' || game.paused === paused) return false;
    game.paused = paused;
    return true;
  });
}

// ---------- Moves ----------

export function act(table: Table, player: string, action: Action, rng: Rng): Table {
  return edit(table, (copy, game) => {
    if (game.paused || !game.roles[player]) return false;
    return apply(copy, game, player, action, rng);
  });
}

function apply(table: Table, game: Game, player: string, action: Action, rng: Rng): boolean {
  const { phase } = game;
  switch (action.type) {
    case 'ready': {
      if (phase.kind !== 'intro' || phase.ready.includes(player)) return false;
      phase.ready.push(player);
      if (game.order.every((id) => phase.ready.includes(id))) startRound(table, game);
      return true;
    }

    case 'pick': {
      const tested = [...new Set(action.tested)];
      if (phase.kind !== 'pick' || player !== game.captain) return false;
      if (action.room === game.lastRoom || tested.length !== game.setup.tested) return false;
      if (!tested.every((id) => game.roles[id])) return false;
      startTest(table, game, action.room, tested, rng);
      return true;
    }

    case 'tamper': {
      if (phase.kind !== 'seal' || !isMimic(game, player) || game.tampersLeft < 1) return false;
      const { tested, tampered } = phase.test;
      if (!tested.includes(action.target) || tampered.includes(action.target)) return false;
      tampered.push(action.target);
      game.tampersLeft--;
      game.tampers.push({ round: game.round, by: player, target: action.target });
      return true;
    }

    case 'answer': {
      if (phase.kind !== 'test') return false;
      const { test } = phase;
      if (!test.tested.includes(player) || test.answers[player]) return false;
      if (!validAnswer(test, action.answer)) return false;
      test.answers[player] = action.answer;
      if (test.tested.every((id) => test.answers[id])) startReveal(game, test);
      return true;
    }

    case 'endDiscussion':
      if (phase.kind !== 'discuss' || player !== game.captain) return false;
      startRound(table, game);
      return true;

    case 'pull': {
      const accused = [...new Set(action.accused)];
      if (phase.kind !== 'pick' && phase.kind !== 'discuss') return false;
      if (game.pullsUsed.includes(player) || accused.includes(player)) return false;
      if (accused.length !== game.setup.mimics) return false;
      if (!accused.every((id) => game.roles[id])) return false;
      game.pullsUsed.push(player);
      const resume = { phase, timeMs: game.timeMs };
      const ballot = { accuser: player, accused, votes: { [player]: true }, resume };
      game.phase = { kind: 'vote', ballot };
      game.timeMs = TIMES.vote;
      return true;
    }

    case 'vote': {
      if (phase.kind !== 'vote') return false;
      const { ballot } = phase;
      if (ballot.accused.includes(player) || ballot.votes[player] !== undefined) return false;
      ballot.votes[player] = action.yes;
      if (voters(game, ballot).every((id) => ballot.votes[id] !== undefined)) countVotes(table, game, ballot);
      return true;
    }
  }
}

function validAnswer(test: Test, answer: Answer): boolean {
  if (answer.kind !== ANSWER_KIND[test.room]) return false;
  if (answer.kind === 'choice') return answer.index < promptOf(test).options!.length;
  if (answer.kind === 'scale') return answer.index < SCALE.length;
  return true;
}

const voters = (game: Game, ballot: Ballot) => game.order.filter((id) => !ballot.accused.includes(id));

// ---------- Time ----------

export function tick(table: Table, elapsedMs: number, rng: Rng): Table {
  const { game } = table;
  if (!game || game.paused || game.phase.kind === 'over') return table;
  const oxygenMs = OXYGEN_RUNS.includes(game.phase.kind)
    ? Math.max(0, game.oxygenMs - elapsedMs)
    : game.oxygenMs;
  const timeMs = Math.max(0, game.timeMs - elapsedMs);
  const next = { ...table, game: { ...game, oxygenMs, timeMs } };
  if (oxygenMs > 0 && timeMs > 0) return next;
  return edit(next, (copy, draft) => {
    if (draft.oxygenMs === 0) finish(draft, 'mimic', 'oxygen');
    else timeUp(copy, draft, rng);
  });
}

function timeUp(table: Table, game: Game, rng: Rng): void {
  const { phase } = game;
  switch (phase.kind) {
    case 'intro':
    case 'discuss':
      return startRound(table, game);
    case 'pick': {
      const rooms = (Object.keys(ROOMS) as RoomKind[]).filter((r) => r !== game.lastRoom);
      // Prefer people who are actually here.
      const people = shuffle(game.order, rng).sort(
        (a, b) => Number(isConnected(table, b)) - Number(isConnected(table, a)),
      );
      return startTest(table, game, shuffle(rooms, rng)[0]!, people.slice(0, game.setup.tested), rng);
    }
    case 'seal':
      game.phase = { kind: 'test', test: phase.test };
      game.timeMs = ROOMS[phase.test.room].seconds * 1_000;
      return;
    case 'test':
      return startReveal(game, phase.test);
    case 'reveal':
      if (phase.step < phase.test.tested.length + 1) {
        phase.step++;
        game.timeMs = TIMES.revealStep;
      } else {
        game.phase = { kind: 'discuss', test: phase.test };
        game.timeMs = TIMES.discuss;
      }
      return;
    case 'vote':
      return countVotes(table, game, phase.ballot);
    case 'verdict':
      return afterVerdict(game, phase.ballot, phase.passed);
  }
}

// ---------- Transitions ----------

function startRound(table: Table, game: Game): void {
  const from = game.round === 0 ? -1 : game.order.indexOf(game.captain);
  const rotation = game.order.map((_, i) => game.order[(from + 1 + i) % game.order.length]!);
  game.captain = rotation.find((id) => isConnected(table, id)) ?? rotation[0]!;
  game.round++;
  game.phase = { kind: 'pick' };
  game.timeMs = TIMES.pick;
}

function startTest(table: Table, game: Game, kind: RoomKind, tested: string[], rng: Rng): void {
  const all = PROMPTS.filter((p) => p.room === kind);
  let fresh = all.filter((p) => !table.usedPrompts.includes(p.id));
  if (fresh.length === 0) {
    table.usedPrompts = table.usedPrompts.filter((id) => !all.some((p) => p.id === id));
    fresh = all;
  }
  const prompt = shuffle(fresh, rng)[0]!;
  table.usedPrompts.push(prompt.id);
  game.lastRoom = kind;
  game.phase = {
    kind: 'seal',
    test: { room: kind, promptId: prompt.id, tested, tampered: [], answers: {} },
  };
  game.timeMs = TIMES.seal;
}

function startReveal(game: Game, test: Test): void {
  game.phase = { kind: 'reveal', test, step: 1 };
  game.timeMs = TIMES.revealStep;
}

function countVotes(table: Table, game: Game, ballot: Ballot): void {
  // Silence counts as "no", unless that phone is gone: then nobody could ever be accused.
  const passed = voters(game, ballot).every((id) => ballot.votes[id] ?? !isConnected(table, id));
  game.phase = { kind: 'verdict', ballot, passed };
  game.timeMs = TIMES.verdict;
}

function afterVerdict(game: Game, ballot: Ballot, passed: boolean): void {
  if (passed) {
    const caught = ballot.accused.every((id) => isMimic(game, id));
    finish(game, caught ? 'crew' : 'mimic', caught ? 'caught' : 'wrong', ballot.accused);
  } else if (game.order.every((id) => game.pullsUsed.includes(id))) {
    finish(game, 'mimic', 'pulls');
  } else {
    game.phase = ballot.resume.phase;
    game.timeMs = Math.max(ballot.resume.timeMs, TIMES.afterVote);
  }
}

function finish(game: Game, winner: Role, reason: OverReason, accused: string[] = []): void {
  game.phase = { kind: 'over', winner, reason, accused };
  game.timeMs = 0;
}

// ---------- Views ----------

/** What everyone may know. The TV draws only this, never the Game itself. */
export interface PublicGame {
  rev: number;
  phase: PhaseKind;
  round: number;
  captain: string;
  playerCount: number;
  mimicCount: number;
  testedCount: number;
  lastRoom: RoomKind | null;
  oxygenMs: number;
  oxygenRunning: boolean;
  timeMs: number;
  paused: boolean;
  pullsUsed: string[];
  ready: string[];
  test: { room: RoomKind; tested: string[]; answered: string[] } | null;
  /** The real crew prompt, once revealed. */
  prompt: string | null;
  vote: {
    accuser: string;
    accused: string[];
    voted: string[];
    /** Individual votes stay hidden until the verdict. */
    result: { passed: boolean; votes: Record<string, boolean> } | null;
  } | null;
  over: {
    winner: Role;
    reason: OverReason;
    accused: string[];
    mimics: string[];
    tampers: Game['tampers'];
  } | null;
}

export interface Revealed {
  id: string;
  answer: Answer | null;
  /** The answer in words, for everything but drawings. */
  text: string;
}

export function publicGame(game: Game): PublicGame {
  const { phase } = game;
  const test = 'test' in phase ? phase.test : null;
  const ballot = 'ballot' in phase ? phase.ballot : null;
  const promptShown =
    phase.kind === 'discuss' || (phase.kind === 'reveal' && phase.step > phase.test.tested.length);
  return {
    rev: game.rev,
    phase: phase.kind,
    round: game.round,
    captain: game.captain,
    playerCount: game.order.length,
    mimicCount: game.setup.mimics,
    testedCount: game.setup.tested,
    lastRoom: game.lastRoom,
    oxygenMs: game.oxygenMs,
    oxygenRunning: OXYGEN_RUNS.includes(phase.kind) && !game.paused,
    timeMs: game.timeMs,
    paused: game.paused,
    pullsUsed: game.pullsUsed,
    ready: phase.kind === 'intro' ? phase.ready : [],
    test: test && { room: test.room, tested: test.tested, answered: Object.keys(test.answers) },
    prompt: test && promptShown ? promptOf(test).crew : null,
    vote: ballot && {
      accuser: ballot.accuser,
      accused: ballot.accused,
      voted: Object.keys(ballot.votes),
      result: phase.kind === 'verdict' ? { passed: phase.passed, votes: ballot.votes } : null,
    },
    over:
      phase.kind === 'over'
        ? {
            winner: phase.winner,
            reason: phase.reason,
            accused: phase.accused,
            mimics: game.order.filter((id) => isMimic(game, id)),
            tampers: game.tampers,
          }
        : null,
  };
}

/** Answers shown so far. TV only: phones don't need them, and drawings are large. */
export function revealedAnswers(game: Game): Revealed[] {
  const { phase } = game;
  if (phase.kind !== 'reveal' && phase.kind !== 'discuss') return [];
  const { test } = phase;
  const count = phase.kind === 'reveal' ? phase.step : test.tested.length;
  return test.tested.slice(0, count).map((id) => {
    const answer = test.answers[id] ?? null;
    let text = '';
    if (!answer) text = 'No signal';
    else if (answer.kind === 'text') text = answer.text;
    else if (answer.kind === 'choice') text = promptOf(test).options![answer.index]!;
    else if (answer.kind === 'scale') text = SCALE[answer.index]!;
    return { id, answer, text };
  });
}

export interface PrivateGame {
  role: Role;
  /** Set only while this player is being tested. */
  prompt: { text: string; options: string[] | null } | null;
  answered: boolean;
  myVote: boolean | null;
  /** Present only on mimics' phones. */
  mimic?: {
    mates: string[];
    tampersLeft: number;
    tampered: string[];
    /** While tested: whether this is the prompt the crew got. */
    promptIsReal: boolean;
  };
}

export function privateGame(game: Game, id: string): PrivateGame {
  const { phase } = game;
  const mimic = isMimic(game, id);
  const test = 'test' in phase ? phase.test : null;
  const tampered = test?.tampered.includes(id) ?? false;
  // Tampering swaps the prompt: crew get the mimics' version and mimics get the real one.
  const real = mimic === tampered;

  let prompt: PrivateGame['prompt'] = null;
  if (phase.kind === 'test' && phase.test.tested.includes(id)) {
    const p = promptOf(phase.test);
    prompt = { text: real ? p.crew : p.mimic, options: p.options ?? null };
  }

  const view: PrivateGame = {
    role: game.roles[id]!,
    prompt,
    answered: test?.answers[id] !== undefined,
    myVote: phase.kind === 'vote' ? (phase.ballot.votes[id] ?? null) : null,
  };
  if (mimic) {
    view.mimic = {
      mates: game.order.filter((other) => other !== id && isMimic(game, other)),
      tampersLeft: game.tampersLeft,
      tampered: test?.tampered ?? [],
      promptIsReal: real,
    };
  }
  return view;
}
