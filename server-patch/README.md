# Server patch: admin API and playerbots for Cosmic

The dashboard reads the database and config on its own. The live features (MotD and rates without a restart, the online list, notices, kick, ban, teleport, GM levels, guild edits, scheduled restarts) need a small HTTP API inside the game server, and the bots run inside the game server too. This patch adds both.

## What it changes

| File | Change |
|---|---|
| `src/main/java/net/server/admin/AdminApiServer.java` | New. A tiny HTTP server built on the JDK's `com.sun.net.httpserver`, so there are no new dependencies. |
| `src/main/java/net/server/Server.java` | One line in `init()` starts the API once the server is online. A new `unloadGuild(int)` method lets the server drop a cached guild after the dashboard edits it in the database. |
| `src/main/java/net/server/bots/` | New. The bots: a client with no connection (`BotClient`), character creation with names, looks and gear (`BotFactory`), walking on footholds (`Platforms`), jumps, drops, ladders, ropes and in-map portals between platforms (`Moves`), attacking skills per job (`BotSkills`), Free Market shops (`BotMarket`, `BotMerchant`, `MarketRules`), the town/hunting state machine (`Bot`), the per-channel spawner (`BotManager`), and the plan format (`BotConfig`, `Json`). |
| `src/main/java/server/maps/MapleMap.java` | `addBot`/`removeBot`: put a character on the map (and set it as the character's map) without running login scripts or timers. |
| `src/main/java/server/maps/FootholdTree.java` | `getAllFootholds()`, a fallback for finding walkable platforms if a map's WZ data can't be read. |
| `src/main/java/server/life/Monster.java` | Three guards: only logged-in characters can control monsters or drive aggro. Bots are never logged in, so monster control always stays with real players' clients. |

### How bots fit into Cosmic

- A bot is a normal `Character` with a `BotClient` that drops every packet sent to it. It is never marked logged in, so it is never saved and never controls monsters. It's also kept out of the channel's player storage, so it doesn't show in `/find`, whispers or online counts.
- Bot character ids start at 1,900,000,000, far above anything the database hands out.
- Bots walk along connected floor footholds and broadcast the same movement, attack, chat, chair, emote and damage packets real players produce, built with Cosmic's own packet code.
- To change platforms, each map's footholds, ladders, ropes and same-map portals are read from its WZ data. Jumps and falls are simulated with v83 physics (walk 125 px/s, jump 555 px/s, gravity 2000 px/s²) so a bot only makes moves a player could: it lands on a floor, never passes a wall, and respects footholds marked "can't drop through" or "can't jump through". A whole jump or climb goes out as one movement packet. Using a same-map portal shows as leaving and reappearing, like a player's. The links are worked out once per map on a background thread.
- Free Market shops are Cosmic's own `PlayerShop` and `HiredMerchant`, so visiting, buying, Owl of Minerva and the 24-hour merchant limit all work as usual. A player shop's bot stands on the map behind its sign; a hired merchant's bot owner is never placed on the map. Bot merchants override `saveItems` so their stock is never written to the database, and the two other writes in `HiredMerchant` target the bot's character id, which has no row. Shops keep the server's distances (no closer than ~152 px to another shop, 120 px to a portal), so players can still open their own between them. The dashboard picks the stock and prices from the game data; the server adds a little price variation and charges more for equipment that rolled better than average.
- Attacks use the job's skills where its weapon allows (52 skills, from Power Strike to Genesis, each checked against Skill.wz for its animation, targets and hits). Animations are sent as the v83 client's own action numbers (`V83Actions`), which differ from the order in Character.wz; spells with no motion of their own use the wand casts, and claws throw with their own swing block. Multi-target skills hit the nearest monsters in front of the bot on its platform. Charge-up and hold-to-attack skills, special area skills and skills that move the character aren't used.
- Hunting bots damage monsters through `MapleMap.damageMonster`, so kills and drops work as normal. They gain no EXP (`toggleExpGain`), and pick up only drops they own.
- Damage to bots is simulated, since monsters attack through the controlling player's client. When a bot dies, it leaves and comes back after the configured delay.

The API stays **off** unless the `ADMIN_API_TOKEN` environment variable is set. Every request must send that token in an `X-Admin-Token` header (compared in constant time). By default it binds to `127.0.0.1:8585`; the compose override binds it to `0.0.0.0` inside the Docker network without publishing the port.

## Apply it

From your Cosmic folder:

```
git apply dashboard/server-patch/cosmic-admin-api.patch
docker compose build maplestory
```

It was made against Cosmic commit `fec53bc7`. On every push, and once a week, CI applies it to the latest Cosmic, runs a full Maven build, and runs the bot unit tests (`tests/`) against real maps. If `git apply` fails on a newer Cosmic, try `git apply --3way`, or make the two `Server.java` edits by hand. They are small and easy to spot in the patch.

To remove it: `git apply -R dashboard/server-patch/cosmic-admin-api.patch`.

## Endpoints

All endpoints return JSON. POST bodies are form-encoded, and `world` defaults to all worlds when omitted.

| Method | Path | Does |
|---|---|---|
| GET | `/api/ping` | Liveness, works while starting up |
| GET | `/api/status` | Uptime, memory, threads, scheduled restart, per-world rates/messages/players/channels |
| GET | `/api/players` | Everyone online: id, account, name, level, job, world, channel, map, GM level, guild |
| GET | `/api/commands` | GM commands by level with descriptions |
| POST | `/api/motd` | `message`, `world`: set the scrolling server message |
| POST | `/api/notice` | `message`, `type` (0, 1 popup, 5, 6), `world` |
| POST | `/api/rates` | `exp`, `meso`, `drop`, `bossDrop`, `quest`, `announce`, `world` |
| POST | `/api/flag` | `flag` 0–3 (none/event/new/hot), `world` |
| POST | `/api/kick` | `name` |
| POST | `/api/ban` | `name`, `reason`: bans and disconnects |
| POST | `/api/gmlevel` | `name`, `level` 0–6: live GM level change |
| POST | `/api/warp` | `name`, `map`, optional `message`: same as `!warp` for that player |
| GET | `/api/guild` | `id`: whether the guild is loaded and who in it is online |
| POST | `/api/guild/unload` | `id`: forget the cached guild (refused while a member is online) |
| POST | `/api/saveall` | Save every online character |
| POST | `/api/reload/drops` | Same as `!reloaddrops` |
| POST | `/api/shutdown` | `minutes`, optional `message`: warn players, then save and shut down |
| POST | `/api/shutdown/cancel` | Cancel a scheduled shutdown |
| GET | `/api/bots` | Bot status: on/off, plan version, counts per channel and map, up to 500 bots with state |
| POST | `/api/bots/config` | JSON body: the full bot plan (see `BotConfig.fromJson`) |
| POST | `/api/bots/stop` | Remove every bot and turn bots off |
| POST | `/api/bots/respawn` | Replace every bot with a fresh crowd |

## License

Like Cosmic itself, this patch is licensed under the GNU AGPL v3.
