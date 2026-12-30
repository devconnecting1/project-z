# Arquitetura (Etapa 1)

Luau puro, montado com **Rojo** (`default.project.json`). A CI gera o arquivo `EclipseDungeon.rbxl`, que abre no
Studio ou vai direto para o Roblox pelo workflow de publicação. Nenhum plugin, modelo pago ou API externa.

## Pastas
| Pasta no repositório | No Roblox | O que tem |
| --- | --- | --- |
| `src/shared` | `ReplicatedStorage.Shared` | configurações e regras puras (sem serviços do Roblox) |
| `src/server` | `ServerScriptService.Server` | autoridade: vida, dano, inimigos, masmorra, recompensas |
| `src/client` | `StarterPlayer.StarterPlayerScripts.Client` | câmera, controles, interface, efeitos, animações |
| `src/character` | `StarterPlayer.StarterCharacterScripts` | desliga a regeneração padrão do Roblox |

## Quem depende de quem
```
Shared (Config, Logic, Net, Signal)  ← não depende de ninguém
Server.World (Build, Models, HubBuilder, DungeonBuilder) ← Shared
Server.Services.PlayerService ← Shared, World
Server.Services.EnemyService ← Shared, World, PlayerService, Behaviors
Server.Services.CombatService ← PlayerService, EnemyService
Server.Services.DungeonService ← PlayerService, EnemyService, World
Server.Services.HubService ← PlayerService, EnemyService, DungeonService
Server.Main liga tudo (nenhum ciclo)
Client.Main → Controllers → UI
```

## Cliente e servidor
- O cliente envia **intenções** (`Combat`, `Ui`): atacar na direção X, bloquear, esquivar, usar a habilidade 2.
- O servidor valida tipo, valor finito, estado (vivo, não atordoado), recarga, energia e alcance, com limite de
  chamadas por segundo por jogador.
- O servidor avisa por `Fx` (efeitos visuais), `Notice` (mensagens), `Offer` (bênçãos), `Panel` (ferreiro, missões)
  e `Summary` (fim da corrida). A vida, energia, XP e recargas chegam como **atributos** do jogador.
- Telegraphs e flechas são desenhados no cliente a partir de um `Fx`; o dano é calculado no servidor.

## Desempenho
- Inimigos pensam 10 vezes por segundo, não a cada quadro; no máximo 24 vivos por masmorra.
- Efeitos temporários são destruídos (`Debris`), com teto de números de dano e partículas.
- Masmorras ficam longe umas das outras e são apagadas quando a corrida acaba.
- `StreamingEnabled` desligado enquanto o mapa é pequeno.

## Segurança
Nada de progresso decidido no cliente. Dano, ouro, XP, bênçãos e compras são do servidor. Pedidos inválidos são
ignorados; o limitador corta rajadas.

## Testes (rodam no PR)
`selene` (lint), `stylua` (formato), `luau-lsp analyze` (tipos com as definições do Roblox), testes das regras puras
e uma **partida simulada** num Roblox de mentira (vila → portal → salas → chefe → recompensa), com o `lune`.
A simulação não substitui o Studio: física, toque, aparência e som só se veem no jogo.
