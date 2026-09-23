# Project Z — Networking, replication and security audit

Scope: `src/shared/net/*`, `src/server/net/*`, `src/client/net/*`, the remote handlers in `src/server/main.server.ts`, `src/server/admin/adminServer.ts`, `src/server/chat/proximityChat.ts`, and the intents path (`shared/net/protocol.ts` Intent, `server/sim/simulation.ts`).
Base: `main` at `402fa78` (MP_PHASE = 2, WORLD_SERVER_PHASE = 3, so craft, items and interaction are still dormant on the server).
Method: I read the official docs through Context7 (`/roblox/creator-docs`, `/websites/create_roblox`) and then read the code. I built nothing, ran nothing and edited nothing in the repo.

---

## 0. What the official docs say, in the parts that matter to us

| Topic | Official guidance (verified via Context7) | URL |
| --- | --- | --- |
| UnreliableRemoteEvent size | "Events with payloads larger than **1000 bytes are dropped**." Only **Studio** logs how many bytes over; production drops silently. The engine "**encode[s] and compress[es]** certain object types, such as buffers … can make it difficult to verify whether you are under the limit". | https://create.roblox.com/docs/reference/engine/classes/UnreliableRemoteEvent |
| UnreliableRemoteEvent delivery | Unordered and unreliable. Lost events are not resent, and an event does not wait for earlier ones. Firing "is not guaranteed … due to packet loss **or to maintain optimal engine performance**". Order "not guaranteed to match" call order. Best for "ephemeral events … or continuously changing data". | same |
| Remote throttle (C→S) | About **500 requests/s per client**, "**shared among all remote events of the same type**". So one bucket for all RemoteEvents and another for all UnreliableRemoteEvents. | same |
| Remote arguments | Mixed tables are forbidden. Avoid `nil` holes. Non-string keys become strings. Functions arrive as `nil`. | https://create.roblox.com/docs/scripting/events/remote |
| `buffer` over remotes | "the identity of the buffer object is not preserved and the target will receive a copy". The size limit is 1 GiB. | https://create.roblox.com/docs/reference/engine/libraries/buffer |
| InvokeClient | "serious risks": the server rethrows client errors, throws on disconnect, and "yields forever" if the client never returns. | https://create.roblox.com/docs/scripting/events/remote |
| Security | Check the type, check for NaN (`x ~= x` or `math.isfinite`), rate-limit, check permissions, check ranges. The NaN trade exploit is the canonical example. | https://create.roblox.com/docs/scripting/security/client-server-boundary |
| Bandwidth | **No KB/s number is published.** The docs list "Excessive remote traffic" as a common problem (replicating every frame, unthrottled input-driven sends, sending more than needed). Mitigation: "only send necessary data at a lower frequency … replicate it when it changes". | https://create.roblox.com/docs/performance-optimization/improve#networking-and-replication |
| Measuring network | **Network ping** is in the Performance Stats bar. **Data ping** (includes replication queues and retransmits) is in the Dev Console **Server Stats** tab (server average) and **Shift+F3** (per client). The MicroProfiler **X-Ray → Network** capture works in desktop or Studio dumps only. The server Heartbeat is capped at 60 FPS (Dev Console → Server Jobs → Heartbeat → Steps Per Sec). | https://create.roblox.com/docs/performance-optimization/identify , https://create.roblox.com/docs/performance-optimization/microprofiler/network |
| `Player:GetNetworkPing()` | "round-trip, **isolated network latency** in seconds". That is network ping, **not** data ping. | https://create.roblox.com/docs/reference/engine/classes/Player#GetNetworkPing |
| Network Simulator | Inbound/outbound latency, jitter and loss. It is scriptable through `NetworkSettings.InboundNetworkMinDelayMs`, `OutboundNetworkMinDelayMs`, `Inbound/OutboundNetworkJitterMs` and `Inbound/OutboundNetworkLossPercent`. The docs recommend it specifically for prediction and rollback, and for UnreliableRemoteEvents. | https://create.roblox.com/docs/studio/network-simulator |
| BindToClose | Callbacks get **30 s**. Save every player in parallel and don't return until done. | https://create.roblox.com/docs/cloud-services/data-stores/player-data-purchasing |
| Roblox "Server Authority" | Built-in prediction and rollback. It needs `Workspace.AuthorityMode = Server`, NextGenerationReplication, the Input Action System, Deferred signals, fixed simulation and StreamingEnabled. Only properties marked "Simulation Access" (Instances such as `BasePart.CFrame`) are predicted. | https://create.roblox.com/docs/projects/server-authority |
| Teleport | Use a SafeTeleport pattern (5 tries, `TeleportInitFailed`, wait 15 s on `Flooded`). `ShouldReserveServer` creates a new reserved server; `ReservedServerAccessCode` enters an existing one. **TeleportData is "non-secure" and visible to the client.** | https://create.roblox.com/docs/projects/teleport |
| Invites | `SocialService:CanSendGameInviteAsync` / `PromptGameInvite` with `ExperienceInviteOptions.LaunchData`, read through `Player:GetJoinData().LaunchData`. It can take a few seconds to appear, so retry. | https://create.roblox.com/docs/production/promotion/invite-prompts |
| MessagingService | 1 KiB per message, 80-character topic. Per server: `600 + 240 × players` messages/min, `20 + 8 × players` subscriptions. The pages I retrieved give no delivery guarantee (our §1.1 already records "best effort"). | https://create.roblox.com/docs/cloud/guides/usage-messaging |
| Proximity chat | `TextChannel.ShouldDeliverCallback` is set on the server and runs once per recipient TextSource. This is the exact pattern we use. | https://create.roblox.com/docs/chat/examples/proximity-chat |

**Verdict on Roblox's built-in Server Authority:** it does not fit this game. It predicts Instance properties that are marked Simulation Access. Our world is Luau tables drawn in a `ScreenGui`, with no Parts and no Humanoid. Our custom model already applies its concepts: input-only upstream, client prediction, rollback and resimulation, and inputs sanity-checked on the server. Keep the custom model, and record in `docs/MULTIPLAYER.md` §1.1 that the built-in option was evaluated and rejected.

---

## 1. Findings, by priority

### H1 — HIGH (launch gate for public MP): progress reports still write inventory and ammo into the save the server simulates with

**Guidance.** "Never trust the client … validate on the server" (client-server-boundary). Our own MP-00 rule says "❌ Qualquer valor de jogo vindo do cliente" (no game value may come from the client).

**The code today.**
- `SaveRequest` is still live at MP_PHASE 2 (`src/server/main.server.ts:881-920` → `processReport` at `:824-870`).
- `sanitizeClientReport` → `readProgress` (`src/shared/game/save.ts:570-621`) takes these fields from the client, clamped only to their ranges: `invenWeapon`, `invenEquip` (non-cosmetic), `invenUse`, `invenEtc` (up to 9 999 each), `ammoNormal`, `ammoShotgun`, `ammoMachinegun`, `ammoArrow`, `oil` and `electric` (up to 99 999), `equipWeapon`, `equipCloth`, `equipHand` and `equipGun`, `skillLevels` (bounded by level) and `achievements`.
- `stripClientProgress` (`src/server/sim/progress.ts:239-253`) pins only level, exp, skillPoint, bossKills and day. `stripClientLife` (`src/server/sim/life.ts:185-196`) explicitly leaves the inventory to F3.
- `copySaveInto(s.save, upd)` (`main.server.ts:859`) writes in place into the **same table** that `ServerPlayer.save` holds.
- The server's combat reads ownership and reserves from that table: `src/server/sim/combat.ts:564` (`ownsWeapon`), `:608-641` (reload from the reserve), `:870-881` (arrows).

**Two consequences.**
1. **Cheat.** A modified client reports every weapon, 99 999 of every ammo type and armour. The server's authoritative combat then honours it, and the DataStore persists it. There is no PvP, but in a shared world one cheater trivialises the horde for everyone and farms the server-owned XP, `zombieKills` and titles (MON-05) with free firepower.
2. **Honest-client bug (split-brain ammo).** In MP the client **never spends the reserve**: `src/client/systems/combat.ts:957-963`, `predictReload` says "Deliberately does NOT spend the reserve". The wallet push (`main.server.ts:1093-1120`) carries no ammo either. So the client's `ctx.save.ammo*` only ever grows (local loot at phase 2). The server subtracts every shot from `sp.save`, and the next report (`requestSave` on day, death, lobby, menu or auto; `saveClient.ts:26`, at most one per 10.5 s) writes the client's unspent number back. **The ammo reserve effectively resets to "never spent" at every report.**

**Concrete change.**
- (a) Make F3 (`WORLD_SERVER_PHASE = 3`, remove `SaveRequest`, `Self` channel) an explicit gate before any public MP publish. Its own acceptance test already says "save forjado não tem efeito" (a forged save has no effect).
- (b) Until then, add a minimal interim fix in `processReport` for MP_PHASE ≥ 2. Treat `ammo*`, `oil` and `electric` as server-owned pools. Accept only the **positive delta** since the last value this session reported: `accepted = max(0, report − lastReported)`, which is the client-side loot of phase 2, capped per minute through the existing credit mechanism. Never accept the absolute value. Apply the same rule to `invenWeapon`: new ownership only as a bounded delta.
- (c) Add a test in `tools/test-server-sim.mjs` or `test-save.mjs`: the server spends N rounds, then a report arrives, and the reserve must still be down by N. Another: a report that grants an unowned weapon or 99 999 ammo must not change the live save.

**Gain.** Closes the only remaining "client writes game state" path. Fixes honest players' infinite reserve.

**Risk.** Interim (b) needs the per-session `lastReported` baseline, reset on LoadAck, Rebirth and New game (runRev). Getting that wrong would lose the player's loot until F3.

---

### M1 — MEDIUM: a reliable `ZombieDied` can be overtaken by an unreliable `Snap` part, and the dead zombie reappears

**Guidance.** An UnreliableRemoteEvent does "not wait for previously fired events", and order "is not guaranteed". That applies across channels too. Our §4.4 promises: "Um snapshot atrasado com esse `netId` e `tick` anterior à morte é ignorado" (a late snapshot with that netId and a tick before the death is ignored).

**The code today.**
- `onWorld` (`src/client/net/netClient.ts:470-476`) calls `snapshots.forgetZombie(netId)`, which only deletes the track (`src/client/net/snapshotBuffer.ts:509-511`).
- A Snap part carrying that netId at an earlier tick can still arrive afterwards. That happens either through jitter, or because the part was already sitting in `queue` (`netClient.ts:538-542`), which is only ingested in the next `netUpdate`.
- In both cases `receive` (`snapshotBuffer.ts:542-551`) recreates the track. The body is drawn again until the 300/600 ms despawn timeout fades it: a ghost that "gets up" after dying.
- No tombstone exists anywhere (`client/view/actorsView.ts` has none either). The tests deliver in order, so none covers this (`tools/test-replication.mjs:631-636`, `test-zombie-motion.mjs:432`).

**Concrete change.**
- In `applyWorldEvent`, record `deadAt.set(netId, batchTick)`.
- In `SnapshotBuffer.receive`, skip any zombie sample whose `tick <= deadAt(netId)`.
- Expire an entry once `batchTick + NET_ID_REUSE_DELAY_S × simHz` has passed (ids are only reused after 2 s, `mpConfig.ts:112`).
- Clear the map in `netReset` and `snapshots.reset`.
- Add a reorder case to `test:replication`: deliver the World batch before a Snap part of an earlier tick.

**Gain.** No flicker of kills under jitter or packet reordering, which is exactly the condition the Network Simulator doc tells us to test.

**Risk.** Negligible. The map is bounded by deaths within 2 s.

---

### M2 — MEDIUM: the §8.2 flood and malformed counters see only part of the client→server surface; the legacy `SaveRequest` accepts 100 KB and echoes every rejection

**Guidance.** "Rate limiting" is a required step on every handler (client-server-boundary). The engine's own throttle is only about 500/s per remote class (UnreliableRemoteEvent page), which is not a defence.

**The code today.**
- Counted: `Input` and `TimeSync` (`mpHost.ts:405-421`, `465-499`), and `Intent` **only before joining** (`mpHost.ts:435`).
- For a player in the world, `Intent` is counted by neither handler:
  - `mpHost.ts:431-463` returns after `decodeIntent` without `noteMessage`/`noteMalformed`;
  - `main.server.ts:248-272` decodes first and silently drops malformed payloads, and its token bucket isn't linked to the kick.
- Not counted at all: `SaveRequest`, `LoadRequest`, `ShopAction`, `AdminRequest` from non-admins (`adminServer.ts:671-685`) and `AdminPatchAck`.
- `MAX_SAVE_PAYLOAD = 100000` (`src/shared/net/net.ts:23`). A real report is about 2–4 KB (roughly 170 array entries across weapons, equips, usables, etc-items, achievements and skills, plus about 60 named fields).
- Every invalid or stale `SaveRequest` sends back a reliable `SaveAck` (`main.server.ts:884-898`), a 1:1 reflection.

**Concrete change.**
- Move the flood windows from `ServerPlayer` to the per-`Player` `Link` in `mpHost`, so they exist with or without a slot. Export one `noteRemote(player, malformed: boolean)` helper and call it first thing in **every** `OnServerEvent`/`OnServerInvoke`, including main.server's intent listener, SaveRequest, LoadRequest, ShopAction and the admin remotes.
- Lower `MAX_SAVE_PAYLOAD` to about 16 KB (measure the real maximum in `test:save`).
- Answer rejected reports at most once per window.

**Gain.** The documented kick rule ("> 500 msgs / 2 s, > 50 malformed / 10 s") finally covers everything a client can fire, and the server does less work per junk message.

**Risk.** False kicks. The thresholds stay as they are, and honest traffic across all remotes is about 62/s against the 250/s the rule allows.

---

### M3 — MEDIUM: Fx plays on arrival, not at render time, and Fx and World flush every tick

**Guidance.** "Replicating data every frame that does not need to be replicated" is a listed common problem. "Only send necessary data at a lower frequency." (improve.md)

**The code today.**
- `Replicator.afterTick` flushes `World` and `Fx` **every tick** (`src/server/net/replication.ts:638-639`, `WORLD_FLUSH_EVERY_TICKS = 1`). In a fight that means up to about 60 Fx events/s plus up to 60 directed World events (ZombieDied) plus broadcasts, **per client**, on top of 20–40 Snap parts.
- On the client, `onFx` (`netClient.ts:551-564`) throws away `batch.tick`, and `GameLoop.playFx` (`src/client/gameLoop.ts:582-594`) plays each event the frame it arrives.
- Allies' bodies and zombies are drawn about `latency + buffer` behind (§5.1: about 131–162 ms at 80–140 ms RTT). So other players' tracers, blood and debris appear about one interpolation buffer (80–250 ms) **ahead** of the bodies they belong to.

**Concrete change.**
- Keep `batch.tick` on each Fx event. Queue events on the client and release each one when the snapshot buffer's render tick reaches it. Play the local player's own events immediately: `ShotResult` for the local slot, and `Shake`.
- Once Fx is time-aligned, flush `Fx` and the non-urgent `World` deltas (ZombieDied, SolidHp, Tally, Profile, Clock) on the snapshot cadence (`SNAP_NEAR_EVERY_TICKS`). Keep `InitBegin`, `WorldReset` and `PlayerLife` immediate.

**Gain.** Effects line up with the bodies they belong to. Server→client remote events per client drop from roughly 200/s to about 80/s at peak. That saves an estimated 1–2 KB/s per client at our assumed 20 B per event (measure it), plus about 700 fewer `FireClient` calls/s server-wide with 6 players.

**Risk.** Up to 33 ms more delay on effects that are currently early anyway. Exempt the shooter's own confirmation.

---

### L1 — LOW-MEDIUM: unreliable payload headroom is guessed, not measured; worst-case snapshots split into two parts

**Guidance.** The 1000-byte limit applies after the engine encodes and compresses. Production drops silently; Studio logs the overflow in bytes.

**The code today.**
- `UNRELIABLE_MAX_BYTES = 900`, `SNAP_MAX_BYTES = 900`, `SNAP_ZOMBIE_CAP = 90` (`src/shared/net/mpConfig.ts:185-198`).
- The worst snapshot is 8 + 28 + 5×12 + 2×14 + 90×9 + about 9 extras ≈ 943 B, so it goes out as **two parts** at 20 Hz.
- `sendUnreliable` (`src/server/net/remotes.ts:123-127`) checks the raw length against **1000**, not 900. Because a buffer adds encoding overhead, a raw buffer of about 990 B could pass that guard and still be dropped. Today's encoders cap at 900, so the guard never fires; it just doesn't guard what its comment says.

**Concrete change.**
- Probe the overhead once in Studio: fire random, incompressible buffers of 990–1000 bytes and read the Output's "over by N bytes" message.
- Then set `SNAP_MAX_BYTES = 1000 − overhead − margin` (probably about 970–980), which fits the worst case in one part.
- Make `sendUnreliable` compare against `UNRELIABLE_MAX_BYTES`.

**Gain.** About 20 fewer events/s per client at peak (about 0.4–0.8 KB/s), and the "half a snapshot lost" failure mode disappears.

**Risk.** An underestimated overhead means silent production drops. Keep `droppedEntities` and the client's per-second count of accepted parts as the alarm.

---

### L2 — LOW: Fx and ZombieDied are filtered by distance only (a small MP-07 leak)

**Guidance.** Our own MP-07 rule ("o que o jogador não vê, o cliente não recebe", what the player can't see, the client doesn't receive) and the §9.1 wallhack row.

**The code today.**
- `flushFx` filters with `inFxRange` (`replication.ts:794-832`) by distance only. Blood, debris and sounds at the position of a zombie in the dark or inside a building reach the viewer, even though the snapshot withheld that zombie (`zombiesFor` at `:939-940`).
- `announceZombieDeath` (`:733-746`) uses the ring, which `hordeRings.update` sets **before** the visibility checks (`:936` vs `:939-940`). So the death position of a zombie the viewer never saw is still sent.

**Concrete change.** For Fx tied to a zombie, and for `ZombieDied`, send only to viewers that were actually sent that netId recently. `ActorInterest.noteSent` already records this. Otherwise, apply `visibleThroughWalls`/`visibleInDark` at the event's position.

**Gain.** Closes the "wallhack by blood" channel. Slightly less traffic.

**Risk.** A player sees no blood when an ally shoots into darkness, which is correct under MP-07.

---

### L3 — LOW (becomes MEDIUM when F3 turns on): Intent `atSeq` is decoded but ignored

**Guidance.** Our own §2.4: an intent applies "ao processar aquele comando" (when that command is processed). Reliable and unreliable channels are not ordered relative to each other (UnreliableRemoteEvent page).

**The code today.** `decodeIntentMessage` reads `atSeq` (`src/shared/net/protocol.ts:2047`). `stepWorldActions` applies every queued intent at the next consumed command (`src/server/sim/simulation.ts:755-768`), whatever `atSeq` says. This is dormant today because `craft` is undefined below phase 3 (`simulation.ts:272`, `:725`).

**Concrete change.**
- Hold each intent until the consumed command's `seq ≥ atSeq` (modular compare).
- Give up after `INPUT_BUFFER_MAX + grace` ticks.
- Drop intents whose `atSeq` falls outside `INPUT_SEQ_WINDOW`.

**Gain.** "Equip, then shoot" and "craft, then walk away" resolve in the order the player actually did them.

**Risk.** Adds at most one queue depth of delay to an intent.

---

### L4 — LOW: flood kicks are only `warn`ed, never audited

**Guidance and rule.** §8.2 says flood kicks are "registrado" (recorded), and MP-16 says humans review. **The code today:** `mpHost.ts:319-325` only warns to the console. **Change:** also write an entry to `ProjectZ_AdminLog`, with the counters, through the admin audit path. **Gain:** the owner can review automatic kicks after the fact.

### L5 — LOW (a decision for the owner): whispers bypass proximity chat (MP-17)

`proximityChat.ts:55-64` sets `ShouldDeliverCallback` on `RBXGeneral` only. TextChatService's default whisper channels (`RBXWhisper`, which the docs list as a default channel tab) are not range-limited. **Change:** either record whispers as an MP-17 exception (a whisper is a DM and reveals no position), or disable the default whisper command. The property path needs checking in Studio.

### L6 — INFO: small points about the documentation

- `docs/MULTIPLAYER.md` §1.1 should add two facts from the docs:
  - the engine may drop unreliable events "to maintain optimal engine performance", not only on packet loss;
  - `GetNetworkPing` is **isolated network** latency and excludes replication queueing (data ping). The rewind ceiling (`mpHost.ts:506-508` → `sim.setPing`) uses it, so on a congested server honest shots can show up in `rewindClamped`. That counter is evidence only, so no player is harmed.
- The header "Status: proposta … nada implementado" (proposal, nothing implemented) is stale.
- `World` broadcasts use `FireAllClients` (`remotes.ts:145`), which includes lobby clients, but `addBytes` counts only in-world slots (`replication.ts:768-770`). The traffic is harmless, and `pz_out_Bps` is right for players in the world.

### On UnreliableRemoteEvent for snapshots and inputs: already done; keep it

- **Input** (`Input`, UnreliableRemoteEvent). Each packet is 28 B, far under 1000. At 60/s it uses about 12% of the per-class throttle; TimeSync's roughly 1/s shares the same bucket. Every command travels 3 times:
  - with 2% independent loss, the chance that all three copies of a command are lost is 0.02³ = 8×10⁻⁶, about 0.03 lost commands per minute;
  - reordering is absorbed by the seq-sorted queue.
  
  **Switching to a reliable RemoteEvent would break things.** One lost packet would head-of-line-block every later command until a retransmit arrives (at least one RTT), and the 33 ms queue target would run dry, causing waits and bodies stopping for others. **There is nothing left to gain here.**
- **Snap and Fx** (UnreliableRemoteEvent). Parts are self-contained. Out-of-order self blocks are refused (`netClient.ts:1046-1063`), and the buffer has a reorder window (`snapshotBuffer.ts:523`). A reliable channel would stall newer snapshots behind old ones and force the interpolation buffer to grow by about one RTT. **Keep it.**
- **What unreliability still breaks:** only the cross-channel death race (M1).
- **Remaining upside:** a single part per snapshot (L1), the event cadence (M3), and delta-encoding zombies against the snapshot the client last drew. `viewTick` already acknowledges it; this could bring 9 B down to about 5–6 B per zombie, roughly −35% on the dominant term. Do that only if the measured worst case is over the 20–23 KB/s target, because under packet loss it needs careful baseline management.
- **Moving reliable data to unreliable:** `Clock` (every 10 s) and `PlayerTally` (1 Hz) are latest-value-wins and could go unreliable with a tick, but they total a few bytes per second. Not worth it.

### Teleport and servers (future "join a friend" feature)

- **Public servers:** friends can already follow through Roblox's own Join, up to MaxPlayers 6. Nothing to build.
- **Invites:** use `SocialService:CanSendGameInviteAsync` and then `PromptGameInvite` with `ExperienceInviteOptions.LaunchData`. On the server, read `Player:GetJoinData().LaunchData` with retries (it can take seconds). LaunchData is text written by the client, so validate it like any payload.
- **Reserved servers** (D12 Play solo, or a future private party): friends **cannot** follow into them. To let one in:
  1. The host server stores `{accessCode, owner, mode}` in a MemoryStore hash map keyed by the owner's UserId, with an expiry.
  2. The friend's server checks the friendship on the server (`IsFriendsWith`, wrapped in pcall).
  3. It teleports them with `TeleportOptions.ReservedServerAccessCode` through SafeTeleport (5 tries, `TeleportInitFailed`, 15 s wait on `Flooded`).
- **Never put the mode, the "solo" flag or anything economic in TeleportData.** The docs call it "non-secure". Derive the server type from `PrivateServerId`/`PrivateServerOwnerId` (as §7.4 already plans), or from the MemoryStore record keyed by `game.PrivateServerId`.
- Flush with `release = true` before teleporting (§7.4 plans this). The existing `LOCK_WAIT` covers the destination.
- **MessagingService:** only for admin announcements or "friend X is on server Y" hints. It has 1 KiB messages and `600 + 240 × players` per server per minute, and delivery isn't guaranteed. Never use it for state.
- **Server browser by world day** (§6.2 future): a MemoryStore sorted map keyed by JobId with a short expiry, refreshed by each server.
- None of this can be tested in a Studio playtest. It needs a published test place (§7.4).

---

## 2. What is already done right (and matches the docs)

- **Input-only upstream, with no position and no dt** (`protocol.ts:195-334`). Commands are quantised before prediction, sent one packet per command with 3× redundancy, and checked against a seq window of ±64 with forward-only re-anchoring. The server consumes one command per tick. Speedhack and teleport are impossible by construction.
- **Strict decoders.** Every decoder takes `unknown`, never throws, and demands an exact length (`len == 4 + 8n`, reserved bits zero). Intent comes in two fixed sizes (2 and 8 B) with kinds that must match the length (`protocol.ts:2034-2052`). The server never trusts a table shape.
- **NaN safety everywhere the docs warn about it:** `isFiniteNumber` and `readInt` (`save.ts:504-511`), `clampInt` mapping NaN to the lower bound (`codec.ts:49`), `v === v` in `costumes.ts:35`, and `isIndex` rejecting NaN and ±inf through `% 1`.
- **The Player always comes from the remote's first argument** (`remotes.ts:101-118`), never from the payload.
- **No `InvokeClient` anywhere.** The two RemoteFunctions: `ShopAction` doesn't yield and is token-bucketed (2/s, burst 6); `AdminRequest` checks the UserId before reading the payload, is rate-limited, and wraps its handler in pcall (`adminServer.ts:671-697`).
- **Admin.** Kick and ban reasons and announcements go through `TextService` → `GetNonChatStringForBroadcastAsync` before anyone sees them. Actions are audited to the DataStore. An admin cannot act on another admin or on themselves.
- **Unreliable limits honoured:** a 900 B raw ceiling under the 1000 B limit, a size check before each fire, and drops counted instead of silent (`replication.ts:847-853`, `814-817`).
- **Interest management with visibility** (`interest.ts`): rings with hysteresis, no zombies in the dark outside any light or inside another building, and bosses only within range. `ZombieDied` goes only to viewers who had that zombie in interest.
- **Chat range is decided on the server** through `ShouldDeliverCallback`, which is exactly the docs' proximity-chat pattern, using the server's body rather than a Character.
- **Lag compensation takes the ping from the server** (`GetNetworkPing`, filtered asymmetrically, polled once a second), never from the client. The rewind has a ceiling and a view-continuity check, and clamps are evidence, never punishment (MP-16).
- **The kick is only for unambiguous flood** (malformed payloads, message rate), in a pcall, and logged. Statistical signals never kick anyone.
- **No character or Humanoid** (`CharacterAutoLoads = false`), so there is no network-owned physics and no attack surface of the fly, teleport or noclip kind. Network ownership is therefore not applicable.
- **Lifecycle.**
  - `BindToClose` stops the simulation first, banks every body, and saves in parallel within 25 s (the docs allow 30 s).
  - `release` on PlayerRemoving is idempotent across the two handlers.
  - `departed`/`supersededBy` stop late remote calls from a removed Player instance from reviving its link (`mpHost.ts:302-317`).
  - The session lock and the `releasing` set cover a quick rejoin.
- **Throttle budget:** 60 unreliable/s plus about 1 TimeSync/s upstream, well under about 500/s per class.
- **Measurement hooks** (`pz_out_Bps`, tick p95, dropped ticks, backlog) are published once a second as attributes, ready for the §12.2 targets.
- **Buffers are copied** at `NetWriter.finish()` (`codec.ts:218-223`). Several Input packets in one frame therefore never share a mutated buffer. (The engine copies on send anyway, per the buffer docs.)

---

## 3. What only a live multi-client test can confirm

Use Studio Server & Clients (2–3 clients) with the Network Simulator. It can be driven by script through the `NetworkSettings` properties, so the Studio MCP playtest can set exact conditions such as 50–150 ms each way, ±20 ms jitter and 1–2% loss. Then check:

1. **The real 1000 B headroom.** Fire random, incompressible buffers of 950–1000 B on an UnreliableRemoteEvent and read the Studio Output "over by N bytes" message. This sets L1's cap.
2. **Real bandwidth per client against `pz_out_Bps`**, which uses a guessed 20 B per event and doesn't account for the engine's buffer compression. Compare Shift+F3 and a MicroProfiler X-Ray → Network dump at the §12.2 night scenario (6 players, 150 zombies).
3. **Data ping against network ping** in the Server Stats tab during `WorldInit` (16 KB reliable blocks) and heavy fights. That shows whether the reliable `World` queue backs up.
4. **`GetNetworkPing` against the client's own measured snapshot latency** under load, and the `rewindClamped` rate for honest clients.
5. **Engine-side unreliable drops:** the client's accepted Snap parts per second should be about 20 or 40 (the [PZ-NET] line) with the simulator at 0% loss and the server under CPU load. The docs allow drops "to maintain optimal engine performance".
6. **The M1 ghost:** with jitter on, kill zombies and watch for bodies that reappear for up to 300/600 ms.
7. **The M3 offset:** with 2 clients at 150 ms RTT, film an ally's shots and check whether blood appears before the zombie body reaches that spot.
8. **Flood kick:** a debug client sending a 3× cadence, junk Intents (after M2) and a SaveRequest flood. Also check for **no** false kicks from honest clients on real Wi-Fi or mobile, where bursty loss is correlated rather than independent.
9. **Shutdown paths:** Studio can't reproduce "Shut down all servers" or "Migrate to latest update". On the published test place, check that every save lands, that no lock is left behind, and what clients see when `destroyMpRemotes` runs.
10. **Teleport, reserved servers, invites and LaunchData:** these work only in a published place with real accounts.
11. **Chat:** that `RBXGeneral` gets the callback on every boot (no "not range-limited" warning), and what whispers do (L5).
