# Publicar o Eclipse Dungeon (pelo navegador, sem tocar no Last Town)

Uma vez só:

1. **Experiência nova.** Em create.roblox.com → Creations, use uma experiência **diferente** da do Last Town e deixe-a
   privada. Se o botão de criar só abrir o Studio e você não tiver computador, veja se a sua conta já tem um lugar
   padrão sobrando (costuma se chamar "<seu nome>'s Place").
2. **Os dois números.** No menu (⋯) dessa experiência: **Copy Universe ID** e **Copy Start Place ID**.
3. **No GitHub** (Settings → Secrets and variables → Actions → aba **Variables** → New repository variable):
   `ECLIPSE_UNIVERSE_ID` e `ECLIPSE_PLACE_ID` com esses números.
4. **Chave só do Eclipse.** create.roblox.com/dashboard/credentials → **Create API Key**, nome `eclipse-publish`, e em
   Access Permissions, **só para a experiência do Eclipse**: Universe Places (Write) e Universe (Write e Publish).
   Sem restrição de IP.
5. **No GitHub**, aba **Secrets** → New repository secret: `ECLIPSE_PUBLISH_API_KEY`. Cole a chave só ali, nunca em
   conversa, commit ou issue.

Toda vez que quiser publicar (depois que o código já estiver na `eclipse-dungeon`):

**Actions → Publish to Roblox → Run workflow → "Use workflow from": `eclipse-dungeon`.**
Com "Só SALVAR a versão" marcado, o Roblox guarda a versão e **não dá para jogá-la pelo celular**. Para testar no
celular, deixe a experiência **privada**, **desmarque** essa caixa e abra a experiência no app do Roblox: só quem tem
acesso entra.

**Atenção:** a `main` tem um workflow com o mesmo nome, do Last Town. Se o formulário mostrar o campo **target**, a
branch escolhida é a `main` e o que será publicado é o Last Town: troque para `eclipse-dungeon` antes de rodar.

O workflow roda os testes antes, recusa outra branch e recusa os ids do Last Town.

## Testar no Studio (se tiver um computador)
Baixe o artefato **eclipse-place** do último run verde da CI e abra o `EclipseDungeon.rbxl` no Roblox Studio → Play.

## O que conferir no primeiro teste
1. A vila aparece, a câmera fica de cima e a espada está na mão.
2. No boneco: combo, escudo, esquiva e as quatro habilidades.
3. No celular: os botões não cobrem a alavanca nem as barras.
4. Portal verde: entrar sozinho e ir até a Mãe-Raiz.
5. Anote o que parecer estranho (pode ser print): é o que só o jogo de verdade mostra.
