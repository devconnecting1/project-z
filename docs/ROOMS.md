# Salas e partidas por sala (pedido do dono, 2026-12-10)

> **Status: desenho aprovado em 2026-12-10 (as quatro respostas do dono estão em §8); implementação em andamento.**
> O contrato do fio já está em `src/shared/rooms/roomWire.ts`.
> Depende do que já existe: servidores públicos, a lista Servers e o Play solo em servidor reservado
> (`docs/MULTIPLAYER.md` §4.10, §7.4, §7.5; regras MP-25 e MP-26).

## 1. O pedido, em uma frase

Um **gerenciador de salas**: o jogador cria uma sala (pública, só de amigos ou privada por código) ou entra na de
outro; até **8 jogadores** (com o anfitrião; eram 15 no pedido de 2026-12-10, o dono reduziu para 8 no mesmo dia); uma **contagem regressiva**; no zero, **todos vão juntos para um servidor
novo, onde a cidade é gerada, só com quem estava na sala**. Quem joga solo já faz isso hoje (Play solo).

**Como se chama:** é um **lobby de pré-jogo (_party_)** com **servidor de partida** separado — o que o Roblox chama de
_matchmaking com servidores reservados_ (`TeleportService:ReserveServerAsync`). A sala é o grupo; a partida é o servidor.

## 2. A ideia central: dois tipos de servidor, um place

| Servidor                                 | O que faz                                                                                                           | Como nasce                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **Lobby** (público, o de hoje)           | mostra as salas, deixa criar e entrar, guarda o grupo esperando; **não** gera a cidade de ninguém no meio da espera | o Roblox o cria sozinho                  |
| **Partida** (reservado, `route: "room"`) | gera a cidade (dia 1) e roda a partida só com a sala                                                                | `ReserveServerAsync` no zero da contagem |

**Recomendação: o MESMO place** (não um segundo). Um place a mais é outra publicação, outro `ROBLOX_PLACE_ID`, outra
cópia do save e do analytics para manter; e o Play solo já prova que "o mesmo place, outro servidor" funciona. O
servidor se reconhece pelo tipo (`PrivateServerId`, o bilhete): `public` = lobby, `room` = partida. Só se o jogo um dia
tiver dois modos muito diferentes vale um segundo place.

## 3. Onde a sala mora (o jogo é multi-servidor)

Quem cria a sala e quem entra **estão em servidores públicos diferentes**: a sala não pode viver na memória de um
servidor. Vive no **MemoryStore** (dado efêmero, sem RTBF, como a lista Servers):

- `ProjectZ_Rooms` (`MemoryStoreHashMap`, TTL 5 min, renovado pelo servidor do anfitrião a cada 30 s):
  `id → {v, kind, host (UserId), hostName, max, members: [{id, name, jobId}], startsAt, state, code?}`. Atualização por
  `UpdateAsync` (atômica: duas entradas ao mesmo tempo não passam de `max`).
- `ProjectZ_RoomsOpen` (`MemoryStoreSortedMap`, o índice das salas **públicas abertas**, para a lista, como `ProjectZ_Servers`).
- **Código da sala:** 6 caracteres sem I/O/0/1 (`K7MQ2X`), sorteado no servidor; a sala privada só se acha por ele.
- **Amigos:** a sala "só de amigos" aparece na lista de quem é amigo do anfitrião (`Player:IsFriendsWith`, conferido
  **no servidor**; nunca confiar no cliente). Convidar na hora: `SocialService:PromptGameInvite` com o id da sala.

## 4. A contagem regressiva e a largada

1. O anfitrião cria a sala: `startsAt = agora + ROOM_WAIT_S` (**recomendo 90 s**; o anfitrião escolhe 30/60/90/120).
   A hora é absoluta (`os.time()` no servidor que a gravou): todo cliente mostra o mesmo relógio.
2. Enquanto espera: lista dos membros, botão **Start now** (só o anfitrião), **Leave**, **Kick** (só o anfitrião), o
   relógio. Sala cheia (8) **não** larga antes: espera o relógio, a menos que o anfitrião aperte **Start now**.
3. **No zero** o servidor do anfitrião (ou, se ele caiu, o de menor `jobId` entre os membros: um só decide) faz, nesta
   ordem: marca a sala `starting` → `ReserveServerAsync` (o código **nunca vai ao cliente**) → grava o código na sala →
   publica `RoomGo {id}` no **MessagingService**. Cada servidor que tem membros da sala lê o código e **teleporta os seus
   jogadores** (`TeleportAsync` com o bilhete `{pz: 1, route: "room", room, trip}`): o Roblox só teleporta quem está no
   servidor que chama, por isso a largada é distribuída. As retentativas e o `TeleportInitFailed` são os do `travel.ts` de hoje.
4. **Sala vazia ou só o anfitrião no zero:** o anfitrião escolhe (aviso: "só você está na sala: começar solo?"); sem
   resposta em 15 s, vira Play solo (a rota que já existe).
5. **Quem falha no teleporte** volta ao lobby com o motivo e **Try again** enquanto a partida existir (o código fica na sala).

## 5. O servidor de partida

- Reconhece-se `room` (reservado + o bilhete do primeiro que chega + a sala no MemoryStore em `starting` com o mesmo
  código): **só entra quem é membro da sala** (lista branca lida da sala; os outros são expulsos com a mensagem "This
  match is for a private group"). O bilhete **não decide nada** (§7.4): quem é membro vem do MemoryStore.
- **Cidade nova, dia 1** (semente sorteada no servidor; todos os clientes a leem como hoje, MP-26). Capacidade = os
  membros da sala (até 8). As regras de sempre: MP-21 (Rebirth/amanhecer), MP-22 (todos mortos → cidade nova), UI-06.
- **Fim:** quando a cidade cai (MP-22) a sala **acaba**: todos voltam ao lobby (teleporte de volta ao place público) com o
  placar da partida (MP-23); quem quer joga de novo criando outra sala. Sem entrada tardia (a sala já largou) — ver §8.

## 6. Capacidade: 8 é mais do que o servidor foi medido (6)

O desenho de CPU e de rede é de **6 sobreviventes** (`docs/MULTIPLAYER.md` §3.2; `docs/ROADMAP.md` §2 ainda manda medir
6 espalhados). Com 8: o teto de 150 zumbis dá ~19 por jogador, a banda por cliente sobe (interesse por jogador
ajuda), o flow field multi-fonte cresce com as fontes. **Recomendação:** `ROOM_MAX = 8` como constante, mas só liberar
acima de 6 depois de `test:server-sim` / `test:replication` / `test:ai` com 8 sobreviventes (p95 ≤ 6 ms por tick); a sala já abre com 8 (`ROOM_MAX_SAFE` = 8, decisão do dono de 2026-12-10); se a medição mostrar tick estourado, baixe a constante. O **MaxPlayers do place** (Creator Hub →
Game Settings → Places) tem de ser **8** — só o dono muda; o lobby público também fica com 8.

## 7. Segurança e limites (o mesmo rigor do Play solo)

- Remote `Rooms` próprio: só estas formas, nada mais é lido — `create {kind, max, wait}`, `join {id}`, `joinCode {code}`,
  `leave`, `startNow`, `kick {userId}`, `list`; passa **primeiro** pelo flood do host (§8.2), depois por balde por jogador.
- **Autoridade no servidor:** quem é o anfitrião, quem é amigo, `max`, a hora, quem é membro — nada vem do cliente.
- **Limites:** 1 sala por jogador (ou está numa, ou cria); 3 salas criadas por jogador a cada 10 min; sala pública:
  nome do anfitrião e contagem apenas (nenhum UserId na lista); o código da reserva nunca sai do servidor.
- **Moderação:** quem é expulso por um anfitrião não volta àquela sala (lista na sala); o admin pode fechar uma sala
  (ação de admin, com registro).
- **Ao teleportar:** o save é gravado **antes**, com a trava mantida (§7.4 passo 3), exatamente como o Play solo.

## 8. Decisões (o dono respondeu "Recomendado" nas quatro, 2026-12-10)

1. **A vida do sobrevivente na partida de sala.** Os jogadores têm vidas em dias diferentes (MP-13 abre o mundo no dia
   da vida do dono). **Recomendo: a partida de sala é sempre dia 1 numa cidade nova, e cada membro entra com uma vida
   nova (New game: nível, skills, moedas e pacotes ficam; a vida do mundo público não é tocada)**. É justo (todo mundo
   começa igual) e evita um veterano de dia 30 sozinho no dia 1 colhendo XP.
2. **Entrada tardia.** Depois da largada, a sala fecha. **Recomendo fechar** (o servidor de partida não aceita ninguém
   fora da lista), com **reentrada** para quem caiu da conexão. Alternativa: a sala aceita entrada até o dia 3 (como o
   "servidor fechado depois do dia 5" do ROADMAP §1).
3. **Salas públicas × a lista Servers de hoje.** **Recomendo as duas coexistirem**: a lista Servers continua levando ao
   servidor público de longa vida (a "cidade que vive"); as salas são o jogo organizado. A aba nova do lobby: **Rooms**.
4. **Quanto esperar.** **90 s por padrão**, escolha do anfitrião 30–120 s; sala de amigos e privada podem esperar mais
   (até 5 min) porque o anfitrião convida por fora.
5. **Um segundo place?** **Não** (§2).
6. **8 já?** **Sim (o dono pediu, 2026-12-10)**: `ROOM_MAX = ROOM_MAX_SAFE = 8`. O servidor foi medido para 6; a medição com 8 (§6) continua pendente, e baixar `ROOM_MAX_SAFE` é o caminho de volta.

## 9. Como dividir o trabalho (≤ 2 agentes, depois da sua resposta)

- **A. Servidor:** `shared/rooms/roomWire.ts` (a fiação), `server/rooms/*` (a sala no MemoryStore, a máquina de estados
  `open → starting → started → ended`, o relógio, a largada distribuída com MessagingService, o servidor de partida e a
  lista branca, o `travel.ts` reaproveitado), `test:rooms` com MemoryStoreService / MessagingService / TeleportService
  falsos (duas entradas ao mesmo tempo, sala cheia, o anfitrião que cai, o teleporte que falha, a lista branca, os limites).
- **B. Cliente:** a aba **Rooms** no lobby (lista, Create, Join, código), a **sala de espera** (membros, relógio, Start
  now, Leave, Kick), o aviso de largada, `client/net/roomsClient.ts`, `test:rooms-ui` (sem Instance sobrando, nada
  cortado em seis telas, o relógio que bate com o do servidor) e as imagens do antes/depois.
- Eu (orquestrador) escrevo o contrato `roomWire.ts` primeiro e revisamos juntos; merge grande: revisão independente de
  correção e de segurança. O teleporte de verdade só se testa no jogo publicado (`docs/MULTIPLAYER.md` §7.4, "Como testar").

## 10. Cliente (feito, `docs/DESIGN_RULES.md` UI-18)

- **Onde:** `client/net/roomsClient.ts` (o remote `Rooms` atrás de uma porta que o teste troca por um servidor falso; lê cada mensagem
  defensivamente; um pedido no ar por vez; o relógio desce localmente e cada `room` o ressincroniza), `client/ui/rooms.ts` (a janela:
  lista, formulário, código, sala de espera) e a placa **Rooms** do lobby (a primeira sob o START, só onde o Play solo é oferecido).
  `npm run test:rooms-ui`. O `main.client.ts` não mudou (o lobby liga o cliente).
- **A lista é global** (pedido do dono, 2026-12-10): mostra o que o servidor responde a `list` — as salas públicas abertas de **todos** os
  servidores do lobby —, com o cabeçalho "Rooms from every server"; nada na janela assume que a sala é local. O lobby público comporta
  `LOBBY_MAX` = 32 (a janela mostra "n / 32 in the lobby"); uma sala comporta `ROOM_MAX` = 8.
- **A sala de espera** diz onde todos aparecem ("Everyone starts at the same spot.").
- **Lacunas do fio que a janela contorna sem inventar** (decisão do dono, se quiser fechá-las): não há pedido "Keep waiting" para a
  pergunta "start solo?" (sem resposta o servidor vai solo em `ROOM_SOLO_ASK_S`; a janela oferece só **Start solo** e **Leave room**) nem
  "Try again" depois de uma viagem que falhou (a janela mostra o motivo e deixa **Leave room**); com `askSolo` ligado a janela entende
  `left` como a contagem da pergunta quando maior que zero e, quando zero, conta `ROOM_SOLO_ASK_S` desde que a viu.
