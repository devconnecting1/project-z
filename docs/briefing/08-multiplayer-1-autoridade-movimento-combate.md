# 08 — Multiplayer (1): autoridade, movimento e combate

Resumo de `docs/MULTIPLAYER.md`, linhas 1–359 (§0 a §3.5; ~115 KB). Marcas: **[Impl.]** = o texto mostra que está no código (testes citados); **[Plano]** = estimativa/proposta; **[inferência]** = leitura minha.

## 1. Status e escopo

- Em 2026-09-24: "implementado em boa parte". F0–F3 e quase toda a F4 no jogo (`MP_PHASE` = `WORLD_SERVER_PHASE` = 2: o servidor simula jogadores, horda, relógio, combate, itens, mochila, vida e morte); da F5, Play solo e oferta de cidade nova (§7.4, `server/match/*`, MP-25). **Ainda não:** Espectar (D11), canal `Self` (a carteira empurrada o substitui), convidar amigos para a cidade própria, cidade persistente do servidor privado (§7.5).
- Escopo: de "cada cliente simula o próprio mundo" para **mundo compartilhado com simulação autoritativa, até 6 jogadores, co-op sem PvP**. Regra: solo continua exatamente como hoje; grupo acrescenta sem tirar. Estimativa original ~22–28 agente-dias, F0–F6.

## 2. Decisões D1–D13

| # | Decisão | Por quê |
|---|---|---|
| D1 | Servidor simula tudo (jogadores, zumbis, chefes, relógio, ondas, itens, portas, construções, combate, XP, inventário, moedas); cliente envia inputs/intenções e só desenha. | Máximo no servidor contra trapaça; sem Humanoid (`CharacterAutoLoads = false`) o corpo já é dado. |
| D2 | Movimento por inputs (direção, mira, botões; nunca posição); servidor roda o `moveActor` compartilhado; cliente prevê e reconcilia. | Speedhack/teleporte/noclip impossíveis por construção; sensação instantânea. |
| D3 | Sem tick único de 30 Hz: cliente desenha no FPS do Roblox; servidor simula a **60 Hz**; IA com LOD (30/15/5–10 Hz). | Resposta não pode depender do hardware; `SPEED_SCALE = 30` não muda (já usa `dt`). ~3 ms/tick médio, p95 ≤ 6 ms (6 jogadores, 150 zumbis); senão `SIM_HZ` = 30 sem mudar protocolo. |
| D4 | Snapshots 20 Hz (anel próximo) e 10 Hz (médio) em `UnreliableRemoteEvent`, `buffer` ≤ 900 B; o que não pode se perder vai em `RemoteEvent`. | Pior caso ~23 KB/s por cliente (alavanca: médio a 5 Hz → ~20 KB/s); típico 7–8 KB/s. |
| D5 | Combate no servidor, **dispersão secreta**; hitscan rebobina zumbis até **300 ms** (**350 ms** no anel médio); melee **não** rebobina: +12 a +24 u de alcance e ±6° de arco. | Sem PvP, rebobinar só favorece o jogador; dispersão secreta elimina "no-spread". |
| D6 | Flow field multi-fonte (Dijkstra de Dial em todos os jogadores em pé, tiles de 512 u; cada célula guarda o jogador que a alcançou = alvo); ≤ 2 ms/tick. | Custo cresce com a área, não com os jogadores. |
| D7 | População por aglomerado (≤ 1500 u): **S(k) = 1 + 0,5·(k − 1)**; teto 150 zumbis + 2 chefes. | Solo idêntico; grupo enfrenta mais, mas menos que k vezes. |
| D8 | Interesse com visibilidade: sem zumbi no escuro fora de luz, sem interior de prédio coberto, sem conteúdo de loot. | Anti-wallhack e banda. |
| D9 | Dia do mundo × dia da vida; relógio e ondas do servidor; `save.day` = dias sobrevividos na vida; servidor novo herda o dia de quem entra primeiro. | Recorde e moedas seguem por jogador. |
| D10 | Sem relatórios de progresso: o servidor gera XP, itens, dias, chefes; save v3. | Remove a maior superfície de trapaça (`SaveRequest`). |
| D11 | Derrubado (30 s) → reviver (E por 4 s a ≤ 70 u) → morto → Rebirth pago, New game ou Espectar; sem aliado em pé a espera é pulada; sair derrubado = morte. | Anti-"combat log". Espectar **[Plano]**. |
| D12 | Play solo: `ReserveServerAsync` + `TeleportAsync` com `ReservedServerAccessCode`, só do lobby; jogador novo em mundo público de dia alto recebe a oferta (P0-1). Studio: servidor recusa e a tela explica. **[Impl.]** MP-25. | TeleportService não roda em playtest. |
| D13 | Anti-cheat proporcional: corrigir em silêncio → evidências no painel → kick automático só para flood inequívoco → ban só humano. | Falso positivo nunca bane. |

**Frequências (§0.1):** render sem limite do jogo (tudo com `dt`); predição 60 Hz fixo; `Input` 60/s com 3 comandos (novo + 2); simulação 60 Hz (`TICK_DT = 1/60`, 1 tick por heartbeat, até 2); IA 30 Hz ≤ 800 u, 15 Hz até 1600 u, 5–10 Hz além (o `moveActor` integrado roda todo tick); flow field 5–10 Hz; `Snap` 20 Hz próximo (a cada 3 ticks) e 10 Hz médio.

## 3. Ponto de partida (§1) e APIs (§1.1)

- Antes: o cliente simulava tudo (`GameLoop.update`); o servidor só validava save/moedas/loja e aceitava relatórios limitados por créditos (`applyProgressLimits`). Mapa de `generateTown(TOWN_SEED = 7331)` (~1,9 mil sólidos, grade 512 u), gerado igual nos dois lados, só deltas trafegam; **desde MP-26 a semente é do servidor** (`pz_world_seed`, confirmada em `InitBegin`/`WorldReset`). Ids dinâmicos só do servidor, faixa ≥ 1 000 000.
- `moveActor` (círculo × AABB, subpassos ≤ raio/2, trava 400 u) já é puro: núcleo da predição e da autoridade. FlowField antigo: 80×80 células de 32 u centrado num jogador, refeito a cada 0,4 s; separação O(n²) (11 mil pares com 150) → hash.
- Pausa/mochila congelavam o mundo → agora só se **todos** estão em menu (§7.6). Pente voltava cheio num mundo novo → ao sair volta à reserva (§6.1). Dia = 387 s + noite 218 s = 605 s (`TIME_SPEED` 0,042 h/s; dia ×0,8, noite ×1,2). Solo: 40 comuns + 4 especiais; ondas 19h/22h/1h de até 30/30/50. Save já tinha trava de sessão, autosave 60 s, `BindToClose` 25 s (limite 30 s).
- **Limites do Roblox que moldam o desenho:** `UnreliableRemoteEvent` > 1000 B é descartado (após codificar; nosso teto cru 900 B); ~500 req/s por cliente (usamos ~60 + ≤ 20 reliable); banda sem número oficial (comunidade ~50 KB/s; alvo nosso ≤ 20 KB/s, a medir na F2); `buffer` é copiado. Teleporte: `ReservedServerAccessCode` exclusivo com `ShouldReserveServer`/`ServerInstanceId`, só no servidor, com retentativa/`TeleportInitFailed`, nunca confiar em `TeleportData`; nada roda no Studio. `SetServerAttribute` (≤ 50 caracteres, não persistente) para `WorldDay`/`Survivors`. MemoryStore: cota 1000 + 120 × usuários/min, `GetRangeAsync` ≤ 200; lista Servers ≤ 104 + 12 × jogadores/min. `MaxPlayers` só no dashboard (6). Heartbeat ≤ 60 FPS. Latência típica 100–300 ms; simular 50–150 ms por sentido no Studio ("Server & Clients" 1–8). `--!native` opcional para `server/sim/*`.

## 4. Autoridade (§2.1, §2.5)

- **Servidor:** posição/velocidade, HP, fome, buffs, i-frames, knockback; arma, pente, cadência, recuo, dispersão; todo acerto e dano; zumbis, chefes, relógio, ondas; itens, loot, portas, fogueiras, construções; crafting/construção; inventário, XP, skills, conquistas; moedas, loja, Rebirth; derrubado/morte.
- **Cliente (não afeta outros nem economia):** câmera (admin só visual, limitado pelo interesse), UI/preferências (`readSettings`), mira (input humano; servidor limita cadência, dispersão, alcance), cosméticos previstos, partículas, luz, interpolação, predição própria (sempre sobrescrita), pré-visualização de construção (revalidada), tutorial.
- Ações discretas (trocar arma, usar, craftar, colocar) levam `atSeq` e são aplicadas **ao processar aquele comando**: "troquei e atirei" nunca vira "atirei com a velha".

## 5. Movimento (§2.2) **[Impl.]**

**Por que input e não posição validada:** validar posição exige tolerância que o trapaceiro explora (+20–30%) e raycast por deslocamento; com input o servidor consome no máx. 1 comando por tick com a velocidade dele (`recalcMoveSpeed`). Custo 6 × 60 = 360 `moveActor`/s. Lag switch: o personagem fica parado e da rajada só os 4 comandos mais novos valem.

**Comando (8 B, quantizado antes de prever):** `seq u16` (módulo 65 536), `moveAng u8` (256 passos de 1,406°; 45° = 32), `moveMag u8`, `aim u16` (0,0055°; 0,1 u a 1200 u), `held u8` (ataque, E, mira do sniper, E para vidro), `edges u8` (2 bits cada: toques de ataque, solturas, toques de E, recarregar). **Pacote `Input` (28 B, Unreliable, 60/s):** cabeçalho 4 B (`count`, `viewTick u16`, `viewFrac u8` = snapshot que o cliente desenhava) + 3 comandos (50 ms de redundância).
- **Um pacote por comando, não por quadro:** com um por quadro, a 15 FPS 0 de 270 toques chegavam e a 20 FPS 21 de 360 se perdiam; agora a rede é a mesma em qualquer FPS (~1/8 do limite). **`edges` vão no comando mais novo do quadro** (sem garantia de ordem, um comando velho poderia ser pulado para sempre; `test-input-buffer.mjs` exige 100%, uma vez só).

**Buffer no servidor:** fila ordenada por `seq`, alvo **2** comandos (33 ms), máx. **4** (67 ms), 1 comando por tick.
- **Fila vazia = o tick espera** (jogador parado, `edges = 0`, sem gastar `seq` nem mover `ackSeq`). Preencher gastando `seq` fazia o comando real chegar "atrasado" e ser descartado, travando (1 quadro em 20 com 150 ms: 204 comandos reais perdidos em 19 s; com espera: 0, pior parada 9 ticks). Coast moveria duas vezes.
- `viewTick` é o do **comando consumido** (anel de 32 por `seq`); o servidor mede `viewWait`. `seq ≤ lastSeq` = `late` (2ª/3ª cópias); buraco → consome o mais novo; fora de ordem → insere.
- **Fila > 4:** descarta os mais antigos (`inputOverflow`); lag switch rende ≤ 4 ticks de movimento; os **toques** não se perdem (`carryEdges` passa aos que ficaram; `lastSeq` assume o do descartado: 1075/1080 vs 161 perdidos antes).
- **Teto acompanha a dívida de ticks do servidor** (`grace`, ≤ `INPUT_GRACE_MAX` = 17): 0 esperas e 0 perdidos no caso 5 (antes 165 perdidos). **Só dívida que está sendo paga** (dee095a): abaixo de 30 Hz a dívida nunca é paga e deixaria a fila funda (352 ms input→sim a 25 Hz vs 80 ms). **Não resolvido:** 3 s a 60 fps alternados com 3 s a 28 fps (caso 14) ficam como o teto fixo (46 ms; 33 comandos perdidos).
- **Stall:** o cliente descarta o **tempo** além de 4 comandos, não os números (`dropBacklog`). **Nova corrida:** Leave+Enter, `ServerPlayer` novo, numeração contínua; exceção MP-22: reconstrói no lugar. **Re-ancoragem só para a frente:** 15 ticks (`RESYNC_IDLE_TICKS`, ~250 ms) de fila vazia re-ancoram a janela ±64 e contam `resync`; nunca para trás (cópia velha seria re-simulada).
- **Dilatação:** `bufDepth` no snapshot; o cliente ajusta ±2% (58,8–61,2 Hz) para manter a fila em ~2. **Taxa:** token bucket 120 pacotes/s (rajada 40); flood sustentado → kick (§8.2).

O protocolo não tem posição nem `dt`: andar mais exigiria o servidor consumir mais de 1 comando por tick, o que nunca ocorre.

**Reconciliação:** a 60 Hz o cliente quantiza o comando, envia, roda `stepPlayer` (`shared/sim/playerMove.ts`) e guarda o estado por `seq`. No snapshot (`ackSeq`): se o erro > **0,01 u**, reaplica os comandos pendentes a partir do estado do servidor e joga a diferença em `offsetVisual` (decai `exp(-dt/0,1)`, ~100 ms); > **64 u** = snap. Desenho: interpolação + `offsetVisual` + extrapolação de render de até 1 tick. Divergências esperadas: knockback, porta/construção alheia (≤ 1 RTT), ácido/buffs, ordem do `querySolids` (nunca, com grade idêntica; autoteste §12).

## 6. Combate (§2.3) **[Impl.]**

**Hitscan:** o cliente mostra clarão, tranco, som e traçante com dispersão cosmética. O servidor consome o mesmo comando, checa arma/pente/`fireCd`/recarga/derrubado, sorteia a dispersão (RNG próprio, nunca enviada; igual a `fireGun`/`spreadRoll`) e traça: sólidos **no presente**, zumbis e chefes **rebobinados** para `viewTick + viewFrac` pelo anel de histórico; dano e knockback aplicam-se ao zumbi no presente. `ShotResult` vai a todos no interesse; o atirador troca o impacto previsto pelo real.

**Anel médio:** o corpo é desenhado 3 ticks mais atrás (`midViewExtraTicks`) e rebobinado até **+50 ms** (`MID_REWIND_EXTRA_S`), com rampa de ~1 s na troca de anel que o servidor segue por par (jogador, `netId`) a partir do que **enviou** (`ActorInterest.noteSent`). Resultado: pior desvio 9,00 → 0,03 u (`test:replication` a2); com alvo a 450 u/s, 99,3% dos tiros honestos registram contra 7,3% (`test:combat` c'').

| Parâmetro | Valor | Motivo |
|---|---|---|
| Histórico | Anel de **24 ticks (400 ms)** de x, y (zumbis, chefes, segmentos da centopeia) | Cobre o teto com folga |
| Rebobinagem máx. | **300 ms** (18 ticks); **350 ms** (21) no anel médio | Latência típica 100–300 ms + 100 ms de interpolação |
| Teto por jogador | `min(300 ms, RTT + atrasoInterp + 2 ticks)` + `viewWait` (`rewindCapS`) | É o RTT **inteiro** (RTT/2 cortava clientes honestos a 150 ms); impede declarar vista velha de propósito |
| RTT filtrado | 1ª amostra crua; queda anda 50%, alta só 10% (`PING_FALL`/`PING_RISE`) | Estrangular o link por 1 s move o teto um décimo |
| Continuidade da vista | ±3 ticks (`VIEW_CONTINUITY_TICKS`) do deslocamento médio; se as janelas não se encontram, **o teto vence** | Vista que "pula" para acertar é trazida de volta: cliente honesto 0/150 cortado; pulando 6 ticks 150/150 e acerta 46,7% vs 99,3% |
| Sem PvP | — | Rebobinar só ajuda quem atira |

- **Limites medidos (dee095a, N5):** o filtro assenta **abaixo** do ping sob jitter (7 ms a ±20 ms, 19 ms a ±50 ms; ~9,5 s) e supõe buffer de 100 ms. 150 ms ±20: 0/360 cortados; ±50 com buffer padrão: 34/360; buffer 150 ms (celular): 360/360; engasgo do Studio a cada 3 s: 60/360. Mesmo cortado, o tiro registra (98,9–100%). Por isso `rewindClamped` é evidência de nível 1 (MP-16), nunca ação. **Em aberto (dono):** alargar o teto ao buffer real e/ou folga pós-engasgo — afrouxam a defesa contra vista velha. Ping guardado por UserId enquanto `life.ts` guarda o corpo (+ `KEEP_AFTER_LEAVE_S` 5 min).
- **Melee:** varredura a cada tick com a mira do comando, contra zumbis **no presente** (no contato a posição do servidor decide a mordida; misturar tempos criaria "matei, mas ele me mordeu antes"). Compensação: alcance **+12 a +24 u** (`meleeMargin` = andador de 90 u/s × (RTT filtrado + espera-alvo 2 ticks + interpolação)) e **±6°**. A 140 ms de RTT o corpo é desenhado ~225 ms velho (20 u). `fireCd`, hitstop 5/30 s e 2 alvos por golpe no servidor.
- **Projéteis** (flecha, fogo, choque, agulha, cuspe) simulados no servidor; `ProjSpawn` + animação local; fim por evento; flecha própria funde em 100 ms. **Dano em jogadores:** `damageToPlayer` (i-frames 1,5 s, armadura). **Mordida justa** (flag opcional): só vale se o zumbi está a ≤ contato + 24 u onde a vítima o via (teto 150 ms, mesma continuidade).
- **Sem fogo amigo:** tiros, golpes, fogo, choque atravessam aliados; torretas nunca miram jogadores. **Exceção proposta:** a explosão do exploder fere todos no raio (P3); em "Questões abertas".

## 7. Loop do servidor (§3.1–3.2)

- **Tick [Impl.]:** 60 Hz fixo no `Heartbeat`, 1 por heartbeat, até 2; o resto é **dívida** paga depois, até `MAX_BACKLOG_S` = **250 ms** (acima: descartada, `pz_dropped_ticks`; dívida em `pz_backlog_ms`). Regra em `server/sim/heartbeat.ts`. Por quê: cada cliente desenha a horda um atraso fixo atrás; tick descartado é buraco nessa linha (com Studio: 23,7% dos quadros de zumbi extrapolados/parados → 1,0%). Não cobre engasgo > 250 ms. `restartWorld` (MP-22) perdoa a dívida. `SIM_HZ` (`shared/net/mpConfig.ts`, no `WorldInit`): 60; se p95 > 6 ms, 30 sem mudar o layout.
- **Ordem:** (1) entrada: 1 comando por jogador → `stepPlayer` → arma → intenções com `atSeq`; (2) mundo: relógio/ondas → população → flow field → zumbis → chefes → projéteis → torretas → fogueiras/loot → itens → sangramento/reviver; (3) histórico; (4) replicação a cada 3 ticks; (5) métricas/anti-cheat.
- **CPU [Plano]** (6 jogadores, noite, 150 zumbis; a validar na F2 com `os.clock()`): jogadores 0,1 ms; combate 0,3 (pico 1,0); movimento de 150 zumbis 0,8 (~5 µs cada); IA com LOD 1,0; separação por hash 0,3; flow field ≤ 2,0 no recálculo (0,3 amortizado); chefes/spawner/itens 0,3; histórico 0,05; replicação 1,0 (0,33 amortizado); anti-cheat 0,05. **Total ~3,5 ms médio / ~6 ms p95** (meta p95 ≤ 6, média ≤ 3 ≈ 18% de um núcleo). Se estourar, na ordem: `SIM_HZ` 30 → LOD mais agressivo → teto 120 zumbis → `--!native` → flow field em Actor.

## 8. IA e população (§3.3–3.5)

- **Flow field [Plano; sem "Implementado" no texto]:** tiles de **512 u** (16×16 de 32 u, `TOWN.GRID_CELL`), ativo a ≤ 1280 u de um jogador em pé; camada estática rasterizada uma vez, dinâmica só nos tiles sujos. Dial multi-fonte (10 ortogonal, 14 diagonal, +60 construção "macia"); semente: todo jogador em pé (0); **derrubado com 200** (+20 células; preferido só se não há outro); lobby, morto, espectando e proteção de spawn não são fontes. Cada célula guarda `dist` e `owner` (= alvo; `targetOf`). Perseguição direta (linha livre) < 72 u → **< 200 u**. Orçamento **2 ms/tick**, double-buffered. Rebuild: solo ~6,4–9 mil células, 0,15–0,2 s (5–7 Hz); 6 juntos 12–15 mil, 4–5 Hz; 6 espalhados (pior) 46–55 mil, ~1,3 Hz interpretado, ~4 Hz nativo (degrada só em caminho mais velho). Coleira, ruído (anéis de **todos**, IA-02), cuspidor, pulo e investida usam `targetOf`; desconfiado com lugar lembrado a ≤ 400 u vai pelo campo (IA-03).
- **Separação e LOD:** hash de **64 u** (também para interesse, fechar porta e armadilhas). Decisão a cada 2 ticks (≤ 800 u), 4 (800–1600 u), 6–12 (> 1600 u, sem ruído nem alpha), escalonada por `zombieId % N`. **Sentidos [Impl.]** (`perception.ts`): olhar a 10/5/2 Hz (próximo/médio/longe), ≤ 24 raios/tick, fase derivada do id; toque (64 u) todo tick; ruídos a < 100 u se fundem (rajada = 1).
- **Aglomerados** a cada 1 s (union-find ≤ 6, em pé, ≤ 1500 u). S(k) = 1; 1,5; 2; 2,5; 3; 3,5 → comuns 40/60/80/100/120/140; especiais 4 + k − 1 (4–9). Teto rígido 150 + 2 chefes. Ambiente `pop.ambient × S(k)`; ondas às 18h enchem filas por aglomerado (`pop.waveN × S(k)`), consumidas às 19h/22h/1h (1 a cada 2/30 s); itens `ITEM_NUMBER × S(k)`; chefe nasce com jogador a ≤ 900 u da âncora (`day ≥ nextDay`), HP `10 000 × S(k_perto)`, máx. 2; dificuldade usa o dia do mundo.
- **Spawn:** anel de **720–1080 u**, nunca a < 720 u de **nenhum** jogador nem em luz/cone à noite; comum some a > 1080 u de todos.
- **Realocação = despawn + spawn (netId novo, histórico de rebobinagem esquecido), de preferência fora da tela** (`SPAWN_VIEW_HALF_W/H` 1000 × 580 u, 12 tentativas, alfa da luz de lá). Origem: relato do dono (2026-09-24) de inimigos "teleportados" a 10 000–43 000 u/s; `test:zombie-motion` (h): 126 quadros assim → 0. Zumbi **novo** continua nascendo onde o anel o põe: empurrá-lo para fora da tela atrasava as noites (`test:waves` 5: 13,0 → 24,5 s).
- **Por que S sublinear:** k jogadores valem mais que k vezes um (controle, foco, reviver); grupo de 6 enfrenta 3,5× o solo; o isolado enfrenta "exatamente o solo".

## Como isso se conecta

- Continua em §3.6 (XP: assistência 60%, chefe, dia sobrevivido), **§4** (codec, anéis 800/1500/1650 u, banda), **§5** (buffer de interpolação ~130–160 ms, predição), **§6** (save v3+), **§7** (derrubado/reviver, Play solo, pausa), **§8** (janela ±64 de `seq`, anti-spam), **§10** (admin; `rewindClamped`), **§11–12** (fases e testes).
- Testes do `CLAUDE.md` que sustentam os números: `net`, `server-sim`, `replication`, `predict`, `input`, `combat`, `ai`, `zombie-motion`, `body`, `waves`, `reset`, `seed`. Regras em `docs/DESIGN_RULES.md` (IA-01..06, MP-16/21/22/25/26); pendências em `docs/ROADMAP.md`.

## Recomendações

1. **Medir CPU no servidor publicado.** A tabela de §3.2 é estimativa e os testes Node usam shims de Luau; só o servidor real dá o `os.clock()` por etapa que decide `SIM_HZ` 60 vs 30. Fechar também a pequena incoerência "média ≤ 3 ms" vs total ~3,5 ms **[inferência: provavelmente arredondamento]**.
2. **Definir o rateio do teto de 150 zumbis.** O texto diz que o jogador isolado enfrenta "exatamente o solo", mas 6 isolados somam 6 × 44 = 264 > 150 **[inferência]**; falta regra e teste de 6 jogadores espalhados.
3. **Decidir o teto de rebobinagem para jitter alto/celular** (em aberto). Buffer de 150 ms corta 360/360 tiros (ainda registram, 1–2 ticks de desvio); coletar `rewindClamped` por plataforma em produção antes de afrouxar uma defesa anti-vista-velha.
4. **Validar rede em condições reais.** Os números vêm de links sintéticos; falta matriz medida (WAN, celular, 15–30 FPS) para `Input`, dívida de ticks e rebobinagem, usando a simulação de rede do Studio.
5. **Alarmes em produção** para `pz_dropped_ticks`, `pz_backlog_ms`, `inputOverflow`, `resync` e `droppedParts`. O caso 14 (60/28 fps alternados) é limitação conhecida; sem alerta, só o jogador a revela.
6. **Medir o overhead real do `buffer` nos remotes.** Folga de 103 B no pior caso (897 B de 1000) e 1337/2400 snapshots já em 2 partes; subir `SNAP_MAX_BYTES` para ~970 B aguarda essa medida.
7. **Fechar as decisões "propostas":** explosão do exploder ferindo aliados e "mordida justa" por flag; a mordida é julgada no teto de 150 ms que quase todo cliente excede, então precisa de teste de percepção.
8. **Gatilho objetivo para o flow field no pior caso** (~1,3 Hz interpretado, ~55 mil células): `--!native`/Actor só entram "por último"; definir a medida que os ativa.
9. **Separar norma de histórico no documento** **[inferência]**: regras vigentes estão misturadas a narrativas de revisão (hashes, números de teste) e só D12 e o cabeçalho dizem "Implementado"; marcar o status por seção e mover o histórico para changelog.
