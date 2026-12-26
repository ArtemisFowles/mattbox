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
| Joining | 4-letter room code, or a QR code/link containing it |
| Server | None of our own: static hosting plus PeerJS's public signalling server |
| Master plays too? | Yes. The master also gets a normal player screen |
| Shared TV | Optional. Any device can join as a `display`; phones alone are enough |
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

1. **Pick (30s†).** The captain, who rotates each round, chooses a room and who enters it.
   On timeout the master picks at random.
2. **Seal (10s†).** Mimics may tamper with tested players. This phase *always* runs its full
   length and everyone sees the same "sealing doors" screen, so timing never reveals a tamper.
3. **Test (45–75s†).** Tested players answer privately.
4. **Reveal.** Answers appear one at a time, then the real crew prompt is shown.
5. **Discuss (up to 60s†).** Talk, then the captain ends the round early or the timer does.

**Tampering** swaps the prompt a player would have received. A crew member gets the mimic prompt
and is *not* told; a mimic gets the crew prompt and can answer safely. One tamper per target.

### Rooms

| Room | Crew see | Mimics see | Answer |
|---|---|---|---|
| Comms | A question | A similar but different question | Short text |
| Sketch Bay | A drawing prompt | A related but different prompt | Drawing |
| Control Room | A question and options | The options only | One choice |
| Ethics Board | A statement | A different statement | Agree–disagree scale |

A Bioscanner-style co-operative symbol room is left for later. It is the most complex room, and
I couldn't confirm how the original works.

### Flooding the lock

- Any player can pull the lever during **Pick** or **Discuss**. Each player gets **one pull per game**.
- They accuse **exactly as many players as there are mimics**.
- Oxygen pauses. Everyone *not* accused votes (20s†); no vote counts as "no".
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
 phone ──┼──► MASTER BROWSER ◄── display (optional TV)
 phone ──┘     ├─ Engine: full state, timers, secrets
               ├─ PeerJS host
               └─ Player view, via an in-memory "loopback" connection
```

The master's own player screen uses the same message interface as everyone else, just without
PeerJS. That means one client UI, and a full game can be tested without a network.

```
src/
  engine/    pure rules: reduce(state, event) -> state; viewFor(state, playerId)
  net/       host.ts, client.ts, loopback.ts, protocol.ts
  ui/        lobby, rooms, vote, results, display
  content/   prompt packs (JSON)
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
| `join` | name, `token` (random, kept in `localStorage` for rejoining), kind: player/display |
| `pick` | room, player IDs (captain only) |
| `tamper` | target ID (mimics only) |
| `answer` | text, choice, scale or drawing |
| `pull` | accused IDs |
| `vote` | yes/no |
| `endDiscussion` | none (captain only) |
| `ping` | none |

| Master → client | Payload |
|---|---|
| `welcome` | player ID |
| `view` | that player's complete current view, with a sequence number |
| `error` | reason: room full, name taken, game started, version mismatch |
| `pong` | none |

The master sends a **complete view** after each change instead of incremental updates. It's small,
and it makes reconnecting trivial. Lobby controls (start, kick, lock room) belong to the master
and never travel over the network.

- **Drawings:** PeerJS's JSON mode rejects messages over 16,300 bytes, while its default binary
  mode splits large messages automatically. Use the default, send simplified strokes rather than
  images, and cap a drawing at 30 KB†. Send drawings once by ID, not inside every view.
- **Timers:** send milliseconds *remaining*, because device clocks differ. The master stores
  deadlines, not tick counts, since browsers slow timers in background tabs.

### Keeping secrets

`viewFor()` is the only way state leaves the engine. It must follow these rules:

- Only mimics receive roles, tamper counts or tamper targets before the game ends.
- A tampered crew member's view has exactly the same structure as an untampered one.
- Real prompts and other players' answers are withheld until the reveal.

**Known limit:** the master's browser holds every secret, so a master who opens developer tools
can cheat. That is inherent in this design and acceptable among friends.

### Disconnections

| Event | Handling |
|---|---|
| Phone locks or drops | Client retries with backoff and rejoins by `token`; the master sends a fresh view |
| Tested player is gone | Their answer becomes "no signal" on timeout |
| Voter is gone | Wait up to 30s† for them, then the vote fails and the pull is refunded |
| Player leaves for good | Master can remove them. Removing a mimic ends the game with no winner |
| Signalling server drops | Existing games continue; the master calls `peer.reconnect()` so people can rejoin |
| Master refreshes | Restore state from `sessionStorage` and reclaim the same ID, retrying while it is still held |
| Master closes the tab | Game over. No host migration in the first version |

The master should use a laptop where possible. On phones, request a screen wake lock, because
switching apps can suspend the whole game.

### Connectivity risk

PeerJS uses its public signalling server and default STUN/TURN settings. These are shared services
we don't control, so some mobile or office networks may fail to connect. Keep the PeerJS
configuration in one file so we can switch to our own PeerServer and TURN service without
touching the game.

## 4. Content

```json
{
  "id": "comms-001",
  "room": "comms",
  "crew": "What's something you'd hate to find in your bed?",
  "mimic": "What's something you'd hate to find in your soup?"
}
```

The mimic prompt must read as a natural question by itself, or a tampered crew member will notice.
Answers should overlap enough to be arguable but not interchangeable. Aim for 20 per room for the
first playtest and never repeat one within a session.

## 5. Build order

1. **Connection:** create a room, join by code, lobby, rejoin. Test on real phones using mobile data.
2. **Engine:** roles, rounds, tampering, voting and win conditions, with unit tests.
3. **Playable version:** Comms and Control Room, with the full round and lever. **Playtest here.**
4. **More rooms:** Sketch Bay and Ethics Board.
5. **Polish:** TV display, sound, theme, more prompts.

**Tests that matter most:** `viewFor()` never leaks a secret in any phase; every win condition;
one pull per player; a full simulated game over loopback; and a rejoin in every phase.

## 6. Open questions

1. Does everyone play in the same room, or over a video call? Remote play works, but needs voice
   chat elsewhere.
2. Is the deep-sea theme right?
3. Is a cheating master acceptable, as assumed above?
