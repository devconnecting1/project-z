# Inimigos novos: cinco que não são zumbis e um chefe (projeto)

Pedido do dono (via orquestrador, 2026-12-15): propor **5 inimigos novos, diferentes de zumbis, e 1 chefe novo**, que façam
sentido no jogo e caibam na arquitetura. **Aprovado pelo dono em 2026-12-15; a F1 (fundação) está implementada (§10.1), o resto é projeto.** O que precisa da palavra do dono
está marcado **[decidir com o dono]**. Na fila: `docs/ROADMAP.md` §0.5. Quem implementar uma fatia (§10) registra as
regras dela na `docs/DESIGN_RULES.md` (as propostas estão no §13) e tira o que fez da fila.

Lido para escrever isto: `CLAUDE.md`, `docs/BRIEFING.md`, as regras LEG, ART-08..ART-15, IA, CON, MON, BEM, MP e UI-13 da
bíblia, `docs/MULTIPLAYER.md` §3–§4, `docs/CREATOR_HUB.md` (o questionário de idade), `docs/ART_AUDIT.md` §8, e o caminho
real de um zumbi e de um chefe no código (§1).

## 0. Resumo

| Inimigo                                         | O buraco que tapa hoje                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Cão feral** (matilha, amanhecer e entardecer) | correr resolve tudo: o cão é o único comum mais rápido que você; e o uivo chama a horda           |
| **Corvo** (gralha-cinzenta, o alarme do dia)    | o dia é calmo e correr não custa nada; o corvo passa por cima de muro, carro e barricada          |
| **Ratos** (enxame dos depósitos de comida)      | a base fechada é segura demais à noite: rato passa sob a madeira, e quem segura é a luz           |
| **Saqueador** (rival humano do dia)             | o saque não tem disputa: ele revista antes de você e, se acertar, leva uma pilha                  |
| **Aranha gigante** (guardiã de prédio)          | todo prédio é igual: o infestado avisa pela teia na porta e guarda um saque melhor                |
| **Senhor da Guerra** (chefe 5, dia 7)           | os quatro chefes são bichos que se enfrentam de frente: este tem escudo e pede flanquear em grupo |

Sete decisões valem para os seis (§2):

1. **O mesmo caminho dos zumbis.** Os cinco são os tipos **6 a 10** de `ZombieState`/`ZombieSnap` (rede, interesse,
   rebobinagem, combate, crédito e marcas já prontos), com um cérebro próprio fora do `zombieBrain.ts`.
2. **Bicho de verdade e gente não morrem nem sangram na tela:** com 0 de HP **debandam** (cão, corvo, ratos) ou **se
   rendem** (saqueador, chefe), largam o que levam e somem fora da tela. A aranha, fauna mutante como os chefes, morre como
   a horda.
3. **Os lugares saem da semente** (ninhos, poleiros, prédios infestados, teias, o acampamento: MP-26); quem nasce e quando
   é decisão do servidor.
4. **Um teto só:** os 150 da MP-09 contam todo hostil, no máximo **24** não-zumbis, e à noite a horda tem a vaga.
5. **Nenhuma mensagem nova nem byte a mais por entidade no fio:** bits que já existiam (nota 29 do `protocol.ts`, §6.1).
6. **Nada disso é zumbi:** não conta em `zombieKills`, Horde Breaker, Tracker, placar da MP-23 nem `BestNight`.
7. **Atrás de uma chave** até o dono abrir (§2.9): as fatias entram na `main` sem mudar o jogo público.

## 1. Como um zumbi e um chefe atravessam o jogo hoje

O caminho que os novos seguem, etapa por etapa (lido no código em 2026-12-15):

| Etapa     | Zumbi (tipos 1–5)                                                                                                                                                      | Chefe (tipos 1–4)                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Dados     | `src/shared/data/zombies.ts` (`ZOMBIES`: velocidade em px/quadro a 30 fps — ×30 = u/s —, hp, dano, exp, raio, drop)                                                    | `createBoss` em `src/shared/game/entities.ts` (hp 10 000, regeneração, `BOSS_EXP`); âncoras fixas em `src/shared/engine/constants.ts` |
| Estado    | `ZombieState` (`entities.ts`): os campos dos sentidos nascem com o corpo (uma tabela que ganha campo depois rehasheia)                                                 | `BossState`                                                                                                                           |
| Cérebro   | `src/shared/sim/ai/zombieBrain.ts` `updateOne` (despacho por `z.type`), percepção, memória, alerta, ruído (`perception.ts`, `memory.ts`, `alert.ts`, `noise.ts`)       | `src/shared/sim/ai/bossBrain.ts`                                                                                                      |
| População | `src/shared/sim/ai/population.ts`: aglomerados e S(k), MP-09, anel de 720–1080 u, limpeza com netId novo                                                               | `spawnBoss`: âncora devida e um sobrevivente a 900 u; HP × S(k)                                                                       |
| Servidor  | `src/server/sim/zombies.ts` (netId u16, mortes), `src/server/sim/combat.ts` (dano, rebobinagem, `damageSink`), `src/server/sim/progress.ts` (crédito, assistência 60%) | `src/server/sim/bosses.ts` (netId u8), `creditBoss` (participação MP-15, `COINS_PER_BOSS`)                                            |
| Fio       | `ZombieSnap` 9 B (+1 de `extra`): `meta` com o tipo em 3 bits e a consciência em 2; `ZombieDied`                                                                       | `BossSnap` 14 B, `flags`/`phase`/`extra` crus; `Announce` BossSpawn/BossKilled                                                        |
| Interesse | telhado, escuro e anéis (`src/server/net/interest.ts`, `src/server/net/replication.ts`)                                                                                | só no raio                                                                                                                            |
| Cliente   | espelho em `src/client/view/actorsView.ts`; `humanoidView.drawZombie` → `charArt.drawZombieArt` (folha `zombies` + Fill/Rim) ou o liso                                 | `src/client/view/bossView.ts` (folhas `boss*` ou o liso)                                                                              |
| Marcas    | `src/client/view/zombieAwareness.ts` (IA-05: ponto azul, "?" dourado, "!" vermelho)                                                                                    | —                                                                                                                                     |
| Contagem  | `creditZombieKill` (`src/server/save/titles.ts`), conquistas, `stats` (DamageDealt, ShotsHit, BestNight), analytics `WeaponKills`                                      | `creditBossTitles` (BossKinds, Apex Hunter), conquista por chefe, `bossKills` (placar Bosses), moedas                                 |
| Arte      | `tools/character-model.mjs` / `tools/character-art.mjs` → `design/world-art/zombies*.png`; catálogo `tools/render-catalog.mjs` §10                                     | `tools/boss-model.mjs` / `tools/boss-art.mjs` → `boss*.png`                                                                           |

Quatro armadilhas que a leitura achou e que o projeto contorna:

- **`creditZombieKill` soma `zombieKills` para qualquer tipo** (só o Tracker filtra 1..5). Um tipo 6 jogado no caminho dos
  zumbis contaria cachorro como zumbi no Horde Breaker, no placar da MP-23 e no `ProjectZ_Board_*`. A fatia 1 desvia os
  tipos ≥ 6 antes disso (§2.6).
- **`src/shared/net/protocol.ts` não tem registradores sobrando** (nota 27) e `zombieBrain.ts` tem 2.179 linhas: nada novo no
  topo desses arquivos (constantes no `src/shared/net/mpConfig.ts`, lógica em módulos novos importados como `import * as`).
- **`ZOMBIE_META_MASK` recusa o bit 7 do `meta` hoje** — é ele que vira o 4º bit do tipo (§6.1).
- **O pet já tem cão e ave** em pixel art (`src/client/view/charSheets.ts` `dogRow`/`birdRow`): o cão feral e o corvo
  partem desses modelos.

## 2. Decisões que valem para os seis

### 2.1 Tipos 6–10 no caminho dos zumbis, com cérebro próprio

Uma classe de entidade nova (lista própria, seção nova no snapshot, alvo novo no combate, histórico, interesse, crédito)
duplicaria o que já funciona e gastaria o byte reservado do cabeçalho do `Snap`. Como **tipos 6–10**, cada um herda a
validação de acerto com rebobinagem, o interesse anti-wallhack, a interpolação, o fade, os netIds, a separação por hash, o
LOD e as marcas, sem um byte a mais. O preço é o nome: no código um cachorro é um `ZombieState`. Aceito, com um ajudante
`isCreature(type)` em `src/shared/data/creatures.ts` (novo) e um comentário onde o nome engana. **Não renomear** (§12).

- Os campos próprios (matilha, poleiro, ninho, altura, contagem, sacola, rendido) são opcionais no `ZombieState` e nascem
  todos no `createCreature` (novo, ao lado do `createZombie`), como os dos sentidos.
- `updateOne` despacha no topo: tipo ≥ 6 vai para `src/shared/sim/ai/creatureBrain.ts` (novo, importado como namespace: um
  registrador), com os números em `creatureTuning.ts` (novo), como `zombieTuning.ts`. O que os dois cérebros usam
  (`steer`, movimento natural, alfa, contato) sai para um módulo comum, sem crescer o topo do `zombieBrain.ts`.
- `special` continua sendo "especial de zumbi": os não-zumbis não entram na cota de especiais nem no `pickSpecialType`.

### 2.2 Bicho de verdade e gente: debandam ou se rendem, sem sangue

- **Por quê.** (a) A classificação: o questionário declara Violence **Moderate** e Blood **Mild** ("sangue estilizado em
  combate", `docs/CREATOR_HUB.md`); gente sangrando e caindo morta é outra resposta no questionário [conferir na tela do
  Creator Hub ao abrir]. (b) BEM-08: público de 9 a 17 anos. (c) P3 e MON-04: o jogo **vende cães e aves como pets**; matar
  cachorro a tiro no mesmo jogo é contradição. (d) P1: gente e bicho apanhando fogem.
- **Como.** Com 0 de HP o corpo fica **rendido** (`routed`): larga tudo o que leva, para de ser alvo (o servidor ignora
  acertos; o cliente não desenha acerto nele), foge a 1,2× da velocidade para longe dos sobreviventes e sai em silêncio
  (`Despawned`) quando não está na tela de ninguém, em no máximo 8 s. O **crédito é na rendição** (XP, contadores).
- **Golpe sem sangue:** um acerto solta **tufo de pelo** (cão, ratos), **penas** (corvo) ou **pano** (saqueador, chefe),
  materiais novos do `Debris`. A **aranha** é mutante, como a centopeia e o ouriço: sangra o vermelho-escuro da horda
  (LEG-02) e some ao morrer como um zumbi.
- Ninguém cai do teto, ninguém pula da escuridão na cara: todo inimigo novo se vê antes de atacar (Fear Mild).

### 2.3 Lugar da semente, decisão do servidor (MP-26)

Ninhos de rato, poleiros de corvo, prédios infestados e suas teias e o acampamento do chefe **são parte da cidade**: saem
do gerador (`src/shared/game/world.ts`) com `TownRng` e inteiros sobre os lotes e prédios na ordem do gerador — nunca
`math.random`, `os.clock`, ordem de `Map` nem libm —, num passo que respeita as fatias (`pace`), então servidor e cliente
têm o mesmo mapa sem um byte (`test:seed`, `test:cache`). Os passos novos entram **no fim** do `generateTown` (os ids
estáticos de antes não mudam), menos o lote do acampamento, marcado junto das praças dos chefes. Quem nasce, quando e quantos
é decisão do servidor em tempo de jogo, como a horda (o cliente só vê o snapshot). Matilhas e saqueadores não têm lugar:
vagam, nascendo no anel da população.

### 2.4 Um teto só

`MAX_ZOMBIES` (150, MP-09) passa a contar **todo hostil**; `CREATURE_CAP` = **24** (novo, `mpConfig.ts`) limita os
não-zumbis no servidor; o `SNAP_ZOMBIE_CAP` (90 por snapshot) não muda. À noite a horda tem prioridade: quando um walker de
onda não cabe, a população tira em silêncio o não-zumbi mais longe que não está lutando e não está na tela de ninguém (o
mesmo `recycle` de hoje). Com isso a promessa da noite e o pior caso de CPU e banda continuam os de hoje (§6).

### 2.5 Os sentidos de sempre, com um perfil por tipo

Todos usam a percepção da IA-01..03 (olhos com cone e linha de visão, ouvidos pela tabela de ruído, lembrança do último
lugar, os quatro estados e as marcas da IA-05). O que muda é um **perfil de sentidos** por tipo (multiplicadores sobre
`perception.ts`, consultados uma vez por olhada, sem custo novo de raio):

| Tipo      | Olhos de dia                  | No escuro            | Ouvidos | Sentido próprio                                          |
| --------- | ----------------------------- | -------------------- | ------- | -------------------------------------------------------- |
| Cão       | 600 u, cone 120°              | ×(1 − 0,5·escuridão) | ×1,3    | faro: nota quem está a 200 u **através de parede**       |
| Corvo     | 900 u, cone 270°              | cego (dorme)         | ×1,0    | —                                                        |
| Ratos     | 160 u                         | igual                | ×1,2    | passos: correr é ouvido a 260 u                          |
| Saqueador | 520 u, cone 120° (o da horda) | não sai à noite      | ×1,0    | —                                                        |
| Aranha    | 120 u                         | igual                | ×1,0    | tremor: passo dentro do prédio dela a 440 u; teia tocada |

### 2.6 Onde cada um conta

| Contador                                                                   | Zumbi         | Não-zumbi                                                                                                     | Chefe 5                                                                         |
| -------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| XP e assistência 60% (MP-15)                                               | sim           | sim                                                                                                           | sim                                                                             |
| `zombieKills`, Horde Breaker / Exterminator / Zombie Bane, Tracker         | sim           | **não**                                                                                                       | não                                                                             |
| Placar da partida (MP-23 "zumbis postos no chão"), `BestNight`             | sim           | **não**                                                                                                       | não                                                                             |
| `DamageDealt`, `DamageTaken`, `ShotsHit` (UI-23)                           | sim           | sim (o texto da linha passa a dizer "inimigos")                                                               | sim                                                                             |
| Novas linhas de `stats`: **`CreaturesBeaten`**, **`RaidersRouted`**        | —             | sim                                                                                                           | —                                                                               |
| Novo `TitleStat.CreatureKinds` (5 bits) → título **Warden**                | —             | sim                                                                                                           | —                                                                               |
| `bossKills`, placar Bosses, moedas `COINS_PER_BOSS`, título **Warbreaker** | —             | —                                                                                                             | sim                                                                             |
| Apex Hunter ("os quatro chefes")                                           | —             | —                                                                                                             | **não** (continua os quatro: título nunca fica mais difícil para quem já o tem) |
| Analytics                                                                  | `WeaponKills` | novo evento agregado `CreaturesBeaten` na saída, campo `Kind - Dog/Crow/Rats/Raider/Spider` (nunca por abate) | `Boss`                                                                          |

Linhas novas vão **no fim** de cada tabela (`PlayStat`, `TitleStat`, títulos, conquistas): o save não sobe de versão
(`readIntArray` completa com 0, e o `longerThanTables` de `src/server/save/newerSave.ts` protege um servidor antigo).
Moeda só o chefe paga (MON-07b: moeda vem de dia e de chefe).

### 2.7 Arte: a mesma técnica, uma folha por inimigo, o liso de reserva

A técnica da ART-08 / ART-14: **4 u por texel**, contorno quase preto de um texel, rampas de 3–4 tons com a luz do canto
superior esquerdo, **32 direções** assadas (o sprite nunca gira na tela), 3 passadas, e as máscaras **Fill/Rim** para o
flash do golpe. Uma folha por inimigo (`creatureDog`, `creatureCrow`, `creatureRats`, `creatureRaider`, `creatureSpider`,
`bossWarlord`, cada uma com Fill/Rim), para que fatias paralelas nunca mexam no mesmo PNG. Gerada pelo `npm run art:world`
(os modelos em `tools/character-model.mjs` e `tools/boss-model.mjs`) e subida pela CI (job `assets`). **Sem id, o liso**
(ART-01): cada inimigo tem um desenho em Frames, e o golden do liso é regravado **de propósito** na fatia que o cria.
**LEG-03:** cada sprite passa a barra do sobrevivente (**ΔE ≥ 35**) em todo chão do `test:world-art` §5/§10, de dia e à
noite.

### 2.8 Som: nosso, sintetizado, com orçamento

Sons novos no `tools/gen-sfx.mjs` (SND-01: sem id, a biblioteca ou o silêncio). O que o **servidor** decide e chama a horda
(uivo, revoada, apito) vai como `Sound` do `Fx` (ids no fim de `WIRE_SOUNDS`); o resto o cliente toca do que desenha, como
a voz da horda, no mesmo orçamento de vozes (no máximo 2 latidos ou crocitos ao mesmo tempo). Nenhuma fala humana.

### 2.9 Atrás de uma chave

`PUBLIC_FEATURES` (`src/shared/data/features.ts`) fecha janelas por jogador; um bicho no mundo é visto por todos, então a
chave é do **servidor**: o spawn natural dos novos só liga com `PUBLIC_FEATURES.creatures` (FeatureId nova) **ou** num
servidor do desenvolvedor (Studio, cidade própria ou Play solo de um admin). O spawn do admin (sem pagamento, §10 do
`MULTIPLAYER.md`) funciona em qualquer servidor, para testar. Abrir é uma palavra, uma linha na Beta 0.1.0 do
`changelog.ts` e o questionário conferido (fatia 8).

## 3. Os cinco

Escala: walker 90 u/s, 100 HP, mordida 10, 10 XP; especiais 20 XP; sobrevivente **210 u/s**, 100 HP, guarda de 0,5 s
depois de um golpe (LEG-04). 55 u ≈ 1 m. HP e dano dos novos sobem com o dia do mundo como os da horda (×(1 + d),
`difficultyOfDay`); a velocidade **não** sobe (é bicho e gente, não "acelera" com os dias). Nenhum não-zumbi paga moeda.
**No dia 1 do mundo não aparece nenhum deles** (o primeiro dia de um novato, ROADMAP 0.1).

### 3.1 Cão feral (tipo 6) — "Feral dog"

**Papel.** O caçador da matilha, do amanhecer e do entardecer: o único inimigo comum **mais rápido que você** (240 contra
210 u/s), então correr não resolve — resolvem porta, fogo e mirar no alfa. Quando a matilha te acha, o alfa **uiva**, e o
uivo traz a horda. Cães de casa largados há poucos dias (APO-01): ainda com a coleira.

**Contra-jogada.**

- **Porta e barricada:** cão não abre porta nem quebra construção (arranha: som, 0 de dano). Entrar e fechar resolve —
  mas ele fica uivando na porta.
- **Fogo:** não entra no raio de fogueira (300 u) nem de braseiro (330 u) acesos (`STRUCTURE_LIGHT_R`); com a tocha no
  corpo, hesita 2 s antes de cada bote.
- **O alfa:** pôr o alfa (maior, mais escuro) para correr faz a matilha inteira debandar; metade da matilha também.
- **Leve:** o golpe corpo a corpo o empurra 1,5× mais que um walker.
- **Dá para ler:** no máximo **2 mordem ao mesmo tempo**; os outros rodeiam a 90 u, e se vê quem vem.

| Número     | Cão                                         | Alfa                |
| ---------- | ------------------------------------------- | ------------------- |
| HP         | 60                                          | 110                 |
| Mordida    | 6 (preparo 0,2 s, recuperação 0,9 s)        | 9                   |
| Velocidade | 240 u/s caçando (8 px/quadro), 120 trotando | igual               |
| Bote       | os últimos 60 u a 360 u/s                   | igual               |
| Raio       | 12 u                                        | 15 u (1,25×, `big`) |
| XP         | 8                                           | 20                  |

Dois mordendo, com a guarda de 0,5 s (LEG-04), dão ~11 de dano/s (~14 com o alfa entre eles): ~8 s parado até cair (seis
walkers: 15/s).

**Estados (IA-03).** Parado (deitados, farejando: ponto azul) → desconfiado (vai ao último barulho ou rastro: "?") →
perseguindo ("!"; o alfa **uiva** uma vez — anel de ruído de **700 u**, linha nova da tabela da IA-02 —, no máximo a cada
30 s) → **cerco** (alfa de frente, os outros a ±70° e atrás, a 90 u; dois têm a vez de morder) → procurando (8 s, a matilha
junta em volta do alfa) → **debandada** (0 HP, ou o alfa, ou metade: rabo entre as pernas, foge e some).

**Onde e quando.** Do dia 2 do mundo; **05:00–08:00 e 17:00–19:00** (cão de rua anda no crepúsculo); das 8h às 17h a um
terço da taxa; nunca das 19h às 5h (a noite é da horda). Uma matilha por aglomerado (3 + alfa; 4 + alfa do dia 8; um membro
a mais a cada 2 sobreviventes além do primeiro), **no máximo 2 no servidor**. Nasce no anel da população (MP-09), de
preferência em lote `park` e quintal. Sem lugar na semente.

**Contagem.** XP; `CreaturesBeaten`; bit em `CreatureKinds`; conquista **Pack Breaker** (pôr 10 alfas para correr).

**Sprite.** Célula de 18 texels (a do pet, `DOG_CELL`), o modelo do cão do pet com outra pelagem e outra postura: castanho
acinzentado desgrenhado em 4 tons (mais escuro no lombo, barriga clara), **pelos eriçados** — uma crista de tufos de um
texel no lombo, a assinatura de "bravo" que pet nunca tem (P3) —, orelha rasgada, coleira velha marrom. O alfa é o mesmo cão
a 1,25× em grafite com uma cicatriz clara. Linhas: 3 passadas de trote, bote (esticado, boca aberta), uivo (sentado, cabeça
erguida), debandada (orelhas para trás, rabo entre as pernas) = 6 × 2 pelagens × 32 direções, folha `creatureDog` + Fill/Rim.
Liso: o oval do pet liso, pardo. **Nunca com cara de pet:** pet não tem marca nem crista e anda com o dono.

**Som.** Rosnado (desconfiado), latido (perseguindo), **uivo** (1,6 s, posicional, do servidor), ganido (debandada), patas.

**Violência e cuidado.** Sem sangue (tufo de pelo), sem corpo, sem ganido longo: a debandada é o fim.

### 3.2 Corvo (tipo 7) — "Crow"

**Papel.** O **alarme do dia**. Um bando pousado numa árvore do parque ou num telhado alto **decola gritando** quando você
corre ou atira perto, e a revoada (600 u) manda a horda conferir; depois mergulha e bica por alguns segundos. Ensina a
andar perto dos poleiros e a usar o silenciador, e é o único que **passa por cima** de muro, carro e barricada. É a
**gralha-cinzenta** (_Corvus cornix_, espécie real que de fato ataca gente perto do ninho), não um abutre: abutre não ataca
quem está vivo (P1).

**Contra-jogada.**

- **Entrar:** corvo nunca entra em prédio nem passa sob telhado fechado (EDI-04): dentro é seguro; ele ronda e volta ao
  poleiro.
- **Andar devagar:** passos de andar (110 u) não acordam o bando; correr a menos de 350 u, um tiro a menos de 600 u ou
  ficar parado no aberto a menos de 220 u acordam.
- **Espantar:** uma escopetada, ou dois corvos postos para correr, espantam o bando inteiro.
- **À noite dormem.**
- **O mergulho se vê:** a sombra no chão encolhe e escurece antes da bicada.

| Número | Corvo                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------- |
| HP     | 15 (qualquer golpe ou tiro)                                                                        |
| Bicada | 2 por mergulho; cada corvo mergulha no máximo a cada 2,5 s                                         |
| Voo    | 270 u/s (9 px/quadro); mergulho 360 u/s                                                            |
| Altura | 60–90 u voando (o byte `extra`), 0 no fim do mergulho                                              |
| Raio   | 8 u                                                                                                |
| Bando  | 4 (5 do dia 6, 6 do dia 12)                                                                        |
| XP     | 3                                                                                                  |
| Acerto | arma de fogo em qualquer altura (de cima, altura é desenho); lâmina só no mergulho (altura < 16 u) |

Quatro corvos dão no máximo ~3,2 de dano/s por **12 s** de assédio: ~38 de HP de quem fica parado no aberto, bem menos de
quem anda (o mergulho mira onde você estava). O perigo de verdade é a horda que o grito chama.

**Estados.** Pousado (ponto azul; à noite, dormindo e fora de tudo) → **revoada** (decola gritando: anel de **600 u**, linha
nova da IA-02) → assédio (12 s de mergulhos, "!") → volta ao poleiro ou ao telhado mais perto → debandada.

**Física.** Aéreo (COL-02): não colide com nada; nunca entra na planta de um prédio (`buildingAt`). Alvo lá dentro: ronda o
telhado e desiste.

**Onde e quando.** **07:00–18:00**, do dia 2. **Poleiros da semente:** árvores de lote `park` e telhados altos (escola,
hospital, prefeitura, campus), **8 a 12 por cidade**. Um bando acorda quando alguém chega a 900 u de um poleiro (como uma
âncora de chefe); o poleiro que soltou um bando descansa 1 dia de jogo. Um bando por aglomerado, **2 no servidor**.

**Contagem.** XP; `CreaturesBeaten`; bit; conquista **Scarecrow** (espantar 10 bandos).

**Sprite.** Célula de 24 texels (a do pombo, `BIRD_CELL`), o modelo do pombo esticado: cabeça, asas e cauda **pretas**,
corpo **cinza** (é o cinza que a separa do asfalto escuro, onde um corvo todo preto some e reprovaria na LEG-03), bico
preto grosso, um brilho branco de um texel no olho. Linhas: pousado, 4 aberturas de asa (as do pombo) e o mergulho (asas
para trás) = 6 × 32, folha `creatureCrow` + Fill/Rim; sombra no chão escalada pela altura, como a do saltador. Liso: elipse
cinza-escura com duas asas triangulares batendo.

**Som.** Crocito (3 variações, no orçamento), revoada (asas, uma vez por bando), assobio do mergulho.

**Violência e cuidado.** Sem sangue (penas); posto para correr, voa para longe.

### 3.3 Ratos (tipo 8) — "Rat swarm"

**Papel.** O inimigo de dentro de casa e da noite. Moram nos **depósitos de comida** (mercado, restaurante, padaria); um
enxame é **um corpo só**, um tapete de 6 a 12 ratos que corrói devagar quem fica nele e come a comida largada no chão. À
noite saem atrás de comida e de gente — e passam **por baixo de barricada de madeira** (P1). Quem segura é a **luz**: base
com lampião aceso não tem rato.

**Contra-jogada.**

- **Luz e fogo:** não entram no raio de lampião, fogueira ou braseiro acesos; o facho da lanterna parado neles 0,5 s os faz
  recuar 2 s; a tocha abre um anel de 150 u.
- **Área:** um golpe de lâmina que pega o enxame tira até 3 ratos; cada grão de escopeta, um; explosão e lança-chamas,
  todos no raio; o choque encadeia 3.
- **Sair de cima:** 150 u/s, mais lento que você — é zona, não caçador.
- **Aço segura:** barricada e porta de aço eles não atravessam.
- Não largar comida no chão perto de um ninho (comem em 3 s).

| Número      | Enxame                                                                              |
| ----------- | ----------------------------------------------------------------------------------- |
| Ratos       | 6–12 (6 + 1 a cada 2 dias do mundo, teto 12); o número vai no `extra`               |
| Resistência | cada rato cai com **qualquer** acerto; o que muda é quantos um golpe pega (acima)   |
| Dano        | 1 + ⌊n/6⌋ a cada **0,6 s** enquanto encosta (6 ratos: 2; 12: 3 → 3,3–5 por segundo) |
| Velocidade  | 150 u/s (5 px/quadro)                                                               |
| Raio        | 24 + 2·n u (36–48)                                                                  |
| XP          | 2 por rato (12–24 o enxame)                                                         |

O tique de 0,6 s é maior que a guarda de 0,5 s: cada tique morde de verdade (LEG-04).

**Estados.** No ninho (ponto azul; de dia não sai de 300 u dele) → desconfiado (barulho: vai ver) → perseguindo ("!") →
**atrás de comida** (um item de comida no chão a 400 u) → **dispersa** (0 ratos: cada um corre para fora do enxame e some).

**Onde e quando.** **Ninhos da semente:** um no depósito ou na cozinha (cômodos da EDI-14) de cada Market, SmallMarket,
Restaurant e Bakery, **no máximo 8 por cidade**. Acorda quando alguém chega a 600 u. Do dia 2: de dia fica no prédio; **das
19h às 5h sai** até 1.500 u atrás de comida e de gente (um enxame por aglomerado, **3 no servidor**) e volta ao amanhecer.
Ninho esvaziado enche de novo em 1 dia.

**Contagem.** XP; `CreaturesBeaten` (o enxame conta 1 ao dispersar); bit; conquista **Pest Control** (dispersar 10).

**Sprite.** Célula de 12 texels com **um grupinho de 3 ratos** (corpo de 4 × 2 texels, focinho, orelhas e rabo rosados de um
texel, pelo pardo-acinzentado em 3 tons, contorno quase preto), 3 quadros de correria × 32 direções. Um enxame desenha **4
grupinhos girando em volta do centro com a fase do netId** (nada de sorteio no cliente) e uma sombra escura a 30% que junta o
enxame no chão: 5 sprites por enxame (12 ratos soltos seriam 12). Folha `creatureRats` + Fill/Rim. Liso: 3–4 elipses
pardas com um traço de rabo.

**Som.** Chiado em laço (um por enxame, só no anel próximo), correria. **Exceção documentada:** à noite o enxame foge da luz
e vive no escuro, onde o interesse o esconde (§4.3 do `MULTIPLAYER.md`); o chiado vai **pelo alcance**, não pela visão —
o aviso vale mais que esconder um bicho do co-op (§6.1).

**Violência e cuidado.** Rato não morre na tela: sai correndo do enxame. Sem sangue (poeira).

### 3.4 Saqueador (tipo 9) — "Raider"

**Papel.** O **rival humano do dia**. Disputa o saque: vai a um prédio com saque perto de você e revista antes (o
"E: Search" some para todo mundo); se te vê, briga, de faca ou de pistola, e o de faca, quando acerta, pode **arrancar uma
pilha pequena** da mochila e fugir. Posto para correr, **se rende e larga tudo**. Ensina cobertura, a ler a mira e a jogar
junto. **Por que não "rouba do acampamento":** o jogo não tem baú nem depósito (não existe verbo de largar item, §4.5 do
`MULTIPLAYER.md`), e roubar uma base sem ninguém no mundo quebra a BEM-01. Ele só tira de quem está jogando, e devolve.

**Contra-jogada.**

- **A mira se vê:** o de pistola levanta a arma e uma linha fina de mira aparece por **0,7 s**; ele mira onde você estava
  0,2 s antes, então andar de lado na hora estraga o tiro, e quebrar a linha de visão também.
- **A recarga** (2 s a cada 6 tiros) é a janela para chegar.
- **O de faca** tem de chegar a 40 u: recue no preparo (0,35 s) e bata.
- **Em grupo:** dois sobreviventes que o veem a 400 u o fazem fugir.
- **A horda:** o tiro dele faz 800 u de barulho (o da pistola, IA-02) e traz zumbi para ele; ele foge de 3 zumbis a 300 u,
  e zumbi que encosta nele morde (§12: zumbi não o caça pela cidade).
- **Pôr para correr devolve** o que ele levou.

| Número     | Faca (60% dos que nascem)                                               | Pistola (40%)                                                                              |
| ---------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| HP         | 120                                                                     | 120                                                                                        |
| Dano       | 14 (preparo 0,35 s, alcance 40 u, a cada 1,2 s)                         | 12 por tiro (mira 0,7 s, alcance 450 u, projétil a 1.400 u/s, 1 por s, 6 e recarga de 2 s) |
| Velocidade | 180 u/s correndo (6 px/quadro), 120 andando                             | igual; mantém 250–400 u                                                                    |
| Raio       | 17 u                                                                    | 17 u                                                                                       |
| XP         | 25                                                                      | 25                                                                                         |
| Roubo      | 35% de cada golpe que acerta: **uma pilha de até 10** de material comum | —                                                                                          |

**O que pode levar:** Wood, Stone, Cloth, Piece of steel, Normal ammo, Gunpowder, Raw meat. **Nunca:** arma, armadura,
equipado, veículo, cosmético, nada comprado com Robux. A mochila é do servidor: o roubo é uma operação do servidor que o
espelho da carteira mostra (`bag`), como qualquer verbo.

**Estados (os da IA-03 mais o trabalho).** A caminho (um prédio com saque a até 1.500 u de um sobrevivente e a ≥ 600 u de
todos: não revista na tua cara) → **revistando** (6 s; o telhado o esconde, EDI-04; o saque do prédio sai da tabela dele e
vai para a sacola) → saindo (para a borda do mapa; do dia 7, para o acampamento) → desconfiado / procurando (como a horda)
→ luta (faca fecha; pistola guarda distância) → **fuga** (HP < 35%, dois sobreviventes, horda, ou depois de roubar) →
**rendido** (0 HP: mãos para cima 0,6 s, larga tudo, foge sem poder ser atingido, some fora da tela em até 10 s). Abre os
vãos da cidade como um sobrevivente; **nunca ataca construção de jogador**.

**Onde e quando.** **08:00–18:00**, do dia 3 do mundo. Um grupo (1–2) por aglomerado, **4 no servidor** (fora os reforços
do chefe). Nasce no anel da população (MP-09), do lado da borda do mapa mais perto (vem de fora) ou, do dia 7, do lado do
acampamento; às 18h volta e some. **Só nasce em volta de quem está no mundo** (BEM-01).

**Contagem.** XP; **`RaidersRouted`**; bit; conquista **Peacekeeper** (pôr 25 para correr).

**Sprite.** O modelo do sobrevivente (`SURVIVOR_CELL` 20, as pegadas `Grip.Idle` e `Grip.Pistol`, os golpes) com um traje
de saqueador: jaqueta de couro preta remendada, **lenço laranja-ferrugem cobrindo o rosto**, gorro escuro, luvas e um **saco
de lona no ombro** (cheio quando carrega saque). **Sem a mochila do sobrevivente** (ART-09: é a assinatura de quem joga — e
aqui separa aliado de inimigo, junto com a falta de placa de nome e a marca da IA-05) e **nunca azul** (a cor do
sobrevivente). Linhas: 2 pegadas × 3 passadas, 5 golpes, mira, recarga, rendido, saco cheio ×3 = 17 × 32, folha
`creatureRaider` + Fill/Rim; faca e pistola da folha `weapons` (já existe). Liso: o humanoide liso (`drawHumanoid`) em couro
e laranja.

**Som.** Passos, golpe e tiro (os que já existem), o clique da recarga, a sacola farfalhando. Sem fala.

**Violência e cuidado.** É o mais sensível. **Nunca sangra** (um acerto é um tufo de pano), **nunca cai morto**; rendido,
não pode mais ser atingido. Tela de morte: "Taken down by a raider." Antes de abrir, o dono refaz o questionário (o
`docs/CREATOR_HUB.md` manda refazer quando o conteúdo muda) **[conferir se "violência contra personagens humanos" é pergunta
própria; a resposta esperada continua Moderate]**.

### 3.5 Aranha gigante (tipo 10) — "Giant spider"

**Papel.** A **guardiã de prédio**. Da mesma mutação dos chefes (centopeia, ouriço, rafflesia: o jogo já tem fauna
mutante), mora em poucos prédios escuros e quietos, com **teia no vão de cada porta** — a teia é o aviso, visto da rua (P3).
Lá dentro sente os passos, prepara o bote e envenena. O prêmio: **o saque do prédio infestado é melhor**.

**Contra-jogada.**

- **Ver a teia** e decidir entrar.
- **A teia:** andar nela é metade da velocidade enquanto está nela e 1 s depois (o mesmo do ácido da cuspideira,
  `puddleSlow`); dois golpes de lâmina, uma explosão ou o lança-chamas a rasgam. **Ninguém fica preso** (EDI-11).
- **Luz:** o facho da lanterna nela por 1 s a faz recuar 1,5 s e quebra o preparo do bote.
- **O bote se vê:** ela se ergue nas patas da frente por 0,6 s; sair da linha (160 u) faz errar.
- **Ela não sai do prédio** (+300 u): de fora, com arma, é segura.

| Número     | Aranha                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| HP         | 180                                                                                                                 |
| Mordida    | 12 + **veneno 12 s** (o de sempre: ~21 a mais; metade com a imunidade)                                              |
| Velocidade | 110 u/s; **bote** a 420 u/s por 160 u (preparo 0,6 s, a cada 4 s)                                                   |
| Raio       | 20 u (patas desenhadas até 34 u)                                                                                    |
| XP         | 40                                                                                                                  |
| Drop       | Cloth ×2–4 (a teia vira pano: item que já existe e serve no craft, CON-03) + uma rolagem a mais da tabela do prédio |

**Estados.** À espreita (no canto mais escuro, ponto azul) → desconfiada (tremor de um passo, ou uma teia tocada: vai lá) →
caçando ("!", só dentro do prédio) → bote → recua (luz) → **morre como a horda** (sangue escuro, some).

**Onde e quando.** **Prédios infestados da semente:** AutoRepair, PostOffice e, se faltar, um LargeHouse — **2 a 3 por
cidade** —, nunca banco, delegacia, hospital, escola ou campus (prédios com papel próprio). Uma aranha por prédio (duas do
dia 10), do dia 2, dia e noite. Teias: uma em cada vão de porta e 2–4 nos cômodos. Aranha derrubada volta depois de 2 dias
de jogo se ninguém estiver a 1.500 u; teia rasgada volta em 1 dia se a aranha vive.

**Contagem.** XP; `CreaturesBeaten`; bit; conquista **Web Cutter** (derrubar 5).

**Sprite.** Célula de 32 texels: cefalotórax e abdômen grande, castanho quase preto em 4 tons, **faixas cor de osso nas
patas** (separam a silhueta do piso escuro), uma ampulheta laranja no abdômen (cor de aviso), olhos em duas fileiras de um
texel âmbar, 8 patas de 2 segmentos. Linhas: 3 batidas da marcha, ergue, bote = 5 × 32, folha `creatureSpider` + Fill/Rim.
Liso: elipse escura com 8 traços de pata. **Teia:** decalque de chão (não colide, COL-02), fios cinza-claros de um texel;
a do vão esticada nos 112 u; rasgada vira fiapos; pega a luz do facho à noite. **Modo aracnofobia (recomendado, Settings):**
a mesma aranha desenhada como um "rastejador" redondo de 4 patas curtas, a mesma caixa de acerto e as mesmas poses (uma folha
a mais).

**Som.** Tamborilar das patas (laço curto, perto), chiado do bote, rasgar da teia.

**Violência e cuidado.** Monstro como os chefes: sangue da horda, nenhum pedaço. Nunca cai do teto em cima de ninguém.

### 3.6 Quando cada um aparece

| Hora do mundo    | 05–08          | 08–17            | 17–19     | 19–05 (noite, ondas) | Do dia |
| ---------------- | -------------- | ---------------- | --------- | -------------------- | ------ |
| Cão              | matilha        | um terço da taxa | matilha   | —                    | 2      |
| Corvo            | a partir das 7 | sim              | até as 18 | dormem               | 2      |
| Ratos            | no ninho       | no ninho         | no ninho  | **saem**             | 2      |
| Saqueador        | —              | sim              | voltando  | —                    | 3      |
| Aranha           | no prédio      | no prédio        | no prédio | no prédio            | 2      |
| Senhor da Guerra | na âncora      | na âncora        | na âncora | na âncora            | 7      |

O chefe acorda a qualquer hora, como os outros, quando alguém chega à âncora. Cotas por cidade (semente): 8–12 poleiros,
≤ 8 ninhos, 2–3 prédios infestados, 1 acampamento.

## 4. O chefe: o Senhor da Guerra (chefe 5) — "The Warlord"

**Papel.** O chefe humano e o único que pede **flanquear em grupo**: um escudo de choque na frente torna o ataque frontal
quase inútil; quem chega por trás bate de verdade. Alterna dois golpes telegrafados e chama reforços. Do dia 7 em diante, os
saqueadores saem do acampamento dele, e o que eles roubaram fica no baú.

**Onde e quando.** A **5ª âncora** (`BOSS5_X/Y/DAY` no `DESIGN`, fixa como as outras quatro), **dia 7** (entre o gigante,
dia 5, e a rafflesia, dia 8), num quadrante sem chefe e a ≥ 6.000 u das outras âncoras e do nascimento — escolhida no PR
com o `render:map` (candidato: o nordeste). O lote da âncora vira **`camp`** na geração, como as praças dos chefes viram
`plaza`: um **posto de controle abandonado** com cerca de alambrado e duas aberturas de ≥ 112 u, tendas (as da feira),
barris de óleo com fogo (luz de braseiro), sacos de areia (os mesmos do "bloqueio militar" do ROADMAP §3), uma picape parada
(cenário) e o **baú do saque**, fechado. Antes do dia 7 está vazio, de fogos apagados. No dia 7, como toda âncora, acorda
quando alguém chega a 900 u (`BOSS_LENGTH`): os fogos acendem (`LightSet`, que já existe — o acampamento ocupado se vê de
longe à noite) e sai o aviso de chefe (`Announce` BossSpawn, arg 5).

| Número              | Senhor da Guerra                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP                  | 8.000 × S(k) (os outros: 10.000), regenera 20/s (os outros: 30)                                                                                                           |
| **Escudo**          | arco frontal de 110°: dano ×0,15; de lado e por trás, inteiro; **abaixado** na mira da escopeta e no preparo da investida                                                 |
| Velocidade          | 120 u/s                                                                                                                                                                   |
| Investida de escudo | preparo **0,8 s** (bate o pé, recolhe o escudo), corre a 320 u/s por 200 u, 30 de dano e empurrão 9; a cada 5 s                                                           |
| Escopeta            | mira **0,7 s** (escudo de lado), 5 grãos × 8, cone de 30°, 380 u; a cada ~6 s, alternando com a investida                                                                 |
| Apito               | aos 75%, 50% e 25% do HP: 1 s de pose, **2 saqueadores** de cada vez (no máximo 4 vivos), saindo das tendas                                                               |
| Raio                | 30 u (o escudo até 44 u)                                                                                                                                                  |
| XP / moedas         | 1.000 / `COINS_PER_BOSS` (8) a cada participante (MP-15)                                                                                                                  |
| Troféu              | o baú abre (E, a revista de sempre): espingarda, munição de escopeta ×30, Steel ×4, Gunpowder ×6 (`BOSS_TROPHIES[5]`) e as pilhas que os saqueadores roubaram neste mundo |

**Rendição.** Com 0 de HP ajoelha, larga a escopeta (1,5 s) e foge pela cerca sem poder ser atingido; a âncora volta em
`BOSS_RESPAWN_DAY` (3) dias. "Ele voltou" explica o renascimento que os outros chefes têm sem motivo (P1). Conta como chefe
abatido para tudo o que conta chefe.

**Estados.** Guarda (no acampamento, escudo à frente) → luta (alterna investida e escopeta; apita nos limiares) → rendido.
Os golpes já nascem telegrafados (o pedido do ROADMAP §4 para os chefes), e com Reduzir Movimento a pose fica e o tremor sai.

**Contagem.** `bossKills`, placar Bosses, conquista **Warlord** (como as quatro dos chefes), título novo **Warbreaker**;
Apex Hunter não muda (§2.6). O modelo de economia do `src/shared/data/shop.ts` (chefes por hora) e as faixas do
`test:shop` são refeitos com o 5º chefe.

**Sprite.** Folha `bossWarlord` (+ Fill/Rim), células de 40 texels como o gigante, 32 direções em duas faixas: andar ×3,
preparo da investida, investida, mira, apito, rendido = 8 poses → 640 × 640 texels. Silhueta: um humano largo em equipamento
de choque achado na rua — capacete preto amassado com uma faixa de spray, **escudo retangular de policarbonato riscado e
remendado com fita**, a escopeta na outra mão, cartucheira e **uma placa de PARE como ombreira** (P4: veio da rua; e é o
vermelho de chefe da ART-14). A pose diz o golpe: escudo à frente = não adianta bater; escudo recolhido = vem a investida;
escudo de lado = vem o tiro. Liso: o círculo do chefe com um retângulo de escudo.

**Som.** Apito de duas notas, pancada de metal do escudo, passos pesados, a escopeta que já existe; a música de chefe do
`docs/AUDIO_PLAN.md`.

**Violência e cuidado.** Sem sangue (pano), sem morte (rendição). O acampamento não tem prisioneiro nem nada pior que tendas
e barris.

## 5. O que mudou da recomendação inicial, e por quê

- **Cão:** mantido (matilha, flanco, uivo que chama a horda), mais **crepuscular** e **sem morte** (os pets são cães).
- **Corvo/abutre:** **corvo**, a gralha-cinzenta, e o papel principal virou **alarme**; abutre não ataca vivo (P1). "Ataca
  de dia" e "não é barrado por parede baixa" mantidos, mais "dentro de prédio é seguro".
- **Ratos:** mantidos, mas o ninho é o **depósito de comida** do gerador, não o bueiro — o bueiro é decoração que só existe
  com a arte (ART-01) e não pode ser lugar de jogo.
- **Saqueador:** "rouba loot do acampamento" virou **disputar o saque dos prédios e arrancar uma pilha da mão**: não há
  depósito para roubar, e base sem dono no mundo não pode ser roubada (BEM-01). Faca e pistola mantidas, com mira visível.
- **Aranha:** mantida, justificada pela fauna mutante dos chefes e posta como **guardiã de prédio** com a teia avisando na
  porta; sem susto do teto; modo aracnofobia.
- **Chefe:** mantido (escudo, reforços, ponto novo no dia X = **dia 7**); **sem coquetel molotov** (fogo no chão seria um
  sistema novo de perigo de área) — a escopeta com mira visível faz o papel; a **rendição** explica a volta.

## 6. Rede

### 6.1 No fio: nenhuma mensagem nova, nenhum byte a mais (nota 29 do `protocol.ts`)

- **Tipo:** o `meta` guarda o tipo nos bits 0–2 e tinha o bit 7 reservado (e recusado). O bit 7 vira o **4º bit do tipo**:
  tipos 1..15, `ZOMBIE_TYPE_MAX` 5 → **10** (11..15 recusados). A mudança é dentro de `readZombie`/`writeZombie`, sem
  constante nova no topo do `protocol.ts` (nota 27: sem registradores); as constantes vão para o `mpConfig.ts`.
- **Os mesmos bits, outro sentido por tipo** (o decodificador só confere a máscara; quem lê é a vista de cada tipo):

| Campo          | Zumbis (1–5)     | Cão (6) | Corvo (7)   | Ratos (8)   | Saqueador (9)     | Aranha (10) |
| -------------- | ---------------- | ------- | ----------- | ----------- | ----------------- | ----------- |
| `meta` bit 3   | grande           | alfa    | —           | —           | pistola           | —           |
| `flags` bit 3  | pulando          | bote    | voando      | —           | sacola cheia      | bote        |
| `flags` bit 4  | investindo       | —       | mergulhando | —           | mirando           | erguida     |
| `flags` bit 5  | pavio aceso      | rendido | rendido     | dispersando | rendido           | —           |
| `flags` bit 6  | preparando cuspe | uivando | gritando    | —           | recarregando      | —           |
| `extra` (+1 B) | altura / cabeça  | —       | altura      | quantos     | progresso da mira | preparo     |

- **Consciência:** os bits 5–6 do `meta`, como hoje, para todos os tipos (as marcas da IA-05 valem para os novos).
- **Chefe 5:** `BOSS_TYPE_MAX` 4 → 5; os bytes crus do `BossSnap` (decisão 10) ganham sentido para o tipo 5: `flags` bit 0
  mirando, bit 1 apitando, bit 3 rendido (bit 2 flash e bit 4 investida como hoje); `phase` = preparo 0..255; `extra` =
  reforços vivos.
- **Fim de um não-zumbi:** rendido continua no snapshot com o bit de rendido até sair como `Despawned` (nada se desenha
  na saída); o que ele largou caiu na rendição (`ItemAdd` de sempre). A aranha morre com `ZombieDied` `Killed`, como um
  zumbi.
- **Morte do sobrevivente:** `DeathKind` 5 (Creature) e 6 (Raider) cabem nos 3 bits do `Announce` Died
  (`DEATH_KIND_MAX` 4 → 6), com `HurtBy` novos no golpe; perto do chefe vivo continua Boss. Analytics: dois valores a mais
  em `CAUSE_NAMES` (cardinalidade 7).
- **`Debris`:** materiais novos **no fim** da tabela do `src/shared/net/fxWire.ts` (fur, feather, cloth, web); um id
  desconhecido lê "impact". **`Sound`:** uivo, revoada, chiado, apito, pancada de escudo, teia rasgando no fim de `WIRE_SOUNDS`.
- **Teia rasgada / refeita:** `DoorSet` com o id **estático** da teia, global — o mesmo caminho do vidro da EDI-18 (nota
  23); o `WorldInit` leva as rasgadas desde a geração. **Fogos do acampamento:** `LightSet`. **Tiros inimigos:**
  `ProjSpawn`/`ProjEnd` de sempre, com `ownerSlot` nenhum.
- **C→S: nada.** A teia se rasga com golpe ou fogo (nenhum bit novo de E), o baú é a revista de sempre.
- **Interesse:** o corvo voando nunca está dentro de uma planta de prédio, então a regra 1 (telhado) não o esconde; o
  enxame de ratos tem o chiado pelo alcance (§3.3). O resto segue as regras de hoje (telhado, escuro, anéis).
- **Predição:** a teia reaproveita o `puddleSlow` e o `SelfFlag.Acid` que o cliente já adota do servidor; como a teia é
  da semente, o cliente pode prever a entrada sem esperar o flag se o `test:predict` medir divergência. A HUD diz "Web" e não
  "Acid" quando o cliente sabe que está numa teia (a causa da lentidão do ROADMAP 0).

### 6.2 Versão do protocolo e do save

Não há número de versão do protocolo: cliente e servidor são sempre a mesma build (a lista de servidores nunca junta builds
diferentes; save mais novo é recusado por `src/server/save/newerSave.ts`). A história do fio é a lista numerada no topo do
`protocol.ts`: isto é a **nota 29** (a 28 ficou com o ITM-10, o saque finito). O wire do espectador tem a própria versão e não muda. O save **não** sobe de versão
(§2.6). Nenhum nome guardado muda (os `ProjectZ_*`, atributos `pz_*`, campos de analytics: só valores novos).

### 6.3 Banda por cliente

Cada não-zumbi é um registro de 9 B (+1 com `extra`), como um zumbi.

| Cena                                                     | Hoje (`MULTIPLAYER.md` §4.7) | Com os novos                                                                                                                   |
| -------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Dia típico, 3 juntos, 25 zumbis à vista                  | ≈ 7–8 KB/s                   | + matilha (5) + bando (5) + 2 saqueadores no anel próximo ≈ 12 × 9,5 B × 20 Hz = **+2,3 KB/s** → ≈ 10 KB/s                     |
| Efeitos de um combate com eles                           | sangue 8 B                   | tufo (`Debris`) do mesmo tamanho no lugar do sangue; uivo/revoada ≤ 0,2/s × 8 B; tiros do saqueador ≤ 2/s × ~21 B ≈ +0,05 KB/s |
| Confiáveis                                               | —                            | drops (`ItemAdd`), teias (`DoorSet` de 6 B, raras), fogos do acampamento: desprezível                                          |
| **Pior caso** (6 juntos, noite, 120 zumbis à vista)      | ≈ 23 KB/s                    | **igual:** à noite só ratos (1 corpo por aglomerado) e aranhas paradas, o teto é o mesmo e cede à horda                        |
| Luta com o Senhor da Guerra (chefe + 4 reforços + horda) | chefe 14 B                   | igual: os reforços entram nos 150 e no `SNAP_ZOMBIE_CAP`                                                                       |

Servidor, saída no dia típico com 6: ≈ 6 × 10 KB/s; o pior caso continua 138 KB/s.

### 6.4 CPU por tick (6 jogadores, 60 Hz; meta p95 ≤ 6 ms, `MULTIPLAYER.md` §3.2)

| Etapa                            | Hoje (150 zumbis)        | Pior dia com os novos (126 zumbis + 24 não-zumbis)                                                                   |
| -------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Movimento integrado              | 0,8 ms                   | ≤ 0,8 ms: o corvo não colide, o enxame é 1 corpo                                                                     |
| Decisão de IA com LOD            | 1,0 ms                   | ≤ 1,05 ms: matilha (posições de cerco), saqueador escolhendo prédio a 2 Hz (~30 lotes), aranha presa                 |
| Sentidos                         | ≤ 24 raios por tick      | o mesmo orçamento de raios (`LOS_BUDGET`), dividido com os novos                                                     |
| Separação                        | 0,3 ms                   | ≤ 0,3 ms: corvos e ratos fora da separação                                                                           |
| Teias (6 sobreviventes por tick) | —                        | +0,01 ms (consulta na grade fina)                                                                                    |
| Zumbi encostando em saqueador    | —                        | +0,01 ms (≤ 4 consultas ao hash)                                                                                     |
| Replicação                       | 0,33 ms amortizado       | +0,01 ms (bits por tipo)                                                                                             |
| **Total**                        | ~3,5 ms médio, ~6 ms p95 | **+0,1–0,2 ms num dia cheio; a noite igual**, porque um não-zumbi ocupa a vaga de um zumbi e custa no máximo o mesmo |

Medir, não supor: `test:ai` [11] e `test:server-sim` (k) com o cenário 126 + 24 contra 150 da versão anterior (`PZ_SRC`).

### 6.5 Limites de entidades

| Limite                                        | Valor                                                                                                                                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hostis vivos no servidor (`MAX_ZOMBIES`)      | **150**, todos os tipos (o admin continua até 250)                                                                                                                               |
| Não-zumbis no servidor (`CREATURE_CAP`, novo) | **24**                                                                                                                                                                           |
| Por aglomerado                                | 1 matilha (≤ 5 + 1 a cada 2 sobreviventes além do primeiro), 1 bando (≤ 6), 1 grupo de saqueadores (≤ 2) + 4 reforços na luta do chefe, ≤ 2 enxames perto dos ninhos (1 à noite) |
| No servidor, por grupo                        | 2 matilhas, 2 bandos, 3 enxames, 4 saqueadores; aranhas: 1 por prédio infestado, acordada só com alguém a 600 u                                                                  |
| Chefes (`MAX_BOSSES`)                         | 2 ao mesmo tempo; o Senhor da Guerra é um deles                                                                                                                                  |
| Zumbis por snapshot (`SNAP_ZOMBIE_CAP`)       | 90, sem mudança, dividido com os novos (o mais perto primeiro)                                                                                                                   |

## 7. Servidor e simulação: o que muda

- `src/shared/data/zombies.ts` → linhas 6–10, ou `src/shared/data/creatures.ts` (novo) com as definições, `isCreature`,
  perfis de sentidos e horários; `src/shared/data/spawns.ts` (`BOSS_TROPHIES[5]`, sacola do saqueador, drops da aranha).
- `src/shared/game/entities.ts`: `ZombieType` 1..10, `createCreature`, campos opcionais, `createBoss` e `bossHitRadius` do
  tipo 5, `BOSS_EXP[5]`.
- `src/shared/sim/ai/`: `creatureBrain.ts` e `creatureTuning.ts` (novos), `zombieBrain.ts` (só o despacho), `perception.ts`
  (perfis), `noise.ts` (uivo 700, revoada 600 na tabela), `population.ts` (canal dos não-zumbis, tetos, poleiros e ninhos,
  prioridade da horda à noite, 5ª âncora), `bossBrain.ts` (`updateWarlord`), `flank.ts` (cerco da matilha), `context.ts`
  (ganchos de rendição e roubo).
- `src/shared/game/world.ts` (+ `townLots.ts`): lote `camp`, ninhos, poleiros, prédios infestados e teias (sólidos
  passáveis de tipo `web`, id estático), `bossAnchors` com a 5ª; `src/shared/engine/constants.ts` (`BOSS5_*`);
  `src/shared/game/physics.ts` (andar aéreo, `webAt`).
- `src/shared/data/deathCause.ts` (HurtBy e DeathKind novos, dicas da tela de morte), `stats.ts`, `titles.ts`,
  `achievements.ts`, `badgeIcons.ts`, `features.ts`, `lang.ts` — sempre linhas no fim.
- `src/shared/net/mpConfig.ts`, `protocol.ts` (nota 29, `readZombie`/`writeZombie`, tipo de chefe), `fxWire.ts`.
- `src/server/sim/`: `zombies.ts` (rendido, retirada), `combat.ts` (escudo, acerto sem sangue, rendido imune, área nos
  ratos, `ShotsHit` com inimigos), `progress.ts` (**`creditCreature` separado de `creditKill`**), `bosses.ts`,
  `population.ts`, `simulation.ts`, `items.ts` (saque do prédio pelo saqueador, ratos comendo item), `backpack.ts` (o roubo),
  `waves.ts`, `worldReset.ts`, `life.ts`, `turrets.ts` (torreta atira em todo hostil não rendido; crédito de máquina, só XP).
- `src/server/net/replication.ts` e `interest.ts` (bits por tipo, corvo e chiado), `src/server/save/stats.ts`, `titles.ts`,
  `achievements.ts`, `src/server/analytics/events.ts` (`CreaturesBeaten`, causas), `src/server/admin/adminWorld.ts` (spawn
  dos tipos 6–10 e do chefe 5, sem pagamento).

## 8. Cliente: o que muda

- `src/client/view/creatureView.ts` (novo): os cinco, liso e arte; `actorsView.ts` (espelho com rendido, altura, contagem,
  despacho por tipo); `charSheets.ts` e `charArt.ts` (layouts e `creatureArtLive` por folha); `bossView.ts` (o tipo 5);
  `zombieAwareness.ts` (marcas nos novos, a do corvo na altura dele, nenhuma no rendido); `fxView.ts` (os `Debris` novos);
  `townView.ts`/`worldView.ts` (teias da semente e o `DoorSet` delas, o acampamento); `townPropArt.ts` (barril com fogo,
  sacos de areia, baú, picape).
- Áudio: eventos novos no catálogo `src/shared/data/sounds.ts` e no mixer, vozes no orçamento.
- UI: dicas da tela de morte (UI-13), linhas da Statistics (UI-23), conquistas e títulos (dados), lista de spawn do painel de
  admin, a opção de aracnofobia na Settings. Nada no minimapa (UI-15: só o que o sobrevivente sabe; o acampamento aparece
  como lote da cidade).
- `src/client/net/prediction.ts`: a teia pelo flag de sempre (§6.1).

## 9. Testes e CI

- **Suíte nova `test:creatures`** (`tools/test-creatures.mjs`): o comportamento dos cinco e do chefe pelo servidor real —
  matilha cerca e debanda com o alfa, uivo ouvido a 700 u, cão nunca fere porta e não entra no fogo; corvo nunca entra em
  prédio, dorme à noite, revoada vira zumbi desconfiado; ratos fogem da luz, passam a madeira e não o aço, comem o item;
  saqueador revista, rouba só da lista, foge de dois, rendido não leva dano e devolve; aranha presa ao prédio, teia rasga e
  volta; chefe com escudo, apito e rendição; nada disso soma `zombieKills`. Entra na parte 3 do job `suites`
  (`tools/ci-suites.mjs`; o `check:suites` cobra) e na lista do `CLAUDE.md` (o `check:docs` cobra).
- **Estendidas:** `test:net` (tipos 6–10, bit 7, 11–15 recusados, chefe 5, DeathKind 5/6, flags por tipo, fuzz),
  `test:ai` e `test:server-sim` (custo contra `PZ_SRC`), `test:replication` (corvo sobre telhado, contagem no `extra`,
  rendido, banda do dia), `test:combat` (escudo, área, sem sangue, rendido imune), `test:waves` (a noite não perde
  vaga), `test:titles` / `test:stats` / `test:leaderboard` (o que conta e o que não conta, §2.6), `test:items` (roubo,
  drops, troféu), `test:backpack` e `test:save` (o roubo no espelho), `test:analytics` (causas, evento agregado),
  `test:body` (causa e dica da morte), `test:admin`, `test:seed` e `test:cache` (lugares da semente, em fatias = inteira),
  `test:world` (teia pelo `DoorSet`, saque do prédio), `test:predict` (teia), `test:world-art` (LEG-03, liso = golden, sem
  Instance por quadro), `test:awareness`, `test:audio`, `test:shop` (faixas com o 5º chefe), `test:reset` (acampamento e
  ninhos com o mundo novo), `test:settings` (aracnofobia), `test:nav` (textos na `lang.ts`).
- **Mundo:** regras `[auto]` novas no `tools/validate-world.mjs` (acampamento cabe no lote e tem duas aberturas de ≥ 112 u;
  ninho só em prédio de comida; teia só em prédio infestado e nunca dentro de cofre; poleiro dentro do mapa) — o
  `world-sweep` as roda em 120 cidades por push e 200 por semana.
- **Arte e som na CI:** `npm run art:world` gera as folhas (o job `assets` confere o drift, sobe e grava os ids);
  `npm run audio:sfx` os bancos. Um "creatures" no `tools/render-previews.mjs` põe os novos no comentário **Previews** de
  cada PR; o catálogo (`tools/render-catalog.mjs` §10) e `tools/render-characters.mjs` ganham as cenas novas.
- **Fora do Node:** registradores (`check:registers`, `check:luau` na CI) e um playtest no Studio antes de abrir (asset que
  não carrega, remote: só uma sessão local com o MCP do Studio).

## 10. Fatias (cada uma um PR mergeável, com testes e imagens)

| #   | Fatia                              | O que entra                                                                                                                                                                                                                  | Depende                    | Agente                              | Tamanho                                             |
| --- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------- | --------------------------------------------------- |
| F1  | **Fundação**                       | dados e `isCreature`, tipos 6–10, nota 29 do fio, tetos, `creditCreature`, linhas de `stats`/`TitleStat`, despacho e rendição genérica, canal da população atrás da chave, spawn do admin, liso de reserva dos cinco, marcas | —                          | **Opus** (rede, save)               | L: ~1.500 linhas + ~600 de teste; 1,5–2 agente-dias |
| F2  | **Cão feral**                      | cérebro (cerco, uivo, fogo, porta, debandada), horário, folha `creatureDog`, sons, conquista, dica                                                                                                                           | F1                         | Sonnet                              | M: ~900; 1 agente-dia                               |
| F3  | **Corvo**                          | voo, poleiros na semente (+ regra do mundo), revoada, mergulho, interesse sobre telhado, folha, sons                                                                                                                         | F1                         | Sonnet                              | M: ~1.000; 1 agente-dia                             |
| F4  | **Ratos**                          | enxame com contagem, ninhos na semente, tique, luz, comida, área no combate, folha de grupinhos                                                                                                                              | F1                         | Sonnet                              | M: ~800; 1 agente-dia                               |
| F5  | **Saqueador**                      | máquina de estados, faca e pistola com mira, roubo pela mochila do servidor, saque do prédio, rendição, folha, questionário conferido                                                                                        | F1                         | **Opus** (mochila, economia)        | L: ~1.600; 2 agente-dias; revisão independente      |
| F6  | **Aranha e teias**                 | prédios infestados e teias na semente, `DoorSet` da teia, lentidão, aranha presa, veneno, drop, aracnofobia                                                                                                                  | F1                         | Sonnet (Opus revê a predição)       | L: ~1.300; 1,5 agente-dia                           |
| F7  | **Senhor da Guerra e acampamento** | 5ª âncora, lote `camp` e props, cérebro (escudo, investida, escopeta, apito), rendição, baú, chefe 5 no fio, título e conquista, economia                                                                                    | F5                         | **Opus** (chefe, economia, gerador) | XL: ~2.200; 2–3 agente-dias; revisão independente   |
| F8  | **Abrir ao público**               | a chave, itens na Beta 0.1.0 do `changelog.ts`, thumbnails e `docs/promo/DESCRIPTION.md` se o visual mudou, questionário refeito, a fila limpa                                                                               | F2–F7 + playtest no Studio | Sonnet                              | S                                                   |

### 10.1 F1 entregue (2026-12-16): o que as fatias seguintes já encontram pronto

- **Dados:** `src/shared/data/creatures.ts` — `CREATURES` (uma linha por tipo, 6..10, que também é um `ZombieDef`:
  `zombieDef(t)` a devolve), `isCreature`, `surrenders`, `creatureDef`, `creatureKindBit`, `creatureOutAt` (horário),
  `CreatureType`. Cada fatia afina a **sua linha** (horários, grupo, teto, sentidos) sem mexer nas outras.
- **Corpo:** `createCreature(type, x, y, day, variant)` em `entities.ts` — todos os campos próprios nascem ali
  (`routed`, `routeT`, `variant`, `cbits`, `cextra`, `attackCd`, `group`, `homeX/Y`, `count`). Campo novo de uma fatia
  (a sacola do saqueador, a altura do corvo) nasce ali também.
- **Cérebro:** `src/shared/sim/ai/creatureBrain.ts` `updateCreature` é o esqueleto comum (sentidos com o perfil do tipo,
  memória e os quatro estados, andar, mordida com preparo segurada pela guarda, rendição ou morte). Uma fatia põe o
  cérebro do seu tipo num módulo novo (`dogBrain.ts`...) e o despacha no topo de `updateCreature` (o `zombieBrain.ts`
  só despacha tipo ≥ 6 e empresta `BrainKit`: separação, os raios do tick e a regra do alfa). Números em
  `creatureTuning.ts`.
- **Fio:** `src/shared/net/creatureWire.ts` — os bits por tipo já têm nome (`DogBit`, `CrowBit`, `RaiderBit`,
  `SpiderBit`); o cérebro escreve `z.cbits` / `z.cextra` e o servidor e o espelho do cliente já os levam. O bit 5
  (rendição) sai do hp sozinho. Nada no `protocol.ts` (sem registradores).
- **Rendição e crédito:** a 0 de hp o combate paga `progress.creatureBeaten` (XP, assistência, `CreaturesBeaten`,
  `RaidersRouted`, o bit de `CreatureKinds`, o analytics agregado); o cérebro rende o corpo e o tira em silêncio. Um
  golpe solta `hitDebris` da linha (pelo, penas, pano); a aranha sangra. Largar o que leva (F5) é um gancho em
  `surrender` do `creatureBrain.ts`.
- **População:** o canal natural (`Population.spawnCreatures`) já respeita horário, dia, grupo por aglomerado, teto por
  servidor, `CREATURE_CAP` e a MP-09, e põe no anel só as linhas com `place: "ring"`. As de `place: "seed"` (corvo,
  ratos, aranha) esperam a fatia que põe os lugares na semente: ela muda o `place` ou acrescenta o seu ponto de
  nascimento. A noite já tira o não-zumbi mais longe para a onda caber.
- **Cliente:** `src/client/view/creatureView.ts` desenha o liso de cada um; a fatia acrescenta a folha de pixel art e
  desenha por cima quando o id existe (como `charArt`). As marcas da IA-05 já valem (nenhuma num rendido); a altura do
  corvo nas marcas é da F3.
- **Imagem:** `node tools/render-creatures.mjs` desenha os cinco pelo `creatureView.ts` real (8 direções, o golpe e a
  rendição; `--hour 22` à noite com um lampião): `docs/art/enemies/reserve-day.jpg` e `reserve-night.jpg` são o liso
  de reserva da F1; cada fatia regrava com a sua folha.
- **Admin:** os cinco no painel de spawn (`shared/admin/worldOps.ts`), sem pagar nada; variantes (alfa, pistola) a
  fatia acrescenta.
- **Decisões da F1 (pela opção mais segura):** o "servidor do desenvolvedor" é só o **Studio** (a cidade própria e o
  Play solo de um admin ficam para quando houver como saber, no servidor, que o dono do servidor reservado é admin); o
  título **Warden** espera a F8 (o bit já conta); os **ratos** são um corpo de hp (10 por rato) até a F4 contar ratos;
  as dicas da tela de morte da F1 são só as verdadeiras com o esqueleto (porta fechada, a rendição).

Testes e imagens de cada uma (a CI roda tudo; a sessão só `node --check` e `prettier` nos tocados):

- **F1:** `test:creatures` (novo: rendição, tetos, despejo à noite, crédito separado), `test:net`, `test:titles`,
  `test:stats`, `test:replication`, `test:admin`, `test:analytics`, `test:waves`. Imagem: os cinco no liso de reserva.
- **F2 / F3 / F4:** `test:creatures` do bicho, `test:world-art` (LEG-03, liso = golden), `test:awareness`, `test:audio`; F3
  e F4 também `test:seed`, `test:cache` e `validate:world`; F3 `test:replication` (sobre o telhado); F4 `test:combat`
  (área). Imagens: poses em 8 direções, de dia e às 22h, na grama e no asfalto.
- **F5:** `test:creatures`, `test:items`, `test:backpack`, `test:save`, `test:combat`, `test:world`, `test:body`,
  `test:analytics`, `test:ai` (custo). Imagens: as duas armas, a mira, o rendido, lado a lado com um sobrevivente.
- **F6:** `test:creatures`, `test:predict`, `test:world`, `test:seed`, `test:settings`, `test:world-art`. Imagens: um
  prédio infestado de fora (a teia na porta) e por dentro, e o modo aracnofobia.
- **F7:** `test:creatures`, `test:net`, `test:titles`, `test:shop`, `test:leaderboard`, `test:analytics`, `test:reset`,
  `test:seed`, `test:world-art`, `validate:world` (e o `world-sweep`). Imagens: o acampamento vazio e ocupado à noite, as
  poses do chefe, o mapa com a 5ª âncora.
- **F8:** `test:changelog`, `test:nav`. Imagens: as thumbnails refeitas, se o visual mudou.

F2, F3, F4 e F6 correm em paralelo depois da F1 (cérebro, folha e testes próprios; a F1 já deixa o despacho e as tabelas de
bits prontos). No máximo 2 Opus ao mesmo tempo (`CLAUDE.md`): a F1 sozinha, depois a F5 junto com as Sonnet, depois a F7.
Cada PR leva as imagens do Previews e, para as poses, o `render-characters` em `docs/art/enemies/` (JPG ~1280 px) mandadas
ao dono; cada um avisa "para ver no Roblox: Actions → Publish to Roblox → Run workflow" — e, até a F8, que só o
desenvolvedor vê os novos.

## 11. Riscos

1. **Contagem contaminada** (§1): cachorro no Horde Breaker, no placar e no `BestNight`. A F1 testa que nada disso se mexe.
2. **Registradores do Luau:** `zombieBrain.ts` grande e `protocol.ts` cheio. Módulos novos, imports como namespace,
   `check:registers` e `check:luau` na CI.
3. **A noite perder vagas:** o despejo dos não-zumbis tem de ser medido no `test:waves` (a promessa de cada onda inteira).
4. **Legibilidade de bicho pequeno e escuro** (corvo, rato): gralha cinza, sombra do enxame, medidos na LEG-03; se não
   passar, a cor muda, não a barra.
5. **Saqueador lido como aliado** no co-op: sem mochila, sem placa, nunca azul, marca da IA-05, o lenço laranja. Medir com o
   dono num playtest.
6. **Classificação e bem-estar:** gente e bicho levando tiro. Rendição sem sangue, nada roubado fora do jogo, questionário
   refeito antes de abrir. A decisão final é do dono **[decidir com o dono]**.
7. **Pet × cão feral** (P3): a crista, a falta de dono e a marca separam; nunca usar a pelagem de um pet.
8. **Semente:** passos novos no gerador mudam toda cidade (aceitável na Beta, como o 2×) e os goldens do liso e do mapa —
   regravar de propósito, com a semente e o `test:seed` verdes.
9. **Interesse:** o chiado dos ratos é a única coisa escondida que soa; o corvo nunca revela interior porque nunca entra em
   prédio.
10. **Predição na teia:** pode dar um puxão de um RTT; medir no `test:predict` e prever pela semente se precisar.
11. **Arte em análise:** até a moderação aprovar, o liso aparece (ART-01); folha recusada fica liso.
12. **A ilha** (ROADMAP §0.5 item 2) vai mexer em parques, bordas e campo: as zonas de spawn falam em tipo de lote, não em
    coordenada, para andarem junto com o gerador; a 5ª âncora é revista se a ilha mudar os quadrantes.

## 12. O que NÃO fazer

- **Não** contar não-zumbi em `zombieKills`, Horde Breaker, Exterminator, Zombie Bane, Tracker, placar da MP-23 ou
  `BestNight`; **não** fazer o Apex Hunter exigir o 5º chefe.
- **Não** renomear `ZombieState`, `ZombieSnap`, remotes, atributos `pz_*` ou stores `ProjectZ_*` para caber "criatura".
- **Não** criar mensagem nova nem byte a mais quando um bit reservado resolve; **não** mexer em `SNAP_ZOMBIE_CAP` nem
  subir os 150.
- **Não** pôr lógica nova dentro do `zombieBrain.ts` nem constante nova no topo do `protocol.ts`.
- **Não** fazer zumbi caçar saqueador ou cão pela cidade (seria o flow field com fontes que não são jogadores, §3.3 do
  `MULTIPLAYER.md`); a ligação entre eles é barulho e contato. **Não** fazer facções lutando entre si.
- **Não** dar sangue nem morte na tela a gente e a bicho de verdade; **não** deixar atingir um rendido.
- **Não** deixar saqueador mexer em base, construção ou qualquer coisa de quem não está no mundo; **não** roubar
  equipado, arma, armadura, veículo, cosmético ou compra de Robux.
- **Não** pagar moeda por não-zumbi (MON-07b); **não** vender nada que mude esses encontros (repelente, isca, imunidade:
  MON-01).
- **Não** usar `math.random`, `os.clock`, ordem de `Map` ou libm para pôr ninho, poleiro, teia ou acampamento.
- **Não** criar item sem uso (CON-03): nada de "pele", "pena" ou "seda"; o que cai é o que já existe.
- **Não** fazer susto: aranha caindo do teto, corvo saindo da borda da tela na cara, saqueador nascendo na tela (MP-09).
- **Não** domesticar cão nem "isca de carne" agora: precisa de verbo novo (não existe largar item) e é outro projeto.
- **Não** pôr inimigo no minimapa (UI-15).
- **Não** abrir ao público sem o dono, sem o playtest no Studio e sem o questionário conferido.

## 13. Regras propostas para a bíblia (família INI; entram com cada fatia)

- **INI-01 [auto] Um teto só.** Os 150 da MP-09 contam todo hostil; no máximo 24 não-zumbis; à noite a horda tem a vaga.
  `test:creatures`, `test:waves`.
- **INI-02 [auto] Bicho de verdade e gente não morrem nem sangram na tela.** Debandam ou se rendem, largam o que levam e
  não podem mais ser atingidos; a aranha, mutante, morre como a horda. `test:creatures`, `test:combat`.
- **INI-03 [auto] O lugar vem da semente.** Ninhos, poleiros, prédios infestados, teias e o acampamento saem do gerador,
  iguais em servidor e cliente, em fatias e inteira. `test:seed`, `validate:world`.
- **INI-04 [auto] Nada disso é zumbi.** O crédito de um não-zumbi não toca `zombieKills` nem nada que se diz "zumbi".
  `test:titles`, `test:stats`.
- **INI-05 [auto + revisão] Se lê de relance, e nunca como aliado nem como pet.** Pixel art da ART-08, ΔE ≥ 35 em todo
  chão, marcas da IA-05; o saqueador sem mochila, sem placa e nunca azul; o cão feral com a crista. `test:world-art`,
  `test:awareness`.
- **INI-06 [revisão] Todo golpe perigoso se vê antes.** Bote do cão, mergulho, mira, bote da aranha, investida e escopeta
  do chefe têm pose, e o chefe também som; com Reduzir Movimento a pose fica.
- **INI-07 [auto + revisão] Ninguém rouba quem não está jogando (BEM-01).** O saqueador só nasce em volta de quem está no
  mundo, só leva uma pilha comum da mão e a devolve rendido. `test:creatures`, `test:items`.
- **INI-08 [auto] Custo.** Um não-zumbi custa no máximo um zumbi por tick, e o pior caso da noite não muda. `test:ai`,
  `test:server-sim`, `test:replication`.

## 14. Resumo em uma página

| Inimigo (tipo)                 | Papel                                     | Quando e onde                                                                | HP / dano / velocidade                                | Contra-jogada                                            | Fim                       | No fio                        | XP               | Fatia, agente, tamanho |
| ------------------------------ | ----------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- | ------------------------- | ----------------------------- | ---------------- | ---------------------- |
| Cão feral (6)                  | matilha que flanqueia; uivo chama a horda | 05–08 e 17–19, do dia 2; parques e quintais; 1 por aglomerado, 2 no servidor | 60 (alfa 110) / 6 (9) / **240 u/s**                   | porta, fogo, derrubar o alfa; só 2 mordem por vez        | debandada                 | tipo 6; `big` = alfa          | 8 / 20           | F2, Sonnet, M          |
| Corvo (7)                      | alarme do dia; passa por cima de tudo     | 07–18, do dia 2; 8–12 poleiros da semente; 2 bandos no servidor              | 15 / 2 por mergulho / 270 u/s                         | entrar, andar devagar, escopetada                        | debandada                 | tipo 7; `extra` = altura      | 3                | F3, Sonnet, M          |
| Ratos (8)                      | o de dentro de casa e da noite            | ninhos em prédios de comida (≤ 8); saem 19–05, do dia 2                      | 6–12 ratos / 2–3 a cada 0,6 s / 150 u/s               | luz e fogo, lâmina (3 por golpe), aço segura             | dispersam                 | tipo 8; `extra` = quantos     | 2/rato           | F4, Sonnet, M          |
| Saqueador (9)                  | rival do saque; arranca uma pilha         | 08–18, do dia 3; vem da borda (do dia 7, do acampamento); 4 no servidor      | 120 / 14 faca, 12 pistola / 180 u/s                   | ler a mira (0,7 s), recarga, dois fazem fugir, a horda   | se rende, devolve         | tipo 9; `big` = pistola       | 25               | F5, **Opus**, L        |
| Aranha gigante (10)            | guardiã de prédio; saque melhor           | 2–3 prédios infestados da semente, teia nas portas; dia 2, sempre            | 180 / 12 + veneno / 110 u/s, bote 420                 | ver a teia, luz, sair da linha do bote, ficar fora       | morre como a horda        | tipo 10; teia = `DoorSet`     | 40               | F6, Sonnet, L          |
| **Senhor da Guerra (chefe 5)** | o chefe que pede flanquear em grupo       | 5ª âncora, **dia 7**, o acampamento                                          | 8.000 × S(k) / 30 investida, 5 × 8 escopeta / 120 u/s | por trás e de lado; bater na mira e no preparo; reforços | se rende, volta em 3 dias | `BossSnap` tipo 5, bytes crus | 1.000 + 8 moedas | F7, **Opus**, XL       |

**Sempre:** os 150 contam todos (≤ 24 não-zumbis, a horda primeiro à noite) · nenhuma mensagem nem byte novo (nota 29:
bit 7 do `meta`, flags por tipo) · banda do dia +2,3 KB/s, pior caso igual (≈ 23 KB/s) · CPU +0,1–0,2 ms de dia, noite
igual · lugares da semente, decisões do servidor · nada conta como zumbi · gente e bicho de verdade sem sangue e sem morte ·
pixel art da ART-08 com liso de reserva · sons nossos · atrás de uma chave até a F8 · F1 (Opus) → F2/F3/F4/F6 (Sonnet, em
paralelo) e F5 (Opus) → F7 (Opus) → F8.
