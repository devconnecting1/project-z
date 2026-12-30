# Eclipse Dungeon — como trabalhamos nesta branch

Jogo novo do Matheus (nome provisório), separado do Last Town. As regras de design do Last Town **não** valem aqui.

- Branch base: `eclipse-dungeon`. PRs apontam para ela, **nunca** para `main`. Nada do Last Town muda.
- Merge e publicação só com o ok do dono, a cada vez.
- Testes rodam no PR (GitHub Actions), não na sessão.
- Publicação: pelo **Publish to Roblox** da `main`, escolhendo o jogo (`docs/PUBLICAR.md`). Por enquanto usa o place e a
  chave do Last Town (pedido do dono); com `ECLIPSE_UNIVERSE_ID` / `ECLIPSE_PLACE_ID` / `ECLIPSE_PUBLISH_API_KEY`
  passa a usar os do Eclipse. Nunca pedir chave no chat.
- **Os dados do Last Town não são tocados.** Como os dois podem morar na mesma experiência, todo DataStore,
  OrderedDataStore, MemoryStore e tópico do MessagingService do Eclipse começa com `Eclipse`.
- Textos do jogo em português do Brasil; nomes fictícios brasileiros que façam sentido. Sem ícones ou links do GitHub;
  contato, se existir, é pelo WhatsApp.
- Sem fonte pixel art em texto (o dono não gostou); a pixel art fica nos ícones e no mundo.
- Só código e arte próprios: nada copiado de outros jogos, nada licenciado.
- Cada script começa com o cabeçalho `@nome/@tipo/@local/@etapa/@depende/@testar/@esperado`; os documentos
  `docs/etapas/*.md` são gerados por `node tools/gen-docs.mjs` (a CI confere).
