import { PROTOCOL_VERSION } from './protocol';

/** No vowels, so random codes don't spell words. */
export const CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_LENGTH = 4;

export function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // Slightly uneven (256 isn't a multiple of 20), which doesn't matter here.
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** Tidies whatever was typed into (part of) a code. */
export function normalizeCode(input: string): string {
  return Array.from(input.toUpperCase())
    .filter((c) => CODE_ALPHABET.includes(c))
    .slice(0, CODE_LENGTH)
    .join('');
}

export function hostPeerId(code: string): string {
  return `mattbox-v${PROTOCOL_VERSION}-${code}`;
}

/** crypto.randomUUID needs HTTPS; this also works over plain http on a home network. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
