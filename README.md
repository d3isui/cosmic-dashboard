# Cosmic Dashboard

A web dashboard for [Cosmic](https://github.com/P0nk/Cosmic), the MapleStory v83 server emulator. Run your server from the browser: see who's online, change the MotD and rates live, search every monster, item, map and quest in your game data, edit drop tables, manage accounts, GMs and guilds, teleport players by map name, point your game launcher at your server, and fill your world with playerbots.

It runs as one more service next to Cosmic's own `docker-compose.yml`, with no changes to that file.

![Overview](docs/screenshots/overview.png)

## Features

- **Overview**: login, channel and database status, players online over the last 7 days, accounts and characters, level and class spread, recent logins.
- **World & MotD**: change the scrolling message and the EXP, meso, drop, boss-drop and quest rates live. You can also save them to `config.yaml` so they survive restarts. Set the world-select badge and messages, and broadcast notices as chat lines or popups.
- **Players**: who's online, with kick and teleport buttons, and every character with search and filters. A character panel shows stats, inventory with item stats, and skills. Offline characters can be edited (level, job, fame, mesos, AP).
- **Teleport**: move one player, several, or everyone online to any map, picked by name. Search ("ant tunnel"), click a town or boss entrance, reuse a recent destination, or go to wherever another player is. Online players move instantly; offline players arrive at their next login, which also unsticks them.
- **Bots**: fill the world with server-side bots. Town bots hang around, wander, sit on chairs and chat; hunting bots at the right level for each map fight its monsters with their job's skills, sometimes pick up their own drops, and come back a little later when they die.
  - Free Market sellers: bots open shops in Free Market rooms 1 to 20 (you choose), as a mix of player shops and hired merchants. Players browse and buy from them like any shop, and Owl of Minerva finds them. Stock is equipment for every class and level, scrolls, potions and ammo, ores and etc., priced cheap, fair or old-GMS steep. Item rules keep chosen items out of the shops or fix their price. Shops close after a while or when sold out and new ones open with fresh stock.
  - Bots get around maps the way players do: jumping up and across platforms, dropping down, walking off ledges, climbing ladders and ropes (grabbing them mid-jump too), and taking the "press up" portals between floors. Hunting bots head for whichever platform still has monsters.
  - Set how busy each channel is (for example busy, quiet, empty), and toggle towns and hunting maps. The busiest hunting maps across every level range are picked automatically from your game data, with bot levels to match the monsters.
  - Bots wear class- and level-appropriate gear, change over time as they "log off" and new ones arrive, and never take players' loot, EXP or monster control. They aren't saved and don't appear in rankings or the online count.
- **Accounts**: search, ban and unban (including IP and MAC bans), password reset, NX and character slots, create accounts, and a one-click fix for the "already logged in" bug.
- **Staff & GMs**: set GM levels 0–6 (instantly if the character is online). A guide lists every command each level unlocks, read from the running server.
- **Guilds**: create guilds without the in-game fee or party, then edit the name, notice, capacity, GP and rank titles, add or remove members, change ranks or the master, or disband.
- **Server**: start, stop and restart. A scheduled restart warns players first. There's also a live log with a problems filter, CPU and memory, every `server:` option in `config.yaml` as a toggle with its comment as the description, and a raw editor with automatic backups.
- **Connection**: let other PCs play. Set `LANHOST`/`HOST` for home-network or internet play, and patch the login IP inside your launcher (for example `HeavenMS-localhost-WINDOW.exe`). The patching runs entirely in your browser. For launchers that can't be patched, there's a one-line Windows port-forward fallback.
- **Game database**: monsters, equipment, items, NPCs, maps, skills, quests, and hair and face IDs, indexed from your server's own WZ XML. Filters include class, level, equip type, stat, element weakness, region, boss, scroll stat and job advancement. Each entry opens in a v83-style tooltip that links to related entries: drops, spawn maps, who sells an item, quest chains. It also shows a GM command you can copy.
- **Drop tables**: add, edit or remove monster drops, reloaded in game immediately.
- **Rankings** by level, fame, mesos, PQ, dojo and omok, plus guilds. **Activity**: an audit log of every dashboard action, and in-game player reports.

| | | |
|---|---|---|
| ![Game database](docs/screenshots/game-database.png) | ![Teleport](docs/screenshots/teleport.png) | ![Connection](docs/screenshots/connection.png) |
| ![Staff](docs/screenshots/staff.png) | ![Character](docs/screenshots/character.png) | ![Bots](docs/screenshots/bots.png) |

The screenshots use test data. Sprites come from [maplestory.io](https://maplestory.io) in your browser and show as placeholders when it can't be reached.

## Requirements

- A working [Cosmic](https://github.com/P0nk/Cosmic) server run with its `docker-compose.yml`.
- Docker with Compose v2.

## Install

Run these from your Cosmic folder.

1. **Get the dashboard** into a folder named `dashboard`:
   ```
   git clone https://github.com/YOUR-USERNAME/cosmic-dashboard.git dashboard
   ```
2. **Add the admin API to the game server** (see [server-patch/](server-patch/README.md)):
   ```
   git apply dashboard/server-patch/cosmic-admin-api.patch
   ```
3. **Configure.** Copy the lines from [`.env.example`](.env.example) into a file named `.env` in the Cosmic folder, then set a dashboard password and a random admin token (`openssl rand -hex 24`). The `COMPOSE_FILE` line loads the dashboard alongside Cosmic. On Windows, separate the two files with `;` instead of `:`.
4. **Build and start:**
   ```
   docker compose build
   docker compose up -d
   ```
5. Open **http://localhost:8080** (or `http://<server LAN IP>:8080` from another device) and sign in.

On first start the dashboard indexes your `wz/` folder, which takes 15–60 seconds. Afterwards the index is cached in `dashboard/data/`. Use **Rebuild index** on the Game database page after changing WZ files or scripts.

### Updating

```
git -C dashboard pull
docker compose build dashboard && docker compose up -d dashboard
```

If an update changes `server-patch/`, re-apply it and rebuild the `maplestory` service too.

## How it works

| Piece | Notes |
|---|---|
| Dashboard | Node 20+ with Express. The frontend is plain ES modules (Preact + htm, vendored) with no build step. |
| Admin API and bots | Inside the game server, from [server-patch/](server-patch/README.md). The API listens on port 8585, reachable only on the compose network, and every request needs the shared token. Bots run in the game server; the dashboard sends their plan and re-sends it after a server restart. |
| Database | Accounts, characters, drops, shops, guilds and reports are read and written directly in Cosmic's MySQL. |
| `config.yaml` | Mounted read-write. Edits change only the lines involved and keep every comment, with a backup of the previous file in `dashboard/data/config-backups/` (the last 30 are kept). |
| Docker socket | Mounted so the dashboard can start, stop and restart the server and read its logs. |
| `dashboard/data/` | The game index, player-count history, audit log and session secret. Gitignored. |

**Live vs restart.** MotD, rates, world badge, notices, kicks, bans, teleports, GM levels, bot settings and drop changes apply immediately while the server runs. `server:` settings, `LANHOST`/`HOST` and the world-select messages are read at startup.

**Online players and the database.** The game keeps online characters and loaded guilds in memory and saves them over the database. So the dashboard refuses to edit an online character's stats or cash, and locks guild edits until every member involved is offline. Live actions (teleport, GM level, kick) go through the admin API instead.

## Security

- The dashboard has a single password (`DASHBOARD_PASSWORD`). Sign-in attempts are rate-limited. Sessions use signed, HTTP-only, same-site cookies, and every change is written to the audit log.
- **Anyone who can sign in can control Docker on the host** (through the mounted socket) and edit your server's files and database. Use a strong password, and don't expose port 8080 to the internet. For remote access, use a VPN (Tailscale, WireGuard) or an HTTPS reverse proxy with its own authentication.
- Cosmic's default MySQL password (`maple99444`) is public. Change it if your database port is reachable from other machines.

## Configuration

All settings are environment variables. The compose override sets them for you; [`server/config.js`](server/config.js) has the full list.

| Variable | Default | Purpose |
|---|---|---|
| `DASHBOARD_PASSWORD` | (required) | Sign-in password |
| `ADMIN_API_TOKEN` | (none) | Shared secret with the game server; live features are off without it |
| `ADMIN_API_URL` | `http://maplestory:8585` | Where the admin API is |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME` | `db`, `3306`, `root`, (none), `cosmic` | Cosmic's MySQL |
| `CONFIG_PATH`, `WZ_DIR`, `SCRIPTS_DIR` | `/server/...` | Cosmic's files inside the container |
| `SERVER_SERVICE` / `SERVER_CONTAINER` | `maplestory` / (auto) | Which container to control |
| `SERVER_HOST`, `LOGIN_PORT` | `maplestory`, `8484` | For the port checks |
| `ICON_BASE` | `https://maplestory.io/api/GMS/83` | Sprite source; set it empty to turn sprites off |
| `DATA_DIR` | `/data` | Index, history, audit log |

## Development

```
npm install
npm test
DASHBOARD_PASSWORD=pw DB_HOST=127.0.0.1 DB_PORT=3307 DB_PASS=maple99444 \
ADMIN_API_URL=http://127.0.0.1:8585 ADMIN_API_TOKEN=... SERVER_HOST=127.0.0.1 \
CONFIG_PATH=../config.yaml WZ_DIR=../wz SCRIPTS_DIR=../scripts DATA_DIR=./data \
node server/app.js
```

To run the game server outside Docker with the admin API, start it with `ADMIN_API_TOKEN` set in its environment.

## License

[GNU AGPL v3](LICENSE), the same as Cosmic. Bundled libraries and fonts keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This project contains no MapleStory game files. MapleStory is a trademark of Nexon; this project is not affiliated with or endorsed by Nexon.
