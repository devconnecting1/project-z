# LAST TOWN — o texto da página do jogo no Roblox

O que vai nos campos de texto da experiência (Creator Dashboard → o jogo → **Configure › Basic Settings**; a API do
Open Cloud aceita e ignora nome e descrição, então é à mão: `docs/CREATOR_HUB.md`). Em inglês, como a página. A arte
(thumbnails, ícone, logos) está nesta mesma pasta: `docs/promo/README.md`.

## Nome

```text
Last Town: Zombie Survival
```

O jogo se chama **Last Town** (decisão do dono, 2026-09-24); "Zombie Survival" é o subtítulo da loja, o mesmo do logo.

## Descrição

A apresentação e, embaixo dela, **as regras e o recurso** — cole os dois juntos, nesta ordem.

```text
🧟 The town fell in days. You're still standing. Survive the night.

LAST TOWN is a top-down co-op zombie survival game. Every world is a brand-new town — houses, shops, a hospital, a campus, a bank — and every night the horde comes for it.

☀️ DAY: Loot more than 20 kinds of buildings, craft weapons and gear, and fortify a house before sunset.
🌙 NIGHT: Board up the windows, light a fire, and hold the line with up to 5 friends. Every shot is noise, and noise draws them in.
⛈️ WEATHER: Fog blinds you and the horde alike, rain dulls their senses, and a thunderclap covers your shots.
💀 BOSSES & HEISTS: Face bosses that stalk the streets, or crack the bank vault… and survive the alarm.
📈 GROW: Level up, unlock skills, earn titles, and show off outfits and pets.

When everyone falls, the town is lost — and a new one rises on day 1.

How long will you last?
```

```text
No pay-to-win: everything that decides whether you live through the night is earned in the game.

Rules:
- Play fair: no exploits, cheats or scripts, and no abusing bugs.
- Be kind: no harassment, hate, bullying or scams in chat.
- Keep personal information private: yours and everyone else's.
- Don't ruin the game for other survivors on purpose.
- Follow the Roblox Community Standards.
Breaking a rule can get you kicked or banned. Only a person bans, never the game on its own.
Appeals: contact the developer through the group linked on this experience's page: <link do grupo>
```

**As regras e o recurso não são opcionais.** As diretrizes de ban do Roblox pedem regras que todo usuário consiga ler
e um jeito de recorrer ao criador, e a mensagem de ban do jogo diz "The rules and how to appeal are on this
experience's page" (`src/shared/data/rules.ts`): a página é o único lugar que um jogador banido ainda abre. O texto
das regras é o mesmo de `RULES_TEXT` (no jogo, How to play › Rules); se um mudar, mude o outro. Troque
`<link do grupo>` pelo link do grupo e ponha o mesmo grupo em **Social links**.

### Conferir antes de publicar

A página só pode prometer o que o jogo faz (as regras de publicidade do Roblox: _Misrepresented Gameplay_). Conferido
no código em 2026-09-24:

- **"a bank" / "crack the bank vault… and survive the alarm"**: o banco está no jogo (EDI-24: um por cidade, na
  avenida; a caixa-forte abre com pé de cabra e dispara o alarme que chama a horda) — é a thumbnail 3, "CRACK THE
  VAULT". **"houses, shops, a hospital, a campus, a bank"**: toda cidade tem o campus e o banco, e hospitais (conferido
  em 10 sementes).
- **"more than 20 kinds of buildings"**: `src/shared/data/buildings.ts` tem **26** tipos de prédio (casa, casa grande,
  escola, hospital, posto, farmácia, mercado, mercadinho, loja de armas, loja de roupas, restaurante, os quatro do
  campus, ferragens, oficina, eletrônicos, padaria, penhores, correio, banco, prefeitura, bombeiros, delegacia e
  escritório), e cada cidade tem **22 a 25** deles (10 sementes conferidas: `generateTown`): "mais de 20" vale em todo
  mundo. Se o número mudar, mude a frase.
- **"hold the line with up to 5 friends"**: o servidor tem **6 vagas** (`MAX_PLAYERS`, `src/shared/net/mpConfig.ts`):
  você e até 5 amigos.
- **"Fog blinds you and the horde alike, rain dulls their senses, and a thunderclap covers your shots"**: LUZ-05 — a
  neblina corta os olhos da horda (até 50%) e a tela do sobrevivente; a chuva tira dos olhos e dos ouvidos dela; por
  3 s depois de um trovão todo barulho vale 40%. A linha é opcional: se a descrição não couber, é a primeira a sair.
- O campo de descrição tem limite de caracteres: confira no painel que as regras couberam inteiras (a apresentação tem
  ~860 caracteres e as regras ~580).

## Natal (a temporada)

A apresentação da temporada de Natal, para colar no lugar da de cima enquanto o jogo estiver com o tema de Natal; as
**regras e o recurso continuam embaixo, iguais** (não são opcionais: ver acima). A página publicada hoje está em
português, então vai em português, com a versão em inglês para quem preferir a página em inglês.

```text
🎄 Natal chegou na Última Cidade... e a horda também.

ÚLTIMA CIDADE é um jogo cooperativo de sobrevivência zumbi visto de cima. Cada mundo é uma cidade nova, agora coberta de neve, com pisca-pisca nas casas e pinheiros enfeitados, e toda noite a horda vem atrás de você.

☀️ DIA: Saqueie mais de 20 tipos de construções, crie armas e equipamentos, e fortifique uma casa antes do pôr do sol.
🌙 NOITE: Feche as janelas, acenda uma fogueira e aguente firme com até 5 amigos. Todo tiro faz barulho, e o barulho atrai a horda.
🎅 NATAL: Zumbis de gorro de Papai Noel, chefes de gorro, e trajes de Papai Noel, Elfo e Suéter de Natal no guarda-roupa.
💀 CHEFES E ASSALTOS: Enfrente chefes que rondam as ruas, ou arrombe o cofre do banco... e sobreviva ao alarme.
📈 EVOLUA: Suba de nível, libere habilidades, ganhe títulos e mostre seus trajes e pets.

Quando todos caem, a cidade está perdida, e uma nova surge no dia 1.

Quanto tempo você aguenta neste Natal?
```

```text
🎄 Christmas came to Last Town... and so did the horde.

LAST TOWN is a top-down co-op zombie survival game. Every world is a brand-new town, now under snow, with lights on the houses and decorated pines, and every night the horde comes for it.

☀️ DAY: Loot more than 20 kinds of buildings, craft weapons and gear, and fortify a house before sunset.
🌙 NIGHT: Board up the windows, light a fire, and hold the line with up to 5 friends. Every shot is noise, and noise draws them in.
🎅 CHRISTMAS: Zombies and bosses in Santa hats, and Santa, Elf and Holiday sweater outfits in the wardrobe.
💀 BOSSES & HEISTS: Face bosses that stalk the streets, or crack the bank vault… and survive the alarm.
📈 GROW: Level up, unlock skills, earn titles, and show off outfits and pets.

When everyone falls, the town is lost, and a new one rises on day 1.

How long will you last this Christmas?
```

**Conferido no código (2026-12-17):**

- **"até 5 amigos" / "up to 5 friends"**: `MAX_PLAYERS = 6` (`src/shared/net/mpConfig.ts`) é você e mais 5. A página
  publicada diz "até 6 amigos": são 6 jogadores, não 6 amigos; esta versão corrige.
- **"mais de 20 tipos de construções"**: `buildings.ts` tem 26 tipos e cada cidade tem 22 a 25. A página publicada diz
  "24 tipos de construções", que não vale em toda cidade; "mais de 20" vale em todas.
- **"neve, pisca-pisca, pinheiros enfeitados, zumbis e chefes de gorro"**: TEM-01..TEM-03, com `MAP_THEME = "christmas"`.
- **"trajes de Papai Noel, Elfo e Suéter de Natal"**: `OutfitLook.Santa`, `Elf`, `HolidaySweater` no guarda-roupa.
- A linha do tempo (neblina, chuva, trovão) saiu para caber a linha de Natal; volta depois da temporada.

## Repositório no GitHub

Sugestão para **About** (a engrenagem ao lado de "About" na página do repositório):

- **Description:** `Last Town: Zombie Survival — a top-down co-op zombie survival game for Roblox (up to 6 players), in pixel art, written in roblox-ts and drawn entirely in ScreenGui.`
- **Topics:** `roblox`, `roblox-ts`, `roblox-game`, `luau`, `rojo`, `typescript`, `game-development`, `zombie`,
  `zombie-survival`, `survival-game`, `co-op`, `multiplayer`, `top-down`, `pixel-art`, `procedural-generation`
