# O servidor MCP do Last Town

Pedido do dono (2026-12-14): o projeto tem um **MCP completo** para o Claude e o ChatGPT usarem da melhor forma. É
`tools/mcp/server.mjs`: sem dependências (só o `http` e o `child_process` do Node), **só leitura** — nada escreve no
repositório, publica ou toca num segredo — e testado por `npm run test:mcp`.

## O que ele dá

| Ferramenta                        | Para quê                                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `project_briefing`                | o projeto em uma página (`docs/BRIEFING.md`): leia primeiro, em vez de ~2 MB de documentos                             |
| `get_rule`                        | uma regra de `docs/DESIGN_RULES.md` pelo id (`UI-19`, `MP-21`, `SND-04`...); avisa se o id estiver definido duas vezes |
| `search_docs`                     | busca em todos os documentos, com `arquivo:linha`; use antes de ler um documento inteiro                               |
| `read_doc`                        | um documento (`CLAUDE.md`, `docs/**`, `design/audio/README.md`), com faixa de linhas                                   |
| `roadmap`                         | a fila de trabalho, na ordem, com as decisões do dono                                                                  |
| `latest_update` / `feature_flags` | a atualização mais nova das notas / o que está aberto ao público e o que lê "In development"                           |
| `check_docs`                      | `npm run check:docs`: uma versão, arquivos citados existem, regras sem id repetido, suítes e workflows listados        |
| `ci_status`                       | o resultado da CI de uma branch (precisa do `gh` entrado na máquina)                                                   |
| `validate_world`                  | as regras do mundo em até 3 sementes                                                                                   |
| `render_still`                    | **uma imagem do jogo** desenhada pelo código dele (um preset da cidade, a uma hora): o modelo vê o que muda            |

As paredes: só `CLAUDE.md`, `docs/` e `design/audio/README.md` são servidos (nunca `src/`, `.env` ou `node_modules`; sem `..`);
nenhum argumento vira comando de shell (listas de permissão e expressões estritas para branch, semente e preset); no HTTP há
token e ele não escuta fora de `127.0.0.1` sem `MCP_TOKEN`.

## Claude Code e Claude Desktop (stdio)

O `.mcp.json` na raiz já liga o servidor ao Claude Code ao abrir este repositório (aprove o servidor na primeira vez).
No Claude Desktop, ponha em `claude_desktop_config.json`:

```json
{ "mcpServers": { "last-town": { "command": "node", "args": ["/caminho/para/project-z/tools/mcp/server.mjs"] } } }
```

## ChatGPT (HTTP)

O ChatGPT só fala com servidores MCP **remotos** (HTTPS). Rode o servidor numa máquina sua e exponha-o por um túnel:

```bash
MCP_TOKEN=um-segredo-longo node tools/mcp/server.mjs --http 8787     # escuta só em 127.0.0.1
cloudflared tunnel --url http://127.0.0.1:8787                       # ou ngrok; dá um endereço https
```

No ChatGPT: Configurações → Conectores → modo desenvolvedor → adicionar servidor MCP com a URL `https://…/mcp` e o cabeçalho
`Authorization: Bearer um-segredo-longo`. Como tudo é leitura, o pior caso de um vazamento do token é alguém ler a
documentação e pedir imagens do jogo: ainda assim, **não** exponha sem token e gire-o se aparecer num log ou chat.

## Recomendações

- Use o MCP **antes** de ler arquivos: `project_briefing` → `get_rule`/`search_docs` → só então o código. Economiza o plano.
- Outros MCPs que combinam com este: o do **GitHub** (PRs e issues; repositório escopado) e o do **Roblox Studio** (playtest
  no PC do dono; a nuvem não alcança MCPs locais — `CLAUDE.md`, "Como trabalhamos").
- Ferramentas que **escrevem** (abrir PR, publicar no Roblox) ficam de propósito fora daqui: passam pelo GitHub Actions
  (`docs/CI.md`), onde há revisão e a chave nunca sai do cofre.
