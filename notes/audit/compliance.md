# Project Z: platform policy and compliance audit

- Repo: `/home/user/project-z`, main at `402fa78` (2026-09-23). This was a read-only audit: nothing in the repo was edited.
- Sources: Context7 `/websites/create_roblox` and `/roblox/creator-docs` (the official create.roblox.com docs), read against the code.
- Ran: `npm run test:chat`, which passed ("alcance, presenca, fase 0, teto de baloes, expiracao e fade").
- Note on the working tree: the shared folder had staged changes from other agents in 30 files (`git diff --cached`). None of them is a server, chat, admin, shop or store file audited here. The line numbers cited from `lang.ts`, `DESIGN_RULES.md` and `design/locale/ProjectZ.csv` were checked against `HEAD`.

**Verdict.** The code side is mostly compliant already:
- chat goes through `TextChatService`;
- every other piece of typed text that other players can see is filtered on the server and fails closed;
- the Ban API is used correctly;
- there is no Robux monetization at all yet;
- shop packs are fixed and declared.

The real gaps are process and configuration: the Maturity & Compliance questionnaire, right-to-erasure (RTBF) automation, published game rules to go with the Ban API, a ban setting that a publish can silently change, and some data hygiene in the admin audit log.

---

## 1. Findings, by priority

### F1: Blocker until verified. The Maturity & Compliance questionnaire must be done, and it must disclose the blood

**Official guidance**
- The questionnaire is mandatory. "If an experience does not have accurate or all content maturity information, Roblox restricts the playability of the experience on the platform for all players." A discrepancy can also get the label removed, and repeated inaccuracy brings moderation. https://create.roblox.com/docs/production/promotion/content-maturity
- "If your experience includes blood … you must disclose it." Pixel blood, or blood in a different color or shape, counts as **unrealistic**. Blood that is not "infrequent and/or fleeting" counts as **heavy unrealistic** blood, which puts the game in Mild / 9+. https://create.roblox.com/docs/production/promotion/experience-guidelines
- Violence is **Mild** when the consequence is unrealistic ("bodies disappearing the moment their health reaches zero"). It becomes **Moderate** as soon as any consequence mimics real injury or death. Fear is **Mild** for "creepy-looking NPCs … ominous music … gameplay that builds suspense".

**What the game actually shows**
- Red player blood and green zombie blood on every hit (`server/sim/combat.ts:514,779,1309,1326`).
- Ground splats that last 10 s (`client/systems/particles.ts:22-34,68`).
- Permanent dried-blood stains in the town art (`design/world-art/blood0.png`, `blood1.png`; ART-04/ART-05 in `docs/DESIGN_RULES.md:123-124`).
- Zombies are Frame humanoids that fade when they die (`client/view/actorsView.ts:324-349`).
- A downed survivor crawls and bleeds for 30 s (MP-03).
- Guns, hordes at night.

**The doc problem.** `docs/CREATOR_HUB.md` is wrong in two places:
- `:45` justifies 13+ with "sem sangue realista", as if there were no blood to disclose at all.
- `:107-109` says "Extended services / Questionnaire — pule".

The API state recorded at `:17` (`AGE_RATING_13_PLUS`) suggests some submission exists. Nothing in the repo shows whether it disclosed the blood.

**Change**
1. Open the questionnaire and answer:
   - Violence: Mild. Choose Moderate if in doubt, because of the downed and bleeding crawl.
   - Blood: Yes, Unrealistic, not infrequent or fleeting.
   - Fear: Mild.
   - No to everything else: paid random items, paid item trading, gambling, free-form creation, social hangout, crude humor, romance, alcohol, strong language.
   - The expected label is Mild (9+), or Moderate (13+) if you answer Moderate for violence. Both are fine. Under-reporting is what gets punished.
2. Fix `CREATOR_HUB.md:45` and `:107-109` to match.

### F2: High. Right to erasure is a manual procedure with no automation, and one store cannot be automated as designed

**Official guidance**
- "Roblox sends an automated message each day to your inbox that lists the RTBF requests requiring action … You remain responsible for permanently deleting all personal data." https://create.roblox.com/docs/production/publishing/RTBF-and-creators
- The preferred workflow is **automated RTBF deletion templates**: Creator Hub → Configure → Data Stores Manager → **RTBF Deletion** → Create Template, with the `{UserId}` token. The user ID "must be part of the Name or the Scope of the data store or key". https://create.roblox.com/docs/cloud-services/data-stores/right-to-be-forgotten
- For anything the templates cannot match, use the **Right to Erasure Request** webhook. https://create.roblox.com/docs/cloud/webhooks/automate-right-to-erasure

**The code today**
- Saves are keyed by the bare UserId (`src/server/main.server.ts:625`, and `:407` / `:569` for the title record), in `ProjectZ_Save_v2`, `ProjectZ_Save_v1` and `ProjectZ_Titles` (`src/server/save/stores.ts:44-55`). All three are template-eligible.
- The procedure is manual only (`CLAUDE.md:48`, `docs/MULTIPLAYER.md:586`), and `tools/cloud.mjs` has no delete command.
- `ProjectZ_AdminLog` is a single key, `"recent"` (`src/server/admin/adminServer.ts:41-42`). It holds names, UserIds and free text about other players (see F5), so no template can match it.
- `CREATOR_HUB.md:90-92` calls Webhooks "opcional… não é bloqueante".

**Change**
1. Create Standard Key templates for `ProjectZ_Save_v2`, `ProjectZ_Save_v1` and `ProjectZ_Titles`, each with key `{UserId}` and scope `global`, plus the same three with the `_studio` suffix. Check each one's "sample output" in the dialog. If a bare `{UserId}` pattern is rejected, use the webhook route below. Do not re-key the saves.
2. Fix F5 so that the admin log is either template-eligible or holds nothing about other players.
3. Add `npm run cloud -- erase <userId>`, which uses Open Cloud to delete the six keys and scrub the admin log. This is the fallback when you work through the daily inbox message.
4. Point `CLAUDE.md:48` and `MULTIPLAYER.md:586` at the templates, and rewrite `CREATOR_HUB.md:90-92`.

### F3: High. The Ban API is in use, but no game rules or appeal path are published

**Official guidance** ("Ban guidelines"): "Creators must clearly state their game rules somewhere accessible to all users", apply them fairly, and "users can appeal to creators directly". https://create.roblox.com/docs/players#ban-guidelines

**The code today**
- The admin panel bans and unbans, including offline users (`src/server/admin/adminServer.ts:447-528`).
- No rules text exists anywhere: not in `lang.ts`, not in any screen, and not in the suggested description (`CREATOR_HUB.md:32-41`).

**Change**
1. Write the rules (exploiting, harassment, and so on) and a contact for appeals, such as a Roblox group.
2. Put them in the experience description and on an in-game "Rules" row, for example in Settings next to the credits, through `lang.ts`.
3. Have ban display reasons name the rule that was broken.

### F4: Medium. `Players.BanningEnabled` is not in the Rojo tree that gets published

**Official guidance**: `BanningEnabled` gates `BanAsync`, `UnbanAsync` and `GetBanHistoryAsync`. It cannot be set by script; it is a place property. https://create.roblox.com/docs/reference/engine/classes/Players

**The code today**
- `default.project.json` has no `Players` node.
- Both CI (`.github/workflows/ci.yml:152`) and `npm run cloud -- publish` (`tools/cloud.mjs:164-168`) upload a fresh `rojo build`. So a value toggled in Studio is not what goes live: the published place gets the engine default.
- The admin panel only surfaces the failure afterwards (`adminServer.ts:366-371`).

**Change**: add `"Players": { "$className": "Players", "$properties": { "BanningEnabled": true } }`. Confirm that Rojo 7.7 writes it: build, open the place, and run a ban-history call from the panel.

### F5: Medium. The admin audit log stores usernames and raw, unfiltered text about other players under one key

**Official guidance**
- Build keys "from stable identifiers … such as `User_{UserId}`. Don't use display names … Static patterns … let automated right-to-be-forgotten processing identify player data." https://create.roblox.com/docs/cloud-services/data-stores/best-practices
- "Retrieving stored text from data stores" is one of the listed filter scenarios. https://create.roblox.com/docs/ui/text-filtering

**The code today** (`adminServer.ts`)
- `:169` stores `admin: admin.Name`.
- The target labels `${name} (${userId})` are persisted at `:442`, `:451`, `:568`, `:586`.
- `:497` persists the **raw, pre-filter** ban display reason (`reason="${display}"`) and the private reason.
- `:606` persists the raw text of an announcement that **failed** the filter.

**Change**
- Persist UserIds only, and resolve names when the panel displays them.
- Persist the filtered text (`shown`), never the raw text. Never persist text that failed the filter.
- Either key the log per target (`AdminLog_{UserId}`, which a template can then cover) or cap it by age, and scrub it through the F2 erase command.

### F6: Medium. Intellectual property: the game is a "port" that carries verbatim text from the original

**Official guidance**: "any content you create must respect the intellectual property rights of others … you should not upload content you do not own or did not get the owner's permission to use." Rights holders file DMCA takedowns. https://create.roblox.com/docs/marketplace/intellectual-property

**The code today**
- `README.md:3` says "Port 2D top-down de Dead Town: Zombie Survival".
- `lang.ts` carries the original's strings and data formats, for example the pack contents in the original `#`-separated format at `src/shared/data/lang.ts:381-389` and achievement names like "Thomas Edison" at `:393`.
- The design notes cite the original's internals (`obj_player_body.attacked_delay`, `DESIGN_RULES.md:113`).
- CON-01 already bans the name, logo and art, and the audio is carefully licensed (`design/audio-credits.md`).

**Change**: before going public, either get written permission from Lemon Puppy Games or rewrite the text tables in your own words. Keep "Inspired by" and avoid "port of" in any public text.

### F7: Low. DataStore writes do not tag UserIds

**Official guidance**: the `userIds` argument (or UpdateAsync's second return value) is "for GDPR tracking". https://create.roblox.com/docs/reference/engine/classes/GlobalDataStore

**The code today**: the transforms return only the value, at `main.server.ts:351` and `:386` and at `server/save/titleRecord.ts:277`. The roblox-ts type already allows `LuaTuple<[value, userIds?, metadata?]>`.

**Change**: return `$tuple(doc, [player.UserId])`.

### F8: Low. Dead monetization strings are shipped to the localization table

**The code today**: `src/shared/data/lang.ts:375-380` has "100 coins", "300 + 30 coins", "600 + 100 coins", "1000 + 300 coins", "Watch ads" and "Wait for ads", exported to `design/locale/ProjectZ.csv:347-351`. Nothing references them. They describe Robux coin bundles and rewarded ads that do not exist. Selling coins would also break MON-01: see G1.

**Change**: delete them from `lang.ts` and rerun `npm run locale`. These are strings, not catalog items, so CON-03's "never delete" rule does not apply.

### F9: Low. Labels that carry player names or typed text are left open to Automatic Text Capture

**Official guidance**: automatic translation captures the UI's strings into the localization table. https://create.roblox.com/docs/production/localization/automatic-translations

**The code today**
- `client/ui/nameplate.ts:74` and `client/view/chatBubbles.ts:333` already set `AutoLocalize = false`.
- The scoreboard name cell (`client/ui/scoreboard.ts:131,154,441`) and the announcement banner (`client/admin/patches.ts:133-150`, "ANNOUNCEMENT · ${from}" plus the text) do not.

**Change**: set `AutoLocalize = false` on every label that shows a player name or player- or admin-typed text.

### F10: Low. Moderation messages bypass `lang.ts`

**The code today**: English literals at `adminServer.ts:440-441` and `:478`, and `"Network flood"` at `server/net/mpHost.ts:324`.

**Change**: choose the text on the server from `player.LocaleId` through `langGet`. The project rule is that all game text goes through `lang.ts`.

### F11: Low (chat UX that touches safety). A player in the lobby can type but is heard by nobody

**Official guidance**: under `ShouldDeliverCallback`, "the sender … will always see their own message". https://create.roblox.com/docs/reference/engine/classes/TextChannel

**The code today**: MP-18 means `shouldDeliver` returns false for anyone without a body (`shared/chat/chatRules.ts:53`). A player in the lobby sees their own line and believes others read it.

**Change**: while in the lobby, either set `ChatInputBarConfiguration.Enabled = false` or show one `DisplaySystemMessage` saying only survivors in the town can hear you.

### F12: Low. Admin-typed text is shown again to admins without being re-filtered

**The code today**
- The audit log goes back to the panel (`adminServer.ts:630-634`).
- `GetBanHistoryAsync` private reasons are shown in the panel (`:530-559`).

With a single admin (`shared/admin/config.ts:12`), this is the admin's own text. **Change**: when a second admin is added, filter at display time (`GetNonChatStringForUserAsync(viewer)`) or keep this text out of the panel.

### F13: Info. `ApplyDeviceBlock` is not offered in the ban form

**Official guidance**: an optional 24-hour device block on desktop, against ban evasion. https://create.roblox.com/docs/players

**The code today**: the config is built at `adminServer.ts:487-496`. Offer it as a checkbox.

### F14: Adjacent to policy, not a platform rule. The CON-03 content lock on packs is not enforced

**The rule**: CON-03 says a pack switches on only when all of its items are switched on, and that the lock applies on the server.

**The code today**: the `buyPack` path (`main.server.ts:950-958`) checks only the index, the pending cap and the funds. Packs with items outside Núcleo 1 (Pizza, First aid kit, Adrenaline, Blueprint, Computer chip and others; `shared/data/shop.ts:66-135`) are sold. This is not a Roblox issue, because the packs cost coins only and their contents are declared, but the product rule and the code disagree.

---

### Guardrails for when Robux arrives (not findings today, because there are no MarketplaceService calls)

- **G1. Never sell coins, or anything that converts into coins, for Robux.**
  - Coins buy a Rebirth (`main.server.ts:990-1000`) and packs of weapons, medkits and ammo materials (`shop.ts:66-135`). Selling coins would therefore sell "reviver" and capacity, which MON-01 forbids.
  - It would also turn any later random reward bought with coins into a paid random item. Paid random items include those bought with "other in-game currency purchasable with Robux", and they need odds disclosure plus `ArePaidRandomItemsRestricted` gating. https://create.roblox.com/docs/production/monetization/paid-random-items
- **G2. Game passes** (the palette in `MONETIZATION.md:82-88`).
  - The server checks `UserOwnsGamePassAsync`, which is cached.
  - Grant mid-session from `PromptGamePassPurchaseFinished` handled **on the server**, which also refreshes that cache.
  - Never trust a client claim of ownership. https://create.roblox.com/docs/production/monetization/passes
- **G3. Price display.**
  - Read `PriceInRobux` through `GetProductInfoAsync` at runtime and never hard-code it: price optimization and regional pricing change it. https://create.roblox.com/docs/production/monetization/price-optimization , https://create.roblox.com/docs/production/monetization/regional-pricing
  - Keep the coin icon for coins and the Robux glyph for Robux only.
- **G4. Developer products need `ProcessReceipt` first.**
  - Put one callback in `main.server.ts`.
  - If the session is not loaded or is read-only, return `NotProcessedYet`.
  - Keep a bounded ring of `PurchaseId`s in the save and skip duplicates.
  - Apply the grant, then write with `writeWithLock`. Return `PurchaseGranted` only when the write comes back `"ok"`.
  - Do not create any product in Creator Hub before this exists: "If a ProcessReceipt callback is not implemented, receipts are auto-acknowledged and cannot be recovered."
  - https://create.roblox.com/docs/production/monetization/developer-products , https://create.roblox.com/docs/cloud-services/data-stores/player-data-purchasing
- **G5. PolicyService** is not required today: there are no paid random items, ads, trading, subscriptions or external links. Add it when one of those arrives, with the matching flag:
  - paid random items: `ArePaidRandomItemsRestricted`
  - ads: `AreAdsAllowed`
  - trading: `IsPaidItemTradingAllowed`
  - subscriptions: `IsEligibleToPurchaseSubscription`

  Call it on the server with `pcall`, cache it per session, and treat a failure as the restricted case. https://create.roblox.com/docs/reference/engine/classes/PolicyService

## 2. Already compliant

**Chat**
- Chat is `TextChatService` (`default.project.json:48-52`). It "automatically filters chat messages based on each player's account information", and it applies blocking, chat permissions, age checks and reporting, none of which a custom remote would get. https://create.roblox.com/docs/chat/in-experience-text-chat
- The proximity rule sits in `ShouldDeliverCallback` on the server, is non-yielding, and follows the official proximity-chat pattern (`server/chat/proximityChat.ts:55-64`). It is pinned by `test:chat`, which passes.
- The custom bubbles draw only `Status == Success`, the text as delivered and filtered, with RichText and AutoLocalize off and a 90-character clip (`client/view/chatBubbles.ts:170-179,331-333`).
- The Roblox chat window and player list stay on (`client/bootstrap.ts:22-40`), so report and block remain reachable.
- Voice is off, and there are no external links (a grep for discord, youtube and http found nothing).

**Other text**
- No player-typed text other than chat is visible to others. Plates show Roblox display names (`client/ui/nameplate.ts:59`), and there are no pet, sign or base names.
- Admin announcement, kick reason and ban display reason are filtered on the server (`FilterStringAsync` then `GetNonChatStringForBroadcastAsync`, both inside `pcall`), and each fails closed:
  - announcement: refused (`adminServer.ts:604-608`);
  - kick and ban: a generic text is used instead (`:437-441`, `:474-478`).

  This matches the doc: "if the call fails, the text should not be displayed to any user".

**Bans and admin tools**
- `BanAsync` with limits 400 / 1000 that match the API, plus `UnbanAsync`, `GetBanHistoryAsync` and the alt-account option (`adminServer.ts:447-560`).
- Authorization is by UserId on the server, before the payload is read, with a rate limit and an audit trail (`:671-697`).
- Admins cannot ban themselves or other admins.
- There is no automatic ban (MP-16). The only automatic kick is for flooding.

**Shop and economy**
- Packs are fixed and their contents are declared on the card (`shared/data/shop.ts:66-150`, `client/ui/shop.ts:223`).
- Coins only, all server-authoritative: the price comes from the server catalog and requests are rate-limited (`main.server.ts:941-1015`, `server/save/costumes.ts`).
- "Coins are earned by playing" is shown as its own tab (`client/ui/shop.ts:231-300`).
- Titles are earned, never sold (MON-05).
- As a result there are no paid random items, no odds disclosure is due, and no PolicyService gate is needed.

**Data**
- Keys are the stable UserId, never a name.
- Saves hold no names.
- Studio data is kept apart with the `_studio` suffix (`server/save/stores.ts:35-55`).
- The world log holds no personal data (`server/sim/worldReset.ts:53-67`).
- The admin log is bounded to 300 entries.

**Audio**: licensing is documented and restricted to Roblox, ProSoundEffects and APM (`design/audio-credits.md`).

## 3. What the owner must do on the Creator Hub

1. **Maturity & Compliance Questionnaire.** Retake it with the answers in F1, then check the resulting label and the regional-compliance result. Afterwards, fix `CREATOR_HUB.md:45` and `:107-109`.
2. **Configure → Data Stores Manager → RTBF Deletion.** Create the six Standard Key templates from F2. Read the daily RTBF inbox message and delete whatever the templates cannot reach, at minimum the admin log until F5 lands.
3. **Configure → Webhooks** (optional once F5 is done). Add a "Right to Erasure Request" trigger with a secret, if you want a trigger for the erase script.
4. **Settings → Description.** Add the game rules and an appeal contact (F3). Also set the name, which is still "Experiência sem título", and the description, which is empty (`CREATOR_HUB.md:29-30`).
5. **Studio / place.** Confirm `Players.BanningEnabled` is on in the **published** place after the next `npm run cloud -- publish`, or pin it in the Rojo tree as in F4. Bans can also be reviewed under Moderation → Bans on the Creator Hub.
6. **Monetization.** Do not create developer products until G4 exists. Private servers need no code. Changing a private server's price cancels all existing subscriptions (`docs/research/servidores-e-dados.md:119`).
7. **Audience → Communication.** Keep text chat on and voice off.
8. **Safety → Overview.** Watch the abuse-report dashboard after launch.
9. **Localization (optional).** If you turn on Automatic Text Capture or translated content, fix F9 first so that player names do not land in the localization table.
