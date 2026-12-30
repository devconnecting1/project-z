# Onde o trabalho está

**Branch base:** `eclipse-dungeon` (etapas 1 a 5 e 7, samurai Rônin, conserto da katana, animações e câmera normal de terceira pessoa juntados). O dono publica; juntar e publicar só com o ok dele.
**Trabalho atual:** boneco parado no jogo publicado (`eclipse/juntas`): o código só procurava Motor6D e o avatar novo do Roblox usa AnimationConstraint (causa provável, não conferida no Roblox). Dificuldades já juntadas (PR 166).
Depois: "Equipar melhor". Armaduras só depois de segunda 4/1 (limite de uso) ou se o dono pedir.

## Feito
- Etapa 1: `docs/GDD.md`, `docs/ARQUITETURA.md`.
- Etapas 2 e 3 (primeira versão): vila, combate, controles PC e celular, Floresta Esquecida, 4 inimigos,
  minichefe, chefe, bênçãos, baús, altar, armadilhas, reviver, ferreiro, missões, resumo.
- CI no PR, publicação pelo Publish to Roblox da `main` (`docs/PUBLICAR.md`), documentos por script (`docs/etapas/`).

## Falta
- Ordem pedida pelo dono (30/12), o que falta: 1) animação no jogo real; 2) botão "Equipar melhor" pelo atributo escolhido para arma e para armadura (padrão Poder, anel e amuleto por Poder, lembra a escolha, respeita o nível, o servidor equipa); 3) armaduras completas (um espaço "Armadura" no lugar de Elmo/Peitoral/Calças/Botas, itens salvos convertidos, nunca apagados, dizer como) e armas com visual e atributos, paleta de 3 cores (principal, escuro, destaque), Rônin e a arma primeiro, desenho antes das outras três (defesa em aço, velocidade em verde escuro, dano em vinho). Chapéu do Rônin fica como está.
- Desenho rotulado antes de pedir merge. Modelos voxel próprios, sem copiar outro jogo, sem itens pagos.
- Mundo 2 (Minas) pausado em `eclipse/minas` (PR 162, correção de tipo enviada, falta conferir a CI).
- Testar no Roblox (o dono publica) e ajustar o que o jogo de verdade mostrar.
- Etapa 4: mochila, loot, 7 raridades, 8 armas, 6 peças, aprimorar, encantar, desmontar e talentos feitos.
- Etapa 5: convites de grupo feitos em `eclipse/grupo`. Falta: guildas e raides.
- Etapa 6: polimento. Etapa 8.
- Sons e música próprios (hoje: sons embutidos do Roblox, provisórios).
