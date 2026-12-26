# mattbox

*Flood the Lock*: a hidden-role party game for 4–10 people around one laptop, each using their own
phone. See [DESIGN.md](DESIGN.md) for the full design.

Playable from start to finish, and ready for a first playtest.

## Try it

Needs Node 22 or later.

```sh
npm install
npm run dev
```

Open the **Network** address it prints (like `http://192.168.1.20:5173`) on the laptop, not
`localhost`, and choose **Host a game**. Phones on the same Wi-Fi scan the QR code.

The devices find each other through PeerJS's free public server, so they need internet access.

## Hosting

Every push to `main` runs the tests and publishes to <https://artemisfowles.github.io/mattbox/>
(`.github/workflows/pages.yml`). This needs **Settings → Pages → Source** set to **GitHub Actions**
once. Pushing during a game is safe unless someone refreshes, so avoid it on game night.

## How to play

Each round the captain sends a few people into a test room. Crew get one prompt; mimics get a
different one and must bluff. Mimics can also secretly swap an innocent player's prompt.

When you're sure, pull the lever and accuse as many people as there are mimics. Everyone not accused
must agree, and each player gets one pull per game. The crew win only if every accused player is a
mimic. The mimics win if you get it wrong or the oxygen runs out.

To change prompts, edit `src/content/prompts.ts`. Timings are `TIMES` and `SETUPS` in
`src/engine/game.ts`, plus the per-room seconds in `prompts.ts`.

## Your own signalling server

Run `npm run peer`, and create `.env.local` using the laptop's network address:

```
VITE_PEER_HOST=192.168.1.20
VITE_PEER_PORT=9000
VITE_PEER_SECURE=false
```

## Tests

```sh
npm test       # rules and connection logic
npm run e2e    # real browsers and WebRTC; needs Playwright installed
```
