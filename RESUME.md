# Retomada — pausa por limite de uso (2026-09-24)

## Regras permanentes do dono
- Quando o dono pedir pausa por limite: parar todos os agentes, salvar o trabalho (WIP em claude/backup/*), anotar aqui e
  manter a sessão viva sem gastar tokens (um `sleep` em segundo plano pelo tempo pedido). Sempre.
- Responder em português. Máx. 16 agentes. Correção verificada vira PR da branch da sessão → main, merge com CI verde.
- Merge de save/economia/rede passa por revisão de segurança independente.

## Estado
- main = 21aab2a (PRs #25–#42).
- Branch da sessão claude/project-z-analysis-testing-2b5a40-r84rh1 = 9002f8f (enviada), ainda SEM PR: contém admin (F6-6B
  + revisões), VIT-01 regen, SAV-01 save automático, chefes (arte) + sons, loja/conquistas (UI-14/MON-06), correções da loja
  no servidor, universidade (EDI-17) + correção do voo do lobby, itens no chão (ITM-07) + revisão, relatório de escala.
- Falhas conhecidas na branch: test:flinch (fxView→audio→gameAudio importa netClient→bootstrap; corrigir tirando o import
  de netClient do gameAudio, injetar netActive/remotePlayers). Depois: rodar todas as suítes e abrir o PR.

## WIP salvo (retomar/terminar cada um, fazer merge da branch da sessão, rodar as suítes)
- claude/backup/audio (d635bb2): auditoria de som + SFX sintetizados + upload-audio. Também: consertar o import acima.
- claude/backup/interiors (2c0ab14): pixel art dos interiores.
- claude/backup/town-variety (4037f2e): variedade da cidade (lojas, feira, etc.), polimento externo, anti-repetição.
- claude/backup/seed-serverlist (4de2d9b): mapa pelo servidor (d904e80) + reset do VIP, nome da cidade, lista de servidores.
  Regra dele vira MP-26. Precisa revisão de segurança.
- claude/backup/play-solo (3b81fab): Play solo + oferta; correções da revisão H1/M1/M2/M3(dia de vida)/LOWs em andamento.
  Regra MP-25. Precisa re-revisão.
- claude/backup/ci-assets (51c8740): workflow que sobe arte/áudio no push da main (secrets ROBLOX_API_KEY e
  ROBLOX_CREATOR_USER_ID JÁ cadastrados pelo dono no GitHub). Estava na verificação final.
- claude/backup/quickuse (cf5092b): botões rápidos curar/comer — PRONTO; renumerar a regra (ITM-07 é dos itens no chão → ITM-08) e juntar.
- claude/backup/icon-art (10b33a1): arte nova dos ícones (ART-13) — PRONTO; juntar (conflito de texto esperado com ART-14 dos chefes).

## Pendências do dono
- Depois do workflow de assets: baixar a place da CI (não precisa mais de upload-art).
- Ouvir os sons no Studio; escolher som da injeção. Playtest: Play solo/teleporte, painel admin no toque/controle.
