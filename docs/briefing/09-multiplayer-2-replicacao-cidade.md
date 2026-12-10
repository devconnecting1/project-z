# 09 — Multiplayer (2): replicação, interest management, banda, mochila no fio, cidade do servidor, lista de servidores

Resumo de `docs/MULTIPLAYER.md` linhas 360–710 (§3.6 final; §4.1–§4.10). As fontes vencem. Tudo é **Implementado** salvo "plano/pendente". `[inferência]` = leitura minha.

## 1. XP gerado no servidor (§3.6)
- Zumbi: golpe final 100% do `exp`; cada outro que o feriu em 10 s, 60% (acaba com "roubo de abate"). Drop usa a skill do matador; loot de prédio, a do revistador.
- Torreta/armadilha: construtor (ou quem o drone escolta) leva 100% do XP, **só XP** (não conta em `zombieKills`; em chefe, sem moedas, `bossKills` nem conquista).
- Chefe: participante = ≥ 3% do HP **ou** ≥ 20 s a ≤ 1200 u com ele vivo; 100% XP, +1 `bossKills`, moedas.
- Dia sobrevivido (0h do mundo): em pé/derrubado (morto não), ≥ 50% do dia vivo (ir ao lobby não zera), não AFK (3 min sem input real): +1 `day`, `COINS_PER_DAY`, bônus de marco. Hora pulada por admin: 0.

## 2. Canais (§4.1)
| Remote | Tipo | Conteúdo | Taxa |
|---|---|---|---|
| `Input` | Unreliable C→S | 28 B: 3 comandos + `viewTick` | 60/s |
| `Intent` | RemoteEvent C→S | presença 2 B / verbo da mochila 8 B | ≤ 20/s, rajada 30 |
| `Snap` | Unreliable S→C | ≤ 900 B por parte (1–2 partes, cada uma autocontida) | 20/s anel próximo; médio 10 Hz por entidade |
| `Fx` | Unreliable S→C | lote carimbado com tick, só a quem **vê** o lugar | ≤ 20/s |
| `World` | RemoteEvent S→C | deltas, `WorldInit` em blocos, relógio, anúncios, mortes | cadência do snapshot; `InitBegin`/`WorldReset`/`PlayerLife` na hora |
| `Self` | RemoteEvent S→C | espelho do save próprio (até existir, a mochila vai no `bag` do `SaveAck`) | sob demanda |

`ShopAction` e `LoadRequest/LoadAck` (agora com modo, dia, seed, hash, `tick0`, `SIM_HZ`) já existiam; `SaveRequest/SaveAck` "removidos na F3" (Rec. 8). Regra: efêmero/autocorrigível = Unreliable; estado persistente = RemoteEvent.

**Efeitos no tempo do desenho (M3).** Os outros são desenhados ~130–160 ms atrás; efeito tocado na chegada ficaria à frente dos corpos. Cada efeito (e a morte de zumbi) espera o render chegar ao seu tick (`fxTimeline.ts`, teto 1,5 s); morte e sangue saem no mesmo quadro. Saem na hora os do próprio (`Shake`, `ShotResult`, projéteis). `World`/`Fx` a cada 3 ticks (lotes/s num tiroteio 60 → 20).

**Teto de 1000 B (L1).** O motor descarta, sem aviso, Unreliable > 1000 B **após codificar**; logo `UNRELIABLE_MAX_BYTES` = 900 B cru. Pior caso: maior `Snap` 897 B, `Fx` 56 B, 1337 de 2400 snapshots em 2 partes. Subir `SNAP_MAX_BYTES` (~970 B) espera medir o overhead real no Studio. Parte acima do teto nunca sai (`droppedParts`).

## 3. Layout binário (§4.2)
Posição **u16 a 0,5 u** (x ≤ 22 400→44 800, y ≤ 16 640→33 280); ângulo **u8** (1,41°); estado próprio **f32**.
- **Cabeçalho `Snap` 8 B:** `kind`(4b)·`part`(2b)·`parts`(2b), `tick` u16 (módulo; wrap ≈ 18 min a 60 Hz), `nPlayers`, `nZombies`, `nBosses`, `flags`, reservado.
- **Bloco próprio 28 B (parte 0):** `x,y f32`, `ackSeq u16`, `bufDepth`, `reactionSpeed (×1/25)`, `reactionDir`, `hp u16 (×1/100)`, `hunger`, `flags` (atingido, veneno, velocidade, calma, dor, ácido, derrubado, morto), `iframe (×1/100 s)`, `mag`, `reload`, `spread`, `draw`, `bleed`, `modFlags`, `weapon`, `ride u24` (VEI-05: tipo×16 384 + direção em u16, velocidade u8 em passos de 2 u/s; zero a pé; a simulação guarda **nessa grade** para a predição repetir exata).
- **Outro jogador 12 B:** `slot` (bits 0–3; tipo do veículo nos 4–5), `x,y u16`, `aim`, `flags`, `weapon` (255 = guardada), `swing i8`, `hp%`, `revive`, `moveAng`.
- **Zumbi 9 B (+1):** `netId u16`, `x,y u16`, `angle`, `state` (detect, atordoado, hitFlash, pulando, investindo, pavio, cuspe, `hasExtra`), `meta` (tipo 3b, grande 1b, anel médio 1b, **consciência 2b**: 0 parado, 1 desconfiado, 2 procurando, 3 perseguindo, decidida no servidor, IA-03/05; bit 7 rejeitado). Zero byte novo.
- **Chefe 14 B:** `netId u8, type, x,y, angle, hp u16, flags, phase, extra`, 2 reservados. A centopeia (50 segmentos) não trafega: o cliente refaz o rastro da cabeça.
- **Montar/descer** é a aresta E de todo comando (sem mensagem nova; velocidade nunca no fio; veículo estacionado = construção).
- **Fx:** `ShotResult` 3+5n B; `ProjSpawn` 12 B, `ProjEnd` 7 B, `Blood/Debris/Shake` 6–8 B; `Sound` para sons decididos no servidor (mordida, portas, consumível, buzina). Tabelas `fxWire.ts` **só crescem no fim** (id desconhecido = "impact"/silêncio, nunca som errado). Um acerto = um `Blood` (bit 0x80 = sem direção).
- **Pior snapshot:** 8+28+5×12+60×9+30×9+2×14 ≈ **934 B → 2 partes**.

## 4. Interest management (§4.3)
- **Centro:** jogador, aliado espectado ou câmera do admin. **Anéis:** próximo ≤ **800 u** (20 Hz), médio **800–1500 u** (10 Hz, metade por snapshot em rodízio), saída com histerese **1650 u**; quem está no próximo só sai após **880 u** (`INTEREST_NEAR_EXIT`: trocar de anel muda o atraso de desenho).
- **Anti-wallhack, por zumbi e cliente:** (1) dentro de prédio e jogador fora: não vai; (2) de noite/chuva: só se estiver em **alguma** luz (250 u de cada jogador, lanterna 560 u em cone, lampião, fogueira, braseiro, clarão) ou a ≤ 150 u; (3) de dia, tudo no raio; (4) **relâmpago (LUZ-05):** vale como dia até `FLASH_REVEAL_HOLD_S` 0,4 s depois (o cliente desenha até 250 ms atrás e apaga em 0,15 s).
- **Efeitos/mortes/itens (L2):** sangue da horda, cuspe, som e acertos num zumbi seguem 1 e 2 **no lugar do evento**; `ZombieDied` só a quem desenha o corpo; `ProjEnd` a quem recebeu o `ProjSpawn`; item com < 30 s no chão é notícia (só a quem enxerga). Acerto em zumbi escondido vira erro no tiro do aliado, nunca some.
- **Loot:** flag só dentro do prédio; **conteúdo nunca vai** (servidor entrega no inventário). **Chefes:** só no raio.

## 5. Spawn/despawn e trilha que quebra (§4.4)
- Spawn implícito no snapshot; removido (fade 150 ms) após **300 ms** (próximo) / **600 ms** (médio) sem aparecer. Morte explícita `ZombieDied{netId,x,y,cause}` confiável; o tick do lote **enterra** o `netId` (`tombs`): amostra ≤ à morte é recusada (c3: 703 → 0 quadros-fantasma com 0–133 ms de jitter). `netId` u16 reusado só após **2 s**.
- **Trilha que quebra:** (1) salto > `ZOMBIE_TELEPORT_UPS` 1500 u/s (+24 u) = teleporte; (2) reentrada após o timeout do anel: a trilha **recomeça** (alfa 0). (3) Silêncio do **fluxo inteiro** (`STREAM_QUIET_S` 150 ms): mantém a trilha e paga o atraso em ~0,2 s (≤ 150 u/s) até `BRIDGE_MAX_U` 64 u; acima recomeça. Medido: 43 u num quadro e alfa 0,05 → 0 quadros acima da velocidade do corpo. O servidor espelha (`interest.ts`); silêncio só do link ele não vê (custo: sangue de uma morte na janela). Aliados: salto > 1500 u/s recomeça (656,7 → 3,7 u).
- **Jogadores:** `slot` 0–5 estável; `PlayerJoined/Left/Profile` confiáveis (traje, pet, título validados). **Placar MP-23:** `PlayerTally{slot, lifeDay u16, kills u32}` (8 B) do save do servidor, só ao mudar, olhado a 1 Hz.

## 6. Deltas do mundo (§4.5)
Confiáveis, em lote. **Globais:** `SolidAdd/Remove` (predição de colisão), `DoorSet` (+ vidro de janela, EDI-18; ≤ `WINDOW_BREAKS_PER_TICK` 4), `PowerSet` (ELE, 7 B: funcionando, nível 0..3, drone, interruptor, escoltado; ≤ 64 por acerto a 4 Hz), `Clock` (10 s ou mudança), `PlayerTally`, `WorldReset` (todos, lobby incluso, mesmo heartbeat). **Interesse:** `SolidHp` 4 Hz, `LightSet`, `ItemAdd/Remove` (1800 u), `LootFlag` (só dentro). `WorldInit` em blocos ≤ 16 KB (inclui as ~370 janelas quebradas ≈ 2,2 KB e a vida do recém-chegado).
- **Entrada × transmissão (M3):** a transmissão sai antes dos lotes dirigidos e o cliente ignora deltas até o `InitBegin`; o `Replicator` repete no lote do recém-chegado os globais idempotentes.
- **O chão não é depósito:** item no chão é lixo, sem verbo de largar; apodrece em 600 s; teto 1000 (sai o mais antigo **em volta**). `ItemGrid` (células 256 u): varredura com 10 000 itens 2,47 → 0,13 ms.
- **Ids:** estáticos iguais nos dois lados (`generateTown(seed)`); dinâmicos ≥ **1 000 000**, só o servidor cria; `WorldInit` traz hash (nº de sólidos + soma id×coords mod 2³²); divergência = log e aviso.

## 7. Relógio e banda (§4.6–§4.7)
- **Relógio:** `tick = (GetServerTimeNow − época) × 60`, suavizado ±5% (> 500 ms re-trava). Época **re-ancorada** pelo menor dos 4 últimos `TimePong` (o servidor perde tempo; sem isso um breakpoint de 10 s deixava ~9,8 s de atraso). O render **não segue** correções do relógio (`clockCorrected`). `dayTime` local com ×0,8 dia/×1,2 noite, corrigido a cada `Clock` (< 0,05 h suave, maior salta). Ondas/anúncios vêm do servidor.
- **Banda, pior caso por cliente** (6 jogadores, noite, 120 zumbis): próprio 720 + outros 1 200 + zumbis próximo 10 800 + médio 5 400 + extras/chefes 740 + `ShotResult`/projéteis/sangue 1 660 + deltas 800 + overhead ~1 700 = **≈ 23 KB/s (184 kbit/s)**. Servidor: saída ≈ 138 KB/s, entrada ≈ 18 KB/s; cliente sobe ≈ 3 KB/s. Típico (dia, 3 jogadores, 25 zumbis): **7–8 KB/s**. Referência ~50 KB/s: pior caso ≈ 46%, mas **acima do alvo informal de 20 KB/s**. **Medir na F2.** Alavancas (plano): anel médio a 5 Hz (−2,7 KB/s → ~20,3), delta contra o último snapshot confirmado, teto de 120 zumbis.

## 8. Verbos da mochila (§4.8)
Mochila do servidor desde `WORLD_SERVER_PHASE` = 2. Cliente **pede** (`Intent`) e **espelha**.
- **Verbos (8 B):** `Craft` 3, `UseItem` 4, `Equip` 5, `Unequip` 6, `LearnSkill` 7, `SwitchWeapon` 8, `Holster` 9 (estado, nunca alternar), `Place` 10 (kit no cursor; quem coloca é o clique). `arg` conferido na decodificação (fora da faixa = malformado). **`atSeq`** = primeiro comando simulado com a mudança: aplicado antes dele ("troquei e atirei" nunca vira arma velha); espera ≤ `INTENT_HOLD_TICKS` 30. **`nonce`** só ecoado em `bag.ack`. Taxa 20/s, rajada 30. Recarregar, pegar, interagir e construir ficam nas **arestas do comando** (verbo que nomeia alvo pode nomear o errado).
- **`bag` S→C** (`BagMirror` pelo `SaveAck push` até existir `Self`): inventário, munição/óleo/eletricidade, equipados, skills, `place`, `holster`, `ack`, `seq`; só quando muda, ≤ 1 por 0,25 s (~1,5 KB), < 1 KB/s.
- **Cliente:** prediz com a mesma regra (`predictVerb`), **vitais não** (vêm do bloco próprio; senão a barra pisca); rebase repete previsões sem `ack`; `PENDING_TTL_S` 3 s, `INTENT_QUEUE_MAX` 8; sem `bag.ack` não manda clique/E ao cursor. Na morte o kit fica na mochila da run.
- **Coleta:** sem mensagem "pegou X"; deduzida de `ItemRemove`/`LootFlag` + crescimento do `bag` do servidor em 2 s. Andar por cima (ITM-07): `walkOver` a 10 Hz, 26 u, ≥ 0,5 s no chão, ≤ 10/s.
- **Pendente (fio):** lenha da fogueira: `LightSet` só diz aceso/apagado; a dica "E: Light" promete algo que o servidor recusa sem 5 de madeira. Falta um estado "seca".

## 9. A cidade é do servidor (§4.9, MP-26)
**Por quê:** todo servidor abria na semente 7331; o lobby usava palpite e gerava a cidade inteira num quadro (~1 s, congelava); `cos/sin` dos carros podia divergir entre plataformas; VIP abria cidade nova a cada sessão.
1. **Uma autoridade:** o servidor sorteia a semente no boot (`bootTownSeed`) e a mantém; só MP-22 ou fechar a troca. Dev fixa com `pz_town_seed` no ServerStorage (nunca replica; `check:place` barra no place publicado).
2. **Tela inicial = cidade do servidor:** atributo `pz_world_seed` (só `mpHost.ts` escreve). Geração **em fatias** (8 ms/quadro sem nada na tela, 4 ms com cidade atrás); Enter the city pega a mesma cópia (geração zero); sem semente = cor da página; fim de mundo com menu aberto faz transição no mesmo pool (1,2 s).
3. **Mesma semente = mesma cidade:** sem relógio, sorteio, serviço, ordem de `pairs` ou empate de sort; carros com `smallCos/smallSin` (só `+−×÷`). Resta `math.sin` em cor e **uma** decisão de sólido (carro na bomba): limite aceito de 1 ulp, margem mínima 1,6e-3 (10⁸×), e o `mapHash` acusa. `test:seed`: 24 sementes, servidor = cliente = fatias (a libm antiga mudava um carro em 21/24).
4. **Cliente nunca propõe semente** (nenhum remote a carrega; `endWorld` sorteia por dentro).
5. **VIP guarda a cidade** (`ProjectZ_PrivateTowns`, chave `PrivateServerId`, `{v, seed, startedAt, savedAt}`, sem UserId): leitura no boot (`LOAD_WAIT_S` 6 s; falha = cidade nova e **não grava**); grava a cada 15 s de checagem, em fim de mundo/Restart e no `BindToClose`. **Semente persiste, o dia não** (dia da vida do dono, MP-13); rua (construções, itens) não volta (plano: só com save de mundo por VIP, medir antes). Público e reservado nunca leem/gravam. Limite: duas instâncias cruzadas, vence a última escrita.
- **Pendente:** playtest no Studio (nenhum quadro do lobby > ~20 ms durante a geração em fatias; transição de fim de mundo sem piscar).

## 10. Nome, Restart town, lista Servers (§4.10)
- **Nome da cidade:** `townNameOf(seed)`, 42 prefixos × 20 sufixos (prefixos incomuns, não Oak/Pine/Stone), passo MINSTD, combinações de lugares reais/duplicadas re-hasheadas. **Derivado, não enviado.** Aparece em Town, placar, notícia do fim e lista.
- **Restart town:** só em **privado com dono**: dono ou admin presente (`pz_town_keeper`); nunca público (nem admin), reservado ou amigo. RemoteFunction `PZTownNet/TownRequest`; passa por flood, balde por jogador (6, 1/s), regra, **1 por 120 s** por servidor. Efeito = `endWorld` completo (`reason: "restart"`): semente nova, dia 1, **a vida de todos acaba** (nível, skills, moedas ficam; nada é pago), para o restart não repetir dias fáceis com vida que continua. Rebirth/New game recusados durante a geração; confirmação "Restart town?" com foco em Cancel.
- **Publicar:** só público e ao vivo. `MemoryStoreSortedMap` **`ProjectZ_Servers`**, chave `JobId`, `{v:2, kind, place, pv, sv, seed, day, n, max, t}` sem UserId; ordem `(cheio?1:0) − 2×pv` (build novo primeiro); **TTL 90 s**; escreve ao mudar (≤ 1/15 s) e a cada 30 s; remove no `BindToClose`.
- **Ler:** só com a janela aberta, `GetRangeAsync(50)`, cache 30 s; exclui o próprio, velhas, outro place e **outro build** (`pv`/`sv`; servidor velho reescreveria o save). Ordem: abertos, dia mais perto do recorde, mais cheio; ≤ 20 linhas.
- **Entrar (decisão do servidor):** só do lobby, ≤ 1/5 s, uma viagem por vez (com Play solo); recusas `dead`, `danger`, `trip`, `gone`, `full`, `same`, `invalid`; relê a entrada (`GetAsync`); `TeleportAsync` com `ServerInstanceId`, 3 tentativas a 1 s; `TeleportInitFailed` vira aviso; `JoinedFromList` contado no destino. Sem ping/região (o motor não expõe).
- **Cota:** por servidor 4 (escritas) + 100 (leituras) + 12 por jogador = 104 + 12p ≤ 120p; cota da experiência 1000 + 120×CCU. Simulação (40 servidores, 136 jogadores, pior minuto): 3 416 contra 17 320.
- **Só ao vivo (Node usa falsos):** dois servidores se veem; Join e save pela trava; corrida pela última vaga; `BindToClose`; latência do `GetRangeAsync`; Restart no VIP real; `JoinedFromList`.

## Como isso se conecta
- Predição (§2): bloco próprio f32, `ackSeq`, `ride` na grade do servidor, `atSeq` ligando verbos à fila de input.
- Cliente (§5): atraso de interpolação e anel médio 50 ms atrás são o outro lado dos timeouts 300/600 ms; o servidor espelha o cliente (`interest.ts`).
- Persistência (§6), MP-22/26: `WorldReset`/`runRev`, `ProjectZ_PrivateTowns`. Segurança (§8): flood, balde do `TownRequest`.
- Onde se joga (§7.4, MP-25): lista Servers, Play solo; suítes `net`, `replication`, `zombie-motion`, `seed`, `reset`, `serverlist`.

## Recomendações
1. **Medir a banda real (F2) antes de mexer em formato:** ≈ 23 KB/s estimados passam do alvo de 20 KB/s; overhead do motor (~20 B × ~85 eventos/s) e o teto 900 vs ~970 B são palpites (1337/2400 snapshots em 2 partes).
2. **Fixar um gatilho numérico para as alavancas de banda** [inferência]: delta contra snapshot confirmado conflita com partes autocontidas e Unreliable; preferir antes o anel médio a 5 Hz (reversível, −2,7 KB/s).
3. **Fechar a lenha da fogueira** (estado "seca" no `LightSet`): a dica "E: Light" promete o que o servidor recusa.
4. **Rodar os testes só-ao-vivo e o MicroProfiler da geração em fatias:** tudo foi validado com MemoryStore/TeleportService falsos; corrida por vaga, `TeleportInitFailed` antes do retorno e o orçamento de 8 ms/quadro só aparecem no motor real.
5. **Validar em celular real as constantes de trilha e relógio** (`ZOMBIE_TELEPORT_UPS`, `BRIDGE_MAX_U`, `STREAM_QUIET_S`): calibradas só em simulação; errar vira horda piscando. Contar recomeços/pontes em analytics [inferência].
6. **Dar recuperação ao `mapHash` divergente** [inferência]: hoje só log e aviso; outra fonte de divergência deixaria colisão errada em silêncio.
7. **Tratar os limites aceitos do VIP e da lista** (instâncias cruzadas, lista curta em build antigo), p.ex. com `savedAt` no `UpdateAsync`; guardar a rua do VIP só após medir DataStore.
8. **Esclarecer `SaveRequest/SaveAck`:** a tabela diz "removidos", mas §4.8 ainda empurra a mochila pelo `SaveAck`; [inferência] só o pedido saiu.
9. **Região/ping ausentes na lista Servers** [inferência]: escolha por dia/lotação, não latência; medir abandono pós-Join antes de investir.
10. **Tornar "o chão é lixo" um invariante testado:** teto 1000 e 600 s protegem o CPU (motosserra em carro gerava 73 itens/min); verbo futuro de largar item exige marca fora do prazo.
