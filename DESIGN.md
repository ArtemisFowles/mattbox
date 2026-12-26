# Flood the Lock: design

**Working title:** *Flood the Lock*. A hidden-role party game for 4–12 players, inspired by
Jackbox's *Push the Button*. The theme, names, prompts and art are our own.

**Premise:** a deep-sea research station. Some of the **crew** have been replaced by **mimics**.
Find them all and flood the airlock with them inside before the oxygen runs out.

Numbers marked † are guesses to tune in playtests.

## 1. Decisions

| Topic | Decision |
|---|---|
| Networking | PeerJS, star topology: every player connects only to the master |
| Authority | The master's browser runs the whole game; clients only send inputs and draw what they're sent |
| Setting | In person, around one laptop |
| Main screen | The master is a laptop everyone can see. It shows only public information |
| Joining | Each player uses their own phone, with a 4-letter room code, or a QR code/link containing it |
| Server | None of our own: static hosting plus PeerJS's public signalling server |
| Master plays too? | No. Whoever owns the laptop joins on their phone like everyone else |
| Stack | Vite. The party is plain JavaScript; this game is TypeScript with Preact |

## 2. Game rules

### Setup

| Players | Mimics | Tampers | Tested per round | Oxygen† |
|---|---|---|---|---|
| 4 | 1 | 2 | 2 | 12 min |
| 5 | 2 | 4 | 2 | 14 min |
| 6 | 2 | 4 | 3 | 16 min |
| 7 | 2 | 4 | 3 | 18 min |
| 8 | 3 | 6 | 3 | 19 min |
| 9 | 3 | 6 | 4 | 20 min |
| 10 | 3 | 6 | 4 | 20 min |
| 11–12 | 4 | 8 | 4 | 22 min |

Everyone knows how many mimics there are. Mimics know each other and share one pool of tampers.

### Round

1. **Pick (45s†).** The captain, who rotates each round, chooses a room and who enters it.
   The same room can't be used twice running. On timeout the laptop picks at random.
2. **Seal (10s†).** Mimics may tamper with tested players. This phase *always* runs its full
   length and everyone sees the same "sealing doors" screen, so timing never reveals a tamper.
3. **Test (45–75s†).** Tested players answer privately.
4. **Reveal.** Answers appear one at a time, then the real crew prompt is shown.
5. **Discuss (up to 60s†).** Talk, then the captain ends the round early or the timer does.

During **Seal**, everyone's phone shows the same list of names to tap. For crew it only marks a
private suspicion. Without it, anyone touching their phone would obviously be a mimic.

**Tampering** swaps the prompt a player would have received. A crew member gets the mimic prompt
and is *not* told; a mimic gets the crew prompt and can answer safely. One tamper per target.

### Rooms

| Room | Crew see | Mimics see | Answer |
|---|---|---|---|
| Comms | A question | A similar but different question | Short text |
| Sketch Bay | A drawing prompt | A related but different prompt | Drawing |
| Control Room | A question and options | A different question, same options | One choice |
| Ethics Board | A statement | A different statement | Agree–disagree scale |

A Bioscanner-style co-operative symbol room is left for later. It is the most complex room, and
I couldn't confirm how the original works.

### Flooding the lock

- Any player can pull the lever during **Pick** or **Discuss**. Each player gets **one pull per game**.
- They accuse **exactly as many players as there are mimics**.
- Oxygen pauses. Everyone *not* accused votes (30s†). Silence counts as "no", but a player
  whose phone has disconnected abstains.
- The vote must be **unanimous**. If it fails, the pull is spent and play resumes.
- If it passes, the game ends: crew win only if every accused player is a mimic.

Accused players can't vote, or a mimic could always veto. This also makes the vote fair: with
exactly the right suspects, every voter is crew. If the suspects are wrong, the remaining mimics
can vote yes, but they still have to convince every other crew member.

**Mimics win** if a passed accusation includes any crew, oxygen runs out, or every pull is spent.
If oxygen runs out mid-round, the game ends immediately. A final screen reveals roles and every tamper.

## 3. How it fits into Game Night

```
src/
  host.js, player.js   the laptop and the phones, shared by every game
  seats.js, net.ts     who may join, and the PeerJS settings
  games/flood/
    engine.ts          the rules, with no browser or network code
    actions.ts         checks what phones send
    index.tsx          runs the engine inside the party's host
    Screen.tsx         the laptop's view
    Phone.tsx          the phone's view
```

The party's Timers setting runs the engine's clocks faster or slower, and Length scales the oxygen. Winners get 1000
points, so games can be mixed in one evening.

### Joining

- Code `KXQT` becomes PeerJS ID `mattbox-v2-KXQT`. If it is taken, the laptop picks another.
- Each phone keeps a secret token that proves its seat. Other phones only ever see public ids like `p3`, so nobody can
  take over a seat with what their own phone was sent.
- The laptop saves the game every second. After a refresh it waits for the phones, then carries on.

### Keeping secrets

Phones are sent `publicGame()` plus their own `privateGame()`, and nothing else. These must follow some rules:

- Only mimics receive roles, tamper counts or tamper targets before the game ends.
- A tampered crew member's view has exactly the same structure as an untampered one.
- Real prompts and other players' answers are withheld until the reveal.

**Known limit:** the laptop runs the game, so its memory holds every secret. Nothing shows them on
screen, but someone could dig them out with the browser's developer tools. With the laptop in full
view of the group, that isn't a practical concern.

### Disconnections

| Event | Handling |
|---|---|
| Phone locks, drops or refreshes | It reconnects by itself and gets its seat back |
| Tested player is gone | Their answer becomes "No signal" on timeout |
| Voter is gone | They abstain when the vote times out |
| Signalling server drops | The game carries on; nobody new can join until it is back |
| Laptop refreshes | The same round continues |
| Laptop closes the tab | Game over |

### Connectivity risk

PeerJS uses its public signalling server and default STUN/TURN settings. These are shared services
we don't control, so some mobile or office networks may fail to connect. The PeerJS
settings are in `src/net.ts`, so we can switch to our own PeerServer and TURN service without
touching the game.

## 4. Content

Prompts live in `src/games/flood/prompts.ts`, one crew/mimic pair per line:

```ts
["What's a terrible name for a baby?", "What's a terrible name for a dog?"],
```

The mimic prompt must read as a natural question by itself, or a tampered crew member will notice.
Answers should overlap enough to be arguable but not interchangeable. There are 16 per room, and none
repeats until its room has run out.

## 5. Next: playtest

Things to tune: every number marked †, and whether mimics are caught too easily or never. A co-operative symbol room,
like the original's Bioscanner, is left for later.
