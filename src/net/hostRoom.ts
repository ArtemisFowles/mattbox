import * as room from '../engine/room';
import type { RoomState } from '../engine/room';
import {
  PROTOCOL_VERSION,
  SILENCE_LIMIT_MS,
  parseClientMessage,
  type HostMessage,
  type RejectReason,
} from './protocol';

/** One phone's connection. PeerJS in the real game, a fake in tests. */
export interface Link {
  send(message: HostMessage): void;
  /** Must deliver anything already sent before closing. */
  close(): void;
}

interface LinkInfo {
  playerId: string | null;
  lastSeen: number;
}

/** Connects phones to the room state. Knows nothing about PeerJS. */
export class HostRoom {
  private links = new Map<Link, LinkInfo>();

  constructor(
    public state: RoomState,
    private onChange: (state: RoomState) => void,
    private now: () => number = Date.now,
  ) {}

  opened(link: Link): void {
    this.links.set(link, { playerId: null, lastSeen: this.now() });
  }

  received(link: Link, data: unknown): void {
    const info = this.links.get(link);
    const message = parseClientMessage(data);
    if (!info || !message) return;
    info.lastSeen = this.now();

    if (message.v !== PROTOCOL_VERSION) return this.reject(link, 'version');
    switch (message.type) {
      case 'ping':
        return link.send({ type: 'pong' });
      case 'join':
        return this.join(link, info, message.token, message.name);
      case 'leave':
        if (info.playerId && this.state.phase === 'lobby') this.remove(info.playerId);
        return;
    }
  }

  closed(link: Link): void {
    const info = this.links.get(link);
    if (!info) return;
    this.links.delete(link);
    if (info.playerId) this.update(room.setConnected(this.state, info.playerId, false));
  }

  /** Drops connections that have gone quiet. WebRTC can take far longer to notice by itself. */
  sweep(): void {
    const cutoff = this.now() - SILENCE_LIMIT_MS;
    for (const [link, info] of [...this.links]) {
      if (info.lastSeen >= cutoff) continue;
      this.closed(link);
      link.close();
    }
  }

  remove(playerId: string): void {
    const link = this.linkOf(playerId);
    if (link) this.reject(link, 'removed');
    this.update(room.removePlayer(this.state, playerId));
  }

  setLocked(locked: boolean): void {
    this.update({ ...this.state, locked });
  }

  start(): void {
    this.update(room.start(this.state));
  }

  backToLobby(): void {
    this.update({ ...this.state, phase: 'lobby' });
  }

  private join(link: Link, info: LinkInfo, token: string, name: string): void {
    if (info.playerId) return;
    const result = room.join(this.state, token, name);
    if ('error' in result) return this.reject(link, result.error);

    // The same phone reconnecting, or the same seat opened in a second tab: newest wins.
    const previous = this.linkOf(result.playerId);
    if (previous) this.reject(previous, 'replaced');

    info.playerId = result.playerId;
    this.update(result.state);
  }

  private reject(link: Link, reason: RejectReason): void {
    this.links.delete(link);
    link.send({ type: 'error', reason });
    link.close();
  }

  private linkOf(playerId: string): Link | undefined {
    for (const [link, info] of this.links) if (info.playerId === playerId) return link;
    return undefined;
  }

  private update(state: RoomState): void {
    this.state = state;
    this.onChange(state);
    for (const [link, info] of this.links) {
      if (info.playerId) link.send({ type: 'view', view: room.viewFor(state, info.playerId) });
    }
  }
}
