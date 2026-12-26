import { describe, expect, it } from 'vitest';
import { newCode, tidyCode } from '../src/net';
import { MAX, takeSeat } from '../src/seats.js';

const token = (n: number) => `token-${n}`.padEnd(16, '-');
const hello = (n: number, name = `N${n}`) => ({ token: token(n), name, avatar: '🦊' });

function room(count: number) {
  const players = new Map<string, any>();
  for (let i = 0; i < count; i++) takeSeat(players, hello(i)).p!.online = true;
  return players;
}

describe('takeSeat', () => {
  it('fills the room with distinct colours and public ids that are not the tokens', () => {
    const players = room(MAX);
    expect(new Set([...players.values()].map((p) => p.color)).size).toBe(MAX);
    expect([...players.keys()].join()).not.toContain('token');
    expect(takeSeat(players, hello(99))).toEqual({ no: 'full' });
  });

  it('gives a returning token its seat back even when full, locked and playing', () => {
    const players = room(MAX);
    const result = takeSeat(players, hello(3), { playing: true, locked: true });
    expect(result.isNew).toBe(false);
    expect(result.p!.pid).toBe('p4');
    expect(players.size).toBe(MAX);
  });

  it("cannot be fooled by another player's public id", () => {
    const players = room(2);
    expect(takeSeat(players, { token: 'p1', name: 'Thief' })).toEqual({ no: 'old' });
  });

  it('refuses taken names and locked rooms', () => {
    const players = room(2);
    expect(takeSeat(players, hello(9, ' n1 '))).toEqual({ no: 'taken' });
    expect(takeSeat(players, hello(9), { locked: true })).toEqual({ no: 'locked' });
  });

  it('replaces someone who left, but not during a game, and never reuses an id', () => {
    const players = room(MAX);
    players.get('p2').online = false;
    expect(takeSeat(players, hello(50), { playing: true })).toEqual({ no: 'full' });
    expect(takeSeat(players, hello(50)).p!.pid).toBe(`p${MAX + 1}`);
    expect(players.has('p2')).toBe(false);
  });
});

it('makes valid codes and tidies typed ones', () => {
  for (let i = 0; i < 100; i++) expect(newCode()).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
  expect(tidyCode(' kx-qtzz')).toBe('KXQT');
});
