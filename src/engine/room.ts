/** Pure room state: no browser, timers or networking in here. */

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 10;
export const MAX_NAME_LENGTH = 12;

export interface Player {
  id: string;
  /** Secret proving a returning phone owns this seat. Must never appear in a view. */
  token: string;
  name: string;
  /** Stable 0-9 index used to pick a colour. */
  color: number;
  connected: boolean;
}

export interface RoomState {
  code: string;
  phase: 'lobby' | 'playing';
  locked: boolean;
  nextId: number;
  players: Player[];
}

export type JoinError = 'bad-name' | 'name-taken' | 'full' | 'locked' | 'started';

export interface PublicPlayer {
  id: string;
  name: string;
  color: number;
  connected: boolean;
}

/** Everything one player's phone is allowed to know. */
export interface PlayerView {
  code: string;
  phase: RoomState['phase'];
  you: string;
  players: PublicPlayer[];
}

export function createRoom(code: string): RoomState {
  return { code, phase: 'lobby', locked: false, nextId: 1, players: [] };
}

export function cleanName(raw: string): string {
  const tidy = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  return Array.from(tidy).slice(0, MAX_NAME_LENGTH).join('').trim();
}

/** Adds a player, or returns an existing one to their seat if the token matches. */
export function join(
  state: RoomState,
  token: string,
  rawName: string,
): { state: RoomState; playerId: string } | { error: JoinError } {
  const returning = state.players.find((p) => p.token === token);
  if (returning) {
    return { state: setConnected(state, returning.id, true), playerId: returning.id };
  }

  if (state.phase !== 'lobby') return { error: 'started' };
  if (state.locked) return { error: 'locked' };
  if (state.players.length >= MAX_PLAYERS) return { error: 'full' };
  const name = cleanName(rawName);
  if (!name) return { error: 'bad-name' };
  if (state.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return { error: 'name-taken' };
  }

  let color = 0;
  while (state.players.some((p) => p.color === color)) color++;
  const player: Player = { id: `p${state.nextId}`, token, name, color, connected: true };
  return {
    state: { ...state, nextId: state.nextId + 1, players: [...state.players, player] },
    playerId: player.id,
  };
}

export function setConnected(state: RoomState, id: string, connected: boolean): RoomState {
  return {
    ...state,
    players: state.players.map((p) => (p.id === id ? { ...p, connected } : p)),
  };
}

export function removePlayer(state: RoomState, id: string): RoomState {
  return { ...state, players: state.players.filter((p) => p.id !== id) };
}

export type StartBlocker = 'too-few' | 'disconnected';

export function startBlocker(state: RoomState): StartBlocker | null {
  if (state.players.length < MIN_PLAYERS) return 'too-few';
  if (state.players.some((p) => !p.connected)) return 'disconnected';
  return null;
}

export function start(state: RoomState): RoomState {
  if (state.phase !== 'lobby' || startBlocker(state)) return state;
  return { ...state, phase: 'playing' };
}

/** A reloaded host has no connections yet, so everyone starts as disconnected. */
export function restore(state: RoomState): RoomState {
  return { ...state, players: state.players.map((p) => ({ ...p, connected: false })) };
}

/** The only way state reaches a phone. Lists fields explicitly so secrets can't slip in. */
export function viewFor(state: RoomState, playerId: string): PlayerView {
  return {
    code: state.code,
    phase: state.phase,
    you: playerId,
    players: state.players.map(({ id, name, color, connected }) => ({
      id,
      name,
      color,
      connected,
    })),
  };
}
