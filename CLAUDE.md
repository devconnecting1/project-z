# Eclipse Dungeon — como trabalhamos nesta branch

Jogo novo do Matheus (nome provisório), separado do Last Town. As regras de design do Last Town **não** valem aqui.

- Branch base: `eclipse-dungeon`. PRs apontam para ela, **nunca** para `main`. Nada do Last Town muda.
- Merge e publicação só com o ok do dono, a cada vez.
- Testes rodam no PR (GitHub Actions), não na sessão.
- Publicação: experiência própria do Roblox (`ECLIPSE_UNIVERSE_ID` / `ECLIPSE_PLACE_ID` / `ECLIPSE_PUBLISH_API_KEY`).
  O workflow se recusa a usar os ids do Last Town. Nunca pedir chave no chat.
- Textos do jogo em português do Brasil; nomes fictícios brasileiros que façam sentido. Sem ícones ou links do GitHub;
  contato, se existir, é pelo WhatsApp.
- Sem fonte pixel art em texto (o dono não gostou); a pixel art fica nos ícones e no mundo.
- Só código e arte próprios: nada copiado de outros jogos, nada licenciado.
- Cada script começa com o cabeçalho `@nome/@tipo/@local/@etapa/@depende/@testar/@esperado`; os documentos
  `docs/etapas/*.md` são gerados por `node tools/gen-docs.mjs` (a CI confere).
