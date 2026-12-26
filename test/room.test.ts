import { describe, expect, it } from 'vitest';
import * as room from '../src/engine/room';
import { normalizeCode, randomCode } from '../src/net/code';
import { parseClientMessage } from '../src/net/protocol';

const token = (n: number) => `token-${n}`.padEnd(16, '-');

function withPlayers(count: number): room.RoomState {
  let state = room.createRoom('BCDF');
  for (let i = 0; i < count; i++) {
    const result = room.join(state, token(i), `Player ${i}`);
    if ('error' in result) throw new Error(result.error);
    state = result.state;
  }
  return state;
}

describe('joining', () => {
  it('limits the room to ten players with distinct colours', () => {
    const state = withPlayers(10);
    expect(new Set(state.players.map((p) => p.color)).size).toBe(10);
    expect(room.join(state, token(99), 'Late')).toEqual({ error: 'full' });
  });

  it('rejects blank, duplicate, locked and late joins', () => {
    const state = withPlayers(1);
    expect(room.join(state, token(9), ' \n ')).toEqual({ error: 'bad-name' });
    expect(room.join(state, token(9), ' PLAYER  0 ')).toEqual({ error: 'name-taken' });
    expect(room.join({ ...state, locked: true }, token(9), 'New')).toEqual({ error: 'locked' });
    expect(room.join(room.start(withPlayers(4), Math.random), token(9), 'New')).toEqual({ error: 'started' });
  });

  it('gives a returning token its seat back even when full, locked and started', () => {
    const state = room.restore({ ...room.start(withPlayers(10), Math.random), locked: true });
    const result = room.join(state, token(3), 'ignored');
    if ('error' in result) throw new Error(result.error);
    expect(result.playerId).toBe('p4');
    expect(result.state.players).toHaveLength(10);
    expect(result.state.players[3]).toMatchObject({ name: 'Player 3', connected: true });
  });

  it('never reuses the id of a removed player', () => {
    const result = room.join(room.removePlayer(withPlayers(2), 'p2'), token(5), 'New');
    expect(result).toMatchObject({ playerId: 'p3' });
  });
});

describe('starting', () => {
  it('needs four players, all connected', () => {
    const start = (state: room.RoomState) => room.start(state, Math.random).game;
    expect(start(withPlayers(3))).toBeNull();
    expect(start(room.setConnected(withPlayers(4), 'p1', false))).toBeNull();
    expect(start(withPlayers(4))).not.toBeNull();
  });
});

it('never puts tokens in a view', () => {
  const state = withPlayers(4);
  expect(JSON.stringify(room.viewFor(state, 'p1'))).not.toContain('token');
});

it('makes valid codes and tidies typed ones', () => {
  for (let i = 0; i < 100; i++) expect(randomCode()).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
  expect(normalizeCode(' kx-qtzz')).toBe('KXQT');
});

it('ignores malformed messages', () => {
  for (const bad of [null, 'join', {}, { v: 1, type: 'nope' }, { v: 1, type: 'join', token: 'short', name: 'A' }, { v: 1, type: 'join', token: token(1), name: 5 }]) {
    expect(parseClientMessage(bad)).toBeNull();
  }
});
