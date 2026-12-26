import { beforeEach, describe, expect, it } from 'vitest';
import { createRoom } from '../src/engine/room';
import { HostRoom, type Link } from '../src/net/hostRoom';
import { SILENCE_LIMIT_MS, type HostMessage } from '../src/net/protocol';

class FakeLink implements Link {
  sent: HostMessage[] = [];
  isClosed = false;
  send(message: HostMessage) { this.sent.push(message); }
  close() { this.isClosed = true; }
  get last() { return this.sent.at(-1); }
}

let now: number;
let host: HostRoom;

function connect(name: string, token = `${name}-token`.padEnd(16, '-')): FakeLink {
  const link = new FakeLink();
  host.opened(link);
  host.received(link, { v: 1, type: 'join', token, name });
  return link;
}

beforeEach(() => {
  now = 0;
  host = new HostRoom(createRoom('BCDF'), () => {}, () => now);
});

describe('HostRoom', () => {
  it('tells everyone when someone joins', () => {
    const ann = connect('Ann');
    connect('Bob');
    expect(ann.last).toMatchObject({ type: 'view', view: { you: 'p1', players: [{ name: 'Ann' }, { name: 'Bob' }] } });
  });

  it('returns a dropped player to the same seat', () => {
    host.closed(connect('Ann'));
    expect(host.state.players[0]?.connected).toBe(false);
    connect('Ann');
    expect(host.state.players).toMatchObject([{ id: 'p1', connected: true }]);
  });

  it('keeps a player connected when their old link closes after they rejoined', () => {
    const old = connect('Ann');
    connect('Ann');
    expect(old.last).toEqual({ type: 'error', reason: 'replaced' });
    host.closed(old);
    expect(host.state.players[0]?.connected).toBe(true);
  });

  it('drops only silent links', () => {
    const ann = connect('Ann');
    const bob = connect('Bob');
    now = SILENCE_LIMIT_MS;
    host.received(ann, { v: 1, type: 'ping' });
    now += 1;
    host.sweep();
    expect(bob.isClosed).toBe(true);
    expect(host.state.players.map((p) => p.connected)).toEqual([true, false]);
  });

  it('removes players and tells them', () => {
    const ann = connect('Ann');
    host.remove('p1');
    expect(ann.last).toEqual({ type: 'error', reason: 'removed' });
    expect(host.state.players).toEqual([]);
  });

  it('refuses a different protocol version', () => {
    const link = new FakeLink();
    host.opened(link);
    host.received(link, { v: 2, type: 'ping' });
    expect(link.last).toEqual({ type: 'error', reason: 'version' });
  });

  it('ignores leaving once the game has started', () => {
    const links = ['Ann', 'Bob', 'Cat', 'Dan'].map((name) => connect(name));
    host.start();
    host.received(links[0]!, { v: 1, type: 'leave' });
    expect(host.state.players).toHaveLength(4);
  });
});
