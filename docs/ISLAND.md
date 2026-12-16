# A ilha (projeto, v3) — atualização 0.2.0

**Versão: 0.2.0.** Decisão do dono (2026-12-16): os inimigos novos (`docs/ENEMIES.md`) entram na **Beta 0.1.0** e a ilha é da **0.2.0**; as notas dela só abrem a entrada 0.2.0 (id 2) quando o dono declarar a 0.1.0 terminada (`DESIGN_RULES.md` UI-16c).

Pedido do dono (2026-12-15): o mapa é um retângulo; "consegue fazer em forma de ilha?". Correção do dono no mesmo dia,
com a referência de um mapa de cidade de jogo de mundo aberto (terra cinza, prédios azul-acinzentados, água azul-turquesa):
**a ilha é cinzenta, sem coloração verde fora da cidade, e a cidade não pode ser literalmente um retângulo: ela tem que
preencher a ilha, com a base da ilha cobrindo o resto.** Este documento é o projeto; a implementação é o item "A ilha" de
`docs/ROADMAP.md` §0.5, em fatias. Esboços (não arte final): `docs/art/island/` (`island.jpg` é a escolhida).

## 1. Por que hoje é um retângulo

`shared/game/world.ts` gera uma **grade de 15 × 12 quarteirões** (30.080 × 24.320 u) cercada por uma faixa de floresta e uma
cerca (`border(...)`, ~linha 3588). Foi o jeito de manter a cidade igual em servidor e cliente (MP-26: a semente é a cidade),
fácil de validar (as regras `[auto]` do `validate:world` valem para toda a grade) e barata. Não existe terreno fora da grade.

## 2. A ideia certa: **a máscara da ilha vem primeiro, e a malha de ruas é orgânica, não uma grade**

Correção do dono (2026-12-15, 2ª): "esses quadrados da cidade são feios, não refletem uma cidade real". Uma grade 15 × 12 de
quarteirões iguais é a marca mais artificial do mapa. O gerador novo, dentro da máscara da ilha:

1. gera a **forma da ilha** da semente (contorno por ruído de 3–4 oitavas, enseadas, um cabo, a baía do porto);
2. gera a **malha de ruas por subdivisão** (BSP com sorteio da semente), **não uma grade**: quarteirões **de tamanhos
   muito diferentes** (pequenos e densos no centro, grandes na periferia e no porto), ruas que **terminam em T ou em beco**,
   quarteirões que se fundem em **superquadras** (um parque, um pátio, uma escola), praças e rotatórias; o que cai fora da
   máscara não nasce (esboço: `docs/art/island/island.jpg`, ~80 quarteirões de vários tamanhos no lugar de 180 iguais);
3. corta **avenidas diagonais e curvas** por cima (2–3 por ilha, mais um anel que acompanha a costa), **desenhadas como chão**
   (a pista é decoração e piso; **os prédios continuam retângulos alinhados aos eixos**, ver §2.1);
4. **os quarteirões da costa são cortados** pela linha d'água (lotes recortados, cais ou muro de arrimo de 1–2 células,
   **orla** com calçadão) e **as ruas terminam em cais, rampa ou ponte**;
5. o que sobra da máscara fora dos quarteirões é a **base da ilha**: terra **cinza**, uma faixa de praia clara e o mar (§3);
6. a **água é parede**: a linha d'água é um conjunto de retângulos em degraus na `SolidGrid`.

### 2.1 O limite que não dá para fingir: colisão alinhada aos eixos

A física do jogo (`moveActor`, `SolidGrid`, as paredes de prédio, o campo de fluxo da horda e a linha de visão) trabalha com
**retângulos alinhados aos eixos**. Por isso:

- **Ruas curvas e diagonais** podem existir como **piso e desenho** (e o mapa-múndi as mostra), porque rua não colide;
- **prédios diagonais ou redondos não**: cada prédio segue sendo um retângulo (ou um L/T/U de retângulos). A sensação de
  "cidade real" vem da **variedade** de tamanhos de quarteirão e de lote, das ruas que não se cruzam em cruz, das avenidas
  que cortam, da orla e do porto, dos parques e das superquadras, não de ângulos;
- **polígonos de colisão** (prédios em ângulo, ruas realmente curvas com meio-fio) seriam um projeto de motor à parte
  (a física, a luz, a visão, o fluxo e o `validate:world` mudam): **fica fora** deste projeto; só se o dono pedir depois.

Isso muda bastante as regras que supõem uma grade (os "9 bairros" por posição da grade, o "avenida × avenida", o
`townProfile`, a contagem por quarteirão, as âncoras dos chefes nos quatro cantos): a I1 reescreve o **layout**
(`townLots.ts`, `townProfile.ts`, o início de `world.ts`) mantendo o que o `validate:world` garante **por lote e por
prédio** (alcance, janelas, esconderijos, loja essencial a uma distância caminhável) e trocando o que era "por posição na
grade" por "por distância e por bairro" (os bairros viram regiões de Voronoi com nome, ainda 9).

## 3. Paleta e chão: cinza, sem verde fora da cidade

- **Chão da base da ilha:** concreto/asfalto/cascalho/rocha em cinzas (tokens novos em `shared/engine/mapColors.ts` e nas
  cores do mundo, derivados de `COLORS`: UI-15; contraste LEG-03 conferido). **Verde só onde há algo plantado na cidade:**
  parques, quintais e canteiros (como hoje), nunca a base da ilha.
- **Costa:** faixa de areia clara de 1–2 células, depois a água turquesa com ondas (decoração discreta, sem custo de
  colisão extra).
- **Arvoredo:** o que a bíblia já tem (árvores de rua, parque, quintal); **não** há floresta de borda nem campos. A
  vegetação extra fica para uma decisão futura do dono (hoje não).
- **Mapa-múndi e minimapa (fase I4):** a **paleta de referência**: terra cinza-clara, prédios azul-acinzentados (com a
  sombra curta que o mapa já tem), parques verde-suave, **água turquesa**, rodovias brancas; a legenda ganha **Water** e o
  nome da ilha/do mar aparece só no mapa-múndi. Isto **substitui** a paleta verde-escura atual (UI-15).

## 4. O que a ilha tem (além do que a cidade já tem)

- **Orla/porto** (um lado da costa, o lado de um bairro industrial): cais de madeira e concreto, 2–4 barcos encalhados
  (prop), guindaste, contêineres, galpões e estacionamento grande; é o "Downtown do porto".
- **Enseada/baía interna** (opcional, pela semente) com **ponte**: dá o desenho das ruas "em ilha dentro da ilha" que o
  mapa de referência mostra.
- **Rodovia** de borda (anel curto) quando a costa é longa.
- **Ilhota** ao largo (fase I3): o acampamento do Senhor da Guerra (`docs/ENEMIES.md` §4) com cais e **uma ponte levadiça
  quebrada**: chega-se por uma ponte reta de concreto (sem água transponível).
- **Marcos:** farol, torre d'água, ponte; no máximo 1 de cada, para o mapa-múndi nomear.

Sem fazendas, campos nem floresta (decisão acima): "tem que fazer sentido como cidade real **portuária e cinzenta**".

## 5. Regras de ouro (para não quebrar o resto)

1. **Determinismo MP-26:** a máscara e o corte nascem da **mesma semente**, sem relógio, sorteio nem ordem de `Map` fora dela;
   `test:seed` cobre a máscara (servidor = cliente, em fatias = inteiro).
2. **Colisão barata:** a costa é um conjunto de retângulos em degraus (a mesma `SolidGrid`); meta ≤ 800 sólidos novos.
3. **Nada de pathfinding novo para zumbi:** o campo de fluxo é o da cidade e para na água; os zumbis nascem no anel de
   spawn da cidade (MP-09).
4. **Toda cidade existente muda** (aceitável na Beta, como no 2×): os golden de `world-art` e do `render-map` são regravados
   de propósito, uma vez por fatia.
5. **Regras novas antes da primeira fatia:** o `validate:world` ganha as regras da ilha (a costa fecha, toda rua termina em
   cais/ponte/rampa, nenhum prédio dentro da água, nenhum quarteirão inalcançável, um porto por ilha, mínimo de lojas
   continua) e o `world-sweep` as roda em 120 cidades.

## 6. Custo, riscos e ordem

| Fatia | O que entra                                                                                                                                                                                                                   | Tamanho                                                                            | Agente                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------- |
| I0    | as regras `[auto]` da ilha e da malha orgânica no `validate:world` (desligadas até a I1) e o desenho da máscara e da malha em `tools/render-map.mjs`                                                                          | S                                                                                  | Sonnet                      |
| I1    | a máscara da ilha, a **malha de ruas orgânica** (BSP, bairros de Voronoi, superquadras, avenidas diagonais como piso), o corte da costa, a água como parede e o chão cinza; `test:seed`, `test:world`, `world-art` regravados | XXL (dividir em I1a máscara + costa sobre a grade de hoje, e I1b a malha orgânica) | Opus (gerador, MP-26)       |
| I2    | o porto, a enseada com ponte, o anel de costa, praças e rotatórias, marcos                                                                                                                                                    | L                                                                                  | Sonnet, Opus revê a colisão |
| I3    | a ilhota e a ponte do acampamento (depende da F7 dos inimigos)                                                                                                                                                                | M                                                                                  | Opus                        |
| I4    | a paleta de referência no mapa-múndi, minimapa e voo do lobby; a legenda com a água; as avenidas curvas no mapa                                                                                                               | M                                                                                  | Sonnet                      |

**I1a primeiro** (um ganho visível e seguro): a máscara e a costa cortando a grade de hoje, o chão cinza, a água como parede.
**I1b** troca a grade pela malha orgânica, a parte mais cara e mais arriscada (reescreve o layout que as regras `[auto]`
conhecem): só entra com as regras novas da I0 verdes em 120 cidades do `world-sweep`.

Riscos: (1) o **gerador** é um arquivo de 3.900 linhas e as fatias F3/F4/F6 dos inimigos também escrevem nele (poleiros,
ninhos, teias): **a I1 entra antes delas, ou em sequência, nunca em paralelo no mesmo arquivo**; (2) **o limite de 200
locais por chunk do Luau**: tudo em módulos novos (`worldIsland.ts`, `worldCoast.ts`...); (3) **regras que supõem o
retângulo** (âncoras de chefe, campus, `townProfile`, spawn de gasolina em avenida): cada uma lê a máscara; a I1 lista e
corrige todas, com `test:world` e `test:seed`; (4) **a água quase sem custo, a máscara não**: o mundo em memória cresce
pouco (a grade maior só mantém ~85 % dos quarteirões); medir geração em fatias do lobby (`test:cache`); (5) **toda cidade
muda**; (6) o **mapa** precisa de mais de uma cor de terra para não ser uma mancha: sombra curta dos prédios, rodovias
claras e o contraste com a água.

**O que NÃO fazer:** prédios ou paredes em ângulo (colisão por polígono: projeto à parte), água transponível, barcos jogáveis, zumbis permanentes fora da cidade, floresta e campos (decisão do
dono), mudar o tamanho de quarteirão, rua ou prédio, uma costa que deixe lojas essenciais sem acesso.
