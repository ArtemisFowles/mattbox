// Who may sit where. Each phone keeps a secret token that proves a seat is theirs. Everyone else only
// ever sees the seat's pid, so nobody can use what their phone was sent to take over another player.
export const COLORS = ['#d7263d', '#1b7fd1', '#23924a', '#e07a00', '#8338c4', '#00959c', '#d6348f', '#7a4a21', '#3d4fd6', '#6f8a00', '#5b6470', '#111111'];
export const MAX = COLORS.length;

const tidy = (text, max) => Array.from(String(text ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim()).slice(0, max).join('').trim();

// players: Map of pid -> player. Returns { p, isNew }, or { no: reason } if they can't come in.
export function takeSeat(players, hello, { playing = false, locked = false } = {}) {
  const token = String(hello.token ?? '');
  if (token.length < 16 || token.length > 64) return { no: 'old' };
  const all = [...players.values()], mine = all.find(p => p.token === token);
  const name = tidy(hello.name, 12) || 'Player', avatar = tidy(hello.avatar, 8) || '🙂';
  const taken = all.some(p => p !== mine && p.name.toLowerCase() === name.toLowerCase());
  if (mine) {
    // Always let someone back in, but only take on a new name if it is free.
    if (!taken) mine.name = name;
    mine.avatar = avatar;
    return { p: mine, isNew: false };
  }
  if (locked) return { no: 'locked' };
  if (taken) return { no: 'taken' };
  if (all.length >= MAX) {
    const gone = all.find(p => !p.online);
    if (!gone || playing) return { no: 'full' };
    players.delete(gone.pid);
  }
  const used = [...players.values()].map(p => p.color);
  const last = Math.max(0, ...all.map(p => Number(p.pid.slice(1))));
  const p = { pid: `p${last + 1}`, token, name, avatar, color: COLORS.find(c => !used.includes(c)), wins: 0, score: 0, k: 0, view: null, online: false };
  players.set(p.pid, p);
  return { p, isNew: true };
}
