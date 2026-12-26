import type { PeerOptions } from 'peerjs';

/**
 * The one place that decides which signalling server to use. With no settings this is PeerJS's
 * free public server. Set VITE_PEER_HOST (and optionally _PORT, _PATH, _SECURE) to use your own.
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
