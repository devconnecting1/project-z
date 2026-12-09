# Bíblia — parte 3: arte da cidade (ART-01..17) e inimigos (IA-01..06)

Resumo fiel de `docs/DESIGN_RULES.md` §11A e §11B (linhas 248–355; as regras LEG-01..05 ficaram no resumo 02). Escrito
em 2026-12-09 lendo o texto inteiro dessas regras. Onde algo é inferência minha, está marcado.

## Arte da cidade (§11A)

Origem: pedido do dono (2026-09-23), comparando com o Pixel Quest ("a cidade era retângulos de uma cor só"). O Pixel
Quest é a régua de **qualidade**, não de estilo: a arte é nossa, **gerada por código** (`tools/gen-world-art.mjs` →
`design/world-art/`) a partir da paleta de `shared/engine/colors.ts` (CON-01, CON-02). Antes × depois:
`docs/art/compare/` (`npm run render:map`, código real).

- **ART-01 [auto] Sem id de asset, nada muda.** Cada superfície/objeto só usa a textura se ela tem id
  (`client/view/worldArt.ts`); sem id, ou se o cliente não baixa nenhuma, desenha o método liso antigo **com as mesmas
  chamadas**. Os extras decorativos (bueiros, manchas de óleo, rachaduras, lixo, sangue seco, aparelhos de telhado,
  sombra do meio-fio) só existem com a arte. Prova: `test:world-art` §1 compara o hash das chamadas com os goldens
  `tools/golden/world-flat.json` (e `interiors-flat.json`, `characters-flat.json`, `bosses-flat.json`,
  `blood-flat.json`, `item-icons-flat.json`), regravados **de propósito** só quando o desenho liso muda (a regra lista
  cada regravação: letreiros, interiores, posto, vidro, cidade do dia a dia, entradas, árvores, praças). Textura que
  não carrega depois do preload é abandonada e o grupo volta ao liso (invisível pior que liso: P3/LEG-03).
- **ART-02 [revisão]** Pixel art de **4 u por texel** (sobrevivente ≈ 9 texels), `ResamplerMode.Pixelated`, superfícies
  grandes em `ScaleType.Tile` ancoradas no próprio canto, asfalto numa folha só ancorada no mundo. Luz de **forma** vem
  do canto superior esquerdo; o que anda com o sol (sombras, água do telhado, sombra de meio-fio) é calculado por quadro
  (LUZ-01).
- **ART-03 [auto]** A arte não repinta a paleta: cor média de cada textura de chão a **ΔE ≤ 6** da lisa; telhado, carro
  e copa são texturas **em cinza tingidas** (`ImageColor3`). `test:world-art` §6.
- **ART-04 [revisão]** Decoração só no chão, sem colisão (COL-02), nunca parecida com loot (LEG-01): lixo é papel, saco
  rasgado e papelão (sem lata/garrafa/mancha branca); sangue seco é vermelho-escuro (LEG-02).
- **ART-05 [revisão]** Poucos dias depois do surto: 30% dos quintais com grama um pouco alta; carros estacionados quase
  todos inteiros (6% arrombados, 2% queimados); abandonados em ângulo poucos (14 de 203 na cidade 7331), 30% queimados,
  45% com para-brisa estourado; estado por hash da posição (igual em todo cliente, nada guardado).
- **ART-06 [auto] Custo:** tela densa (centro, 1920×1080) com arte ≤ **10%** dos sprites do liso (carro: 3 sprites em
  vez de 9); nenhuma Instance após aquecer. `test:world-art` §3–4 (hoje ~155–158 contra ~249 lisos).
- **ART-07 [auto] Letreiros:** o prédio diz o que é pela fachada. Pergunta do dono (2026-09-23). Um letreiro por tipo,
  pictograma + cor de chapa (escola = livro no quadro-negro; hospital = H azul; posto = bomba grafite; farmácia = cruz
  verde; mercado = carrinho vermelho; mercadinho = saco com baguete; armas = pistola cáqui; roupas = camiseta; restaurante
  = prato entre garfo e faca; campus = chapa grená + telhado de ardósia, distinguidos pelo pictograma). **Sem letras e
  sem marca** (CON-02). Fica na parede da entrada, a 16 u do vão, dentro do contorno, **nunca sobre calçada** (esconderia
  zumbi, LEG-03). 24×16 texels (lojas) ou 32×20 (grandes), ≤ 17% da fachada. **Apagados à noite** (LUZ-02: energia caiu).
  Heliponto do hospital no telhado. Dados em `shared/data/buildingSigns.ts`; um gancho só (`drawSignage`).
- **ART-08 [auto] Personagens em pixel art** (sobrevivente, trajes, armas na mão, zumbis, pets): 4 u/texel, contorno
  quase preto de 1 texel, 3–4 tons. **Folhas de sprites com 32 direções pré-desenhadas** (11,25° por coluna;
  `tools/character-model.mjs`, `character-art.mjs`, `client/view/charSheets.ts`, `charArt.ts`) desenhadas em pé na
  tela; **não girar sprite** (Pixelated girado vira losango em escada e a luz giraria). Sobrevivente = **1 célula**
  (botas, torso, braços, cabeça), 3 passadas, 5 ângulos de golpe (−60°..+60°), 3 poses caído; só a arma é outro sprite.
  Custo (60 zumbis + 4 sobreviventes, 300 quadros): liso 507 sprites/1.251 Instances/952 escritas por quadro → arte 148
  sprites/404 Instances/315 escritas, **sem Instance após aquecer**. Cada grupo só usa a arte com **todas** as folhas
  com id. Folha ≤ 1024×1024. Rejeitado: grade de Frames por texel (horda de 60 passaria de 1.500) e braços/cabeça como
  sprites separados.
- **ART-09 [revisão]** Sobrevivente = azul de sempre (`COLORS.player`), cabelo castanho escuro, **mochila** nas costas
  (assinatura: nenhum zumbi tem). **Santa:** casaco vermelho, gorro com pompom atrás da cabeça, saco de brinquedos.
  **Zombie (fantasia):** trapos cinza-marrom, rosto verde sob peruca escura (verde ≈ metade do de um walker,
  `test:cosmetics` §7). **Cowboy:** chapéu de palha com aba mais larga que a cabeça (24 u), colete, saco de dormir.
- **ART-10 [revisão]** Cada zumbi se lê pela cor e silhueta (pele = `COLORS.zombie1..5`, roupa escura e rasgada, sangue
  escuro nas mãos/boca). Walker: braços esticados; grande (5% a partir do dia 3) = 1,4×. Spitter roxo curvado com saco de
  ácido verde que incha; Exploder vermelho-alaranjado com bolhas amarelas e pavio que pisca; Charger ocre de ombros
  largos que joga os punhos para trás ao investir; Jumper verde-água de pernas longas. Os cinco nascem (CON-03).
- **ART-11 [revisão]** Pets: pombo ardósia e branco, águia (asas sempre abertas), Carolina caramelo, Malamute (maior),
  Doberman. De cima, as **quatro patas saem da silhueta**; cão trota em 3 passadas.
- **ART-12 [auto] Interiores** (só desenhados com telhado aberto). Pisos por cômodo (madeira, carpete, quadriculado,
  azulejo, cerâmica, piso de loja, concreto), 5 texturas de piso refeitas (ΔE ≤ 6). **Móveis**: um **atlas**
  (`furniture.png`, `tools/furniture-art.mjs`, `client/view/furnitureAtlas.ts`), 4 u/texel, contorno de 1 texel, sombra
  assada, desenhado **virado para o lado do móvel antes de sombrear** (luz nunca gira), 1–3 aparências, versão por tipo de
  prédio; tamanhos = os que o planejador de `interiors.ts` pede; peça calculada = recortada do maior modelo. Tipo novo sem
  desenho entra como móvel de madeira genérico. **Paredes:** 2 sprites por parede (contorno+sombra do pé em 9-slice
  `wallShade`, e o reboco `wall`); batente pintado, janela com caixilho/peitoril e vidro inteiro ou quebrado. Custo: arte a
  **10%** dos sprites lisos (orçamento de 2026-09-24, `test:world-art` §4/§11), nenhuma Instance ao entrar/sair; a
  primeira versão estourou +15% numa casa (sombra do pé era um 3º sprite) e foi dobrada no sprite do contorno. LEG-03: pior
  piso walker 39,2 ΔE / sobrevivente 38,4; marcas da IA pior caso 3,08:1 (ponto azul no carpete). Colisão não muda
  (§11b: 5.626 peças em 5 cidades). Goldens `interiors-flat.json` regravados com vidro (EDI-18), cidade do dia a dia e
  igreja→prefeitura (CON-06).
- **ART-13 [auto + revisão] Ícones de item:** 97 ícones refeitos + 3 novos, 16×16, uma luz (canto sup. esq.), 3 tons por
  material, brilho de 1 px em metal/vidro, **contorno de 1 px no tom escuro do próprio material** (`ICON_OUTLINES`, tudo
  < 2% de luminância; pior 1,55:1 no ferro escuro), 12–14 px no lado maior. Diagonal de 45° para arma branca/ferramenta;
  **exceção: arma de fogo de perfil, cano à direita** (a 16 px a pistola girada vira faca). Parecidos se distinguem pela
  silhueta; munição pelo estojo; comida pela cor. **Grade 16×16 decidida; 24×24 recusada** (escadas 1,33 px de tela;
  dobraria os Frames). Custo sem atlas: 12–59 Frames por ícone (média 33,5, teto 80); com atlas, 1 ImageLabel. Até o
  `upload-art` o jogo desenha a arte nova com Frames, nunca o atlas velho com a arte velha. `test:icons`, `test:backpack`,
  `test:hud` 7.
- **ART-14 [auto + revisão] Chefes** (`tools/boss-model.mjs`, `boss-art.mjs`, `client/view/bossView.ts`): desenhados do
  tamanho em que são acertados (`bossHitRadius`). **Gigante** (investe): bloco de ombros 2× o walker, músculo vermelho,
  punhos de pedra; na arrancada joga os punhos à frente (silhueta "T"→pinça). **Ouriço** (leques de agulhas): domo de
  espinhos, dois olhos vermelhos. **Centopeia** (varre em corrente): 48 placas com um par de pernas cada, duas presas em
  gancho. **Rafflesia** (fixa, puxa): flor da largura de um carro, 5 pétalas, poço de dentes, 6 vinhas até 120 u (alcance
  do açoite). Todos saem do vermelho do chefe (`COLORS.boss`). Folhas `bossGiant`, `bossHedgehog`, `bossCentipede`
  (32 direções), `bossRafflesia` (12 batidas); elenco de 16 chefes 307 → 234 sprites sem UIStroke. LEG-03: gigante 38,
  ouriço 44, centopeia 53, rafflesia 40 ΔE no pior chão. A rafflesia (118 u de raio) cabe na praça de 560 u livres
  (`TOWN.BOSS_CLEAR`). **Pendente:** telegrafar os ataques e o aviso de mundo quando um chefe acorda (ROADMAP item 5).
- **ART-15 [auto + revisão] Sangue** (`tools/blood-art.mjs` → atlas `blood`, `client/view/bloodView.ts`): 44 células —
  _gota_, _poça_, _respingo_ (do atacante para o alvo, 8 direções). Na grade de texels da cidade, **sem contorno e sem
  halo**. Envelhece em degraus e **nada pisca** (Reduzir Movimento): molhado/brilhante 20 s, depois fosco, 5 degraus até o
  marrom de um dia de jogo (`COLORS.bloodDry`, ~605 s), some em 5 degraus até 905 s; cada degrau 1–2 escritas. No
  asfalto/grama/terra embebe (16% mais escuro, ¼ mais cinza). Gotículas no ar por baixo de todo corpo/item (`Z.decal+1`,
  LEG-03). Anel de 160 manchas (80 no Low); manchas a < 8/12/18 u se juntam; no Low as além de 80 vão direto ao
  esmaecer (300 s). **Correção de rede:** o evento `Blood` ganhou o bit 0x80 "sem direção" (antes ângulo 0 espirrava para
  +x em toda tela), e "um acerto é um sangue" (o `damageSink` jogava um segundo sangue pela direção do golpe anterior).
  Só gotas e poças pixeladas: nenhum pedaço/víscera ("Unrealistic" no questionário).
- **ART-16 [auto + revisão] Mobiliário da cidade** (`tools/town-prop-art.mjs` → atlas `townProps`, 362 células): feira
  (tenda de cumeeira com listras e sanefa; rasgada, cedendo, caída; mesas, caixotes, carrinho, food truck), poste,
  hidrante, caixa de correio, banco, ponto de ônibus, parquinho, quadra, galpão, piscina, cerca, banheiro químico,
  caçamba, andaime, colunas do banco, praças do centro (MOB-07). Mesmo pintor dos móveis; sombra de contato de 1 texel; o
  que fica em pé projeta também a sombra do sol (`shadowBox`). Tela mais cheia do centro: 285 → 134 sprites (liso 296).
  **Liso enxuto** (revisão e9b0fbb L5): ≤ 2 Frames por peça; lixo da feira só com arte. Cerca e barrotes são tiras.
- **ART-17 [auto + revisão] Entradas** (`client/view/entrances.ts`, atlas `entrances`: 836 células, 414 diferentes): cada
  tipo tem a sua (casa: porta pintada, almofadas, capacho, lampião apagado, aberta para dentro; loja: porta dupla de vidro
  aberta para fora, 30% com folha estilhaçada; restaurante/padaria: toldo enrolado; posto: adesivo; armas: grade
  arrombada; hospital: rampa, faixa amarela, portas automáticas travadas; escola/campus: escadaria e porta de aço com
  barra antipânico; banco: caixilho de latão; prefeitura: carvalho; delegacia: vidro aramado; quartel/oficina: portão de
  enrolar **desenhado enrolado**; porta de serviço genérica). **Só visual:** o vão de 112 u continua aberto; folha
  encostada na parede (fora, dentro) ou em esquadro **por dentro**; nunca em esquadro por fora; nunca na passagem (meio do
  vão −20 u por batente, 72 u para dentro, 48 para fora). **Exceção à COL-01:** a folha aberta é sólida de verdade mas não
  colide (como a cadeira). 5% das portas de casa arrancadas, 5% pregadas e arrombadas (só tocos de tábua, nunca tábua solta
  — pareceria loot). Camadas: degrau no `Z.floorDetail+1`; batente/folhas de dentro `Z.structure+2`; lintel `Z.roof+2`
  sempre dentro da pegada. Custo: ≤ 4 sprites no chão + 1 no beiral + 3 com telhado aberto.

## Inimigos (§11B)

Pedido do dono (2026-09-23): inimigos inteligentes e naturais, com estado visível (azul normal, dourado suspeitando,
vermelho perseguindo). O original: de dia só nota a < 50 px ou por ruído; à noite/chuva **todo zumbi do mapa** caça a
posição **ao vivo** através das paredes até as 7:00. Aqui tudo é do servidor (`shared/sim/ai/*`); o cliente só desenha o
estado do snapshot (2 bits).

- **IA-01 [auto] Olhos** (`perception.ts`): **520 u** de dia, cone **120°** (±60°; ±150° a < 150 u). Linha de visão
  barrada por **parede, porta fechada e barricada de ferro**; **não** por carro, lixeira, bomba, tronco, barricada de
  madeira, vidro. Escuro encolhe (×(1−0,75·escuridão) → **189 u** na noite mais escura); a luz do sobrevivente estica: é
  vista **130 u além do alcance** (brilho próprio 380, tocha 530, lanterna 690 u; facho 560 u ±45° vê a luz para qualquer
  lado). Visão noturna/Nocturnal são olhos, não luz. Chuva ×0,55; neblina até ×0,5; Stealth ×0,7. **Toque < 64 u** nota
  através de tudo. **Vislumbre:** além de 40% do alcance desconfia primeiro e só confirma após **0,3–1,5 s** (metade se já
  desconfiava). O alerta cego da noite **saiu**; a pressão da noite são as ondas. `test:ai` [1].
- **IA-02 [auto] Ouvidos** (`noise.ts`): chuva abafa para 60%, trovão mais 40% por 3 s, neblina não abafa. Tabela (u):
  sniper 1400 · metralhadora 1200 · fuzil/escopeta 1120 · buzina da moto 900 · motor da moto 400–900 (a cada 0,5 s) ·
  pistola 800 (silenciador 267) · torreta 800 · explosão 800 · construção destruída 650 · construir 450 · vidro
  quebrando 420 · batida de veículo 400 · lança-chamas 360 · golpe de zumbi em construção/vidro 300 · arma de choque 280 ·
  campainha 250 · correr 220 · choque de construção 200 · golpe num corpo 150 · porta construída 150 · andar 110 · arco,
  golpe no ar, recarregar, revistar: silêncio. Ruído diz **de onde veio**, nunca onde o sobrevivente está. Parede não
  segura ruído. O servidor gradua o tiro pela arma na mão (`gunNoise`). Não há banco/alarme de carro (mas ver a nota
  sobre o banco abaixo). `test:ai` [1b], [12].
- **IA-03 [auto] Quatro estados** (`memory.ts`): parado → **desconfiado** (80% do passo, vai ao lugar) → **procurando**
  (8 s, pulos até 180 u, 60% do passo) → desiste (1,2 s e volta a vagar); **perseguindo** enquanto vê. Perdeu a visão:
  0,7 s e vai ao **último lugar visto**, nunca à posição ao vivo. Inalcançável: 2,5 s sem chegar 20 u mais perto →
  procura; a ≤ 400 u de um sobrevivente usa o flow field (a porta, não a parede); quebrar construção conta como progresso.
  **Grito:** quem vê grita, acorda até **6** num raio de **420 u** (ficam desconfiados), recarga 9 s, máx. 2 gritos por
  tick. Ondas da noite: sempre perseguindo, atrás de parede. 7:00: quem não é de onda esquece. Especiais só agem no que
  veem. Os 10% que o original faz nascer "detectando" nascem desconfiados. `test:ai` [2], [3], [3b], [3c].
- **IA-04 [auto] Movimento natural, nunca mais rápido:** passo próprio (90–100% perseguindo; 80–100% dos 2/3 do original
  vagando), balanço 0,16/0,08 rad (nada a < 200 u do alvo), vira a 2,5/4,5/6 rad/s, acelera a 450 u/s² (tetos pela
  interpolação: um corpo virando a ω se afasta v·ω·t²/2 em linha reta; a 9 rad/s eram > 4 u). Vagando: pernas de 2–5 s
  (até ±1,8 rad), paradas de 0,8–2,4 s. Separação por hash espacial. `test:ai` [3d].
- **IA-05 [auto + revisão] O estado aparece** (`client/view/zombieAwareness.ts`): ponto azul (parado, só a ≤ 300 u),
  "?" dourado (desconfiado; procurando = o mesmo inclinando), "!" vermelho (perseguindo; menor após 1,5 s). Pixel art de
  4 u/texel, forma **e** cor (daltônicos leem pela forma), acima da cabeça, **nunca sobre um sobrevivente**, com o alpha
  do zumbi, escondida sob telhado fechado, pop de 0,2 s + aro de 0,35 s (Reduzir Movimento: só o aro). Contraste ≥ 3:1
  (pior 3,3:1, ponto azul no piso de madeira). **Exceção à LEG-02:** azul = "calmo" só aqui. O anel amarelo na captura do
  dono é a sobreposição do painel de admin, não do jogo.
- **IA-06 [auto] Custo:** olhar a 10/5/2 Hz por anel (§3.4 do MULTIPLAYER), escalonado por id, máx. 24 raios por tick,
  sentidos por sobrevivente em pool. `test:server-sim` (k), `test:ai` [11].

## Como isso se conecta

- A **ART-01** é o contrato de todas as outras: cada atlas novo (`trees`, `furniture`, `townProps`, `entrances`, `blood`,
  `itemIcons`, folhas de personagem e de chefe) tem liso equivalente, golden e id gravado pela CI (`assets.json`). Sem id,
  o jogo é o de antes; a CI (`docs/CI.md`) é quem sobe e commita os ids.
- ART-07, ART-17 e ART-12 dependem de EDI-03/09/10/14/18 (tipo do prédio, entradas, janelas, forma composta). ART-14
  depende de CON-03 (chefes ligados) e do telegrafar pendente (ROADMAP 5). ART-15 depende do evento `Blood` do protocolo
  (MULTIPLAYER §4) e de LEG-02 (cores de sangue). IA-01..05 dependem de LUZ-04/05 (luz do sobrevivente, clima) e do
  snapshot (2 bits de estado); IA-05 e a ART-12/17 compartilham a medida de contraste de `test:awareness` §2.
- O custo por quadro (pool de Frames, "nenhuma Instance após aquecer") liga tudo a `docs/research/performance.md` e às
  suítes `pool`, `light`, `world-art`.

## Recomendações

1. **Uma tabela de constantes por regra** [inferência]: ART-07/ART-17 e IA-01..03 espalham números em prosa (24×16/32×20
   texels, 72/48 u, 520/189 u, 420 u...). Apontar o arquivo da constante (como a bíblia já faz com `GAS_MIN`) evita a regra
   e o código divergirem em silêncio.
2. **Mover o histórico para fora do enunciado** [inferência]: a ART-01 é um parágrafo de ~4 KB só de regravações de golden
   (hashes de commit). Deixar a regra em duas linhas e o diário num `tools/golden/CHANGELOG.md` torna a regra legível.
3. **Telegrafar os chefes antes de tudo o mais da arte** (ROADMAP 5, pendente da ART-14): é a única parte da arte dos
   chefes que muda o jogo (morte justa); a pixel art já está pronta.
4. **IA-02 × banco (conferido no código):** a tabela e o cabeçalho de `src/shared/sim/ai/noise.ts` (linha 33) ainda dizem
   "não há banco nem alarme de carro na cidade", mas `src/server/sim/vault.ts` já manda o barulho do trabalho, da batida da
   porta e o alarme pela `emitSound` (EDI-24: alarme a cada 2 s por 90 s). Atualizar o comentário e listar os ruídos do
   cofre na tabela (a própria regra manda: "um alarme... entra primeiro nesta tabela").
5. **Cobrir a EDI-18 no Reduzir Movimento da ART-15:** o sangue já não pisca; manter a suíte `world-art` §13 também
   rodando com Reduzir Movimento ligado evita regressão futura.
6. **Medir o preload dos atlas no celular** [inferência]: há ~12 folhas/atlas novos (personagens, chefes, móveis, props,
   entradas, sangue, árvores, ícones); a regra "folha que não carrega volta ao liso" protege a correção, mas não diz o custo
   de largura de banda do primeiro carregamento. Medir antes do lançamento.
7. **Decidir o destino do liso** [inferência]: manter dois caminhos de desenho para sempre (liso e arte) dobra a
   manutenção e os goldens. Quando todos os ids estiverem aprovados e estáveis, avaliar reduzir o liso ao mínimo (fallback
   de falha de download) e podar os goldens.
8. **ART-17: tabela dos tipos de porta** [inferência]: a lista por tipo é boa para ler, mas uma tabela (tipo, folhas, abre
   para, desgaste) tornaria a conferência contra `entrances.ts` mecânica.
