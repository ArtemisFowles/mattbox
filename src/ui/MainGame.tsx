import { useMemo } from 'preact/hooks';
import { ROOMS } from '../content/prompts';
import { publicGame, revealedAnswers, type OverReason, type PublicGame, type Revealed } from '../engine/game';
import { startBlocker, type RoomState } from '../engine/room';
import type { HostRoom } from '../net/hostRoom';
import { minutes, seconds, useClocks } from './clock';
import { Drawing } from './Drawing';

const LOW_OXYGEN_MS = 120_000;

const REASONS: Record<OverReason, string> = {
  caught: 'Every mimic was in the lock when it flooded.',
  wrong: 'You flooded the lock with an innocent inside.',
  oxygen: 'The oxygen ran out.',
  pulls: 'Everyone has used their lever pull, and the mimics are still aboard.',
};

/** The shared laptop screen. Everything here is visible to all players. */
export function MainGame({ room, state }: { room: HostRoom; state: RoomState }) {
  // `state` changes on every tick, but only a new rev means there is something new to show.
  const rev = state.game!.rev;
  const game = useMemo(() => publicGame(state.game!), [rev]);
  const answers = useMemo(() => revealedAnswers(state.game!), [rev]);
  const { oxygenMs, timeMs } = useClocks(game);
  const name = (id: string) => state.players.find((p) => p.id === id)?.name ?? '?';
  const quit = () => {
    if (game.over || confirm('Abandon this game and go back to the lobby?')) room.backToLobby();
  };

  return (
    <>
      <header class="status">
        <div class={`oxygen ${oxygenMs < LOW_OXYGEN_MS ? 'low' : ''}`}>
          <span class="hint">Oxygen{!game.oxygenRunning && !game.over && ' (held)'}</span>
          <strong data-testid="oxygen">{minutes(oxygenMs)}</strong>
        </div>
        <Roster game={game} state={state} />
        <div class="row">
          {!game.over && (
            <button onClick={() => room.setPaused(!game.paused)}>{game.paused ? 'Resume' : 'Pause'}</button>
          )}
          <button onClick={quit}>Lobby</button>
        </div>
      </header>
      {game.paused && <p class="banner" role="status">Paused. Press Resume when everyone is ready.</p>}
      <section class="stage" data-phase={game.phase}>
        <Stage game={game} answers={answers} name={name} timeMs={timeMs} playerCount={state.players.length} />
        {game.over && (
          <button class="primary" disabled={startBlocker(state) !== null} onClick={() => room.start()}>
            Play again
          </button>
        )}
      </section>
    </>
  );
}

function Roster({ game, state }: { game: PublicGame; state: RoomState }) {
  return (
    <ul class="players compact">
      {state.players.map((p) => (
        <li key={p.id} class={p.connected ? '' : 'away'} data-color={p.color}>
          <span class="name">{p.name}</span>
          {!game.over && game.round > 0 && p.id === game.captain && <span class="tag">Captain</span>}
          {game.pullsUsed.includes(p.id) && <span class="tag">Lever used</span>}
          {!p.connected && <span class="tag">Away</span>}
        </li>
      ))}
    </ul>
  );
}

interface StageProps {
  game: PublicGame;
  answers: Revealed[];
  name: (id: string) => string;
  timeMs: number;
  playerCount: number;
}

function Stage({ game, answers, name, timeMs, playerCount }: StageProps) {
  const { test, vote, over } = game;
  const list = (ids: string[]) => new Intl.ListFormat('en').format(ids.map(name));
  const mimics = game.mimicCount === 1 ? '1 mimic' : `${game.mimicCount} mimics`;
  const timer = <p class="timer">{seconds(timeMs)}</p>;

  switch (game.phase) {
    case 'intro':
      return (
        <>
          <h1>{mimics} aboard. Find {game.mimicCount === 1 ? 'it' : 'them all'}.</h1>
          <ol class="rules">
            <li>Each round, the captain sends {game.testedCount} people to a test room.</li>
            <li>Crew all get the same prompt. Mimics get a different one and have to bluff.</li>
            <li>Mimics can secretly tamper with a test, so an innocent person may get the wrong prompt without knowing.</li>
            <li>When you're sure, pull the lever and accuse {mimics}. Everyone not accused must agree.</li>
            <li>You get one pull each. Flood the lock with an innocent inside, or run out of oxygen, and the mimics win.</li>
          </ol>
          <p class="big">Check your phone in secret, then press Ready. {game.ready.length} ready.</p>
        </>
      );
    case 'pick':
      return (
        <>
          <p class="hint">Round {game.round}</p>
          <h1>Captain {name(game.captain)} is choosing a test</h1>
          <p>They pick a room and {game.testedCount} people to send in.</p>
          {timer}
        </>
      );
    case 'seal':
      return (
        <>
          <h1>{list(test!.tested)} to the {ROOMS[test!.room].name}</h1>
          <p class="big">Sealing the doors. Everyone, look at your phone and tap who you suspect.</p>
          {timer}
        </>
      );
    case 'test':
      return (
        <>
          <h1>{ROOMS[test!.room].name}: test in progress</h1>
          <p class="big">{list(test!.tested)}: answer on your phones. No talking!</p>
          <p>{test!.answered.length} of {test!.tested.length} done</p>
          {timer}
        </>
      );
    case 'reveal':
    case 'discuss':
      return (
        <>
          <p class="hint">{ROOMS[test!.room].name}</p>
          <h1>{game.prompt ?? 'What did they answer?'}</h1>
          <ul class="answers">
            {answers.map(({ id, answer, text }) => (
              <li key={id}>
                <b>{name(id)}</b>
                {answer?.kind === 'drawing' ? (
                  <Drawing strokes={answer.strokes} label={`${name(id)}'s drawing`} />
                ) : (
                  <span class={answer ? 'answer' : 'answer hint'}>{text}</span>
                )}
              </li>
            ))}
          </ul>
          {game.phase === 'discuss' && (
            <div class="talk">
              {timer}
              <p>Whose answer doesn't fit? Captain {name(game.captain)} can move on early.</p>
            </div>
          )}
        </>
      );
    case 'vote':
      return (
        <>
          <h1>{name(vote!.accuser)} pulled the lever on {list(vote!.accused)}!</h1>
          <p class="big">Everyone else must vote yes to flood the lock.</p>
          <p>{vote!.voted.length} of {playerCount - vote!.accused.length} voted</p>
          {timer}
        </>
      );
    case 'verdict': {
      const { passed, votes } = vote!.result!;
      const against = Object.keys(votes).filter((id) => !votes[id]);
      return passed ? (
        <>
          <h1>Unanimous. The lock is flooding…</h1>
          <p class="big">{list(vote!.accused)} {vote!.accused.length === 1 ? 'was' : 'were'} inside.</p>
        </>
      ) : (
        <>
          <h1>The lever locks. No flood.</h1>
          <p class="big">{against.length ? `Voted no: ${list(against)}` : 'Not everyone voted.'}</p>
          <p>{name(vote!.accuser)} has used their pull.</p>
        </>
      );
    }
    case 'over':
      return (
        <>
          <h1>{over!.winner === 'crew' ? 'The crew survive!' : 'The mimics win!'}</h1>
          <p class="big">{REASONS[over!.reason]}</p>
          <p class="big">{over!.mimics.length === 1 ? 'The mimic was' : 'The mimics were'} <b>{list(over!.mimics)}</b>.</p>
          {over!.tampers.length > 0 && (
            <div>
              <h2>Secret tampering</h2>
              <ul>
                {over!.tampers.map((t, i) => (
                  <li key={i}>Round {t.round}: {name(t.by)} swapped {t.by === t.target ? 'their own' : `${name(t.target)}'s`} prompt</li>
                ))}
              </ul>
            </div>
          )}
        </>
      );
  }
}
