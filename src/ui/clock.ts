import { useEffect, useRef, useState } from 'preact/hooks';
import type { PublicGame } from '../engine/game';

/** Counts both clocks down locally from the last update, so nobody has to send every second. */
export function useClocks(game: PublicGame): { timeMs: number; oxygenMs: number } {
  const synced = useRef({ game, at: performance.now() });
  if (synced.current.game !== game) synced.current = { game, at: performance.now() };
  const [, redraw] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, []);

  const elapsed = performance.now() - synced.current.at;
  return {
    timeMs: Math.max(0, game.timeMs - (game.paused ? 0 : elapsed)),
    oxygenMs: Math.max(0, game.oxygenMs - (game.oxygenRunning ? elapsed : 0)),
  };
}

export const seconds = (ms: number) => Math.ceil(ms / 1_000);

export function minutes(ms: number): string {
  const total = seconds(ms);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
