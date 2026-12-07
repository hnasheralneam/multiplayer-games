# Games, together

A real-time game table for people sitting in the same room. Create one four-character room, pick **Minesweeper**, **Sudoku**, **Klondike**, or **FreeCell** together in the lobby, and come back to the lobby after every game. Two to eight players, no accounts, and no chat. **New with a friend** starts a two-seat table for a quick 1-on-1. The landing page lists all four games: tap one and it creates a lobby with that game already selected.

The link is the product: create a room, show the QR or say the code, and everyone is sweeping the same board in seconds. The same room and link survive rematches.

## What it looks like

![The landing page: Four games. One room. Minesweeper, Sudoku, Klondike, and FreeCell, each with a Create lobby link](assets/four-games.png)

**The lobby is base camp.** Pick the game, see who is seated, and hand out the invite without leaving the screen.

![Lobby for room F8X9: game picker, seat list, a QR invite with a copyable link, and the host panel with draw, seats, and Start Klondike](assets/lobby.png)

**One table, everybody's hands on it.** FreeCell dealt face up with four free cells and four foundations. There are no turns, so nobody waits for a slow player.

![FreeCell with all 52 cards face up on the shared table and a how-to-move panel on the right](assets/freecell.png)

**The result is a group photo.** Time, moves, passes, and who moved most, then everyone drifts back to the lobby for the next game.

![Klondike solved: confetti, time and moves stats, and a move count per player above Back to the lobby](assets/results.png)

## Why it is shaped this way

- **The room is the product.** The code and link stay the same across games. Everyone lands back in the lobby after each result, then the host picks the next game.
- **Co-op Minesweeper.** Everybody reveals and flags the same minefield. Two lives belong to the table. Mistakes are shared, which is the point.
- **Co-op Sudoku.** Everyone fills one shared 9×9 grid. Wrong digits turn red and anyone can replace them. No lives, just time.
- **Solitaire, shared.** Klondike and FreeCell are two separate games on one shared table. There are no turns and no private deals — anyone at the table can pick up the next card.
- **New with a friend.** The home page has a one-tap two-seat table; the start stays locked until the second player is connected.
- **Join first, name later.** Opening a room link takes a seat immediately with a generated name and avatar. The lobby has a visible **Change name & icon** control, so nobody has to fill in a form before getting to the table.
- **No chat.** You are in the same room. The UI stays quiet: cursors, reveal rings, hearts, and a countdown. Voice does the rest.
- **Four-character rooms.** `K7QP` is easy to say across a table and easy to type. The alphabet skips vowels and `0/O/1/I/L` so there are no accidental words or ambiguous characters.
- **Play alone.** Want the table to yourself? Solo rooms run the same engine inside your tab: instant start, no socket, no API calls, and they work even when the room server is unreachable.
- **One link for the whole session.** Lobby, game, results, and the next game all live at `/r/K7QP`. Copying the address bar always copies a working invite.
- **Node.js on the server.** One process serves the client, the HTTP API, the WebSocket stream, and the OG preview tags. Rooms live in memory.
- **Light on a weak network.** The wire carries deltas, not boards: reveals, flags, Sudoku digits, moved cards, and tile picks arrive as small messages; cursor presence carries only an id and a quantized position, throttled to 10 Hz and only when it crosses a cell-sized step. The full room state is sent on join, resume, and round transitions — the round result goes once, then clients keep their copy. Player ids are 8 characters from the same unambiguous alphabet as room codes, because they appear in every delta.

## Stack

- **Client:** React 19, TypeScript, Vite, plain CSS, `qrcode` for the invite QR.
- **Server:** Node.js 22, Fastify 5, `@fastify/websocket` (ws), Zod for message validation, `node:sqlite` for the room history.
- **One engine, two homes:** the room and game logic (`src/shared/engine/`) is transport-agnostic and runs inside the server for multiplayer rooms and inside the browser for solo rooms. There is a single implementation of every rule.
- **No database for game state:** rooms are ephemeral, and a server restart closes live rooms. The only thing written to disk is the append-only room history described in [Telemetry](#telemetry).
- **No accounts:** guests get a random name, an avatar, a color, and a per-room resume token in `localStorage`.

## Run it

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. The Node server runs on `3000`; Vite proxies `/api` and `/ws` to it.

For a production-style run:

```bash
npm run build
npm start
```

Open <http://localhost:3000>.

## Playing alone

The home page has a **Play alone** button. It opens a room like any other — same lobby, same five games, same codes — except the room lives entirely inside your browser tab: the game engine is called directly instead of over the network.

- **Instant, silent start.** No `POST /api/rooms`, no WebSocket, no waiting. The lobby appears as soon as the button is tapped, and every action is a local function call.
- **Same rules.** Solo rooms run the exact engine that servers run (`src/shared/engine/`), so deals, first-click safety, and validation are identical.
- **Where the flag lives.** Solo state is per-browser: an `ms:solo:<CODE>` entry in `localStorage` marks the code, and only this device knows it is a solo room. Opening that code elsewhere (or after clearing storage) treats it as a normal room code.
- **Reloading.** A refresh rebuilds the room: same code, fresh table. There is no server to resume the game from.
- **Switching games.** You are the host, so the lobby's game switcher and settings work as usual. Seat and late-join controls are hidden because nobody else is invited.

## Playing in person on a LAN

The host can run the app on a laptop and everyone joins over the same Wi-Fi.

- On boot the server prints its LAN address, for example `http://192.168.1.42:3000`.
- If the host opened the app on `localhost`, the invite panel automatically swaps the link and QR to the machine's LAN address (it asks `/api/config` for it).
- The invite panel shows a **Same Wi-Fi only** note in that mode. The link only works while the server is awake and everyone is on the same network.
- On plain HTTP LAN origins, the browser clipboard API may be unavailable. The invite panel falls back to a selectable field, and the QR/code path still works.
- In development, the QR points at the Vite port (5173) and Vite listens on all interfaces; the API and WebSocket are proxied to `3000`.

For a public deployment, set `PUBLIC_ORIGIN` so link previews and OG tags use the real domain.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP/WebSocket port |
| `HOST` | `0.0.0.0` | Bind address |
| `PUBLIC_ORIGIN` | request origin | Canonical origin for OG URLs, e.g. `https://play.example` |
| `CLIENT_DIR` | `dist/client` | Built client directory |
| `TRUST_PROXY` | unset | Set to `1` when running behind a trusted reverse proxy |
| `TELEMETRY_DB` | `data/telemetry.db` | Room history file. Set to `off` to disable it |

## How a room works

1. `POST /api/rooms` creates a room and returns a four-character code plus a host token.
2. The host opens `/r/CODE`; the client stores the token and claims the host seat over the WebSocket.
3. Everyone else opens the same URL and is seated automatically. They can change their name and avatar from the lobby at any time.
4. The host picks a game in the lobby (or the landing page picks it at creation) and starts. The server runs a three-second countdown, creates the game, and broadcasts it.
5. Minesweeper reveals, flags, chords, lives, and cursors are server-authoritative; the server never sends unrevealed mine locations. Sudoku entries are server-authoritative and the solution is only sent with the final result. Klondike and FreeCell moves are validated by the server and the stock and face-down cards stay hidden.
6. Results appear at the end, then everyone returns to the lobby automatically (or the host can go back immediately) and picks the next game.

Rooms pause when everyone disconnects and close 24 hours after the last activity. Disconnected seats are held for 90 seconds in the lobby and 5 minutes during a round. Host control migrates to the earliest connected player after 60 seconds.

The first click is always safe: mines are placed after that click, excluding the clicked cell and its eight neighbours.

## Rules and controls

**Minesweeper**

- The flag counter counts flags placed **plus mines that were accidentally hit**, so a triggered mine still counts as an accounted-for mine.
- Tap/click a hidden tile to reveal it.
- Long-press on touch, right-click on desktop, or switch to **Flag** mode to place a flag.
- Tap a revealed number whose mines match its count to chord (reveal all remaining neighbours). A mine that was already uncovered by accident counts toward that number just like a flag, so a chord still goes through once every mine around it is either flagged or already sitting open.
- Desktop keyboard: arrows move, Space/Enter reveals or chords, `F` flags.
- Shared lives: every mine costs the table one heart. At zero the round ends and all mines are shown.
- Board presets: Cozy 9×9/10, Classic 16×16/40, Big 30×16/99. Hosts can change the board size and seat count directly in the lobby; the settings sheet handles lives and late join.

**Sudoku**

- One shared 9×9. Darker cells are givens and cannot be changed.
- Tap a cell and a number, or use `1`–`9` on a keyboard. `Backspace`/`Delete` clears a cell.
- Wrong digits turn red. Anyone can replace them, so the table fixes mistakes together.
- The server validates every entry against the solution and checks for a complete grid. No lives; the result records time and mistakes.
- Difficulty choices are Easy (45 clues), Medium (36), Hard (30), and Extra Hard (26).
- Clue removal always keeps at least one given in every row, column, and box, so no line ever renders completely blank.
- Late join is on by default so a friend can jump into a running game.

**Klondike**

- One shared table. Build the four foundations up from ace to king, and build the seven tableau columns down in alternating colours.
- Tap the stock to draw one or three cards (host setting). When the stock is empty, tap it again to recycle the waste.
- Kings are the only cards that start an empty tableau column.
- Tap a card and then tap its destination. Double-tap a card to send it straight to its foundation when the move is legal.

**FreeCell**

- All 52 cards are dealt face up into eight columns; the first four columns have seven cards. No stock.
- Four free cells hold one card each. Foundations build up by suit, tableau columns build down in alternating colours.
- Sequences move as a unit when there are enough free cells and empty columns.
- Same controls as Klondike: tap, then tap the destination, or double-tap to auto-send to a foundation.
- The lobby records moves by player in the result. There are no turns and no private hands.

## Scripts

```bash
npm run dev        # Node + Vite, hot reload
npm run build      # typecheck, build client, bundle server
npm start          # run the production build
npm run typecheck  # tsc --noEmit
npm test           # board, solitaire, sudoku, room, protocol, and code tests
```

## Project layout

```
assets/         README screenshots (cropped viewport captures)
src/
  client/
    components/    board, sudoku, solitaire, lobby, invite panel, results, dialogs
    lib/           socket, storage, router, cursors, copy, API
    pages/         home, join, room
    styles.css
  server/
    index.ts       HTTP, static files, OG meta, WebSocket upgrade
    room.ts        room state machine, game selection, intents, host migration
    registry.ts    room codes, creation limits, TTL sweep
    telemetry.ts   SQLite sink for the room history
    board.ts       mine placement, flood fill, numbers
    sudoku.ts      Sudoku generator, solver, completion check
    solitaire.ts   Klondike and FreeCell deal, move validation, win check
    protocol.ts    Zod message schemas
  shared/
    types.ts       room/player/round/message types and codes
tests live beside the source as *.test.ts
```

## Telemetry

Every room writes its history to a SQLite file as it goes, so "how many people
played this week" is a query, not a guess. The game only writes: nothing reads
the database, and if it cannot be opened the server says so at boot and carries
on without it. The directory is created on demand.

It uses the SQLite binding built into Node, so it needs Node 22.13 or newer. On
an older runtime the server logs one line and runs without history — the game
itself never depends on it. Node still prints an experimental-feature warning for
this module at startup; that is the binding talking, not a broken install.

```bash
sqlite3 data/telemetry.db
```

| Table | What it holds |
|---|---|
| `rooms` | One row per room instance: code, settings, when it opened, closed, and why |
| `players` | One row per seat or watcher: name, avatar, `joined_at` / `left_at`, why it ended |
| `presence_events` | Connect and disconnect blips inside a seat's life |
| `rounds` | One row per game played: `started_at`, `ended_at`, `duration_ms`, `result`, player count, settings and details as JSON |
| `round_scores` | One row per seat per finished round, scored in that game's own units inside `score_json` |

All timestamps are epoch milliseconds (UTC). Room codes are reused, so rows key
on an internal room uuid rather than the four letters: `rounds.room_id = rooms.id`.

A seat outlives a short drop (90 s in the lobby, 5 min mid-round), so
`joined_at → left_at` is how long the seat lasted and `presence_events` is when
the person was actually connected.

`result` is `won`, `lost`, or `abandoned`. A round still in progress when the
room emptied or closed is recorded as abandoned at that moment. One left behind
by a crashed process is patched to abandoned at the next boot, along with its
room and seats (reason `crash`); it keeps `ended_at` NULL, because nobody saw it
end, so it counts in a round total but stays out of duration averages.

```sql
-- Seats taken per day (players and watchers alike)
SELECT date(joined_at / 1000, 'unixepoch') AS day, count(*) AS seats
  FROM players GROUP BY day ORDER BY day DESC;

-- What gets played, and how it ends
SELECT game,
       count(*) AS rounds,
       round(avg(duration_ms) / 1000) AS avg_seconds,
       sum(result = 'won') AS won,
       sum(result = 'lost') AS lost,
       sum(result = 'abandoned') AS abandoned
  FROM rounds WHERE ended_at IS NOT NULL GROUP BY game ORDER BY rounds DESC;

-- The busiest rooms: how long they stayed open and how many seats they held
SELECT code,
       datetime(created_at / 1000, 'unixepoch') AS opened,
       round((closed_at - created_at) / 1000.0 / 60, 1) AS open_minutes,
       close_reason,
       (SELECT count(*) FROM players WHERE room_id = rooms.id) AS seats
  FROM rooms WHERE closed_at IS NOT NULL ORDER BY created_at DESC LIMIT 20;

-- Leaderboard across every room: cells revealed per Minesweeper player
SELECT json_extract(score_json, '$.cells') AS cells,
       name,
       datetime(started_at / 1000, 'unixepoch') AS played_at
  FROM rounds r JOIN round_scores s ON s.room_id = r.room_id AND s.round_id = r.id
 WHERE r.game = 'minesweeper' ORDER BY cells DESC LIMIT 20;
```

Solo rooms never touch the server, so they are not in here. Set `TELEMETRY_DB=off`
to stop writing the file entirely.

## Deploying

A small Dockerfile is included:

```bash
docker build -t minesweeper-together .
docker run -p 3000:3000 -e PUBLIC_ORIGIN=https://play.example -v telemetry:/data minesweeper-together
```

`/data` is where the room history file lives (see [Telemetry](#telemetry)). The
named volume keeps it across container rebuilds; without one, history lasts only
as long as the container does.

Use one instance. Rooms are in memory and WebSocket connections must reach the same process. If you need multiple instances or restart survival, move room state to Redis and add sticky room routing.

## Limits and deliberate cuts

- **No accounts, friends list, public matchmaking, or chat.** The link and the table are the social layer.
- **No database for game state.** A process restart ends live rooms. The only thing written to disk is the room history in [Telemetry](#telemetry).
- **Four-character codes are casual, not secret.** Join attempts are rate-limited. For a public stream, do not show the code on screen.
- **No kick UI.** The host can close the room; a leaked link is handled by closing it.
- **No sound.** Multiple devices in one room would turn it into a casino. There are haptics on flagging and a visual celebration on a win.
- **Classic 16×16 on a phone is dense.** The tiles are still tappable and the long-press flag works; Cozy is the friendlier preset for a phone-only table.
