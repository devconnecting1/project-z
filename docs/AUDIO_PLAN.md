# Plano de áudio — trilha e sons que faltam (pedido do dono, 2026-12-10)

Pedido: "desenvolver soundtracks pro jogo: combate, tela inicial e o que fizer sentido, e sons das coisas e interações". Este documento é o **mapa**: o que o jogo toca hoje, o que falta, e a trilha que vamos compor. As regras de som são as **SND-01..09** (a SND-09 é a trilha) (`docs/DESIGN_RULES.md`); o mixer é `client/audio/audio.ts`, a trilha é `client/audio/music.ts`, os eventos são `shared/data/sounds.ts`, os nossos sons saem de `tools/gen-sfx.mjs`.

## 1. O que o jogo toca hoje

- **Música:** só `bgmNight` (cama da noite, biblioteca do Roblox), três batimentos (HP baixo), os três avisos de horda e o aviso do amanhecer. **Dia: sem música, só ambiência** (regra do §1 da bíblia, mantida).
- **Nossos (sintetizados):** UI, coletas, tiros, recarga, impactos, passos, vinhetas, batimento, trovão (6 bancos em `design/audio/banks/`).
- **Biblioteca do Roblox (de terceiros):** zumbis, mordida, chefe, motor, portas, fogo, ambiência (a explosão, o vidro, a dor e as mortes passaram a ser nossos: SND-10).
- **Não existe:** música da tela inicial, do combate, do chefe, da loja, da morte; sons das máquinas (torreta, choque, bateria, baliza...), de cofre/arrombamento, de barricada, dos zumbis especiais, do cachorro e dos pets.

## 2. A trilha (original, sintetizada, sem licença de terceiros)

Estilo: o do jogo, pixel de 8/16 bits com synth escuro (ondas quadrada/triângulo/serra, ruído filtrado, baixo curto), tonalidade **lá menor** (a UI já é lá maior: as duas se encontram). Cada faixa é um **loop sem emenda** (o último compasso entra no primeiro), −16 a −18 LUFS de música, pico ≤ −1 dBTP (SND-03), nunca acima do tiro. Cada uma é **um arquivo próprio** (um banco só de música passaria dos 7 min do Roblox e impediria o fade por faixa); 8 envios em um mês cabem nos 100 (10 sem ID verificado).

| Faixa            | Quando toca                          | Andamento / compasso       | Loop           | Instrumentos e humor                                                                                                                        |
| ---------------- | ------------------------------------ | -------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `musicTitle`     | lobby e menus abertos dele           | 100 bpm, tercinas, lá menor | 76,8 s        | cinematográfica e estéreo: harpa, caixinha de música, cordas, trompas, coral, tambores e sino de torre; guizos à parte, só no Natal         |
| `musicDusk`      | 18:30 até a primeira horda           | 60 bpm                     | 32 s           | pad que sobe + sino; o aviso de que a noite vem                                                                                             |
| `musicNightCalm` | noite sem zumbi a menos de 700 u     | 56 bpm                     | 64 s           | drone grave, ruído filtrado, um motivo de 3 notas que some e volta (substitui a cama da biblioteca)                                         |
| `musicCombat`    | zumbis em alerta perto (≥ 3 na tela) | 128 bpm                    | 45 s           | pulso de baixo em colcheias + percussão de ruído; **adaptativa em duas camadas** (a 2ª, com lead e caixa, entra com ≥ 8 zumbis ou HP < 50%) |
| `musicBoss`      | chefe vivo na área de interesse      | 140 bpm                    | 55 s           | serra grave, intervalo de trítono, batida de quatro; mais pesada que a de combate                                                           |
| `musicDawn`      | amanhecer, 06:00 a 06:30 (uma vez)   | 80 bpm                     | 20 s, sem loop | a mesma melodia da tela inicial em maior: "sobreviveu"                                                                                      |
| `musicDeath`     | morte / espectador sem ninguém       | 50 bpm                     | 12 s, sem loop | descida lenta, depois só o drone                                                                                                            |
| `musicShelter`   | dentro de um prédio, à noite         | a mesma da noite, filtrada | —              | não é arquivo: filtro passa-baixa na faixa atual (menos tensão dentro)                                                                      |

Regras de uso: o dia continua **sem música** (o chefe é a exceção: ele acorda a qualquer hora, então a dele toca de dia também, SND-09); a troca noite → combate → noite é por **fade** de 2,5 s (como `GameMusic`), a combate só volta depois de 6 s sem zumbi em alerta (sem vai-e-vem), o chefe vence o combate, o `musicTitle` termina com fade quando o jogador aperta START. Slider BGM em 0 = mudo (SND-07). Nenhuma Instance nova por troca (SND-06).

## 3. Sons que faltam (nossos, `gen-sfx.mjs`)

- **Máquinas e energia:** torreta (tiro seco de baixo calibre, giro do servo), drone (hélice em loop curto, lançamento), choque (estalo e cadeia), bateria (carga/descarga, "ping" cheia), painel solar (nada, só o clique de ligar), gerador a óleo (motor em loop + partida e engasgo), reator (zumbido grave em loop), baliza (bip periódico), cooker (chiado), lâmpada (clique + zumbido), **sem energia** (queda de tensão).
- **Construção:** colocar (já há `buildPlace`), recusar (há), **consertar**, **desmontar**, golpe e quebra de barricada (madeira/ferro), pregos.
- **Cofres e itens:** abrir baú, **arrombar cofre** (a tumbler: cliques que sobem; o título _Safecracker_ merece), alarme do cofre, depósito, abrir/fechar mochila.
- **Zumbis especiais:** cuspidor (cuspe e impacto de ácido), explosivo (bip do pavio que acelera, já há o "blink"), investida (rosnado + passos pesados), saltador (impulso e queda), o chefe de cada tipo (rugido próprio: centopeia, gigante, ouriço, rafflesia).
- **Mundo:** latido e ganido do cachorro, asas do pombo/águia, chuva e vento em loop, passos por superfície (grama, concreto, madeira, metal), vidro (há), carro/moto freando.
- **Interface e progresso:** conquista, título novo, nível (há), alerta de munição baixa, fome/sede, "todos mortos" (MP-22), contagem de sala (rooms).

## 4. Ordem de trabalho

1. ✅ (2026-12-16) `tools/gen-music.mjs`: o gerador das faixas (tudo em código, determinístico, WAV em `design/audio/banks/music*.wav`, lista em `design/audio/music.json`), na página `docs/audio/preview.html`. Prontas: **`musicCombat`** (128 bpm, 45 s, duas camadas: `musicCombat` + `musicCombatHigh`) e **`musicBoss`** (140 bpm, 54,9 s). ✅ (2026-12-28) **`musicTitle`** e os guizos `musicTitleXmas` (`tools/music/`, a amostra aprovada pelo dono; o estilo cinematográfico dele é a referência para as próximas). Faltam: `musicDusk`, `musicDawn`, `musicDeath`, `musicNightCalm`.
2. ✅ (2026-12-16) As faixas entram no manifest como bancos (`npm run audio:sfx` as lê de `music.json`), sobem pelo mesmo `upload-audio` e pelo job `assets` da `main`, e `GameMusic` liga combate e chefe (SND-09). ✅ (2026-12-28) O lobby ganhou `musicTitle` (`GameMusic.menus`).
3. Os sons que faltam, por grupo (§3), em novos bancos pequenos para não regravar os atuais. ✅ (2026-12-16) O primeiro: o banco `combat` (SND-10) troca os sons genéricos do motor do combate (golpe que acerta, dor, morte, morte do zumbi, vidro, explosão) por sons nossos. Próximos, nesta ordem: golpe e quebra de barricada (madeira/ferro), passos por tipo de chão, alerta de munição baixa.
4. `test:audio`: loudness e pico das faixas, loop contínuo (a emenda sem salto), nunca duas faixas em volume cheio juntas, 10 minutos sem Instance nova.

Nada disso depende de PC: tudo roda na CI e sai no place da `main`.
