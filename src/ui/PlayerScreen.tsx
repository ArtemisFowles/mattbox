import { useEffect, useState } from 'preact/hooks';
import { Client, type ClientStatus, type Seat } from '../net/client';
import { useRerender, useWakeLock } from './hooks';
import { PhoneGame } from './PhoneGame';

type FailReason = Extract<ClientStatus, { kind: 'failed' }>['reason'];

const FAILURES: Record<FailReason, string> = {
  'not-found': "Can't find that room. Check the code on the main screen.",
  'bad-name': 'Please enter a name.',
  'name-taken': 'Someone already has that name. Pick another.',
  full: 'That room is full.',
  locked: 'That room is locked. Ask the host to unlock it.',
  started: 'That game has already started.',
  version: 'This page is out of date. Refresh and try again.',
  removed: "You're no longer in that room.",
  replaced: 'You joined from another tab or window. Join again to play here.',
};

interface Props {
  seat: Seat;
  resuming: boolean;
  onExit: (message?: string) => void;
}

export function PlayerScreen({ seat, resuming, onExit }: Props) {
  const rerender = useRerender();
  const [client, setClient] = useState<Client | null>(null);
  useWakeLock();
  useEffect(() => {
    const next = new Client(seat, resuming, () => {
      if (next.status.kind === 'failed') onExit(FAILURES[next.status.reason]);
      else rerender();
    });
    setClient(next);
    return () => next.stop();
  }, []);

  if (!client) return null;
  const { status, view } = client;
  const leave = () => {
    client.leave();
    onExit();
  };

  if (!view) {
    return (
      <main class="center">
        <p class="big" role="status">{status.kind === 'reconnecting' ? 'Rejoining' : 'Joining'} room {seat.code}…</p>
        <button onClick={leave}>Cancel</button>
      </main>
    );
  }

  const me = view.players.find((p) => p.id === view.you);
  return (
    <main class="player">
      {status.kind === 'reconnecting' && <p class="banner" role="status">Connection lost. Reconnecting…</p>}
      <header class="who">
        <span class="badge" data-color={me?.color}>{me?.name}</span>
        <span class="hint">Room {view.code}</span>
      </header>
      {view.game ? (
        <PhoneGame view={view} act={(action) => client.act(action)} online={status.kind === 'connected'} />
      ) : (
        <>
          <p class="big">You're aboard</p>
          <p>Waiting for the game to start. {view.players.length} in the room.</p>
          <button onClick={leave}>Leave</button>
        </>
      )}
    </main>
  );
}
