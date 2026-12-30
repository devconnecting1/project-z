--!strict
--[[
@nome TalentTree
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > TalentTree
@etapa 4
@depende Config.TalentConfig, Logic.ItemMath
@testar Testes da CI: pontos, exigências, limites e árvore salva estragada.
@esperado Ninguém gasta ponto que não tem nem pula exigência; os bônus somam aos do equipamento.
]]
local TalentConfig = require(script.Parent.Parent.Config.TalentConfig)
local ItemMath = require(script.Parent.ItemMath)

export type Talents = { [string]: number }

local TalentTree = {}

function TalentTree.spent(talents: Talents): number
	local total = 0
	for _, rank in talents do
		total += rank
	end
	return total
end

function TalentTree.branchSpent(talents: Talents, branch: TalentConfig.Branch): number
	local total = 0
	for _, talent in branch.talents do
		total += talents[talent.id] or 0
	end
	return total
end

-- um ponto por nível, a partir do nível 2
function TalentTree.available(talents: Talents, level: number): number
	return math.max(0, level - 1 - TalentTree.spent(talents))
end

function TalentTree.canBuy(talents: Talents, level: number, id: string): (boolean, string?)
	local talent = TalentConfig.ById[id]
	if not talent then
		return false, "Talento desconhecido"
	end
	if (talents[id] or 0) >= talent.max then
		return false, "Talento no máximo"
	end
	if TalentTree.available(talents, level) < 1 then
		return false, "Sem pontos: suba de nível"
	end
	local branch = TalentConfig.BranchOf[id]
	if TalentTree.branchSpent(talents, branch) < talent.need then
		return false, "Gaste " .. talent.need .. " pontos em " .. branch.name .. " primeiro"
	end
	return true, nil
end

function TalentTree.buy(talents: Talents, level: number, id: string): (boolean, string?)
	local ok, reason = TalentTree.canBuy(talents, level, id)
	if ok then
		talents[id] = (talents[id] or 0) + 1
	end
	return ok, reason
end

function TalentTree.respecCost(talents: Talents): number
	return TalentTree.spent(talents) * TalentConfig.RespecGoldPerPoint
end

-- soma os talentos aos bônus do equipamento (os mesmos tetos valem para a soma)
function TalentTree.apply(totals: ItemMath.Totals, talents: Talents): ItemMath.Totals
	local bonus = totals :: any
	for id, rank in talents do
		local talent = TalentConfig.ById[id]
		if talent then
			bonus[talent.stat] += talent.value * rank
		end
	end
	return ItemMath.cap(totals)
end

-- refaz as compras uma a uma: o que veio salvo e não seria permitido fica de fora
function TalentTree.clean(raw: any, level: number): Talents
	local talents: Talents = {}
	if type(raw) ~= "table" then
		return talents
	end
	for _, branch in TalentConfig.Branches do
		for _, talent in branch.talents do
			local wanted = raw[talent.id]
			if type(wanted) == "number" and wanted == wanted then
				for _ = 1, math.clamp(math.floor(wanted), 0, talent.max) do
					TalentTree.buy(talents, level, talent.id)
				end
			end
		end
	end
	return talents
end

return TalentTree
