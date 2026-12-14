# Ponto de retomada — 14/12/2026

## Regras
- Repositório e conta: `devconnecting1/project-z` / `devconnecting1`.
- Um único PR para cada atualização coesa; não editar `main` nem abrir PRs separados para o mesmo pacote de trabalho.
- GitHub Actions é o padrão para build, testes, varreduras de mundo e renderização de previews.
- Não publicar ao Roblox a partir do PR. O workflow `Publish to Roblox` é separado.
- Não renomear identificadores persistidos `ProjectZ_*`, `pz_*`, DataStores, analytics ou TeleportData.

## Trabalho atual
- PR [#69 — corrigir terreno baldio e melhorar multiplayer](https://github.com/devconnecting1/project-z/pull/69).
- Branch: `fix/mob-07-cleared-square-rubble`.
- Inclui correção MOB-07, seeds de regressão, protocolo e câmera de espectador, UI de morte/barra e testes de protocolo/UI.
- Foi corrigida uma falha de compilação do identificador reservado `next`; a CI do HEAD mais recente ainda precisa confirmar o novo build.
- O renderer `tools/render-gameover.mjs` agora inclui uma cena chamada `spectating`, para o comentário automático Previews mostrar a interface real em desktop e celular.

## Estado conhecido
- Reset global de saves: implementado em `src/server/save/wipe.ts`.
- Limite de simulação atual: seis jogadores (`src/shared/net/mpConfig.ts`). Não elevar sem medir CPU, AI e replicação.
- Salas: `src/shared/rooms/roomWire.ts` é apenas contrato. O servidor, cliente, MemoryStore, teleporte, whitelist e testes ainda faltam.
- `docs/ROOMS.md` é o desenho, não a prova de implementação.
- Revisar a regressão CID-05 da issue [#68](https://github.com/devconnecting1/project-z/issues/68), seed `549823514`, além das sementes MOB-07.
- Não considerar o PR pronto enquanto build, suítes, world sweep e Previews não terminarem.

## Próximas verificações
1. Conferir a CI no HEAD atual.
2. Conferir o comentário Previews com as imagens do caso `spectating`.
3. Reproduzir e corrigir CID-05 e deixar a seed na CI.
4. Implementar salas de ponta a ponta no mesmo PR, mantendo o limite seguro em seis até a medição para oito.
