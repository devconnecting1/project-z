# Publicar o Eclipse Dungeon (pelo navegador)

**Actions → Publish to Roblox → Run workflow**, deixando "Use workflow from" em `main`:

1. **game:** `Eclipse Dungeon`.
2. **eclipse_live:** marque para os jogadores receberem. Sem marcar, o Roblox só guarda a versão, e ela **não dá para
   jogar pelo celular**.
3. **save_only:** desmarcado. **restart:** marcado.

O place que sobe é o da última CI verde da `eclipse-dungeon`.

## Enquanto o Eclipse usa o place do Last Town
Sem as variáveis `ECLIPSE_UNIVERSE_ID` e `ECLIPSE_PLACE_ID`, o Eclipse vai para o place do Last Town:

- quem entrar recebe o Eclipse no lugar do Last Town (nome, ícone, imagens e passes da página continuam os do Last Town);
- os servidores abertos reiniciam;
- os saves não se misturam (o Eclipse usa DataStores dele).

**Voltar para o Last Town:** o mesmo Run workflow com **game** `Last Town`, **save_only** desmarcado e **restart**
marcado.

## Se um dia o Eclipse tiver experiência própria
Crie as variáveis `ECLIPSE_UNIVERSE_ID` e `ECLIPSE_PLACE_ID` e, se a chave for outra, o secret
`ECLIPSE_PUBLISH_API_KEY` (Universe Places: Write; Universe: Write e Publish). Criar uma experiência nova costuma pedir
o Roblox Studio, num computador.

## Testar no Studio (se tiver um computador)
Baixe o artefato **eclipse-place** do último run verde da CI e abra o `EclipseDungeon.rbxl` no Roblox Studio → Play.

## O que conferir no primeiro teste
1. A vila aparece, a câmera fica de cima e a espada está na mão.
2. No boneco: combo, escudo, esquiva e as quatro habilidades.
3. No celular: os botões não cobrem a alavanca nem as barras.
4. Portal verde: entrar sozinho e ir até a Mãe-Raiz.
5. Anote o que parecer estranho (pode ser print): é o que só o jogo de verdade mostra.
