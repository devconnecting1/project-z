# A ilha (projeto, v4)

Pedido do dono (2026-12-15): o mapa é um retângulo; "consegue fazer em forma de ilha?". A referência foi mudando
(mapas de cidade de jogos de mundo aberto): primeiro **a cidade tem que preencher a ilha, sem retângulo**; depois **sem
grade de quadrados** (malha de ruas orgânica); por último (v4) **o campo ao redor tem vida**: **grama clara, floresta
escura, um planalto com relevo sombreado, lago, estradas escuras e cidades cinzas**. Este documento é o projeto; a
implementação é o item "A ilha" de `docs/ROADMAP.md` §0.5, em fatias. Esboço de **cores e zonas** (não arte final):
`docs/art/island/island.jpg`.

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

## 3. Cobertura do terreno e paleta (v4)

| Zona                                            | Chão (mundo e mapa)                                                                                                                                                           | O que tem                                                                                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Cidade** (a grande, com quarteirões variados) | lotes cinza-claros, **ruas cinza-escuras** (asfalto bem mais escuro que o lote: a referência desenha as ruas como linhas escuras), prédios azul-acinzentados com sombra curta | o que o jogo tem hoje, mais orla e porto                                                                              |
| **Vilas** (1–3 menores, na costa e no campo)    | o mesmo, com quarteirões grandes e esparsos                                                                                                                                   | 8–20 prédios, um posto, uma igreja/escola                                                                             |
| **Campo** (grama **clara**)                     | verde-limão suave, manchas de lavoura e pastos                                                                                                                                | fazendas (celeiro, cerca, trator), estradas de terra, caça, loot de campo                                             |
| **Floresta** (verde **escuro**)                 | mata densa, árvores do `trees.ts` mais juntas                                                                                                                                 | clareiras, cabanas, acampamentos abandonados; **tanto "escuro" quanto "espesso": é onde se perde o inimigo de vista** |
| **Planalto** (o parque nacional)                | verde mais escuro com **relevo sombreado** (§3.1)                                                                                                                             | trilhas, mirante, torre de incêndio, lago de montanha                                                                 |
| **Lago e rio**                                  | turquesa-claro                                                                                                                                                                | pontes nas estradas; parede (não se nada)                                                                             |
| **Costa**                                       | areia clara 1–2 células; **brejo** (verde-azulado, só desenho) nas baías rasas                                                                                                | orla, cais e porto no lado da cidade grande                                                                           |
| **Estradas**                                    | **cinza-escuras** (rodovia mais larga, com faixa clara no mapa), de terra no campo (marrom-claro)                                                                             | ligam cidade, vilas e ilhotas; **a moto e a bicicleta passam a valer muito**                                          |

O verde passa a existir **fora** da cidade (revisão da v2 do dono): a base **não** é cinza; o cinza é a cidade.

### 3.1 O mapa é relevo? E os prédios, são "3D"?

- **Hoje (UI-15):** o mapa é **plano**; os prédios têm **sombra curta** para baixo e à direita (mais longa nos altos), que
  dá a pista de volume ("quase 3D"), e **nenhum sombreado de colina** de propósito: a cidade é plana e inventar relevo
  mentiria. Isso continua valendo **na cidade**.
- **Com a ilha:** o **planalto** ganha **relevo sombreado** (hillshade): o servidor e o cliente derivam uma altura da
  **mesma semente** (ruído suave com uma elevação central) **só para pintar**: tons de verde mais claros/escuros pela
  inclinação (luz de cima à esquerda, como a arte) e **curvas de nível** discretas no mapa-múndi e no voo do lobby. **O jogo
  continua sem altura**: andar, atirar e a linha de visão não mudam; a floresta densa é o que esconde. É honesto: o desenho
  mostra o que o chão de fato é (mato e rocha em tons diferentes), não uma subida que o jogador não sente.
- **Prédios mais "3D" no mapa-múndi (opcional, fase I4):** acima do zoom 3×, desenhar a **fachada** (uma faixa mais escura
  de 2–4 px na borda baixa/direita, proporcional à altura de `LIFT_OF`), como as caixas dos mapas de referência; sem custo de
  Instance por quadro (as peças já existem, só mudam de tamanho/cor).
- **Em campo, no jogo:** nada muda (visão de cima, sprites planos, sombra já existente).

## 4. O que a ilha tem (além do que a cidade já tem)

- **Porto** (lado da cidade grande): cais, 2–4 barcos encalhados (prop), guindaste, contêineres, galpões.
- **Enseada com ponte** e **ilhotas** ligadas por um **aterro/ponte** (a referência tem "keys" com vilas na ponta sul): uma
  delas com o **acampamento do Senhor da Guerra** (`docs/ENEMIES.md` §4).
- **Campo e floresta como habitat** dos inimigos novos (`docs/ENEMIES.md`): cães e corvos no campo, aranhas nos prédios
  infestados e nas cabanas da mata, ratos no porto e nas vilas, saqueadores nas estradas e no acampamento.
- **Rodovia** circular ligando a cidade, as vilas e as ilhotas; **aeroporto/pista** só como cenário (sem avião) se sobrar
  orçamento, **não** na primeira versão.
- **Marcos:** farol, torre d'água, mirante do planalto, ponte; no máximo 1 de cada, para o mapa-múndi nomear.

**Tamanho:** a **cidade grande** fica do tamanho de hoje (balanceamento da horda intacto); o campo, a floresta e o
planalto são **área nova** (~2–2,5×), onde a horda **não** nasce (só os bichos e os saqueadores por regra própria): é
espaço de caça, coleta e fuga, não uma segunda cidade.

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

**O que NÃO fazer:** prédios ou paredes em ângulo (colisão por polígono: projeto à parte), água transponível, barcos jogáveis, zumbis permanentes fora da cidade, mudar o tamanho de quarteirão, rua ou prédio, uma costa que deixe lojas essenciais sem acesso.
