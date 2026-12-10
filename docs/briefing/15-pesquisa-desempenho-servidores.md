# 15 — Pesquisa: desempenho e servidores/dados

Resumo de `docs/research/performance.md` e `docs/research/servidores-e-dados.md` (ambos confrontam a doc oficial da Roblox com o código). Os `arquivo:linha` originais são um instantâneo e podem ter deslizado; as fontes vencem se divergirem daqui.

# Parte A — Desempenho

## A.0 Quatro fatos de contexto

1. **O tick de 60 Hz de produção tem zero zumbis:** `simulation.ts:129` só constrói a horda com `zombies` ligado, o host não passa isso (`mpHost.ts:143`), `MP_PHASE = 1`, e `buildSnapshot` emite `zombies: []`/`bosses: []`. `combat.ts`, `history.ts`, `progress.ts` não têm call site em `src/` (só harnesses).
2. **Quem paga a horda hoje é o cliente**, a FPS livre (`zombieAI.ts:146-154`, 120/144/240 Hz, um por jogador).
3. **Metade de `src/shared` roda em dois runtimes** (10 harnesses Node): API do motor em módulo puro exige shim em dez arquivos.
4. **roblox-ts emite Luau sem anotações de tipo** (afeta `--!native`).

## A.1 Luau paralelo (`Actor`): NÃO FAÇA

Seis bloqueios verificáveis: (1) `querySolids` **escreve** no mundo (`g.stamp++`, `s.gridStamp`; ~300–500 chamadas/tick); (2) a passada principal é **Gauss-Seidel** (N-1 a 0, escreve in place; zumbis leem/escrevem uns aos outros; `removeSolid` no meio da passada): paralelizar muda o jogo; (3) dois orçamentos globais em ordem de índice (`losBudget` 24 raios, `shoutsLeft`); (4) `math.random` em ordem estrita de índice, sem gerador por mundo: qualquer reordenação muda todo saque; (5) 14 locais mutáveis de módulo + `scratch`/`rayScratch` + singletons de `NetWriter`; cada `Actor` receberia cópia de módulo (**não afirmado na doc**, confirmar com um `print` de identidade); (6) `SharedTable` só aceita tipos simples. Flow field medido: **47 tiles/10 655 células** (6 juntos) e **179 tiles/40 031** (6 espalhados), contra `FLOW_CELL_BUDGET = 1000`/tick. O único desenho que fecharia (Actor dono do campo E das consultas: 150 posições entram, 150 rumos+donos saem) não é testável nos harnesses Node. Separação espacial e `updateCrowd` são Jacobi mas somam ~0,3 ms de 3,5 ms: não pagam a fronteira. **Reabrir só se** `--!native` + alavancas de §3.2 falharem numa medição **no Studio**.

**`--!native`: sim, com correção.** A doc: só server-side, ajuda funções repetidas e matemática sobre tabelas (Dijkstra do flow field, `moveActor`). Passo pós-build injetando a diretiva em `out/` (molde: `tools/check-registers.mjs`); alvos `flowField.luau`, `physics.luau`, `zombieBrain.luau`. **A estimativa de `MULTIPLAYER.md` §3.3 (2–3×) é otimista**: parâmetros sem tipo desotimizam e roblox-ts apaga tipos. Medir no Script Profiler (`<native>`). Média (alta quando a horda for ao servidor, F2); esforço baixo.

## A.2 Custo de desenho com milhares de `Frame`s

O renderer está certo; o problema é o **tamanho do `LayerCollector`**. A aparência é cacheada até um descendente entrar/sair ou uma propriedade mudar; as tags do MicroProfiler mandam "minimize LayerCollector size", "reduce resizing", "reduce UIGradient/UICorner". Há **um** `GameGui` (`DisplayOrder 100`) com mundo (1.500–3.000+ Frames que mudam todo frame) e HUD (`TextScaled`, `AutomaticSize`, `UIListLayout`): o HUD seria reprocessado todo frame. **É leitura de doc, não medida** (a doc não diz se a invalidação é incremental): experimento em A.3.

**Já certo:** cache de propriedade por sprite (13 comparações), posição em pixel inteiro, pool sem `Destroy`, `ZIndexBehavior.Sibling`, `ZIndex` por camada, culling em ~22 granularidades, zero sprite sheet.

**Custos pagos sem saber:** 2.1 `TextScaled` + `UITextSizeConstraint` em todo label do kit (`skin.ts:107`; padrão certo já existe em nameplate/allyPlate/chatBubbles: `TextSize` fixo); 2.2 `AutomaticSize` em nameplates (até 24 objetos) e balões (até 42); 2.3 **light map: 105–360 Frames com `UIGradient`** (`STRIP_H = 6`: 105 a 630 px, 120 a 720p, 180 a 1080p, 240 a 1440p, 360 a 4K), cresce com a resolução; 2.4 **escritas incondicionais por frame** (`gameLoop.ts:2053`/`:2103` `darkLayer.BackgroundTransparency = 1` invalida o `GameGui` todo frame; `hud.ts:932`/`:961` `Position` todo frame): alta prioridade, trivial.

**Alavanca estrutural:** separar `Hud`/`Ui` em outro `ScreenGui` (`DisplayOrder` 101/102). Riscos: plaquetas/balões ficam entre mundo e HUD por ordem de irmão, `Root` opaco, `uiAudio` observa um ScreenGui. Alta, **só depois de medir**; maior ganho e maior risco visual. **`CanvasGroup`: não faça** (achata em textura, vira "blank texture" acima do teto).

## A.3 Medição

- **3.1 Viés no p95** (`mpHost.ts:396-398`): divide o tempo por `ran` (0–2 ticks de catch-up), então o `pz_tick_p95_ms` é p95 de **médias por heartbeat** e **subestima** a métrica que decide `SIM_HZ`; a janela inclui a replicação e exclui admissão/métricas. Correção: amostra por `step()` dentro de `Simulation.advance`, com `nowMs` injetado.
- **3.2 Breakdown por fase existe e está desligado:** `zombies.ts:96-98` (`cost = {clock, population, field, zombies, bosses, book}`), `nowMs` só atribuído em `tools/test-ai.mjs:1101`: os 6 contadores são zero no servidor vivo. Uma linha condicional a `sim.horde !== undefined` + 6 atributos `pz_cost_*`.
- **3.3** `ReplicationStats` e `CombatStats` são mantidos e nunca publicados.
- **3.4 `debug.profilebegin`:** rótulos só em arquivos server-only/client-only; shim nos harnesses para as fases internas.
- **3.5 `Stats` (sem uso original):** `UI2DDrawcallCount` (a métrica principal; a doc usa "abaixo de 1.000 draw calls" como alvo), `UI2DTriangleCount`, `RenderCPU/GPUFrameTime`, `FrameTime`, `GetMemoryUsageMbForTag` (`Gui`, `Instances`, `LuaHeap`).
- **3.6 Experimento que decide A.2:** playtest com horda cheia, MicroProfiler pausado; ler `UpdateUILayouts` (Rebuild Z-order list, Layout), `fillGuiVertices`, `Scene/UI`; repetir com `hudLayer.Visible = false` e com o HUD em outro `ScreenGui`. Só (4) derrubar = invalidação por coletor, separação vale; (3) já derrubar = só volume.
- **3.7** Leitura pelo MCP via atributos (`pz_tick_avg_ms`, `pz_tick_p95_ms`, `pz_dropped_ticks`, `pz_cost_*`; cliente via `Stats`).

## A.4 Memória e GC

- **`moveActor`:** 2 tabelas por chamada andando, 3 parado: **~300–400/tick = 18 000–24 000/s**, maior fonte do tick.
- **Snapshot:** ~134 tabelas por rodada, 20 rodadas/s (`interestPoint` do viewer construído duas vezes, closure comparadora por `classify`, `zombies: []`/`bosses: []` vazios, `directed.size()` varrendo o Map 60×/s e `sim.players()` dentro do laço de pacotes).
- **Cliente, churn 10–20× maior:** `Camera.worldToScreen` devolve tabela por sprite (**90 mil–720 mil/s**), literais de opções por chamada (~47 sítios), `Color3.Lerp` no laço (300–600/frame), `writeStrip` (até 360). Se só uma correção: o `worldToScreen`.
- **Evidência (V8, não Luau):** em `test-ai --tick`, fases de 0,004–0,04 ms mostram piores passos de 2 a 37 ms; 67 scavenges com pausas de 1,08 a 22,82 ms.
- **O pool de Frames nunca encolhe** (`hide()` só `Visible = false`, até 3 Instances por sprite): correto como pool, mas medir `Gui`; `trim()` fora de combate se só subir.
- **Já certo:** nenhum `.map/.filter/.forEach`, spread, `table.create`, `Vector2/3`, varargs ou concatenação quente em `zombieBrain/combat/replication/codec`; buffers reusados. "A simulação foi escrita com consciência de alocação. O renderer não."
- **Vazamento de conexões:** o motor nunca coleta eventos conectados; 74 `.Connect(` em `src/`, **não auditados**; único item aqui que causa **crash**.

## A.5 Streaming

`StreamingEnabled`: **não faça** (a doc exclui GUI; nosso `Workspace` não tem `Part`). Culling e LOD de IA (30/15/7,5 Hz por anel) + anéis de interesse já existem. `PreloadAsync` em uso certo (13 texturas + sons). Vigiar contagem de **Frames**, não de Parts.

## A.6 O que as medições atuais dizem

`test-ai --tick` (Node, duas execuções): 6 juntos avg 1,99/1,81 ms, p95 3,65/3,20, p99 6,26/6,80 (fases: `zombies` 1,567, `field` 0,325); 6 espalhados avg 1,88/2,14, p95 3,66/4,37, p99 6,18/8,91 (`field` 0,453, `zombies` 1,330). `test-server-sim` (com replicação, sem zumbis): avg 0,029, p95 0,067, p99 0,204 ms, 1,18 KB/s por cliente. **Nenhum é veredito de Luau:** Node/V8 com runtime shimado e `out/` nunca tocado; zero replicação, combate, histórico, DataModel; JIT/GC distorcem; jogadores parados, zero chefes (vs 150+2), hora 18,2 h (vs 22 h); o alvo de 6 ms **nunca é verificado** (só `p95 < 16.7`; CI roda `test:ai` sem `--tick`); `optional()` engole erro de módulo. Nenhum bench mede horda e rede juntas.

## A.7 Hot loops adormecidos (entram na F2)

- `combat.ts` sem broad phase: 6 varreduras lineares (`fireStun` até 450 raycasts/tiro, `updateChainsaw` O(N) sem gate, `prepareTargets` O(N) por tiro e cego a alcance, `trace` O(N) por pellet; 6 escopetas = ~4 560 `rayCircle`); `zombiesNear` existe com **zero chamadores**. Alta na F2, baixo.
- Flow field fora do orçamento: `startRebuild` faz tudo de uma vez; `field.step(1e9)` roda um Dijkstra inteiro num tick.
- `startJump` até 15 raycasts + 15 `circleBlocked`/tick fora do `LOS_BUDGET = 24`.
- `zombieRadius` varre 5 definições por chamada (~750–1 500×/tick): memoizar.
- `population.update` O(N·P) todo tick.
- **Bombas de correção em `InterestTable`:** `key = viewer * MAX_PLAYERS + target` só é livre de colisão para `target < 6` (netIds de zumbi vão a 65535) e `forget` itera só `0..MAX_PLAYERS`. Item próprio antes da F2-2D.

## A.8 Feito em 2026-09-24 (auditoria M1, M5, M6, L7)

Rótulos `pz.update` (`pz.net`, `pz.mirror`), `pz.render` (`pz.world`, `pz.light`), `pz.hud`; card de Stats (F2 → Debug, só admin, 4 Hz); **light map** (tira sem luz sem gradiente, altura por tela e nível: High 6 px / 8 px a partir de 900 px, Low 10/12; teto de 16 reescritas/quadro no Low): a 1080p andando, reescritas 49,7 → 37,5 (High) → 18,3 (Low), keypoints alocados 967 → 3,3, tiras 180 → 135/90; **Auto/High/Low** (`quality.ts`, `SettingsData.graphics`): o `QualityLevel` do motor só escala 3D; Low = mapa de luz acima + metade das partículas/decalques (320→160, 160→80); Auto com histerese (3 janelas > 22 ms → Low; 20 janelas < 18 ms → tenta High; falha em 30 s dobra a espera; 2 falhas → Low na sessão); L7 (toasts e feed por `task.delay`). **L3 não feito** (menus de `RenderStepped` a `Heartbeat` mexe em 4 suítes). Roteiro de profiling para o dono: 7 cenas (meio-dia, noite entre lâmpadas, luta com 40+ zumbis, Craft aberto, sobrevoo, celular), tags do MicroProfiler, Stats, Console F9 → Memory (Gui deve estabilizar; Instances/LuaHeap/Signals planos), A/B High × Low e Auto em celular quente.

## A.9 Faça agora / faça quando doer / não faça

**Agora:** (1) `if` antes de `darkLayer.BackgroundTransparency = 1`; (2) `worldToScreenInto(out, …)`; (3) Stats no card (**feito**); (4) `debug.profilebegin` (**feito**); (5) corrigir o p95 por tick; (6) ligar `horde.nowMs` e publicar as 6 fases; (7) `--tick` no `package.json` com o alvo real de §3.2; (7b) unificar os 6 números do LOD; (8) experimento 3.6 antes de mexer em A.2.

**Quando doer (gatilho):** `zombiesNear` em `prepareTargets/trace/fireStun` e gate no chainsaw (F2 com combate); separar HUD (3.6 confirmar); `TextScaled` → `TextSize` e sem `AutomaticSize` (`UpdateUILayouts/Layout` alto); `--!native` (horda no servidor, p95 perto de 6 ms); `moveActorInto` e memoizar `zombieRadius` (`pz_cost_zombies` dominar); `startRebuild`/`step(1e9)`/`startJump` dentro do orçamento (picos de p95); memoizar `Color3.Lerp` e opções constantes (`LuaHeap`/`GC`); `sim.players()`/`directed.size()` fora do laço (`pz_out_Bps` subir); `trim()` do pool (Gui só sobe). Feitos: `STRIP_H`, shim de `debug`.

**Não faça:** `Actor`/`task.desynchronize`; `CanvasGroup`; `ZIndexBehavior.Global`; `StreamingEnabled`; `LuaTuple` no `moveActor` (quebra 10 harnesses; scratch + `…Into(out, …)` dá o mesmo); `Vector2/3` em `shared/sim`; destruir sprites ociosos (add/remove invalida o coletor); tratar `--tick` como veredito de Luau.

## A.10 Avaliado e descartado

`--!native` no cliente (só server-side); `SharedTable` geral; `ConnectParallel` (mesmo bloqueio); paralelizar só separação/`updateCrowd`; `ScrollingFrame` (um sítio, mochila/admin); sprite sheet; `UIGradient` no HUD (4 vinhetas); `RichText`; limite de 1000 B do `UnreliableRemoteEvent` (já tratado: 900 B por parte); `p95Ms()` (1×/s); `table.create` em `flowField.acquire`; `Map.clear()` do hash; closure `lap`; `debug.setmemorycategory`; todo o 3D de "improve performance".

## A.11 Contradições com o que já escrevemos

- **C1** `--!native` otimista. **C2** a quebra por etapa de §12.2 está morta. **C3** o p95 que decide `SIM_HZ` é enviesado.
- **C4 O LOD de IA rende 19%, não 3–6×:** 150 zumbis perto 0,849 ms vs longe 0,686 ms (`--bench`). O LOD só gate o re-plano de rumo (`navDue`); timers, `perceive`, `think*`, `steer` direto, `moveActor`, `findTrap` rodam todo tick. Se o LOD for a alavanca, tem que gate mais que `navDue`, ou a ordem de §3.2 muda.
- **C5** os 6 números de LOD de `mpConfig.ts:51-57` (30/15/5–10 Hz, 800/1600) **não têm consumidor**; o real vive em `perception.ts` (30/15/7,5 Hz): mudar `AI_MID_HZ` não muda nada. **C5b** o anel `far` é quase inalcançável (`cleanup` recicla zumbi além de 1080 u, abaixo do `LOD_MID = 1600`).
- **C6** o orçamento de §3.2 (10 etapas) descreve a F2; hoje o tick roda 2, e `pz_tick_avg_ms ≈ 0,03 ms` não diz nada sobre ele.

# Parte B — Servidores, matchmaking, dados e jogadores

## B.0 Bloqueantes de lançamento

| # | Item | Bloqueante? |
|---|---|---|
| **B1** | `Players.MaxPlayers = 6` no Creator Dashboard; o código assume 6 (`MAX_PLAYERS` dimensiona interesse e rotação de snapshot) e não tem defesa se o place vier com o default | **Sim**, `MP_PHASE ≥ 1` |
| **B2** | Teste = **experiência separada**, não place na mesma experiência (DataStore é por experiência; `MULTIPLAYER.md:829` erra) | **Sim** |
| **B3** | "Enable Studio Access to API Services" **desligado** em produção | **Sim** |
| B4 | Escopo de DataStore derivado do ambiente (3 chamadas sem escopo) | Não, mas 1 linha |
| B5 | `ProjectZ_AdminLog`: chave única escrita a cada 30 s **por servidor** | Não hoje; sim se o jogo pegar |
| B6 | `Player:GetNetworkPing()` nunca chamado: rebobinagem com ping 0 | Não para solo; sim F2/F6 |
| B7 | `PolicyService.ArePaidRandomItemsRestricted` antes de pack aleatório por Robux | Sim no dia da monetização |

Ordem dentro do não-bloqueante: B5 > B6 > retry com jitter > filtro do `DisplayReason` > atributo de dia.

## B.1 Solo de verdade

**Reservado para "Play solo" + VIP do Dashboard para "com amigos", em camadas, sem dividir a comunidade** (o matchmaking filtra servidores "full, private, reserved, or shutting-down"). `MULTIPLAYER.md` §7.4/§7.5 estão corretos. `PrivateServerId` é o detector de modo: público `""`/`0`; reservado `≠ ""`/`0`; VIP `≠ ""`/UserId do dono (em Studio é `""`/`0`). `VIPServerId` deprecado.

Correções: (a) usar `TeleportAsync` (aceita array de jogadores; o guia o prescreve apesar de a referência o agrupar ambiguamente entre os deprecados); banir do código `TeleportPartyAsync`, `TeleportToPrivateServer`, `ReserveServer` sem `Async`, `Teleport` de cliente; (b) falta `ReserveServerAsync` (devolve `accessCode` antes do teleporte) para "sozinho ou com amigos", com o código em `MemoryStoreHashMap` de TTL curto, não DataStore: `server/net/teleport.ts` (F5) com os dois caminhos; (c) falta o convite nativo (`SocialService:CanSendGameInviteAsync`/`PromptGameInvite`, `GetPartyAsync` traz `ReservedServerAccessCode`), na F5; (d) **VIP não coexiste com acesso pago**, abaixo de 13 anos pode ser restringido, e mudar o preço cancela as assinaturas.

## B.2 Matchmaking

**Não construa fila; `MaxPlayers = 6` e deixe a Roblox trabalhar.** `MatchmakingService` só tem `Get/SetServerAttribute` e `InitializeServerAttributesForStudio`: publica atributos ao scoring que roda **fora** do jogo. Pesos padrão: Friends **15** (maior que a soma dos outros), Latency 3, Text Chat 3, Occupancy 2, Play History 2, Language 2, Age 1, Voice Chat 1, Device Type 0; Occupancy já favorece o 2º jogador entrar num servidor com gente.

Único atributo útil: **`WorldDay`** numérico a cada virada de dia, para não jogar um novato num dia 40 (públicos começam no dia 1; S(k) escala com o dia). Média, pós-F5; as páginas de configuração do Creator Hub deram **404**: confirmar no Hub. **B1:** `MaxPlayers` é somente leitura em script; propor asserção no boot do host (`> MAX_PLAYERS` → erro visível). **Descartados:** `MemoryStoreQueue` (não há partida), `SocialService` como matchmaking (aprovado como convite), lista de servidores própria.

## B.3 Save e concorrência

**A trava `UpdateAsync` + GUID está certa e acima da média; MemoryStore não entra nela.** Conforme o guia `player-data-purchasing`: trava escrita atomicamente no `UpdateAsync` que lê, GUID conferido antes de cada escrita, tomada só após expirar (`LOCK_STALE = 300`, refresh 150), erro de leitura → read-only (nunca sobrescreve), salvar em paralelo no `BindToClose` (25 s de 30), salvar e liberar ao sair, fila por chave. **Ajustes (nenhum bloqueante):** (1) **retry sem jitter** (`[1, 2, 4]`, 4 tentativas; a doc pede 5, base 2 s, teto 32 s, jitter aleatório): baixa-média; (2) **autosave 60 s vs 180 s** da doc (escolha defensável pela folga, registrar como exceção) com laço global de **pulso único**: somar `math.random() * AUTOSAVE_INTERVAL` inicial (uma linha); (3) a trava mora no **valor** (`StoredDoc {data, lock}`), não nos metadados: dividem os 4.194.304 chars e toda renovação reescreve o save inteiro; irrelevante hoje, vira custo contra **4 MB/min por chave** se o save crescer: comentar o gatilho.

**Limites com 6 jogadores:** leitura/escrita/remoção `60 + jogadores × 40` = **300/min** por servidor; listagem `5 + jogadores × 2` = 17; por experiência leitura `300 + CCU × 40`, escrita `300 + CCU × 20`; por chave 25 MB/min lê, 4 MB/min escreve; valor ≤ 4.194.304 chars. Consumo (6 autosaves/min, entrada, saída, 2/min de log) ≈ 26/min no pior caso realista: **folga > 10×**. `AUTOSAVE_MIN_BUDGET = 4` fica. `MAX_STORED_LENGTH = 3900000` é alarme, não limite: um save no teto gasta a cota de escrita do minuto.

**MemoryStore entra em três coisas:** `ReservedServerAccessCode` por sessão (`MemoryStoreHashMap`); lista de servidores por faixa de dia (`MemoryStoreSortedMap`); log de admin. Não serve para a trava (TTL máx. 45 dias, é efêmero). Cotas: memória `64 KB + 1,2 KB × CCU`; requisições `1.000 + 120 × CCU`/min; 1 M itens/100 MB por estrutura; com CCU baixo não cabe estado de mundo.

**B5 (chave quente do log):** todo servidor reescreve `recent` (até 300 entradas) a cada 30 s e no `BindToClose`; 20 servidores = 40 escritas/min numa chave, contra 4 MB/min e disputa de `UpdateAsync`. Opções: (1) `"recent:" .. data UTC` (uma linha, **recomendada antes do lançamento**; o painel lê as 2 últimas); (2) por `JOB_ID` (precisa de `ListKeysAsync`, cota baixa); (3) `MemoryStoreSortedMap` (perde histórico além do TTL).

**Descartados:** `OrderedDataStore` (recordes são pessoais), versionamento (a doc guarda versões por **30 dias**, de graça), `MessagingService` (nada a coordenar; as páginas lidas **não publicam limites**), `BatchGetAsync`.

## B.4 Separar teste de produção

**O plano da F5 tem um erro que custa o save de todo mundo:** "place de testes" na mesma experiência escreve nos mesmos DataStores ("data stores are consistent per game"). O padrão oficial é **experiência separada**, com Studio Access ligado só nela (B2, B3). **B4, defesa em profundidade:** `GetDataStore(name, scope)` (default `"global"`) isola a chave; derivar o escopo de uma allowlist de `game.PlaceId` (melhor que `IsStudio()`, que não protege um dev publicado): `STORE_SCOPE = PlaceId == PROD ? "global" : "dev"`. **Regra inquebrável: produção sempre em `"global"`; mudar o escopo de um save existente o torna invisível.** `IsStudio()` está certo onde está (só mensagem/UX) e o `JOB_ID` sintético em Studio também.

## B.5 Jogadores

- **`Players.BanAsync`: certo e acima da média** (todos os campos: `UserIds`, `Duration`, `DisplayReason`, `PrivateReason`, `ApplyToUniverse`, `ExcludeAltAccounts`; `UnbanAsync` e `GetBanHistoryAsync` nativos). Ressalvas: o `DisplayReason` passa por `TextService:FilterStringAsync` e a doc **não pede isso** (um motivo legítimo pode virar hashtags; baixa, mas erro real; `PrivateReason` corretamente sem filtro); o `Kick` de garantia após 1 s é redundante e inofensivo; a doc **não publica limites** (máx. de `UserIds`, tamanho de motivo, duração permanente): não afirmar.
- **`PolicyService`:** não usado; ok hoje (na época a loja era 100% moeda interna, sem `MarketplaceService`), **dívida na monetização (B7)**: pack aleatório por Robux exige checar `ArePaidRandomItemsRestricted`. A página lida só documenta esse campo e `IsEligibleToPurchaseCommerceProduct`; `AllowedExternalLinkReferences`, `IsSubjectToChinaPolicies`, `IsPaidItemTradingAllowed` **não aparecem**. Chat coberto pelo `TextChatService`; sem links externos.
- **`UserService`:** descartado.
- **B6 `GetNetworkPing()`:** `combat.setPing(slot, seconds)` existe (clampa em 1 s) e o host **nunca chama**: a rebobinagem de 300 ms (§14.1) roda com ping 0. Não é redundante com o RTT próprio de `clockSync.ts` (relógio suavizado, α=0.1): `GetNetworkPing()` é a medida do motor, melhor como teto de rebobinagem; usar os dois. Alta na F2/F6.

## B.6 Open Cloud

**Automatizar duas coisas, deixar três.** (Na época nada em `tools/` falava com a Roblox.) **Vale:** (1) **publicar o place** (`universe-places:write`, maior retorno); (2) **Luau Execution** (`universe.place.luau-execution-session:write`; **5 min por tarefa, 10 concorrentes por place**), que faz de `studio-smoke.luau` um teste de CI (servidor sobe, DataStore responde, `MAX_PLAYERS` bate com `Players.MaxPlayers`, mundo cumpre `validate:world`; teleporte real continua fora); (3) `assets:write` sob demanda. **Não vale:** DataStore por Open Cloud (read para depurar; write desligado) porque **não respeita a trava de sessão**: escrita com jogador online é sobrescrita pelo `flush` ou vence a trava e leva a `lockLost`; **só escrever com o jogador offline e ler `lock` antes**; bans por Open Cloud (duplica o painel auditado); Messaging. **Open Cloud não muda configurações da experiência:** B1, B2, B3 e "habilitar servidores privados" são manuais no Creator Hub.

## B.7 Lacunas declaradas

Limites de `MessagingService`; campos completos de `GetPolicyInfoForPlayerAsync`; limites de `BanAsync`; `DataStoreOptions.AllScopes`/`AutomaticRetry` (não documentados na página lida); status real de `TeleportAsync` (guia × referência; recomenda-se o guia); páginas de matchmaking do Creator Hub (404).

---

## Como isso se conecta

- **`docs/MULTIPLAYER.md`:** as pesquisas corrigem §3.2 (tick de 10 etapas que só existe na F2; p95 enviesado; LOD de 19%), §3.3 (`--!native` otimista), §12.2 (quebra por etapa morta), §7.4/§7.5 (falta `ReserveServerAsync` e convite), `:829` (experiência, não place), `:535` (lista de servidores via `MemoryStoreSortedMap`), §14.1 (rebobinagem sem ping).
- **`CLAUDE.md`:** "nomes que continuam ProjectZ" e o escopo `global` de B4 são a mesma regra (escopo/nome novo = save invisível). O `cloud -- erase` (jogador fora do jogo, 1 min de espera) bate com a conclusão de Open Cloud × trava (B.6). As suítes `light`, `pool`, `zombie-motion`, `server-sim`, `replication` sustentam A.2/A.4/A.8; "CI primeiro" combina com A.6 (Node não é veredito de Luau; Studio/MicroProfiler ficam no PC do dono).
- **Desatualizações [inferência, pelo CLAUDE.md]:** já existem `match` (ReserveServerAsync, TeleportAsync, MatchmakingService falso), `serverlist` (MemoryStore `ProjectZ_Servers`), `publish`/`restart-servers` por Open Cloud, `ProcessReceipt` com 9 produtos de Robux e stores novos (`ProjectZ_Titles`, `_Worlds`, `_PrivateTowns`). Isso contradiz afirmações datadas dos originais ("nada em `tools/` usa Open Cloud", "loja 100% moeda interna", "MemoryStore não aparece em `src/`"): reler B7 e B.6 contra o código atual.
- **Dependências internas:** A.3 (p95, `nowMs`) condiciona A.1 (`--!native`, `SIM_HZ`) e A.7 (combate na F2); B6 condiciona a rebobinagem; B1–B3 são manuais.

## Recomendações

Minhas; [inferência] salvo indicação.

1. **Fechar B1–B3 como checklist de publicação e pôr a asserção `MaxPlayers > MAX_PLAYERS` no boot.** São os únicos "Sim" da auditoria e falham em silêncio (B2/B3 apagam saves). [inferência: a pesquisa não diz se já foram feitos.]
2. **Aplicar B4 (allowlist de `PlaceId`, produção sempre `"global"`) e estendê-lo aos stores mais novos** (`Titles`, `Worlds`, `PrivateTowns`, `Servers`), que a auditoria não viu: uma linha por chamada contra o erro mais caro.
3. **Particionar o `AdminLog` por dia UTC (B5, opção 1) antes do lançamento:** uma linha, e hoje todos os servidores disputam uma chave.
4. **Consertar a medição antes de decidir desempenho:** p95 por tick, `horde.nowMs` + `pz_cost_*`, `--tick` com o alvo real. A métrica que decide `SIM_HZ` está enviesada (C2/C3); sem isso `--!native`, LOD e `moveActorInto` são escolhidos às cegas.
5. **Fazer as duas correções do cliente de alta prioridade e baixo risco** (o `if` do `darkLayer` e `worldToScreenInto`, maior fonte de churn); `test:pool` e `test:light` guardam a regressão.
6. **Rodar o experimento 3.6 antes de separar o HUD ou trocar `TextScaled`/`AutomaticSize`:** a invalidação por coletor é leitura de doc, e é a mudança de maior risco visual.
7. **Não tocar em Luau paralelo; `--!native` só com a horda no servidor e medindo `<native>`:** seis bloqueios mecânicos e ganho dependente de tipos que o roblox-ts apaga.
8. **Antes de ligar o combate no servidor (F2), tratar juntos:** `zombiesNear`, gate do chainsaw, `GetNetworkPing` → `setPing` e a colisão de `InterestTable.key` (esta é de correção, silenciosa).
9. **Reavaliar B7 contra a loja atual de Robux:** se algum dos 9 produtos for aleatório, checar `PolicyService`; se forem trajes determinísticos, registrar por escrito que não se aplica. [inferência: o CLAUDE.md cita os produtos, não diz se há sorteio.]
10. **Auditar o ciclo de vida das 74 conexões e medir o pool de Frames** (`Gui`, `Signals` no card): vazamento de conexão é o único item que causa crash.
