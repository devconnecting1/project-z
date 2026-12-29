# Plano de áudio — trilha e sons que faltam (pedido do dono, 2026-12-10)

Pedido: "desenvolver soundtracks pro jogo: combate, tela inicial e o que fizer sentido, e sons das coisas e interações". Este documento é o **mapa**: o que o jogo toca hoje, o que falta, e a trilha que vamos compor. As regras de som são as **SND-01..09** (a SND-09 é a trilha) (`docs/DESIGN_RULES.md`); o mixer é `client/audio/audio.ts`, a trilha é `client/audio/music.ts`, os eventos são `shared/data/sounds.ts`, os nossos sons saem de `tools/gen-sfx.mjs`.

## 1. O que o jogo toca hoje

- **Música:** a nossa trilha (§2: tela inicial, noite, combate, chefe e amanhecer), três batimentos (HP baixo), os três avisos de horda e o aviso do amanhecer; `bgmNight` (biblioteca do Roblox) fica de reserva para a noite. **Dia: só ambiência**, fora o tema do amanhecer.
- **Nossos (sintetizados):** UI, coletas, tiros, recarga, impactos, passos, vinhetas, batimento, trovão (6 bancos em `design/audio/banks/`).
- **Biblioteca do Roblox (de terceiros):** zumbis, mordida, chefe, motor, portas, fogo, ambiência (a explosão, o vidro, a dor e as mortes passaram a ser nossos: SND-10).
- **Não existe:** música da loja, da morte; sons das máquinas (torreta, choque, bateria, baliza...), de cofre/arrombamento, de barricada, dos zumbis especiais, do cachorro e dos pets.

## 2. A trilha (original, sintetizada, sem licença de terceiros)

Estilo: orquestral e cinematográfico, sintetizado em código (cordas, trompas, coral, tambores de guerra, harpa, caixinha de música, flauta, sino), escolhido pelo dono em 2026-12-28 pela amostra da tela inicial, no lugar do 8/16-bit da primeira versão. Tonalidade **lá menor** na maior parte (a UI é lá maior: as duas se encontram); o amanhecer é em dó maior. Cada faixa é um **loop sem emenda** (o último compasso entra no primeiro), −16 LUFS (noite −20, amanhecer −19), pico ≤ −1 dBTP (SND-03), nunca acima do tiro. Cada uma é **um arquivo próprio** (um banco só de música passaria dos 7 min do Roblox e impediria o fade por faixa); os envios contam na cota do mês (100 com ID verificado, 10 sem).

| Faixa            | Quando toca                     | Andamento / compasso        | Loop           | Instrumentos e humor                                                                                                                        |
| ---------------- | ------------------------------- | --------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `musicTitle`     | lobby e menus abertos dele      | 100 bpm, tercinas, lá menor | 76,8 s         | cinematográfica: harpa, caixinha de música, cordas, trompas, coral, tambores e sino de torre; guizos à parte, só no Natal                   |
| `musicDusk`      | 18:30 até a primeira horda      | 60 bpm                      | 32 s           | pad que sobe + sino; o aviso de que a noite vem (não feita)                                                                                 |
| `musicNightCalm` | noite sem luta nem chefe        | 60 bpm, lá menor            | 64 s           | drone grave, vento, harpa ao longe e um chamado de três notas na caixinha                                                                   |
| `musicCombat`    | zumbis em alerta perto (≥ 3)    | 128 bpm, lá menor           | 45 s           | cordas graves em colcheias, baixo e tambores; **duas camadas** (a 2ª, com caixa, cordas, trompas e coral, entra com ≥ 8 zumbis ou HP < 50%) |
| `musicBoss`      | chefe vivo a menos de 1400 u    | 150 bpm, lá menor frígio    | 51,2 s         | cordas em galope, tambores de guerra, trompas no trítono, coral e sino                                                                      |
| `musicDawn`      | quando a noite acaba (uma vez)  | 80 bpm, dó maior            | 72 s           | harpa, cordas quentes, flauta e caixinha de música                                                                                          |
| `musicDawnXmas`  | no lugar do amanhecer, no Natal | 150 bpm, 3 por compasso     | 57,6 s         | valsa: caixinha de música, guizos, trompas, cordas e coral                                                                                  |
| `musicDeath`     | morte / espectador sem ninguém  | 50 bpm                      | 12 s, sem loop | descida lenta, depois só o drone (não feita)                                                                                                |
| `musicShelter`   | dentro de um prédio, à noite    | a mesma da noite, filtrada  | —              | não é arquivo: filtro passa-baixa na faixa atual (não feito)                                                                                |

Regras de uso: o dia continua **sem música**, fora o tema do amanhecer, que toca uma vez (e o do chefe: ele acorda a qualquer hora, então a dele toca de dia também, SND-09); a troca noite → combate → noite é por **fade** de 2,5 s (como `GameMusic`), a combate só volta depois de 6 s sem zumbi em alerta (sem vai-e-vem), o chefe vence o combate, o `musicTitle` termina com fade quando o jogador aperta START. Slider BGM em 0 = mudo (SND-07). Nenhuma Instance nova por troca (SND-06).

## 3. Sons que faltam (nossos, `gen-sfx.mjs`)

- **Máquinas e energia:** torreta (tiro seco de baixo calibre, giro do servo), drone (hélice em loop curto, lançamento), choque (estalo e cadeia), bateria (carga/descarga, "ping" cheia), painel solar (nada, só o clique de ligar), gerador a óleo (motor em loop + partida e engasgo), reator (zumbido grave em loop), baliza (bip periódico), cooker (chiado), lâmpada (clique + zumbido), **sem energia** (queda de tensão).
- **Construção:** colocar (já há `buildPlace`), recusar (há), **consertar**, **desmontar**, golpe e quebra de barricada (madeira/ferro), pregos.
- **Cofres e itens:** abrir baú, **arrombar cofre** (a tumbler: cliques que sobem; o título _Safecracker_ merece), alarme do cofre, depósito, abrir/fechar mochila.
- **Zumbis especiais:** cuspidor (cuspe e impacto de ácido), explosivo (bip do pavio que acelera, já há o "blink"), investida (rosnado + passos pesados), saltador (impulso e queda), o chefe de cada tipo (rugido próprio: centopeia, gigante, ouriço, rafflesia).
- **Mundo:** latido e ganido do cachorro, asas do pombo/águia, chuva e vento em loop, passos por superfície (grama, concreto, madeira, metal), vidro (há), carro/moto freando.
- **Interface e progresso:** conquista, título novo, nível (há), alerta de munição baixa, fome/sede, "todos mortos" (MP-22), contagem de sala (rooms).

## 4. Ordem de trabalho

1. ✅ (2026-12-16) `tools/gen-music.mjs`: o gerador das faixas (tudo em código, determinístico, WAV em `design/audio/banks/music*.wav`, lista em `design/audio/music.json`), na página `docs/audio/preview.html`. Prontas: **`musicCombat`** (duas camadas: `musicCombat` + `musicCombatHigh`) e **`musicBoss`**, refeitas em 2026-12-28 no estilo da tela inicial. ✅ (2026-12-28) **`musicTitle`** e os guizos `musicTitleXmas` (`tools/music/`, a amostra aprovada pelo dono; o estilo cinematográfico dele é a referência para as próximas). ✅ (2026-12-28) **`musicNightCalm`**, **`musicDawn`** e **`musicDawnXmas`**. Faltam: `musicDusk`, `musicDeath`.
2. ✅ (2026-12-16) As faixas entram no manifest como bancos (`npm run audio:sfx` as lê de `music.json`), sobem pelo mesmo `upload-audio` e pelo job `assets` da `main`, e `GameMusic` liga combate e chefe (SND-09). ✅ (2026-12-28) O lobby ganhou `musicTitle` (`GameMusic.menus`).
3. Os sons que faltam, por grupo (§3), em novos bancos pequenos para não regravar os atuais. ✅ (2026-12-16) O primeiro: o banco `combat` (SND-10) troca os sons genéricos do motor do combate (golpe que acerta, dor, morte, morte do zumbi, vidro, explosão) por sons nossos. Próximos, nesta ordem: golpe e quebra de barricada (madeira/ferro), passos por tipo de chão, alerta de munição baixa.
4. `test:audio`: loudness e pico das faixas, loop contínuo (a emenda sem salto), nunca duas faixas em volume cheio juntas, 10 minutos sem Instance nova.

Nada disso depende de PC: tudo roda na CI e sai no place da `main`.
