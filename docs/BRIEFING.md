# Last Town em uma página: o mapa para quem chega

Resumo das decisões e dos números do jogo, para uma sessão nova se orientar sem reler ~1,8 MB de documentação. **Não
substitui as fontes:** cada linha aponta de onde vem, e a fonte vence quando divergir. Escrito em 2026-12-09 lendo, na
íntegra, `ROADMAP.md`, `MONETIZATION.md` e `promo/DESCRIPTION.md`; e, por índice e resumo (cabeçalhos, a primeira
linha de cada regra, os resumos executivos), a `DESIGN_RULES.md`, `MULTIPLAYER.md`, `SHOP.md`, `ANALYTICS.md` e `research/*`.
Os resumos detalhados de cada documento (regra por regra, com recomendações) estão em `docs/briefing/` (índice em
`docs/briefing/README.md`). Quando for mexer numa área, leia a seção original inteira: estes arquivos só dizem onde ela está.

## O jogo

**Last Town: Zombie Survival** (codinome Project Z até 2026-09-24): sobrevivência zumbi **co-op** 2D top-down para
Roblox, **até 4 por cidade**, em pixel art, roblox-ts, desenhado 100% em `ScreenGui` (Frames; sem `Humanoid`). Dia:
saquear (26 tipos de prédio, 22–25 por cidade), craftar, fortificar. Noite: segurar a horda; todo tiro é barulho.
Clima (neblina, chuva, trovão) muda o jogo (LUZ-05). Chefes e o banco (caixa-forte + alarme). Quando todos morrem, a cidade
cai e nasce outra no dia 1 (MP-22). Inspirado no Dead Town; texto, arte e som são nossos (CON-01, CON-05).

Prioridade quando regras brigam: **legibilidade de gameplay → lógica do mundo real → fidelidade ao Dead Town**.
Princípios P1–P4: faz sentido ou tem motivo; melhor que o original; se parece X, se comporta como X; a cidade
funcionava antes do surto.

## Autoridade e rede (`MULTIPLAYER.md`, MP-00)

- **O servidor decide tudo o que importa:** posição (o cliente só manda inputs), dano, XP, itens, moedas, loot, construção,
  reviver. O cliente desenha, toca som, prevê o próprio corpo e faz efeitos visuais. Nada vindo do cliente vira valor de jogo.
- Servidor a **60 Hz** (movimento, combate); snapshots a **20 Hz** (anel próximo) e **10 Hz** (médio); IA com LOD
  (30/15/5–10 Hz); flow field multi-fonte (Dijkstra, tiles de 512 u). Combate: dispersão secreta no servidor, rebobinagem de
  até 300 ms no hitscan, melee sem rebobinar (margem de alcance).
- **Interest management:** o cliente só recebe o que poderia ver (sem zumbi no escuro, sem interior com telhado fechado,
  sem conteúdo de loot): anti-wallhack (MP-07).
- **A cidade é do servidor** (MP-26): uma semente, a mesma cidade para todos (0 byte de mapa na rede); gerada em fatias.
- População por aglomerado: `S(k) = 1 + 0,5·(k − 1)`, teto de **150 zumbis + 2 chefes** (MP-09).
- Co-op sem PvP (MP-01): tiros atravessam aliados (exceção: explosão do zumbi-bomba, 50%); jogadores não colidem (MP-02).
  Derrubado: rasteja a 20%, sangra 30 s, aliado a ≤ 70 u segura E por 4 s (MP-03). Chat por proximidade (MP-17).
- **Dia do mundo × dia da vida** (MP-20): o relógio é do servidor. Morreu: paga o Rebirth ou espera o amanhecer (MP-21).
- Anti-cheat proporcional (MP-16): corrigir em silêncio → sinalizar no painel de admin → kick só para flood inequívoco →
  **ban só por um humano**.
- Save automático, só o servidor decide quando grava (SAV-01); versionado (v9: as estatísticas da janela Statistics; v8: recibos de Robux). Tudo que é guardado
  mantém o prefixo **ProjectZ** (CLAUDE.md: nunca renomear).

## O mundo (`DESIGN_RULES.md`, as regras `[auto]` rodam em `npm run validate:world`)

Escala: **1 m ≈ 55 u**; sobrevivente 36 u, zumbi 32 u, porta 112 u (exceção ESC-02), rua 384 u, avenida 768 u, calçada
128 u, beco mínimo 96 u. Índice das famílias (cada ID é uma regra com ✅/❌ e verificação):

| Família           | O que decide                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CID, VEG          | ruas, calçadas livres (círculo de raio 18 passa), faixa de serviço, árvores só em covas/quintais, tronco nunca na faixa livre                                                                                                                    |
| EDI-01..24        | porta para a rua, recuo, loot coerente, **telhado esconde o interior**, cômodos com sentido, **nenhum esconderijo (EDI-11)**, janelas inteiras ou quebradas, campus, feira, obra, bombeiros, **banco**                                           |
| VEI, MOB, APO     | carro paralelo ao meio-fio, **só bicicleta e moto se pilotam**, mobiliário com função, "poucos dias depois do surto"                                                                                                                             |
| COL, INT          | parece sólido = colide; aéreo e chão não colidem; nada nasce dentro de sólido; integridade do gerador                                                                                                                                            |
| LUZ, ELE          | sombra do sol, a noite é escura mas legível, a luz do sobrevivente é UMA regra (LUZ-04); clima; rede elétrica em círculo de 300 u, geradores, torretas, drones                                                                                   |
| LEG, ART, IA      | inimigo sempre se destaca; **sem id de asset nada muda (ART-01)**; pixel art de 4 u/texel; IA: olhos, ouvidos, 4 estados, marcas (ponto azul, "?", "!"); nível sob o zumbi, vida ao levar dano (IA-11); chefe só se cura 7 s sem apanhar (IA-12) |
| UI-01..14, SND    | tema do tweakcn, **texto sem contorno (UI-04)**, **nenhum menu pausa (UI-06)**, HUD é um console, lobby = tela-título, Bag com ícones; sons nossos sintetizados                                                                                  |
| CON, ITM, VIT     | **tudo nos dados funciona (CON-03)**, conquistas só ganháveis (CON-04), nenhum símbolo religioso (CON-06), uma tabela de saque, cura só depois de um tempo sem dano                                                                              |
| MP, MON, BEM, SAV | tudo de multiplayer, monetização, bem-estar e save abaixo                                                                                                                                                                                        |

## Dinheiro e ética (`MONETIZATION.md`, `SHOP.md`, `research/MOTIVATION_AND_ETHICS.md`)

- **"Se muda o que acontece numa noite, não se vende."** Vende-se identidade, nunca capacidade (MON-01). Nunca: XP,
  dano, vida, velocidade, munição, itens de sobrevivência, reviver, espaço, crafting mais rápido, sorte de saque, pular a noite.
- Cosmético só vale se for visível a **32 px** (MON-02): cor do corpo, traje, pet, placa, balão, rastro, lanterna.
  **Título se ganha jogando, nunca se vende** (MON-05). Pacote de loja = conteúdo **fixo** (sem caixa aleatória: MON-03).
- Moedas só jogando (≈ 18,5 moedas/h no modelo); preço = horas de jogo que fazem sentido (MON-07); **não existe venda**
  de item. Robux: servidor privado **grátis**; trajes e pets **também** por Robux (49 / 149 / 349); assinatura **Supporter**
  (♥ na placa + rastro; sem cadência prometida; 99 Robux/mês sugerido; código pronto e escondido).
- **Bem-estar (BEM-01..08):** nada se perde por não jogar; só o mundo tem pressa; acaso nunca à venda; a noite termina bem;
  voltar é premiado e faltar nunca é punido; notificação rara e informativa; sucesso medido com guarda; menor por padrão
  (público de 9 a 17 anos). A lista de 18 práticas que **não** faremos está em `MOTIVATION_AND_ETHICS.md` §5.
- Creator Rewards (ROADMAP 0.1): ajuda a primeira sessão passar de **10 min** com gosto; link de convite; nada que prenda.

## Analytics (`ANALYTICS.md`)

Só o servidor, só os números dele; **agregado, nunca por abate**; cardinalidade baixa; abaixo de 75% do limite de taxa;
nunca atrapalha tick, compra ou save; o Studio não envia nada. Funis: onboarding, Levels, NightSurvival, Night, NewTown.
Guardas de bem-estar (§15) vêm antes de qualquer experimento de retenção.

## Pesquisas e o que concluíram (`docs/research/`)

- **Dead Town × Last Town** (lacunas): já somos melhores no núcleo; faltavam o novato nunca cair no dia alto (P0-1 feito),
  o Play solo (P0-2 feito), chefes (P0-3 feito), sons (P0-4 feito); abertos: cidade persistente (P1-1), pings (P1-2),
  badges, encomendas, desafios diários, espectar (P1-7), convidar amigos, ranking.
- **Servidor × cliente e escala:** a divisão já está certa; chunks como sistema **não**; mapa maior pode, mas não agora.
  Pendentes: `SaveRequest` por lista de permissão, ritmar a geração da cidade, farol de aliado distante, prever o E.
- **Servidores e dados:** `Players.MaxPlayers = 32` (o lobby; a cidade admite 4) no dashboard, place de teste como experiência separada, Studio Access
  desligado na produção, `GetNetworkPing` para a rebobinagem.
- **Desempenho:** o gargalo é o custo de desenho de milhares de `Frame`s; sem Luau paralelo; medir no MicroProfiler antes de mexer.
- **UI, input, áudio, engine-apis:** auditorias com veredito por item (escala, 9-slice, gamepad, API de áudio nova, `buffer`).

## A fila de trabalho (`ROADMAP.md`, nesta ordem)

0. **O multiplayer tem de parecer instantâneo** (golpe sentido na hora com predição de acerto; mostrar a causa quando a
   velocidade cai: fome, dor, poça; investigar "puxões" por reconciliação). 0.1 Creator Rewards. 0.2 teleporte no admin
   (eu→jogador, jogador→eu, A→B, todos→eu; marca a run como assistida). 0.3 linha de visão do sobrevivente (não ver
   através de paredes). 0.4 construir em qualquer lugar com rotação (passo de 8 u, encaixe, 90° primeiro).
1. Partida por servidor: desistir é permanente, espectador de quem desiste (o de quem morre já existe: MP-28), servidor fechado a novatos depois do dia 5.
2. Seis sobreviventes espalhados: medir (o teto de 150 pode dar menos zumbis ao isolado que ao solo).
3. A rua conta história (engarrafamento, casa queimada, bloqueio militar). 4. Mapa 1,5× maior. 5. Aviso antes do golpe
   dos chefes. 6. Mais veículos (carro comum primeiro; van, picape, ambulância, viatura, caminhão; nada de tanque ou avião).

## Como se trabalha aqui

CI primeiro (`docs/CI.md`): empurra a branch, lê o resultado (`npm run ci:status`), não roda as suítes localmente.
Quem termina um item da fila o tira do `ROADMAP.md` no mesmo PR e registra a regra nova na `DESIGN_RULES.md`. O dono não
tem PC: o que precisa do Studio fica para uma sessão com o Studio conectado.
