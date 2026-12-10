# Multiplayer (4/4): admin, fases, testes, regras MP e riscos

Fonte: `docs/MULTIPLAYER.md` linhas 1095–1361 (§10–§14), com as linhas 1–60 (D1–D13) de contexto. Leitura minha vai marcada "[inferência]".

**Contexto.** Cabeçalho (2026-09-24): F0–F3 e quase toda a F4 no jogo (`MP_PHASE` = 2); da F5, Play solo e oferta de cidade nova (§7.4, MP-25). **Ainda não:** Espectar (D11), canal `Self`, convidar amigos para a cidade própria, cidade persistente do privado (§7.5). Orçamento: ~22–28 agente-dias.

## 10. Painel de admin

Antes da F6-6B (2026-09-24) as ferramentas editavam a cópia local de um mundo que é do servidor (spawn sumia, relógio voltava, god desenhava barra cheia e o servidor matava) mas davam toast, auditoria e run assistida (BUG-2). Agora cada uma é `AdminRequest { kind: "world", op }` no **mesmo** remote: UserId antes de ler o payload, balde de taxa, `readWorldOp` estrito (fora da faixa é **recusado**, não ajustado), execução em `server/admin/adminWorld.ts`, resposta com o que aconteceu; o painel só mostra sucesso com o OK do servidor.

**Auditoria:** uma linha `world:<op>` por pedido (recusas incluídas); a mesma em 2 s vira "×N" só enquanto não foi gravada no DataStore; linha gravada nunca muda.

**Ops e limites** (A = marca run assistida):
- **spawn** (zumbi/especial/chefe): `count ≤ 20`, a ≤ `ZOMBIE_SPAWN_MAX` de um sobrevivente, teto 250 na horda e 2 chefes próprios; tudo `unpaid` (sem XP, abate, conquista, loot). A: ninguém.
- **killAll** (`radius`, 0 = tudo): despawn sem XP/loot. A: **todas as runs do servidor**, lobby incluso.
- **clock** (hora/noite/amanhecer/onda): máx. 1 a cada 0,4 s; amanhecer vai a 06:59 sem cruzar a meia-noite; relógio entre 06 e 07 levanta os mortos; ondas 2 e 3 usam a tabela do dia × ΣS(k). A: todas as runs, lobby incluso.
- **rain / weather** (0–4): espera de 3 s. A: assiste todos "quando alivia a noite" (`weatherAssists`: neblina, chuva ou tempestade sobre dia mais limpo); só endurecer ou parar a chuva, ninguém.
- **heal**: HP e fome cheios, sem veneno; morto é recusado. A: o curado.
- **god / noclip / ammo**: chave da **pessoa** (UserId), reposta a cada tick; o corpo que sai do mundo a perde; noclip nunca sai da cidade; run marcada a cada tick. A: o admin.
- **teleport**: dentro da cidade; morto ou montado é recusado. A: o admin.
- **clearFx**: apaga ácido, `AdminEvent` a todos. A: ninguém.
- **spawnItem / spawnStructure / removeStructure**: item `unpaid` só perto de sobrevivente (roupa e pet recusados; auditoria `world:taken`); construção pela conta do admin (teto 150, nunca prende sobrevivente vivo); remover: a mais perto do clique (≤ 96 u), nunca prédio, árvore ou veículo. A: o admin e quem pega o item.
- **freecam** (5/s): centro de interesse a ≤ 3000 u do corpo, volta ao corpo em 4 s sem atualização; o corpo fica parado e **pode ser ferido**.
- **Editar save** (`AdminOp`): save vivo com `AdminPatchAck`; o reset também troca o corpo guardado (BUG-1). A: mudar o dia da vida marca o alvo.
- **announce**: via `MessagingService`, ≤ 1 KB, best effort. **Espectar jogador: não existe.**

**Assistida, alcance e limite:** também marcam edição de save que sobe item, munição, nível, XP, pontos ou moedas, e pegar item largado (só pelo E, nunca andando; quem pega é avisado). **Limite aceito (L-2):** a marca é da **sessão**, não do save: sair e voltar a apaga e o item repassado chega limpo; a auditoria é a trilha. Regra MON-05.

**Segurança:** não-admin leva `"forbidden"` antes do payload; rajada (`ADMIN_RATE` 10/s, burst 10) = **kick automático**, auditado como `auto:flood` (uma por jogador por servidor, para flooders não expulsarem do log o kick/ban de um admin); `userId` de alvo validado. Abre por F2, `` ` ``, R3 ou botão ADMIN. `test:admin` cobre tudo isso.

## 11. Fases

**Princípios:** cada fase fecha jogável (flag `MP_PHASE`); **lançamento público só depois da F5**; contratos mesclados primeiro; um dono por arquivo por fase; taxa e validação na mesma fase de cada mensagem.

- **F0 Fundação (M, 2 d):** `codec`/`protocol`/`mpConfig`; sim pura (`playerMove`, `inventory`, `clock`…); fim do `getCtx` (`refs.fx`, `refs.players[]`). Aceite: solo idêntico, hash do `stepPlayer` igual em 300 comandos. Risco: conflito em `gameLoop`, regressão de sensação.
- **F1 Movimento autoritativo (L, 4 d; zumbis ainda locais, `MP_PHASE=1`):** servidor a 60 Hz com fila de inputs, predição, `snapshotBuffer`. Aceite: 3 clientes a 100 ms/sentido suaves, divergência p99 < 1 u, 2× comandos não anda mais (`inputOverflow`), banda ≤ 3 KB/s.
- **F2 Mundo e combate (XL, 7 d):** IA, flow field multi-fonte, ondas, combate com rebobinagem, XP só do servidor, contrato do snapshot primeiro. Aceite: mesmos `netId` a ±4 u do tick desenhado; **p95 ≤ 6 ms** com 150 zumbis e 6 jogadores (senão `SIM_HZ`=30); ≥ 95% dos tiros registrados a 150 ms; banda p95 ≤ 23 KB/s. Riscos: CPU, sensação de combate, zumbi "atrasado" mordendo de longe.
- **F3 Itens, construção, save v3 (L, 5 d):** `server/sim/{interaction,items,build,craft,fires}`; `main.server.ts` dividido; **remove** `SaveRequest`/`sanitizeClientReport`/créditos; UI lê espelho e envia intenções. Aceite: save forjado sem efeito, só um de dois revistadores recebe, porta visível em ≤ 200 ms, migração v2→v3 (e v1) com save real. Risco: mochila (1279 linhas).
- **F4 Vida e morte co-op (M, 3 d):** `downed`, `spawnPoint`, `presence` (Join/Leave/Continue, saída, sessão de 5 min), Espectar. Aceite: derrubar→reviver; sangrar→Rebirth→New game→espectar; sair derrubado = `runOver`; spawn nunca a < 900 u de zumbi. Risco: estados de borda (máquina única).
- **F5 Tipos de servidor (S–M, 1,5 d):** SafeTeleport, `RequestSolo`, reservado/VIP/público. Manual do autor: **MaxPlayers = 6**, privados, place "Last Town [dev]". Aceite só no place publicado (Play solo com o mesmo save, VIP, desligamento salva todos).
- **F6 Anti-cheat, admin, otimização (M–L, 4 d):** 6A `anticheat.ts` + lista "Sinalizados"; 6B ops da §10; 6C bots, `--!native` pós-build (verificar se o rbxtsc preserva o cabeçalho), LOD/anéis/delta. Aceite: 3× cadência sinalizado com evidência, flood = kick, CPU/banda ok por 20 min. Riscos: falsos positivos, memória e boot do `--!native`.

**Estado:** F0–F3 feitas; F4 "quase" (falta Espectar [inferência: o `spectate.ts`/tela de morte]); F5: Play solo e oferta de cidade nova feitos (`server/match/*`; `BindToClose` já existia), passos manuais sem estado declarado; F6: **só 6B declarado**, 6A e 6C sem estado nas linhas lidas. Total ~26,5 d.

## 12. Plano de teste

**Studio:** Server & Clients com 2–3 jogadores; rede simulada 50–150 ms por sentido (RTT = soma), jitter 20 ms, perda 1–2%; admin com bypass só no Studio; carga de 6 = reais + **bots** (só Studio).

**Métricas e alvos:** tick (`pz_tick_avg_ms/p95_ms`): média ≤ 3 ms, p95 ≤ 6 ms · banda (`pz_out_Bps`): p95 ≤ 23 KB/s (20 com anel médio a 5 Hz), 7–8 típico · divergência (`pz_pred_err_p99`): p99 < 1 u, correções > 16 u < 1/min · acerto ≥ 95% a 150 ms (`ShotResult`) · fila `bufDepth` 1,5–2,5, `inputOverflow` ≈ 0 · determinismo: hashes iguais em 300 comandos · horda: `[PZ-NET]` (trancos ≈ 0, `pz_dropped_ticks` = 0, `pz_backlog_ms` volta a 0) e `test:zombie-motion`.

**Cenários (6):** dia com 3 espalhados; 22h com 150 zumbis e 6 juntos; 6 espalhados (pior flow field); derrubar/reviver a 150 ms; dois revistando no mesmo tick; cliente de debug trapaceando (2× comandos, 3× cadência, `search` a 900 u, flood).

**§12.3 MCP do Studio (hipótese não verificada):** cada janela deve aparecer em `list_roblox_studios` (3 entradas com 2 clientes); se sim, métricas e screenshots por instância; senão, logs `[pz-metrics]` e comparação manual.

## 13. Regras MP-01 a MP-14 (só proposta; texto diz "nada editado" na bíblia)

Aliados não se ferem (exceto explosão do exploder) e não colidem (01/02) · reviver ≤ 70 u, E por 4 s, sangramento 30 s (−3 s por mordida), 30% de HP, sem aliado não há espera (03) · spawn seguro ≥ 900 u de zumbi, 3 s de proteção, a única `[auto]` (04) · loot de prédio compartilhado, renasce a cada 12 h de jogo (05) · item no chão: primeiro pedido leva (06) · o que não se vê não se recebe (07) · nameplate e anel de reviver visíveis no escuro (08) · S(k) = 1 + 0,5·(k−1), teto 150, nada a < 720 u (09) · pausa só se todos em menu (10) · construção só ferida por zumbi, dono tranca porta (11) · sair derrubado = morte, em combate canal de 5 s (12, **implementado**, §7.2) · HUD com dia do mundo e da vida, recordes com presença ≥ 50% (13) · solo é o jogo de hoje (14).

## 14. Riscos e decisões

**Riscos → mitigação:** CPU (150 zumbis, flow field) → `SIM_HZ` 30, LOD, hash espacial, `--!native`, por último Actors · sensação de combate → cosméticos previstos, rebobinagem 300 ms · divergência de predição → deltas rápidos, suavização 100 ms · banda → medir na F2 · teleporte só em produção → place de testes desde a F5 · servidores v2 (brecha de economia) → **desligar todos no lançamento** · conflitos entre agentes → um dono por arquivo · refactor da mochila → espelho somente leitura.

**Decisões do autor (22 set 2026):** explosão fere aliados com **50%**; XP de assistência **60%** e chefe para todos; derrubado rasteja a **20%**; porta construída **trancável pelo dono**; público começa no dia 1, solo/privado no dia do dono (**implementado** em 2026-09-24; a revisão f25727a M3 desfez uma versão com tudo no dia 1); S(k) 0,5 ajustável no playtest; sem colisão entre jogadores; dono de VIP expulsa; frequências 60 Hz / LOD 30-15-5/10 / `SIM_HZ` 30 de fallback.

## Como isso se conecta

Depende de §3.1 (`SIM_HZ`, dívida de ticks), §4.7 (alavancas de banda), §8.2 (`mpHost`, flood), §9 (run assistida) e §7 (servidores). As suítes `admin`, `zombie-motion`, `match`, `body`, `reset` e `titles` (`CLAUDE.md`) cobrem §10 e §12. MON-05 e MP-21/22 estão na bíblia; MP-25/26 aparecem nas suítes `match`/`seed`; não verifiquei se MP-01–14 entraram. Nomes `pz_*` e `ProjectZ_*` não mudam.

## Recomendações

1. **Declarar o estado de 6A e 6C.** Só o 6B consta como feito; sem a rodada de 20 min com 6 jogadores e o veredito do `--!native`, o p95 de 6 ms é estimativa.
2. **Medir tick e banda no place publicado**, não só no Studio: bots não reproduzem um servidor real [inferência]; leia `pz_tick_p95_ms` e `pz_out_Bps` em jogo e atualize as metas.
3. **Tratar o L-2:** a marca de run assistida é da sessão e a auditoria é a única trilha; garantir retenção e consulta de `world:taken`/`edit`, e reavaliar se moedas ou títulos passarem a valer mais [inferência].
4. **Entregar o Espectar** (D11 e admin): sem ele o morto só tem Rebirth/New game e o admin fica com a freecam, que deixa o corpo ferível.
5. **Não confiar no `announce` entre servidores** para avisos críticos (best effort, ≤ 1 KB).
6. **Fechar a lista manual da F5** (MaxPlayers = 6, privados, place "[dev]", VIP e desligamento publicados): o texto não diz que foi feita e o teleporte só falha em produção.
7. **Rodar o §12.3 uma vez** e registrar: decide se métricas e screenshots multi-cliente são automatizáveis.
8. **Pôr "desligar servidores v2" no checklist de publicação:** é o único freio da brecha dos relatórios de progresso, e é manual [inferência: encaixa no `restart-servers`].
9. **Validar S(k) e limiares de anti-cheat com dados reais:** são pontos de partida sem playtest; só flood age sozinho (D13), então meça falsos positivos antes de automatizar.
10. **Testar se o painel chuta o próprio admin:** o limite de 10/s vale para admin e dá kick; o texto não relata esse teste [inferência].
