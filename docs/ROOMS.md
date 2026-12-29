# Salas e partidas por sala (pedido do dono, 2026-12-10)

> **Status: desenho aprovado em 2026-12-10 (as quatro respostas do dono estão em §8); o SERVIDOR está feito**
> (`src/server/rooms/*`, `npm run test:rooms`; `docs/MULTIPLAYER.md` §7.7, regra MP-27); o cliente (a aba Rooms) em andamento.
> O contrato do fio já está em `src/shared/rooms/roomWire.ts`. O teleporte de verdade só se testa no jogo publicado (§10).
> Depende do que já existe: servidores públicos, a lista Servers e o Play solo em servidor reservado
> (`docs/MULTIPLAYER.md` §4.10, §7.4, §7.5; regras MP-25 e MP-26).

## 1. O pedido, em uma frase

Um **gerenciador de salas**: o jogador cria uma sala (pública, só de amigos ou privada por código) ou entra na de
outro; até **4 jogadores** (com o anfitrião; eram 15 no pedido de 2026-12-10, o dono reduziu para 8 no mesmo dia e para 4 em 2026-12-18: "até 4 jogadores por room criados ao invés de 8"); uma **contagem regressiva**; no zero, **todos vão juntos para um servidor
novo, onde a cidade é gerada, só com quem estava na sala**. Quem joga solo já faz isso hoje (Play solo).

**Como se chama:** é um **lobby de pré-jogo (_party_)** com **servidor de partida** separado — o que o Roblox chama de
_matchmaking com servidores reservados_ (`TeleportService:ReserveServerAsync`). A sala é o grupo; a partida é o servidor.

## 2. A ideia central: dois tipos de servidor, um place

| Servidor                                                          | O que faz                                                                                                                             | Como nasce                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **Lobby** (público, o de hoje; até **32** jogadores, `LOBBY_MAX`) | mostra as salas de TODOS os lobbies, deixa criar e entrar, guarda o grupo esperando; quem está numa sala não entra na cidade do lobby | o Roblox o cria sozinho                  |
| **Partida** (reservado, `route: "room"`)                          | gera a cidade (dia 1) e roda a partida só com a sala                                                                                  | `ReserveServerAsync` no zero da contagem |

**Recomendação: o MESMO place** (não um segundo). Um place a mais é outra publicação, outro `ROBLOX_PLACE_ID`, outra
cópia do save e do analytics para manter; e o Play solo já prova que "o mesmo place, outro servidor" funciona. O
servidor se reconhece pelo tipo (`PrivateServerId`, o bilhete): `public` = lobby, `room` = partida. Só se o jogo um dia
tiver dois modos muito diferentes vale um segundo place.

## 3. Onde a sala mora (o jogo é multi-servidor)

Quem cria a sala e quem entra **estão em servidores públicos diferentes**: a sala não pode viver na memória de um
servidor. Vive no **MemoryStore** (dado efêmero, sem RTBF, como a lista Servers):

- `ProjectZ_Rooms` (`MemoryStoreHashMap`, TTL 5 min, renovado a cada 30 s por **cada** servidor que tem membros —
  cada um renova os seus; o do anfitrião, ou o de menor `JobId` se ele sumiu, é o "guardião" que solta os membros de
  servidores mortos): `r_<id>` → `{v, id, kind, host (UserId), hostName, place, sv, max, wait, members: [{id, name,
job (o JobId do servidor que o tem), slot, t}], kicked[], createdAt, startsAt, state, invite, …; access e psid (só
servidor)}`. Toda mudança é um `UpdateAsync` cuja função é pura (`server/rooms/roomLogic.ts`): o MemoryStore a roda de
  novo num conflito, e duas entradas ao mesmo tempo nunca passam de `max`. Na mesma estrutura: `c_<código>` → id (a sala
  de amigos / privada por código), `m_<PrivateServerId>` → id (como o servidor de partida se reconhece, §5) e
  `u_<UserId>` → id (o caminho de volta de quem caiu da partida, enquanto ela roda).
- `ProjectZ_RoomsOpen` (`MemoryStoreSortedMap`, o índice das salas **públicas e de amigos abertas**, para a lista, TTL
  90 s, ordenado por quando largam). **A lista é GLOBAL** (pedido do dono, 2026-12-10): todo lobby lê o mesmo índice e
  nunca filtra pelo próprio `JobId` — uma sala criada no servidor A aparece e é entrada do servidor B, e no zero o B
  teleporta o jogador dele (a linha do membro guarda o `job` de cada um). Só filtra o place e o build (`sv`), como a
  lista Servers.
- **Código da sala:** 6 caracteres sem I/O/0/1 (`K7MQ2X`), sorteado no servidor; a sala privada só se acha por ele.
- **Amigos:** a sala "só de amigos" aparece na lista de quem é amigo do anfitrião (`Player:IsFriendsWithAsync`,
  conferido **no servidor**, guardado 120 s; nunca confiar no cliente); quem tem o código entra também (o código é o
  convite). Convidar na hora: `SocialService:PromptGameInvite` com o id da sala (cliente; ainda não feito).

## 4. A contagem regressiva e a largada

1. O anfitrião cria a sala: `startsAt = agora + ROOM_WAIT_S` (**recomendo 90 s**; o anfitrião escolhe 30/60/90/120).
   A hora é absoluta (`os.time()` no servidor que a gravou): todo cliente mostra o mesmo relógio.
2. Enquanto espera: lista dos membros, botão **Start now** (só o anfitrião), **Leave**, **Kick** (só o anfitrião), o
   relógio. Sala cheia (4) **não** larga antes: espera o relógio, a menos que o anfitrião aperte **Start now**.
3. **No zero** o servidor do anfitrião (ou, se ele caiu, o de menor `jobId` entre os membros: um só decide) faz, nesta
   ordem: marca a sala `starting` → `ReserveServerAsync` (o código **nunca vai ao cliente**) → grava o código na sala →
   publica `RoomGo {id}` no **MessagingService**. Cada servidor que tem membros da sala lê o código e **teleporta os seus
   jogadores** (`TeleportAsync` com o bilhete `{pz: 1, route: "room", room, trip}`): o Roblox só teleporta quem está no
   servidor que chama, por isso a largada é distribuída. As retentativas e o `TeleportInitFailed` são os do `travel.ts` de hoje.
4. **Sala vazia ou só o anfitrião no zero:** o anfitrião escolhe (aviso: "só você está na sala: começar solo?"); sem
   resposta em 15 s, vira Play solo (a rota que já existe).
5. **Quem falha no teleporte** volta ao lobby com o motivo e **Try again** enquanto a partida existir (o código fica na sala).
   No fio de hoje o Try again é o **Start now** de um membro cuja viagem falhou (o contrato não tem `retry`); quem caiu da
   partida e cai noutro lobby recebe a vista da sala `started` e volta com **Join** (`u_<UserId>`).
6. **Enquanto está numa sala** o jogador fica no lobby: o servidor não o põe na cidade (o `EnterWorld` espera) nem o manda
   no Play solo (`busy`) — nunca um teleporte no meio da cidade.

## 5. O servidor de partida

- **Como se reconhece (a escolha do servidor, 2026-12-10).** O destino não consegue ler o código de acesso; mas o
  `ReserveServerAsync` devolve à origem também o `PrivateServerId` do servidor reservado, que o destino lê em
  `game.PrivateServerId`. Então o decisor grava, **antes** de qualquer teleporte, `m_<psid>` → id da sala, e o próprio
  registro guarda o `psid`. O servidor reservado nasce `solo` e, no boot, lê `m_<game.PrivateServerId>` e o registro: só é
  `room` se o registro está `starting`/`started` **e** nomeia este `PrivateServerId`. O bilhete (TeleportData) não entra
  nessa conta — passa pelo cliente; um bilhete forjado, ou uma entrada `m_` apontando para a sala de outro servidor, não
  faz de um Play solo uma partida. Sem MemoryStore (3 tentativas), fica `solo` (o comportamento de antes das salas: só os
  membros chegam ali, porque o código não sai dos servidores, mas o dia e a vida nova se perdem).
- **Só entra quem é membro da sala** (lista branca lida da sala; os outros são expulsos com a mensagem "This match is
  for a private group"). Quem caiu volta (reentrada); ninguém mais.
- **Cidade nova, dia 1** (semente sorteada no servidor; todos os clientes a leem como hoje, MP-26; o servidor nunca a
  abre no dia da vida de um membro). **Cada membro entra com uma vida nova** no primeiro carregamento ali (New game:
  `resetRun`, `runRev` novo; nível, skills, moedas e pacotes ficam), antes do `LoadAck` — o cliente já vê a vida nova.
  Capacidade = os membros da sala. As regras de sempre: MP-21 (Rebirth/amanhecer), MP-22 (todos mortos → cidade nova), UI-06.
- **A largada (MP-34, pedido do dono, 2026-12-28).** A partida não começa membro a membro. Conhecida a sala, o servidor
  espera o `{k: "ready"}` (remote `Match`) de cada membro — o cliente o manda quando termina de carregar —, no máximo
  `GATHER_WAIT_S` = 45 s (quem não chega não prende os outros), conta `MATCH_COUNTDOWN_S` = 5 s e só então admite alguém
  na cidade. O estado sai num atributo do Workspace (`pz_match_start`: `check` enquanto o servidor reservado ainda não
  sabe se é de uma sala, `wait:<prontos>:<membros>:<até>`, `count:…`, `go`, `solo`), com horas do `GetServerTimeNow`.
  Depois do `go`, quem chega atrasado ou volta entra direto. **Uma sala de um** não vem para cá: ela pega a rota do Play
  solo para uma cidade própria, onde o servidor diz `solo`, não segura ninguém e o cliente conta os 5 s sozinho.
- **Todos nascem juntos** (pedido do dono, 2026-12-10): o primeiro corpo de cada membro entra ao lado de **um** ponto de
  nascimento seguro escolhido uma vez para o grupo (`findSpawnPoint`, ≥ 900 u de zumbi, MP-04), em anéis de 48 u (6 por
  anel: dois corpos nunca se sobrepõem), em vez do nascimento seguro de cada um. Só nos 180 s depois do primeiro; quem volta
  depois de cair entra pela regra de sempre (perto de um aliado de pé, §7.1).
- **Fim:** quando a cidade cai (MP-22) a sala **acaba**: todos voltam ao lobby público 3 s depois (`RETURN_S`; teleporte de volta ao place público) com o
  placar da partida (MP-23); quem quer joga de novo criando outra sala. Sem entrada tardia (a sala já largou) — ver §8.

## 6. Capacidade: 4 por sala (o servidor foi medido para 6)

**Lobby: 32 jogadores** (pedido do dono, 2026-12-10: MaxPlayers do place = 32 no Creator Hub, `LOBBY_MAX`). **Atenção:
a cidade de um servidor admite só `MAX_PLAYERS` = 4 corpos de uma vez** (`shared/net/mpConfig.ts`: slots, máscaras e o
snapshot do protocolo): num lobby de 32, os outros esperam no lobby. Uma sala abre com
`ROOM_SEATS = min(ROOM_MAX_SAFE, MAX_PLAYERS)` = **4 lugares** (`server/rooms/roomLogic.ts`; eram 6 enquanto a sala
pedia 8: um 7º e um 8º membro nunca entrariam na cidade da partida).

O desenho de CPU e de rede é de **6 sobreviventes** (`docs/MULTIPLAYER.md` §3.2; `docs/ROADMAP.md` §2 ainda manda medir
6 espalhados). Com 8: o teto de 150 zumbis dá ~19 por jogador, a banda por cliente sobe (interesse por jogador
ajuda), o flow field multi-fonte cresce com as fontes. **Hoje (2026-12-18, pedido do dono):** `ROOM_MAX = ROOM_MAX_SAFE = 4`, então
`ROOM_SEATS` = 4 e a medição com 8 deixou de ser pendência; subir de novo passa pela medição acima (p95 ≤ 6 ms por tick). O **MaxPlayers do place** (Creator Hub →
Game Settings → Places) é **32** (o lobby; uma partida de sala nunca recebe mais que os seus membros) — só o dono muda.

## 7. Segurança e limites (o mesmo rigor do Play solo)

- Remote `Rooms` próprio: só estas formas, nada mais é lido — `create {kind, max, wait}`, `join {id}`, `joinCode {code}`,
  `leave`, `startNow`, `kick {slot}` (o lugar que a vista mostra, nunca um UserId), `list`; passa **primeiro** pelo flood
  do host (§8.2: malformado conta como tal), depois por um balde por jogador (6 de uma vez, 1/s).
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
   **Feito como New game** (`server/rooms/roomMatch.ts` `arrivalLife`): a vida que o membro trazia **acaba** (o save tem
   uma vida só). "A vida do mundo público não é tocada" pediria guardar a vida pública à parte no save e devolvê-la na
   volta — campo novo, versão nova do save, migração e `test:save`: **não feito**, fica para decisão. Até lá a tela de
   criar / entrar deve dizer que a vida atual acaba.
2. **Entrada tardia.** Depois da largada, a sala fecha. **Recomendo fechar** (o servidor de partida não aceita ninguém
   fora da lista), com **reentrada** para quem caiu da conexão. Alternativa: a sala aceita entrada até o dia 3 (como o
   "servidor fechado depois do dia 5" do ROADMAP §1).
3. **O servidor público é só o ponto de encontro (decisão do dono, 2026-12-16, substitui a de 2026-12-10).** Quem entra no
   jogo chega a um servidor público, que **não tem cidade**: ali os sobreviventes se encontram e formam grupos. Na tela
   **Survivor** desse servidor o botão **Rooms** toma o lugar da ação principal e não há Play solo nem Enter the city:
   uma sala de **um** leva à cidade própria no dia desta vida (o caminho do Play solo, MP-13; com a vida caída, a escolha
   da MP-21 é feita lá), uma sala com outros é vida nova no dia 1 para todos (decisão 1). Num servidor de sala ou numa
   cidade própria a tela Survivor mostra só **Enter the city**; num servidor privado e no Studio, Enter the city e Rooms
   (em ferro, ao lado do Home). A placa Rooms e o Restart town saíram do menu inicial; a lista **Servers** continua no
   menu, para achar os amigos. As salas abrem para todos (`features.ts` `rooms: true`). Fica para depois: o servidor
   ainda admite `EnterWorld` no público (os testes de integração usam o público como cidade) e a oferta de cidade nova
   continua no fio, só que o cliente não a mostra no ponto de encontro.
4. **Quanto esperar.** **90 s por padrão**, escolha do anfitrião 30–120 s; sala de amigos e privada podem esperar mais
   (até 5 min) porque o anfitrião convida por fora.
5. **Um segundo place?** **Não** (§2).
6. **8 já?** Sim em 2026-12-10 (`ROOM_MAX = ROOM_MAX_SAFE = 8`); **em 2026-12-18 o dono baixou para 4** (`ROOM_MAX = ROOM_MAX_SAFE = 4`): bem dentro dos 6 sobreviventes para os quais o servidor foi medido, e a medição com 8 (§6) deixou de ser pendência.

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
  lista, formulário, código, sala de espera) e o botão **Rooms** da tela Survivor (decisão 3: a ação principal no ponto de encontro, ao lado do Home num servidor
  privado ou no Studio, nenhum numa partida; `shared/match/matchWire.ts` `roomsFrom` / `cityFrom`).
  `npm run test:rooms-ui`. O `main.client.ts` não mudou (o lobby liga o cliente).
- **A lista é global** (pedido do dono, 2026-12-10): mostra o que o servidor responde a `list` — as salas públicas abertas de **todos** os
  servidores do lobby —, com o cabeçalho "Rooms from every server"; nada na janela assume que a sala é local. O lobby público comporta
  `LOBBY_MAX` = 32 (a janela mostrava "n / 32 in the lobby"; desde a MP-30, 2026-12-18, mostra quantos jogam o jogo inteiro, "46 playing now", e sob a lista "Lobbies 12 · Public rooms 26 · Private 8", com a contagem do lobby de volta onde ninguém soma: Studio, antes da primeira soma); uma sala comporta `ROOM_MAX` = 4.
- **A sala de espera** diz onde todos aparecem ("Everyone starts at the same spot.").
- **Na partida** (MP-34): depois do carregamento, `client/net/matchClient.ts` `arrive` mostra o cartão
  `client/ui/matchStart.ts` (**Waiting for players 2 / 3**, **Starting in 5**) no lugar da tela inicial e entra na cidade
  quando o servidor diz `go`. `npm run test:nav`.
- **Lacunas do fio que a janela contorna sem inventar** (decisão do dono, se quiser fechá-las): não há pedido "Keep waiting" para a
  pergunta "start solo?" (sem resposta o servidor vai solo em `ROOM_SOLO_ASK_S`; a janela oferece só **Start solo** e **Leave room**) nem
  "Try again" depois de uma viagem que falhou (a janela mostra o motivo e deixa **Leave room**); com `askSolo` ligado a janela entende
  `left` como a contagem da pergunta quando maior que zero e, quando zero, conta `ROOM_SOLO_ASK_S` desde que a viu.

## 11. O que só o jogo publicado mostra

O Node roda tudo contra um MemoryStore, um MessagingService e um TeleportService falsos (`npm run test:rooms`). Ao vivo,
numa experiência de teste com MaxPlayers 32 e 2–3 contas em servidores diferentes:

1. A sala criada num lobby aparece na aba Rooms do outro (a lista é global) e o Join funciona entre servidores.
2. No zero, um só `ReserveServerAsync` (linha `[PZ-ROOMS] … reserved` só no servidor que decidiu) e todos chegam ao
   mesmo servidor reservado; no destino, `pz_server_kind` = `room`, a linha `match room` e a cidade no dia 1.
3. Todos nascem lado a lado (a linha `gathering`); cada um com a vida nova (dia 1) e as moedas de antes.
   Antes disso, ninguém vê a tela inicial: o cartão da largada (MP-34), as linhas `countdown` e `match go`; com uma conta
   fechando o jogo no caminho, os outros começam em até 45 s.
4. Um estranho não entra (o Roblox não deixa seguir um amigo para um servidor reservado; se acontecer, o kick com a
   mensagem). Quem cai e volta pelo Join da sala `started` entra de novo, perto de um aliado.
5. O `MessagingService` perde mensagens: a sala ainda larga (o poll a cada 2–5 s).
6. O `TeleportInitFailed` (derrubar a rede no meio) volta como `go failed` e o Try again leva.
7. Quando todos morrem (MP-22) a sala acaba e todos voltam a um lobby público.
