# Briefing 12 — Analytics e Creator Hub

Resumo de `docs/ANALYTICS.md` e `docs/CREATOR_HUB.md` (lidos por inteiro; a fonte vence em divergência). **[inferência]** = dedução minha.

# A. Analytics (`docs/ANALYTICS.md`)

Código: `src/server/analytics/events.ts` (ganchos de uma linha `Analytics.<gancho>`); experimentos em `src/server/config/experiments.ts`; teste `npm run test:analytics`. Sem chamadas ao `AnalyticsService` os painéis Economy, Funnels e Custom events do Creator Hub não existem.

## Regras
1. **Só o servidor** (MP-00), lendo o save vivo na mudança ou 1×/s. Exceções sem valor: resposta do tutorial e `viewShop` (o pior que um cliente adulterado faz é mexer no próprio funil).
2. **Agregado, nunca por abate** (contagem em ponto natural: resumo da sessão).
3. **Cardinalidade baixa:** campos de texto fixo ("Life day - 4-7"), nunca nome/UserId/texto livre; teto 707 combinações contra 8.000.
4. **Taxa:** limite documentado 120 + 20×CCU/min (6 jogadores = 240); o módulo usa ≤ 75 % (`RATE_SHARE`, 180/min), fila de 512; economia que espera é **somada** ao último evento do mesmo jogador/tipo (SKU `Batched`): nenhuma moeda some.
5. **Nunca atrapalha:** tudo em `pcall`; falha avisada ≤ 1×/min com mensagem fixa.
6. **Studio não envia** (só jogo publicado); coletor seco com atributos `pz_analytics_sent/_deferred/_dropped` e `pz_analytics_echo`. Experiência de teste publicada ("Last Town [dev]") é outro universo.
7. **Campos só no passo 1** do funil. Não se usa `LogProgressionEvent` (não aparece em gráfico algum).

## Funis (10 permitidos, 100 passos; passos pulados contam como feitos)
- **Onboarding** (embutido; só jogador novo: save com `titleEpoch` ≥ 2026-09-23 e ainda não Survivor): 1 Joined → 2 Tutorial answered → 3 Entered the city → 4 First kill → 5 First night survived (título Survivor, MON-05). Campo: `Welcome pack - None/<pacote>`.
- **NightSurvival** (por vida, id `life-<runRev − deathCount>`): 9 passos em `lifeNights` 0,1,3,7,9,14,19,29,49. Run assistida por admin não conta.
- **Night** (GUID às 19:00; só quem está de pé às 19:00): Wave 1 19:00 → Wave 2 22:00 → Midnight → Wave 3 01:00 → Dawn 06:00. Campos: `World day`, `Life day`, `Survivors - Solo/Group`.
- **Rebirth** (por morte, `death-<vida>-<n>`): Died → Rebirth bought (só pago). Campos: `Continue - 1/2/3/4+`, `Afford - Yes/No`, `Life day`.
- **Shop** (GUID por visita): Opened → Tried to buy → Bought. Campos: `Screen - Packs/Wardrobe`, `Coins - 0-9/10-49/50-199/200+`, `Where - Lobby/City`. `viewShop` travado: 1 visita/s, 30/sessão, visita vale 10 min.
- **Levels** (sem sessionId): 13 passos (níveis 1,2,3,5,10,15,20,25,30,40,50,75,100).
- **NewTown** (GUID levado no TeleportData): Asked (servidor aceitou) → Teleported → Arrived (destino lê o bilhete). Campos: `Route - Play solo/Offer`, `World day`, `Life day`.
- Craft não virou funil (verbo único; o agregado `Crafted` responde).

## Economia (`LogEconomyEvent`, moeda única `Coins`; evento depois da operação aceita, com saldo depois)
Sources: Onboarding/Welcome gift (20), Gameplay/Day survived (3), Record milestone (10, múltiplos de 5), Boss (8). Sinks: Shop/nome do pacote (`Category - Pack`) e do traje (`Category - Costume`), ContextualPurchase/Rebirth (`Continue - …`). Admin/Admin edit (tipo próprio, fecha saldos). `IAP`/`TimedReward` não se aplicam (Robux só compra trajes → custom `RobuxPurchase`). Compra recusada não gera evento.

## Eventos custom (18 na tabela da §5)
TutorialChoice · **Died** (valor = dia da vida; `Life day`, `Time - Night/Day`, `Cause - Hunger/Poison/Boss/Horde`; só se o servidor matou, não no guarda anti combat-log pós-saída) · LifeEnded (`End - New game/World end`, `Rebirths`) · WorldEnded (`Reason - Timeout/Declined/Restarted`, `Fallen`) · TitleEarned (25 títulos) · **SessionEnded** (minutos; `Where - Lobby/City/Dead`, `Time - Night/Dawn/Day`, `Visit`; toda sessão gravável) · SessionLength (`Length - 0-14 min…3 h+`: painel não dá percentil) · **BreakNudge** (`Left - Yes/No/Unknown`) · SessionKills · WeaponKills (por tipo, na saída) · Crafted · ItemsUsed · JoinedFromList (MP-26) · TownOffered (MP-25) · TripFailed (`Stage`, `Result`, `Route`) · Supporter (MON-07; só quem muda **durante** a sessão) · RobuxPurchase (`Category/Tier/Channel`; só recibo concedido **e gravado**, 1× por `PurchaseId`) · RobuxOwned (compra de fora; esperado nunca; sem API de reembolso).
- **Causa da morte:** fonte do dano letal (`deathKindOf`): `Hunger`/`Poison` só se deram o último tique; chefe vivo a ≤ 900 = `Boss`, senão `Horde`.
- **BreakNudge:** decisão única do servidor às 06:00 (sessão ≥ 90 min, 1×/sessão, `breakNudgeEarned`); avisa o jogador e conta no mesmo passo (linha contada = enviada). `Left - Yes` = saiu sozinho em ≤ 2 min; `Unknown` = kick, teleporte, `BindToClose`, reinício agendado ou saída só vista na leitura por segundo. Veredito no `PlayerRemoving`. Limite: "Shut down all servers" sem aviso tem motivo genérico.

## Orçamento medido
Noite real de 6 jogadores: 20 eventos; hora pessimista: 1.044/h ≈ 17/min, pico 66/min (28 % do limite); enxurrada de 900 compras vira 186 eventos somados, nenhum minuto > 180. Tetos: 1 moeda (5), 5 transactionTypes (20), 25 SKUs (100), 7 funis (10), 13 passos (100), 16 nomes custom (100).

## O que o dono vê
Publicar → **View Events** em minutos → gráficos em ~24 h. Funnels: abas até 10, breakdown pelos campos do passo 1. Custom dashboard: Died por `Cause`, SessionEnded por `Where`, WeaponKills por `Weapon`, LifeEnded por `Rebirths`.

## Limites aceitos
Tutorial/loja vêm do cliente · chave da vida anda em Rebirth grátis/edição de admin · vida encerrada sem `Player` conectado não gera LifeEnded · **servidor sem `BindToClose` perde os resumos de sessão** · causa da morte inferida do estado · economia depende de `MP_PHASE` ≥ 2 (hoje 2).

## Adicionar evento
Regra e nome só em `events.ts`; número decidido pelo servidor; valores fixos; seção em `tools/test-analytics.mjs` + conjunto fechado da §13 + linha na tabela do doc.

## Error Report / Performance / Crashes
Todo `warn()` é **frase fixa** (Error Report agrupa por mensagem, 500 únicos/6 h); o que varia vai num `print`. A §14 da suíte lê os 56 `warn()` de `src/` e falha se algum interpolar. Barras MicroProfiler `PZ.*` (inclui `PZ.analytics`) e `pz.*` no cliente; memória `PZ.sim`. Crashes: só de servidor (OOM aparece antes em "Server memory by age"). Auditoria das 10 páginas: código feito; o resto é painel (Feedback + CSV semanal, Insights, "New errors since", Alerts). `GetPlayerSegmentsAsync` e `LogJourneyEvent` não usados de propósito.

## Experimentos/configs
`GetConfigForPlayerAsync` (só servidor); o primeiro `GetValue` **inscreve**, então cada knob é lido onde usado; `pcall`, espera ≤ 3 s, fora da faixa = `fallback` (jogo como era). **Knob `pz_welcome_pack`** (Number; −1 nenhum; 0–8 = índice em `SHOP_PACKS`; lido 1×/save na criação). Criar: Configs → `pz_welcome_pack`, Number, −1, Publish → Experiments (In-experience, 14–60 dias, 50/50). Com < 1.000 DAU o MDE é ruim (nosso caso). Propostas: (1) pacote de boas-vindas → D1, **pronto**; (2) primeira noite com dano ×0,75 só para novos → D1, **a fazer** (nunca o tamanho da onda); (3) preço do Rebirth 10 vs 5 → session time/D7, **a fazer** (servidor teria de mandar o preço).

## Alertas (11 de 20; exigem 100+ DAU e webhook; fixar limites após 7–14 dias de gráfico)
Client crash > 3 %; OOM variação > 50 %/h; client memory > 80 % mobile; client FPS < 30; **server FPS < 50** (tick 60 Hz); server CPU > 12 ms; server memory > 1,5 GB e +30 %/dia; CCU queda > 50 %/h; session time −25 %/sem; **data store falhas > 1 %** (crítica: save = progresso). Taxa de erro não é métrica de alerta.

## Checklist do dono (§14)
Publicar e conferir View Events; abas de Funnels; Custom dashboard; Error Report com regras (`DataStore`, `^\[Last Town\] save`, `…kicking a player`, `…input anomaly`; prefixo = `GAME_NAME`, até 2026-09-24 era `[Project Z]`); alertas; config `pz_welcome_pack`; Feedback; Performance por Place Version; watchlist; guardas.

## Guardas de bem-estar (BEM-07, 2026-09-24)
Nenhuma mudança fica por aumentar tempo de sessão ou gasto se piorar retorno, avaliação ou parada ao amanhecer; cada mudança = **uma métrica de sucesso + uma guarda**, hipótese antes. Alarmes (olhar 2–4 semanas de base): cauda `SessionLength` (`2-3 h`/`3 h+`) +15 % sem D7 subir; `SessionEnded` por `Time` (a fatia `Dawn`+`Day` deve subir); D7 (Retention) caindo; página Feedback caindo mesmo com D7 subindo; `BreakNudge` por `Left` (mede, sem alarme); funil Rebirth por `Afford - Yes` subindo sem `LifeEnded` mais longo = empurrão.

# B. Creator Hub (`docs/CREATOR_HUB.md`)

Contexto: Last Town, co-op, servidor autoritativo, **6 jogadores** (MP-01), sem pay-to-win, **ainda privado**.

## Nomes de armazenamento: continuam "ProjectZ" — nunca renomeie
DataStores `ProjectZ_Save_v2`, `_Save_v1`, `_Titles` (+ `_studio`), `ProjectZ_AdminLog`, `_Worlds`, `_PrivateTowns` (+ `_studio`) em `server/save/stores.ts`; MemoryStore `ProjectZ_Servers` (`server/match/serverList.ts`); RTBF e `cloud -- erase` (`tools/rtbf.mjs`); atributos `pz_*`, `PZAdmin`, `PZTownNet`, `PZAdminNet`; nomes/campos de analytics e a config `pz_welcome_pack`; chaves do TeleportData (`server/match/rules.ts`). Trocar um DataStore cria outro **vazio** e o RTBF apaga o lugar errado; trocar atributo/evento/chave separa versões e quebra painéis. O nome do jogo só vive em `GAME_NAME`.

## Já aplicado por API
`serverSize` 50 → **6** (com 50, do 7º jogador em diante o jogador fica no lobby sem corpo) e `vrEnabled` → false. **A API ignora `displayName` e `description`**: manuais.

## Configure
- **Settings (antes de publicar):** nome **Last Town: Zombie Survival**; descrição de `docs/promo/DESCRIPTION.md` com **regras e recurso** (exigência de ban do Roblox; a mensagem de ban aponta para esta página; trocar `<link do grupo>` e pôr o grupo em Social links). Survival + Action; desktop/mobile/tablet/console, VR off.
- **Places:** `serverSize` = `MAX_PLAYERS` (6); divergir gera jogador fantasma.
- **Matchmaking (MP-25):** criar atributos de servidor `WorldDay` (padrão 1) e `Survivors` (padrão 0), nomes exatos; sem eles o jogo roda e o log avisa uma vez. **Não** criar o sinal "WorldDay × 1" (empurra veterano para cidades fáceis, revisão f25727a M3). O sinal certo exige atributo de jogador `LifeDay` (trabalho de código + entrada nova no RTBF).
- **Server management:** Play solo = servidor reservado pelo jogo, zero configuração, **só funciona publicado**. Servidor privado **grátis** (2026-09-24): Allow private servers ligado, Requires Robux desligado.
- Collaborators só o dono; Secrets não precisa; Webhooks opcional (Right to Erasure); Leaderboard e Configs depois da F2.

## RTBF (antes de publicar)
Seis modelos **Standard** em Data Stores Manager → RTBF, chave `{UserId}` (escrita exata), escopo `global`: `ProjectZ_Save_v2`, `_Save_v1`, `_Titles` e as três `_studio`; conferir a amostra. Fora de modelo: `ProjectZ_AdminLog` (vários jogadores por chave; o `erase` tira por UserId, mas motivo/anúncio filtrado que cite o nome em palavras exige apagar à mão), `_Worlds`, `_PrivateTowns` e o MemoryStore `ProjectZ_Servers` (sem dado de jogador). Chave de Open Cloud **só de data store** (IP do dono) → `.env` `ROBLOX_ERASE_API_KEY`. Testar `npm run cloud -- erase <UserId da alt> --yes` uma vez. **Por pedido diário:** jogador fora do jogo (kick e **1 min** de espera: o servidor ainda grava ao sair), `erase --dry-run`, `erase --yes` (argumento extra recusa tudo; sem nenhuma chave existente sai com erro). Roblox remove versões antigas em até 30 dias. `MULTIPLAYER.md` §6.6.

## Publicar
**Todo publish → Restart servers** (só os desatualizados, sem bleed-off) ou Shut down all; nunca "deixar esvaziar". Servidor antigo reescreve o save sem campos/itens novos; o novo se defende ("This server is out of date. Rejoin to play.") e a lista Servers só mostra o mesmo build, mas o servidor já no ar é o código anterior. **Rollback abaixo do `SAVE_VERSION` publicado** kicka cada entrada de quem jogou no novo: corrigir para frente. Studio com `SAVE_VERSION` maior grava um save de `_studio` que a `main` recusa: apagar **só a chave Studio** (Data Stores Manager ou `RemoveAsync`); **nunca** `erase` (apaga produção). Pela CI: **Publish to Roblox** (`.github/workflows/deploy.yml`: Assets API + `:restartServers`; `save_only` só salva; secrets `ROBLOX_UNIVERSE_ID`, `ROBLOX_PLACE_ID`, `ROBLOX_API_KEY`; recomendado `ROBLOX_PUBLISH_API_KEY` e ambiente `production` com aprovação; `docs/CI.md`).

## Questionário de maturidade (obrigatório)
Sem ele a experiência é restrita para todos; declarar a menos gera moderação. Respostas: Violence **Moderate** (sobrevivente derrubado rasteja sangrando, MP-03), Blood **Unrealistic** em nível pesado (pixel a cada golpe, poças ART-15, manchas), Fear **Mild**; humor, romance, álcool, linguagem, Gambling, **Paid random items** (pacotes de moedas, MON-03), trading, free-form creation, social hangout: **No**. Rótulo **Moderate (13+)**. Refazer ao mudar conteúdo (Robux, anúncios, sangue).

## Monetization
Só cosmético/conveniência; "se dá vantagem numa noite, não se vende"; Ads desligado; Shop/Managed pricing não. Criar os **9 produtos** de trajes/pets (49/149/349, Unlisted, sem external purchases; `docs/SHOP.md`) e colar ids em `src/shared/data/robuxProducts.ts` (sem id nada é oferecido). **Assinatura "Last Town Supporter"** (MON-07): código pronto e escondido até `SUPPORTER_SUBSCRIPTION_ID` (`src/shared/data/supporter.ts`) receber o id `EXP-…`; Subscriptions → Create, 99 Robux/mês, Durable, descrição exata (coração no nameplate e rastro de golpe rosa; nada mais); testar só no jogo publicado; sem DataStore novo nem RTBF.

## Demais abas
Monitoring: ligar após publicar e olhar a cada publish. Audience: **privado até a F2 fechar** e o teste de 2 clientes passar; chat por proximidade filtrado (MP-17/19), sem voz. Badges sem nenhum por compra. Bans: `Players.BanningEnabled` fixo no `default.project.json` (`npm run check:place`; `publish` recusa sem); depois do próximo publish pedir o Ban history no painel de admin.

## Open Cloud na CI (uma vez)
Chave só **Assets** (`asset:read` + `asset:write`), IP `0.0.0.0/0` (runners sem IP fixo), **expira em 90 dias**; secrets do GitHub `ROBLOX_API_KEY` + `ROBLOX_CREATOR_USER_ID` (ou `ROBLOX_CREATOR_GROUP_ID`); forçar com Actions → CI → Run workflow na `main`; o bot commita `art: asset ids uploaded by CI run … [skip ci]` (dar `git pull`). Rotação a cada 90 dias ou na hora se vazar. Branch protection exige liberar o `github-actions[bot]`. Risco do `0.0.0.0/0`: o estrago é o do escopo (criar/atualizar assets em nome do dono); mitigado por escopo mínimo, chave separada das outras, job só na `main` (fork não recebe secret), `::add-mask::`, instalação sem scripts e `assets-ci.mjs untouched`; repositório **público**.
**Mudou de conta:** cada id guarda `creator`; trocar `ROBLOX_API_KEY` e `ROBLOX_CREATOR_USER_ID`; **a experiência tem de ser da conta nova** (áudio é privado de quem sobe); o próximo run reenvia **todo id de outro criador** (hoje 135 texturas e 5 bancos de som), só id aprovado entra (em análise → `pending`, recusado → `rejected`). Até aprovar: textura fica com o id antigo; banco de som fica **sem id** (cai na biblioteca, SND-01). `--reupload-all` do PC só se o `.env` for da conta nova. Cota de áudio: 100 grátis/30 dias sem verificação de ID.

## Lista final do dono (10 itens do doc)
Nome/descrição/regras/link do grupo; questionário; RTBF; alerts (100+ DAU); privado até a F2; publish + Restart servers + Ban history; Open Cloud na CI; private servers grátis + 9 produtos; Supporter.

## Como isso se conecta
- **CLAUDE.md:** mesma regra "ProjectZ nunca renomear"; job `assets` e `deploy.yml` são os de "Arte (e áudio)" e "Como trabalhamos"; a decisão "CI primeiro, o dono não tem PC" (2026-12-09) vale também para os passos "no PC" daqui.
- **Suítes:** `test:analytics`, `test:match` (NewTown, TripFailed), `test:titles` (Supporter), `test:shop` (Robux), `test:publish`, `test:assets-ci`.
- **Docs:** `MULTIPLAYER.md` (§6.6, §6.7b, §7.2, §7.4), `SHOP.md`, `CI.md`, `promo/DESCRIPTION.md`, `DESIGN_RULES.md` (MP, MON, BEM-04/07, SND-01), `research/MOTIVATION_AND_ETHICS.md`.
- **Fluxo:** save/economia do servidor → ganchos → `events.ts` (fila a 75 %) → painéis → guardas BEM-07 e `pz_welcome_pack`; DataStores `ProjectZ_*` → RTBF/`erase`.

## Recomendações
1. **Atualizar as contagens do próprio `ANALYTICS.md` [inferência: deriva].** A §5 lista 18 eventos custom, a §6 diz 16 e a §14 diz 15; a §4 diz "seis funis" e a §6 "7"; a §14 item 1 omite o NewTown. Porquê: o dono confere o View Events pela §14 e um funil válido parece faltar.
2. **Tirar a pendência já resolvida "decidir como será o jogar sozinho" (resumo do CREATOR_HUB, item 4) [inferência].** O corpo diz Play solo pronto e VIP grátis. Porquê: pendência fantasma atrasa o publish.
3. **Resolver "dono sem PC" × RTBF [inferência].** `erase`, `ROBLOX_ERASE_API_KEY` no `.env`, teste com alt e limpeza da chave `_studio` são "no PC/no Studio", mas o dono não tem PC (CLAUDE.md, 2026-12-09). Porquê: o RTBF é pedido diário obrigatório; os modelos automáticos cobrem quase tudo, mas `AdminLog` e pedidos manuais precisam de um lugar para rodar (ex.: workflow manual com a chave em secret).
4. **Antes de qualquer publish público:** nome e descrição com regras e recurso, questionário e RTBF. Porquê: sem o questionário a experiência é restrita; sem recurso a mensagem de ban aponta para página vazia; a API não faz nada disso.
5. **Todo publish por "Publish to Roblox" (Restart servers) e nunca rollback abaixo do `SAVE_VERSION` publicado.** Porquê: servidor antigo perde campos novos do save; rollback kicka todo jogador do build novo.
6. **Calendário da chave de CI (90 dias) e plano para branch protection.** Porquê: chave em `0.0.0.0/0`; sem secrets a CI só avisa e segue verde [inferência: chave expirada pode passar despercebida e a arte/o som novos ficam sem id]; proteção sem liberar o bot derruba o job `assets`.
7. **Troca de conta: confirmar antes que a experiência é da conta nova e acompanhar o Summary até zerar "id de outro criador".** Porquê: áudio da conta antiga fica mudo e o jogo cai na biblioteca (SND-01) sem alarme.
8. **Não investir em experimentos e alertas antes do público [inferência].** Alertas pedem 100+ DAU, experimentos ~1.000 DAU e o jogo é privado até a F2. Valem agora: regras do Error Report, Custom dashboard e base de 2–4 semanas das guardas BEM-07. Só o experimento 1 está pronto.
9. **Se quiser matchmaking por dia de vida, abrir antes o trabalho de código do `LifeDay`.** Porquê: precisa de documento próprio e de entrada nova no RTBF/`erase`; o sinal "WorldDay × 1" é proibido.
10. **Antes de ligar monetização:** 9 produtos, ids colados, questionário refeito, Supporter testado só em jogo publicado (experiência `[dev]`). Porquê: prompt e `GetUserSubscriptionStatusAsync` só funcionam publicados; não há API de reembolso e a descrição da assinatura deve dizer tudo o que dá e não dá.
