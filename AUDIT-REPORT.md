# Deep Scan Report — `multiplayer-games` (Minesweeper/Sudoku/Klondike/FreeCell/Mahjongg)

Date: 2026-12-11 · Method: full read of every source file + 4 parallel deep audits (server, shared engines, React components, client libs), with headline findings re-verified by executable probes against the real engine code.

## Baseline health

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ clean |
| `npx vitest run` | ✅ 88/88 tests pass (10 files) |
| `npm run build` | ✅ tsc + vite + tsup all succeed |
| Wire smoke test (`smoke-wire.mjs`) | protocol assertions match server behavior |

The codebase is in good shape: strict TS, zod on every wire message, delta-based protocol, careful timer hygiene, deterministic seeded RNG. The findings below are the rough edges.

---

## A. Confirmed bugs (ranked by impact)

### A1. HIGH — Klondike **undo desyncs `faceDown`** between server and client
`src/shared/solitaire.ts:297-369` (`diffSolitaire`/`applySolitaireMoves` carry only card positions) + `src/shared/engine/room.ts:1347-1365` (undo broadcasts a diff) + `src/client/lib/roomReducer.ts:196-211`.

Undo restores the server's full snapshot (including `faceDown`), but the wire carries only `SolitaireCardMove[]`. `faceDown` is not derivable from card positions, and `applySolitaireMoves` only clamps `faceDown` downward on removal — it can never re-bury a card.

Reproduced by probe: column `[7♠(down), 6♥(up)]` fd=1 → move 6♥ away (7♠ flips, fd=0, both sides agree) → **undo** → server fd=1, client fd=0. The client renders the face-down card face-up, and any client-side move of that card is silently rejected by the server (`movingCards` requires `position >= faceDown`) with no error feedback. Persists until the next full `room` broadcast (moves never trigger one). Klondike-only; FreeCell `faceDown` is always 0. The existing test suite replays draw/recycle cycles but never an undo.

**Fix:** carry `faceDown` (or the whole restored state) in the undo's `solitaireMove` message and apply it wholesale, or broadcast a full room state after undo.

### A2. HIGH — Duplicate join on one socket creates a permanent **phantom seat**
`src/shared/engine/room.ts:545-677` (`handleJoin` dedupes only by token hash).

A second `join` on the same `Client` with no token falls through to seat creation: a second `Player` shares the same `Client` object. The first seat keeps `connected: true` and no `removeAt`, so `sweep()` never removes it and `disconnect()` only clears the seat matching `client.playerId` (the newest). Verified by probe: after double-join + disconnect + 10-minute sweep, the phantom survives.

Consequences:
- Every `broadcastRoom` delivers **twice** to that socket → `roomReducer` applies incremental messages twice: solitaire `applySolitaireMoves` pushes the moved card a second time (duplicate cards corrupt the shared-table view); mahjong `moves` doubles. Absolute-state messages (cells/flags/sudoku) happen to be idempotent.
- `connectedPlayers()` never reaches 0 → pause-when-everyone-gone never fires; the room is never swept and stays on the 7-day expiry path.
- Phantom seats consume `maxPlayers` (can trigger `full` for real players) and break the `maxPlayers < players.size` settings check.

Reachable via double-submit, retry logic, or the solo tab's reconnect path (`useRoomLocal.ts:95-101` reuses one Client).

**Fix:** in `handleJoin`, if `this.playerFor(client)` already exists, re-seat/re-welcome that entry instead of creating a second one.

### A3. HIGH — `POST /api/rooms` body is effectively unvalidated
`src/server/registry.ts:49-79` + `src/server/index.ts:191-193` (body cast, never validated; the WS path has zod, this one doesn't). Two verified holes:

1. **`maxPlayers` NaN**: `{"maxPlayers":"abc"}` → `Math.floor("abc")` → `NaN` survives `Math.max/min`. In the room: `players.size >= NaN` is always false → **the room never reports full and accepts unlimited players**; the two-seat start rule is skipped; `toPublic()` emits `maxPlayers: null`.
2. **Prototype-chain `preset`**: `input.preset in PRESETS` matches `Object.prototype` keys — `"constructor"`, `"toString"`, `"__proto__"`, `"hasOwnProperty"`, `"valueOf"` all pass, yielding `width/height/mines === undefined`. A Minesweeper round then has NaN bounds checks, `placeMines` builds zero candidates, and the round becomes **a zombie that can neither be won nor lost** (probe-verified). `src/shared/types.ts:161` already exports an unused `isPreset()` that would fix this.

Side effect: `node:sqlite` throws on `undefined`/`NaN` binds, so a bad create loses its `room_created` telemetry row (contained per-row — later writes recover — but one console error + one lost row each).

**Fix:** run the body through a small zod schema (reuse the `settings` schema shape from `src/server/protocol.ts`), or at minimum `Object.hasOwn(PRESETS, …)` + `Number.isFinite` gates.

### A4. HIGH — Minesweeper keyboard navigation is broken: `cellRefs` is never populated
`src/client/components/Board.tsx:214,220` + `289-309`.

`moveFocus()` does `cellRefs.current[clamped]?.focus()`, but nothing ever writes to `cellRefs` — `Cell` receives no `ref`. Arrow/Home/End update the `focusIndex` state (which only drives `tabIndex`) but **DOM focus never moves**: the focus ring stays glued to the original cell while Space/Enter/`f` act on the invisible `focusIndex` cell.

**Fix:** pass `ref={el => (cellRefs.current[i] = el)}` to each `Cell` (React 19 allows `ref` as a prop), or focus via `boardRef.current.querySelector('[data-index="…"]')`.

### A5. MED — Solver DFS ignores `cutShort` → possible false "unsolvable"
`src/client/lib/solitaireSolver.ts:665-668` sets `ctx.cutShort = true` when a branch hits the depth limit, but the final return (line 684-685) is `search(0) ? 'solvable' : 'unsolvable'` — it never consults `cutShort`, unlike `searchBestFirst` (line 280). A Klondike position whose win needs > 1500 depth (or where depth-limit pruning removes the only win) returns `'unsolvable'`, and `solveSolitaire` (lines 709-715) skips the best-first fallback — the UI shows a wrong "Stuck" pill. Rare, but a real completeness hole.

**Fix:** `return search(0) ? 'solvable' : ctx.cutShort ? 'unknown' : 'unsolvable';`

### A6. MED — Stale reconnect timer causes duplicate connect attempts
`src/client/lib/useRoomSocket.ts:157-161,170-182,195-213`.

`socket.onclose` schedules `reconnectTimer`, but neither `wake` (visibility/online), `connect()`, nor `doConnect` ever clears it. Sequence: network drops → backoff timer pending → user tabs away/back → `wake` reconnects successfully → the old timer fires later → `doConnect` closes the now-healthy socket and reconnects again: wasted join round-trip, spurious "Reconnecting…" flicker, server-side replace churn.

**Fix:** clear `reconnectTimer.current` at the top of `doConnect`.

### A7. MED — `Modal` steals focus on every parent re-render while open
`src/client/components/ui.tsx:96-134` (effect deps `[open, onClose]`); all callers pass inline `onClose` arrows (`RoomPage.tsx:572,578,587,592,609`, `Results.tsx:467`, `SettingsSheet.tsx:89`, `ProfileModal.tsx:41`).

RoomPage re-renders on every room message, so the effect re-runs constantly: cleanup refocuses the element outside the modal, then the new run refocuses the first focusable 40 ms later. With the invite/profile/settings modals open in a live room, incoming messages bounce focus ✕-button-ward; typing in ProfileModal's name field gets interrupted.

**Fix:** keep `onClose` in a ref and depend only on `open`, or `useCallback` every `onClose`.

### A8. MED — SettingsSheet (and ProfileModal) drafts reset on every room broadcast
`src/client/components/SettingsSheet.tsx:46-55` (deps `[open, settings]`); `ProfileModal.tsx:22-27` same pattern.

`room.settings` is a fresh object on every `room` message (`roomReducer.ts` spreads fresh JSON), so mid-edit, any other player joining/leaving/renaming reverts all unsaved changes in the open sheet.

**Fix:** reset drafts only on the `open` false→true transition (compare with a ref).

### A9. MED — Solver worker has no error path
`src/client/lib/useSolitaireSolver.ts:49-66` sets only `onmessage`; `solitaireSolver.worker.ts:22-26` has no try/catch. `solveSolitaire` re-throws non-budget errors (line 691), so an exception kills the worker silently and the status pill stays "Checking…" indefinitely.

**Fix:** `worker.onerror = () => setStatus('unsure')` and/or try/catch in the worker posting an `'unknown'` verdict.

### A10. MED — `send()` silently drops messages while the socket is not OPEN
`src/client/lib/useRoomSocket.ts:184-188`. Boards disable input when `connection !== 'open'`, but there is a window (up to ~40 s, the server's ping cycle) where TCP is half-dead, the client still reports OPEN, and clicks/cursor messages vanish with the UI showing "Live".

**Fix:** queue non-OPEN sends (bounded, flush on open) or at least toast on dropped non-cursor messages.

### A11. MED — Mahjong selections survive a shuffle and point at a different tile
`src/shared/engine/room.ts:1471-1477`: shuffle doesn't clear `mahjong.selections`. Occupancy is unchanged so the selected index is still "free", but `tiles[i]` is now a different type — the selection outline stays on a tile the player never picked (client matches, so purely visual; matching itself stays correct).

**Fix:** clear all selections on successful shuffle (broadcast `mahjongSelect null` per player).

### A12. MED-LOW — Room can become permanently host-less
`src/shared/engine/room.ts:612-650` + `src/server/registry.ts:94-103`. If the creator POSTs `/api/rooms`, gets the token, and never connects with it (token lost before first join — the client only persists it on `welcome`), `hostId` stays null forever and `pendingHostHash` is never cleared: nobody can `start`, `settings`, `lobby`, or `close`. No server-side recovery path.

**Fix:** let the first joiner claim host when no one holds the pending hash (or clear it after a timeout).

### A13. MED-LOW — OG/Twitter meta tags are silently dropped
`src/server/meta.ts:43-45` applies tags via `.replace('<!--OG-->', tags)`, but `index.html` contains no `<!--OG-->` marker (grep-verified: the marker exists only in meta.ts). Every computed `og:*`/`twitter:*` tag — including the per-room "Join the table · CODE" title for `/r/:code` — is discarded; only the `<title>` regex lands. Shared room links preview with the generic description and no image.

**Fix:** add `<!--OG-->` inside `<head>` of `index.html`.

### A14. LOW — Minesweeper long-press can double-fire on overlapping pointers
`src/client/components/Board.tsx:103-113`: `onPointerDown` overwrites `pressTimer.current` without clearing the previous timer. Two fingers (or a fast re-press) → both timers fire → flag toggled on→off with two haptics. **Fix:** `clearTimer()` at the top of `onPointerDown`.

### A15. LOW — 15 s idle timeout kills sockets still actively retrying joins
`src/server/index.ts:259-269`: `joined` is set only after a successful room lookup; a client hammering wrong/expired codes (or retrying `full`) gets "sat idle too long" + close 4000 mid-retry. The timer is never reset by join attempts.

### A16. LOW — `joinAttempts` map grows unboundedly
`src/server/index.ts:25,117-127`: timestamps are filtered per IP on access, but map keys are never deleted (the registry prunes its own `creates` map; nothing prunes this one). Slow leak on long-running/IPv6 deployments. **Fix:** prune in the existing 30 s sweeper.

### A17. LOW — Cooldown quirks in the engine
- `handleFlag` uses a 10 ms cooldown while reveal/chord use 55 ms (`room.ts:1064` vs `995/1087`), and **all actions share `player.lastActionAt`** — flag spam is 5.5× faster than everything else and flagging resets the timer that gates reveal/chord/sudoku/solitaire/mahjong.
- Cooldown is consumed by actions the server silently drops: clicking a given sudoku cell (`room.ts:1237-1241`), an invalid solitaire move (`1344+1392`), a failed mahjong match (`1467+1479`) burns the window with zero feedback — "the game ignored me".

### A18. LOW — Assorted client-lib warts (each verified)
- `api.ts:57,93`: unguarded `response.json()` (raw `SyntaxError` instead of `ApiError`) and no fetch timeout (hanging request = spinner forever).
- `copy.ts:10-25`: the fallback textarea is removed only on the success path; a throw leaks it in the DOM.
- `Home.tsx:49-52`: `if (creating) return` reads stale state within one tick — two synchronous clicks can fire two `createRoom` POSTs.
- `storage.ts`: `ms:token:<CODE>` and `ms:solo:<CODE>` keys accumulate unboundedly; `clearSoloRoom` has zero call sites.
- `useRoomSocket.ts:159`: backoff has no jitter — after a server restart all clients reconnect in lockstep (thundering herd).
- `format.ts:8-17`: `formatClock(NaN)` renders "NaN:NaN" (reachable if a countdown timestamp is NaN).
- `useRoomLocal.ts:75-78`: `deliverRef.current` assigned during render (latent under concurrent rendering).
- Uncleaned short timers: `InvitePanel.tsx:74-77`, `Results.tsx:369-375`, `RoomPage.tsx:339-345,372-379` (leave/closeRoom can race a fatal message: brief `FatalRoom` flash before navigate).
- `roomReducer.ts`: `life` case drops the `by`/`i` fields the server sends; `you.role` is never refreshed on `room` messages; `mahjongSelect` ordering can differ from the server's sorted `toPublic` (cosmetic).

### A19. LOW — Accessibility gaps
- `InvitePanel.tsx:104-135`: join-screen portal has `role="dialog"`/`aria-modal` + Escape, but no initial focus, focus trap, or focus restore.
- `RoomChrome.tsx:92-112`: room menu has no Escape-to-close, no focus management.
- `SudokuBoard.tsx:91`/`SudokuGame.tsx:261`: cells use `disabled={!onSelect}` (always provided) — spectators and the `resuming` window can still select cells the pad can't act on.

### A20. LOW — Design-intent questions (confirm, not necessarily fix)
- Unlimited Klondike passes (`solitaire.ts:248-257` — strict rules cap draw-3 at one pass).
- A chord can consume multiple lives at once (`room.ts:1126`: up to 8 mines → instant loss from one bad chord with lives=2), while a single reveal costs ≤ 1.
- `mahjongStuck` is exported but never imported by `room.ts` — a stuck board waits for a player to press shuffle; if everyone is AFK the round stalls indefinitely (the room only pauses when everyone disconnects).
- `newId` modulo bias: `byte % 28` over 0..255 gives the first 4 alphabet chars ~11% higher probability (`crypto.ts:15-21`); cosmetic, IDs aren't gameplay-critical.
- `toPublic` shares references (`settings`, `givens`, `lastResult` are not copied — `room.ts:410,457,470`). Solo rooms run the engine in-tab with messages crossing by reference; current client code is read-only, so latent only.
- Dockerfile runs as root (no `USER` directive).
- Dead code: the oversized-message check counts characters while ws enforces bytes before the handler (`index.ts:273-276` — never fires); `@fastify/static` is a dependency but imported nowhere; `isPreset` unused.

---

## B. Performance opportunities

### B1. HIGH (client) — The whole minesweeper board re-renders on every network message
`RoomPage.tsx:489-493` (also `459-466,475-478`) passes fresh inline arrow handlers on every render → invalidates `Board`'s `memo`; inside `Board`, `activate` (`Board.tsx:223-235`) is recreated per render → invalidates every `Cell`'s `memo`. RoomPage re-renders on **every** reducer change — every `cells`/`flag`/`life`/`room` message plus the 650 ms/360 ms highlight-clear timers. Result: up to 480 cells fully re-render on every reveal by any player. (Cursor movement is spared — it goes through the external store to `PresenceLayer` only — good design.)

**Fix:** `useCallback` the send-handlers in RoomPage (they only close over stable `send`) and `useCallback(activate)` in Board. The memo chain then hits and only changed cells re-render.

### B2. MEDIUM (client) — Un-memoized boards + 5 Hz timers + a dependency-less layout effect
- `SolitaireGame.tsx:42` uses `useNow(200)`; `SolitaireBoard.tsx:266` is not memoized; `SolitaireBoard.tsx:446-475` runs a **dependency-less** `useLayoutEffect` that does `querySelectorAll('[data-card]')` + `getBoundingClientRect()` per card (~52) + location-map rebuilds on **every** render — forced synchronous layout ~5×/s while idle, more during drags. The FLIP diff only needs to run when `solitaire` identity changed.
- Same pattern lighter: `SudokuGame.tsx:71` + unmemoized `SudokuBoard` (81 cells at 5 Hz); `MahjongGame.tsx:33,59` + unmemoized `MahjongBoard` (up to 144 tiles at 5 Hz **plus** `hasFreeMatch`'s O(free²) scan recomputed every render); `Countdown.tsx:19` re-renders up to 480 ghost spans at ~8 Hz though only `remaining` changes.

**Fix:** `memo` the board components; gate the measurement effect on `solitaire` identity; raise timer intervals where only seconds are displayed; memoize `hasFreeMatch` per tiles identity.

### B3. MEDIUM (client) — One 413 kB JS bundle, no code splitting
Build output: `index-*.js` 413.30 kB (125 kB gzip) as a single chunk; `qrcode` ships in the main bundle though only the invite panel needs it. **Fix:** lazy-load `QRCodeImage`/InvitePanel (`React.lazy`), consider route-level splitting for Results/Lobby.

### B4. MEDIUM (server) — Static serving: no compression, sync I/O, no ETags
`src/server/index.ts:90-100,209-230`: no `@fastify/compress` (bundles served raw), `existsSync`+`statSync`+`readFileSync` per request (blocking), no `ETag`/`Last-Modified` (no 304s even where caches expire). Hashed assets are immutable-cached so repeat traffic is mostly client-cached, but every fresh load re-reads every bundle synchronously. **Fix:** add compress; add ETag/Last-Modified; optionally an mtime-keyed in-memory cache for small assets.

### B5. MEDIUM (server) — Broadcast fan-out costs
`room.ts:482-496`: `broadcast` JSON-stringifies the same message **once per recipient**; `broadcastRoom` rebuilds and **sorts** the revealed/flags arrays in `toPublic()` each call (~7-9 KB per recipient late in a big round). `handleProfile`/`handleSettings` have **no per-player cooldown** (unlike gameplay actions), so a spamming client turns each tiny message into a full-room broadcast. **Fix:** stringify once per broadcast and send the same string; add a short cooldown/coalescing to profile/settings.

### B6. LOW (client) — Cursor pipeline lacks frame batching
`cursors.ts:38-47,81-91`: each cursor message synchronously rebuilds the snapshot and notifies `useSyncExternalStore` (no rAF coalescing); with N active players at 10 Hz each, `PresenceLayer` re-renders N×10×/s. `styles.css:2710-2715` animates `left/top` with `will-change` — `transform: translate3d` avoids layout. Also `useCursorEmitter` never resets `lastCell` when `disabled` flips. **Fix:** coalesce emits with `requestAnimationFrame`; use transform.

### B7. LOW (client) — Solver memory growth (measured)
Best-first search pushes all children onto the heap before the visited check; measured ~240 MB heap for one Klondike solve (seed 55, 2.5 s), 68-103 MB FreeCell. Worker isolation bounds the damage, but low-memory devices can thrash. **Fix:** store node ids + parent pointers instead of full state refs, check `visited` before pushing, or lower `maxNodes` for the fallback pass.

### B8. LOW (client) — Reducer rebuilds full arrays per delta
`roomReducer.ts:77-91` (`mergeCells`) rebuilds and re-sorts the full revealed array (≤480) per `cells` message; `flag`/`sudokuCell` filter+sort per message. Fine at current sizes; noted for completeness.

### B9. LOW (client) — Misc re-render nits
- `RoomPage.tsx:565-567`: `HudSlotContext.Provider value={{center, side}}` is a fresh object every render (trivial `useMemo` fix).
- `Results.tsx:478-487`: `view` useMemo depends on `room`, whose identity changes with every `room` message — the whole ResultView rebuilds during the results screen.
- `room.ts:1165-1168`: `handleFlagChord` emits one broadcast per flagged cell instead of one batched message; `endRound`/`traceAbandonedRound` count flags with an O(players × flags) scan (`1188-1190, 1598`).

### Engine performance — measured, all fine
`generateSudoku` worst 1-7 ms per round (synchronous in `beginRound`, acceptable); `dealMahjong` ≤ 5 ms; full 480-cell minesweeper clear 3.4 ms; `toPublic` on a full board 0.04-0.06 ms (called on join/leave/pause, not per move); solitaire per-action snapshot+move+diff ~0.01 ms; mahjong layout graph built once per layout and cached. No per-message/per-frame hot-path problems found in the engine itself.

---

## C. What's already good (verified, not assumed)

- **Wire design:** zod bounds every field; gameplay traffic is delta-only (`cells`, `flag`, `sudokuCell`, `solitaireMove`, `mahjongMatch`); cursors are slim and quantized; results are sent once then omitted (`smoke-wire.mjs` asserts all of this).
- **Connection lifecycle:** stale-socket guards on every handler, fatal close codes 4001-4003 handled once, seat TTLs (90 s lobby / 5 min playing) with sweep, pause/resume clock shifting verified, host migration after 60 s cancelled on reconnect, all room timers cleared on every exit path.
- **Reconnect auth:** 128-bit tokens, SHA-256 at rest, seat takeover race-neutralized by the `player.client.id !== client.id` guard.
- **Determinism/fairness:** all randomness flows `randInt` (rejection-sampled) → `mulberry32` → Fisher-Yates; mine-placement uniformity and first-click safety fuzz-verified (2000 trials, 0 violations); deals reproducible per seed.
- **Game rules:** flood-fill matches an independent BFS reference over 3000 fuzz trials; sudoku uniqueness holds at all difficulties with ≥1 clue per line; FreeCell supermove capacity `(F+1)×(E+1)` verified in all cases; mahjong deals 180/180 solvable under real rules; solitaire undo-engine fidelity white-box tested (apply/undo + forced autoplay sweep restores exact state across ~1000 fuzz moves).
- **Telemetry:** sink errors swallowed per-row, crash-orphan reconciliation at startup, WAL with DELETE fallback.
- **Client teardown:** both transports clear sockets, timers, workers, cursors, and the in-tab engine on unmount; no StrictMode double-mount churn.

---

## D. Suggested fix order

1. **A1** undo `faceDown` + **A2** phantom seat (both corrupt client-visible shared state under reachable scenarios)
2. **A3** create-input validation (one small zod schema) + **A4** cell refs (keyboard nav)
3. **A5/A6/A7/A8/A9/A10** solver + socket + modal correctness cluster
4. **B1** memo-chain restore (biggest perceived-perf win) then **B2/B3**
5. **A11-A20** and **B4-B9** as time allows; confirm product intent on the A20 design questions.