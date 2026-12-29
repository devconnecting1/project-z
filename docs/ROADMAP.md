# Last Town — o que está na fila

Lista viva do que o dono pediu e ainda não foi feito, em ordem de prioridade. **Toda sessão lê esta página antes de
começar**, e quem terminar um item o tira daqui no mesmo PR (e registra a regra nova em `docs/DESIGN_RULES.md`).
Criada em 2026-09-25, antes de uma pausa de 2–4 dias do dono; tudo o que foi feito até ali já está na `main` (#48–#57).

## 0. O multiplayer tem de parecer instantâneo (playtest do dono com um amigo, 2026-09-25) — PRIMEIRO

O dono jogou com um amigo e relatou três coisas. Hipóteses a verificar **antes** de mexer (medir com `test:predict`,
`test:replication`, `test:smoothness`, `test:zombie-motion`, `test:input` sob latência de WAN e, se possível, um
playtest de 2 clientes no Studio):

- **O golpe no inimigo não é instantâneo** (o meu e o do amigo). O dano é do servidor (§2.3 do MULTIPLAYER.md), então
  o retorno visual espera a ida e volta. Recomendação: **o golpe se sente na hora no cliente** — o flinch, o sangue, o
  som e o número aparecem no quadro do golpe (predição de acerto), e o servidor só confirma ou desfaz (raro, com a
  rebobinagem que já existe); o golpe do aliado chega pelo fio sem esperar o próximo snapshot. Nunca dar dano
  pelo cliente (o servidor continua a fonte da verdade).
- **Voltar depois de morrer deixa o sobrevivente mais rápido.** Provável que **não** seja bug: a velocidade cai com
  fome (FOOD perto de 0 tira até 1,5), com dor de golpe recente (−1,5) e em poça (×0,5, LUZ-05); o corpo novo
  volta alimentado e sem dor, então parece "mais rápido". Confirmar pelos números (`recalcMoveSpeed`,
  `shared/game/player.ts`) e, se for isso, **mostrar a causa** na HUD (um ícone de fome/dor/lama quando a velocidade
  cai) em vez de mudar a regra.
- **Às vezes anda lento ou é "puxado" em certos pontos explorando.** Três suspeitos, em ordem: (1) **poça de chuva**
  (×0,5, invisível demais?); (2) **reconciliação** da predição puxando de volta (cliente e servidor discordando da
  colisão — por exemplo um sólido do mundo que só um dos lados tem, ou o streaming da cidade); (3) queda de quadro
  no renderer ao entrar num trecho pesado. Medir cada um e corrigir a causa, não mascarar.

## 0.1 Creator Rewards (lembrar sempre; o dono pediu, 2026-09-25)

<https://create.roblox.com/docs/creator-rewards> — o Roblox paga o criador por engajamento, sem venda:

- **Daily Engagement:** 5 Robux por dia por **Active Spender** (quem gastou ≥ US$ 9,99 em 60 dias) que joga **10+
  minutos** no dia, se o jogo for uma das **3 primeiras** experiências que ele abre naquele dia. Automático desde
  2025-07-24.
- **Audience Expansion:** 35% das compras em Robux (até US$ 100) de quem é **novo ou volta** ao Roblox por um **link
  direto ou busca** que leva ao jogo e joga 10+ minutos. Exige conta com ID verificado e DevEx válido (conferir no
  Creator Dashboard → Settings → Eligibility).
- **O que isso pede do jogo (decisões de design que ajudam, sem truques):** a primeira sessão tem de passar de 10
  minutos com gosto (onboarding curto, o primeiro dia divertido, a primeira noite como meta); motivo para abrir o
  jogo **cedo** todo dia (a cidade do servidor avança, recompensa diária honesta, eventos); link de convite para
  amigos (Audience Expansion vem de link/busca: o botão de convidar amigos e a página da loja bem feita). Nada que
  prenda o jogador contra a vontade (BEM-01..08). Métricas em Creator Dashboard → Monetization → Creator Rewards;
  ligar ao funil do `docs/ANALYTICS.md` (sessões de 10+ minutos).

## 0.3 Não enxergar através das paredes (pedido do dono, 2026-09-25) — recomendações

Hoje o telhado esconde o interior de quem está **fora** (EDI-04), mas quem está **dentro** vê o prédio inteiro, todos
os cômodos, e de fora da rua para dentro de outro prédio pela linha dos olhos nada é cortado. Os zumbis já **não**
enxergam através de paredes (IA-01, `perception.ts blocksSight`); o sobrevivente deveria seguir a mesma regra.

- **Linha de visão do sobrevivente (recomendado):** calcular o que ele vê a partir do corpo (o mesmo `blocksSight`
  dos zumbis: parede e porta fechada tapam; **janela deixa ver** (EDI-18), móvel baixo não tapa). O que está fora da
  visão fica **escurecido** e **sem zumbis, itens soltos e outros atores** desenhados; o chão e as paredes continuam
  visíveis como memória (o jogador não se perde). Dentro de casa, o cômodo em que ele está e o que se vê pela porta
  aberta; os outros cômodos ficam escuros até ele entrar.
- **Aliados:** a placa de nome e o ponto do aliado continuam sempre visíveis (é co-op), mas o que o aliado vê não
  passa para mim.
- **Como desenhar:** usar a camada de luz da noite que já existe (o mapa de luz, `test:light`) como máscara da
  visão, para não criar Instance por quadro; sombra calculada em grade (shadowcasting) poucas vezes por segundo, só
  perto do jogador. Respeitar Reduzir Movimento (sem piscar) e a legibilidade LEG-03.
- **Anti-trapaça (depois):** o servidor pode deixar de mandar zumbis que o jogador não vê (§4.3 interesse), para
  ninguém "tirar" a máscara no cliente. Começar pelo cliente, medir, e só então mexer no fio.
- **Por que faz sentido:** dá medo de verdade ao abrir uma porta, deixa a lanterna e as janelas importantes, e é o
  mesmo que os zumbis já sentem. Documentar como regra nova na bíblia (visão do sobrevivente) e testar em
  `test:world-art`/`test:light` (sem churn, contraste) e num playtest.

## 0.4 Construir em qualquer lugar, com rotação (pedido do dono, 2026-09-25) — recomendações

Hoje barricadas, torretas e outras peças se põem **por tile** (grade), sempre na mesma direção. O pedido: pôr em
qualquer lugar e poder girar.

- **Posição livre, com ajuda:** a peça segue o cursor/dedo com passo fino de **8 u** (livre de verdade vira
  frestas de meio corpo, EDI-11), e **encaixa sozinha** quando chega perto de uma parede, de outra peça ou de uma
  porta (alinha de ponta a ponta — a barricada em fila fecha sem vão). Segurar Shift (ou um botão no toque) desliga
  o encaixe.
- **Rotação:** tecla **R** (e Q/E para os dois sentidos), botão de girar no toque e no controle (um gatilho).
  **Começar com 90°** — o corpo da peça continua um retângulo alinhado, sem mexer na física (`moveActor`, raycast,
  flow field e o mapa de luz já tratam retângulos). **45°** só depois de medir: pede colisão por caixa girada (OBB) em
  movimento, tiro, visão dos zumbis (`blocksSight`), flow field e construção, com custo por tick.
- **Torreta:** a rotação escolhe para onde ela aponta de início e o **arco que vigia** (por exemplo 180° à frente),
  e aparece como um leque transparente enquanto se posiciona — decisão tática de verdade, não só visual.
- **Regras (o servidor decide, como hoje):** a pré-visualização mostra verde/vermelho; o servidor valida a mesma
  coisa (dentro do alcance, sem sobrepor corpo, carro, móvel ou outra peça, sem fechar a única saída de um prédio
  nem prender outro sobrevivente, sem bloquear porta de quem não é do grupo) e recusa com o motivo. O fio: o verbo
  `Place` do Bag (nota 26 do protocolo) ganha x/y finos e um byte de ângulo; `test:world`, `test:backpack`,
  `test:net`, `test:ai` (a horda contorna e ataca a peça girada) e um teste de fresta EDI-11 com peças livres.
- **Desfazer:** recolher a peça recém-posta devolve o material inteiro por alguns segundos (erro de clique não
  custa caro); depois, o valor normal.

## 0.5 Fila do dono (atualizada em 2026-12-15; o que já foi feito sai daqui)

**Feito e no ar (na Beta 0.1.0):** a janela **Statistics** (UI-23: busca, cinco seções, os números contados no servidor; desde 2026-12-22 com o **Records dentro** — quatro destaques, a Collection com barras, This life, tocar numa linha explica o número —, aberta a todos, com Account, Journey, Combat e Loot só para o desenvolvedor até o dono abrir `PUBLIC_FEATURES.stats`), mapa 2×, o **mapa em tela cheia estilo GTA** (UI-15: cobre a tela e a HUD, arrastar, zoom em quatro passos, Center, legenda recolhível) e o minimapa (com a plaquinha MAP), janela Updates (só para o jogador), cidades dinâmicas, HUD de toque, painel de admin só na partida (colocar com o dedo), tela inicial como tela de carregamento, reset de dados, tela "You died" sozinho, chat no lobby, "In development" para o público (Loja, Wardrobe, Achievements, títulos; o Wardrobe já tem as **20 roupas de sobrevivente**, 18 à venda e 2 ganhas nos dias 15 e 50, sem a de zumbi, ART-09, e mais 2 de Natal (Elfo e Suéter de Natal) à venda só enquanto o mapa está no Natal, TEM-05, só o desenvolvedor vê até o dono abrir `PUBLIC_FEATURES.wardrobe`), **salas** (cliente e servidor, abertas a todos desde 2026-12-16: o servidor público é só o ponto de encontro e o botão Rooms mora na tela Survivor, `docs/ROOMS.md` §8 decisão 3), trailer com gameplay simulado e o workflow `Trailer`. **Tema de Natal no mapa** (TEM-01..TEM-07, 2026-12-16/18): neve, pisca-pisca, pinheiros enfeitados, gorros na horda e nos chefes, neblina sempre que neva, telhados com a cor na beirada, ruas limpas com neve no meio-fio, calçadas varridas e o mapa e o minimapa nevados; volta ao normal mudando `MAP_THEME` em `src/shared/data/theme.ts`.

**Fila, na ordem:**

0a. **Pets (pedido do dono, 2026-12-22; o próximo a fazer, ponto de retomada em `docs/RESUME.md`):** redesenhar os 6 pets de hoje e criar 18 novos (24 no total), na pixel art do jogo, com antes × depois de cada parte. Depois: o dono decide abrir `PUBLIC_FEATURES.stats` (a tabela completa do Statistics).

0. **Ordem trocada pelo dono em 2026-12-16** (detalhes em `docs/RESUME.md`): a noite sem ondas (IA-07, este PR: sai da fila ao entrar) → **skins humanas**: 20 roupas no Wardrobe, sem a de Zumbi, mais duas exclusivas (dia 15 e dia 50 do mundo), por enquanto só para o dono → **veículos variados + áudio** (a trilha com página para ouvir cada faixa; os veículos entraram em 2026-12-16, VEI-06) → **quarteirões variados (#85)**, parado em `claude/backup/quarteiroes-variados-wip`.

1. **Inimigos novos: cinco que não são zumbis e um chefe** **(entram na Beta 0.1.0)** (pedido do dono, 2026-12-15; projeto em `docs/ENEMIES.md`, nada implementado): **cão feral** (matilha do amanhecer e do entardecer, mais rápida que você; o uivo chama a horda), **corvo** (o alarme do dia, passa por cima de muro e barricada; dentro de prédio é seguro), **ratos** (enxame dos depósitos de comida; à noite passa sob a madeira, e quem segura é a luz), **saqueador** (rival humano do saque, de faca ou pistola com a mira visível; arranca uma pilha e a devolve rendido) e **aranha gigante** (guardiã de prédio, teia na porta, saque melhor); chefe: o **Senhor da Guerra** no acampamento dos saqueadores, dia 7 (escudo: pede flanquear em grupo; se rende e volta em 3 dias). Gente e bicho de verdade não sangram nem morrem na tela (debandam ou se rendem); tudo no caminho dos zumbis (tipos 6–10), sem mensagem nem byte novo no fio, dentro dos 150 (≤ 24 não-zumbis, a horda primeiro à noite), e nada conta como zumbi. Oito fatias, atrás de uma chave até o dono abrir: F1 a fundação (Opus); cão, corvo, ratos e aranha em paralelo (Sonnet); saqueador e chefe (Opus); F8 abre ao público com o questionário refeito. **Decidir com o dono:** os seis, a rendição no lugar da morte e o dia 7.
2. **Equilíbrio da horda por jogador** (perguntas do dono, 2026-12-15): (a) **por que, com muitos inimigos juntos, para de surgir ao explorar:** a cota ambiente de cada grupo conta _todos_ os zumbis dele, inclusive os que já o perseguem (`c.walkers`), e o diretor de ritmo (pico → alívio → subida) baixa a cota depois de um pico; somado ao teto de 150 zumbis por servidor (MP-09), uma horda grande "enche" a cota e nada novo nasce até ela cair. É de propósito (evita pilha infinita), mas parece bug; proposta: a cota ambiente passa a contar só os que **não** estão caçando, mantendo o teto por grupo (40·S(k)) e o do servidor, e o alívio do diretor fica visível; (b) **mais inimigos com mais jogadores:** hoje S(k) = 1 + 0,5·(k−1) por grupo de jogadores juntos e teto fixo de 150; proposta: S(k) = 1 + 0,75·(k−1) e teto do servidor = 150 + 25·(jogadores − 1), medidos em `test:server-sim` / `test:replication` (CPU e banda com 6 jogadores) antes de mudar, e MP-09 atualizada em `DESIGN_RULES.md` com os números medidos. Um agente (Opus: rede e balanceamento) faz depois dos inimigos novos, para medir com eles.
3. **Chefes que atravessam paredes** (pergunta do dono): `bossBrain.ts` move o chefe em linha reta sem colisão com sólidos (herança do jogo original; a serpente só é presa aos limites do mapa). Proposta a aprovar: o chefe passa a ser **bloqueado por prédios e muros** e a andar por um campo de fluxo de chefes (células maiores, só ruas e pátios), e **destrói barricadas, portas e construções de madeira** do jogador no caminho (uma ameaça real à base, sem atravessar prédios); a serpente segue o mesmo caminho com o corpo. Custa: `bossBrain.ts` (compartilhado cliente/servidor), um flow field de raio grande, testes `waves` / `server-sim` e as regras de chefe da bíblia (CON-03).
4. **As salas no jogo publicado:** o teste ao vivo com 2–3 contas (roteiro em `docs/ROOMS.md` §11); `MaxPlayers` do place = **32**; medir 8 sobreviventes; e o servidor deixar de admitir `EnterWorld` no servidor público (hoje só o cliente não oferece a cidade ali; os testes de integração usam o público como cidade e precisam de outra cidade de teste antes).
5. **O memorial em pixel art** e as 15 correções da auditoria de arte (`docs/ART_AUDIT.md` no worktree do agente): monumento, grove/garden, barricadas e portas, fogueira × braseiro, ícones repetidos, estados das máquinas à noite.
6. **Sons que faltam** e a **trilha** (`docs/AUDIO_PLAN.md`, SND-09): ~~combate em camadas, chefe~~ (feitos em 2026-12-16, `tools/gen-music.mjs`); ~~golpe, dor, morte, morte do zumbi, vidro e explosão sem som do motor~~ (feitos em 2026-12-16, banco `combat`, SND-10); ~~título (com guizos no tema de Natal)~~, ~~noite, amanhecer (valsa no Natal)~~ e combate e chefe no mesmo estilo (feitos em 2026-12-28, `tools/music/`); faltam entardecer, morte; golpe e quebra de barricada, passos por superfície, alerta de munição baixa; máquinas, cofres, zumbis especiais, cachorro/pet.
7. **Imagens nas notas de atualização** (a janela Updates com figuras das mudanças, geradas pelas ferramentas de render).
8. **QA automático semanal** (varredura de telas em vários celulares, sobreposição, input preso) e a **configuração do Creator Hub** por workflow com a chave do GitHub (nome, descrição, MaxPlayers, produtos, passes, emblemas; o questionário de idade só pelo site).
9. **Do dono, no Creator Hub:** questionário de idade (Blood → Present/Mild) e reenviar; publicar pelo workflow **Publish to Roblox**; chave `ROBLOX_PUBLISH_API_KEY` separada.
10. **A cidade orgânica, sem ilha — versão 0.2.0** (pedido do dono, 2026-12-15; **a ilha foi cancelada pelo dono em 2026-12-16**: "não vai ser mais numa ilha, vai ser mantido a forma original"; projeto em `docs/TOWN_LAYOUT.md`): o retângulo cercado de floresta fica, e **dentro dele** a malha de ruas vira orgânica (quarteirões de tamanhos muito diferentes, pequenos no centro e grandes na periferia; ruas em T e becos; superquadras, praças e rotatórias; avenidas diagonais e curvas como piso; bairros como regiões com nome; prédios seguem retângulos alinhados aos eixos). Sem água, costa nem chão cinza. **Decidir com o dono:** o anel junto à floresta e o porto como pátio industrial, e se fica mesmo na 0.2.0. Fatias L0–L3; a L1 depois da F1 dos inimigos e antes das fatias que escrevem no gerador. **Feito em 2026-12-28 (pedido do dono: "E é pra cidade ser infinito!"):** a cidade continua sem fim (MP-33), com quarteirões de tamanhos variados, superquadras, ruas em T e parques centrais (CID-06, CID-07); o anel de floresta saiu. Faltam diagonais, curvas, rotatórias, becos e bairros com nome.

## 1. A partida por servidor (pedido do dono, 2026-09-24)

O servidor público vira **uma partida**: a cidade nasce, os sobreviventes vivem nela e ela cai. Decisões já tomadas:

- **Desistir é permanente naquele servidor.** Quem desiste não volta a jogar nessa cidade (não há "New game" em
  servidor público; o New game continua no Play solo / cidade própria, MP-25).
- **Modo espectador** para quem desistiu (o de quem morreu já existe: MP-28): seguir os outros sobreviventes (trocar
  de alvo), ou sair quando quiser. Na tela: as estatísticas da partida (o placar da MP-23) e um contador simplificado de "a cidade cai em …".
- **Servidor fechado para novatos depois do dia 5** (decisão do orquestrador): a entrada pela lista Servers, por
  matchmaking e por amigo recusa quem não tem corpo nessa cidade a partir do dia 5 do mundo. Quem já tinha corpo
  nela continua podendo voltar.
- **A cidade que cai vira cidade nova** (MP-22 já faz o reset; revisar o fluxo com o espectador e a desistência).
- Mexe em: `server/match/*`, `server/main.server.ts` (corpo, vida), `client/ui/death*`, a lista de servidores
  (MP-26), analytics (o funil). Merge grande: revisão independente de correção e de segurança.

## 2. Multiplayer de 6 sobreviventes espalhados (análise pedida pelo dono, 2026-09-25)

> **O mapa dobrou em 2026-12-09 (ESC-03: 30.080 × 24.320 u):** o grupo fica mais longe (dois sobreviventes ao acaso estão a ≤ 1.500 u ~1% do tempo, era 2%); medir de novo com o mapa novo e fazer o farol de aliado distante (pesquisa P1-5) antes do resto.

O desenho já existe (`docs/MULTIPLAYER.md` §3.2–§3.5: aglomerados, S(k), inimigos por aglomerado, teto de 150
zumbis, LOD da IA, interesse por jogador), mas **nunca foi medido com os 6 longe uns dos outros**. A fazer:

- **Medir** com o servidor real (`test:server-sim`, `test:ai`, `test:waves`, `test:replication`): 6 sobreviventes
  em 6 bairros, de dia e numa noite com onda — CPU por tick (p95 ≤ 6 ms), o flow field (o pior caso previsto é
  ~1,3 Hz interpretado), banda por cliente, e quantos zumbis cada um enfrenta.
- **Achado provável (verificar):** 6 aglomerados de 1 pedem 6 × 40 = 240 comuns, mas o teto do servidor é 150. Hoje
  o isolado num servidor cheio pode enfrentar **menos** que o solo (~25 em vez de 40) — a promessa do §3.5 ("o
  jogador isolado enfrenta exatamente o solo") quebra. Opções: dividir o teto de forma justa por aglomerado com
  piso, subir o teto com LOD mais agressivo nos anéis longe, ou os dois. Decidir pelos números.
- **Inimigos para cada um:** ondas por aglomerado (já no desenho), especiais e chefes perto de quem está longe do
  grupo, e nenhum spawn na tela de ninguém (já existe, §3.5). Conferir que o grupo junto não "puxa" a horda do
  isolado.
- **Cooperação a distância:** o que ajuda quem está longe — marcar ponto no mapa, ping, ver no minimapa/placar onde
  está cada um, pedir socorro quando cai. Propor e perguntar ao dono antes de implementar.

## 3. A rua conta história (restos do pedido de 2026-09-24)

- **Engarrafamento nas saídas da cidade** (carros batidos em fila, portas abertas, malas no chão).
- **Casa queimada** (paredes escuras, telhado aberto, cinzas; interior com pouco loot).
- **Bloqueio militar** (barreiras, sacos de areia, tenda, veículo militar parado — cenário, não pilotável; loot de
  munição raro).
- Sangue nas ruas já existe (ART-15); tudo pelas regras `[auto]` da bíblia e pelo `world-sweep`.

## 3.1 Placas dos postos de gasolina (achado de 2026-12-10)

Na cidade da semente de referência, a placa do posto tem ΔE 6–7 contra o chão da frente quando o posto está virado para o lado (esquerda/direita) e 15–21 quando está virado para a avenida. O `test:world-art` mede o melhor dos postos "só com sujeira"; o certo é nenhum ficar abaixo de 15 (LEG-03). Recomendação: a pista do posto ganhar uma faixa de pintura ou a placa um fundo mais escuro quando o chão da frente é asfalto.

## 4. Aviso antes do ataque dos chefes

Um sinal legível antes de cada golpe grande (a pose de preparação, uma marca no chão, som), para a morte por chefe
ser justa. Por chefe, na pixel art dele (ART-14), com Reduzir Movimento respeitado.

## 5. Mais veículos (pedido do dono, 2026-09-25) — recomendações

Hoje se pilotam a **bicicleta** e a **moto** (VEI-05); os carros da cidade são cenário (VEI-01..04). **Feito em
2026-12-16 (VEI-06):** a cidade já tem **van, caminhão baú e ônibus** estacionados (cenário, revistáveis como um carro),
normais e com neve no Natal, e os carros em cores de verdade (VEI-04). **Próximos de cenário, recomendados:** a viatura
na delegacia e a ambulância no hospital (o prédio diz o que é, EDI-03). A proposta de pilotar, na ordem em que eu
faria (cada um só entra se fizer sentido no jogo, não só na lista):

| Veículo                       | De onde vem                                                           | Para que serve (o motivo de existir)                                                               | Regras                                                                                      |
| ----------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Carro comum** (hatch/sedan) | um carro estacionado da própria rua, com a **chave** achada nas casas | mais rápido e mais protegido que a moto; **2 lugares** (motorista + 1 no co-op)                    | gasta Oil, faz barulho (a tabela da IA-02), bate, amassa, não passa por destroços nem becos |
| **Van**                       | estacionamentos, oficina                                              | **porta-malas compartilhado** (logística do grupo: levar material de construção), 3 lugares, lenta | a mais barulhenta dos carros; não entra em rua estreita                                     |
| **Picape**                    | oficina, casas grandes                                                | **empurra destroços** devagar (abre o engarrafamento das saídas, item 3), caçamba carrega um kit   | para-choque que aguenta mais batida                                                         |
| **Ambulância**                | hospital (rara)                                                       | a **sirene atrai a horda** (isca tática para tirar zumbis de um lugar) e leva kits médicos         | a sirene é o ruído mais alto da tabela; liga/desliga                                        |
| **Viatura**                   | delegacia (rara)                                                      | sirene como a ambulância; o porta-malas tem munição                                                | mesma regra de ruído                                                                        |
| **Caminhão** (baú/lixo)       | depósitos, saída da cidade                                            | **barricada móvel**: estacionar para fechar uma rua na noite (defesa em grupo)                     | muito lento, não cabe em beco; não é carro de fuga                                          |

**Não recomendo:** tanque, helicóptero, avião ou barco — quebram a escala da cidade (ESC-01), acabam com a tensão
da noite e não cabem na tela top-down. **Moto e bicicleta continuam** (silêncio e agilidade são a troca).

Para todos: pixel art na escala da ESC-01 (e o carro pilotável parece o estacionado), o servidor é o dono de quem
está em qual lugar (MP-00 / VEI-05: todos veem quem dirige e quem vai de carona), farol pela LUZ-04, som pelo
SND, combustível pelo ELE-02, zumbi que alcança o carro bate nele. Começar pelo **carro comum** e medir antes de
seguir para os outros.
