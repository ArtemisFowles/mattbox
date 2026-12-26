# Mattbox: game design draft

**Working title:** *Flood the Lock*. A hidden-role party game for 4–10 players, inspired by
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
| Stack | TypeScript, Vite, Preact |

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

## 3. Architecture

```
 phone ──┐
 phone ──┼──► MASTER LAPTOP
 phone ──┘     ├─ Engine: full state, timers, secrets
               ├─ PeerJS host
               └─ Main screen (public information only)
```

The room logic talks to phones through a small `Link` interface rather than PeerJS directly, so
it can be tested with fake connections and no network.

```
src/
  engine/    pure rules: reduce(state, event) -> state; viewFor(state, playerId)
  net/       hostRoom.ts (no PeerJS), host.ts, client.ts, protocol.ts
  ui/        main screen and phone screens
  content/   prompts
```

`engine/` has no browser or PeerJS imports. Randomness and the current time are passed in, so
tests are repeatable.

### Room codes

- Four letters from `BCDFGHJKLMNPQRSTVWXZ`: no vowels, so no accidental words; 160,000 codes.
- Code `KXQT` becomes PeerJS ID `mattbox-v1-KXQT`. The prefix avoids clashes with other apps on
  the public server, and `v1` separates incompatible versions.
- **Create:** the master calls `new Peer('mattbox-v1-' + code)`. On an `unavailable-id` error,
  generate another code and retry.
- **Join:** the client creates a `Peer` with a random ID and connects to the master's ID. A
  `peer-unavailable` error shows "Room not found".

### Protocol

Every message is `{ v: 1, type, ... }`. The master validates every input: the sender comes from
the connection, never from the message, and the action must be legal in the current phase.

| Client → master | Payload |
|---|---|
| `join` | name, `token` (random, kept in `localStorage` for rejoining) |
| `action: ready` | none (role seen) |
| `action: pick` | room, player IDs (captain only) |
| `action: tamper` | target ID (mimics only) |
| `action: answer` | text, choice, scale or drawing |
| `action: pull` | accused IDs |
| `action: vote` | yes/no |
| `action: endDiscussion` | none (captain only) |
| `leave` | none (lobby only) |
| `ping` | none |

| Master → client | Payload |
|---|---|
| `view` | that player's complete current view, including their own player ID |
| `error` | reason: room full, locked, name taken, game started, version mismatch, removed, replaced |
| `pong` | none |

The master sends a **complete view** after each change instead of incremental updates. It's small,
and it makes reconnecting trivial. Lobby controls (start, kick, lock room) belong to the master
and never travel over the network.

- **Drawings:** PeerJS's JSON mode rejects messages over 16,300 bytes, while its default binary
  mode splits large messages automatically. Use the default, send simplified strokes rather than
  images, and cap their size. Answers
  are shown only on the laptop, so they are never sent back out to phones.
- **Timers:** send milliseconds *remaining*, because device clocks differ. The master
  measures elapsed time between ticks. Pausing just stops the clocks, and a refreshed laptop comes
  back paused.

### Keeping secrets

`viewFor()` is the only way state leaves the engine. It must follow these rules:

- Only mimics receive roles, tamper counts or tamper targets before the game ends.
- A tampered crew member's view has exactly the same structure as an untampered one.
- Real prompts and other players' answers are withheld until the reveal.

**Known limit:** the laptop runs the game, so its memory holds every secret. Nothing shows them on
screen, but someone could dig them out with the browser's developer tools. With the laptop in full
view of the group, that isn't a practical concern.

### Disconnections

| Event | Handling |
|---|---|
| Phone locks or drops | Client retries with backoff and rejoins by `token`; the master sends a fresh view |
| Tested player is gone | Their answer becomes "no signal" on timeout |
| Voter is gone | They abstain when the vote times out |
| Player leaves for good | The game carries on around them. Players can only be removed in the lobby |
| Signalling server drops | Existing games continue; the master calls `peer.reconnect()` so people can rejoin |
| Master refreshes | Restore state from `sessionStorage` and reclaim the same ID, retrying while it is still held |
| Master closes the tab | Game over. No host migration in the first version |

The laptop and phones request a screen wake lock where supported (it needs HTTPS).

### Connectivity risk

PeerJS uses its public signalling server and default STUN/TURN settings. These are shared services
we don't control, so some mobile or office networks may fail to connect. Keep the PeerJS
configuration in one file so we can switch to our own PeerServer and TURN service without
touching the game.

## 4. Content

Prompts live in `src/content/prompts.ts`, one crew/mimic pair per line:

```ts
["What's a terrible name for a baby?", "What's a terrible name for a dog?"],
```

The mimic prompt must read as a natural question by itself, or a tampered crew member will notice.
Answers should overlap enough to be arguable but not interchangeable. There are 16 per room, and none
repeats until its room has run out.

## 5. Build order

1. **Connection (done):** create a room, join by code, lobby, rejoin. Still to test on real phones.
2. **Engine (done):** roles, rounds, tampering, voting and win conditions, with unit tests.
3. **Playable version (done):** all four rooms, with the full round and lever.
4. **Playtest:** tune the timings and prompts marked above. **We are here.**
5. **Polish:** sound, theme, more prompts.

**Tests that matter most:** `viewFor()` never leaks a secret in any phase; every win condition;
one pull per player; a full simulated game over fake links; and a rejoin in every phase.

## 6. Open questions

1. Is the deep-sea theme right?
