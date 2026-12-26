import { ROOMS, type RoomKind } from '../content/prompts';
import {
  DRAWING_SIZE,
  MAX_ANSWER_LENGTH,
  MAX_DRAWING_NUMBERS,
  type Action,
  type Answer,
} from '../engine/game';
import { MAX_PLAYERS, type JoinError, type PlayerView } from '../engine/room';

export const PROTOCOL_VERSION = 1;

/** Phones ping this often; either side treats a longer silence as a dropped connection. */
export const PING_INTERVAL_MS = 2_000;
export const SILENCE_LIMIT_MS = 8_000;

export type ClientMessage =
  | { v: number; type: 'join'; token: string; name: string }
  | { v: number; type: 'action'; action: Action }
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
  const { v, type, token, name, action } = data as Record<string, unknown>;
  if (typeof v !== 'number') return null;
  switch (type) {
    case 'join':
      if (typeof token !== 'string' || token.length < 16 || token.length > 64) return null;
      if (typeof name !== 'string' || name.length > 100) return null;
      return { v, type, token, name };
    case 'action': {
      const parsed = parseAction(action);
      return parsed && { v, type, action: parsed };
    }
    case 'leave':
    case 'ping':
      return { v, type };
    default:
      return null;
  }
}

/** Only checks shapes. Whether a move is allowed right now is the engine's job. */
function parseAction(data: unknown): Action | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, room, tested, target, answer, accused, yes } = data as Record<string, unknown>;
  switch (type) {
    case 'ready':
    case 'endDiscussion':
      return { type };
    case 'pick':
      if (typeof room !== 'string' || !Object.hasOwn(ROOMS, room) || !isIdList(tested)) return null;
      return { type, room: room as RoomKind, tested };
    case 'tamper':
      return typeof target === 'string' ? { type, target } : null;
    case 'answer': {
      const parsed = parseAnswer(answer);
      return parsed && { type, answer: parsed };
    }
    case 'pull':
      return isIdList(accused) ? { type, accused } : null;
    case 'vote':
      return typeof yes === 'boolean' ? { type, yes } : null;
    default:
      return null;
  }
}

function isIdList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.length <= MAX_PLAYERS && value.every((v) => typeof v === 'string')
  );
}

function parseAnswer(data: unknown): Answer | null {
  if (typeof data !== 'object' || data === null) return null;
  const { kind, text, index, strokes } = data as Record<string, unknown>;
  switch (kind) {
    case 'text': {
      if (typeof text !== 'string' || text.length > 1_000) return null;
      const tidy = text.replace(/[\p{C}\s]+/gu, ' ').trim();
      return tidy ? { kind, text: Array.from(tidy).slice(0, MAX_ANSWER_LENGTH).join('') } : null;
    }
    case 'choice':
    case 'scale':
      return Number.isInteger(index) && (index as number) >= 0
        ? { kind, index: index as number }
        : null;
    case 'drawing': {
      if (!Array.isArray(strokes) || strokes.length === 0) return null;
      let total = 0;
      for (const stroke of strokes) {
        if (!Array.isArray(stroke) || stroke.length < 2 || stroke.length % 2 !== 0) return null;
        total += stroke.length;
        if (total > MAX_DRAWING_NUMBERS) return null;
        if (!stroke.every((n) => Number.isInteger(n) && n >= 0 && n <= DRAWING_SIZE)) return null;
      }
      return { kind, strokes: strokes as number[][] };
    }
    default:
      return null;
  }
}
