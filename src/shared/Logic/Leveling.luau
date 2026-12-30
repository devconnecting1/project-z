--!strict
--[[
@nome Leveling
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Leveling
@etapa 2
@depende Config.ProgressionConfig
@testar Derrotar inimigos e ver a barra de XP encher e o nível subir; testes da CI.
@esperado XP que sobra passa para o nível seguinte; o nível para no máximo.
]]
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)

local Leveling = {}

function Leveling.xpToNext(level: number): number
	return 50 + 30 * (level - 1) + 6 * (level - 1) ^ 2
end

function Leveling.add(level: number, xp: number, amount: number): (number, number, number)
	local gained = 0
	xp += amount
	while level < Progression.MaxLevel and xp >= Leveling.xpToNext(level) do
		xp -= Leveling.xpToNext(level)
		level += 1
		gained += 1
	end
	if level >= Progression.MaxLevel then
		xp = 0
	end
	return level, xp, gained
end

function Leveling.forgeCost(swordLevel: number): number
	return math.floor(Progression.ForgeBaseCost * (swordLevel + 1) ^ 1.5)
end

return Leveling
