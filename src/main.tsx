import { render } from 'preact';
import { useState } from 'preact/hooks';
import { loadSeat, makeSeat, type Seat } from './net/client';
import { CODE_LENGTH, normalizeCode } from './net/code';
import { hasSavedHost } from './net/host';
import { Home } from './ui/Home';
import { HostScreen } from './ui/HostScreen';
import { PlayerScreen } from './ui/PlayerScreen';
import './ui/style.css';

type Screen =
  | { kind: 'home'; message: string }
  | { kind: 'host' }
  | { kind: 'player'; seat: Seat; resuming: boolean };

const urlCode = () => normalizeCode(new URLSearchParams(location.search).get('room') ?? '');

/** Keeping the code in the URL is what lets a refreshed phone rejoin without asking. */
function setUrl(code: string | null): void {
  history.replaceState(null, '', code ? `?room=${code}` : location.pathname);
}

function firstScreen(): Screen {
  const code = urlCode();
  const seat = loadSeat();
  if (code.length === CODE_LENGTH) {
    return seat?.code === code ? { kind: 'player', seat, resuming: true } : { kind: 'home', message: '' };
  }
  return hasSavedHost() ? { kind: 'host' } : { kind: 'home', message: '' };
}

/** Refills the form when a join fails. */
let lastCode = '';

function App() {
  const [screen, setScreen] = useState(firstScreen);

  switch (screen.kind) {
    case 'host':
      return <HostScreen onExit={() => setScreen({ kind: 'home', message: '' })} />;
    case 'player':
      return (
        <PlayerScreen
          seat={screen.seat}
          resuming={screen.resuming}
          onExit={(message = '') => {
            setUrl(null);
            setScreen({ kind: 'home', message });
          }}
        />
      );
    case 'home':
      return (
        <Home
          initialCode={urlCode() || (screen.message ? lastCode : '')}
          initialName={loadSeat()?.name ?? ''}
          message={screen.message}
          onHost={() => {
            setUrl(null);
            setScreen({ kind: 'host' });
          }}
          onJoin={(code, name) => {
            lastCode = code;
            setUrl(code);
            setScreen({ kind: 'player', seat: makeSeat(code, name), resuming: false });
          }}
        />
      );
  }
}

render(<App />, document.getElementById('app')!);
