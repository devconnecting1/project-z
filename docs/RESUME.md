# Ponto de retomada (2026-12-10) — para abrir uma sessão nova e curta

**Por que existe:** a conversa chegou a ~780 mil tokens de contexto (78% de 1 M) e cada mensagem relê tudo isso; os agentes em paralelo (cada um com contexto próprio) e as suítes rodadas localmente gastaram o plano muito rápido. Uma sessão nova, começando por este arquivo, gasta uma fração disso.

## Regras que valem (CLAUDE.md)
- **CI primeiro:** nada de suítes locais; empurrar a branch e ler `npm run ci:status` (4 partes em paralelo, ~7 min). Local só `prettier`/`lint`/`build` baratos.
- Poucos agentes (no máximo 2), **Sonnet** para o rotineiro; Opus só para o que é difícil de verdade. Cada agente: só a própria suíte + build/lint; o resto fica para a CI.
- PR #62 (draft) **não é mergeado** sem o dono dizer "pode mergear".

## Estado da branch `ccr-62d76b23-zpbh0v` (PR #62)
Feito e enviado: mapa 2× (30.080 × 24.320), mapa do mundo (M) e minimapa, painel Updates (changelog), cidades dinâmicas (perfil por semente), tela de título como tela de carregamento, controles de toque redesenhados (palavras em vez de ícones, sem botão Reload), painel de admin (só em partida; Go to / Bring / Bring all / Send to; "In front of me" sem mouse), **reset único de todos os saves** (`src/server/save/wipe.ts`, mantém Robux e configurações), orientação do questionário do Roblox (`docs/CREATOR_HUB.md`: **Sangue: Presente / Leve**).
CI: o último commit (`31035a1`) corrige os testes que o reset quebrou (o reset fica desligado no shim, ligado em `test:save`); **ler o resultado com `npm run ci:status`** e corrigir o que sobrar.

## Em andamento (worktrees; trabalho salvo, parou no limite de uso)
- **Salas (servidor)** — agente `aa167627aa00e8742`, branch `worktree-agent-aa167627aa00e8742`: `src/server/rooms/*`, matchHost, mpHost… Falta terminar `test:rooms`, o spawn de todos os membros no mesmo ponto, e a lista de salas global (MemoryStore, nunca filtrada pelo JobId).
- **Salas (cliente)** — branch `worktree-agent-afd5e92594d6c6db3`: **pronto** (janela Rooms, `test:rooms-ui`); falta juntar com o servidor.
- **Espectador no lugar da tela de morte** — agente `acdc8d1a7e8d393e9`, branch `worktree-agent-acdc8d1a7e8d393e9`: multiplayer sem cartão de morte (câmera segue outro sobrevivente, revive de graça no amanhecer, botão Rebirth discreto); solo: morte final (New game / Home). Falta terminar.
Para continuar um agente: `SendMessage` para o id; para juntar: `git merge --no-edit <branch>` na branch do PR e **ler a CI**.

## Decisões do dono (já tomadas)
Sala: **8** jogadores (lobby público **32**); contagem 90 s (30–120); partida fechada (só reentra quem caiu); vida nova no dia 1 numa cidade nova; todos nascem no mesmo ponto; lista de salas **global**. Reset total dos saves feito (menos Robux e configurações). Sem tela de morte no multiplayer (espectador até o amanhecer); sozinho, morreu é a vida única.

## Para o dono fazer (Creator Hub)
1. Questionário de conteúdo: **Sangue → Presente / Leve** e reenviar (sem isso a experiência continua fechada).
2. MaxPlayers do place = **32** (lobby; as salas têm 8).
3. Publicar para o reset de saves valer.

## Fila
`docs/ROADMAP.md` §0.5 (a fila de 2026-12-10).
