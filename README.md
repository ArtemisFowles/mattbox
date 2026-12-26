# mattbox

*Flood the Lock*: a hidden-role party game for 4–10 people around one laptop, each using their own
phone. See [DESIGN.md](DESIGN.md) for the full design.

**Built so far:** room codes, lobby and rejoining. "Start game" leads to a placeholder.

## Try it

Needs Node 22 or later.

```sh
npm install
npm run dev
```

Open the **Network** address it prints (like `http://192.168.1.20:5173`) on the laptop, not
`localhost`, and choose **Host a game**. Phones on the same Wi-Fi scan the QR code.

The devices find each other through PeerJS's free public server, so they need internet access.

To put it online, run `npm run build` and upload `dist/` to any static host with HTTPS.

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
