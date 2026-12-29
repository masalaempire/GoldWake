# Hosting Goldwake

[Quick start](../README.md#run-locally) · [Server architecture](../PROJECTS.md#multiplayer) · [Player guide](PLAYING.md)

For an independent server running both modes, use the [standalone Node build](#dedicated-server). For an offline game on a shared network, see the [LAN instructions](PLAYING.md#local-wi-fi-and-offline-play).

## FPS servers

Build with `npm run build` and start with `npm start`. Run `npm run test:fps` against that server, or set `GAME_URL=http://127.0.0.1:8787` for the local Cloudflare build. The FPS tests create separate private rooms. Cloudflare uses the `ARENAS` binding and v2 migration in `wrangler.jsonc`. Current matches live in memory with a 12-second reconnect window. Race saves and the `SEAS` binding are separate.

The Cloudflare build defaults to the production Beijing host for online FPS rooms. Choose **NEA** when testing your own Worker. Beijing checks both the room and the website origin. Deploying the Worker alone does not update the dedicated host.

To operate a separate regional server, set [the public endpoint and allowed HTTPS origins](../src/arena/beijing.ts) for your deployment. Rebuild both the Cloudflare client and the [dedicated server](../src/server/beijing.ts) with `npm run build:cloudflare` and `node scripts/build.mjs --beijing`. Run `node dist/beijing.cjs` behind your own TLS proxy. Forward `/fps-socket` to the loopback listener, preserving the Origin header and supporting both WebSocket and [relay upgrades](../src/server/beijing-relay.ts). Serve the browser assets through the Worker. See [checks and releases](../PROJECTS.md#checks-and-releases) before updating an active server.

## Cloudflare Workers and Durable Objects

The deployed Worker is `goldwake-seas`. Each invite code selects a separate `GoldwakeRace` Durable Object. The simulation runs at 30 steps per second while people are playing. The server sends nearby movement up to 30 times per second with up to 16 human players, and 15 times per second in busier races. Full rosters arrive three times per second. New clients request compact movement and loot updates. The race uses socket protocol 7. Compact movement updates reuse unchanged race details from the last full roster. The server controls collisions, boarding, crew changes, treasure, damage and scores. Your browser shows recoil, gun smoke and tracers immediately. For firearms the server can check moving targets and hull cover against up to 250 ms of recent positions. Hit markers still wait for confirmation.

Brief connection drops get a 12-second seat reservation. Keep the tab open so it can reconnect. Leaving the race, reloading the page or closing the tab ends your session. The server periodically saves the race and each crew's current orders. When the last person leaves, bots keep racing. To avoid running a full simulation for every unused code, the Worker advances bot-only races based on elapsed time when someone visits or checks the harbor. After long absences, it rolls over complete 40-minute intervals and simulates the remaining interval. A connected player or a player with a reserved seat keeps live play running normally. Practice on the Cloudflare site runs entirely in the browser.

Use Node 22.18 or newer and run these commands from the project folder.

```sh
npm ci
npm run check
npm test
npm run dev:cloudflare
```

Open [the local game](http://127.0.0.1:8787/). In a second terminal, use `npm run test:cloudflare` for a three-player test in isolated seas covering crew takeover, replacement helpers and reconnection. Run `npm run test:realtime` locally for the 40- and 50-client checks. Use `npm run test:crews` for full online simulations, `MODE=sail npm run test:crews` for the first encounter and `npm run test:race` for practice simulations. Set `GAME_URL` to the URL of your own deployment to check it. The output distinguishes round-trip ping, input confirmation time and the gap between incoming updates.

To publish your own instance, choose a unique Worker name in [wrangler.jsonc](../wrangler.jsonc), authenticate Wrangler with your Cloudflare account, configure [player accounts](#player-accounts) and run `npm run deploy:cloudflare`. This updates the Worker named in that file. The static assets come from `dist/cloudflare`. The Worker handles `/socket`, `/fps-socket`, `/fps-lan`, `/harbor`, `/api/*` and `/health`. No custom DNS record is required by this configuration. Deployment credentials are separate from the project.

## Player accounts

**Local development.** `npm run dev:cloudflare` applies the [D1 migrations](../migrations/) to local Wrangler storage before starting the Worker. Open [the local arena](http://127.0.0.1:8787/fps/), create a test account and select NEA. Run `npm run test:accounts` in another terminal. It creates two disposable local accounts, checks a warm-up kill, plays a live private round and signs out. Use `npm run test:parkour` for two complete input-driven runs in isolated local public and private rooms. It signs back in to verify each time-based reward and unchanged combat stats. Use separate browser profiles for manual two-account tests. Tabs within one profile share a cookie. No cloud credentials are needed. The standalone Node server, LAN download and legacy HTTP adapter stay guest-only.

**Production setup.** The account database is separate from race checkpoints and the legacy `drizzle/` directory. Goldwake's `ACCOUNTS` binding in [wrangler.jsonc](../wrangler.jsonc) points to the existing `goldwake-accounts` D1 database. The UUID identifies a resource. Access comes from Cloudflare permissions or the deployed Worker's binding. A normal local Wrangler session still uses its own local database.

1. Confirm the intended Cloudflare account and Worker. Keep the existing database ID for Goldwake releases. For a separate installation, run `npx wrangler d1 list` and create your own database if needed with `npx wrangler d1 create goldwake-accounts --location apac --update-config=false`. Replace the `database_id` in your own configuration before applying remote migrations.
2. Review `npx wrangler d1 migrations list goldwake-accounts --remote` and run `npx wrangler d1 migrations apply goldwake-accounts --remote` before releasing code that needs new tables. The normal build and Worker deployment do not apply the remote schema. See [Cloudflare's migration guide](https://developers.cloudflare.com/d1/reference/migrations/).
3. Preserve the existing `ARENA_SECRET` when deploying. For a new regional host, generate a fresh 32-byte random secret. Set the same value as an [encrypted Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/) and in a root-only systemd environment file for the dedicated service. Keep the value out of Git, build variables, browser code and logs. For an independent deployment, update `CUSTOM_GAME_SITE` in [beijing.ts](../src/arena/beijing.ts) to your own HTTPS Worker origin. The dedicated host must be able to POST to its `/api/arena/identity`, `/api/arena/kill` and `/api/arena/finish` paths.
4. Follow the [GitHub release workflow](../PROJECTS.md#github-releases) and release the [Beijing host](#fps-servers) separately. Deploy the Worker's name lookup before upgrading Beijing. The `PASSWORDS` binding and v3 migration give scrypt its own Durable Object CPU budget. Previous object bindings and migrations must stay in place. Standard Cloudflare rooms can track stats without the regional secret. If it is unset on the Worker, signed-in players default to NEA. If Beijing cannot check registered names, guests can still use two-word names such as **Lucky Drake**.
5. Check that registration, signed-in reconnect, a private standard round and a new login show the expected balance. Confirm both direct and relayed Beijing players see **Stats on** in the menu. Try the same username as a guest in both games and confirm it is rejected. With a different guest name, check the **Guest** badge in the crew list and scoreboard.

**Parkour rollout.** Apply [0004_parkour_finishes.sql](../migrations/0004_parkour_finishes.sql) and [0005_parkour_leaderboard.sql](../migrations/0005_parkour_leaderboard.sql) before releasing the Worker. Older receipts have no recorded time. Each new receipt stores the exact time and total award, including any podium bonus, and updates the course best at hundredth precision. Update the dedicated Beijing host in the same release window for the new room codes and weapon speeds. Only the trusted online host reports a finish, with its own event ID and elapsed milliseconds. Beijing signs the course and duration with the report. Older duration-only reports default to Highwater. The Worker calculates the reward from the same thresholds as the game. Upgrade the dedicated host to send durations before enabling duration validation on the Worker. The database trigger credits the active account once per ID without changing combat stats. Browser-hosted Wi-Fi and standalone games keep rewards within the session.

**Names.** On first boarding or joining a hosted match, the server checks the session in D1 and uses the stored spelling. For guests it checks the cleaned, normalized name against the same lowercase key as registration. Two-word names cannot be registered and skip that lookup. An unavailable lookup prevents taking a name that might be registered. The server retains the original identity on reconnect. The harbor renews its socket when the player signs in or out. The roster uses the public name and guest flag. FPS poses can also include a public code for the held weapon finish. Local Wi-Fi peers have no access to the account session.

**Data and trust.** The API stores a salted, versioned scrypt hash and only the digest of a random 30-day login cookie. The production cookie is host-only, Secure and HttpOnly. Credential attempts are throttled by IP and username. Password changes invalidate existing sessions. There is no email recovery. Beijing receives a signed play ticket valid for 60 seconds at join. All hosts resolve live sessions again when crediting an event. One receipt in `arena_kills` and its SQLite trigger update every participant together. Failed writes retry with the original ID. If all attempts fail, affected players see a warning.

**Public repository.** Commit the schema in `migrations/` and review the staged changes with `git diff --cached`. Keep account exports, passwords and hashes, private keys, session material and real player records outside the repository. Review all changes to code that can run in the production Worker before merging to `main`.

### Weapon inventory and trades

**Local checks.** With the local Worker running, use `npm run test:accounts`, `npm run test:trade` and `GAME_URL=http://127.0.0.1:8787 npm run test:fps`. Use two browser profiles for the trading window. Set both clients to NEA for local matches. Selecting Beijing or Auto can contact a live host. The [owner tools](#account-owner) can fund disposable local accounts. There are no public test grants or forced crate outcomes.

**Storage.** The same-origin `/api/account/locker` endpoint reads the signed-in player's inventory and processes purchases, openings, sales and equipment. Every write has a request ID and server-generated receipt. Retrying an ID with identical terms returns its original receipt. A different request using the same ID fails. Inventory counts, equipment and balances change together. Last-copy deletion clears the equipped record by foreign key.

**Sealed crates.** A `crate:<collection>` row in `skin_inventory` counts unopened crates. The API exposes these counts in `locker.crates`. Equipment accepts finish IDs only. Trade offers also accept the exact sealed stack keys for known collections. Both lobby sockets must advertise crate support with `?crates=1` so older tabs can keep trading skins safely. A trade transfers unopened quantities through the existing receipt batch. No additional migration is needed for trading sealed crates. Purchases and refunds accept whole quantities at the same unit price. An opening exchanges one or ten crates for independently rolled finishes in a single receipt. Auto open waits for each receipt and reveal before requesting the next batch of the chosen size. It only opens full batches up to the initial stack size.

**Live sessions.** The authenticated WebSocket at `/api/account/trade-socket` uses a separate `GoldwakeTrades` Durable Object. All signed-in lobby tabs for the recipient receive the same invitation and expiry. A tab can request the current invitation with `sync`. The first verified acceptance binds the negotiation to the sending and accepting sockets and dismisses the other copies. Each edit invalidates both confirmations. Two receipt inserts in one D1 batch settle the agreed revision. Either receipt proves the batch completed. Reconnection looks up a receipt without resubmitting an offer. Losing the coordinator cancels any negotiation whose terms cannot be recovered.

**Rollout order for an authorized release**

1. Review and apply [0003_weapon_skins.sql](../migrations/0003_weapon_skins.sql) on the intended D1 database using the account migration procedure above. Preserve all earlier migrations. The build alone does not create these tables.
2. Use [GitHub releases](../PROJECTS.md#github-releases) for the Worker and web client. Keep the existing bindings and migration history. The v4 Durable Object migration adds `TRADES` alongside `SEAS`, `ARENAS` and `PASSWORDS`. Check that the new Worker can read the inventory and coordinate a trade in an authorized test environment.
3. Build the dedicated server with `node scripts/build.mjs --beijing`. Coordinate a separate idle-window deployment of `dist/beijing.cjs` with a rollback copy and the existing signed identity bridge. Older hosts omit the optional finish codes. Check fresh joins and reconnects in NEA and both Beijing routes after rollout. Neither Beijing nor a LAN host needs direct D1 access.
4. For rollback, retain inventory tables and receipts. Preserve the Durable Object binding and class during a code rollback. Avoid repeating any settled transaction. Confirm balances against receipts before correcting an account.

### Account owner

The [admin migration](../migrations/0002_account_admin.sql) starts with an empty `account_owner` table. Assign the single slot to the verified, existing account ID with direct database access. Never put a real owner ID, username or password in a migration. Existing installations keep their assignment across deployments. Removing the owner row revokes all its unlocks. Deleting and recreating a username never transfers ownership.

To test on a separate local database, run `npm run dev:cloudflare`, register a disposable account named `TestOwner`, then run the following from another terminal. Use a regular second account to check denials.

```sh
npx wrangler d1 execute goldwake-accounts --local --command="INSERT INTO account_owner(slot,account_id) SELECT 1,id FROM accounts WHERE username_key='testowner'"
```

Refresh the lobby, open the owner profile, select **Admin panel** and enter the current password. The five-minute proof is private to the panel and tied to the login session. Closing the panel discards it. The Worker checks the active session, proof and current owner on protected reads and writes.

Use **My account** or enter the exact account username and select **Find**. Set, add or remove coins and edit kills, deaths, assists and headshots. **Review changes** shows the old and new totals. **Save changes** records the edit and applies it in a single database statement. If a match or another editor changed the totals in the meantime, reload that player and review again. **Recent edits** shows the last five corrections. Match gold, gameplay receipts, passwords and account permissions are outside the editor.

## Dedicated server

Run `node dist/server.cjs` with Node 22.18 or newer and open [the local harbor](http://127.0.0.1:4173/). The bundled server needs no npm install. To host on a trusted LAN, run `HOST=0.0.0.0 node dist/server.cjs` and use the host's LAN address in place of 127.0.0.1. Use **Invite friends** from that address. For internet hosting, use HTTPS with WebSocket forwarding or set `TLS_KEY_FILE` and `TLS_CERT_FILE`. Set `PORT` if needed. This server runs in-memory Colyseus rooms with up to 50 players per race.

## Building the other targets

After `npm ci`, run `npm run build` for the standalone Node server and its browser assets. With that server running, use `npm run test:net` and `npm run test:load`. The earlier HTTPS and D1 adapter remains under `src/edge` with its migration in `drizzle`. Its local commands are `npm run dev:site` and `npm run test:site`. See `dist/THIRD_PARTY.txt`, `dist/cloudflare/THIRD_PARTY.txt` and the font folders for credits.
