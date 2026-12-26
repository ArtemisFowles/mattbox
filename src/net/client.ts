import Peer, { type DataConnection } from 'peerjs';
import type { Action } from '../engine/game';
import type { PlayerView } from '../engine/room';
import { hostPeerId, randomToken } from './code';
import { peerOptions } from './peerConfig';
import {
  PING_INTERVAL_MS,
  PROTOCOL_VERSION,
  SILENCE_LIMIT_MS,
  type ClientMessage,
  type HostMessage,
  type RejectReason,
} from './protocol';

const STORAGE_KEY = 'mattbox:player';
const ATTEMPT_LIMIT_MS = 12_000;
const MAX_BACKOFF_MS = 5_000;

export interface Seat {
  code: string;
  name: string;
  token: string;
}

export function loadSeat(): Seat | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** Reuses the saved token for a room this phone was already in, so it gets its seat back. */
export function makeSeat(code: string, name: string): Seat {
  const saved = loadSeat();
  return { code, name, token: saved?.code === code ? saved.token : randomToken() };
}

export type ClientStatus =
  | { kind: 'connecting' }
  | { kind: 'connected' }
  | { kind: 'reconnecting' }
  | { kind: 'failed'; reason: RejectReason | 'not-found' };

/** A phone's connection to the host. Keeps retrying until told to stop. */
export class Client {
  status: ClientStatus;
  view: PlayerView | null = null;

  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private lastHeard = 0;
  private failures = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private attemptLimit: ReturnType<typeof setTimeout> | undefined;
  private heartbeat: ReturnType<typeof setInterval>;

  /** `resuming`: we held this seat before, so a missing host is probably just refreshing. */
  constructor(
    private seat: Seat,
    private resuming: boolean,
    private onChange: () => void,
  ) {
    this.status = { kind: resuming ? 'reconnecting' : 'connecting' };
    this.heartbeat = setInterval(this.checkAlive, PING_INTERVAL_MS);
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.wake);
    this.connect();
  }

  /** Lost if we're offline, so screens wait for the next view to confirm it. */
  act(action: Action): void {
    this.send({ v: PROTOCOL_VERSION, type: 'action', action });
  }

  /** Gives up the seat (in the lobby) and disconnects. */
  leave(): void {
    this.send({ v: PROTOCOL_VERSION, type: 'leave' });
    const peer = this.peer;
    this.peer = null;
    this.stop();
    setTimeout(() => peer?.destroy(), 300);
  }

  /** Disconnects but keeps the seat. */
  stop(): void {
    clearInterval(this.heartbeat);
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.wake);
    this.dropPeer();
  }

  // Every attempt uses a fresh Peer: slower than reusing one, but never stuck in a bad state.
  private connect(): void {
    this.dropPeer();
    const peer = new Peer(peerOptions());
    this.peer = peer;
    const current = () => this.peer === peer;
    this.attemptLimit = setTimeout(() => this.lost(), ATTEMPT_LIMIT_MS);

    peer.on('open', () => {
      // Also fires if the signalling server reconnects, when we may already have a connection.
      if (!current() || this.conn) return;
      const conn = peer.connect(hostPeerId(this.seat.code), { reliable: true });
      this.conn = conn;
      conn.on('open', () => {
        if (!current()) return;
        this.lastHeard = Date.now();
        this.send({
          v: PROTOCOL_VERSION,
          type: 'join',
          token: this.seat.token,
          name: this.seat.name,
        });
      });
      conn.on('data', (data) => current() && this.received(data as HostMessage));
      conn.on('close', () => current() && this.lost());
      conn.on('error', () => current() && this.lost());
    });
    peer.on('error', (error) => {
      if (!current() || this.conn?.open) return;
      if (error.type === 'peer-unavailable' && !this.resuming) this.fail('not-found');
      else this.lost();
    });
  }

  private received(message: HostMessage): void {
    this.lastHeard = Date.now();
    if (message.type === 'view') {
      clearTimeout(this.attemptLimit);
      this.failures = 0;
      this.resuming = true;
      this.view = message.view;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.seat));
      this.setStatus({ kind: 'connected' });
    } else if (message.type === 'error') {
      this.fail(message.reason);
    }
  }

  private lost(): void {
    this.dropPeer();
    const backoff = Math.min(500 * 2 ** this.failures++, MAX_BACKOFF_MS);
    this.retry = setTimeout(() => this.connect(), backoff);
    this.setStatus({ kind: this.resuming ? 'reconnecting' : 'connecting' });
  }

  private fail(reason: RejectReason | 'not-found'): void {
    this.stop();
    this.setStatus({ kind: 'failed', reason });
  }

  private checkAlive = (): void => {
    if (!this.conn?.open) return;
    if (Date.now() - this.lastHeard > SILENCE_LIMIT_MS) this.lost();
    else this.send({ v: PROTOCOL_VERSION, type: 'ping' });
  };

  /** The phone was unlocked or got its network back: don't wait for the next timer. */
  private wake = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (this.conn?.open) {
      this.checkAlive();
    } else if (!this.peer) {
      this.failures = 0;
      this.connect();
    }
  };

  private dropPeer(): void {
    clearTimeout(this.retry);
    clearTimeout(this.attemptLimit);
    const peer = this.peer;
    // Cleared first so events fired by destroy() are ignored.
    this.peer = null;
    this.conn = null;
    peer?.destroy();
  }

  private send(message: ClientMessage): void {
    if (this.conn?.open) void this.conn.send(message);
  }

  private setStatus(status: ClientStatus): void {
    this.status = status;
    this.onChange();
  }
}
