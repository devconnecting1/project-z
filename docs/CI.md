# CI e publicação: tudo no GitHub Actions

**Regra de trabalho (decidida com o dono, 2026-12-09, que não tem PC): nada roda local que o GitHub Actions possa
rodar.** Build, Luau, lint, formato, as regras do mundo, as suítes, as imagens do que mudou e a publicação no Roblox
acontecem no Actions. Local sobra só o que o Actions não alcança (o Studio, um playtest). Isso poupa tempo, tokens e
o limite de uso do Claude: uma sessão empurra a branch, o Actions trabalha, e a sessão lê o resultado
(`npm run ci:status`) em vez de rodar 25 minutos de suítes na própria máquina.

## O mapa

| Workflow (arquivo)                            | Quando roda                               | O que faz                                                                                           |
| --------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **CI** (`ci.yml`)                             | PR, push na `main`, Run workflow          | compila, confere o Luau, lint, formato, regras do mundo, arte; as suítes em 3 partes; monta o place |
| **Previews** (`previews.yml`)                 | PR que muda `src/`, `design/` ou `tools/` | desenha a cidade, os menus, a HUD e as telas de morte antes e depois, com o código real do jogo     |
| **Previews comment** (`previews-comment.yml`) | depois do Previews                        | posta (e atualiza) o comentário do PR com as imagens que mudaram                                    |
| **Publish to Roblox** (`deploy.yml`)          | CI verde na `main`; ou Run workflow       | manda o place que a CI montou para o Roblox (Open Cloud) e reinicia os servidores                   |
| **Workflow lint** (`actionlint.yml`)          | PR/push que mexe em `.github/workflows/`  | actionlint (e shellcheck) nos workflows: erro de digitação num workflow só apareceria tarde demais  |
| **World sweep** (`world-sweep.yml`)           | domingo 04:17 UTC; Run workflow           | as regras `[auto]` em 200 cidades novas; se falhar, abre uma issue com as sementes                  |
| **Seed sweep** (`seed-sweep.yml`)             | Run workflow; label `seed-sweep` no PR    | as regras `[auto]` em 5.000 sementes, em 8 partes; o resumo diz quais falharam                      |

### Os jobs da CI

- **`assets`** (só na `main`): sobe a arte e os sons novos e commita os ids. Detalhes: `docs/CREATOR_HUB.md`, "Open Cloud na CI".
- **`build`**: typecheck, Luau, lint, formato, tema, arte commitada, o Rojo e o artefato **place** (`LastTown-ci.rbxl`).
  No push da `main` também as regras do mundo (20 cidades e as sementes de regressão).
- **`suites`** (PR e Run workflow, não no push da `main`): as suítes de Node em **3 partes lado a lado**
  (`tools/ci-suites.mjs`). Dentro de uma parte várias rodam ao mesmo tempo (uma por núcleo, menos um); as que medem
  tempo (`ai`, `server-sim`, `replication`, `input`, `zombie-motion`, `world`, `power`, `save`) rodam depois, uma de
  cada vez, com a máquina só para elas. A suíte `body`, a mais longa, é dividida em 4 pedaços (`PZ_SUITE_PART`) que
  juntos rodam todas as seções. **Nenhuma interrompe as outras**: um run lista todas as vermelhas com o fim da saída.
- **`world-sweep`**: 2 × 60 cidades a mais; cada máquina roda ao lado, num segundo núcleo, uma das checagens de mundo
  do `build` (as 20 cidades numa, as sementes de regressão na outra).
- **`ci-ok`**: verde só quando tudo acima passou (ou foi pulado de propósito). **É o único nome que a proteção da
  `main` precisa exigir**, mesmo que as partes mudem.

Suíte nova: crie o `test:<nome>` no `package.json` **e** coloque-a numa parte em `tools/ci-suites.mjs` (a de menos
segundos). O passo `npm run check:suites` do `build` falha se um `test:*` não estiver em nenhuma parte.

## Seed sweep (5.000 sementes)

Um mundo novo (MP-22) cai em qualquer semente, e a cidade continua sem fim (MP-33). O `seed-sweep` roda `validate:world`
em 5.000 sementes diferentes (`tools/seed-sweep.mjs`: um fluxo único, sem repetir semente, dividido em 8 partes; uma
parte que trava ou quebra é refeita semente por semente, para o resumo dizer qual foi). Leva cerca de 12 min de
máquina por parte, as 8 ao mesmo tempo (sobram 12 das 20 máquinas da conta para a CI dos PRs); o repositório é público, então não gasta minutos pagos. **Quando rodar:** antes
de publicar uma mudança no gerador (Actions → Seed sweep → Run workflow), ou pondo o label `seed-sweep` no PR. Falhou:
o resumo dá a regra mais frequente e a semente que a repete (`npm run validate:world -- <semente>`). O job `known` roda de novo as
sementes que já falharam, e o log dele diz o que quebrou em cerca de 2 minutos.

## Configurar a publicação (pelo navegador do celular)

**Estado em 2026-12-09:** o repositório já tem, em Settings → Secrets and variables → Actions, os secrets
`ROBLOX_API_KEY`, `ROBLOX_CREATOR_USER_ID`, `ROBLOX_UNIVERSE_ID` e `ROBLOX_PLACE_ID` (criados em setembro para o job
`assets`). O workflow **Publish to Roblox** usa o que já existe: os dois ids vêm de uma variável **ou** do secret de mesmo
nome, e a chave é `ROBLOX_PUBLISH_API_KEY` ou, sem ela, a `ROBLOX_API_KEY`. Então **já dá para publicar sem criar nada**:

1. **Teste sem risco primeiro:** Actions → **Publish to Roblox** → **Run workflow** → `target: production`, marque
   **save_only** → Run. Isso só **salva** uma versão (os jogadores não a recebem) e prova que a chave, o universo e o
   place estão certos. Em Creator Hub → a experiência → Versions aparece a nova versão.
2. **Publicar de verdade:** o mesmo Run workflow **sem** marcar `save_only` (e, por padrão, reiniciando os servidores
   de versão antiga). **O seu toque no Run workflow é o portão**: nada publica para os jogadores sozinho.

Se o passo 1 falhar com **403**, a `ROBLOX_API_KEY` (feita só para subir arte e som) não tem permissão de publicar. Não
alargue essa chave: crie uma própria (abaixo).

### Os dois jogos no mesmo botão

**Run workflow → game** escolhe o jogo: `Last Town` (padrão, como sempre) ou `Eclipse Dungeon` (o outro jogo, da branch
`eclipse-dungeon`, com a CI dele). O run diz no resumo qual jogo foi para qual place.

- O Eclipse **só salva** uma versão, a não ser que **eclipse_live** esteja marcado (e `save_only` desmarcado).
- Sem as variáveis `ECLIPSE_UNIVERSE_ID` e `ECLIPSE_PLACE_ID`, ele vai para o **place do Last Town**. Publicado ao vivo,
  os jogadores passam a receber o Eclipse no lugar do Last Town, com o nome, o ícone e os passes do Last Town na página,
  e os servidores reiniciam.
- **Para voltar ao Last Town:** Run workflow com `game: Last Town`, `save_only` desmarcado e `restart` marcado.
- Os saves não se misturam: o Eclipse só usa DataStores dele (nomes começando com `Eclipse`).
- Com experiência própria para o Eclipse: crie as duas variáveis e o secret `ECLIPSE_PUBLISH_API_KEY`.

### Recomendações

- **Uma chave só para publicar** (menor privilégio: quem sobe arte não deveria poder publicar o jogo, e vice-versa).
  https://create.roblox.com/dashboard/credentials → **Create API Key**, nome `github-publish`, e em **Access
  Permissions**: a API de **Universe Places** com **Write** (salvar versão) e a de **Universe** com **Write**
  (reiniciar servidores) e **Publish** (tornar pública), **só na experiência do jogo**; nomes técnicos
  `universe-places:write`, `universe:write`, `universe:publish`. A chave tem que ser criada pela conta **de usuário**
  (a de um grupo não recebe `universe:publish`). Não restrinja por IP (os IPs do GitHub mudam); dê uma expiração (90 dias).
  Cole o valor **uma vez**, no secret `ROBLOX_PUBLISH_API_KEY` (abaixo), nunca num chat, issue ou commit.
- **O ambiente `production` com aprovação:** Settings → **Environments** → `production` (o Run workflow o cria sozinho
  na primeira vez, sem proteção) → **Required reviewers**: você. Aí o run para e espera o seu toque em **Review
  deployments → Approve** (funciona no app do GitHub): um segundo portão, útil se alguém mais ganhar acesso. Coloque
  o secret `ROBLOX_PUBLISH_API_KEY` **dentro do ambiente** (Environment secrets): só o job aprovado o enxerga.
  **Deployment branches** → só a `main`.
- **Uma experiência de teste** (opcional, a melhor forma de ver o jogo rodando sem risco): crie no Creator Hub uma
  segunda experiência, privada, só sua. No ambiente `staging`, ponha **as variáveis** `ROBLOX_UNIVERSE_ID` e
  `ROBLOX_PLACE_ID` dela e o secret da chave dessa experiência (uma chave por experiência, nunca "todas"). O valor do
  ambiente vence o do repositório, então o `staging` nunca toca o jogo de verdade.
- **Publicação automática (desligada por padrão):** crie a **variável** `AUTO_PUBLISH` no ambiente `staging`.
  `saved` = a cada CI verde da `main` salva uma versão (ninguém a recebe; serve de teste contínuo da chave);
  `live` = publica e reinicia os servidores. **Só** com `staging` apontando para a experiência de teste: o workflow se
  recusa a publicar `live` sozinho se o place não vier de uma **variável** do ambiente (o secret do repositório é o jogo
  de verdade, que só vai ao ar por um toque seu).
- **Proteger a `main`:** Settings → **Rules → Rulesets → New branch ruleset** na `main`: exigir pull request e o check
  **`ci-ok`**. Assim nada entra sem a CI inteira verde, e o nome do check não muda quando as partes das suítes mudam.
- **Mover os ids para variáveis** (opcional): `ROBLOX_UNIVERSE_ID` e `ROBLOX_PLACE_ID` não são credenciais; como
  variáveis aparecem nos logs (nos secrets viram `***`, o que atrapalha ler um erro). Se criar a variável, ela vence o
  secret; depois apague o secret. `ROBLOX_API_KEY` e `ROBLOX_CREATOR_USER_ID` continuam secrets, usados pelo `assets`.

## O que o workflow de publicação garante

- Nunca roda em PR. Só pega um run da **CI** da **`main` deste repositório** que veio de um push ou de um Run workflow
  e terminou verde (uma branch chamada `main` num fork é recusada, e o run é conferido de novo pela API).
- O place é o **artefato da CI**: o que sobe é exatamente o que a CI montou e testou (com os ids da arte do commit).
- A chave é um segredo lido por **um** passo (o de publicar), nunca no `env` do job; entradas do workflow chegam aos scripts só pelo `env`
  (`tools/test-publish.mjs` confere tudo isso, no CI, contra o Open Cloud falso).
- Um publish por vez por ambiente, nunca cancelado no meio.
- Reiniciar os servidores é parte do publish (`docs/CREATOR_HUB.md`, "Publicar"): `--restart` chama
  `POST /cloud/v2/universes/{id}:restartServers` e só os servidores de versão antiga caem.

Uso local, se um dia houver PC: `npm run cloud -- publish --live --restart` (`.env` com `ROBLOX_PUBLISH_API_KEY`,
`ROBLOX_UNIVERSE_ID`, `ROBLOX_PLACE_ID`; `--dry-run` não lê chave nenhuma).

## Ver o resultado sem o Roblox

O comentário **Previews** do PR mostra, empilhadas (base em cima, mudança embaixo), só as imagens que **mudaram**; as
iguais são apenas contadas. Elas saem do **código real do jogo** rodando em Node: o mesmo renderizador que gera a arte
da loja (`npm run promo`) e as imagens de `docs/art`. As imagens ficam na branch `ci-previews` (um commit só, reescrito
a cada vez; não cresce) e o run guarda também uma pasta com tudo (artefato `previews-all`).

**Por que não three.js (ou outro motor 3D):** o jogo é 2D, desenhado em Frames de `ScreenGui`. Um motor 3D mostraria
outra coisa, não o jogo; o renderizador de software que já existe roda o próprio código do jogo e dá o pixel que o
Roblox desenharia (a mesma verificação que as suítes `lobby`, `awareness` e `world-art` já fazem com contraste e
legibilidade). Imagem fiel ao jogo vale mais do que imagem bonita de outra coisa.

O que isso **não** substitui: física do Roblox, o toque, a rede real e o som. Isso só o Studio (ou o jogo
publicado, no `staging`) mostra.

## Minutos (repositório privado: ~2.000 grátis por mês)

- Um PR ocupa 6 máquinas na CI (`build`, 3 de `suites`, 2 de `world-sweep`) e 1 no `previews`. A conta roda cerca de 20
  ao mesmo tempo, para todos os PRs juntos: passando disso, o job espera na fila. O push que mergeia roda só
  `assets` + `build`. Se o repositório virar privado, as máquinas têm metade dos núcleos (as suítes rodam uma por vez)
  e os minutos passam a contar.
- Um push novo no mesmo PR cancela o run anterior. Só mudança em `docs/ROADMAP.md` não roda nada.
- O Dependabot foi reduzido a **um PR agrupado por mês** por ecossistema (`.github/dependabot.yml`): um PR por pacote,
  toda semana, consumia um run inteiro cada.
- Se o Actions parar com "recent account payments have failed or spending limit", não é o código: é o **faturamento**
  do GitHub (Settings → Billing and plans → o limite de gasto e o meio de pagamento). Foi o que derrubou as varreduras
  de `world-sweep` anteriores. Enquanto isso, nada roda, nem a publicação.

## Ler a CI sem abrir o navegador (sessões do Claude)

```bash
npm run ci:status                  # o último run da branch atual: cada job, e as suítes vermelhas com o fim da saída
npm run ci:status -- main          # de uma branch
npm run ci:status -- --run 123456  # de um run
npm run ci:status -- --all         # também os jobs verdes
```

Só usa `gh api` (REST). A sessão corrige, empurra e lê de novo; ela não roda as suítes localmente.

## Se algo ficar vermelho

| Sintoma                                      | Causa provável / o que fazer                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `Every test suite is wired into a shard`     | um `test:*` novo sem parte: acrescente em `tools/ci-suites.mjs`                               |
| uma parte de `suites` vermelha               | o log lista as suítes e o fim da saída; `npm run ci:status` mostra o mesmo                    |
| `world-sweep` vermelho, `MOB-xx seed N`      | o gerador falhou numa semente: `npm run validate:world -- N`, corrija o gerador (não a regra) |
| `seed-sweep` vermelho                        | o resumo do run diz a regra e a semente; uma parte sem resultado: rode de novo                |
| `Publish to Roblox`: "no ROBLOX_UNIVERSE_ID" | nem variável nem secret com o id neste ambiente                                               |
| `Publish`: 403 e o nome do escopo            | a chave não tem o escopo para **esta** experiência, ou é de um grupo (Recomendações)          |
| `Publish`: "not green" / "not main"          | o run escolhido não serve: deixe `run_id` vazio para pegar o último verde da `main`           |
| nenhum comentário de Previews                | PR de fork, ou nada em `src/design/tools` mudou; confira o run **Previews** na aba Actions    |

## Trailer e imagens da atualização (workflow `Trailer`)

Pedido do dono (2026-12-14): um trailer cinematográfico com **gameplay simulado** (personagens andando pelo mapa, lutando
contra inimigos, câmera como se alguém jogasse), feito **sem ninguém gravar** e **só no GitHub Actions**, mais as imagens da
atualização. Não usa segredo nenhum e não publica nada: só lê o repositório.

**Como rodar:** Actions → **Trailer** → Run workflow (`seed` da cidade, `version` da atualização — vazio = a mais nova das notas —,
e o que fazer: tudo / só o trailer / só stills e cards). Leva ~10 minutos; o resultado é um artefato `last-town-trailer` (30 dias):

- `trailer-16x9.mp4` (1920 × 1080, YouTube) e `trailer-9x16.mp4` (1080 × 1920, Shorts / TikTok / Reels), 24 quadros por segundo, som original;
- `stills/*.png`: quadros-chave (patrulha, fuga, tiroteio, corpo a corpo, horda na chuva, amanhecer) e o cartão do título;
- `cards/*.png`: **o que mudou** na atualização (título, versão e as seções das notas, UI-16b) sobre um quadro desfocado, em
  1920 × 1080, 1080 × 1920 e uma miniatura 1280 × 720.

**Como funciona (tudo em `tools/trailer/` e `tools/render-map.mjs`):**

1. `director.mjs` gera a **cidade de verdade** da semente (o mesmo `generateTown` do servidor) e joga cinco cenas — patrulha ao amanhecer
   com névoa, fuga e tiroteio de dia, corpo a corpo ao entardecer, a horda à noite sob chuva com lanterna, e a cidade acordando vista
   de cima —, com uma pequena simulação (o sobrevivente corre, mira, atira, golpeia; os zumbis perseguem, se empurram, recebem tiro,
   piscam, caem e deixam sangue; câmera com atraso, antecipação, zoom e tremor). Escreve `film.json` (um quadro por entrada) e
   `events.json` (cada tiro, golpe, acerto e morte com o seu instante).
2. `render-map.mjs --film` desenha cada quadro com o **renderizador, a arte, as luzes e o clima do próprio jogo** (a mesma máquina das
   Previews), uns 0,3 s por quadro.
3. `assemble.py` dá a cor, vinheta e grão, o corte para preto entre cenas, as palavras na fonte pixel do jogo, o cartão final com o logo
   e **o som sintetizado ali mesmo** (zumbido grave, batimento que acelera, chuva, e cada tiro/golpe/morte no quadro exato de
   `events.json`; sem licença de música). A versão vertical é o recorte central do quadro.

**Recomendações:** rode depois de cada atualização grande (o trailer muda com a semente; teste outras: 7331 é a padrão); troque o
áudio por uma trilha sua se quiser (o `trailer-sound.wav` fica junto); as cenas e os textos estão em `director.mjs` e `assemble.py`
(`WORDS`). Quando as imagens do jogo mudarem (um traje novo, a arte da cidade), o trailer já sai com elas.
