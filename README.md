# Games, together

A real-time game table for people sitting in the same room. Create one four-character room, pick **Minesweeper**, **Sudoku**, **Klondike**, **FreeCell**, **Mahjongg**, **Word Search**, or **Memory** together in the lobby, and come back to the lobby after every game. Two to eight players, no accounts, and no chat, just emoji reactions. **Play alone** opens the same table inside your browser tab.

The link is the product: create a room, show the QR or say the code, and everyone is on the same board in seconds. The same room and link survive rematches.

## What it looks like

![Landing page: hero plus a Games available grid: Minesweeper, Sudoku, Klondike, FreeCell, and Mahjongg, each with a Create lobby link](assets/home.png)

**The lobby is base camp.** Pick the game, see who is seated, and hand out the invite without leaving the screen.

![Lobby: game switcher, seat list, a QR invite with a copyable link, and the host settings panel](assets/lobby.png)

**One table, everybody's hands on it.** Mahjongg deals one shared stack of tiles with no turns; anyone at the table can claim the next free pair.

![Mahjongg turtle layout on the shared table with a how-to-match panel on the right](assets/mahjong.png)

**The result is a group photo.** Time, mistakes, and who filled what, then everyone drifts back to the lobby for the next game.

![Sudoku solved: confetti, time and difficulty stats, per-player correctness, and a Back to the lobby button](assets/results.png)

## The games

- **Minesweeper**: co-op. Everybody reveals and flags the same minefield; lives belong to the table, so mistakes are shared.
- **Sudoku**: one shared 9×9 grid. Wrong digits turn red and anyone can replace them.
- **Klondike and FreeCell**: solitaire on one shared table. No turns, no private deals; anyone can pick up the next card.
- **Mahjongg**: one shared stack of tiles. Match free pairs and clear the board together.
- **Word Search**: versus. Race to claim hidden words on one shared grid, with a visible word list or only the category and word lengths.
- **Memory**: versus, with no turns. Flip two cards at a time; a match scores, and streaks score more.

## TV mode

Open `/tv` on a TV, projector, or spare laptop. Create a room there, or enter the code of one that's already open (the room menu's **Open TV screen** does the same). The TV shows a QR code to join, the board, everyone's cursors, reactions, and the running score, and phones do the playing. It only watches, so it never takes a seat. When a room is created on the TV, the first person to join is the host.

## Keeping score

A room keeps a running score between games. Versus games pay 3, 2, and 1 points by place. Co-op wins pay 2 to everyone who helped, plus 1 to the top contributor (except in solitaire). Rounds with one person at the table don't count. Scores last as long as the room, and come back if you leave and rejoin on the same device.

Anyone seated can send emoji reactions. Sound effects are off by default; turn them on from the room menu.

## How a room works

1. `POST /api/rooms` creates a room: a four-character code (no vowels, no `0/O/1/I/L`) plus a host token. `/r/CODE` is the lobby, the game, the results, and the next game; copying the address bar always copies a working invite.
2. Everyone opens the link and is seated with a generated name and avatar. Changing name and icon is one tap away in the lobby.
3. The host picks the game and starts it. The server runs the countdown and broadcasts the board; moves are server-validated and travel as small deltas, not whole boards.
4. Results appear at the end, then the table returns to the lobby automatically and the host picks the next game.

The game engine (`src/shared/engine/`) is transport-agnostic: the same code runs inside the server for multiplayer rooms and inside the browser for **Play alone** rooms (instant start, no socket, and it works when the server is unreachable). Rooms are in memory, so a server restart closes live rooms. There are no accounts and no chat: the link and the table are the social layer.

## Run it

```bash
npm install
npm run dev   # Node server on 3000, Vite on 5173 with hot reload
```

Open <http://localhost:5173>. For a production-style run, `npm run build && npm start` and open <http://localhost:3000>.

- **On a LAN:** the server prints its LAN address at boot and the invite panel swaps the link and QR to it. The link works while the server is awake and everyone is on the same Wi-Fi.
- **Deploying:** one Node process serves the client, the HTTP API, the WebSocket stream, and the OG tags. Run a single instance. A Dockerfile is included: `docker build -t games-together . && docker run -p 3000:3000 -e PUBLIC_ORIGIN=https://play.example games-together`.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Bind address |
| `PUBLIC_ORIGIN` | request origin | Canonical origin for invite and OG URLs |
| `TRUST_PROXY` | unset | Set to `1` behind a trusted reverse proxy |
| `TELEMETRY_DB` | `data/telemetry.db` | Room history file; `off` disables it |

## Telemetry

Every room appends its history (rooms, seats, presence, rounds, and scores) to a SQLite file as it goes, so "how many people played this week" is a query, not a guess. **Play alone** rounds run in the browser and report only when a round starts or ends: the game, the result, and the duration, with no names, IDs, or room codes. They go in `solo_events`; a tab closed mid-round leaves a start with no end. Nothing reads the database and the game never depends on it: on runtimes older than Node 22.13 the server logs one line at boot and carries on without history. Query it with `sqlite3 data/telemetry.db`; mount a volume at `/data` in Docker to keep it across rebuilds.

To copy the database from a running server, use `sqlite3 telemetry.db ".backup copy.db"`. Recent rows sit in `telemetry.db-wal` until SQLite checkpoints them, so copying `telemetry.db` alone can miss them.

## Tests

```bash
npm test           # game engines, rooms, telemetry, and client tests
npm run typecheck  # tsc --noEmit
```
