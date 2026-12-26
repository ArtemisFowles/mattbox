import type { JoinError, PlayerView } from '../engine/room';

export const PROTOCOL_VERSION = 1;

/** Phones ping this often; either side treats a longer silence as a dropped connection. */
export const PING_INTERVAL_MS = 2_000;
export const SILENCE_LIMIT_MS = 8_000;

export type ClientMessage =
  | { v: number; type: 'join'; token: string; name: string }
  | { v: number; type: 'leave' }
  | { v: number; type: 'ping' };

/** `removed` and `replaced` can arrive at any time; the others answer a join. */
export type RejectReason = JoinError | 'version' | 'removed' | 'replaced';

export type HostMessage =
  | { type: 'view'; view: PlayerView }
  | { type: 'error'; reason: RejectReason }
  | { type: 'pong' };

/** Checks untrusted data from a phone. Returns null for anything malformed. */
export function parseClientMessage(data: unknown): ClientMessage | null {
  if (typeof data !== 'object' || data === null) return null;
  const { v, type, token, name } = data as Record<string, unknown>;
  if (typeof v !== 'number') return null;
  switch (type) {
    case 'join':
      if (typeof token !== 'string' || token.length < 16 || token.length > 64) return null;
      if (typeof name !== 'string' || name.length > 100) return null;
      return { v, type, token, name };
    case 'leave':
    case 'ping':
      return { v, type };
    default:
      return null;
  }
}
