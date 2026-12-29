# Goldwake

[**Play Pirate Gold Race**](https://goldwakeseas.simonlm.one/) · [**Play FPS Arena**](https://goldwakeseas.simonlm.one/fps/) · [Player guide](docs/PLAYING.md) · [Run locally](#run-locally)

Goldwake is a multiplayer browser game built with TypeScript and Three.js. Take the helm with friends, race other crews for treasure, play Elimination or Bomb Defusal on shore, or sprint through three Parkour courses.

[![Goldwake harbor with a red-sailed ship off Goldheart](docs/harbor.jpg)](https://goldwakeseas.simonlm.one/)

## Pirate Gold Race

Sail to Goldheart, hunt for buried chests and carry them back to your ship. Rival crews can board you and steal your cargo until you bank it at your lighthouse. The first crew to bank **30,000 gold** wins. If time runs out after **40 minutes**, the highest banked score wins.

- **On your own** — Choose **Practice race** and sail solo or add helpers to steer, search for treasure and defend the ship.
- **With friends** — Choose **Invite friends → Start a separate race** and share the link. Join the same crew or captain rival ships. An online race supports up to 50 players.

[Race controls](docs/PLAYING.md#race-controls) · [Combat and salvage](docs/PLAYING.md#combat-and-salvage)

## FPS Arena

[![FPS Arena overlooking Breakwater's waterfront market](docs/breakwater.jpg)](https://goldwakeseas.simonlm.one/fps/)

Choose Public, Private or Local Wi-Fi. Press **I** to copy an invite. Team matches range from **1v1 to 5v5**. Private hosts can press **G** once both sides have a player. Parkour starts immediately for 1–10 runners.

On the Cloudflare build, you can [create an account](docs/PLAYING.md#accounts-and-coins) with a username and password or keep playing as a guest. Standard online rounds save your FPS stats and award one account coin per kill. Signed-in players earn **5–50 account coins** per online Parkour finish. A time under 30 seconds earns the full 50. Entering the top three or moving up the podium adds up to 2,000 coins.

Spend coins on [weapon finishes and crates](docs/PLAYING.md#weapon-finishes-and-crates). The 16 collections include 272 finishes, with a Legendary for every gun and 16 Boarding knife designs. Inspect a weapon with **V** or the touch button, equip a finish for your next match, or [trade live](docs/PLAYING.md#live-trading) with another player in the lobby. Finishes have no effect on combat.

| Mode | Default map | Standard rules |
| --- | --- | --- |
| [Elimination](https://goldwakeseas.simonlm.one/fps/) | Breakwater | One life per round. Win five rounds to take the match. |
| [Bomb Defusal](https://goldwakeseas.simonlm.one/fps/?game=defusal) | Foundry | Plant or defuse the charge at A or B. Swap sides after 12 rounds. First to 13 wins, with a draw at 12–12. |
| [Parkour](docs/PLAYING.md#parkour) | Highwater, Redwash, Mossfall | Land 32 jumps in order, with three checkpoints. Hold Tab for scores, R to reset and G to spectate. |

For Elimination and Bomb Defusal, open **Lobby settings** in Private or Local Wi-Fi to play either combat map, set the round count and speed, or mix weapon and damage rules. Try **Knife rush** for five rounds at double speed. Watch the winning play from the player's perspective after each round and see the match MVP on the final scoreboard.

[Custom lobbies](docs/PLAYING.md#custom-lobbies) · [FPS controls](docs/PLAYING.md#fps-controls) · [Local Wi-Fi and offline play](docs/PLAYING.md#local-wi-fi-and-offline-play) · [Download the LAN host](https://goldwakeseas.simonlm.one/fps/Goldwake-LAN.zip)

## Run locally

Use **Node.js 22.18 or newer**, npm and a browser with WebGL 2. The standalone server runs both games locally without a Cloudflare account.

```sh
git clone https://github.com/masalaempire/GoldWake.git
cd GoldWake
npm ci
npm run dev
```

Open [the harbor](http://127.0.0.1:4173/) or [the arena](http://127.0.0.1:4173/fps/). Open [Parkour](http://127.0.0.1:4173/fps/?game=parkour) to run Highwater. To try multiplayer on one computer, open a private invite in a second tab. Restart `npm run dev` after source changes to rebuild.

## Development

This repository includes the browser clients, game simulations, multiplayer servers, build scripts and tests.

| Area | Source |
| --- | --- |
| Pirate Gold Race | [Client and 3D art](src/client/) · [Shared rules](src/shared/) · [Match simulation](src/server/match.ts) |
| FPS Arena | [Client and maps](src/arena/client/) · [Simulation](src/arena/game.ts) · [Match host](src/arena/host.ts) |
| Player accounts | [Account menu](src/client/account.ts) · [Authentication and progress](src/accounts/) · [D1 setup](docs/HOSTING.md#player-accounts) |
| Multiplayer | [Node server](src/server/index.ts) · [Dedicated FPS server](src/server/beijing.ts) · [Cloudflare Worker and Durable Objects](src/cloudflare/worker.ts) |
| Packaging | [Build script](scripts/build.mjs) · [LAN launcher](scripts/lan/) · [Legacy HTTP adapter](src/edge/) |

Run `npm run check` for both TypeScript projects and `npm test` for the automated suite. With the local server running, use `npm run test:net` and `npm run test:fps` in a second terminal to exercise multiplayer.

See [PROJECTS.md](PROJECTS.md) for the architecture and test map, and [Hosting Goldwake](docs/HOSTING.md) for standalone and Cloudflare deployments.

## License

Goldwake is released under the [MIT License](LICENSE). Third-party libraries and fonts retain their own licenses. Builds include dependency notices in `THIRD_PARTY.txt` and font licenses in `fonts/`.
