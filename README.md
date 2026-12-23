# Ludo LAN

A lightweight, zero-build multiplayer Ludo game for friends on the same Wi-Fi network — playable on PC and mobile directly in the browser.

**Live:** https://ashesphoenix29.github.io/LUDO_LAN/

## Features

- **LAN-Only Multiplayer (2–4 players):** Create a room to get a 4-letter code and share it with friends on the same Wi-Fi. Uses WebRTC peer-to-peer (`PeerJS`) configured with `iceServers: []` so connections stay on the local network.
- **Host-Authoritative Rules:** The host browser runs the pure game engine and broadcasts state updates; guests only send roll/move intents.
- **Pass & Play Mode:** Play locally with 2–4 players on a single device.
- **Responsive Tabletop UI:** Mobile-first single-screen layout on phones and a roomy side-by-side layout on desktop, with layered 3D SVG Ludo pawns, 2D animated dice, live match timer, player turn indicators, and synced emoji reactions.
- **Disconnect Handling:** Offline players are marked and skipped automatically; if only one player remains online, the match is called off.
- **Zero Build Step:** Plain HTML, CSS, and ES modules with no bundler or backend server.

## How to Play

1. Open the game on each device connected to the same Wi-Fi network.
2. Enter your display name.
3. One player clicks **Create Room** to get a 4-letter code.
4. Other players enter the code and click **Join**.
5. Once 2–4 players are in the lobby, the host clicks **Start Match**.

## Rules

- Roll a **6** to bring a pawn out of its base.
- Rolling a **6**, capturing an opponent's pawn, or reaching home grants an **extra turn**.
- Rolling **three 6s in a row** forfeits your turn.
- **Blocks:** Two or more of your pawns on the same main-track square form a block that opponents cannot land on or pass.
- **Safe squares:** Start squares (`◎`) and star squares (`★`) protect pawns from capture.
- An **exact roll** is required to enter the center home triangle. First player to get all 4 pawns home wins.

## Run Locally

Because the app uses ES modules, serve the directory with any static HTTP server:

```bash
python3 -m http.server 8080 --bind 0.0.0.0
```

- **PC:** `http://localhost:8080`
- **Other devices on the same Wi-Fi:** `http://<your-lan-ip>:8080` (find your IP with `hostname -I`)

## Run Tests

```bash
node test.js
```

## Project Structure

```text
├── index.html                    # Lobby, gameplay, and result screens + SVG pawn gradients
├── style.css                     # Mobile-first & desktop responsive styling
├── game.js                       # Pure Ludo rules engine (no DOM dependencies)
├── main.js                       # Board rendering, PeerJS host/guest sync, UI state
├── dice.png                      # 6-face dice sprite
├── test.js                       # Node assert tests for game rules
└── .github/workflows/pages.yml   # Runs tests and deploys to GitHub Pages on push to main
```

## Notes & Limitations

- Creating or joining a room requires brief internet access for the initial PeerJS handshake; gameplay traffic runs peer-to-peer over your LAN.
- If the host closes the tab, the room ends for all players.
- Wi-Fi networks with **AP / client isolation** (common on college or office guest networks) block peer-to-peer connections between devices.
