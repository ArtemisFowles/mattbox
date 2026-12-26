import type { PeerOptions } from 'peerjs';

/** Keeps our rooms apart from other apps on the public server. Bump it if old pages can't join. */
const PREFIX = 'mattbox-v2-';
/** No vowels, so random codes don't spell words. */
const ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';

export const hostPeerId = (code: string) => PREFIX + code;

const randomBytes = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)));

export const newCode = () => randomBytes(4).map((b) => ALPHABET[b % ALPHABET.length]).join('');

/** crypto.randomUUID needs HTTPS; this also works over plain http on a home network. */
export const newToken = () => randomBytes(16).map((b) => b.toString(16).padStart(2, '0')).join('');

/** Tidies whatever was typed into (part of) a code. */
export const tidyCode = (input: string) =>
  Array.from(input.toUpperCase()).filter((c) => ALPHABET.includes(c)).slice(0, 4).join('');

/**
 * Which signalling server to use. With no settings this is PeerJS's free public server.
 * Set VITE_PEER_HOST (and optionally _PORT, _PATH, _SECURE) to use your own.
 */
export function peerOptions(): PeerOptions {
  const env = import.meta.env;
  if (!env.VITE_PEER_HOST) return {};
  return {
    host: env.VITE_PEER_HOST,
    port: Number(env.VITE_PEER_PORT ?? 443),
    path: env.VITE_PEER_PATH ?? '/',
    secure: env.VITE_PEER_SECURE !== 'false',
  };
}
