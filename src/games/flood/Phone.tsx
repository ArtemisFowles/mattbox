import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { seconds, useClocks } from './clock';
import { DrawingPad } from './Drawing';
import { MAX_ANSWER_LENGTH, type Action, type Answer, type PrivateGame, type PublicGame } from './engine';
import { ROOMS, SCALE, type RoomKind } from './prompts';

/** Everything one player's phone is allowed to know. */
export interface PhoneView {
  type: 'flood';
  you: string;
  players: { id: string; name: string }[];
  game: PublicGame;
  me: PrivateGame;
}

/** Called by player.js, which knows nothing about Preact. */
export function mountPhone(el: HTMLElement, first: PhoneView, act: (action: Action) => void) {
  const update = (view: PhoneView) => render(<PhoneGame view={view} act={act} />, el);
  update(first);
  return { update, close: () => render(null, el) };
}

interface Props {
  view: PhoneView;
  act: (action: Action) => void;
}

type Shared = {
  game: PublicGame;
  me: PrivateGame;
  you: string;
  name: (id: string) => string;
  act: (action: Action) => void;
  suspects: string[];
  toggleSuspect: (id: string) => void;
};

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((other) => other !== id) : [...list, id];

function PhoneGame({ view, act }: Props) {
  const game = view.game;
  const [suspects, setSuspects] = useState<string[]>([]);
  const [accusing, setAccusing] = useState(false);
  const { timeMs } = useClocks(game);
  const canPull = (game.phase === 'pick' || game.phase === 'discuss') && !game.paused;
  const pullUsed = game.pullsUsed.includes(view.you);

  useEffect(() => {
    if (!canPull) setAccusing(false);
  }, [canPull]);

  const shared: Shared = {
    game,
    me: view.me,
    you: view.you,
    name: (id) => view.players.find((p) => p.id === id)?.name ?? '?',
    act,
    suspects,
    toggleSuspect: (id) => setSuspects((list) => toggle(list, id)),
  };
  const others = view.players.map((p) => p.id).filter((id) => id !== view.you);

  if (accusing) return <Accuse {...shared} others={others} onCancel={() => setAccusing(false)} />;

  return (
    <div class="deck" data-phase={game.phase}>
      {/* A new test or vote must never inherit the last one's half-finished input. */}
      <div class="panel" key={`${game.phase}-${game.round}-${game.pullsUsed.length}`}>
        <Panel {...shared} timeMs={timeMs} everyone={view.players.map((p) => p.id)} />
      </div>
      {game.phase !== 'intro' && game.phase !== 'over' && (
        <footer class="deck-footer">
          <RoleCard {...shared} />
          <button class="lever" disabled={!canPull || pullUsed} onClick={() => setAccusing(true)}>
            {pullUsed ? 'Lever used' : 'Pull the lever'}
          </button>
        </footer>
      )}
    </div>
  );
}

function Panel(props: Shared & { timeMs: number; everyone: string[] }) {
  const { game, me, you, name, act, timeMs } = props;
  const captain = game.captain === you;

  switch (game.phase) {
    case 'intro':
      return <Intro {...props} />;
    case 'pick':
      return captain ? <Pick {...props} /> : <Watch title={`Captain ${name(game.captain)} is choosing`} />;
    case 'seal':
      return <Seal {...props} />;
    case 'test':
      if (me.prompt && !me.answered) return <AnswerForm {...props} />;
      return <Watch title={me.answered ? 'Answer sent' : 'Test in progress'} />;
    case 'reveal':
      return <Watch title="Look at the TV" />;
    case 'discuss':
      return (
        <>
          <Watch title="Whose answer doesn't fit?" />
          {captain && (
            <button onClick={() => act({ type: 'endDiscussion' })}>End discussion</button>
          )}
        </>
      );
    case 'vote': {
      const { accused, accuser } = game.vote!;
      if (accused.includes(you)) return <Watch title={`${name(accuser)} is accusing you!`} text="You can't vote. Talk fast." />;
      if (me.myVote !== null) return <Watch title={me.myVote ? 'You voted yes' : 'You voted no'} />;
      return (
        <>
          <p class="big">Flood the lock with {new Intl.ListFormat('en').format(accused.map(name))} inside?</p>
          <button class="btn" onClick={() => act({ type: 'vote', yes: true })}>Yes, flood it</button>
          <button onClick={() => act({ type: 'vote', yes: false })}>No</button>
          <p class="timer">{seconds(timeMs)}</p>
        </>
      );
    }
    case 'verdict':
      return <Watch title={game.vote!.result!.passed ? 'The lock is flooding…' : 'The vote failed'} />;
    case 'over':
      return <Watch title={game.over!.winner === me.role ? 'You win!' : 'You lose'} text={`You were ${me.role === 'mimic' ? 'a mimic' : 'crew'}.`} />;
  }
}

function Watch({ title, text }: { title: string; text?: string }) {
  return (
    <>
      <p class="big">{title}</p>
      {text && <p>{text}</p>}
    </>
  );
}

/** Hidden until held, because people are sitting next to each other. */
function RoleCard({ me, name, onSeen }: Shared & { onSeen?: () => void }) {
  const [shown, setShown] = useState(false);
  const show = () => {
    setShown(true);
    onSeen?.();
  };
  const hide = () => setShown(false);
  const mates = me.mimic?.mates.map(name) ?? [];
  return (
    <button
      type="button"
      class={`peek ${shown ? 'on' : ''}`}
      onPointerDown={show}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && show()}
      onKeyUp={hide}
      onBlur={hide}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!shown && 'Hold to see your role'}
      {shown && (me.role === 'crew' ? 'You are crew' : `You are a mimic${mates.length ? `, with ${mates.join(' and ')}` : ''}`)}
    </button>
  );
}

function Intro(props: Shared) {
  const { game, you, act } = props;
  const [seen, setSeen] = useState(false);
  if (game.ready.includes(you)) return <Watch title="Ready" text="Waiting for the others." />;
  return (
    <>
      <p>Keep your phone hidden.</p>
      <RoleCard {...props} onSeen={() => setSeen(true)} />
      <button class="btn" disabled={!seen} onClick={() => act({ type: 'ready' })}>Ready</button>
    </>
  );
}

function Pick({ game, name, act, everyone, timeMs }: Shared & { everyone: string[]; timeMs: number }) {
  const [room, setRoom] = useState<RoomKind | null>(null);
  const [tested, setTested] = useState<string[]>([]);
  const full = tested.length === game.testedCount;
  return (
    <>
      <p class="big">You're the captain <span class="hint">{seconds(timeMs)}</span></p>
      <p>Choose a room</p>
      <div class="grid">
        {(Object.keys(ROOMS) as RoomKind[]).map((kind) => (
          <button key={kind} aria-pressed={room === kind} disabled={kind === game.lastRoom} onClick={() => setRoom(kind)}>
            <b>{ROOMS[kind].name}</b>
            <small>{kind === game.lastRoom ? 'Used last round' : ROOMS[kind].blurb}</small>
          </button>
        ))}
      </div>
      <p>Send in {game.testedCount} people</p>
      <People ids={everyone} name={name} chosen={tested} full={full} onToggle={(id) => setTested((l) => toggle(l, id))} />
      <button
        class="btn"
        disabled={!room || !full}
        onClick={() => act({ type: 'pick', room: room!, tested })}
      >
        Start the test
      </button>
    </>
  );
}

/**
 * Everyone gets the same list to tap. For mimics a tap tampers; for crew it only marks a private
 * suspicion. Otherwise, whoever touched their phone now would obviously be a mimic.
 */
function Seal({ game, me, name, act, suspects, toggleSuspect }: Shared) {
  const { tested } = game.test!;
  if (!me.mimic) {
    return (
      <>
        <p class="big">Who do you suspect?</p>
        <p>Tap to mark them. Only you see this.</p>
        <People ids={tested} name={name} chosen={suspects} onToggle={toggleSuspect} />
      </>
    );
  }
  const { tampersLeft, tampered } = me.mimic;
  return (
    <>
      <p class="big">Swap whose prompt?</p>
      <p>Tap to tamper. {tampersLeft} left for all mimics.</p>
      <People
        ids={tested}
        name={name}
        chosen={tampered}
        full={tampersLeft === 0}
        onToggle={(id) => act({ type: 'tamper', target: id })}
      />
    </>
  );
}

function AnswerForm({ game, me, act, timeMs }: Shared & { timeMs: number }) {
  const [draft, setDraft] = useState<Answer | null>(null);
  const { room } = game.test!;
  const prompt = me.prompt!;
  const send = () => draft && act({ type: 'answer', answer: draft });

  // Send whatever is there just before time runs out.
  const closing = timeMs < 1_200;
  useEffect(() => {
    if (closing) send();
  }, [closing]);

  const options = room === 'ethics' ? SCALE : prompt.options;
  const kind = room === 'ethics' ? 'scale' : 'choice';
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <p class="big" data-testid="prompt">{prompt.text}</p>
      {me.mimic && (
        <p class="hint">{me.mimic.promptIsReal ? 'This is the real crew prompt.' : 'The crew got a different prompt. Blend in.'}</p>
      )}
      {room === 'comms' && (
        <textarea
          aria-label="Your answer"
          rows={2}
          maxLength={MAX_ANSWER_LENGTH}
          onInput={(e) => {
            const text = e.currentTarget.value;
            setDraft(text.trim() ? { kind: 'text', text } : null);
          }}
        />
      )}
      {room === 'sketch' && (
        <DrawingPad
          strokes={draft?.kind === 'drawing' ? draft.strokes : []}
          onChange={(strokes) => setDraft(strokes.length ? { kind: 'drawing', strokes } : null)}
        />
      )}
      {(room === 'control' || room === 'ethics') && (
        <div class="stack">
          {options!.map((option, index) => (
            <button
              type="button"
              key={option}
              aria-pressed={draft !== null && 'index' in draft && draft.index === index}
              onClick={() => setDraft({ kind, index })}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      <button class="btn" disabled={!draft}>Send <span>({seconds(timeMs)})</span></button>
    </form>
  );
}

function Accuse({ game, name, act, suspects, others, onCancel }: Shared & { others: string[]; onCancel: () => void }) {
  const [accused, setAccused] = useState<string[]>([]);
  const full = accused.length === game.mimicCount;
  return (
    <div class="deck">
      <div class="panel">
        <p class="big">Accuse {game.mimicCount} {game.mimicCount === 1 ? 'person' : 'people'}</p>
        <p>You only get one pull. Everyone you don't accuse must vote yes.</p>
        <People ids={others} name={name} chosen={accused} marked={suspects} full={full} onToggle={(id) => setAccused((l) => toggle(l, id))} />
        <button class="btn" disabled={!full} onClick={() => act({ type: 'pull', accused })}>Pull the lever</button>
        <button onClick={onCancel}>Not yet</button>
      </div>
    </div>
  );
}

interface PeopleProps {
  ids: string[];
  name: (id: string) => string;
  chosen: string[];
  /** Nobody else can be added. */
  full?: boolean;
  /** The player's own private suspicions. */
  marked?: string[];
  onToggle: (id: string) => void;
}

function People({ ids, name, chosen, full = false, marked = [], onToggle }: PeopleProps) {
  return (
    <div class="grid">
      {ids.map((id) => (
        <button
          type="button"
          key={id}
          aria-pressed={chosen.includes(id)}
          disabled={full && !chosen.includes(id)}
          onClick={() => onToggle(id)}
        >
          {name(id)}{marked.includes(id) && <small>You suspected them</small>}
        </button>
      ))}
    </div>
  );
}
