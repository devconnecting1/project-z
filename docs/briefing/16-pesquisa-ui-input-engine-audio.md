# Pesquisa: UI, Input, APIs do motor e Áudio

Resumo fiel de `docs/research/{ui,input,engine-apis,audio}.md` (lidos por inteiro: 43,6 + 13,2 + 14,5 + 35,0 KB). São auditorias do código contra a doc oficial do Roblox; se divergirem, as fontes vencem. `design/audio-credits.md` não foi lido (só citado pelo `audio.md`). Caminhos abreviados: `skin.ts`, `widgets.ts`, `hud.ts`, `theme.ts`, `nameplate.ts`, `lobby.ts`, `backpack.ts` = `src/client/ui/`; `bootstrap.ts` = `src/client/`; `input.ts`, `renderer.ts` = `src/shared/engine/`; `chatBubbles.ts`, `allyPlate.ts` = `src/client/view/`; `audio.ts`, `gameAudio.ts`, `footstepAudio.ts`, `music.ts` = `src/client/audio/`.

---

## 1. UI (`ui.md`)

Classes: **ERRO** (contra a doc), **OPORTUNIDADE**, **DECISÃO NOSSA**, **CORRETO** (listado para ninguém "consertar"). Premissa corrigida: o jogo **não** usa `UIScale` + espaço fixo; só há 3 `UIScale`, todos de animação (`hud.ts:740`, `nameplate.ts:110`, `widgets.ts:1430`). A escala real é `uiScale()` (`skin.ts:59-62`) + `UDim2.fromScale` (`widgets.ts:144-155`) + `UIAspectRatioConstraint` 1120/630 (`widgets.ts:1305-1306`).

### Alta (7 erros)

- **1.2 `IgnoreGuiInset=true` em UI interativa.** Os 3 `ScreenGui` (`bootstrap.ts:55-61` DisplayOrder 100; `admin/patches.ts:111-117` 140; `admin/adminClient.ts:57-63` 150) não setam `ScreenInsets`; a doc recomenda `CoreUISafeInsets` para UI interativa, e `true` vira `DeviceSafeInsets` (sem reservar a barra superior). A folga é refeita à mão por `topInset()` (`skin.ts:41-50`, cópia em `bootstrap.ts:130-139`, só eixo Y). É a regra UI-02 cumprida por aritmética. Médio.
- **1.3 Um só `ScreenGui` para mundo e UI** (`bootstrap.ts:55-100`). Defaults nunca tocados: `ClipToDeviceSafeArea=true` (mundo recortado) e `SafeAreaCompatibility=FullscreenExtension` (a cor de fundo do `Root` vaza até a borda, os sprites não; a doc manda evitar). Correção: dois `ScreenGui`, mundo com `ScreenInsets=None` + `ClipToDeviceSafeArea=false`, HUD/menus/toque com `CoreUISafeInsets` e `DisplayOrder` maior; elimina `topInset()` (`widgets.ts:1308-1312`). Médio.
- **4.1 `MinTextSize` < 9.** Alerta `error` da doc. `applyTextSize` (`skin.ts:86-90`): `Max=clamp(round(design*uiScale()),6,100)`, `Min=clamp(floor(max*0,5),5,max)` (piso 5, com `TextScaled`). Max/Min: celular 844×390 (uiScale 0,56) `caption`12 7/5, `label`14 8/5, `body`16 9/5; 720p (1,09) 13/6, 15/7, 17/8; tablet 1180×820 (1,05) igual; PC 1080p (1,66) 20/10, 23/11, 27/13. No celular o **máximo** já fica <9. Agravantes: `COUNT_TEXT`=10 (`allyPlate.ts:34`), `HANDLE_TEXT`=11 (`nameplate.ts:24`), `px()` com piso 1 (`nameplate.ts:157`). Baixo para o piso, médio para a consequência.
- **4.2 `TextScaled` desliga `PreferredTextSize`** (doc: texto `TextScaled` não é escalado pela preferência). `scaleText()` (`skin.ts:93-100`) liga `TextScaled` + `UITextSizeConstraint` em todo o kit; as exceções com `TextSize` direto (`controls.ts:236`, `lobby.ts:403`, `nameplate.ts:169-171`, `allyPlate.ts:147`, `chatBubbles.ts:348`) também não reagem. Paliativo médio: ler `GuiService.PreferredTextSize` em `applyTextSize` e escutá-lo ao lado de `skin.ts:164-168`; estrutural alto (2.3).
- **6.1 `PreferredTransparency` ignorado.** Presets `theme.ts:100-118`: overlay 0,2; hud 0,15; nameplate 0,25; touchIdle 0,85; fireIdle 0,45. Baixo: `skin.ts` já tem registros (`textConstraints`, `strokeWidths`, `skinLayers`) e `refreshAll()`.
- **6.2 `ReducedMotionEnabled` ignorado.** Doc: `Time=0` ou fade de `GroupTransparency` em `CanvasGroup`. Tweens em `tween()` (`widgets.ts:197-201`), modal (`widgets.ts:1430-1433`), banner (`hud.ts:1040`), level-up (`nameplate.ts:215`), fades (`skin.ts:179+,394`), toasts (`widgets.ts:1598-1659`). Baixo: zerar `Time` em `tween()`/`tweenTo()`.
- **6.4 Contraste.** A doc da Roblox não fixa número; os limiares são WCAG adotados por nós (4,5:1 texto; 3:1 texto grande ≥18,66 px negrito/≥24 px; 3:1 não-texto). De `themeTokens.ts:37-85`: foreground/bg 18,74; /secondary 6,26; mutedForeground/bg 5,59; chart3 5,24; destructive 5,06; chart2 4,64 (OK); chart1 4,49 limítrofe; **foreground/primary (botão principal) 4,18**, **accentForeground/accent 3,35**, **chart4 3,20**, **border/panel 1,68** falham; chart5 3,39 só como texto grande. `theme.ts:30` compensa o accent com "SemiBold ≥14", que não é "texto grande" e rende 8 px no celular. Os valores reais com skin são piores (5.3). Alta para primary/accent, média para chart4/border; via tweakcn (UI-01). Médio.

### Média

- **1.4** Medir por `screen.AbsoluteSize`, não `Camera.ViewportSize` (`skin.ts:52-62`, `bootstrap.ts:186-208`); depois de 1.2/1.3 a subtração manual vira erro duplo.
- **1.5** `topInset()` duplicado; `1120`/`630` literais em `bootstrap.ts`, `onboarding/gameOver.ts:76`, `pauseMenu.ts:58,145`, `shop.ts:59`, `settings.ts:36` (`DESIGN_W/H` em `skin.ts:32-33`); dois observadores de `ViewportSize` (`skin.ts:157-168`, `bootstrap.ts:186-213`).
- **1.6** `GuiService.ViewportDisplaySize` (Small/Medium/Large) e Style Queries (`@ViewportDisplaySizeSmall`, `@PreferredInputTouch`): 0 usos; hoje `short/414` (`input.ts:229`) e `screenShape()` (`input.ts:205`), que não separa tablet de TV 4K.
- **2.3** `TextScaled` onde a doc recomenda `AutomaticSize` (`skin.ts:92-100`, `widgets.ts:362-372,683-693`). Alto.
- **5.2 (ERRO leve)** Os `UIScale` de tween (banner 1,2→1; modal 0,95→1, 0,15–0,35 s) mexem no tamanho mas o `SliceScale` fica em `skinPx()`: a moldura 9-slice (`Pixelated`) treme em toda abertura de tela. Fix: `CanvasGroup`/`GroupTransparency` ou escalas múltiplas de `1/skinPx()`. Baixo.
- **6.5 (ERRO)** Significado só por cor: LEG-02 (vermelho = sangue do jogador, verde = de zumbi, roxo = veneno...) e `GAME.rare` #8a2be2 / `GAME.success` #2e8b57 (`theme.ts:122-150`); a doc cita >5% com daltonismo e pede símbolo junto da cor. Médio.
- **6.6** `CanvasGroup` (0 usos) resolveria fades por elemento, taxas diferentes e o stroke que não segue `TextTransparency` (`skin.ts:177-200`); caminho para 5.2 e 6.2. Médio.
- **4.4 `TextFits`** para decidir truncar ou crescer se 4.1 for corrigido. Baixo.

### Baixa

3.2 documentar a dependência de `ZIndexBehavior.Sibling` (`label.ZIndex=-10+i`, `skin.ts:334`; camadas 80/90/100, `bootstrap.ts:84-100`; sprites 1..N, `renderer.ts:341`; em `Global` todo painel ficaria liso). 3.3 faixas de ZIndex nomeadas (hoje literais: backpack 200, pauseMenu 250, tutorial 260, popup/lobby 300, logo 500, toast 1000-1004). 4.4 `MaxVisibleGraphemes` no coach/tutorial. 5.3 `ImageColor3=tint` sobre texels cinza multiplica (`skin.ts:343`) e contradiz a regra de `theme.ts:11-14`: técnica certa para relevo, falta corrigir o comentário e registrar a exceção em UI-01. 5.4 sem `UISizeConstraint.MinSize` nos painéis skinados, com `uiScale()` indo a 0,35 (`skin.ts:61`) o 9-slice pode colapsar.

### Corretos (sem ação)

1.1 escala por `Scale` + letterbox. 2.1/2.2 balões/nameplates seguem a doc (`AutomaticSize.XY` + `fromOffset(0,0)` + `TextWrapped` + `UISizeConstraint.MaxSize`, `chatBubbles.ts:300-352`; os 8 usos evitam realimentação; `onLayoutChange`, `skin.ts:171-175`, refaz offsets mas não escuta `PreferredTextSize`). 3.1 `Sibling` explícito nos 3 `ScreenGui`. 4.3 `RichText` padrão false; só 2 `rich:true` estáticos; craft escapado (`backpack.ts:225-231`); chat sem rich (`chatBubbles.ts:329-330`): nenhum texto de jogador chega a `RichText`. 4.5 `new Font` cacheado (BuilderSans/BuilderMono), `UIStroke` `Contextual`, `Thickness` nunca tweenada por frame. 5.1 `SliceScale=skinPx()/SKIN_UNIT` (4; slices `[12,12,20,20]` botões, `[20,20,28,28]` painéis, `[8,8,16,16]` faixas, `[16,16,24,24]` foco; `skinAssets.ts:12-57`; `ScaleType.Slice`, `Pixelated`). 6.7 `MIN_TOUCH_PX=44` (`input.ts:175`, fit pass 226-341) e toque em pixels de tela (`hud.ts:82-91`); o "9×9 mm" (~58 px) **não foi achado** na creator-docs: é WCAG, medir antes. 6.8 `disableCoreGui` (`bootstrap.ts:29-40`): nós somos os controles dos cantos.

### Avaliado e descartado

`UIScale` global; `ZIndexBehavior.Global`; `TextTruncate` isolado (só troca ilegível por cortado); spritesheet/`TileSize` (incompatível com `Slice`); `UIGridLayout`; `UIAspectRatioConstraint` nos ícones; Input Action System (é de input); `TextStrokeTransparency` (o restante, `allyPlate.ts:124-125`, é sobre o mundo).

---

## 2. Input (`input.md`)

A doc geral agora empurra o **Input Action System** + `UserInputService.PreferredInput`; o projeto não usa nenhum dos dois.

- **#1 Só `UserInputService`** (`bootstrap.ts:19`, handlers 412-498); `ContextActionService` ausente. Correto: stick/pad são geometria própria (`computeTouchLayout`, `input.ts:226-341`), dois dedos, dead-zone, grace de mira (`bootstrap.ts:277-333`). Lacuna: prioridade/sink (`BindActionAtPriority`, `UnbindAction`). Baixa.
- **#2-A (ok)** Um dedo por lado (`onMoveSide`, `input.ts:344-346`; `Map<InputObject,"move"|"aim">`, `bootstrap.ts:600-658`).
- **#2-B (Média)** Toque detectado de dois jeitos: `TouchEnabled && !MouseEnabled` (`bootstrap.ts:106`) x só `TouchEnabled` (`hud.ts:265-266`); em híbridos o HUD mostra controles de toque com `aimMode` em `"mouse"`.
- **#3-A (ok)** `GuiNavigationEnabled` (`bootstrap.ts:44`), `SelectedObject` com anel próprio (`widgets.ts:91-117`), `focusFirstMenuControl` (`bootstrap.ts:361-374`).
- **#3-B (Baixa)** `BindActivate` existe e **não** é deprecado (o deprecado é `BindActionToInputTypes`); sem uso aqui.
- **#3-C (Média, a confirmar)** `menuHasFocus()` (`bootstrap.ts:350-353`) só vale no gamepad (454-456); teclado (423-451) e mouse (413-422) dependem só de `gameProcessedEvent`. Não se viu se outro arquivo filtra por fase. Fix uniforme: `BindActionAtPriority`.
- **#3-D (Baixa)** Dica troca "E" por "X" no gamepad (`hud.ts:1107-1136`): selo de texto próprio, sem glifo; coerente com a arte.
- **#4 (Média)** `MouseBehavior`/`MouseIconEnabled`/`MouseIcon`: 0 usos; mira por `GetMouseLocation()` (`bootstrap.ts:323-333`). `MouseBehavior.Default` é o certo para cursor absoluto. Lacuna: o mouse mira com a seta do SO, o toque tem `aimCursor` próprio (`hud.ts:979-992`).
- **#5 (Média)** `PreferredInput` trocaria 4 checagens (`bootstrap.ts:106,454/485/495`, `hud.ts:265`, `widgets.ts:111`) e resolveria #2-B. `TouchInputService`: sem evidência de existir na doc atual.

---

## 3. APIs do motor (`engine-apis.md`)

**Achado de fundo:** módulos de `shared/{engine,game,sim,net}` rodam em Luau e, nos testes, em JS sob Node com globals declarados à mão em 10 `tools/test-*.mjs`. API nova em módulo puro exige shim nos 10; isso explica vários "não usamos".

- **`debug.traceback` (Média-alta):** 41 `pcall` guardam só a mensagem (`main.server.ts:254,293`, `adminServer.ts:202,465,497`, `mpHost.ts:391`, `adminClient.ts:341`); em save/`UpdateAsync` usar `xpcall(fn, debug.traceback)`.
- **`debug.profilebegin/end` (Média):** `sim.sample` (`mpHost.ts:396-398`) é média agregada; rótulos `"sim.players"`/`"sim.horde"` em `simulation.ts:205-217` repartem o custo no Microprofiler.
- **Baixa:** `table.freeze` nos registros de `shared/data/` (`weapons.ts:19`...; shim = `Object.freeze`; defensivo); `task.cancel` em `nameplate.ts:204-217` (hoje `pulseGen`); `buffer.fill` em `codec.ts:233-239` (muito baixa).
- **Descartados:** `DateTime` (o "day" de `credits`, `main.server.ts:192,199`, é `dt` acumulado); `buffer.readbits/writebits` (campos alinhados a byte, `codec.ts:154-168`); `string.pack` (regressão frente a `buffer.*`); `Vector2/3` nativos (`vec2.ts` usa `out` mutável; quebraria `test-ai`/`test-sim`/`test-server-sim`); **`Random`** (`rng.ts` usa `math.random` global que os harnesses trocam por mulberry32, `test-sim.mjs:285`, `test-ai.mjs:28,43-45`, `test-server-sim.mjs:55-58,97`; `Random.new` quebraria o `--seed`); `CollectionService` (mundo é dado puro); `task.desynchronize`, `debug.info` (sem caso); `table.clone/create/move` (sem shim, sem hot-path; `FlowField`, `physics.ts:316-327`). `table.sort` evitado de propósito (instável, `world.ts:1858`).
- **Já certo:** `os.clock` (módulos puros não o usam), `task.*`, `buffer` como espinha do protocolo (`net/codec.ts`), `Rect` (`skin.ts:342`), `NumberSequence` (`renderer.ts:801-810`, `hud.ts:774`), atributos `pz_tick_avg_ms`, `pz_tick_p95_ms`, `pz_sim_players`, `pz_dropped_ticks` (`mpHost.ts:401-405`) e `ADMIN_ATTRIBUTE`. Nenhuma depreciação em uso (`wait/spawn/delay`, `ypcall`, `tick`, `table.foreach*`).

---

## 4. Áudio (`audio.md`)

Dois vereditos: **não migrar** para `AudioPlayer`/`AudioEmitter`/`Wire`; a espacialização por peça invisível é o padrão da casa para 2D, **mas está invertida**.

- **#1 Não migrar.** A doc diz "discouraged", não "deprecated" (API nova fora do beta em 10/09/2024; a antiga "will remain active"). Razões: a nova também é 3D (o "2D audio" é mono, centrado, sem distância); instâncias ~54 (30 `Sound` + 20 `Attachment` + 1 `Part` + 3 `SoundGroup`) → ~109 (30 `AudioPlayer` + 20 `AudioEmitter` + `AudioListener` + 3 `AudioFader` + `AudioDeviceOutput` + ~54 `Wire`), com custo por frame do emissor ocioso; `SoundGroup` sem análogo (staff) e a voz troca de barramento por trigger (`audio.ts:364`); perderíamos `AmbientReverb`, `SetListener`/`ListenerType`, `PlayLocalSound` e o `SoundGroup.Volume` dos sliders (`audio.ts:448-452`); simulação acústica depende de geometria 3D (120→30 fps com 7 emissores). Esforço alto (`audio.ts:192-478`). **Reabrir se:** `Sound` virar Deprecated; voice chat (`VoiceChatService.UseAudioApi`); pan por voz mais preciso (fases 0-4 no doc; a 4, com `AudioChannelMixer`, é nosso código por frame, não verificada em Studio).
- **#2-A (ok)** `Attachment` por voz + `SetListener` é o workaround documentado (`audio.ts:21-35,226-244`).
- **#2-B (Média-Alta, o único defeito audível)** Ouvinte fixo na origem, voz posta relativa à câmera no trigger (`audio.ts:368-374`): o som anda com a câmera. `MOVE_SPEED=7` px/frame a 30 fps (`constants.ts:19`) × `SPEED_SCALE=30` (`sim/types.ts:16`) = 210 u/s; num `bossRoar` de 2,12 s a câmera anda ~445 u ≈ 28 dos 100 studs. Idem `explosion` 2,59 s, `zombieAlert` 2,26 s, `zombieGrowl` 1,83 s, `stingerWave*` 3,71 s. Fix (baixo): `setListener` (`audio.ts:299-302`) chama por frame `SoundService.SetListener(Enum.ListenerType.CFrame, new CFrame(x*STUDS_PER_UNIT,0,y*STUDS_PER_UNIT))`, `play()` grava posição absoluta, some a chamada única de `audio.ts:242`.
- **#2-C (Média, 1 linha)** `SoundService.DopplerScale` (padrão 1) = 0 em `start()` (`audio.ts:208-249`); com o ouvinte a 210 u/s evita desvio de tom.
- **#3 `RollOffMode`** (`Inverse`, `Linear`, `LinearSquare`, `InverseTapered`). **A:** `STUDS_PER_UNIT=0,0625` (`audio.ts:50`); min 140 u = 8,75 studs, max 1600 u = 100 studs; borda da tela ≈33,3 studs. `Linear`: 1,00 até 8,75; 0,73 (−2,7 dB) na borda; 0,37 (−8,8 dB) uma tela fora; 0 a 100; `Inverse` daria 0,26 (−11,6 dB). Mesma reta da curva manual das planas (`audio.ts:354`). **B (Média):** `Linear` fixo (`audio.ts:261`) e passos com atenuação dupla (`footstepAudio.ts:50-54`: a 500 u = 0,588 × 0,753 = 0,44); propor `rangeNear?`/`range?` em `SoundDef` (`sounds.ts:22-50`), lidos em `play()`, passos `range:900, rangeNear:220`. **C (Baixa, após ouvir):** `LinearSquare` (0,53 na borda) só para `zombieGrowl`.
- **#4 Vozes.** Sem limite publicado; benchmark da comunidade (i5-12500H): 1–400 `Sound` normal, 401–450 dessincroniza, >500 corta. Nós: 20 espaciais + 10 planas (`audio.ts:58-60`) + 6 slots de track = **36**, `MAX_SHOTS_PER_FRAME=2` (`gameAudio.ts:26`): <10% do 1º degrau, folga até ~32 espaciais. Reaproveitar `Sound` é o certo (custo é do objeto existir). Preload correto (`audio.ts:272-290`, `Sound` temporário parenteado, ~20 ids, Baixa). `AudioTrack.update` escreve `Volume` por frame nos 6 slots (`audio.ts:164-182`): guardar o último valor (Baixa).
- **#5 Efeitos: sim, com `SoundEffect` legado.** **A (Média, maior retorno por linha):** `SoundService.AmbientReverb = Room/StoneRoom/Hallway` dentro de construção, `NoReverb` fora (`setAmbience(inside)`). **B (Baixa):** `EqualizerSoundEffect` no grupo `sfx` (`audio.ts:217-224`; `LowGain` <400 Hz, `MidGain` 400–4000, `HighGain` >4000, −80 a +10 dB), `HighGain` −6…−12 dB para chuva/abafado; compressor **não** (achata pistola x explosão; volumes base com teto 0,50–0,55). Simulação acústica descartada.
- **#6 Licenciamento.** **A:** a regra "só biblioteca oficial" (`rbxasset://sounds/*`, criador Roblox id 1, ProSoundEffects, APMOfficial, `IsPublicDomain` via `GetProductInfo`) está certa; nenhuma mudança. Doc de import: direitos próprios, moderação, <20 MB, <7 min, ≤48 kHz, mp3/ogg/wav/flac, cota 2.000/30 dias com identidade e 100 sem; privacidade de asset vale para áudio que você sobe. **B (Média):** `id:""` é silêncio legítimo (`sounds.ts:626-628`), mas `rbxassetid://` moderado consome voz e não soa (~50 ms, `audio.ts:463-467`); fix ~10 linhas: ler `IsLoaded` após `PreloadAsync`, `Set` de ids falhos, `play()` os trata como slot vazio, `warn` em Studio. **C (Baixa):** pendências de escuta de `audio-credits.md`; `AudioPlayer:GetWaveformAsync` é o único ganho da API nova, sem justificar migração.

Resumo: Média-Alta #2-B; Média #2-C, #3-B, #5-A, #6-B; Baixa #3-C, #4, #5-B; informativos #1, #2-A, #3-A, #6-A.

**Avaliado e descartado:** migração; `AudioFader` no lugar de `SoundGroup` (só `Volume`/`Bypass`); `AudioChannelMixer` para pan (fase 4); `AcousticSimulationEnabled`; `CompressorSoundEffect`; `DistanceFactor`/`RolloffScale`; `InverseTapered` (passos virariam saltos de volume); `Sound.PlayOnRemove` (pool nunca destrói); `RespectFilteringEnabled=false` (contraria `MULTIPLAYER.md` §11.2).

---

## Como isso se conecta

- **Shims e testes:** a restrição de Node do `engine-apis.md` vale para todo achado que adote API do motor; as suítes citadas na CLAUDE.md (`contrast`, `settings`, `hud`, `nav`, `menus`, `audio`, `footsteps`, `pool`) são onde provar cada correção. [inferência]
- **Acessibilidade x UI-01:** cor e fonte só saem do tema (`design/tweakcn-theme.json` → `npm run theme`), então o contraste (6.4) se corrige no tema. A CLAUDE.md cita "Reduzir Movimento" na suíte `awareness`; [inferência] já existe opção própria, e `ReducedMotionEnabled` seria o valor padrão dela.
- **UI x input:** 1.2/1.3/1.4 e input #2-B/#5 tocam o mesmo `bootstrap.ts` (`resize()`, `topInset()`, detecção de dispositivo); `PreferredInput` e `ViewportDisplaySize` são a mesma decisão "classe de dispositivo". [inferência]
- **Input #3-C x UI-06:** nenhum menu pausa (suíte `menus`: com o Bag aberto o mundo segue); [inferência] a checagem não pode virar "menu bloqueia o jogo", só impedir vazamento acidental de teclado/mouse.
- **Áudio x pipeline de assets:** #6-A foi escrito para "só biblioteca oficial"; a CLAUDE.md descreve bancos **sintetizados por nós** (`npm run audio:sfx`), subidos pelo job `assets` com SND-01 (sem id toca a biblioteca). [inferência] esses uploads caem na parte de moderação/cota/privacidade do doc, e o #6-B (id que não carrega) vira o caso "banco recusado/pending".
- **Fila:** a CLAUDE.md manda ler `docs/ROADMAP.md` e tirar o item pronto no mesmo PR; [inferência] conferir lá o que já está na fila antes de abrir qualquer um destes.

## Recomendações

1. **Um PR "preferências do jogador" (ui 6.1, 6.2, 4.2 paliativo)** em `tween()`/`tweenTo()`, `applyTextSize`, `refreshAll()` e listeners de `skin.ts:164-168`. Por quê: 3 dos 7 erros altos, baixo esforço, mesmo arquivo. [inferência]
2. **Tratar o piso de texto como problema de tamanho (4.1 + 4.4):** piso 9 + `TextFits` (truncar ou crescer) juntos. Por quê: no celular o **máximo** já é 7–9 px, então mexer só no mínimo não resolve. [inferência]
3. **Refatorar a camada de tela de uma vez (1.2 + 1.3 + 1.4 + 1.5):** dois `ScreenGui`, `AbsoluteSize`, um `topInset()`/`DESIGN_W/H`, um observador. Por quê: a subtração manual vira erro duplo se só metade for feita; Node não vê notch, então CI (`hud`/`lobby`/`pool`) + Studio. [inferência]
4. **Contraste no tema, preso em teste (6.4, 5.3):** botão principal e `accent` primeiro; corrigir `theme.ts:11-14`; medir a cor **renderizada**. Por quê: os valores reais são piores que a tabela. [inferência]
5. **Áudio em ordem: #2-B + #2-C juntos, depois #3-B e #6-B.** Por quê: mover o ouvinte a 210 u/s sem zerar o Doppler cria o desvio de tom que o #2-C previne; #2-B é o único defeito audível; confirmar com `audio`/`footsteps` e uma sessão de escuta. [inferência]
6. **Manter "não migrar" no áudio e registrar os 3 gatilhos** onde o time os veja. Por quê: custo/ganho já medido; evita reabrir a discussão. [inferência]
7. **Observabilidade do servidor:** `xpcall(..., debug.traceback)` em `main.server.ts:254` e `adminServer.ts:202`, rótulos `profilebegin` em `simulation.ts`. Por quê: save é onde erro sem stack mais dói; confirmar se os harnesses carregam esses arquivos (shim). [inferência]
8. **Input: teste antes de mudar (#3-C) e detecção única de toque (#2-B/#5).** Um teste em `nav`/`menus` mostra se há vazamento, respeitando UI-06; a doc admite que não viu filtro de fase. [inferência]
9. **Levar ao dono duas decisões de produto:** LEG-02 (sangue vermelho x verde, ui 6.5) e a mira do mouse (input #4). Por quê: pedem mudar a bíblia/arte; `validate:world` não cobre. [inferência]
10. **Registrar as exceções certas** (`Scale` em vez de `UIScale`, skin dependente de `Sibling`, texels cinza, só `UserInputService`) em comentário/`DESIGN_RULES.md`. Por quê: os docs as marcam CORRETO justamente para evitar regressão. [inferência]
