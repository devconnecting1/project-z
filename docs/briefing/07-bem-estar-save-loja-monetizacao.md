# 07 — Bem-estar (BEM), Save (SAV), Loja e Monetização

Fontes lidas inteiras: `docs/DESIGN_RULES.md` l.788–854 (§14A, §15, "Como adicionar uma regra"), `docs/SHOP.md`, `docs/MONETIZATION.md`. "[inferência]" = leitura minha. MON/UI/MP/CON-xx aparecem só como citados por estes arquivos.

## 1. Bem-estar (BEM)

**Origem:** 2026-09-24 o dono delegou ao orquestrador, que adotou `docs/research/MOTIVATION_AND_ETHICS.md` (§4.0, §5, §6). Sucesso = jogador que **volta porque vale a pena** (D7, avaliação, necessidades satisfeitas), não quem fica mais (tempo mede "querer"). **Cinco perguntas** a toda proposta de retenção/economia/feedback: transparência (funciona se o jogador souber como?), a quem serve, ausência (pune quem parou?), menor (ok para criança de 10 anos e os pais?), dinheiro (vira pressão com Robux?). MON diz *o que* não se vende; BEM diz *como* o jogo não empurra; UI-06: nada da BEM prende numa tela; contrato/evento/badge só com gatilho do servidor (CON-04, MP-00). Todas ✅ e [revisão] (BEM-04: revisão + auto).

- **BEM-01 Nada se perde por não jogar:** nada salvo expira/apodrece em tempo real com o jogador fora. Exceção: MP-24 (obra de quem saiu apodrece em servidor vivo). Servidor privado persistente (gap P1-1): mundo vazio **congela**.
- **BEM-02 Só o mundo tem pressa:** contagem só da noite e da janela de 30 s (MP-22); oferta/preço sem prazo ou estoque artificial; sem "last chance"; "See Price"/"View Item", não "GET IT NOW". **Robux (2026-09-24):** só guarda-roupa, só cosmético, preço em R$ ao lado do de moedas, "See Price" secundário, foco no botão de moedas; nunca na tela de morte, no menu da partida ou numa noite.
- **BEM-03 Acaso nunca à venda:** nenhum sorteio comprável com Robux ou moeda comprável. Sorte só de jogar (saque de prédio, MP-05/ITM-03). É a MON-03 com a definição do Roblox (`ArePaidRandomItemsRestricted`).
- **BEM-04 A noite termina bem** (implementado 2026-09-24): às 06:00, para quem atravessou a noite vivo (< metade da noite = sem relatório), o **cartão do amanhecer** (`client/ui/dawnCard.ts`) na caixa do banner: "Night survived" + zumbis abatidos (`zombieKills`, servidor), dano recebido (HP do servidor, nunca da predição) e itens achados. **"Progress saved" só com a palavra do servidor** (mesmo `SaveAck` do indicador SAV-01; "Progress not saved — retrying" em vermelho; silêncio não é promessa): o amanhecer vivo é save por evento (`dawn`, ~18 s) que **pergunta** (`dawnAsks`, `answersDawn`); cartão espera ≤ 24 s, fica 12 s, "saved" ≥ 3 s. ❌ "Your town will be here" (MP-22). **Linha da pausa**, 1×/sessão, decisão só do servidor: sessão ≥ **90 min** (`BREAK_NUDGE_MIN`) e noite vivida de pé desde a meia-noite → "You've played for over 90 minutes. Dawn is a good time for a break." + evento `BreakNudge`; sem recompensa nem contagem. **Nunca bloqueia (UI-06):** some sozinho; só o ╳ (≥ 44 px) é botão; resto não é `Active` nem `Selectable`; sem movimento. Checagem: `test:hud` §11, `test:save`, `test:body` §33, `test:analytics` §12c–d, `test:nav`, `test:contrast`.
- **BEM-05 Voltar é premiado, faltar nunca punido:** desafios acumulam sem sequência (3 por dia real, 72 h cada, só servidor conta); evento volta; "welcome back" = presente pequeno.
- **BEM-06 Notificação só aceita, informativa, rara:** nunca culpa/pressa/sequência; hoje nenhuma existe; se houver: prompt padrão, nunca na 1ª sessão, ≤ 1/semana (teto Roblox: 1/dia), só evento real.
- **BEM-07 Sucesso medido com guarda:** nada fica por subir tempo de sessão ou gasto se piorar D7, avaliação ou parada ao amanhecer (guardas: `docs/ANALYTICS.md` §15: `SessionLength`, `SessionEnded`, `BreakNudge`, D7, Feedback). O diretor (`director.ts`) **só ritma a noite**: dificuldade, spawn e saque nunca olham moedas, compras ou tempo.
- **BEM-08 Menor por padrão:** 9–17 anos (Moderate, aberto à conta Select 9–15); falha ensina (morte: causa + dica, UI-13). Implementado: **Reduzir Movimento (P0)** — câmera não treme e árvore/carro/lixeira/construção/máquina atingidos ficam parados ("tirar, não trocar"; `test:flinch` §5, `test:settings` §10); **level-up diz o que deu** ("Level 5 · +1 skill point · Backpack › Skills"; 1 nível = 1 ponto; `test:hud` §11).
- **Adiado (2026-09-24):** contratos diários, pings/crédito por reviver, espectar, **respec grátis por vida** (pede campo novo no save, ação auditada, ressincronizar a mochila).

**❌ Não faremos** (18): loot box/gacha/roleta com Robux ou moeda comprável · vender moedas por Robux · pay-to-win (XP, dano, vida, velocidade, reviver, espaço, sorte) · Robux para pular espera · sequência que pune, recompensa que expira · construção/item que apodrece offline (exceto MP-24) · urgência falsa (contagem, "últimas unidades", "de/por") · exclusivo de evento que não volta, passe pago com prazo · notificação de culpa · anúncio com recompensa · compra em Robux na perda (morte, derrubado, fim do mundo) · dificuldade/spawn/saque por gasto ou tempo · quase-acerto, festa sobre perda · incentivo personalizado para prolongar sessão · prêmio por convidar amigos · botão confuso, compra com um toque, confirmshaming · grind artificial para vender atalho · A/B só de tempo/gasto sem guarda.

**Nova regra:** ID novo; ✅/❌ + motivo; **[auto]** só com checagem no validador, senão **[revisão]**; exceção de gameplay registrada na regra ou na seção de escala.

## 2. Save (SAV-01)

**Dono, 2026-09-24:** "Não faz ter a opção do usuário salvar manualmente, pois o Save tem que ser automático e que faça sentido." ❌ botão Save; ❌ remote/tecla com que o cliente peça gravação. Por quê: o botão mentia (só o autosave, até 60 s depois, escrevia); cliente que escolhe o momento = spam de DataStore e save-scumming; mundo que nunca pausa não tem "lugar seguro".

- **Cadência** (`server/save/saveCadence.ts`): autosave **60 s** (só sessão alterada), saída, `BindToClose` e save **por evento** (compra, Rebirth, New game, nível, skill, dia sobrevivido, título, morte, levantar, vida nova, craft raro, `dawn`). Coalescido: espera 3 s; nenhuma gravação a < **15 s** da anterior (máx. 4/min; saída/desligamento exempt); só com orçamento de `UpdateAsync` ≥ 8. Save idêntico não é reenviado. Falha recua 15 → 30 → 60 s.
- **Pior janela de perda** numa queda sem `BindToClose`: **16 s** após evento, **61 s** no resto. Sair e trocar de servidor não perdem nada.
- **Robux:** `ProcessReceipt` só concede após gravar (exceção ao coalescimento).
- **Indicador** (`client/ui/saveIndicator.ts`): disquete na barra do Roblox, só quando o servidor avisa: "Saving..." / "Saved" (2,5 s) / "Progress not saved — retrying" (vermelho, 1×, fixo até gravar). **Aceito (L5):** 1º save por evento só ~15 s após entrar.
- **Checagem:** `test:save` §32, `test:body` §32, `test:hud` §9, `test:menus` §6; visual na barra real = [revisão] no Studio.

## 3. Loja e preços (SHOP)

Fonte única: `src/shared/data/shop.ts`; `test:shop` falha se tela, servidor, dados **ou o SHOP.md** divergirem ou preço sair da faixa de horas. Cliente manda só o id (`price` nunca é lido); **não existe venda** de itens; moedas só jogando (MON-01).

| Faixa (h de jogo médio) | Produto: preço (h) |
| --- | --- |
| starter 0,5–1,5 | First Night Kit 20 (1,1: Cotton clothes, Axe, Flashlight); Builder's Basics 15 (0,8) |
| supply 1,5–4 | Pantry Crate 30 (1,6); Ammo Makings 40 (2,2; matéria-prima, munição pronta nunca); Medic Bag 45 (2,4); Workshop Supplies 60 e Electronics Box 60 (3,2) |
| rental 0,5–1,5 | Pet Pigeon 20, Pet Carolina 20 (1,1): pet **por esta vida** (até New game/fim da cidade) |
| common 3–5 | Pigeon 70, Carolina 70 (3,8), White pigeon 90 (4,9) |
| rare 10–15 | Malamute 220, Doberman 220 (11,9), Santa 250, Cowboy 250 (13,5) |
| top 25–40 | Zombie 600, Eagle 600 (32,4) |

Guarda-roupa inteiro: **2.370 moedas = 128 h** (médio) / 74 h (forte). Trajes/pets são para sempre e **vistos por todos** (MON-04). **Rebirth:** `10 + 10·d²` (10, 20, 50, 100…; d zera no New game): 0,5 h o 1º, 2,7 h o 3º, 9,2 h o 5º; a saída grátis é esperar o amanhecer (MP-21). **Renda:** Welcome gift +20 (1×/save), Day survived +3 por meia-noite vivida (≥ 50% do dia, sem AFK), Record day +10 (múltiplo de 5), Boss +8 (≥ 3% do dano ou 20 s). Títulos nunca vendidos (MON-05).

**Modelo:** dia = **605,2 s** reais. Perfis (moedas/h; vida): `new` 8,6 (1,5 h), `average` **18,5** (4 h), `strong` 32,0 (10 h) — premissas "para serem discutidas", a corrigir com o painel Economy. **Dono, 2026-09-24:** valores "desafiadores" (comum ~3–5 h, raro ~10–15 h, topo ≥ 25 h; 1ª compra na 1ª/2ª sessão). **Promessas testadas:** novo compra o pacote mais barato em ≤ 2 h (1,7); topo ≥ 15 h até para o forte (18,8); Rebirth 1º 0,25–1,5 h, 3º ≥ 2 h, 5º ≥ 8 h; pacote de pet ≤ 50% da vida média e ≤ 35% do pet permanente (`PET_RENTAL_SHARE`); Robux 8–16 por hora de jogo (hoje 10,1–13,0).

**Achados (12, corrigidos):** pacote de pet cobrado com o pet já seu; moedas de meia-noite/chefe sem aviso; textos com número fixo; preços fáceis demais (guarda-roupa 16 h → 128 h). **Aberto:** `showPause(ctx, 2)` é código morto que ainda desenha preço de Rebirth.

## 4. Robux (decidido e implementado 2026-09-24)

O dono pediu "pacotes em Robux com preço de jogo de Roblox, sem pagar-para-vencer" e **delegou a decisão ao orquestrador**. Decidido: servidor privado **grátis** (mudar o preço depois cancela as assinaturas; Play solo grátis, MP-14); traje/pet **também** por Robux, o mesmo item das moedas: common **49**, rare **149**, top **349** (MON-04 emendada); paleta (passe) ainda não; pacotes, moedas, Rebirth, XP, caixa e pular relógio **nunca**.

Desenho (`server/save/robux.ts`, save **v8**): **9 produtos de desenvolvedor, um por traje** (o recibo só traz `ProductId`/`PurchaseId`, então o produto decide o item e a concessão é idempotente); só o **servidor** abre o prompt (traje não possuído, sem prompt aberto; retém o traje 120 s, e até 15 min após comprar, com `pending` nas moedas); `ProcessReceipt` espera o carregamento (teto 10 min), guarda `{c,p}` em `robuxReceipts` (≤ 64) e **só responde `PurchaseGranted` depois de gravar**; nunca concede pelo `isPurchased`; já possuído → `PurchaseGranted` sem moedas + `RobuxOwned`, o dono compensa à mão (sem API de reembolso). A cada 10 min o servidor confere `GetProductInfo` (à venda e preço = faixa); divergente **não é oferecido**; ids todos `0` = nada aparece. Analytics: `RobuxPurchase` 1× por `PurchaseId`, nenhum evento de moedas. Tela: "600 coins · 349 Robux" (não "R$": MON-06), principal em moedas, "See price" secundário. Admin não tira traje pago. Testes: `test:shop` §7–§9, `test:save` §35. **Dono faz:** criar os 9 produtos (Unlisted, sem compra externa), colar ids em `robuxProducts.ts`, refazer o Questionnaire ("Paid random items: No"), `pz_welcome_pack`.

## 5. Monetização (MONETIZATION)

> **"Se muda o que acontece numa noite, não se vende."** Vende-se **identidade**, nunca **capacidade**.

Porque o jogo é **co-op** e a horda escala por grupo: vantagem comprada tira o amigo da curva. A 32 px só **cor e silhueta** se leem; roupa/chapéu/acessório não se constroem. Ordem: (1) servidor privado (grátis); (2) passes cosméticos, um de cada vez: paleta do sobrevivente primeiro (servidor valida com `UserOwnsGamePassAsync`; save guarda a escolha, não a posse), depois nameplate, balão, lanterna; (3) **Supporter** (MON-07): assinatura de apoio **sem cadência prometida**, dá ♥ na placa e rastro de golpe Supporter, nunca poder nem título; **99 Robux/mês** (mínimo 49); código pronto e escondido (`SUPPORTER_SUBSCRIPTION_ID` vazio). **Nunca:** XP (vira `skillPoint`: vender XP é vender cada skill), dano, vida, velocidade, munição, itens, reviver, espaço, crafting, sorte de saque, pular a noite.

## Como isso se conecta

BEM dá o tom e MON o catálogo; o mesmo `SaveAck` alimenta o indicador e o cartão; `ProcessReceipt` é a única exceção ao coalescimento; o modelo de horas (MON-07) ancora preços, Rebirth e Robux; BEM-07 usa `docs/ANALYTICS.md` §15; BEM-01 depende de MP-22/MP-24; o dono opera pelo celular, então ids e commits passam por sessão Claude.

## Recomendações

1. **Robux amarrado às horas de moeda é grind precificado.** `test:shop` exige 8–16 Robux/h e, no mesmo dia, o guarda-roupa foi de 16 h a 128 h. Cosmético-só cumpre a MON-01, mas toca o ❌ "grind para vender atalho". Registrar a decisão e guardar (BEM-07): parcela Robux × moedas e % de D7 com 1º cosmético; se piorar, baixar moedas. [inferência]
2. **Mudar preço em `shop.ts` exige mudar o Creator Hub à mão;** o servidor esconde o produto divergente em ≤ 10 min só com `warn`, e `[PZ-ROBUX] owned` depende de alguém ler o log. Falta alerta e passo no CREATOR_HUB. [inferência]
3. **Docs defasados:** MONETIZATION cita a frente "F2-2D" e `survivorView.ts:131` como cor única (já há trajes); SHOP diz que a ferramenta dos ícones "ainda não existe" (CLAUDE.md lista `promo:products`); BEM-02 diz "R$" e a tela "Robux"; "Saved" (SAV-01) × "Progress saved" (BEM-04).
4. **✅ em regra sem recurso:** BEM-05 (contratos adiados) e BEM-06 (sem notificação) estão ✅ como as implementadas; separar "vigente, sem recurso" evita falsa segurança.
5. **BEM-07 sem limiares:** "piorar" não tem delta, amostra mínima nem decisor, e a renda é suposição. Definir antes do 1º A/B ou da 1ª revisão de preço.
6. **BEM-01 só lista a MP-24,** mas o pet de pacote some no New game ou no fim da cidade (MP-22); se isso puder ocorrer com o dono fora, é exceção a documentar. [inferência]
7. **A linha da pausa só alcança quem sobrevive:** quem morre por horas nunca vê o amanhecer. Avaliar variante só-texto na tela de morte (UI-13), 1×/sessão, sem Robux nem bloqueio. [inferência]
8. **Cor da lanterna toca a luz da noite:** luminância diferente vira visibilidade (capacidade, MON-01) e pode ferir LEG-03. Limitar a matiz com luminância igual, com `test:light`. [inferência]
9. **Lançamento disperso:** 9 ids, Questionnaire, `pz_welcome_pack` e `SUPPORTER_SUBSCRIPTION_ID` estão em três docs. Uma checklist única reduz o risco de lançar meio ligado. [inferência]
