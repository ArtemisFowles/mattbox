import Peer, { type DataConnection } from 'peerjs';
import { createRoom, restore, type RoomState } from '../engine/room';
import { hostPeerId, randomCode, randomToken } from './code';
import { HostRoom, type Link } from './hostRoom';
import { peerOptions } from './peerConfig';

const STORAGE_KEY = 'mattbox:host:2';
const TICK_MS = 250;
const SAVE_MS = 1_000;
/** If the laptop slept, the game clocks lose at most this much. */
const MAX_TICK_MS = 2_000;
const RETRY_MS = 2_000;
const OPEN_LIMIT_MS = 5_000;

interface SavedHost {
  /** Lets the signalling server recognise us after a refresh and hand the same ID back. */
  peerToken: string;
  state: RoomState;
}

export type HostStatus = 'opening' | 'open' | 'offline';

function loadSaved(): SavedHost | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function hasSavedHost(): boolean {
  return loadSaved() !== null;
}

/** Runs the room on the main screen: owns the PeerJS host ID and survives a page refresh. */
export class Host {
  readonly room: HostRoom;
  status: HostStatus = 'opening';

  private peer: Peer | null = null;
  private peerToken: string;
  /** Until a code has been ours once, a clash just means picking another. */
  private codeIsOurs: boolean;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private openLimit: ReturnType<typeof setTimeout> | undefined;
  private ticker: ReturnType<typeof setInterval>;
  private lastTick = Date.now();
  private lastSave = 0;
  private stopped = false;

  constructor(private onChange: () => void) {
    const saved = loadSaved();
    this.codeIsOurs = saved !== null;
    this.peerToken = saved?.peerToken ?? randomToken();
    this.room = new HostRoom(saved ? restore(saved.state) : createRoom(randomCode()), () =>
      this.changed(),
    );
    this.ticker = setInterval(() => this.tick(), TICK_MS);
    this.connect();
  }

  /** Ends the room for good. */
  close(): void {
    this.stopped = true;
    clearTimeout(this.retry);
    clearTimeout(this.openLimit);
    clearInterval(this.ticker);
    sessionStorage.removeItem(STORAGE_KEY);
    this.room.closeAll();
    // Give the goodbye messages a moment to go out.
    const peer = this.peer;
    setTimeout(() => peer?.destroy(), 500);
  }

  private tick(): void {
    const now = Date.now();
    const elapsed = Math.min(now - this.lastTick, MAX_TICK_MS);
    this.lastTick = now;
    this.room.sweep();
    this.room.tick(elapsed);
    if (now - this.lastSave >= SAVE_MS) this.save();
  }

  private connect(): void {
    const peer = new Peer(hostPeerId(this.room.state.code), {
      ...peerOptions(),
      token: this.peerToken,
    });
    this.peer = peer;
    this.watchOpening(peer);

    peer.on('open', () => {
      clearTimeout(this.openLimit);
      this.codeIsOurs = true;
      this.setStatus('open');
    });
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('error', (error) => {
      if (error.type === 'unavailable-id' && !this.codeIsOurs) {
        this.room.state = createRoom(randomCode());
        this.scheduleRetry(0);
      } else if (peer.destroyed || peer.disconnected) {
        this.setStatus('offline');
        this.scheduleRetry();
      }
      // Anything else concerns a single phone, which will retry by itself.
    });
    // Phones already connected stay connected; this only stops new ones finding us.
    peer.on('disconnected', () => {
      if (this.stopped || peer !== this.peer) return;
      this.setStatus('offline');
      this.scheduleRetry();
    });
  }

  private scheduleRetry(delay = RETRY_MS): void {
    if (this.stopped) return;
    clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      const peer = this.peer;
      if (!peer || peer.destroyed) this.connect();
      else if (peer.disconnected) {
        this.watchOpening(peer);
        peer.reconnect();
      }
    }, delay);
  }

  /**
   * If the server still holds our previous, dead connection (say the Wi-Fi dropped), it accepts
   * the new one but never says "open". Hanging up clears the old entry, so the next try works.
   */
  private watchOpening(peer: Peer): void {
    clearTimeout(this.openLimit);
    this.openLimit = setTimeout(() => {
      if (!peer.open && !peer.disconnected) peer.disconnect();
    }, OPEN_LIMIT_MS);
  }

  private accept(conn: DataConnection): void {
    const link: Link = {
      send: (message) => {
        if (conn.open) void conn.send(message);
      },
      close: () => {
        setTimeout(() => conn.close(), 300);
      },
    };
    conn.on('open', () => this.room.opened(link));
    conn.on('data', (data) => this.room.received(link, data));
    conn.on('close', () => this.room.closed(link));
    conn.on('error', () => this.room.closed(link));
  }

  private setStatus(status: HostStatus): void {
    if (this.stopped) return;
    this.status = status;
    this.changed();
  }

  private changed(): void {
    if (this.stopped) return;
    this.save();
    this.onChange();
  }

  private save(): void {
    if (!this.codeIsOurs) return;
    this.lastSave = Date.now();
    const saved: SavedHost = { peerToken: this.peerToken, state: this.room.state };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }
}
