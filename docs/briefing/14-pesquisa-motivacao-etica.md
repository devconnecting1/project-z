# 14 — Pesquisa: motivação, dopamina e ética de design (resumo)

**Fonte:** `docs/research/MOTIVATION_AND_ETHICS.md` (1.053 linhas, 108 KB; lido inteiro, referências só listadas). Pedido do dono em 2026-09-24, base `21aab2a`. Pergunta: por que o jogador volta e como fazer isso sem explorá-lo. Não é parecer jurídico. **Nada foi implementado**: as regras BEM são proposta ao dono. A fonte vence em divergência.

**Rótulos:** [forte] meta-análise, replicação ou telemetria grande · [misto] correlacional, pequeno, contestado ou transposto de outro contexto (animais, cassino, sala de aula) · [fraco] folclore · [norma] lei, regulador ou política do Roblox (regra, não evidência) · [repo] fato do nosso código · [inferência] aposta de design. Esforço: S ≤ 1 agente-dia, M 2–4, L 5–8, XL > 8.

## 1. Em uma página

- Dopamina é **aprendizagem e "querer"**, não prazer [forte]; querer sem gostar é a assinatura da compulsão [misto].
- **Qualidade, não horas:** competência, autonomia e vínculo prevêem diversão e volta [forte]; horas quase não mexem no bem-estar [forte]; jogar por pressão (extrínseca) anda com bem-estar pior [misto].
- **O dano se concentra** em acaso pago (loot box) [misto a forte na associação; misto na causa], pressão (FOMO, sequência que pune, urgência falsa) [misto] e necessidades frustradas [misto]. Transtorno de jogo existe (CID-11, 6C51) [norma], em ~2% ou menos [misto].
- **O Last Town já evita a maior parte por regra** [repo]: moedas só jogando, pacotes fixos, nada por Robux, sem anúncio, nenhum menu pausa (MON-01..05, UI-06).
- **Falta** [inferência]: (1) novato pode cair no dia 20; (2) a noite acaba sem fechar o ciclo; (3) não há retenção, e ela deve nascer sem sequência nem punição; (4) a tremida da câmera e dos sólidos ignora o Reduzir Movimento [repo]; (5) nenhuma regra escrita contra pressão de compra para quando o Robux chegar; (6) cidade persistente (gap P1-1) não pode apodrecer offline; (7) o público é 9–17 anos (Moderate é acessível à conta Select) [norma].

## 2. Conclusões científicas

**Dopamina e recompensa**
- **Erro de predição** (Schultz 1997) [forte]: dispara quando é melhor que o esperado; o previsível deixa de ensinar. Interesse vem de **coisas novas a prever**, não de prêmio sorteado [inferência].
- **Querer × gostar** (Berridge & Kringelbach 2015) [forte em animais; misto em humanos]; sensibilização de incentivo (Berridge & Robinson 2016) [forte em drogas; misto em comportamentos]. **Tempo e sessões medem o querer; só a opinião e a volta espontânea medem o gostar** [inferência].
- **Incerteza:** ativação máxima a 50% (Fiorillo 2003) [forte como observação; misto na interpretação]; quase-acerto e "perda disfarçada de ganho" (Clark 2009; Dixon 2010) [misto: aposta com dinheiro]. Legítima quando **do jogo** (horda, zumbi que desconfia); ilegítima quando vendida ou fabricada [inferência].
- **Curiosidade** = lacuna de informação (Loewenstein 1994; Gruber 2014) [misto]: mostrar o que existe, deixar descobrir o que tem dentro (MP-22, ART-07, EDI-03 já fazem [repo]).
- **Mitos:** "dopamina = prazer", "jogo = droga" (Koepp 1998 pagava dinheiro por fase), "detox", Zeigarnik, Bartle, Octalysis [fraco]. "Tempo de tela faz mal": refutado (Orben 2019, ≤ 0,4%; Vuorre 2022, 38.935 jogadores) [forte]. Recompensa variável: forte em animais; em jogo o dano aparece quando o acaso **custa dinheiro**. Aversão à perda é disputada (λ ≈ 1,96 × "não robusto"); flow constante não é o ótimo (Baumann 2016); "mais juice" nem sempre (Kao 2020); tutorial só ajudou o jogo complexo (Andersen 2012, 45 mil) [misto]. Vício em jogo: ~2% (Stevens 2021), 0,3–1% estrito [misto].
- **Três princípios** [inferência]: ensine, não sorteie; meça o gostar, não só o querer; incerteza honesta (tensão do mundo, nunca de sorteio pago, quase-acerto fabricado ou festa sobre perda).

**Motivação e desenho**
- **SDT** (Ryan 2006; Przybylski 2010) [forte]; necessidade frustrada liga a uso problemático e paixão obsessiva (Mills 2018; Przybylski 2009) [misto]. **Vuorre 2022:** horas sem efeito causal relevante, motivação intrínseca +, extrínseca − [forte no tempo; misto na motivação]; **valor percebido** prevê bem-estar (Ballou 2025) [misto]. Meta: "jogador que volta porque vale a pena", não "mais minutos".
- **Desafio** um pouco acima da habilidade (Abuhamdeh 2012) [forte que importa; misto na curva]; demanda que oscila vence a constante (Baumann 2016); ajuste dinâmico só se não parece trapaça (Hunicke 2005); diretor do Left 4 Dead (Booth 2009) [misto]. O `director.ts` segue o modelo [repo].
- **Falha com sentido** (Juul 2013; Carter 2013, DayZ) [misto]. Nosso modelo dá consequência sem apagar investimento; falta a morte **ensinar**.
- **Feedback informativo × recompensa esperada:** 128 experimentos, tangível e esperada corrói a motivação intrínseca (d ≈ −0,28 a −0,40), verbal informativo aumenta (Deci 1999) [forte]; pontos e placar sem ganho intrínseco (Mekler 2017), badges aumentam atividade (Hamari 2017) [misto]. Conquista tem de **dizer algo**; contador de repetição vira moeda extrínseca.
- **Social:** cooperação e interdependência dão vínculo, diversão e confiança (Depping & Mandryk 2017; Greitemeyer 2014) [misto].
- **Gradiente de meta** (Kivetz 2006) [forte]; progresso dotado, 34% × 19% (Nunes & Drèze 2006) [misto]. Usar progresso **verdadeiro**, nunca barra pré-cheia falsa.
- **Retomar o inacabado** (Ovsiankina) [misto]; Zeigarnik, memória nula [forte] (Ghibellini 2025). Gancho aberto é pressão: o jogo **fecha o ciclo** no amanhecer.
- **Sequências** (Silverman & Barasch 2023, 7 estudos) [misto]: sequência quebrada derruba o que vem depois; quem falha joga menos, quem mantém joga por obrigação.
- **Pico-fim** (Alaybek 2022, 174 amostras, r = 0,58) [forte]: terminar ao amanhecer de noite vencida é o melhor fim; derrubado no meio da onda, o pior [inferência].
- **Juice** informa, na medida do evento [misto]; **onboarding** no contexto, e objetivos que observam o mundo são o modelo certo para jogo complexo [forte no estudo; misto na generalização].

**Dano e normas**
- **Transtorno de jogo:** CID-11 6C51 (2022), "only a small proportion"; DSM-5 só Seção III [norma]. Consenso: existe, é raro, o jogo típico não é o problema. Risco que o design agrava: frustração, motivação extrínseca, monetização opaca ou que manipula dificuldade (patentes, King 2019) [misto].
- **Loot boxes:** 7.422 jogadores (Zendle & Cairns 2018); meta-síntese 12 de 13 estudos, r = 0,27 com azar e 0,40 com videogame problemático (Spicer 2022) [forte na associação]; adolescentes 16–18 igual [misto]; causa: dois estudos de 6 meses [misto].
- **Dark patterns:** Zagal 2013; crítica de que depende do contexto (Deterding 2020), por isso julgamos no nosso (menores, mundo compartilhado, moeda só jogando); 1.104 jogadores, 35 técnicas injustas (Petrovskaya & Zendle 2022) [misto]; Epic pagou US$ 245 mi à FTC (botões confusos) e US$ 275 mi (COPPA) [norma].
- **Menores:** menos letramento comercial [norma]; "dois sistemas" é heurística (Steinberg 2010; Meisel 2019) [misto]; ICO: sem dados de crianças para prolongar uso, opções neutras, pausa sem perda [norma].
- **Régua externa** (não se aplica direto ao Roblox) [norma]: **Brasil** ECA Digital (Lei 15.211/2025, vigor 17/03/2026; fonte secundária) proíbe caixa de recompensa em jogo dirigido a menores **ou de acesso provável por eles**, multa até 10% do faturamento ou R$ 50 mi; Bélgica proíbe (mal aplicada), Holanda anulou multa à EA, Reino Unido só princípios, Austrália classifica desde 2024; **PEGI jun/2026:** item aleatório pago 16, oferta com prazo ou estoque 12, premiar voltar 7, **punir** quem não volta 12; UE (CPC, DSA art. 28): sequências e push desligados por padrão para menores.
- **Roblox** [norma, lido em 2026-09-24]: aleatório pago (Robux ou moeda comprável) exige probabilidades, declaração e `ArePaidRandomItemsRestricted`; sem Robux nem moeda comprável, dispensa. Monetização "never misled, confused, or pressured": sem estoque falso, sem contagem imprecisa, "View Item" em vez de "GET IT NOW". Notificação só 13+, com aceite, ≤ 1/dia, sem falsa pressão. Contas Kids 5–8, Select 9–15, 16+; Moderate cabe à Select, logo **projetar para 9–17** [inferência]. Controle dos pais gera saídas forçadas; a plataforma sugere recompensa de anúncio "after a loss" e por login consecutivo: **não seguimos**.

## 3. O que isso vira no Last Town

**Norte:** sucesso é o jogador que **volta porque vale a pena** (D7, avaliação, necessidades satisfeitas) [inferência]. Teste de cinco perguntas: (1) funciona se o jogador souber como funciona? (2) serve a ele ou à nossa métrica? (3) pune quem não jogou ou parou? (4) é aceitável para uma criança de 10 anos e seus pais? (5) vira pressão ou vantagem se houver Robux?

| Regra proposta | Conteúdo |
| --- | --- |
| BEM-01 Nada se perde por não jogar | Nada salvo expira ou apodrece offline; exceção MP-24 (cidade compartilhada); cidade persistente vazia **congela** |
| BEM-02 Só o mundo tem pressa | Contagem só para o jogo (noite, janela de 30 s da MP-22); sem oferta, preço ou recompensa com prazo ou estoque artificial; sem "last chance" |
| BEM-03 Acaso nunca à venda | Nada aleatório comprável com Robux ou moeda comprável (a MON-03 com a definição do Roblox) |
| BEM-04 A noite termina bem | Ao amanhecer fecha o ciclo, diz a verdade sobre o que está salvo, sai sem custo |
| BEM-05 Voltar é premiado, faltar nunca punido | Desafios acumulam, sem sequência; recompensa de evento volta |
| BEM-06 Notificação aceita, informativa e rara | Nunca culpa, pressa ou "sua base está sendo atacada" |
| BEM-07 Sucesso medido com guarda | Nada fica por subir tempo de sessão ou gasto se piora D7, avaliação ou parada ao amanhecer |
| BEM-08 Menor por padrão | Texto, preço e recurso desenhados para 9–17 anos |

**Por área** (já temos [repo]; fazer [inferência]):
- **Laço saque → defesa** (dia 387 s, noite 218 s, ondas 19h/22h/1h, diretor pico → alívio → subida): **relatório do amanhecer** às 06:00, cartão que não bloqueia (UI-06) com a noite em números e o que ficou salvo; motivos para sair de dia com incerteza honesta (gap P1-5, P2-9); objetivos de dia que apontam para a noite. Risco: virar "próxima noite em…".
- **Dificuldade:** é a do **dia do mundo** (`server/sim/waves.ts`), então save novo pode cair no dia 20. Fazer: novato nunca em dia alto (gap P0-1, `WorldDay`, preferir ≤ 5); primeira noite vencível (experimento 2 da ANALYTICS §12: dano ×0,75 por jogador até o amanhecer do dia 2); suavizar o dia 15 só com dados do NightSurvival; **o diretor só ritma a noite**, nunca olha moedas, compras ou tempo de sessão.
- **Percepção dos zumbis** (IA-01..05): as marcas **nunca mentem**; furtividade como maestria (gatilho real para "Unseen", CON-04); marcador de borda para "!" fora da tela.
- **Progressão:** o level-up diz o que deu ("Level 5 · +1 skill point"); **respec grátis uma vez por vida**, nunca vendido; conquistas de **variedade**, sem contador gigante; títulos por apoio (só o servidor concede, MON-05); Rebirth honesto (UI-13).
- **Loja** (hoje limpa **por acaso de escopo**): BEM-02/03 por escrito ao lado da MON-01; **nunca vender moedas**; se algo na tela de morte custar Robux, o foco vai para a opção grátis; Robux só como no `MONETIZATION.md`, preço em Robux, sem promoção com prazo nem compra dentro da noite.
- **Co-op:** pings (gap P1-2), crédito visível por reviver, glifo de papel no placar, espectar até o amanhecer (gap P1-7), convite **sem prêmio**, solo de primeira classe (MP-14). Risco: dependência forçada, toxicidade, exposição de menores.
- **Sessão:** o relatório diz "Level, skills, coins and titles are saved." (só depois de o servidor gravar; nunca "your town will be here"); sair ao amanhecer não custa nada; **lembrete de pausa só após ~2 h contínuas**, uma linha que se fecha sozinha, uma vez por sessão, sem recompensa para continuar (pausas têm efeito moderado e curto, g ≈ 0,5, Bjørseth 2021 [misto: de aposta]); saída forçada sem castigo novo.
- **Onboarding:** dia 1 garantido; **tela de morte ensina** (causa que o servidor já calcula + dica, um byte a mais no aviso); loja não empurrada nos 10 primeiros minutos; objetivos nunca viram fonte de moedas.
- **Juice:** **lacuna [repo]: a tremida da câmera e a dos sólidos não consultam `reducedMotion()`** (`client/ui/skin.ts`); faltam sons de mordida, porta, uso de item e lança-chamas. Celebração proporcional (nível > conquista > abate > coleta), **nenhuma festa para gastar moedas, Rebirth ou perda**.
- **Retenção** (hoje nenhuma): **contratos diários sem sequência** (3 por dia real, cada um vale **72 h**, sem contador de dias, pequena recompensa, temas que ensinam, contados só pelo servidor); eventos que **voltam**; badges só por conquista; ranking que não humilha (marca pessoal, amigos, faixa "top 20%"); notificações **não agora**.
- **Acessibilidade:** Reduzir Movimento na tremida (P0); nada só por som; **Play solo com assistência** (dano menor, dia mais longo, recordes marcados sem vergonha); segurar × alternar; remapeamento livre. **Decisão do dono, aberta:** a UI-06 vale "até no solo"; num servidor reservado de uma pessoa, pausa real não prejudica ninguém e é a diretriz "game speed".

## 4. O que NÃO faremos

| # | Prática | Por quê (evidência) | Regra |
| --- | --- | --- | --- |
| 1 | Loot box, gacha ou sorteio comprável com Robux ou moeda comprável | Jogo problemático, pior em adolescentes; proibido no Brasil para o nosso público (Spicer 2022 [forte]; ECA, PEGI 16 [norma]) | MON-03, BEM-03 |
| 2 | Vender moedas por Robux | Pacotes viram pagar-para-vencer, Rebirth vira pagar-para-continuar | MON-01 |
| 3 | Pagar para vencer (XP, dano, vida, velocidade, reviver, espaço, sorte de saque) | Quebra a noite de quem não comprou | MON-01 |
| 4 | Pagar (Robux) para pular espera, energia ou cronômetro | A espera do amanhecer é grátis (Zagal 2013) | MON-01, BEM-02 |
| 5 | Sequência de login ou de dias que pune; recompensa que expira | Quem quebra joga menos (Silverman 2023; PEGI 12, DSA) | BEM-01, BEM-05 |
| 6 | Construção, item ou progresso que apodrece ou é atacado com o jogador offline | Jogo por hora marcada | BEM-01 |
| 7 | Urgência falsa: contagem de oferta, "últimas unidades", relâmpago, "de/por" permanente | Vetado pelo Roblox; oferta com prazo = PEGI 12 | BEM-02 |
| 8 | Exclusivo de evento que nunca volta; passe pago com prazo | FOMO é pressão, não diversão | BEM-05 |
| 9 | Notificação de culpa ou pressa | Falsa pressão de tempo é vetada pelo Roblox, DSA | BEM-06 |
| 10 | Anúncio com recompensa, inclusive "depois de uma derrota" | Compraria capacidade; é a sugestão do Roblox que recusamos | MON-01 |
| 11 | Compra em Robux no momento da perda (morte, derrubado, fim do mundo) | Explora o pior momento; opções neutras (ICO) | BEM-02, UI-13 |
| 12 | Dificuldade, spawn ou saque ajustados por gasto, moedas ou tempo de sessão | Manipular o jogo para vender (King 2019) | §3 |
| 13 | Quase-acerto fabricado; festa em cima de perda | Querer sem ganho real (Clark 2009; Dixon 2010) | §2 |
| 14 | Incentivo personalizado com dados do jogador para prolongar a sessão | Vetado para crianças pelo ICO | BEM-07, BEM-08 |
| 15 | Prêmio por convidar amigos | Relações como alavanca de aquisição | §3 |
| 16 | Botão confuso, compra com um toque, confirmshaming | US$ 245 mi (FTC × Epic) | UI-12, UI-13 |
| 17 | Grind artificial para vender o atalho | O tempo do jogador vira mercadoria | MON-01 |
| 18 | A/B cuja meta é só tempo de sessão ou gasto, sem guarda | A métrica puxa o design para o querer (Vuorre 2022) | BEM-07 |

Hoje [repo] nada disso existe; pontos de atenção: o Rebirth pula a espera **com moedas ganhas jogando** (a espera é grátis); a obra de quem saiu cai após 10 + 5 min (MP-24); a tela de morte oferece o Rebirth em moedas do jogo; **nenhuma regra escrita proíbe urgência falsa** (a BEM-02 corrige).

## 5. Como medir sem explorar

Cada mudança tem **sucesso** (o jogador está melhor?) e **guarda** (puxamos o querer sem o gostar?); tudo agregado, do servidor, baixa cardinalidade (ANALYTICS §1); hipóteses escritas antes (§12).

| Mudança | Sucesso | Guarda |
| --- | --- | --- |
| Novato em dia baixo, 1ª noite vencível | Onboarding 4–5, Night por `Life day - 1`, D1 | `Died` por `Cause - Horde` não sobe; veteranos não ficam triviais |
| Relatório do amanhecer | `SessionEnded` `Time - Day` sobe; D7 igual ou maior | p95 de sessão não sobe sem D7; `Where - Dead` não sobe |
| Lembrete de pausa | Sessões que terminam depois (`BreakNudge`) | Avaliação e D7 não caem |
| A morte ensina | Vidas seguintes mais longas (`LifeEnded`) | Rebirth convertendo sem vidas mais longas = empurrão |
| Contratos diários | D7/D30; `TitleEarned`; `Crafted`, `ItemsUsed` | p95 e sessões/dia sem D7; fatia > 3 h sobe |
| Co-op | Night por `Survivors - Group`; revives | `Where - Dead` sobe (espectar prende morto) |
| Loja (sempre) | `Shop` Opened → Bought | `Tried to buy` com `Coins - 0-9` alto; gasto sobe após mudança de UI |

- **Termômetro do gostar:** D1/D7/D30, tempo de sessão e a página de **Feedback** (votos e comentários).
- **Guardas de partida** (olhar 2–4 semanas de base antes de fixar) [inferência]: p95 de `SessionEnded` e fatia > 3 h (+15% **sem** D7 = revisar); fatia que para de dia × de noite (queremos que suba); conversão do Rebirth por `Afford - Yes`; Feedback semanal (queda é alarme mesmo com D7 subindo).
- **Eventos novos:** `SessionEnded` com `Time - Dawn` (06:00–07:30); `BreakNudge`; `ContractDone`; `Revives`; opcional P2, pergunta de um toque rara (Great / OK / Not fun).

## 6. Lista priorizada

P0 = antes de abrir o jogo ou pequeno e protege de dano; P1 = maior impacto; P2 = depois. "gap" = `DEAD_TOWN_GAP_ANALYSIS.md` §5.

| ID | O quê | Esforço |
| --- | --- | --- |
| P0-1 | Regras BEM-01..08 na DESIGN_RULES + "o diretor só ritma a noite" | S |
| P0-2 | Tremida de câmera e sólidos respeita Reduzir Movimento (`fxView.ts`, `camera.ts`, `solidFlinch.ts`; `test:flinch`/`test:settings`) | S |
| P0-3 | Novato nunca num mundo de dia alto (= gap P0-1) | S–M |
| P0-4 | Som da mordida e dos eventos centrais (= gap P0-4) | S–M |
| P0-5 | Guardas de bem-estar e hipóteses escritas antes de qualquer retenção | S |
| P1-1 | Relatório do amanhecer + "salvo" verdadeiro + lembrete só em sessão longa | M |
| P1-2 | Primeira noite vencível (experimento 2 da ANALYTICS §12) | M |
| P1-3 | Tela de morte com causa e dica | S–M |
| P1-4 | Contratos diários sem sequência (redesenho do gap P1-6) | M |
| P1-5 | Co-op: pings, crédito e título por reviver, espectar | M cada |
| P1-6 | Play solo com assistência (+ decisão do dono sobre pausa) | M |
| P1-7 | Level-up informativo e respec grátis por vida | S–M |
| P1-8 | Marcador de ameaça fora da tela | M |
| P1-9 | Badges para conquistas e títulos | S |
| P2-1 | Eventos que voltam (redesenho do gap P2-1) | M cada |
| P2-2 | Ranking pessoal, de amigos e por faixa (redesenho do gap P1-9) | M |
| P2-3 | Suavizar o degrau do dia 15 com dados | S |
| P2-4 | Conquistas de variedade ("Unseen" com furtividade); sem contador gigante | S–M |
| P2-5 | Segurar × alternar; remapeamento livre; "Accessibility feedback" | M |
| P2-6 | Pergunta de valor de um toque, rara | S |
| P2-7 | Política de notificações (hoje nenhuma) | S |
| P2-8 | Cidade persistente (gap P1-1), se vier: mundo vazio congela | parte de L–XL |

**Limites da fonte:** Koepp 1998 e várias páginas de editoras não abriram; o ECA Digital veio de três fontes secundárias e o CDC não foi reconferido; muita evidência de dano é transposta de aposta ou de ensino; números do Roblox são de 2026-09-24 e mudam.

## Como isso se conecta

- **`DESIGN_RULES.md`:** a categoria BEM nasce ao lado de MON-01..05 (BEM-03 = MON-03 com a definição do Roblox), UI-06, UI-13, MP-12/21/22/24, IA-05, LEG-03/04, CON-04.
- **`ANALYTICS.md`:** as guardas e os eventos novos usam os eventos existentes e o experimento 2 da §12.
- **`MONETIZATION.md`, `CREATOR_HUB.md`:** a loja limpa de hoje (sem Robux, "Paid random items: No") vira regra escrita; o questionário (Moderate, Fear Mild) fixa o público 9–17.
- **`DEAD_TOWN_GAP_ANALYSIS.md`:** vários itens são os gaps de lá, **redesenhados** pela ética (contratos sem sequência = P1-6; eventos que voltam = P2-1; ranking relativo = P1-9; cidade persistente que congela = P1-1).
- **`ROADMAP.md`:** a pesquisa é de 2026-09-24; o CLAUDE.md já cita trabalho posterior (`match`, MP-25/26). Conferir o estado atual antes de executar.

## Recomendações

Minhas, a partir da leitura; todas [inferência].

1. **Ratificar BEM-01..08 antes de qualquer retenção ou Robux.** Custo S; é o que mantém a loja limpa por regra, não por acaso de escopo.
2. **Conferir o estado atual antes de executar a lista.** A pesquisa tem base `21aab2a` e o CLAUDE.md cita a suíte `match` com "a oferta de cidade nova ao novato num mundo de dia alto", que pode já cobrir parte do P0-3; cruzar com `ROADMAP.md` evita retrabalho.
3. **Fazer primeiro o P0-2 (tremida × Reduzir Movimento).** É o único achado que é defeito verificável no código, é pequeno e as suítes `flinch` e `settings` já o cobrem.
4. **Escrever as guardas (P0-5) antes do relatório do amanhecer e dos contratos.** Tempo de sessão mede querer; sem guarda e base de 2–4 semanas, a primeira métrica que subir vira o design.
5. **Tratar o relatório do amanhecer como o item de maior alavanca (P1-1):** reúne pico-fim [forte], parada saudável e crédito do co-op num cartão que não pausa; só dizer "saved" depois do save do servidor.
6. **Rodar a primeira noite vencível junto do P0-3.** Os dois atacam o mesmo golpe na competência, e o funil de onboarding já mede o efeito.
7. **Adiar contratos, eventos e ranking até as BEM e as guardas existirem.** São os itens que mais facilmente viram pressão (o PEGI separa premiar de punir).
8. **Levar ao dono, como pergunta explícita, a pausa no Play solo reservado:** UI-06 e a diretriz "game speed" divergem ali, e a fonte a deixou como escolha.
9. **Não apoiar decisão na lei brasileira só nesta fonte** (secundária, "não é parecer jurídico"); a BEM-03 se sustenta por MON-03 e pela política do Roblox, mas o resto pede advogado e o texto oficial.
10. **Estender o teste de texto existente** (a suíte `contrast` já varre `src/` atrás de texto prometendo pausa) para barrar "last chance", "act now" e contagem de oferta em `lang.ts`: a BEM-02 passa a ser verificada pela CI.
