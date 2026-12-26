import { useEffect, useMemo, useState } from 'preact/hooks';
import { renderSVG } from 'uqr';
import { MAX_PLAYERS, MIN_PLAYERS, startBlocker, type RoomState } from '../engine/room';
import { Host } from '../net/host';
import { useRerender, useWakeLock } from './hooks';

export function HostScreen({ onExit }: { onExit: () => void }) {
  const rerender = useRerender();
  const [host, setHost] = useState<Host | null>(null);
  useWakeLock();
  useEffect(() => {
    setHost(new Host(rerender));
  }, []);

  if (!host) return null;
  const { state } = host.room;

  if (host.status === 'opening') {
    return <main class="center"><p class="big">Opening the airlock…</p></main>;
  }

  const end = () => {
    if (!confirm('End this room for everyone?')) return;
    host.close();
    onExit();
  };

  return (
    <main class="host">
      {host.status === 'offline' && (
        <p class="banner" role="status">
          Can't reach the connection server, retrying. Connected players are fine, but nobody new can join.
        </p>
      )}
      {state.phase === 'lobby' ? <Lobby host={host} state={state} /> : <Playing host={host} state={state} />}
      <button class="quiet" onClick={end}>End room</button>
    </main>
  );
}

function Lobby({ host, state }: { host: Host; state: RoomState }) {
  const base = `${location.origin}${location.pathname}`;
  const joinUrl = `${base}?room=${state.code}`;
  const qr = useMemo(() => renderSVG(joinUrl, { border: 2 }), [joinUrl]);
  const blocker = startBlocker(state);
  const missing = MIN_PLAYERS - state.players.length;

  return (
    <>
      <section class="join-info">
        <div class="qr" role="img" aria-label={`QR code for ${joinUrl}`} dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <p>Scan to join, or go to</p>
          <p class="url">{base.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
          <p>and enter</p>
          <p class="code" data-testid="code">{state.code}</p>
          {['localhost', '127.0.0.1'].includes(location.hostname) && (
            <p class="hint">Phones can't open "localhost". Open this page using the laptop's network address.</p>
          )}
        </div>
      </section>

      <section>
        <h2>Crew {state.players.length}/{MAX_PLAYERS}{state.locked && ' · Room locked'}</h2>
        <PlayerList state={state} onRemove={(id) => host.room.remove(id)} />
      </section>

      <section class="actions">
        <button class="primary" disabled={blocker !== null} onClick={() => host.room.start()}>Start game</button>
        <button onClick={() => host.room.setLocked(!state.locked)}>{state.locked ? 'Unlock room' : 'Lock room'}</button>
        <p class="hint" role="status">
          {blocker === 'too-few' && `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}`}
          {blocker === 'disconnected' && 'Someone has lost connection. Wait for them or remove them.'}
        </p>
      </section>
    </>
  );
}

function Playing({ host, state }: { host: Host; state: RoomState }) {
  return (
    <>
      <h1>The hatch is sealed</h1>
      <p>The game itself comes next. Phones can still drop out and rejoin room <b>{state.code}</b>.</p>
      <PlayerList state={state} />
      <button onClick={() => host.room.backToLobby()}>Back to lobby</button>
    </>
  );
}

function PlayerList({ state, onRemove }: { state: RoomState; onRemove?: (id: string) => void }) {
  return (
    <ul class="players">
      {state.players.map((p) => (
        <li key={p.id} class={p.connected ? '' : 'away'} data-color={p.color}>
          <span class="name">{p.name}</span>
          {!p.connected && <span class="tag">Reconnecting…</span>}
          {onRemove && <button class="remove" aria-label={`Remove ${p.name}`} onClick={() => onRemove(p.id)}>×</button>}
        </li>
      ))}
    </ul>
  );
}
