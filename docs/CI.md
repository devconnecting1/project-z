# CI e publicação: tudo no GitHub Actions

**Regra de trabalho (decidida com o dono, 2026-12-09, que não tem PC): nada roda local que o GitHub Actions possa
rodar.** Build, Luau, lint, formato, as regras do mundo, as suítes, as imagens do que mudou e a publicação no Roblox
acontecem no Actions. Local sobra só o que o Actions não alcança (o Studio, um playtest). Isso poupa tempo, tokens e
o limite de uso do Claude: uma sessão empurra a branch, o Actions trabalha, e a sessão lê o resultado
(`npm run ci:status`) em vez de rodar 25 minutos de suítes na própria máquina.

## O mapa

| Workflow (arquivo)                   | Quando roda                               | O que faz                                                                                           |
| ------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **CI** (`ci.yml`)                    | PR, push na `main`, Run workflow          | compila, confere o Luau, lint, formato, regras do mundo, arte; as suítes em 4 partes; monta o place |
| **Previews** (`previews.yml`)        | PR que muda `src/`, `design/` ou `tools/` | desenha a cidade, os menus, a HUD e as telas de morte antes e depois, com o código real do jogo     |
| **Previews comment**                 | depois do Previews                        | posta (e atualiza) o comentário do PR com as imagens que mudaram                                    |
| **Publish to Roblox** (`deploy.yml`) | CI verde na `main`; ou Run workflow       | manda o place que a CI montou para o Roblox (Open Cloud) e reinicia os servidores                   |
| **Workflow lint** (`actionlint.yml`) | PR/push que mexe em `.github/workflows/`  | actionlint (e shellcheck) nos workflows: erro de digitação num workflow só apareceria tarde demais  |
| **World sweep** (`world-sweep.yml`)  | domingo 04:17 UTC; Run workflow           | as regras `[auto]` em 200 cidades novas; se falhar, abre uma issue com as sementes                  |

### Os jobs da CI

- **`assets`** (só na `main`): sobe a arte e os sons novos e commita os ids. Detalhes: `docs/CREATOR_HUB.md`, "Open Cloud na CI".
- **`build`**: typecheck, Luau, lint, formato, regras do mundo (20 cidades), tema, arte, a suíte `assets-ci`, o Rojo e o
  artefato **place** (`LastTown-ci.rbxl`).
- **`suites`** (PR e Run workflow, não no push da `main`): as suítes de Node em **4 partes lado a lado**
  (`tools/ci-suites.mjs`). Eram ~20 minutos num job só; são ~6 minutos de espera. Dentro de uma parte as suítes rodam
  uma de cada vez (as que medem tempo não podem dividir núcleo) e **nenhuma interrompe as outras**: um run lista todas
  as suítes vermelhas com o fim da saída de cada uma.
- **`world-sweep`**: 2 × 60 cidades a mais.
- **`ci-ok`**: verde só quando tudo acima passou (ou foi pulado de propósito). **É o único nome que a proteção da
  `main` precisa exigir**, mesmo que as partes mudem.

Suíte nova: crie o `test:<nome>` no `package.json` **e** coloque-a numa parte em `tools/ci-suites.mjs` (a de menos
segundos). O passo `npm run check:suites` do `build` falha se um `test:*` não estiver em nenhuma parte.

## Configurar a publicação (uma vez, tudo pelo navegador do celular)

O workflow **Publish to Roblox** já está pronto e fica quieto até você criar o ambiente: sem as variáveis ele só
avisa "nada publicado" e termina verde. Você precisa de **um ambiente** (ou dois, o que eu recomendo).

### 1. Uma experiência de teste (recomendado)

Crie no Creator Hub uma segunda experiência, privada, **só sua** ("Last Town (teste)"). O `staging` publica nela a
cada CI verde da `main`: você abre no app do Roblox e joga a versão nova, sem risco para jogadores. Se preferir uma só,
pule o `staging` e use só o `production` (passo 4).

### 2. A chave do Open Cloud

1. https://create.roblox.com/dashboard/credentials → **Create API Key**, nome `github-publish`.
2. **Access Permissions**: adicione a API de **Universe Places** com **Write** (salvar versão) e a de **Universe**
   com **Write** (reiniciar servidores) e **Publish** (tornar a versão pública); selecione **a experiência** certa
   (a de teste para o `staging`; a de produção para o `production`: **uma chave por experiência**, nunca "todas").
   Se o formulário mostrar os nomes técnicos, são `universe-places:write`, `universe:publish` e `universe:write`.
3. **A conta que cria a chave precisa ser um usuário**, não um grupo (a chave de grupo não recebe `universe:publish`).
4. Expiração (90 dias é razoável) e, se quiser, restrição de IP: **não** restrinja por IP (os IPs do GitHub mudam).
5. Copie a chave **uma vez**; ela vai direto para o GitHub no próximo passo. Nunca em chat, issue ou commit.

### 3. O ambiente `staging` no GitHub

Repositório → **Settings → Environments → New environment** → `staging`. Dentro dele:

- **Environment secrets → Add secret**: `ROBLOX_PUBLISH_API_KEY` = a chave do passo 2.
- **Environment variables → Add variable**: `ROBLOX_UNIVERSE_ID` e `ROBLOX_PLACE_ID` (Creator Hub → a experiência →
  a URL tem os dois números; o place é o da página **Places**).

Pronto: o próximo CI verde da `main` publica no teste e reinicia os servidores. Para publicar na hora, sem esperar um
push: **Actions → Publish to Roblox → Run workflow** (`target: staging`).

### 4. O ambiente `production` (o jogo de verdade)

Igual ao passo 3, com a chave e os ids da experiência pública, e mais uma proteção:

- **Required reviewers**: você mesmo. O run para e espera o seu toque em **Review deployments → Approve** (funciona
  no app do GitHub). Ninguém publica para os jogadores sem você.
- **Deployment branches**: "Selected branches" → `main`.

`production` **nunca** publica sozinho: só por **Run workflow → target: production**. Desmarque **save_only** para
publicar de verdade (marcado, só salva uma versão que os jogadores não recebem).

### 5. Proteger a `main` (opcional, recomendado)

**Settings → Rules → Rulesets → New branch ruleset** na `main`: exigir pull request e o check **`ci-ok`**. Assim
nada entra sem a CI inteira verde, e o nome do check não muda quando as partes das suítes mudam.

## O que o workflow de publicação garante

- Nunca roda em PR. Só pega um run da **CI** da **`main` deste repositório** que veio de um push ou de um Run workflow
  e terminou verde (uma branch chamada `main` num fork é recusada, e o run é conferido de novo pela API).
- O place é o **artefato da CI**: o que sobe é exatamente o que a CI montou e testou (com os ids da arte do commit).
- A chave é um segredo **do ambiente**, lido por **um** passo; entradas do workflow chegam aos scripts só pelo `env`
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

- Um PR custa ~25–30 minutos de runner (o `build` e as 4 partes de `suites` rodam lado a lado: a espera é ~7 minutos,
  mas os minutos somam). O push que o mergeia custa ~8 (`assets` + `build` sem suítes). O `previews` soma ~4 por PR
  que mexe em código.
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
| `Publish to Roblox`: "no ROBLOX_UNIVERSE_ID" | o ambiente ainda não tem as variáveis (passo 3)                                               |
| `Publish`: 403 e o nome do escopo            | a chave não tem o escopo para **esta** experiência, ou é de um grupo (passo 2)                |
| `Publish`: "not green" / "not main"          | o run escolhido não serve: deixe `run_id` vazio para pegar o último verde da `main`           |
| nenhum comentário de Previews                | PR de fork, ou nada em `src/design/tools` mudou; confira o run **Previews** na aba Actions    |
