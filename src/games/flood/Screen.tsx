import { minutes, seconds, useClocks } from './clock';
import { Drawing } from './Drawing';
import type { OverReason, PublicGame, Revealed } from './engine';
import { ROOMS } from './prompts';

const LOW_OXYGEN_MS = 120_000;

const REASONS: Record<OverReason, string> = {
  caught: 'Every mimic was in the lock when it flooded.',
  wrong: 'You flooded the lock with an innocent inside.',
  oxygen: 'The oxygen ran out.',
  pulls: 'Everyone has used their lever pull, and the mimics are still aboard.',
};

interface Props {
  game: PublicGame;
  answers: Revealed[];
  name: (id: string) => string;
}

/** The TV. Everything here is visible to all players. */
export function Screen(props: Props) {
  const { game, name } = props;
  const { oxygenMs, timeMs } = useClocks(game);
  return (
    <>
      <div class="oxygen">
        <span>Oxygen{!game.oxygenRunning && !game.over && ' (held)'}</span>
        <strong class={oxygenMs < LOW_OXYGEN_MS ? 'low' : ''} data-testid="oxygen">{minutes(oxygenMs)}</strong>
        {game.pullsUsed.length > 0 && <span>Lever used: {game.pullsUsed.map(name).join(', ')}</span>}
      </div>
      <section data-phase={game.phase}>
        <Stage {...props} timeMs={timeMs} />
      </section>
    </>
  );
}

function Stage({ game, answers, name, timeMs }: Props & { timeMs: number }) {
  const { test, vote, over } = game;
  const list = (ids: string[]) => new Intl.ListFormat('en').format(ids.map(name));
  const mimics = game.mimicCount === 1 ? '1 mimic' : `${game.mimicCount} mimics`;
  const timer = <p class="timer">{seconds(timeMs)}</p>;

  switch (game.phase) {
    case 'intro':
      return (
        <>
          <h1>{mimics} aboard. Find {game.mimicCount === 1 ? 'it' : 'them all'}.</h1>
          <p class="big">Check your phone in secret, then press Ready.</p>
          <p>{game.ready.length} of {game.playerCount} ready</p>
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
          <p>{vote!.voted.length} of {game.playerCount - vote!.accused.length} voted</p>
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
