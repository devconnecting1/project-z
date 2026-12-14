# Salas e partidas por sala (pedido do dono, 2026-12-10)

> **Status: implementação em validação no PR #69 (`fix/mob-07-cleared-square-rubble`); ainda não integrada à `main`.**
> Já existem o contrato de mensagens, coordenador de salas com MemoryStore, ticket validado no servidor reservado, cliente de salas e conexão ao lobby. A CI precisa validar build e testes; o teleporte entre servidores ainda exige ensaio no jogo publicado.
> Depende do que já existe: servidores públicos, a lista Servers e o Play solo em servidor reservado
> (`docs/MULTIPLAYER.md` §4.10, §7.4, §7.5; regras MP-25 e MP-26).

## 1. O pedido, em uma frase

Um **gerenciador de salas**: o jogador cria uma sala (pública, só de amigos ou privada por código) ou entra na de
outro; até **8 jogadores** (com o anfitrião; eram 15 no pedido de 2026-12-10, o dono reduziu para 8 no mesmo dia); uma **contagem regressiva**; no zero, **todos vão juntos para um servidor
novo, onde a cidade é gerada, só com quem estava na sala**. Quem joga solo já faz isso hoje (Play solo).

**Como se chama:** é um **lobby de pré-jogo (_party_)** com **servidor de partida** separado — um servidor reservado. Para implementações novas, a documentação atual da Roblox recomenda gerar um GUID com `HttpService:GenerateGUID(false)` e defini-lo em `TeleportOptions.ReservedServerId`, em vez do fluxo legado `ReserveServerAsync` + `ReservedServerAccessCode`. A sala é o grupo; a partida é o servidor.

## 2. A ideia central: dois tipos de servidor, um place

| Servidor                                 | O que faz                                                                                                           | Como nasce                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **Lobby** (público, o de hoje)           | mostra as salas, deixa criar e entrar, guarda o grupo esperando; **não** gera a cidade de ninguém no meio da espera | o Roblox o cria sozinho                  |
| **Partida** (reservado, `route: "room"`) | gera a cidade (dia 1) e roda a partida só com a sala                                                                | `ReservedServerId` único criado pelo servidor no zero da contagem |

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
- **Amigos:** a sala "só de amigos" aparece na lista de quem é amigo do anfitrião (`Player:IsFriendsWithAsync`, conferido
  **no servidor**; nunca confiar no cliente). Convidar na hora: `SocialService:PromptGameInvite` com o id da sala.

## 4. A contagem regressiva e a largada

1. O anfitrião cria a sala: `startsAt = agora + ROOM_WAIT_S` (**recomendo 90 s**; o anfitrião escolhe 30/60/90/120).
   A hora é absoluta (`os.time()` no servidor que a gravou): todo cliente mostra o mesmo relógio.
2. Enquanto espera: lista dos membros, botão **Start now** (só o anfitrião), **Leave**, **Kick** (só o anfitrião), o
   relógio. A lista e a contagem são globais; a autorização e o número de membros são conferidos no servidor. A sala
   pública não deve iniciar antes do relógio apenas por estar cheia, a menos que o anfitrião aperte **Start now**.
3. **No zero** o coordenador faz uma transição atômica `open → starting` no MemoryStore, gera no servidor um GUID
   (`HttpService:GenerateGUID(false)`) e grava esse `ReservedServerId` na sala. Cada servidor que ainda mantém
   membros da sala consulta o MemoryStore a cada segundo (sem depender de sinal do MessagingService): assim, a perda de
   uma notificação não pode deixar parte do grupo parada no lobby. Como `TeleportAsync` só move jogadores do servidor que o invoca,
   cada servidor de origem teleporta os seus próprios membros usando
   `TeleportOptions.ReservedServerId` e um ticket mínimo `{pz: 1, route: "room", room, trip}`. O GUID, a lista de
   membros autorizados e os dados de coordenação nunca são enviados como autoridade ao cliente. O destino lê o
   registro da sala no MemoryStore antes de aceitar qualquer membro.
4. **Sala vazia ou só o anfitrião no zero:** o anfitrião escolhe (aviso: "só você está na sala: começar solo?"); sem
   resposta em 15 s, vira Play solo (a rota que já existe).
5. **Quem falha no teleporte** volta ao lobby com o motivo e **Try again** enquanto a partida existir (o código fica na sala).

## 5. O servidor de partida

A saída do lobby é automática: o cliente reconhece o `serverKind = "room"` publicado pelo servidor e inicia a partida após o carregamento. O servidor só aceita o corpo depois de validar o jogador contra a lista de membros do MemoryStore.

- Reconhece-se `room` pela identidade do servidor reservado e pelo ticket mínimo, mas o ticket sozinho nunca autoriza
  entrada. O servidor compara o `ReservedServerId`, o estado `starting` e o UserId do jogador com o registro da sala
  no MemoryStore; só membros autorizados recebem um corpo. O GUID não é access code e nunca deve ser usado como
  segredo exposto ao cliente.
- **Cidade nova, dia 1** (semente sorteada no servidor; todos os clientes a leem como hoje, MP-26). Capacidade segura
  inicial = seis sobreviventes; o teto futuro de produto é oito somente depois dos testes de desempenho da §6.
  As regras de sempre: MP-21 (Rebirth/amanhecer), MP-22 (todos mortos → cidade nova), UI-06.
- **Fim:** quando a cidade cai (MP-22) a sala **acaba**: todos voltam ao lobby (teleporte de volta ao place público) com o
  placar da partida (MP-23); quem quer joga de novo criando outra sala. Sem entrada tardia (a sala já largou) — ver §8.

## 6. Capacidade: lobby 32, partida inicial 6, teto futuro 8

O servidor do lobby pode receber até **32 conexões** sem criar 32 corpos de simulação. O motor de cidade continua com
`MAX_PLAYERS = 6` e seu orçamento foi medido para seis sobreviventes (`docs/MULTIPLAYER.md` §3.2). Uma sala deve
limitar a partida a seis no lançamento: `ROOM_MAX = 8` é o teto de produto pedido pelo dono, mas
`ROOM_MAX_SAFE = 6` até `test:server-sim`, `test:replication` e `test:ai` demonstrarem oito participantes dentro
do p95 ≤ 6 ms por tick e do orçamento de banda. O Creator Dashboard pode configurar o lobby com 32; isso não aumenta
`MAX_PLAYERS` nem a capacidade da simulação. Não anuncie salas de oito antes de validar oito no servidor real.

## 7. Segurança e limites (o mesmo rigor do Play solo)

- Remote `Rooms` próprio: só estas formas, nada mais é lido — `create {kind, max, wait}`, `join {id}`, `joinCode {code}`,
  `leave`, `startNow`, `kick {slot}`, `list`; passa **primeiro** pelo flood do host (§8.2), depois por balde por jogador.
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
6. **8 já?** O teto de produto pedido é `ROOM_MAX = 8`, mas o lançamento fica em `ROOM_MAX_SAFE = 6`. Só liberar oito depois de `test:server-sim`, `test:replication` e `test:ai` com oito participantes dentro dos orçamentos da §6.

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
