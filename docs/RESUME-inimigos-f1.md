# Ponto de retomada — inimigos novos, fatia F1 (2026-12-16)

Branch de backup (sem merge, sem PR): `claude/backup/inimigos-f1`, a partir de `worktree-agent-a3388dfb0c32843a4` (commit `9a4d07f`).
Projeto: `docs/ENEMIES.md` (aprovado pelo dono em 2026-12-15). Decisões do dono desde então: **os inimigos novos são da Beta 0.1.0** (a ilha foi cancelada) e **NÃO há ratos**.

## O que a F1 já entrega (8 commits, `ca2678b`..`9a4d07f`)
- Dados e fio: `shared/data/creatures.ts` (`isCreature`, `surrenders`, horários, tetos), tipos 6..10 no caminho dos zumbis, nota **29** do fio (a nota 28 foi usada pelo ITM-10), `shared/net/creatureWire.ts`, `CREATURE_CAP` = 24 dentro do teto de 150.
- Crédito à parte (INI-04): `progress.creatureBeaten` (XP e assistência; não toca `zombieKills`, Horde Breaker, placar nem Leaderboard), estatísticas/títulos/analytics/morte novos.
- Cérebro comum em `shared/sim/ai/creatureBrain.ts` + `creatureTuning.ts`, rendição genérica, canal de população atrás da chave `PUBLIC_FEATURES.creatures` (desligada), spawn do admin, desenho liso reserva em `client/view/creatureView.ts`, `tools/render-creatures.mjs`, imagens em `docs/art/enemies/reserve-*.jpg`.
- Testes: `test:creatures` (492) + extensões em net, titles, stats, save, replication, admin, analytics, waves; todos passaram localmente (build, lint, check:registers, check:luau, check:docs, check:suites também).

## O que FALTA antes de abrir o PR
1. **Remover os ratos por completo** (pedido do dono): `creatures.ts` (tipo 8, enxame), bits do fio, cérebro, `creatureView.ts`, botão do painel de spawn do admin (volta a 14), estatísticas/analytics/`TitleStat.CreatureKinds` (bit dos ratos), `lang.ts` + `node tools/gen-locale.mjs`, `render-creatures.mjs` e as imagens (regerar sem ratos), e todos os testes e docs (`docs/ENEMIES.md`: de "cinco" para "quatro" inimigos e tirar a fatia F4; ROADMAP; DESIGN_RULES INI-xx; MULTIPLAYER; ANALYTICS). Decidir a numeração dos tipos (renumerar 6–9 ou deixar o id livre) e registrar.
2. Fazer **merge da `origin/main`** (entraram #81 a #84: loot finito, barra de chefe, variedade dos zumbis, mapa, lobby): conflitos prováveis em `protocol.ts`/`replication.ts`, `lang.ts`, `changelog.ts`, `ROADMAP.md`, `DESIGN_RULES.md`.
3. Revisão independente (rede, save, estatísticas) antes do merge, como manda o CLAUDE.md; CI verde.

## Depois da F1 (ordem do `docs/ENEMIES.md` §10, sem a F4)
- **Arte pixel-art primeiro** (o dono reclamou do desenho liso "cru"): folhas `creatureDog`, `creatureCrow`, `creatureRaider`, `creatureSpider` (+ Fill/Rim, 32 direções) com a mesma técnica dos zumbis, antes do comportamento específico. Estudo de conceito em `docs/art/enemies/concept-sheet.jpg`.
- F2 cão, F3 corvo, F5 saqueador, F6 aranha (modo aracnofobia), F7 Senhor da Guerra (chefe, dia 7), F8 abrir ao público (chave + itens na entrada **0.1.0** do `changelog.ts`, nunca versão nova — UI-16c).
- Em paralelo na 0.1.0 (depois): equilíbrio da horda por jogador e chefes bloqueados por paredes (ver ROADMAP).

## Regras que valem
Sem changelog/versão até F8; CI primeiro (nada de suítes locais além da área); Opus no máximo 2 ao mesmo tempo; merge na `main` e publicação no Roblox só com o ok do dono, a cada vez.
