# A cidade orgânica (projeto) — sem ilha, no retângulo de sempre

**Decisão do dono (2026-12-16):** "Não vai ser mais numa ilha, vai ser mantido a forma original." A cidade continua no
**retângulo cercado de floresta** de hoje; o que muda é **o desenho das ruas e dos quarteirões dentro dele**, a lista que o
dono escolheu ("Isso que eu queria"): quarteirões de tamanhos muito diferentes, ruas menos regulares, avenidas diagonais e
curvas, bairros como regiões com nome. O projeto da ilha (v3, 2026-12-15) foi **cancelado**; este arquivo o substitui
(era `docs/ISLAND.md`). O esboço `docs/art/island/island.jpg` ainda mostra a **malha** que o dono aprovou; o contorno de ilha,
a água e o chão cinza dele **não valem mais**.

**Versão:** a ilha era da 0.2.0; a malha orgânica segue para a **0.2.0** até o dono dizer outra coisa (pergunta aberta, §6).
Nenhuma nota dela entra na entrada da Beta 0.1.0 (`DESIGN_RULES.md` UI-16c).

## 1. Por que hoje é uma grade

`shared/game/world.ts` gera uma **grade de 15 × 12 quarteirões** iguais (30.080 × 24.320 u) cercada por uma faixa de floresta
e uma cerca (`border(...)`). Foi o jeito de manter a cidade igual em servidor e cliente (MP-26: a semente é a cidade), fácil de
validar (as regras `[auto]` do `validate:world` valem para toda a grade) e barata. Pedido do dono (2026-12-15): "esses
quadrados da cidade são feios, não refletem uma cidade real".

## 2. A malha orgânica, dentro do retângulo

O retângulo, a floresta da borda, a cerca, o tamanho do mapa, a largura das ruas e o tamanho dos prédios **ficam**. Dentro:

1. **Subdivisão (BSP)** com sorteio da semente, **não uma grade**: quarteirões **de tamanhos muito diferentes**, pequenos e
   densos no centro, grandes na periferia (cerca de 80 quarteirões variados no lugar de 180 iguais);
2. ruas que **terminam em T ou em beco**, quarteirões que se fundem em **superquadras** (um parque, um pátio, uma escola),
   **praças** e **rotatórias**;
3. **avenidas diagonais e curvas** cortando a cidade (2–3), mais **um anel** (recomendação, §6: ele corre junto à floresta
   da borda, onde a ilha tinha a costa), **desenhadas como chão** (§2.1);
4. **bairros como regiões irregulares com nome** (Voronoi da semente, ainda 9), no lugar de posições na grade. Os nomes não
   aparecem no minimapa nem no mapa de tela cheia (UI-15, pedido do dono em 2026-12-16), mas continuam no modelo para o
   que precisa deles (saque por bairro, perfil da cidade).

### 2.1 O limite que não dá para fingir: colisão alinhada aos eixos

A física (`moveActor`, `SolidGrid`, paredes de prédio, o campo de fluxo da horda, a linha de visão) trabalha com
**retângulos alinhados aos eixos**. Por isso ruas curvas e diagonais existem como **piso e desenho** (rua não colide), e
**cada prédio segue sendo um retângulo** (ou um L/T/U de retângulos). A "cidade real" vem da variedade de quarteirões e
lotes, das ruas que não se cruzam em cruz, das avenidas que cortam, das praças e superquadras, não de ângulos. Colisão por
polígono é um projeto de motor à parte: **fora** deste.

As regras que supõem a grade (os 9 bairros por posição, o "avenida × avenida", o `townProfile`, a contagem por quarteirão,
as âncoras dos chefes nos quatro cantos) passam de "por posição na grade" para "por distância e por bairro", mantendo o
que o `validate:world` garante por lote e por prédio (alcance, janelas, esconderijos, loja essencial a uma distância
caminhável).

## 3. Chão e paleta

**Ficam os de hoje** (UI-15, `shared/engine/mapColors.ts` derivado de `COLORS`): a floresta da borda, o verde de parques,
quintais e canteiros, as ruas e os telhados. Sem água, sem praia e sem a paleta cinza da ilha. O mapa de tela cheia fica no
zoom fixo de 2× e sem nomes de bairro (UI-15).

## 4. O que muda de lugar sem a costa

Itens da lista do dono que dependiam do mar, e a leitura proposta (perguntas abertas, §6):

- **O anel da costa** vira um **anel junto à floresta da borda** (uma avenida de contorno).
- **O porto e a orla** viram um **pátio industrial / de cargas** na periferia: galpões, contêineres, guindaste,
  estacionamento grande, em quarteirões grandes.
- **Ruas que terminavam em cais, rampa ou ponte** terminam em **beco ou na cerca da floresta**.
- **A ilhota do Senhor da Guerra** (`docs/ENEMIES.md` §4) volta a ser um **acampamento murado num quarteirão grande da
  periferia**.

## 5. Regras de ouro

1. **Determinismo MP-26:** a malha nasce da **mesma semente**, sem relógio, sorteio nem ordem de `Map` fora dela; `test:seed`
   cobre a malha (servidor = cliente, em fatias = inteiro).
2. **Colisão barata:** nada de sólido novo além do que prédios, cercas e props já são.
3. **Nada de pathfinding novo para zumbi:** o campo de fluxo é o da cidade.
4. **Toda cidade existente muda** (aceitável na Beta, como no 2×): os golden de `world-art` e do `render-map` são regravados
   de propósito, uma vez por fatia.
5. **Regras novas antes da primeira fatia:** o `validate:world` ganha as regras da malha orgânica (nenhum quarteirão
   inalcançável, toda rua ligada à rede, nenhum beco sem saída mais curto que um carro de manobra, mínimo de lojas) e o
   `world-sweep` as roda em 120 cidades.

## 6. Fatias, riscos e perguntas abertas

| Fatia | O que entra                                                                                                                        | Tamanho | Agente                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------- |
| L0    | as regras `[auto]` da malha orgânica no `validate:world` (desligadas até a L1) e o desenho da malha em `tools/render-map.mjs`      | S       | Sonnet                      |
| L1    | a **malha orgânica** (BSP, bairros de Voronoi, superquadras, becos e ruas em T); `test:seed`, `test:world`, `world-art` regravados | XXL     | Opus (gerador, MP-26)       |
| L2    | as avenidas diagonais e curvas, o anel junto à floresta, praças e rotatórias, o pátio industrial                                   | L       | Sonnet, Opus revê a colisão |
| L3    | o acampamento do Senhor da Guerra num quarteirão da periferia (depende da F7 dos inimigos)                                         | M       | Opus                        |

Riscos: (1) o **gerador** é um arquivo de 3.900 linhas e as fatias dos inimigos também escrevem nele (poleiros, teias): **a
L1 entra antes delas ou em sequência, nunca em paralelo no mesmo arquivo**; (2) o **limite de 200 locais por chunk do
Luau**: tudo em módulos novos (`townLayout.ts`...); (3) **regras que supõem a grade** (âncoras de chefe, campus,
`townProfile`, posto em avenida): a L1 lista e corrige todas; (4) **toda cidade muda**.

**Perguntas ao dono** (com a recomendação de cada uma): (a) o anel vai junto à floresta da borda e o porto vira um pátio
industrial? Recomendação: sim, é o mais perto do que ele escolheu sem inventar uma costa; (b) a malha orgânica fica para a
0.2.0, como a ilha estava? Recomendação: sim, porque muda toda cidade e a Beta 0.1.0 já tem os inimigos novos.

**O que NÃO fazer:** prédios ou paredes em ângulo, água, uma ilha ou uma costa, mudar o tamanho do mapa, de quarteirão
mínimo, de rua ou de prédio, um layout que deixe lojas essenciais sem acesso.
