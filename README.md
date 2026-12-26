# Game Night

Party games for one shared screen, with everyone's phone as the controller. Up to 12 players, no accounts.
Play it at <https://artemisfowles.github.io/mattbox/>.

- **Close Enough**: guess the number, nearest wins (2+)
- **Fibber**: invent a lie, spot the truth (2+)
- **Odd Artist Out**: one of you is only pretending to know the word (3+)
- **Zoomed In**: name the photo before it zooms out (2+)
- **Same Brain**: give the answer everyone else will give (2+)
- **Doodle Guess**: draw a word while everyone races to guess it (3+)
- **Flood the Lock**: find the secret mimics before the oxygen runs out (4+)

## Credits
Based on [Game Night by jcjf-source](https://github.com/jcjf-source/guess), used with the author's permission: the
lobby, the host and the first six games are theirs. Flood the Lock was added here, along with seats that survive
refreshes, pausing, room locking and the tests. That permission doesn't extend to anyone copying this repository.

Photo credits are in `public/photos/CREDITS.md`. Voice credits and licences are in `public/vendor/voice/CREDITS.md`;
keep the "Voices" credit on screen, as both licences ask for one. The pronunciation part includes eSpeak NG (GNU GPL v3).

## Playing
1. Open the site on a laptop or TV and choose **Start a room on this screen**.
2. Everyone scans the QR code. Use the same Wi-Fi, and not a "guest" network, which often stops devices talking.
3. The first person to join picks the games from their phone. The laptop can be clicked too.

If a phone drops out or refreshes, it gets its seat back. If the laptop refreshes, the game carries on from the same
round. Rooms can be locked, games paused, and players removed in the lobby with the × by their name.

**Stuck on "Joining…"?** Newer Android phones block it until you allow **Nearby devices** for your browser:
Settings > Apps > your browser > Permissions.

**The voice.** Jenny's voice is made live on the laptop, which downloads about 75 MB the first time. Until then, or if it
can't, recordings are used. The gent only has recordings. Lines without a recording, including all of Flood the Lock's,
only appear in the speech bubble unless Jenny is live. If there is no sound, click once anywhere on the page.

## Running it locally
Needs Node 22 or later.

```sh
npm install
npm run dev
```

Open the **Network** address it prints on the laptop, not `localhost`, so that phones can reach it.

## Changing things
- Questions, words and jokes: the lists in `src/data/`. Photos go in `public/photos/` with a line in `src/data/photos.js`.
- Flood the Lock: prompts are in `src/games/flood/prompts.ts`, timings in `TIMES` and `SETUPS` in `engine.ts` beside it.
- A new game: copy one in `src/games/` and add it to `GAMES` in `src/host.js`. Wrap its questions in `ctx.deck()` and
  start each round with `if (ctx.done(i)) continue;` so it survives a refresh.

`DESIGN.md` explains Flood the Lock's rules and how the connection works.

## Hosting
Every push to `main` runs the unit tests and publishes to GitHub Pages (`.github/workflows/pages.yml`). Avoid pushing
during a game: anyone who refreshes gets the new version.

To use your own signalling server, run `npm run peer` and create `.env.local` with the laptop's network address:

```
VITE_PEER_HOST=192.168.1.20
VITE_PEER_PORT=9000
VITE_PEER_SECURE=false
```

## Tests
```sh
npm test       # rules and seats
npm run e2e    # every game in real browsers; needs Playwright installed
```
