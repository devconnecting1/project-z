# 13 — Pesquisa: lacunas do Dead Town e escala servidor × cliente

Resumo fiel de dois documentos de pesquisa, ambos de 2026-09-24, lidos por inteiro:

- **GAP** = `docs/research/DEAD_TOWN_GAP_ANALYSIS.md` (567 linhas, ~74 KB; base `main` em `915d3f0`). Pedido do dono: "verifica tudo no jogo original Dead Town e verifica se há algo que podemos tornar o nosso melhor, e recomendações...".
- **ESC** = `docs/research/SERVER_CLIENT_AND_SCALE.md` (419 linhas, ~102 KB; base `2126046`, `MP_PHASE = WORLD_SERVER_PHASE = 2`). Pedido do dono: o que deveria rodar no servidor ou no cliente, se um sistema de chunks faz sentido, se o mapa pode ser maior.

O "estado" de cada item é o que os dois documentos registram em 2026-09-24. Não foi reverificado no código (hoje é 2026-12-09).

**Convenções deste resumo**

- Rótulos do GAP mantidos onde importam: **[repo]** (evidência no nosso repositório), **[web]** (fonte pública, §A8), **[inferência]** (conclusão nossa, nunca um fato sobre o original). O ESC não usa rótulos: diz que tudo foi **medido** (Luau compilado no CLI oficial do Luau, suítes de Node, validador da bíblia) e marca "estimativa" onde for o caso.
- Veredito do GAP: **OK** = igualamos ou somos melhores; **FALTA** = falta ou está pior; **OPORT.** = oportunidade de superar o original. (No original: ✅ / ⚠️ / 💡.)
- **IDs colidem:** os dois documentos têm um "P0-1..P2-x" próprio. Aqui: **G-P0-1** (do GAP) e **E-P0-1** (do ESC).
- **Esforço não é comparável:** GAP: S ≤ 1 agente-dia, M 2–4, L 5–8, XL > 8 (a unidade de `MULTIPLAYER.md` §11). ESC: S ≤ 0,5, M 1–2, L 3+.

---

# PARTE A — GAP: Dead Town × Last Town

## A1. Resumo do GAP

- **No núcleo já somos melhores** em quase todo sistema: IA dos zumbis (IA-01..06), interiores com janelas e mais de uma entrada (EDI-08..15), letreiros (ART-07), energia e torretas (ELE-01..09), veículos que não trivializam a noite (VEI-05), HUD e controles para toque, controle e teclado (UI-01..12), servidor autoritativo com até 6 em co-op (MP-00..23), monetização sem pay-to-win (MON-01..05). [repo]
- **O original ainda ganha em nove pontos** (§A4): novato sempre no dia 1; jogo solo de verdade; base provavelmente persistente; conquistas na plataforma; tradução humana em 4 línguas; áudio/farol da moto; chefes com arte própria; encomendas no mapa; mapa fixo que se aprende.
- **Cinco incoerências internas** doc × código (§A5); a maior: chefes nascem desde o dia 5 e dão troféus, mas CON-03, Records e tela Survivor diziam "o Núcleo 1 não tem chefe".
- **Top 3 original:** (1) o novato nunca cai num mundo público no dia 20; (2) o "Play solo" que a §7.4 do `MULTIPLAYER.md` desenhou; (3) decidir os chefes e alinhar regra, telas e arte.
- **Atualização de 2026-09-24 no próprio texto do §0:** P0-3 e P0-4 feitos; I1 fechada; dois dos nove pontos (moto, chefes) saíram. Dentro das seções P0-1 e P0-2 há também "Feito (2026-09-24, MP-25)" (ver A5, observação 1).

## A2. O que se sabe do original (e o que não)

| Fato | Rótulo e fonte |
| --- | --- |
| Mobile (Android/iOS), top-down, lançado 2016-11-07; última versão 1.4.2 em junho/2017 | [web] TapTap, APKCombo |
| >1 milhão de instalações; 4,2 estrelas em ~43,7 mil avaliações; "Everyone" | [web] APKCombo |
| Descrição final: compra no app desligada "por problema da empresa", pede desculpas pela falta de atualização | [web] APKCombo |
| Retirado do Google Play em 2021-11-08; desenvolvedor sumiu depois de 2017 | [web] NamuWiki, só pelo resumo da busca (a página deu 403) |
| **Single-player, offline**, 30 fps (GameMaker) | [repo] LEG-05, `constants.ts`, `types.ts` |
| Três ondas por noite; primeira horda no fim do dia 1 | [web] NamuWiki (resumo), LevelWinner; [repo] `spawns.ts` `DAY_POPULATION` |
| Mapa **feito à mão**, fixo; prédios = caixa de 4 paredes e 1 porta, sem cômodo nem janela | [repo] `TOWN_SEED`, DESIGN_RULES EDI e §1 |
| Câmera **girava** (manche direito); bússola girava junto; GPS escrevia coordenadas | [repo] VEI-05, ITM-04, `hudNav.ts`; [web] Uptodown (resumo) |
| 22 conquistas com id do Google Play Games | [repo] `achievements.ts` (`androidId`) |
| Textos em inglês, coreano, chinês e japonês | [repo] `lang.ts` |
| Moedas por anúncio (5), pacotes de moedas, trajes e pets por dinheiro, conquistas por avaliar a loja e por 50 anúncios | [repo] `MONEY_AD_REWARD`, `shop.ts:155`, `achievements.ts`, CON-05 |
| Save local, autosave a cada 5 s (150 quadros) | [repo] `SAVE_FILE`, `AUTOSAVE_SEC` |
| Elogios ("kept me awake all night to make a base with turrets"); críticas: controles "wonky", UI ruim, repetitivo, **as ondas restringem a exploração**, mundo pequeno, sem atualizações | [web] Aptoide, TapTap |

**Não sabemos (e o GAP não afirma):** se a **base** (construções, itens no chão) era gravada no save (provável, sem prova) [inferência]; se pets e trajes tinham efeito de jogo (nossos dados os trazem com defesa e velocidade 0, `equips.ts` kind 4, sugere que não) [inferência]; o que contavam as conquistas Collector e Ninja (CON-04 as deixou escondidas) [repo]; se o "auto-conserto de construções" da LevelWinner é o nosso E com madeira ou aço (`interactQuery.ts`): **a verificar**. **Não havia notas sobre o original em `docs/research/`:** os 6 arquivos de lá auditam APIs do Roblox; este é o primeiro.

## A3. Sistema por sistema (GAP §2.1–2.21)

| § | Sistema | Original → nosso (V) |
| --- | --- | --- |
| 2.1 | Loop: relógio | 387 s dia + 218 s noite (~10 min); agora do servidor (MP-20). OK |
| | Ondas | 19h/22h/1h, tabela fixa 3/3/6 no dia 1 até 30/30/50 + especiais no dia 20; mesma tabela × S(k) por grupo (MP-09). OK |
| | Ritmo | Linha reta que nunca olha o jogador → diretor estilo Left 4 Dead (pico, alívio, subida; não tira zumbi prometido). OK |
| | Chuva / hora | 10% dos dias, nunca antes do dia 5; abafa ruído (IA-02), encurta visão (IA-01). Hora só com item relógio → céu no console (UI-09). OK |
| | Exploração × ondas | Crítica "ondas restringem a exploração"; nossa noite continua "fique na base" [inferência]. OPORT. |
| 2.2 | Vitais | HP 100, fome 100 (−0,3/s, ~5,5 min), fome 0 = −0,6 HP/s: iguais. OK |
| | Regeneração | Original 1,2 HP/s sempre alimentado → nosso só 7 s após dano e FOOD ≥ 15, 1,5 HP/s × (1+Recovery), 0,25 de comida/HP (VIT-01). OK |
| | Estômago | Original: **cheio deixava mais lento** (`move_speed -= hungry/hungry_max*0.5`) → só fome < 25% desacelera. OK |
| | Guarda pós-golpe | 1,5 s ("dez zumbis mordiam como um") → 0,5 s (LEG-04). OK |
| | Skills/bugs/kit | 21 skills em 3 árvores, 1 ponto/nível, curva `⌊√L·10+2⌋·10`; sem stamina nem sede (sem evidência). Bug de XP dos chefes 3 e 4 (10 por bug) corrigido; bugs do **nosso** port (Quick reload invertido, Health só no próximo corpo, Robotics e Engineering sem efeito) viraram testes. Kit inicial igual (adaga, 3 bandagens, 3 enlatados). OK |
| 2.3 | Armas | 30 armas (13 brancas, 12 de fogo, 3 arcos, lança-chamas, Stun gun), mesmos números. Dispersão (base+recuo+corrida)×faixa, mesma fórmula mas **sorteada em segredo no servidor** com rebobinagem ≤ 300 ms (D5). Lâmina não acertava chefes → acerta; cadência é do sobrevivente (ITM-06). Ruído único 800 → por classe (pistola 800 … sniper 1400, silenciador ÷3, arco mudo). Toque: "onde o último dedo estivesse" → gesto de mira e mira assistida. OK. Sons de lança-chamas e mordida faltavam (FALTA; fechado na G-P0-4) |
| 2.4 | Itens/crafting | 20 consumíveis, 26 equipamentos, 49 materiais, **todos funcionam** (CON-03, `test:items`); 80 receitas + 5 de cozinha geradas da coluna `cook` (ITM-01); braseiro só fundia → também cozinha; saque compartilhado (MP-05), tabela única (ITM-03); troféus de chefe restaurados (ITM-05). OK. **Uso sob pressão: FALTA**: nada pausa (UI-06) e o Bag cobre ~80% da tela 16:9 |
| 2.5 | Construção/energia | Barricada 700/1700, porta 500/1500 iguais, mas **encaixam no vão** (EDI-13), porta trancável (MP-11). Rede elétrica: mesma regra de raio (300 px) + interruptor, óleo automático, bateria de drone, custo por tiro (ELE-01..05). Torretas 200 px/25 dano/20 quadros → 300 u (exceção documentada), choque que segura e salta, no servidor (ELE-04). GPS → farol com seta (ELE-06). OK. **FALTA:** forno elétrico e bancadas noturnas funcionam **sem energia** (§10A) |
| 2.6 | Veículos | Moto tornava a noite trivial (zumbi não reagia) → atropelamento derruba o piloto, motor chama a horda, manche aponta para onde ir, bicicleta sem óleo (VEI-05). OK. Farol e som: tabela diz "pendente" (FALTA), resolvido na G-P0-4 |
| 2.7 | Mapa/cidade | Mesmo tamanho, 22 400 × 16 640 u; **cidade nova a cada fim de mundo** (MP-22). Feita à mão (`rom_play`, 1.658 instâncias; carros dentro de cruzamentos) → procedural validada por regras `[auto]` (CID, VEG, EDI, INT; 3 escolas, 3 hospitais, 5 postos, 6 praças). Prédios caixa vazia → plantas, móveis, janelas, >1 entrada (EDI-08..15). Telhado em HSV sorteado → letreiro por tipo (ART-07). OK. **Memória do mapa: OPORT.** (primeira cidade fixa, semente 7331; depois sorteada; chefes nas mesmas coordenadas em toda cidade) |
| 2.8 | Zumbis | Cinco tipos (Walker, Spitter, Exploder, Charger, Jumper; 10% rápidos do dia 2, 5% grandes do dia 3) nascem e têm pixel art (ART-10). Sentidos: original sem olhos, nota a 50 px ou anel de ruído de dia e **à noite/chuva todo zumbi caça a posição ao vivo através de paredes** → cone de visão, ouvido, memória, grito limitado (IA-01..03). `mp_potential_step` sem pathfinding, O(n²) → flow field multi-fonte, flanco, hash. Morde no quadro em que encosta → inclinação telegrafada (LEG-04). "!" único → ponto azul / "?" dourado / "!" vermelho com contraste medido (IA-05). Voz com orçamento (G-P0-4). OK |
| 2.9 | Chefes | Centopeia (dia 10), Rafflesia (8), Gigante (5), Ouriço (10); voltam a cada 3 dias; 10 000 HP, regen 30/s (45 o Gigante) → os quatro nascem, HP × S(k); 1000/800/800/1000 XP a todo participante, 8 moedas, troféu, conquista; pixel art (ART-14); "Bosses defeated" no Records e na tela Survivor. OK. **Como evento: OPORT.** (sem aviso de que acordou, sem telegrafar ataques) |
| 2.10 | NPCs/pets | Nenhum NPC; companheiro é outro jogador (MP-03). Pets seguem o dono, não colidem, não mudam a noite (MON-04, MON-01). OK |
| 2.11 | Cosméticos | 3 trajes + 6 pets por dinheiro, slot de decoração → dois slots (traje + pet) por moedas do jogo, visíveis a todos, pixel art (MON-04, ART-09/11); 3 títulos ganhos jogando (MON-05). OK. Cadência: catálogo parado em 3 + 6, sem calendário. OPORT. |
| 2.12 | Economia | Anúncio (5) e pacote pago → **só jogando**: 3 por dia, +10 a cada 5 dias de recorde, 8 por chefe, 20 de boas-vindas; 9 pacotes fixos (MON-03). OK. Robux: nenhuma chamada de `MarketplaceService`. OPORT. **Risco (FALTA):** pacotes (Axe, Medic Bag) e Rebirth são capacidade comprada com moedas; vender moedas por Robux viraria pay-to-win (MON-01) [inferência] |
| 2.13 | Conquistas/recordes | 22 no Google Play Games → 18 à vista, só o servidor conta (CON-04); **nenhuma vira badge** (`BadgeService` ausente). FALTA. Records (UI-12), placar (MP-23), `worldLog.ts`. OK. Sem ranking global (CREATOR_HUB previa `OrderedDataStore`). OPORT. |
| 2.14 | Progressão entre vidas | "Continue" pago → Rebirth (10 + 10·d²), **espera do amanhecer grátis** ou New game (MP-21); ficam nível, skills, moedas, pacotes, títulos; mundo acaba quando todos caem (MP-22). OK. **A base some** quando o servidor fecha ou o mundo acaba (nada da cidade em `PlayerSaveData`). FALTA. `worldLog` existe mas o jogador não o vê. OPORT. |
| 2.15 | Curva | Degraus nos dias 2, 4, 10, 20; dificuldade no 15 (×2 HP e dano, +33% velocidade) e 30 (×3): iguais + S(k), diretor, variantes. OK. **Quem sente: FALTA** — a dificuldade é a do **dia do mundo** (`waves.ts:335`): novato num público no dia 20 enfrenta 30/30/50 + especiais ×2 HP. Funil NightSurvival mede onde a curva mata (ANALYTICS §4). OPORT. |
| 2.16 | Onboarding | Tutorial opcional → 5 objetivos que observam o mundo, o último com prazo às 19:00, nunca interrompe; funil no Creator Hub. OK. Chegada: pode cair num mundo avançado (FALTA) |
| 2.17 | UI/controles | Analógico + pad de mira + câmera girando ("wonky") → câmera fixa, canhoto, analógico flutuante, alvos ≥ 44 px, mira assistida; toque, teclado/mouse, controle; kit próprio, contraste medido, sem contorno de texto, Reduzir Movimento; nenhum menu pausa (UI-06). OK. **Uso rápido:** não existe barra (UI-09 proíbe "fingir uma"); curar = abrir o Bag. OPORT. **Falar:** só texto por proximidade (MP-17), sem ping. FALTA |
| 2.18 | Áudio | Música só à noite, batimento em 3 níveis (35/22/10%): mesma regra + stingers e pássaros do amanhecer; só bibliotecas oficiais, registro por som. OK. Buracos fechados na G-P0-4; faltam injeção, dor/morte do jogador e passada de escuta no Studio. FALTA |
| 2.19 | Multiplayer | Offline solo → até 6 em co-op, sem PvP (MP-00/01). OK. Na tabela: Play solo "desenhado e não construído" (FALTA; feito depois, G-P0-2); VIP funciona como público e MP-13 não está no código (FALTA; resolvido, I2); morto sem "Espectar" (só o bit `Spectating`, `protocol.ts:439`; D11). OPORT.; sem convite de amigo (`SocialService` ausente; matchmaking já prioriza amigos). OPORT. |
| 2.20 | Retenção | Ganchos atuais: títulos, conquistas, recorde, moedas por dia. OK. Nenhum gancho diário (sem desafio, evento, badge, ranking). OPORT. "Minha base" era o motivo de jogar a noite toda [web Aptoide]; a nossa é de uma sessão. FALTA. 4 encomendas (`PARCEL_NUMBER`) ligadas a anúncio a cada 2 min (`PARCEL_ADS_TIME`; o vínculo é inferência): constantes sem uso, nada cai no mapa. FALTA |
| 2.21 | Save/língua | Arquivo local → DataStore com trava de sessão, migrações v2→v6, RTBF. OK. EN/KR/CN/JP à mão → inglês + **tradução automática** do Roblox, `OVERRIDES` vazio, CSV só com a fonte. FALTA |

## A4. Onde o original está melhor (GAP §3) e estado

1. Todo jogador começa no dia 1 (nosso: novato pode cair no dia 20+). Evidência `waves.ts:335`, `spawns.ts`, servidores-e-dados §2.3.
2. Jogar sozinho quando quiser (nosso: só público; sem `TeleportService`).
3. Base provavelmente persistia [inferência] × some no nosso (`PlayerSaveData`).
4. Conquistas no perfil da plataforma × só dentro do jogo.
5. Tradução humana KR/CN/JP × tradução automática.
6. Moto com farol e motor: **resolvido (G-P0-4)**.
7. Chefes com arte e sem contradição de regra: **resolvido (G-P0-3)**; a arte aguarda o `upload-art` do dono.
8. Encomendas no mapa × nada cai.
9. Mapa fixo que se aprende (trade-off, não defeito) × cidade nova a cada fim de mundo [inferência].

**Fora da lista de propósito:** jogar offline (limite da plataforma) e a pausa (UI-06 é decisão do dono; a resposta certa é o Play solo).

## A5. Incoerências doc × código (GAP §4)

| # | Onde | Diz × código faz | Estado (2026-09-24) |
| --- | --- | --- | --- |
| I1 | CON-03, ART-10, UI-10, UI-12 | "Núcleo 1: só Walker e Charger, **sem chefe**; sem 'Bosses defeated'" × os 5 tipos e os 4 chefes nascem (`population.ts`), CON-04 e ITM-05 contam com eles, a loja mostra "Bosses defeated" (`client/ui/shop.ts:299`) | **Fechada (G-P0-3):** regras e telas alinhadas ao código |
| I2 | MP-13, MP-20 | Privado continua no dia do dono; "compartilhado" lido de `PrivateServerId` × nenhum `PrivateServerId` no servidor; `main.client.ts:153` diz que a divisão saiu | **Resolvida:** público começa no dia 1, cidade própria e privado no dia da vida do dono; tipo do servidor lido e publicado (`shared/match/matchWire.ts`) |
| I3 | `MULTIPLAYER.md` cabeçalho | "proposta de arquitetura (nada implementado)" × F0–F3 e boa parte da F4 no jogo (`MP_PHASE` 2, `WORLD_SERVER_PHASE` 2) | **Resolvida** (cabeçalho corrigido) |
| I4 | MULTIPLAYER D11, §7.3, §7.4 | Espectar e Play solo × nenhum existia | **Resolvida na metade do Play solo** (MP-25, `server/match/*`); Espectar continua inexistente (G-P1-7) |
| I5 | MONETIZATION × CREATOR_HUB | "Assinatura — ainda não" × "Subscriptions: Não" | Sem código; só divergem no tom (uma espera cadência, a outra recusa). Sem estado de resolução registrado |

**Observações desta leitura [inferência]:** (1) as tabelas do §2 e o §3 do GAP seguem a base `915d3f0` e **não foram todas atualizadas**: §2.6 (farol), §2.3 (sons), §2.15/§2.16/§2.19 (Play solo, privado, chegada) e os itens §3 #1 e #2 ainda aparecem como FALTA, embora G-P0-1, G-P0-2, G-P0-3 e G-P0-4 estejam "Feito" nas seções de recomendação. (2) O §0 e a tabela do §5 marcam como feitos só P0-3 e P0-4; "Feito (MP-25)" de P0-1 e P0-2 só aparece dentro das seções. (3) G-P2-7 ainda lista "farol da moto" como pendência, mas a própria tabela diz que "o farol saiu com a P0-4".

## A6. Recomendações priorizadas do GAP (§5)

**P0** = quebra a primeira impressão ou uma regra prometida, antes de abrir o jogo. **P1** = maior impacto em seguida. **P2** = depois ou operação contínua. Impacto 1–5 para o jogador.

| ID | O quê | Imp. | Esf. | Regras | Estado |
| --- | --- | --- | --- | --- | --- |
| G-P0-1 | Novato nunca cai num mundo de dia alto | 5 | S–M | MP-09, 13, 20 | Feito (MP-25), com ressalva |
| G-P0-2 | Construir o Play solo (servidor reservado) | 4 | M | MP-14, 20, 13, UI-10 | Feito (MP-25) |
| G-P0-3 | Decidir os chefes e alinhar tudo | 4 | S + M | CON-03/04, ITM-05, UI-10/12, ART-10/14 | Feito; sobram 3 itens |
| G-P0-4 | Fechar os buracos de áudio | 3 | S–M | VEI-05, LEG-04, LUZ-04, CON-02 | Feito; sobram 3 itens |
| G-P1-1 | Cidade persistente em servidor privado | 5 | L–XL | MP-13, 20, 22, MON-01, 03 | Aberto |
| G-P1-2 | Pings e falas rápidas de proximidade | 4 | M | MP-17, 07, UI-04, 09, LEG-02 | Aberto |
| G-P1-3 | Uso rápido de cura e comida sem abrir o Bag | 4 | M | UI-06, 09 (emenda), MON-01 | Aberto; **decisão do dono** |
| G-P1-4 | Badges do Roblox | 3 | S | CON-04, MON-05, MP-00 | Aberto |
| G-P1-5 | Encomendas como evento de mundo de dia | 4 | M | MP-05/06, IA-02, LEG-01, APO-01, MON-01 | Aberto |
| G-P1-6 | Desafios diários do servidor | 4 | M | MON-01/05, CON-03, MP-00 | Aberto |
| G-P1-7 | Espectar enquanto espera o amanhecer | 3 | M | MP-21, 07, UI-06 | Aberto |
| G-P1-8 | Convidar amigos | 3 | S | UI-07, UI-10 | Aberto |
| G-P1-9 | Ranking (melhor dia, cidade que mais durou) | 3 | M | MON-05, MP-00, MP-22 | Aberto |
| G-P2-1..9 | Ver abaixo | 2–3 | S–M | — | Aberto (G-P2-7 parcial) |

**G-P0-1 — Novato fora de mundo de dia alto.** Publicar o dia do mundo como atributo de matchmaking (`MatchmakingService:SetServerAttribute`, `WorldDay`) a cada virada, e no primeiro save (funil "Joined") preferir servidor com dia ≤ 5 ou o Play solo; quem já joga continua caindo com amigos (peso de Friends). Por quê: dificuldade e ondas seguem o **dia do mundo**; save novo com adaga entra no dia 20: 30/30/50 + 4 especiais por onda, ×2 HP desde o dia 15 [repo]; já apontado em `servidores-e-dados.md` §2.3 ("Média, pós-F5"); CREATOR_HUB diz "Custom matchmaking — não agora" e este sinal é exceção por ser atributo, não fila. Confirmar a API no Context7. **Feito (MP-25):** atributos `WorldDay` e `Survivors`, oferta de cidade própria ao carregar, com consentimento, só ao novato (recorde até o dia 5), em `max(5, recorde + 4)`. O sinal "WorldDay perto de 1" **não** foi adotado (mandaria também veteranos às noites fáceis); o certo compara o dia da cidade com o de quem entra e pede um atributo de jogador próprio (CREATOR_HUB).

**G-P0-2 — Play solo.** O que a §7.4 do `MULTIPLAYER.md` especifica: `TeleportAsync` com `ShouldReserveServer`, SafeTeleport, detector de modo por `PrivateServerId`/`PrivateServerOwnerId`, botão na tela Survivor (UI-10), não no menu. Por quê: o original era solo; MP-14 promete "solo é o jogo de hoje"; CREATOR_HUB: "o solo não pode virar um modo pior que o co-op"; é também a resposta a quem sente falta da pausa. No Studio o teleporte não roda: testar numa experiência de teste (servidores-e-dados §4). **Feito (MP-25):** `ReserveServerAsync` + `TeleportAsync` com o código, botão, retentativas e mensagem, TeleportData validado no destino, cidade no dia da vida do dono (MP-13), nenhuma fuga da horda (`danger`), funil NewTown. Amigos: G-P1-8.

**G-P0-3 — Chefes.** Registrar na CON-03 que estão no jogo; "Bosses defeated" no Records e nas Stats; pixel art ART-08/10; telegrafar ataques; aviso de mundo quando um chefe acorda ("Something big is awake near the school"), só para quem está perto. Por quê: I1; são a meta de meio de jogo do original (dias 5–10) e a única fonte do lança-chamas e da Plastic armor (ITM-05). **Feito:** CON-03 alinhada, `bossKills` nas telas, pixel art ART-14 (`tools/boss-model.mjs`, `client/view/bossView.ts`; desenho liso até o dono rodar `npm run cloud -- upload-art`, 12 texturas; `test:world-art` §10f, LEG-03 em sete chãos). **Sobra:** (1) telegrafar os ataques (centopeia moendo, leque do ouriço, açoite da rafflesia, arrancada do gigante; como a inclinação do walker, LEG-04); (2) aviso de que o chefe acordou (`spawnBoss` não anuncia; texto na `lang.ts`); (3) ver a arte no Studio depois do upload.

**G-P0-4 — Áudio.** Mordida, portas, uso de item, lança-chamas, motor e campainha da VEI-05, take humano de dor e morte, voz de criatura licenciada. Por quê: a mordida é o evento mais importante e era muda; o som é o canal do jogador de celular quando o dedo cobre a tela [inferência]. **Feito:** mordida, portas de madeira e de ferro, comer, enfaixar, kit médico e comprimidos como som de mundo do servidor (`Fx Sound`, tabela `WIRE_SOUNDS`, MULTIPLAYER §4.2); lança-chamas em laço com ignição; motor da moto em laço que sobe de tom e volume com a velocidade; buzina, campainha; voz da horda com orçamento, posicionada; farol da moto como luz (regra LUZ-04); só bibliotecas oficiais (ProSoundEffects, domínio público), ids em `design/audio-credits.md`; nenhuma Instance nova por som (`test:audio`, `test:vehicles` §B12). **Sobra:** (1) som da injeção (`useInject`: slot vazio toca silêncio; o dono escolhe o id; pendência D); (2) passada de escuta no Studio (janelas medidas pelo envelope, não ouvidas; pendência F); (3) take humano de dor/morte (continua o `uuhhh` do motor; pendência C).

**G-P1-1 — Cidade persistente em servidor privado (L–XL).** Em VIP, gravar por `PrivateServerId` a semente, o dia, as construções (dono e HP), a rede elétrica e os itens no chão; carregar ao abrir; MP-22 continua valendo (todos caíram, a cidade cai); público como hoje. Por quê: "a base que eu fiz" é o que se lembra do original [web Aptoide]; é o que faz o servidor privado, produto nº 1 do `MONETIZATION.md`, valer o preço sem vender vantagem. Custo: formato novo de DataStore, limites de tamanho e escrita (servidores-e-dados §3.3), migração, RTBF do dono do servidor. Exige MP-13 de verdade e **revisão independente de save e segurança** (CLAUDE.md, "merge grande").

**G-P1-2 — Pings e falas rápidas (M).** Roda de 6–8 falas fixas ("Help!", "Zombies here", "Come to the base", "Loot here", "Need ammo", "Thanks") e marcador no chão onde se mira, com o alcance do chat (MP-17) e cores LEG-02; botão no controle e na fileira do Menu/Bag no toque. Por quê: digitar em horda é impossível no celular, e no console o chat costuma estar indisponível [inferência]; reviver (MP-03) depende de avisar; textos fixos passam pela `lang.ts` e dispensam filtro de texto livre. MP-07: o marcador só aponta o que quem marcou vê; UI-09: no console, não um card solto.

**G-P1-3 — Uso rápido de cura e comida (M).** Botão "usar o melhor curativo" e outro "comer" (ou ladrilho de consumível na hotbar), escolhendo pela regra do servidor (`itemUseWouldWork`). Por quê: nada pausa e o Bag cobre ~80% da tela. **Precisa de decisão do dono:** a UI-09 diz "este jogo não tem barra de uso rápido, então não se finge uma"; isto a tornaria real, com emenda.

**G-P1-4 — Badges (S).** Um por conquista à vista (18) e por título (3), concedido **no servidor** no mesmo evento que já as credita (`server/save/achievements.ts`, `titles.ts`); nenhum badge por compra (CREATOR_HUB já o recomenda). Verificar no Context7 custo e limite de criação antes de criar os 21.

**G-P1-5 — Encomendas de volta (M).** De dia, caixa de suprimento cai numa rua sorteada, fumaça visível de longe e ruído que chama a horda; o primeiro que abrir leva (MP-06), conteúdo da tabela geral; nada ligado a anúncio. Por quê: 4 encomendas no original e a crítica "ondas restringem a exploração". Em grupo vira corrida ou escolta.

**G-P1-6 — Desafios diários (M).** Três por dia real, de lista temática, contados só pelo servidor ("Survive a night without firing a gun", "Cook 3 meals", "Barricade a window before 19:00", "Revive an ally"); recompensa em moedas do jogo e progresso para um título; evento agregado, nunca por ação (ANALYTICS). Por quê: hoje não há gancho para voltar amanhã; ensinam cozinhar e fortificar.

**G-P1-7 — Espectar (M).** Na espera do MP-21 a câmera segue um aliado vivo (◀ ▶), com interesse de rede do espectado (MP-07). A espera chega a ~3,6 min de noite; estava no plano (D11), só o bit `Spectating` existe.

**G-P1-8 — Convidar amigos (S).** "Invite friends" no lobby e no menu da partida (`SocialService:PromptGameInvite`). Não é o "Referral rewards" que o CREATOR_HUB adia: não dá prêmio.

**G-P1-9 — Ranking (M).** `OrderedDataStore` com o melhor dia de uma vida e a cidade que mais durou (do `worldLog`), numa aba do Records; só números do servidor (MP-00).

**P2 (depois):**
- **G-P2-1** Eventos sazonais: "Noite longa" de Halloween (ondas maiores, título de evento), Natal com o traje Santa existente; sem fantasia nem neon (APO-03), luz só com motivo (LUZ-02), nada à venda que mude a noite (MON-01). M cada.
- **G-P2-2** Tradução revisada em PT-BR, ES, KO pelos `OVERRIDES`, começando por lobby, HUD, objetivos (UI-03). S–M.
- **G-P2-3** Robux só cosmético e conveniência (VIP, paleta), com `PolicyService`, na ordem do `MONETIZATION.md`; **nunca vender moedas**. M.
- **G-P2-4** Papéis co-op legíveis: glifo no placar a partir das skills (Engineering/Robotics = engenheiro, Chef/Recovery = cozinheiro, Repairman, Head shooter); nada de classe nova. S.
- **G-P2-5** Memorial das cidades caídas no lobby (do `worldLog`). S–M.
- **G-P2-6** Afinar o salto do dia 15 (×2 HP e dano) e o preço do Rebirth contra 3 moedas/dia **só depois** dos painéis NightSurvival e Economy (ANALYTICS §3–4). S.
- **G-P2-7** Pendências registradas: forno elétrico e bancadas noturnas exigindo energia (§10A), raio da luz do aliado no fio (LUZ-04, `BUG [LUZ-04-ally-radius]`); o farol da moto já saiu. S–M.
- **G-P2-8** Marcos fixos na cidade procedural (praça do centro, torre d'água, praças dos chefes) para recuperar memória de mapa sem perder a cidade nova do MP-22 (EDI-02, EDI-06, INT-01). M.
- **G-P2-9** Motivo para sair à noite: saque melhor só à noite em alguns prédios ou a encomenda noturna rara (G-P1-5), respeitando que a onda sempre persegue (IA-03). M.

**Avaliado e descartado:** sede ou stamina (original não tinha; mais uma barra num console sem espaço, UI-09); NPCs sobreviventes (o companheiro é o outro jogador, MP-03); PvP/fogo amigo (MP-01); pausa no solo (UI-06; o Play solo resolve); caixa aleatória, XP em dobro, reviver pago em Robux (MON-01, MON-03); câmera que gira (a fixa deixa ler a cidade e mirar no toque; "P2" no texto); voz, sussurro, chat global (MP-17, superfície de moderação); anúncios com recompensa (desligados no CREATOR_HUB; no original davam moeda, que aqui compra capacidade).

## A7. Fontes e limites do GAP

[web], consultadas em 2026-09-24: TapTap (página e avaliações), APKCombo, Aptoide, LevelWinner (guia). **NamuWiki não abriu (403)** e **Uptodown não abriu (410)**: usados só os resumos do buscador, tratar como não verificados. Jogos de outro estúdio com nomes parecidos ("Dead Town Survival", "Dead Town Defense") e multiplayer **não são o original** e nada deles entrou. Propriedade intelectual: documento interno; no jogo valem CON-01 (nenhum nome, logo ou arte do original; créditos "Inspired by the original Dead Town") e CON-05.

---

# PARTE B — ESC: servidor × cliente, chunks e tamanho da cidade

## B1. Resumo e vereditos do ESC

| Pergunta | Veredito | Número que decide |
| --- | --- | --- |
| Servidor × cliente | **A divisão já está certa.** Dos 29 sistemas auditados, tudo o que vale algo (posição, dano, loot, itens, construção, crafting, energia, veículos, relógio, ondas, XP, moedas, conquistas, quem ouve o chat) é decidido pelo servidor; o cliente desenha, toca som e prevê o próprio corpo. **Nenhum buraco HIGH.** Um risco **MÉDIO e latente**: o `SaveRequest` ainda lê o save inteiro do cliente e só é seguro porque quatro funções de "strip" prendem cada campo de volta (fail-open). | Tick com 6 sobreviventes e 150 zumbis: **2,2 ms médio / 3,1 ms p95** (`--!native`), orçamento 6 ms. Pior banda: **19,8 kB/s** por cliente (orçamento 23 kB/s) |
| Sistema de chunks? | **Não, como sistema.** Tudo por quadro ou por tick já é local por grade/raio (grade de sólidos 512 u + 128 u, grade de itens 256 u, hash de zumbis 64 u, flow field em tiles de 512 u ativos a 1280 u de alguém, interesse 800/1500/1650 u, itens 1800 u); o mapa estático custa **0 byte** (semente + hash). Chunk paga só em dois pontos: **ritmar a geração** e **expirar o cache de tiles** do flow field. | Gerar a cidade 1×: **0,35 s de CPU**, **6,2 MB**. WorldInit **0,2–27,7 KB**, independente do tamanho |
| O mapa pode ser maior? | **Pode.** Custo linear com a área e pequeno; tick, banda, WorldInit e desenho **não mudam**; o fio aguenta até **2,14×** a área (posição `u16` a 0,5 u). | 1,5×: geração 0,52 s, 9,7 MB, tick igual. 3×: 1,07 s, 19,8 MB e **não cabe no fio** |
| **Deveria**? | **Não agora.** Com o gerador atual área a mais é **só subúrbio**: lojas e cívicos são contagens fixas (31 lojas no 1×, 35 no 1,5×, 40 no 3×); horda e itens seguem o jogador; a cidade 1× já é grande para 6 (dois sobreviventes ao acaso a ≤ 1500 u só **2%** do tempo). | **1× nos públicos; 1,5× como opção de servidor privado**, depois de E-P2-1 e E-P1-5; 3× não |

**Ordem sugerida:** E-P0-1 (lista de permissão no `SaveRequest`); E-P1-1/E-P1-2 (ritmar a geração); E-P1-3/E-P1-4 (dois desperdícios que crescem com o mapa); E-P1-5 (farol de aliado); E-P1-6 (prever o E). **Não fazer:** Luau paralelo (`Actor`) no servidor; snapshot em delta antes de medir a banda real no Studio.

## B2. Método e ressalvas

- `node tools/bench-town.mjs [--scales 1,1.5,2,3] [--tick]` (novo, depois de `npm run build`) roda o `out/` compilado no CLI oficial do Luau (mesmo release travado por SHA-256 do `check:luau`), escalando `DESIGN.WORLD_W/H` (área × s, proporção mantida, múltiplos de 128 u) e movendo as quatro âncoras de chefe. Mede geração, passos do `pace`, heap, grades, varreduras O(sólidos), culling do chão, flow field e cache, tick (`--tick`) e WorldInit. Apoio: `test:replication` (d), `test:pool`, `PZ_SRC=<cópia escalada> node tools/validate-world.mjs` (5 sementes). Gerador interpretado (`-O2`, sem codegen, como no servidor do Roblox); `field`/`tick` com `--codegen` (como o servidor real); CPU via `getrusage` (roda 1 e 5 vezes e divide a diferença). Nenhuma linha de `src/` mudou: só o documento e `tools/bench-town.mjs`.
- **Máquina carregada** (4 núcleos, load 15–20): tempos de relógio são o mínimo de N; para a geração, CPU. Para o tick vale a medição sem carga.
- **CLI do Luau ≠ servidor do Roblox**: valem as **razões** entre escalas e sistemas, não o absoluto. A medida real já existe: o cliente imprime `[PZ-LOAD] town …: generated for the match in N ms` e o servidor loga `generated in N ms over F frame(s)` a cada fim de mundo (MP-22).
- **Celular não foi medido**: toda menção é estimativa.
- `test:replication` (f) (tick em Node) **falhou** por carga (p95 20,9 ms contra 16,7 ms); o mesmo tick em Luau `--codegen` deu 2,2 ms sem carga. Não é regressão.

## B3. Auditoria servidor × cliente (29 sistemas)

OK = certo como está; RESS. = certo com ressalva. As legendas "↑ servidor" e "↓ cliente" do documento não foram necessárias: **nada precisa subir para o servidor por confiança**.

| # | Sistema | Onde roda | V | Nota |
| --- | --- | --- | --- | --- |
| 1 | Movimento | Servidor simula inputs de 8 B a 60 Hz; cliente prevê e reconcilia | OK | Não há campo de posição no protocolo: sem speedhack, teleporte, noclip |
| 2 | Tick | Servidor, 60 Hz fixo, dívida ≤ 250 ms | OK | 2,2 ms médio contra 16,7 ms |
| 3 | IA dos zumbis | Servidor; no cliente no-op com `MP_PHASE ≥ 2` | OK | Uma horda, um relógio; interpolação a 20/10 Hz |
| 4 | Flow field | Servidor (Dijkstra multi-fonte, tiles de 512 u); classe antiga do cliente sem uso | RESS. | Cache de tiles **nunca expira**: 14,8 MB no 1× se o mapa todo for visitado, 39,2 MB no 3× (E-P1-4) |
| 5 | Chefes | Servidor; cliente interpola e reconstrói a centopeia pelo rastro | OK | Corpo de 50 segmentos não trafega: 14 B/chefe |
| 6 | População, spawn, ondas | Servidor, por aglomerado, S(k) | OK | MP-09 num lugar só |
| 7 | Combate | Servidor, rebobinagem ≤ 300/350 ms, margem de melee 12–24 u; cliente só cosmético | OK | Dispersão sorteada e nunca enviada. Resíduo: mira é input (aimbot só compra abate/XP, não moedas) |
| 8 | Dano, derrubado, reviver, morte, Rebirth, fim do mundo | Servidor | OK | `runOver`, `runHp`, `runHunger` presos ao save do servidor |
| 9 | Loot de prédio | Servidor rola; **conteúdo nunca vai no fio**; cliente só recebe `LootFlag` | OK | Cliente conhece a cidade (semente) mas não o que há nos pontos |
| 10 | Itens no chão | Servidor, ids dinâmicos, grade 256 u, teto 1000, 600 s | RESS. | MP-07: item > 30 s é "lixo" e vai no raio de 1800 u mesmo no escuro/atrás de telhado; cliente modificado vê o lixo, não zumbi, loot nem notícia |
| 11 | Crafting/usar/equipar/skill | Servidor valida estação pela posição **do servidor**, transação; cliente prevê a mochila | OK | |
| 12 | Construção | Servidor calcula onde a peça cai a partir da **própria** posição; tetos por conta (MP-24); anti-cerco | OK | Cliente só o fantasma; manda a aresta de ataque |
| 13 | Energia | Servidor a 4 Hz; `PowerSet` global de 7 B | OK | Global é certo: drone voa longe da base |
| 14 | Veículos | Servidor, estado quantizado (`rideKey.ts`); cliente prevê a montaria | OK | 0 byte novo (VEI-05 usa 3 bytes reservados) |
| 15 | Relógio/dia/chuva | Servidor; cliente reproduz e corrige a cada 10 s | OK | |
| 16 | Iluminação | Cliente desenha; servidor calcula a mesma luz para o interesse | OK | Duplicação de propósito: um decide quem vê, o outro desenha |
| 17 | Partículas, sangue, detritos | Cliente, por eventos `Fx` do servidor | OK | `Fx` inteiro = 0,8% dos bytes (18,6 KB em 20 s p/ 6 clientes) |
| 18 | Som | Cliente toca; servidor modela o **ruído** que a horda ouve | OK | |
| 19 | Geração da cidade | **Os dois**, da mesma semente (`generateTown`); servidor no boot e no fim do mundo, cliente atrás do logo (`townCache.ts`) | RESS. | **0 byte de mapa** (semente + hash no `InitBegin`). Cliente **não ritma** (um quadro de ~0,35 s) e a **cabeça** do gerador não é ritmada nem no servidor (E-P1-1/2) |
| 20 | Interiores | **Os dois**, semente inteira por prédio (`buildingSeed`, "never math.sin"); cliente só desenha com telhado aberto | OK | 53% do heap e ~90% do tempo de geração, mas são colisão: servidor precisa deles |
| 21 | Minimapa/GPS/bússola | Sem minimapa; GPS local ±1600 u no cliente; bússola aponta o acampamento mais perto | RESS. | Aliado além de 1650 u não chega ao cliente e nada aponta para ele (E-P1-5); `nearestCamp` varre todos os sólidos 1×/s (432 µs no 1×, 1,8 ms no 3×; E-P2-4) |
| 22 | Marcas de consciência | Servidor decide (2 bits no registro de 9 B, IA-03); cliente desenha | OK | 0 byte a mais |
| 23 | Interesse/anti-wallhack | Servidor | RESS. | Zumbi a ≤ 150 u no escuro vai (`DARK_SENSE_RANGE`, "ele ouve") e o lixo do item 10 |
| 24 | Chat | Servidor (`ShouldDeliverCallback`) | OK | Filtrar no cliente vazaria posição |
| 25 | XP, nível, moedas, dia da vida, conquistas, títulos | Servidor | OK | Nenhuma moeda por abate |
| 26 | Save e loja | Servidor (`UpdateAsync` com trava; `ShopAction`) | RESS. | `SaveRequest` sobreviveu à F3 (a doc de rede o dá como "removido") e hoje serve a configurações e 3 flags |
| 27 | UI, HUD, câmera, config, tutorial | Cliente | OK | Preferência pessoal |
| 28 | Lições do onboarding | Cliente lê o mundo local; funil de analytics é do servidor | OK | `countCampfires` varre todos os sólidos **por quadro** (157 µs no 1×, 744 µs no 3×; E-P2-4) |
| 29 | Admin | Servidor autoriza por UserId; câmera livre só visual, interesse ≤ 3000 u | OK | |

**Buracos de confiança (§2.2).** Canais C→S varridos: `Input` (8 B), `Intent` (presença e 7 verbos da mochila, cada um revalidado), `TimeSync`, `ShopAction` (RemoteFunction, preço do servidor), `LoadRequest`, pedidos de admin, `SaveRequest`. **Nenhum HIGH.**

| Sev. | Achado | Onde |
| --- | --- | --- |
| **MÉDIO, latente** | **Relatório fail-open.** `readProgress` lê ~30 campos do JSON do cliente (nível, XP, skills, dia, chefes, `runOver`, HP, fome, as quatro mochilas, munição, óleo, eletricidade, slots equipados…) e **quatro funções**, cada uma condicionada a uma fase, os prendem de volta: `stripClientProgress`, `stripClientBackpack`, `stripClientLife`, `stripClientAchievements` (mais `runHp`/`runHunger` em `sanitizeClientReport`). Hoje sobram só `settings`, `tutorialDone`, `firstInstall`, `equipTitle` (este checado contra títulos ganhos): nada explorável. O risco é o padrão: campo novo nasce **gravável pelo cliente** até alguém lembrar do strip; e subir `WORLD_SERVER_PHASE` acima de `MP_PHASE` (o "rollback" do `mpConfig.ts`) reabre a mochila inteira. | `shared/game/save.ts`; `server/main.server.ts` `processReport`; `server/sim/{progress,backpack,life}.ts`; `server/save/achievements.ts` |
| BAIXO (inerente) | Mira é input; AFK já não conta dia (`dayRefusal`) | — |
| BAIXO (desenho) | `DARK_SENSE_RANGE` 150 u; item > 30 s sem regra de luz/telhado; ambos documentados (§4.3 da doc de rede, MP-07) | `replication.ts`, `items.ts` |
| INFO | Cliente conhece cidade, tipos de prédio e pontos de loot (é a semente); o **conteúdo** do loot nunca viaja | `world.ts` |

## B4. Desperdícios e custos medidos

| Onde | O quê | Custo | Cresce com o mapa? | Correção |
| --- | --- | --- | --- | --- |
| Servidor | `scanTraps` re-varre **todos os sólidos** quando a chave `solids.size()×7919 + nextId×31 + nextDynamicId` muda, e `nextDynamicId` anda a cada item que cai | 62 µs nativo / 123 µs interpretado no 1×; 375/755 µs no 3× por tick com drop | Sim | Contador nos ganchos `addSolid`/`removeSolid` (E-P1-3) |
| Servidor | Cache de tiles do flow field nunca expira | 1408 tiles = 14,8 MB (1×); 4256 = 39,2 MB (3×) | Sim | Expirar tiles sem fonte por N min (E-P1-4) |
| Servidor | Relatório de save: JSON ≤ 8 KB a cada ≥ 10 s por jogador, só para configurações | Pequeno (~2–3 KB) | Não | Some com E-P0-1 (ou `Intent` de configurações) |
| Servidor | Dados só visuais gerados também no servidor (chão, tufos, trilhas, faixas, canteiros, cores) | 18% do heap (1,1 MB no 1×, 3,5 MB no 3×) | Sim | **Não mexer:** pular passes muda os sorteios do `TownRng`, a cidade e os ids |
| Cliente | `nearestCamp` (5 tags, 1×/s) | 432 µs (1×); 1,8 ms (3×) | Sim | Lista por deltas `SolidAdd/Remove` (E-P2-4) |
| Cliente | `countCampfires` por quadro enquanto a lição aberta | 157 µs; 744 µs | Sim | Idem |
| Cliente | Laço de culling do chão (`drawGround`) | 18 µs; 60 µs | Sim, O(lotes) | Chão na grade de 512 u, só se o mapa crescer (E-P2-3) |

Nenhum é problema **hoje** no 1×; `scanTraps`, o cache e o chão são os únicos custos por tick/quadro que crescem com a área.

**Custos de hoje.** Tick (6 sobreviventes a 3000 u do centro, 150 zumbis, replicação real): `-O2 --codegen` sem carga 2,21 ms médio / 3,13 p95 (zumbis 1,04, flow field 0,79, replicação 0,18, combate 0,04); `-O1 --codegen` (como o Studio) 2,27 / 3,41; com carga 4,1 / 9,9. **Banda** (`test:replication` d, pior caso): p95 **19,80 kB/s** por cliente; `Snap` ≈ **88%** dos bytes (3846 partes de 539 B em média, maior 897 B, folga de 103 B até os 1000 B do motor; 1446 de 2400 snapshots em 2 partes; 37 477 zumbis cortados pelo `SNAP_ZOMBIE_CAP` = 90); `Fx` 0,8%; `World` 0,3%. **Desenho** (`test:pool`, 1080p): 536 sprites numa luta à noite, 559 escritas de propriedade/quadro andando (525 `Position`), 0 Instance depois do aquecimento, 0 escrita de `ZIndex`; pool aquecido 428 sprites (976 Instances) liso ou 208 (408) com arte. Nada depende do tamanho do mapa.

## B5. Chunks: a cidade 1× medida e o veredito

**Cidade 1× (semente 7331):** 22 400 × 16 640 u (373 Mu², o mesmo do original); 17 ruas, 88 lotes (78 quadras, 6 parques, 4 praças de chefe), 70 cruzamentos, 280 faixas; **147 prédios** (105 casas, 31 lojas: 7 farmácias, 10 mercados, 7 armas, 4 roupa, 3 restaurantes; 3 escolas, 3 hospitais, 5 postos), 475 cômodos, 254 pontos de loot; **5474 sólidos** (2622 paredes, 1119 móveis, 491 janelas, 824 árvores, 271 carros, 147 registros de prédio). Geração: **345–361 ms de CPU** (~2,4 ms/prédio); relógio 537 ms = cabeça (ruas, lotes, colocação, árvores, carros) **52 ms sem pausa** (35–80 ms) + 146 passos de `pace` (média 3,3 ms, p95 8,5, máx. 17). **~90% do tempo nos interiores.** Heap **6,2 MB** (interiores 53%, prédios/árvores/carros/grade grossa 15%, cômodos/aberturas/pontos de loot 11%, só visual 18%, ruas/lotes 3%), igual no servidor e no cliente. Flow field ativo no pior caso: 174 tiles, 38 365 células, rebuild 28–56 ms dividido em ~1000 células por tick. Interesse: perto ≤ 800 u (sai a 880) a 20 Hz; médio 800–1500 u a 10 Hz; sai a 1650 u; itens 1800 u; escuro 150 u. Snapshot: cabeçalho 8 B + bloco próprio 28 B + 12 B/aliado + 9 B/zumbi (+1) + 14 B/chefe; partes ≤ 900 B; ≤ 90 zumbis. **WorldInit:** vazio 244 B; base (60 construções, 10 máquinas, 80 itens) 2,6 KB; base grande 9,9 KB; nos tetos (600/150/1000) 27,7 KB em 2 pacotes; codificar 2,4–6,5 ms.

**Tempo até o primeiro quadro após o Play ≈ RTT + 0,2 s, igual em qualquer tamanho.** O tamanho da cidade entra no boot (`prewarmTown`, 1,3 s depois do boot, **num quadro só**, ~0,35 s aqui; ~1,07 s no 3×) e a cada cidade nova; exceção: semente mudou (MP-22) entre boot e Play = uma geração síncrona no clique (+~1,1 s no 3×).

**O que já é chunk:** `SolidGrid` 512 u + fina de 128 u (consulta de tela 23–27 µs no 1×, 2× e 3×); `ItemGrid` 256 u (10 000 itens: 2,47 → 0,13 ms); hash de zumbis 64 u; flow field 174–181 tiles em qualquer mapa; replicação por raio; mapa estático 0 byte.

**Onde chunk ajudaria:** geração, **em forma de ritmo, não de streaming** (0,35 s é barato; o problema é o cliente pagar num quadro e a cabeça não chamar `pace`; o reset do servidor já cede a 8 ms por quadro). **Interiores preguiçosos** cortariam ~90%, possíveis porque cada prédio tem semente própria, mas os ids estáticos são sequenciais pela ordem de geração e gerar fora de ordem exigiria faixas de id por prédio (`mapHash`, `LootFlag`, `SolidShake` dependem deles): só vale a partir de ~3× ou se o celular medir mal (E-P2-7). Não ajudam: grade espacial, interesse, culling de sólidos (talvez o chão), salvar construções (600 × ~14 B ≈ 8,4 KB binário contra 4 MB por chave, servidores-e-dados §3.3: folga de 100×), WorldInit (27,7 KB, já em blocos de 16 KB), `StreamingEnabled` (só vale para `Workspace`; não há `Part`, performance.md §5.1).

**Veredito: não construir sistema de chunks.** Dois "chunks" pequenos pagam e cabem em P1: ritmar a geração e expirar os tiles.

## B6. Uma cidade maior

Protótipo: gerador real, mudando só `WORLD_W/H` e as âncoras de chefe (coordenadas absolutas em `constants.ts`; sem escalá-las ficariam no noroeste). Semente 7331 nas medidas; 5 sementes no validador.

| Medida | 1× | 1,5× | 2× | 3× |
| --- | --- | --- | --- | --- |
| Dimensões (u) | 22 400 × 16 640 | 27 392 × 20 352 | 31 616 × 23 552 | 38 784 × 28 800 |
| Prédios (casas / **lojas** / cívicos) | 147 (105/**31**/11) | 221 (175/35/11) | 313 (266/36/11) | 451 (400/40/11) |
| Lojas de armas | 7 | 9 | 6 | 8 |
| Pontos de loot / cômodos | 254 / 475 | 408 / 729 | 544 / 1019 | 829 / 1546 |
| Sólidos | 5474 | 8224 | 11 359 | 16 771 |
| **Geração, CPU** | 345–361 ms | 522 ms | 708 ms | 1068–1090 ms |
| Geração, relógio / cabeça sem pausa | 537 / 52 ms | 638 / 91 | 958 / 65 | 1528 / 139 |
| **Heap da cidade** (servidor e cliente) | 6,2 MB | 9,7 | 12,8 | 19,8 |
| Cache do flow field, mapa todo visitado | 14,8 MB | 20,5 | 25,2 | 39,2 |
| Flow field ativo (6 a 3000 u) | 174 tiles | 177 | 178 | 181 |
| Tick com carga (média / p95) | 4,10 / 9,94 ms | 4,82 / 10,02 | 3,95 / 9,14 | 4,03 / 8,82 |
| Banda por cliente (cena do tick) | 5,7 kB/s | 5,5 | 5,6 | 5,5 |
| `scanTraps` (interpretado) | 123 µs | 302 | 479 | 755 |
| `nearestCamp` / `countCampfires` | 432 / 157 µs | 817 / 334 | 1187 / 492 | 1840 / 744 |
| Laço do chão / `querySolids` de tela | 18 / 24 µs | 27 / 24 | 37 / 27 | 60 / 23 |
| `validate:world` (sementes OK de 5; violações EDI-02) | 5/5 | 4/5 (1) | 3/5 (3)¹ | 2/5 (5) |
| Cabe no fio? (`POS_MAX` = 32 767,5 u) | sim | sim | sim (31 616) | **não** (38 784) |

¹ O validador do 2× rodou com 31 744 × 23 552; a diferença de 128 u não muda a conclusão. WorldInit é 0,2–27,7 KB em todas.

**Leitura:** geração e memória crescem **linear com a área** (~0,95 ms de CPU por Mu², ~2,4 ms por prédio, ~17 KB de heap por Mu²); tick, banda, WorldInit, flow field ativo e culling de sólidos ficam planos. As **únicas falhas do validador são EDI-02** (escola/hospital sem pátio/estacionamento no lote); CID, VEG, EDI-01 (com `moveActor` em cada porta), INT-01 e a cidade toda alcançável passam em todas as escalas.

**Limites técnicos:**
- **Posição no fio:** `POS_SCALE = 2` (u16 a 0,5 u), `POS_MAX = 32 767,5 u`: até **2,14×** a área na proporção atual; acima disso toda posição (`Snap`, `SolidAdd`, `ItemAdd`, `ZombieDied`…) **é cortada na borda em silêncio**. Para passar: coordenadas relativas ao espectador no `Snap` (o interesse de 1650 u cabe em 13 bits a 0,5 u) e u24 nos eventos absolutos (E-P2-6).
- Id de prédio no `LootFlag` (`u16`): ~16 800 ids estáticos no 3×; o limite chega em ~11× a área.
- Chaves de tile/hash (`KEY_ORIGIN` 1024, `STRIDE` 4096; hash 4096/8192) e registradores do Luau: sem limite prático / sem efeito.
- Memória do servidor (19,8 MB de cidade + até 39 MB de cache no 3×): pequena; o cache sem expiração é o que cresce. Memória do celular: a doc do Roblox não fixa número (usar aparelho de referência e Developer Console; `GetTotalMemoryUsageMb` já no card de Stats do admin); não decide.
- **Tempo de geração no celular:** hoje um quadro só; no 3× ~1,1 s aqui e, **estimativa**, vários segundos num celular fraco, com a tela congelada. **Precisa de E-P1-1 antes de qualquer aumento.**

**O jogo com mais área.** A horda e os itens soltos **seguem o jogador**: zumbi ambiente nasce num anel de 720–1080 u e é reciclado além de 1080 u de todos (`population.ts`); cota `40 × S(k)` por aglomerado; itens soltos `6 × S(k)` num anel de 600–1800 u. Densidade perto do jogador é a mesma em qualquer tamanho; não existe zumbi longe de todo mundo.

| Escala | Telas de 2200 × 1300 u (total; por jogador de 6) | Distância média entre 2 sobreviventes | Chegar a um aliado: a pé / bici / moto | P(≤ 1500 u) | Atravessar a largura: a pé / moto |
| --- | --- | --- | --- | --- | --- |
| 1× | 130 (22) | 9 622 u | 60 / 35 / 25 s | **2,0%** | 101 / 42 s |
| 1,5× | 195 (32) | 11 881 u | 74 / 43 / 30 s | 1,3% | 125 / 51 s |
| 2× | 261 (44) | 13 879 u | 86 / 50 / 35 s | 1,0% | 145 / 60 s |
| 3× | 391 (65) | 17 095 u | 106 / 62 / 44 s | 0,6% | 179 / 74 s |

(Modelo: dois pontos ao acaso dentro da borda de 600 u; caminho × 1,3; a pé 210 u/s, bicicleta 360, moto 510. Um dia tem 387 s de dia e 218 s de noite; o sangramento do derrubado é 30 s, MP-03.)

- **6 jogadores:** o 1× já não é pequeno; quem entra nasce a 150–400 u de um aliado (§7.1 da doc de rede). Crescer a área **afasta** o grupo: aglomerados menores (S(k) menor, menos horda compartilhada), menos reviver a tempo, fim do mundo (MP-22) mais perto.
- **Loot (estimativa, hipótese dita):** ~10 s por prédio, ~6 prédios/min por jogador; 6 jogadores esvaziam os 147 prédios em ~4 min (o loot volta em 12 h de jogo = 302 s); 221 prédios no 1,5× = ~6 min. O que se disputa são **lojas** (7 de armas, 7 farmácias), que **não crescem** com a área (31, 35, 36, 40): ajustar nº de lojas e respawn por jogadores é mais barato que crescer o mapa.
- **Ondas:** nascem em volta de cada aglomerado, teto de 150; área maior convida a espalhar: seis aglomerados de 1 dividem os 150 (só a cota ambiente soma 240) e, nas noites de onda grande, ninguém vê a onda cheia.
- **Veículos:** a moto corta a travessia de 101 para 42 s no 1× (179 para 74 s no 3×); em mapa maior passam de conveniência a necessidade.
- **Chefes:** as 4 âncoras são absolutas; precisam virar frações do mapa. **Minimapa:** "onde está meu grupo" vira a pergunta nº 1 (E-P1-5, vale já no 1×).

**Recomendação de tamanho:**

| Servidor | Tamanho | Por quê |
| --- | --- | --- |
| Público (até 6) | **1×** | Custo não é o problema; o jogo é. Só subúrbio, afasta o grupo (2% → 1,3%), alonga reencontros; achar aliados e ter lojas se resolve sem mexer na área |
| Play solo | 1× | É o mapa do original para um jogador |
| **Privado (VIP)** | Opção do dono: **Normal (1×) ou Grande (1,5×)**, junto com a cidade persistente (G-P1-1) | +0,17 s de CPU e +3,5 MB, cabe no fio, passa no validador após conserto do EDI-02; para quem **quer** explorar e construir longe: escolha, não padrão |
| 2× | Não por enquanto | Cabe no fio (por 1 151 u), mas travessia > 2 min e validador falha em 2 de 5 |
| 3× | **Não** | Quebra o fio (E-P2-6), ~1,1 s de geração aqui, 3 min a pé de borda a borda; a área a mais traz 295 casas e 9 lojas |

**Antes de oferecer o 1,5× (ordem):** E-P1-1; E-P2-1 (gerador escalar o conteúdo: escolas, hospitais, postos e parques por nº de lotes, `DOWNTOWN_REACH` (hoje 2 lotes) por √área, âncoras de chefe como frações, EDI-02 consertado); E-P2-2 (tamanho viaja com a semente: 1 byte no `InitBegin`/`WorldReset`, atributo ao lado de `pz_world_seed`; o `mapHash` já pega cliente que gerou o tamanho errado); E-P1-5; E-P1-3/E-P1-4. Nada exige chunks, streaming de interiores, WorldInit em pedaços ou mudança no interesse.

## B7. Outras melhorias servidor × cliente (§5)

- **Partículas 100% no cliente:** já são (`Blood`/`Debris`/`Shake`, 6–8 B; `Fx` 0,8%). Nada a fazer.
- **Margens de validação de acerto:** rebobinagem ≤ 300 ms (350 no anel médio) com teto pelo RTT filtrado e continuidade da vista; melee +12 a +24 u e ±6°; `test:combat` c'': 99,3% dos tiros honestos a 450 u/s registram. Certo como está; a decisão em aberto da doc de rede (alargar o teto para o buffer real do cliente) é do dono.
- **Snapshot em delta/compressão:** `Snap` é 88% dos bytes; zumbi = 9 B com x, y absolutos; delta contra o último snapshot confirmado cortaria ~2 B/zumbi (~20% do `Snap`, ~3,5 kB/s no pior caso) mas exige base por cliente num canal que perde e reordena; o motor já comprime o `buffer` e o tamanho real no fio **não foi medido**. **Não agora:** medir no Studio (Shift+F3, "Server Stats", MicroProfiler) com 6 clientes; se precisar, coordenadas relativas ao espectador (sem base nem estado; resolvem o `POS_MAX`) antes de delta.
- **Lacuna de predição:** movimento, arma, recarga, troca, crafting e montaria são previstos; **o E não é** (porta, item, revistar, acender esperam o servidor: comando na fila ~33 ms + lote do `World` a 20 Hz ≤ 50 ms + RTT; a 140 ms de RTT ~200 ms até a porta abrir, e o corpo previsto bate na porta fechada até o `DoorSet`). Construir também espera, de propósito. E-P1-6; sangue e abate continuam esperando confirmação (§2.1 da doc de rede).
- **Luau paralelo (`Actor`):** **Não.** Tick 2,2/3,1 ms contra 6 ms de orçamento (flow field 0,79 ms); os seis bloqueios de `performance.md` §1 (o `querySolids` que escreve, a passada Gauss-Seidel, o RNG em ordem…) continuam. Reabrir só se o Studio medir p95 > 6 ms com 6 jogadores espalhados e combate, depois do `--!native` e das alavancas da §3.2 da doc de rede.
- **`--!native`:** já em 17 módulos (`physics`, `solidGrid`, `codec`, `zombieBrain`, `flowField`, `replication`…); o gerador não é nativo e não precisa (uma vez por cidade, ritmado).
- **Farol de aliado distante:** aliado só vai no `Snap` dentro do interesse (sai a 1650 u); dois sobreviventes ao acaso estão fora disso **97,6%** do tempo no 1×. E-P1-5: `AllyBeacon{slot, x/32, y/32}` a 1 Hz, confiável ou não, só de quem está fora do interesse, ≤ 5 × 5 B/s por cliente; alimenta bússola, GPS, placar e seta na borda. Co-op sem PvP: saber onde o aliado está não é trapaça.

## B8. Lista priorizada do ESC (§6)

Esforço: S ≤ 0,5 agente-dia, M 1–2, L 3+. Risco = o de quebrar algo.

| ID | O quê | Por quê (número) | Esf. | Risco e suítes | Onde |
| --- | --- | --- | --- | --- | --- |
| **E-P0-1** | `SaveRequest` por **lista de permissão**: o relatório lê só `settings`, `tutorialDone`, `firstInstall`, `equipTitle`; o resto copiado do save do servidor; os 4 strips viram segunda linha (ou trocar o relatório por `Intent` de configurações, como a doc de rede previa). Mesma regra de `titles`, `zombieKills`, `achievements` ("copied, never read from `r`") | Fecha o MÉDIO latente: ~30 campos entram pelo relatório | S | Baixo; **revisão independente de save**; `save`, `items`, `net`, `settings`, `analytics` | `shared/game/save.ts` `readProgress`/`sanitizeClientReport`; `server/main.server.ts` `processReport` |
| E-P1-1 | **Ritmar a geração no cliente**: `generateTown(seed, pace)` numa thread, cedendo a cada ~8 ms, no `prewarmTown` e menus; na partida (`takeTown` sem cache e cidade nova do MP-22) o mesmo, atrás de "Loading town" curto | Hoje um quadro de 0,35 s (celular: várias vezes); 1,1 s no 3× | S–M | Baixo-médio: `cache`, `lobby`, `reset` esperam geração síncrona | `client/boot/townCache.ts`, `client/gameLoop.ts`, `client/main.client.ts` |
| E-P1-2 | **`pace` dentro da cabeça do gerador** (entre lotes, árvores, carros) | Reset do mundo engasga 35–80 ms no 1×, 139–180 ms no 3× | S | Baixo: `pace` não muda a cidade por contrato (`reset`, `validate:world`, `mapHash`) | `shared/game/world.ts` `generateTown` |
| E-P1-3 | **`scanTraps` por contador** em `addSolid`/`removeSolid` | 62–123 µs (1×), 375–755 µs (3×) por tick com drop | S | Baixo: `ai`, `world`, `items` | `shared/sim/ai/zombieBrain.ts` |
| E-P1-4 | **Expirar tiles do flow field** sem fonte há N min (devolver `stat`/`grid` ao pool) | 14,8 MB (1×), 39,2 MB (3×), nunca volta | S | Baixo: `ai`, `server-sim` | `server/sim/flowField.ts` `tileAt`, `startRebuild` |
| E-P1-5 | **Farol de aliado distante** (posição grossa, 1 Hz): bússola, GPS e placar apontam para o grupo | 97,6% do tempo fora do interesse no 1× | M | Baixo: evento novo no `World`, decodificador estrito; `net`, `replication`, `hud` | `shared/net/protocol.ts`, `server/net/replication.ts`, `client/ui/hudNav.ts` |
| E-P1-6 | **Prever o E** da porta (colisão e desenho) e do item pego, desfazendo na recusa | ~RTT + 60 ms até a porta abrir | M | Médio: portas trancadas (MP-11), dois no mesmo item (MP-06); `predict`, `world` | `client/systems/interaction.ts`, `client/net/worldMirror.ts`, `client/net/prediction.ts` |
| E-P2-1 | **Gerador escalar o conteúdo com a área** + EDI-02 consertado | 1,5× = +70 casas e +4 lojas; EDI-02 falha 1/5 (1,5×) e 3/5 (3×) | M | Médio: muda a cidade de toda semente se tocar o 1×; manter o 1× **byte a byte** (validador e `mapHash` da 7331) | `shared/game/world.ts` (`SCHOOLS`, `HOSPITALS`, `GAS_STATIONS`, `PARKS`, `DOWNTOWN_REACH`, `pickLots`) |
| E-P2-2 | **Tamanho junto com a semente** (1 byte, `pz_world_scale`) e opção "Grande (1,5×)" no privado | Pré-requisito do 1,5× | S–M | Baixo: `net`, `reset`, `cache` (chave vira semente + tamanho) | `shared/net/protocol.ts`, `server/net/mpHost.ts`, `client/boot/townCache.ts` |
| E-P2-3 | Chão (lotes, faixas, cruzamentos) na grade de 512 u | 18 → 60 µs; só se o mapa crescer | S | Baixo: `world-art`, `render:map` | `client/view/worldView.ts` |
| E-P2-4 | Bússola e lição do fogo por listas mantidas pelos deltas | 432 µs/s e 157 µs/quadro (1×) | S | Baixo: `hud`, `items`, `nav` | `client/ui/hudNav.ts`, `client/onboarding/objectives.ts` |
| E-P2-5 | Snapshot mais enxuto (relativo ao espectador; delta depois), **só depois de medir** no Studio com 6 clientes | Até ~3,5 kB/s de 19,8; 37 477 zumbis cortados no teste (d) | M–L | Médio: codec é o coração do fio; `net`, `replication`, `zombie-motion` | `shared/net/codec.ts`, `protocol.ts` |
| E-P2-6 | Fio além de 2,14×: posições relativas ao espectador, u24 nos eventos absolutos | Só se o mapa passar de 32 767 u de lado | M | Médio | `shared/net/codec.ts` |
| E-P2-7 | Interiores preguiçosos com faixa de id por prédio | Corta ~90% da geração; só ≥ 3× ou se o celular medir mal | L | **Alto**: ids estáticos, `mapHash`, colisão prevista, `LootFlag` | `world.ts`, `interiors.ts` |

**Decisão, não trabalho:** manter **1×** nos públicos. Reabrir com dados de jogo (quanto os grupos se espalham, quanto levam para esvaziar as lojas) depois de E-P1-5, que também mede isso.

## B9. Contradições doc × doc/código (ESC §7) e descartados (§8)

- `MULTIPLAYER.md` ainda abre com "proposta de arquitetura (nada implementado)"; o código está em `MP_PHASE = 2` (mesma I3 do GAP, tratada lá como resolvida).
- `MULTIPLAYER.md` §1 diz "~1,9 mil sólidos"; a cidade tem **5 474** (interiores EDI-08..15).
- Custo da geração aparece como "100–250 ms" (§3.1 da doc de rede, delta do heartbeat no reset) e como "um segundo ou mais de Luau" (`server/net/mpHost.ts`, `RESET_SLICE_S`); medido: **0,35 s de CPU** no 1×. O log `generated in N ms over F frame(s)` do reset real decide.
- `docs/research/performance.md` fato 1 ("o tick de 60 Hz tem zero zumbis") e a C6 descrevem a fase 1; com `MP_PHASE = 2` a horda roda no servidor; o resto do documento vale.
- `MULTIPLAYER.md` §4.1 dá `SaveRequest`/`SaveAck` como "Removidos na F3"; continuam, carregando configurações e flags (E-P0-1).

**Descartados:** mandar o mapa pelo fio em chunks (hoje 0 byte); pular a geração dos dados só visuais no servidor (18% do heap, mas muda `TownRng`, cidade e ids); escalar a cidade pelo nº de jogadores do momento (o tamanho só muda quando a cidade nasce, e quem está lá não é quem estará depois); chunk no salvamento das construções (cabe numa chave com folga de 100×); mover luz ou alpha dos zumbis para o servidor (já há cópia para o interesse); mover partículas (já no cliente); `Actor` no servidor.

---

## Como isso se conecta

- **Mesma raiz, dois ângulos.** O GAP diz *o que falta ao jogador* (primeira impressão, solo, base, retenção); o ESC diz *o que o sistema aguenta* (custo, segurança, tamanho). Os dois convergem em três pontos: (1) **cidade 1× nos públicos**, com 1,5× só como opção do privado, atada à **cidade persistente (G-P1-1)**; (2) **achar os aliados** (E-P1-5 farol) como base do co-op, junto de G-P1-2 (pings) e G-P1-7 (espectar); (3) **medir antes de otimizar** (G-P2-6 painéis de analytics, E-P2-5 banda no Studio, `[PZ-LOAD]`).
- **Persistência cabe.** O ESC mostra que 600 construções ≈ 8,4 KB binário contra 4 MB por chave (servidores-e-dados §3.3): o tamanho **não** é o custo de G-P1-1; o custo é formato novo, migração, RTBF do dono do servidor e revisão de save/segurança [inferência].
- **Segurança de save × novos campos.** G-P1-1, G-P1-6, G-P1-9 e G-P1-4 acrescentariam estado persistente/concedido; E-P0-1 (lista de permissão) é o que impede que campo novo nasça gravável pelo cliente [inferência].
- **Gerador e `mapHash`.** E-P2-1 exige manter o 1× byte a byte; G-P2-8 (marcos fixos) também mexe no gerador. As duas mudanças disputam o mesmo contrato (sorteios do `TownRng`, ids estáticos, `mapHash` da semente 7331) [inferência].
- **Mundo, dia e matchmaking.** G-P0-1 usa o **dia do mundo** (`waves.ts:335`) e atributos `WorldDay`/`Survivors`; o ESC §4.3 lembra que quem entra nasce a 150–400 u de um aliado e que S(k) escala horda e itens por aglomerado: tamanho e dispersão do grupo mexem em S(k).
- **Regras tocadas (DESIGN_RULES):** MP-00..25, UI-06/09, MON-01/03/05, CON-03/04, IA-01..05, LUZ-04, VEI-05, EDI-02. Outros documentos: `docs/MULTIPLAYER.md` (§4.2, §6, §7.4, §11, D5, D11), `docs/research/servidores-e-dados.md`, `docs/research/performance.md`, `docs/MONETIZATION.md`, `docs/CREATOR_HUB.md`, `docs/ANALYTICS.md`, `design/audio-credits.md`, `docs/ROADMAP.md` (fila do dono, citada pelo CLAUDE.md e não lida aqui).
- **Decisões do dono que travam itens:** G-P1-3 (emenda à UI-09, "sem barra de uso rápido"), sinal de matchmaking (CREATOR_HUB "Custom matchmaking — não agora"), alargar o teto da rebobinagem (ESC §5), rodar `upload-art` (arte dos chefes, ART-14), escolher o id do som da injeção (pendência D), o tamanho do 1,5× como opção de privado.

## Recomendações

Minhas, a partir das duas leituras. Todas [inferência].

1. **Fazer E-P0-1 primeiro e antes de qualquer item que acrescente campo ao save** (G-P1-1, G-P1-4, G-P1-6, G-P1-9). É S, risco baixo, e fecha o único achado de segurança dos dois documentos; depois dele, campo novo deixa de nascer gravável pelo cliente.
2. **Reconciliar os documentos antes de planejar.** O GAP ficou com a tabela do §0/§5 e as tabelas do §2/§3 desatualizadas em relação a G-P0-1/2/3/4 (ver A5); corrigir evita reabrir trabalho feito (Play solo, atributos `WorldDay`, farol da moto) e evita que o `ROADMAP.md` herde IDs duplicados. Prefixar os IDs (G-/E-) ou renumerar, e unificar a escala de esforço (S/M/L dos dois documentos difere).
3. **Lote de itens S e de baixo risco, em paralelo:** E-P1-2, E-P1-3, E-P1-4 (ESC), G-P1-4 badges (checar custo no Context7) e G-P1-8 convite de amigos. Dão ganho imediato (engasgo do reset, memória, perfil, co-op) sem tocar protocolo nem save.
4. **E-P1-1 (ritmar a geração no cliente) antes de qualquer cidade maior e antes de mais fins de mundo na rotina.** Cada cidade nova (MP-22) repete o quadro congelado; o número do celular é estimativa, então medir `[PZ-LOAD]` em um aparelho fraco decide se E-P2-7 algum dia entra.
5. **Tratar a "consciência de grupo" como um pacote de protocolo:** E-P1-5 (farol), G-P1-2 (pings), G-P1-7 (espectar). Os três mexem no que o servidor manda além do interesse e nas regras de MP-07; desenhar juntos evita três eventos novos incompatíveis e produz os dados que o ESC pede para reabrir a decisão de tamanho do mapa.
6. **Levar agora ao dono a decisão de G-P1-3 (uso rápido).** É a única com impacto 4 bloqueada por uma regra (UI-09); o resto de P1 pode andar sem ela.
7. **Cadeia do 1,5× privado só se for virar produto:** E-P1-1 → E-P2-1 (1× byte a byte) → E-P2-2 → E-P1-5 → G-P1-1. Fora disso, 1× em todo lugar; o ESC mostra que o tamanho maior traz subúrbio, não conteúdo (31 → 35 lojas).
8. **Medir no Studio antes de mexer no fio:** 6 clientes, "Server Stats" e MicroProfiler, para decidir E-P2-5 e confirmar a banda real; o `Snap` é 88% do tráfego, mas o tamanho comprimido no fio nunca foi medido.
9. **Usar o jogo para responder às críticas ao original, juntando G-P1-5 (encomendas), G-P2-9 (motivo para sair à noite) e G-P1-6 (desafios diários):** é o conjunto que ataca "ondas restringem a exploração" e a falta de gancho diário, e todos exigem só servidor + HUD, sem monetização (MON-01 intacta).
