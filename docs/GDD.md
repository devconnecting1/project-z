# Eclipse Dungeon — Game Design Document (Etapa 1)

Nome provisório. RPG de ação, masmorras e roguelite, cooperativo de 1 a 4 jogadores, para PC, celular e tablet.

## 1. A ideia
O **Eclipse Eterno** parou o sol e a corrupção se espalha pela raiz das coisas. A **Vila Candeia** é o último lugar
que ainda acende luzes. De lá, os **Candeeiros** (os jogadores) entram em lugares tomados para apagar a corrupção.

Identidade: fantasia medieval com tempero brasileiro, voxel, luz quente de vela contra o roxo do eclipse.
Nada de outros jogos: nomes, monstros, mapas, armas, interface e ícones são próprios.

**Ciclo:** preparar na vila → entrar na masmorra → lutar sala a sala → escolher 1 de 3 bênçãos → chefe →
recompensa → voltar mais forte.

## 2. Pilares
1. **Combate que se lê:** todo golpe perigoso avisa antes (chão pintado ou braço erguido).
2. **Morte justa:** dá para aparar, bloquear ou esquivar qualquer ataque.
3. **Cada corrida é diferente:** bênçãos, grupos de inimigos, obstáculos e eventos mudam.
4. **Jogo com amigos vale mais:** inimigos escalam, mas cada um recebe a sua recompensa e pode levantar o outro.
5. **Roda no celular fraco:** poucas peças, poucos efeitos simultâneos, nada de laço caro.

## 3. Controles
| Ação | PC | Celular / tablet |
| --- | --- | --- |
| Andar | WASD | alavanca do Roblox |
| Ataque (combo de 3) | botão esquerdo (segurar repete) | botão grande de espada |
| Bloquear / aparar | botão direito ou F (segurar) | botão de escudo |
| Esquiva (dash) | Q | botão de esquiva |
| Correr | Shift (segurar) | botão de corrida (liga/desliga) |
| Habilidades | 1, 2, 3, 4 | quatro botões em arco |
| Personagem | Tab | botão de mochila |
| Interagir | E | toque no aviso |

Mira: no PC, o golpe vai para onde o mouse aponta. No celular, para o inimigo mais próximo.

## 4. Combate (valores em `src/shared/Config/CombatConfig.luau`)
- **Combo:** três golpes; o terceiro é mais largo, mais forte e empurra.
- **Aparar:** bloquear até ~0,24 s antes do impacto anula o dano, atordoa o inimigo, devolve energia e garante um crítico.
- **Bloquear:** reduz 70% do dano e gasta energia; sem energia, a guarda quebra.
- **Esquiva:** 22 de energia, 1,2 s de recarga, breve invencibilidade.
- **Habilidades:** Redemoinho (área), Lâmina Lunar (onda em linha), Investida Solar (avanço que atordoa), Aurora (cura o grupo).
- O **servidor** decide acerto, dano, recarga e energia. O cliente só diz para onde mirou.

## 5. Masmorra: Floresta Esquecida (primeira versão)
Entrada → Bosque (combate) → Trilha dos Espinhos (armadilhas) → Clareira (combate) → Guardião (minichefe) →
Mãe-Raiz (chefe). Salas laterais: **Tesouro** (baú ou Altar do Eclipse, sorteado) e **Segredo** (atrás de uma parede
de cipós que se corta). Os grupos de inimigos, os obstáculos e o lado das salas laterais mudam a cada corrida.

Depois de cada combate e do minichefe: **1 de 3 bênçãos** (dano, vida, velocidade, fogo, roubo de vida, espinhos,
recarga, sorte, foco, fôlego), válidas só naquela corrida.

Dificuldades: **Normal** e **Sombrio** (inimigos mais fortes, recompensa 1,8×), cada uma com o seu portal.

## 6. Inimigos e chefes
| Nome | Comportamento |
| --- | --- |
| Cipó-Vivo | corre até você, arma o porrete e bate |
| Arqueiro Oco | mantém distância, mira e atira; recua se você encosta |
| Gosma de Breu | pula em cima; ao morrer vira duas gosminhas |
| Cavaleiro Musgoso (minichefe) | golpe largo e **investida** marcada no chão; aparar deixa vulnerável |
| Mãe-Raiz (chefe) | pisão de raízes, linha de espinhos, brotos; na fase 2, anel de espinhos (o meio é seguro) |

## 7. Os seis mundos
| Mundo | Identidade | Mecânica própria | Chefe |
| --- | --- | --- | --- |
| Floresta Esquecida | copas escuras, cogumelos que brilham | cipós que escondem segredos | Mãe-Raiz |
| Minas Abandonadas | trilhos, cristais, escuridão | vagonetes em movimento, luz que se apaga | O Capataz de Ferro |
| Catacumbas Amaldiçoadas | ossos, velas azuis | mortos que se levantam se não forem queimados | A Rainha das Cinzas |
| Reino Congelado | gelo, neve | piso escorregadio, frio que acumula | Rei Geada |
| Abismo Demoníaco | lava, correntes | plataformas que caem | Devorador de Sóis |
| Castelo do Eclipse | mármore negro, eclipse no céu | sombras que copiam o seu combo | O Eclipse |

Cada mundo terá inimigos, materiais, música própria (sem nada licenciado), clima e equipamentos.

## 8. Equipamentos e raridade (Etapa 4)
Armas: espadas, espadões, adagas, lanças, machados, arcos, cajados, manoplas. Vestíveis: capacete, peitoral, calças,
botas, anel, amuleto. Raridades: Comum, Incomum, Raro, Épico, Lendário, Mítico, Celestial. Um item comum bem
aprimorado continua útil: a raridade dá mais atributos e um efeito, não torna o resto lixo.
Inventário, comparar, equipar, desmontar, aprimorar e encantar.

## 9. Progressão e economia
- **XP e nível:** cada nível dá vida e dano.
- **Ouro:** Mestre Bento afia a espada (+dano) na vila.
- **Cristais de Eclipse:** caem dos chefes; guardados para aprimoramentos raros.
- **Grupo:** até 4. Pela tela do personagem, convida quem está na vila. O líder no círculo do portal leva o grupo todo, e cada um vê a vida dos aliados.
- **Mundo 2, Minas Abandonadas (nível 5+):** Mineiro Oco, Atirador de Cristal, Besouro de Cristal, Capataz de Ferro e o chefe Colosso de Cristal. Itens caem alguns níveis acima.
- **Missões:** com a Capitã Iara. Conquistas e recompensa diária vêm nas próximas etapas.
- **Talentos:** um ponto por nível em três ramos (Força, Vigor e Agilidade). São 42 níveis de talento para no máximo 29 pontos, então é preciso escolher. Refazer custa ouro, na vila.
- Valores e chances ficam em `src/shared/Config/`.

## 10. Cidade (Vila Candeia)
Portais (Normal e Sombrio), Capitã Iara (missões), Mestre Bento (ferreiro), bonecos de treino. Loja, painel de
conquistas, rankings e vitrine de equipamentos entram quando os sistemas deles existirem: nada de botão sem função.

## 11. Multiplayer
Quem sobe no mesmo portal entra junto (até 4). Vida dos inimigos +60% e dano +10% por aliado extra; recompensas
individuais; aliado caído pode ser levantado. Convites de grupo, guildas, raids e eventos vêm depois.

## 12. Etapas
| Etapa | Conteúdo | Situação |
| --- | --- | --- |
| 1 | GDD e arquitetura | pronto (PR 155) |
| 2 | vila, personagem, câmera, controles, combate | pronto (PR 155) |
| 3 | masmorra, inimigos, bênçãos, chefe | pronto (PR 155) |
| 4 | inventário, loot, raridades, equipamentos, talentos | mochila, loot e talentos feitos |
| 5 | grupos com convite, guildas | parte (portal em grupo, escala, reviver) |
| 6 | polimento de interface e animações | parte |
| 7 | salvar com DataStore | feito (ninguém testou no Roblox) |
| 8 | otimização, testes e correções | contínuo |
