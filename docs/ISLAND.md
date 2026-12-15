# A ilha (projeto)

Pedido do dono (2026-12-15): o mapa é um retângulo; "consegue fazer em forma de ilha, com florestas, campos e o que faça
sentido numa cidade real?". O dono aprovou "o que for melhor e fizer sentido". Este documento é o projeto; a
implementação é o item "A ilha" de `docs/ROADMAP.md` §0.5, em fatias. As imagens de costa estão em `docs/art/island/`
(`island.jpg`, `peninsula.jpg`, `archipelago.jpg`: esboços, não arte final).

## 1. Por que hoje é um retângulo

`shared/game/world.ts` gera uma **grade de 15 × 12 quarteirões** (30.080 × 24.320 u) cercada por uma faixa de floresta densa
e uma cerca (`border(...)`, ~linha 3588). Isso manteve a cidade igual em servidor e cliente (MP-26: a semente é a cidade),
fácil de validar (as regras `[auto]` do `validate:world` valem para toda a grade) e barata (poucos sólidos). Não existe
terreno fora da grade: a borda é um muro de mata.

## 2. A escolha: **A — uma ilha, costa irregular**

| Opção | Prós | Contras |
| ----- | ---- | ------- |
| **A. Uma ilha** (recomendada) | a mais legível no mapa-múndi; uma costa só para gerar e colidir; o horizonte é o mar; combina com o "Last Town" (a última cidade) | a floresta e os campos ficam todos no anel |
| B. Península com baía | uma baía de porto natural, estrada para "fora" | duas bordas diferentes (terra e água) e uma saída que o jogo não tem |
| C. Ilha principal + ilhotas | a base de um chefe numa ilhota | pontes/barcos para chegar: escopo grande, e as ilhotas só servem com travessia |

**Decisão:** A, com **uma ilhota** ao largo na fase B (o acampamento do Senhor da Guerra, `docs/ENEMIES.md` §4, se o dono
preferir fora da cidade) e **sem travessia de água**: o mar é intransponível (parede invisível na linha d'água, desenho de
água com ondas).

## 3. Regras de ouro (para não quebrar o resto)

1. **A cidade continua a grade 15 × 12, igual.** Nada do que `validate:world` checa na cidade muda; o anel é **novo** e
   tem regras novas, só dele.
2. **Determinismo MP-26:** o anel nasce da **mesma semente**, sem relógio, sorteio nem ordem de `Map` fora dela, e
   `test:seed` passa a cobrir o anel (servidor = cliente, em fatias = inteiro).
3. **Colisão barata:** a costa é um conjunto de **retângulos em degraus** (a mesma `SolidGrid`); a água não é um mundo
   físico, é a linha onde `moveActor` para. Meta: ≤ 600 sólidos novos por cidade.
4. **Nada de pathfinding novo para zumbi no anel:** os zumbis nascem na cidade (anel de spawn MP-09) e o campo de fluxo
   cobre só o que o gerador marca como transitável; o anel é transitável para o sobrevivente, mas o fluxo da horda
   continua na cidade (a mata e o campo ao redor são onde se foge, se caça e se coleta, sem horda permanente).
5. **Toda cidade existente muda** (aceitável na Beta, como no 2×): a semente passa a produzir o anel. Os golden de
   `world-art` e do `render-map` são regravados de propósito.

## 4. O que o anel tem (fase A)

Largura do anel: **6 a 9 quarteirões de terra** em volta da grade (a ilha cresce de 30.080 × 24.320 u para ~48.000 ×
40.000 u; o jogo não fica mais difícil de atravessar porque a horda segue o sobrevivente).

- **Costa:** contorno por ruído da semente (3 a 4 oitavas), suavizado em degraus de 32 u; **praia** de 2 a 3 células
  (chão de areia, sem prédios), depois o mar. Duas ou três **enseadas**.
- **Floresta:** manchas grandes (árvores do `trees.ts`, mais densas que as do parque), com **clareiras** (acampamentos
  abandonados, caça: loot de campo, fase B).
- **Campos e fazendas:** 2 a 4 **fazendas** (celeiro, casa de fazenda, cerca, trator/ceifeira como prop, fardos), lotes de
  plantação (faixas de cor), uma estrada de terra ligando cada fazenda à cidade.
- **Água interior:** um **lago** (e/ou um **rio** que desce ao mar) com **pontes** nas estradas; água = parede.
- **Orla/porto** (um lado da costa): cais de madeira, 2 a 4 barcos encalhados (prop), galpão de pesca, faróis.
- **Estrada de acesso:** as duas avenidas e 2 a 3 estradas principais saem da cidade e **cruzam o anel** até uma ponte/
  portão ou até a orla; **rodovia** como as que o mapa-múndi já desenha.
- **Marcos de campo:** torre d'água, antena, uma casa isolada, o galpão do cervo... cada um no máximo 1 por ilha, para o
  mapa-múndi nomear.

## 5. Zonas de cidade real (fase B)

A cidade deixa de ser "uniforme": a semente atribui **zonas** aos 9 bairros nomeados (UI-15) com uma **vocação**:
residencial (casas, parques), comercial (o centro: Downtown), **industrial** (perto do porto: armazéns, oficinas,
estacionamento grande), **institucional** (escola, hospital, prefeitura) e **verde** (parques, campo de esporte). Isso só
muda **a proporção** de prédios por bairro (os mínimos de CID ficam: uma cidade sempre tem remédio, comida, ferramenta,
a lei e duas lojas de armas); entra nas regras de `townProfile.ts`. A ilhota (§2) fica para a fase B.

## 6. Mapas e lobby (fase C)

- `mapModel.ts` ganha `water`, `beach`, `forest`, `field`, `lake`, `farm` (formas simples; as cores vêm de `mapColors.ts`
  derivadas de `COLORS`: UI-15); o mapa-múndi em tela cheia mostra a ilha inteira (o zoom 1× já cabe), o minimapa mostra
  praia, água e mata ao redor.
- O voo do lobby (`townFlyover.ts`) passa a incluir a costa (o primeiro plano é a cidade; a costa só aparece nos cantos).
- Nomes de lugar: o **mar** e a **ilha** ganham um nome da semente (como os bairros) só no mapa-múndi.

## 7. Custo, riscos e ordem

| Fatia | O que entra | Tamanho | Agente |
| ----- | ----------- | ------- | ------ |
| I1 | o anel: costa, praia, mar, parede d'água, floresta e clareiras, estrada de acesso; `test:seed`, `validate:world` (regras novas ANE-xx), `world-art` regravados | L | Opus (gerador, MP-26) |
| I2 | fazendas, campos, lago/rio com pontes, orla/porto, marcos | L | Sonnet, Opus revê a colisão |
| I3 | zonas de cidade (§5) e a ilhota | M | Sonnet |
| I4 | mapa-múndi, minimapa e voo do lobby com a ilha | M | Sonnet |

Riscos: (1) o **gerador** é um arquivo de 3.900 linhas e a F3/F4/F6 dos inimigos (`docs/ENEMIES.md`) também mexem nele
(poleiros, ninhos, teias na semente): **a I1 entra depois da F1 e antes das fatias que escrevem no gerador**, ou as duas
equipes mergeiam em sequência (nunca em paralelo no mesmo arquivo); (2) **banda e memória**: o anel aumenta o mundo ~2,5×
em área, e o interesse de rede e o `WorldView` só olham o que está perto (não muda a banda), mas o mundo guardado no
servidor e no cliente cresce (medir `GameGui inst`, memória e o tempo de geração em fatias do lobby: `test:cache`);
(3) o **limite de 200 locais por chunk do Luau**: tudo em módulos novos (`worldRing.ts`, `worldFarms.ts`...); (4) **todo
mundo muda** (regravar golden de propósito, uma vez por fatia); (5) o `validate:world` e o `world-sweep` precisam de
regras para o anel antes de a I1 ser mergeada (senão não há como saber se uma costa ficou boa).

**O que NÃO fazer:** água transponível, barcos jogáveis, zumbis permanentes na mata (o anel é cenário e caça, não segunda
cidade), anel com prédios (as fazendas são lotes pequenos e fixos, não bairros), mudar a grade da cidade.
