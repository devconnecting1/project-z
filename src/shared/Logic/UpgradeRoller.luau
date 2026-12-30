--!strict
--[[
@nome UpgradeRoller
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > UpgradeRoller
@etapa 3
@depende Config.UpgradeConfig
@testar Limpar várias salas seguidas; testes da CI.
@esperado Três bênçãos diferentes, raras saem menos, nenhuma acima do limite.
]]
local UpgradeConfig = require(script.Parent.Parent.Config.UpgradeConfig)

local UpgradeRoller = {}

function UpgradeRoller.roll(random: () -> number, stacks: { [string]: number }, count: number): { string }
	local pool: { { id: string, weight: number } } = {}
	for _, upgrade in UpgradeConfig.List do
		if (stacks[upgrade.id] or 0) < upgrade.max then
			table.insert(pool, { id = upgrade.id, weight = if upgrade.rare then UpgradeConfig.RareWeight else 1 })
		end
	end
	local result: { string } = {}
	while #result < count and #pool > 0 do
		local total = 0
		for _, entry in pool do
			total += entry.weight
		end
		local pick = random() * total
		local chosen = #pool
		for index, entry in pool do
			pick -= entry.weight
			if pick <= 0 then
				chosen = index
				break
			end
		end
		table.insert(result, pool[chosen].id)
		table.remove(pool, chosen)
	end
	return result
end

return UpgradeRoller
