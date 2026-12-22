# Ponto de retomada (2026-12-22) — o que ficou para a próxima sessão

Rodada do Claude Duet com o dono em 2026-12-22. **Merge e publicação no Roblox só com o "pode" do dono, a cada vez; nada foi publicado.** A publicação automática está desligada (o workflow `Publish to Roblox` só roda à mão).

## Feito hoje (na main, cada um com o ok do dono)

- **#131** 50 títulos (os antigos revistos); **#132** menu sem ícones nos ladrilhos; **#133** Loading novo (céu azul-noite, neve de pixel, nome com neve, progresso real, 5 s no mínimo; sem cidade, lua ou dica); **#134** neve fina no nome do menu; **#135** fonte mista (Press Start 2P em títulos, botões, abas, teclas e números; Roboto nas frases; tabelas em Roboto com números mono); **#136** títulos de seção a 16 px no celular.
- **Este PR:** Records juntou-se ao Statistics (UI-23): uma placa larga no lobby, aberta a todos; quatro destaques (melhor dia, nível, zumbis, chefes), a Collection com barras, This life no topo da tabela, tocar numa linha explica o número no rodapé. `client/ui/records.ts` saiu.

## O que falta (na ordem do dono)

1. **Pets** (pedido de 2026-12-22: "Faz mais de 20 pets, verifica os pets atuais se precisa ou não melhorar"): (a) **redesenhar os 6 de hoje** (Pigeon, White pigeon, Eagle, Carolina, Malamute, Doberman: `shared/data/cosmetics.ts` `PET_EQUIP`, o desenho em `client/` por `PetLook`, a arte em `tools/gen-world-art.mjs`) e (b) **18 novos** (24 no total), no estilo de pixel art do jogo e nas regras ART / MON-04 do DESIGN_RULES, com imagens de antes × depois de cada parte antes de fechar. Nada começado.
2. **Abrir a tabela completa do Statistics ao público** (`PUBLIC_FEATURES.stats`, hoje `false`): decisão do dono. Hoje o público vê os destaques, a Collection e This life; Account, Journey, Combat e Loot só o desenvolvedor.
3. **Do dono, no Creator Hub:** conferir Server Size = 50 antes de publicar (pedido de 2026-12-21).
4. **Celular:** no Statistics cada linha tem a altura de um polegar (tocar explica), então a tabela mostra umas 3 linhas por vez no 844 × 390. Se o dono achar pouco, a saída pensada é, no toque, levar os destaques para a coluna da Collection e dar à tabela a altura inteira.

---

# Ponto de retomada (2026-12-16) — onde cada PR parou

Rodada feita pelo Claude Duet com o dono (o limite de uso da sessão nuvem tinha acabado). Ordem combinada: **#84 → #85 → #86**, depois trocada pelo dono (2026-12-16, 09:03): **a noite sem ondas (PR próprio) → as skins (PR próprio) → veículos variados + áudio → quarteirões (#85)**, um de cada vez, com aviso e imagens de antes × depois quando cada um termina. **Merge e publicação no Roblox só com o "pode" do dono, a cada vez** (nada foi publicado).

## Feito

- **#82** (notas da Beta 0.1.0) e **#83** (mapa: zoom fixo em 2×, sem nomes de bairro, minimapa sem árvores; a ilha foi cancelada) estão na main.
- **#84** (`claude/sem-fundo-escuro`): painéis sem o fundo escuro atrás, lobby (Play Solo / Enter the city só em servidor criado pelo jogador; Rooms só em Survivor), o corpo caído do jogador com "Wakes in" em cima, e as **janelas vistas de fora** redesenhadas (ART-19: moldura, travessa, peitoril, vidro com reflexo; a quebrada com dentes de vidro; cortina ou vidro trincado em algumas; nunca tábuas, que são a barricada da EDI-13). O dono aprovou o merge quando o `ci-ok` ficasse verde; ver o estado no PR. Antes × depois em `docs/art/windows/`.

## Noite sem ondas e mais zumbis (2026-12-16, aprovado pelo dono: "Sim, pode fazer"; **na main como #86**, merge com o ok do dono)

- Branch `claude/noite-sem-ondas`: sem "Wave 1/2/3" na tela nem pips à noite; as três filas escorrem pela fase (`tideEvery`); ~1,5× zumbis (`DAY_POPULATION`, `ZOMBIE_NUMBER_MAX` 60); tetos de 150 e do snapshot iguais. Regra IA-07.

## Skins humanas (pedido de 2026-12-16, depois do PR das ondas)

- 20 roupas no total no **Wardrobe** (não na Shop), sem a de Zumbi; duas exclusivas que não se vendem: uma ao chegar ao dia 15 do mundo, outra ao dia 50. **Por enquanto só para o dono** (como as outras coisas atrás de `PUBLIC_FEATURES`), não à venda para todos. Imagens das skins no PR.

## #85 — quarteirões variados (depois de veículos e áudio) (o risco sério; o dono pode desfazer a qualquer momento)

- Branch do PR: `claude/quarteiroes-variados` (draft). O trabalho de refazer está em **`claude/backup/quarteiroes-variados-wip`** (não revisado): `layoutRoads` só varia o espaçamento leste-oeste (`LOT_FAR=2304`, `LOT_WOBBLE=0.06`), `standardBlock` / `STANDARD_SLACK=1.12` / `areaShare`, parques, escolas e campus só em quarteirão padrão; `validate:world` passou em 25 sementes. Apagar `tools/_dbg_tmp.mjs`, `tools/_find_tmp.mjs` e `tools/_probe_tmp.mjs` antes de levar para o PR (o `_probe_tmp` mede o maior quadrado vazio por tipo de lote: base para a regra nova).
- O que o dono disse: "você criou espaçamento desnecessário e cru... o de antes era melhor. Tem que fazer sentido sem afetar a originalidade das construções". Quarteirão maior = **mais prédios**, nunca vazio. E as matas: "não faz sentido um quadrado florestal sendo que geralmente é retangular, formatos diferentes" (retângulos de proporções variadas, formas em L, bordas densas, clareiras, trilhas).
- Falta: formas variadas das áreas verdes; regra **CID-07** [auto] de área vazia (medir a base na main primeiro) e a regra irmã das matas; o changelog do #85 é da **0.2.0** (UI-16c: nada do #85 na entrada 0.1.0); validar 25 sementes, CI, e novo antes × depois **com uma área de mata**. Depois: ruas em T, becos sem saída, superquadras e a questão do anel viário.

## Veículos variados + áudio (antes dos quarteirões; começado em `claude/veiculos-e-audio`: paleta de tintas reais e 4 carrocerias novas, em pausa)

- Veículos: mais variedade, menos repetição (pedido do dono).
- Áudio, na ordem do `docs/AUDIO_PLAN.md` (pedido de 2026-12-10): primeiro a **trilha** sintetizada (musicTitle, Dusk, NightCalm, Combat em 2 camadas, Boss, Dawn, Death; lá menor) com `tools/gen-music.mjs` e a página `docs/audio/preview.html` para o dono ouvir antes; depois os **sons novos** da lista do plano e o **polimento** dos atuais (bancos em `design/audio/banks/`, regras SND-01..09 na §12A; combate e chefe já feitos em claude/sons-trilha, ROADMAP item 6). "Que faça sentido com recomendações."

---

# Ponto de retomada anterior (2026-12-10)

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
