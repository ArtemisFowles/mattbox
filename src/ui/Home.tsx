import { useState } from 'preact/hooks';
import { MAX_NAME_LENGTH, cleanName } from '../engine/room';
import { CODE_LENGTH, normalizeCode } from '../net/code';

interface Props {
  initialCode: string;
  initialName: string;
  message: string;
  onHost: () => void;
  onJoin: (code: string, name: string) => void;
}

export function Home({ initialCode, initialName, message, onHost, onJoin }: Props) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(initialName);
  const ready = code.length === CODE_LENGTH && cleanName(name) !== '';

  return (
    <main class="home">
      <h1>Flood the Lock</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onJoin(code, cleanName(name));
        }}
      >
        {message && <p class="banner" role="alert">{message}</p>}
        <label>
          Room code
          <input
            class="code-input"
            name="code"
            value={code}
            onInput={(e) => {
              // Written back directly: if the tidied value is unchanged, no re-render happens.
              const tidy = normalizeCode(e.currentTarget.value);
              e.currentTarget.value = tidy;
              setCode(tidy);
            }}
            autocomplete="off"
            autocapitalize="characters"
            spellcheck={false}
          />
        </label>
        <label>
          Your name
          <input
            name="name"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onInput={(e) => setName(e.currentTarget.value)}
            autocomplete="off"
          />
        </label>
        <button class="primary" disabled={!ready}>Join</button>
      </form>
      <p class="hint">Setting up the main screen?</p>
      <button onClick={onHost}>Host a game on this device</button>
    </main>
  );
}
