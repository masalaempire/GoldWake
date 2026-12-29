# Goldwake architecture and feature guide

Use the directory containing this file and [package.json](package.json) as the project root. Edit `src/`, `public/`, `scripts/`, and `tests/`. The build regenerates `dist/` and `.site-assets/`. ZIPs and text exports in the parent folder are snapshots.

**Start production changes in [masalaempire/GoldWake](https://github.com/masalaempire/GoldWake).** Commit changes through GitHub or push them from a local checkout. Use [the GitHub release workflow](#github-releases) for the live game. Leave the Cloudflare dashboard editor and manual Wrangler deployments out of routine releases.

| Game | Browser entry | Simulation clock |
| --- | --- | --- |
| [FPS Arena](#fps-arena) at `/fps/` | [Lobby and game loop](src/arena/client/main.ts) · [HTML](public/fps/index.html) · [CSS](public/fps/arena.css) | [Arena](src/arena/game.ts) · 64 Hz · **milliseconds** |
| [Pirate Gold Race](#pirate-gold-race) at `/` | [Menu and game loop](src/client/main.ts) · [HTML](public/index.html) · [CSS](public/style.css) | [Match](src/server/match.ts) · 30 Hz · **seconds** |

Both games use TypeScript, Three.js, DOM controls, and esbuild. [Shared interface styles](public/ui.css) define fonts, color, controls and safe areas. See [account.css](public/account.css) for authentication and [voyage.css](public/voyage.css) for race instruments. The arena separates [lobby and settings](public/fps/arena.css), [match HUD](public/fps/hud.css), [armory](public/fps/armory.css), [collection](public/fps/locker.css) and [trades](public/fps/trade.css).

Each game has its own weapons, physics, and network protocol. The race menu saves its query string in `sessionStorage` under `gw:harbor` and navigates to the FPS page. The FPS return link restores the race invitation.

[Run locally](#run-locally) · [Multiplayer](#multiplayer) · [Checks and releases](#checks-and-releases) · [Player guide](docs/PLAYING.md) · [Hosting](docs/HOSTING.md) · [Overview](README.md)

## Run locally

Use Node.js **22.18+**. On a fresh checkout, install the locked dependencies with `npm ci`. The development commands build once and start a server. Rebuild after edits.

| What you need | First terminal | Second terminal |
| --- | --- | --- |
| Standalone game, both modes, fully local | `npm run dev` on [4173](http://127.0.0.1:4173/) | `npm run test:fps` for FPS or `npm run test:net` for the race |
| Local Cloudflare Worker, Durable Objects and D1 | `npm run dev:cloudflare` on [8787](http://127.0.0.1:8787/) | `npm run test:accounts` for signed-in FPS, `npm run test:cloudflare` for the race or `GAME_URL=http://127.0.0.1:8787 npm run test:fps` for guests |
| Older race-only HTTP adapter | `npm run dev:site` on [4180](http://127.0.0.1:4180/) | `npm run test:site` |

**For a quick FPS session**, open [the local arena](http://127.0.0.1:4173/fps/) on the standalone build. Create a private room, copy the invite into a second tab, and join opposite teams. Warm-up has free equipment. Press **G** as host to start with uneven teams. Use [Bomb Defusal](http://127.0.0.1:4173/fps/?game=defusal) to start on Foundry.

**Select NEA for a local Worker room.** The Cloudflare build enables `ARENA_REGIONS` even under local Wrangler. Beijing and Auto can contact the live IP, and the Beijing host only accepts the production website origins.

If Node is available without npm and `node_modules/` is already populated, use `node scripts/build.mjs` followed by `node dist/server.cjs`. Run individual tests with `node --test tests/arena-match.test.ts`.

## FPS Arena

Paths in this table are relative to [src/arena/](src/arena/). Elimination defaults to Breakwater and Bomb Defusal defaults to Foundry. Private and local team games can use either combat map. [Parkour](http://127.0.0.1:4173/fps/?game=parkour) offers Highwater, Redwash and Mossfall. All three modes share the same movement simulation.

| Change | Start here | Check under `tests/` |
| --- | --- | --- |
| Price, damage, ammo, reload, zoom, equipment | `catalog.ts` owns `GUN_GROUPS`, `WEAPONS`, `GEAR`, and `SHOP`. `shop.ts` calculates offers, charges, trades, and refunds. `client/ui.ts` displays the armory. | `arena-arsenal.test.ts`, `arena-match.test.ts`, `arena-net.ts` |
| Movement, aiming, combat | `sim.ts` handles slots, movement and fire timing. `recoil.ts` drives climb, drift and Ada recovery. `aim.ts` handles hit traces, shotgun pellets and stance-dependent spread for every gun. `utility.ts` handles thrown explosives and smoke. | `arena-physics.test.ts`, `arena-aim.test.ts`, `arena-spread.test.ts` |
| Parkour course, checkpoints and rewards | [parkour.ts](src/arena/parkour.ts) defines Highwater in landing order. [client/maps/highwater.ts](src/arena/client/maps/highwater.ts) builds the decks, with scenery in [highwater-bay.ts](src/arena/client/maps/highwater-bay.ts). Follow `Arena.runCourse` → `ArenaHost.saveFinish` → `recordFinish` and [D1 standings](migrations/0005_parkour_leaderboard.sql). See also `redwash.ts`, `mossfall.ts` and their builders in `client/maps/`. | `redwash.test.ts`, `mossfall.test.ts`, `arena-ghost.test.ts`, `arena-flight.test.ts`, `arena-parkour.test.ts`, `highwater-route.ts`, `parkour-rooms.test.ts`, `accounts.test.ts`, `account-net.ts --parkour` |
| Mode, team rules, scoring, round timers | `catalog.ts` defines modes and constants. In `game.ts`, follow `start`, `begin`, `objective`, `finish`, `advance`, and `sample`. The planted charge is separate from the throwable powder bomb. | `arena-defusal.test.ts`, `arena-match.test.ts` |
| Accounts, career stats and coins | [Shared menu](src/client/account.ts), [account API](src/accounts/api.ts), [auth](src/accounts/auth.ts) and [D1 migration](migrations/0001_accounts.sql). Follow `Arena.damage` → `ArenaHost.saveKill` → [recordKill](src/accounts/progress.ts). | `accounts.test.ts`, `arena-progress.test.ts`, `account-net.ts` |
| Weapon finishes, crates, resale and equipment | `skins.ts` owns odds, prices and the catalog assembled from `skins/`. Follow `client/collection.ts`, `client/locker.ts`, [server operations](src/accounts/locker.ts) and [D1 inventory and receipts](migrations/0003_weapon_skins.sql). See [the player guide](docs/PLAYING.md#weapon-finishes-and-crates). | `weapon-skins.test.ts`, `accounts.test.ts`, `arena-locker.ts` |
| Skin art, inspection and multiplayer display | `client/finish-art.ts` projects the art from `client/finishes/`. See `client/arms.ts`, `client/boarding-knife.ts`, `client/locker-preview.ts`, `client/locker-chest.ts`, `client/crate-themes.ts` and `client/inspection.ts`. Follow `arenaIdentity` through `host.ts`, `game.ts`, `protocol.ts`, `client/view.ts`, `client/raider.ts` and `client/replay.ts`. | `arena-catalog.ts`, `arena-inspection.test.ts`, `arena-bindings.test.ts`, `arena-progress.test.ts`, `arena-replay.test.ts` |
| First-person hands, inspection and knife swings | `client/inspection.ts` handles timing and interruptions. `client/inspection-framing.ts` fits the weapon to the HUD. See `client/hands.ts`, `client/gun-inspection.ts` and `client/knife-motion.ts` for the poses, `client/view.ts` and `client/raider.ts` for local and remote playback. Keep strike timing in `sim.ts` and `catalog.ts`. | `arena-inspection.test.ts`, `arena-arsenal.test.ts`, `arena-render.mjs` |
| Live trades | `trade.ts` defines messages, sealed crate IDs and ownership counts. [Locker receipts](src/accounts/locker.ts) settle both players’ offers. Follow `client/trade-window.ts`, `client/trade-link.ts`, the [Worker](src/cloudflare/worker.ts) and [TradeHall](src/accounts/trading.ts). [Rollout order](docs/HOSTING.md#weapon-inventory-and-trades). | `trading.test.ts`, `trade-net.ts` |
| Registered names and guest labels in both games | [playerIdentity](src/accounts/auth.ts), [hosted joins](src/cloudflare/worker.ts), [Beijing](src/server/beijing-progress.ts), [ArenaHost](src/arena/host.ts), [account menu](src/client/account.ts) and [name badges](src/client/names.ts). Keep identity decisions on the host. | `accounts.test.ts`, `arena-progress.test.ts`, `network.test.ts`, `account-net.ts` |
| Owner-only admin panel | [Panel](src/client/admin.ts), [account styles](public/account.css), [authorization and edits](src/accounts/admin.ts) and [D1 owner, grants and history](migrations/0002_account_admin.sql). See [owner setup](docs/HOSTING.md#account-owner). | `accounts.test.ts` and the two online lobbies |
| Map, cover, spawns, bombsites | `map.ts` defines `ArenaMap`, `BREAKWATER`, `FOUNDRY`, and `arenaMap(mode, map)`. `client/world.ts` and `client/maps/` build the scenes. `client/view.ts` selects the scene. | `arena-maps.test.ts`, `arena-physics.test.ts` |
| Graphics settings and map resources | `client/graphics.ts` freezes startup settings for all map builders. `client/graphics-menu.ts` saves changes and permits reloads only in the lobby. `client/view.ts` releases large maps on switches. `client/maps/dressing.ts` and `client/maps/scatter.ts` add decorative scenery. | `arena-graphics.test.ts`, `arena-render.mjs` and both maps in both modes |
| Lighting and materials | `client/batch.ts`, `client/surface.ts` and `client/pbr.ts` supply arena materials. `client/mirror.ts` reflects scenery only. `client/post.ts` uses linear targets with an RGBA8 fallback. FXAA takes display-encoded input. Final shaders include `colorspace_fragment` when writing to the canvas. | `arena-graphics.test.ts`, `arena-render.mjs` |
| Volumetric clouds and smoke | `client/volume.ts` supplies noise for `client/sky.ts` and `client/smoke.ts`. Active flasks block the same paths as `cloudBetween` in `utility.ts`. Only lighting uses the selected sample count. Expired wisps fade over 850 ms. | `arena-render.mjs` and flasks viewed from outside and inside on both maps |
| Rare finish glow and shot effects | `client/finish-art.ts` owns the artwork. `client/arms.ts` gives each first-person kit its own firing pulse and keeps glow off remote guns. `client/view.ts` draws the trails. | `arena-inspection.test.ts`, `arena-render.mjs` |
| Private and local rules | `rules.ts` validates a complete selection. `game.ts` accepts it from the creator on join or the host during warm-up. Follow `client/lobby-settings.ts`, `client/prediction.ts`, `sim.ts`, and `shop.ts` for editing, prediction and enforcement. | `arena-custom.test.ts`, `arena-net.ts` |
| Round replay and match MVP | `game.ts` selects the round play and freezes the MVP. `client/replay.ts` retains recent public frames and the plant, independently of hit rewind. `client/view.ts` renders the recorded view and `client/hud.ts` shows the awards. | `arena-replay.test.ts`, `arena-custom.test.ts` |
| Settings, keybinds, HUD, touch | `client/main.ts` wires the DOM. `client/bindings.ts` and `client/bind-editor.ts` manage saved bindings. `client/controls.ts` translates actions. `client/hud.ts` draws match information. | `arena-bindings.test.ts`, browser controls |
| Lag, hit registration, reconnects | `client/connection.ts`, `client/prediction.ts`, `host.ts`, `inputs.ts`, `protocol.ts` and [multiplayer routes](#multiplayer) | `arena-direct.test.ts`, `arena-net.ts` |

### Adding a feature

- **Weapon.** Add an ID to `GUN_GROUPS` and an entry to `WEAPONS` in `catalog.ts`. The type, armory and fixed loadouts share that list. Add the weapon pattern and geometry to `client/arms.ts` for both the held model and armory picture. The `zoom` field drives `canScope`, camera zoom, and touch availability. Check both free warm-up and paid rounds.
- **Cover.** Define a solid in `map.ts` so movement, shots, line of sight, and grenade bounces agree. Build its visible details in `client/maps/breakwater.ts` or `client/maps/foundry.ts`. Several helpers default to Breakwater, so pass the selected map through new code paths.
- **Mode.** Follow `ArenaMode` through the lobby, [invite codes and queues](#multiplayer), `Arena`, `Arena.sample`, and `View.setMode`. The current client treats an omitted snapshot mode as Elimination. Check that a copied invite opens the same mode and map for a second player.

### Follow one shot

1. `Controls` sends a sequenced input with a life ID and the time of the remote scene the player saw. `Prediction.apply` runs the same `drive` function as the host for immediate local feedback. Both apply the same recoil to the input angles. Ada's jump affects shot three immediately. Its recovery timer continues through weapon switches. Only the shooter's private frame carries the spray seed, offsets, holstered Ada state and remaining burst rounds.
2. `ArenaHost.message` in [host.ts](src/arena/host.ts) dispatches the input. `Arena.input` checks sequence, life, and elapsed-time budget. It resolves the shot immediately against bounded position history. The host samples spread from the firing stance and trigger-time scope flag. The crosshair uses the same cone. The shooter, remote clients and clutch replay use the recorded impacts for tracers. The host decides hits, damage, and score.
3. `Arena.advance` runs timers and hazards. `Arena.sample` produces a per-player snapshot. `self` includes private inventory, cash, and the last accepted input number. Remote players get packed poses. The roster is optional.
4. `Prediction.accept` starts with the host state and replays unacknowledged inputs. Keep sounds, muzzle flashes, and UI notifications out of replay. `SceneClock` controls remote playback while the local camera follows the player's input.

**When adding networked state**, trace [protocol.ts](src/arena/protocol.ts) in both directions. Update the type, producer, and consumer together. Packed poses and the local body use positional tuples, so check `pack`/`unpack` and `encode`/`decode`. Review `FPS_VERSION` for incompatible changes. Preserve per-player visibility and team chat filtering in `ArenaHost`.

## Multiplayer

[scripts/build.mjs](scripts/build.mjs) selects the browser transport at build time. [wrangler.jsonc](wrangler.jsonc) maps the Worker routes, asset directory, and Durable Object bindings. The production entry points are [the main site](https://goldwakeseas.simonlm.one/fps/) and [the Worker site](https://goldwake-seas.baiqi-qian.workers.dev/fps/).

| FPS route | Where the authoritative `ArenaHost` runs | Connection path |
| --- | --- | --- |
| Beijing, the online default | [Dedicated Node server](src/server/beijing.ts) | [regions.ts](src/arena/client/regions.ts) opens direct WSS. If opening fails before joining, [connection.ts](src/arena/client/connection.ts) retries the same room via the website. |
| Beijing via Cloudflare | Same Beijing process and queue | [Worker relay](src/cloudflare/beijing-relay.ts) connects over TLS to nginx. [Server relay](src/server/beijing-relay.ts) feeds the same [room selector](src/server/arena.ts) as direct clients. |
| Cloudflare rooms, including NEA | `GoldwakeArena` in the `ARENAS` binding | [Worker](src/cloudflare/worker.ts) handles `/fps-socket`. Public matchmaking uses separate queue objects. Active matches live in memory. |
| Website Local Wi-Fi | Host browser's [Web Worker](src/arena/client/local-worker.ts) | [LocalLink](src/arena/client/local.ts) and [LocalHost](src/arena/client/local-host.ts) use BroadcastChannel for same-profile tabs or WebRTC for peers. `/fps-lan` handles introductions and fallback traffic. |
| Downloaded LAN package | Host laptop's standalone Node process | [Launcher](scripts/lan/host-lan.cjs) serves the site and `/fps-socket` on one private address. All players use that address. |

**Invites.** Auto probes routes for a new room. Invites and reconnects reuse the assigned room and size. Check `arenaMode`, `withMode`, `roomKey`, `publicRoom`, and `quickRoom` in [catalog.ts](src/arena/catalog.ts) alongside [queue.ts](src/arena/queue.ts). Public `OPEN` requests resolve to a specific room. Keep the region prefix and the mode marker when constructing links. Local codes use a different format.

**Parkour.** Course markers are `K` for Highwater, `R` for Redwash and `M` for Mossfall. Each marker selects a separate queue, online room suffix and local prefix. `Snapshot.course` controls prediction and rendering. `Arena.spectate` switches between running and ghost flight. All ten seats can run independently from the first live frame. `Snapshot.run` and the roster carry jump progress, falls and times. Only the runner sees their payout status and session total. The host reports the course and elapsed milliseconds. `recordFinish` checks the previous podium before crediting the receipt. `GET /api/arena/parkour/leaderboard?course=highwater` returns the top ten and the signed-in user’s own rank. [parkourCoins](src/shared/account.ts) sets the same time tiers for the HUD and the wallet. Run `node --test tests/arena-parkour.test.ts` to check all 32 landings using normal movement commands. With a local Worker, `npm run test:parkour` checks both public and private account awards.

**Two kinds of relay.** A Beijing relay still runs the game in Beijing. A Local Wi-Fi relay still runs it in the host tab. For LAN jitter, trace [direct.ts](src/arena/client/direct.ts), [inputs.ts](src/arena/inputs.ts), and [lan-log.ts](src/arena/client/lan-log.ts). WebRTC separates reliable game messages from unordered motion. Direct guests can resend overlapping input windows. Sequence checks prevent repeated shots.

**Online accounts.** Only the Cloudflare build enables the menu. The Worker verifies the cookie on same-origin FPS upgrades. For Beijing, the browser includes a short-lived play ticket in the join message. [The dedicated host](src/server/beijing-progress.ts) verifies it and signs outgoing kill and Parkour completion reports for the Worker. No account ID or credential belongs in an invite, snapshot or roster. The active session stays with a seat through reconnects. D1 rechecks sessions on credit and records each event ID once. Keep `COINS_PER_KILL` in [shared/account.ts](src/shared/account.ts) independent of the armory and race economies. See [account setup](docs/HOSTING.md#player-accounts) for deployment.

**Online connection failures.** A working `/health` confirms HTTP reachability. A game join also needs an accepted WebSocket upgrade, `hello`, and a first frame. Both Beijing routes use [isGameSite](src/arena/beijing.ts) to check exact HTTPS origins. A new hostname can load the page yet get 403 on both routes. See `tests/beijing.test.ts` and `tests/beijing-relay.test.ts`.

**Appearance on the wire.** A fresh signed-in FPS seat takes a snapshot of equipped finishes. Its own `hello` includes that selection. Public poses can append the held finish’s compact code at index 11 (zero for the default) and the movement spread radius in millimetres at one metre at index 12 for spectator and replay sights. Both fields are optional extensions of FPS v4. Old readers ignore them and missing or incompatible codes draw the original model. Never reuse a stored skin ID or public code for another item.

## Pirate Gold Race

Paths below are relative to [src/](src/). Start at [client/main.ts](src/client/main.ts). It imports `Fleet` through `./net.ts`. The build replaces that module for each hosted target.

| Target | Browser and server |
| --- | --- |
| Cloudflare | `cloudflare/fleet.ts` → `/harbor` for public room selection → `/socket` → `GoldwakeRace` in `cloudflare/worker.ts` using `SEAS`. Invites select a sea directly. Practice runs in the browser. |
| Standalone | `client/net.ts` → Colyseus `SeaRoom` in `server/room.ts`. `server/index.ts` also mounts the separate FPS WebSocket handler. |
| Legacy site | `edge/fleet.ts` → HTTP `/race` → `edge/worker.ts` and `edge/lobby.ts` with the SQL schema in [drizzle/](drizzle/). This build omits FPS. |

| Change | Files to follow |
| --- | --- |
| Sailing, banking, combat, scoring | `shared/world.ts` holds units and rules. `server/match.ts` owns `Match.input`, `act`, `step`, `bank`, damage, and results. |
| Crews, bots, practice | `server/crew.ts`, `server/rivals.ts`, `server/sailor.ts`, `server/navigation.ts`, `server/practice.ts` |
| Firearms and cannons | `shared/firearms.ts`, `shared/ballistics.ts`, `server/firearms.ts`, `shared/gunnery.ts`, `client/art/barrage.ts` |
| Goldheart, ships, rendering, HUD | `shared/goldheart.ts`, `client/art/`, `client/stage.ts`, `client/voyage.ts`, `client/chart.ts`, `client/hud.ts` |
| New controls, messages, or replicated fields | `client/input.ts` → `shared/protocol.ts` and `shared/socket.ts` → transport handler → `Match`. Return updates through `server/snapshots.ts`, `shared/wire.ts`, and `client/motion.ts`. |

**Persistence.** The Worker stores race checkpoints under `race-v1`. Check `Match.checkpoint`, `Match.restore`, and `Rivals.checkpoint` when changing saved data. Preserve old saves and map migrations. Keep hidden treasure and other private state out of snapshots. The race socket `VERSION`, saved `mapVersion`, and arena `FPS_VERSION` serve different purposes.

## Checks and releases

### GitHub releases

1. Make changes in the repository and run the relevant checks below. For account changes, check [D1 migrations and Beijing configuration](docs/HOSTING.md#player-accounts) before release. Review the diff before merging or pushing to `main`, the production branch.
2. Cloudflare Workers Builds is the deployment path from `main` to the existing `goldwake-seas` Worker. The connection belongs under **Settings → Builds** on that Worker. Use the repository root, build with `npm run check && npm test && npm run build:cloudflare`, then deploy with `npx wrangler deploy` only if the build succeeds.
3. Check the build and active deployment against the GitHub commit. If no build appears, verify the repository connection, branch and build filters before trying another release. A successful push alone does not confirm a live update.
4. Check [health](https://goldwakeseas.simonlm.one/health), [the harbor](https://goldwakeseas.simonlm.one/) and [FPS Arena](https://goldwakeseas.simonlm.one/fps/). For networking changes, join a separate race and a private NEA arena and confirm both receive game updates.

Keep the Worker name, custom domain, `SEAS` and `ARENAS` bindings, and migration history intact. The Cloudflare build packages the browser clients and LAN download. **The dedicated Beijing server requires a separate manual release** for shared FPS changes. Coordinate incompatible protocol changes before merging to `main`.

### Local checks and builds

- `npm run check` checks the main TypeScript project and Worker separately. `npm test` runs `tests/*.test.ts`. The multiplayer scripts in [package.json](package.json) need their matching servers. `test:cloudflare` exercises the race. `test:fps` uses private FPS rooms.
- `node tests/arena-render.mjs` runs the FPS WebGL regression checks with an isolated Chrome profile and software rendering. Use `node tests/arena-render.mjs --locker` for gallery navigation, resale, purchases and automatic batches with simulated receipts. Run `node tests/arena-render.mjs --catalog` to draw every thumbnail and check GPU resource cleanup. Set `CHROME` to a Chrome or Chromium executable if needed. Check hardware performance separately.
- For FPS movement and aiming, run `node --test tests/arena-physics.test.ts tests/arena-aim.test.ts`. For race changes, start with `tests/match.test.ts`, `tests/network.test.ts`, or the corresponding feature tests. Keep load runs on local servers.
- `npm run build` creates `dist/server.cjs`, `dist/web/`, and `dist/Goldwake-LAN.zip`. `npm run build:cloudflare` creates `dist/cloudflare/`, bundles the browser LAN worker, and rebuilds the standalone ZIP for download. The local `npm run deploy:cloudflare` command bypasses GitHub and publishes directly to the configured Worker.
- **Beijing is a separate release.** For changes to the FPS simulation, catalog, protocol, or dedicated server, also run `node scripts/build.mjs --beijing`. The release artifact is `dist/beijing.cjs`. See [regional hosting](docs/HOSTING.md#fps-servers) for setup. A restart clears active matches. When deploying, check for players, keep a rollback copy, and coordinate the server and browser versions.
