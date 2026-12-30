--!strict
--[[
@nome DamageMath
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > DamageMath
@etapa 2
@depende Config.CombatConfig, Config.ProgressionConfig, Config.UpgradeConfig
@testar Comparar o dano no boneco antes e depois de afiar a espada; testes da CI.
@esperado Dano cresce com nível, ferreiro e bênçãos; bloqueio reduz; aparar anula.
]]
local CombatConfig = require(script.Parent.Parent.Config.CombatConfig)
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)
local UpgradeConfig = require(script.Parent.Parent.Config.UpgradeConfig)

export type Stacks = { [string]: number }
export type Outcome = "parry" | "block" | "guardbreak" | "hit" | "evade"
export type Defense = { invulnerable: boolean, blocking: boolean, sinceBlock: number, ping: number, energy: number }

local DamageMath = {}

function DamageMath.bonus(stacks: Stacks, id: string): number
	local upgrade = UpgradeConfig.ById[id]
	if not upgrade then
		return 0
	end
	return (stacks[id] or 0) * upgrade.value
end

function DamageMath.maxHp(level: number, stacks: Stacks): number
	local base = Progression.BaseHp + Progression.HpPerLevel * (level - 1)
	return math.floor(base * (1 + DamageMath.bonus(stacks, "vida")) + 0.5)
end

-- `gear` é o dano da arma somado ao dano das outras peças; `gearPct` o bônus em porcentagem
function DamageMath.attack(level: number, gear: number, stacks: Stacks, gearPct: number?): number
	local base = Progression.BaseDamage + gear + Progression.DamagePerLevel * (level - 1)
	return base * (1 + DamageMath.bonus(stacks, "dano") + (gearPct or 0))
end

function DamageMath.hit(attack: number, mult: number, crit: boolean): number
	local value = attack * mult
	if crit then
		value *= CombatConfig.CritMult
	end
	return math.max(1, math.floor(value + 0.5))
end

function DamageMath.parryWindow(ping: number): number
	return CombatConfig.Block.parryWindow + math.clamp(ping, 0, CombatConfig.Block.maxPingBonus)
end

-- devolve: dano sofrido, energia que sobra, o que aconteceu
function DamageMath.incoming(damage: number, defense: Defense): (number, number, Outcome)
	if defense.invulnerable then
		return 0, defense.energy, "evade"
	end
	if defense.blocking then
		if defense.sinceBlock <= DamageMath.parryWindow(defense.ping) then
			return 0, defense.energy, "parry"
		end
		local cost = damage * CombatConfig.Block.energyPerDamage
		if defense.energy >= cost then
			local taken = math.max(1, math.floor(damage * (1 - CombatConfig.Block.reduction) + 0.5))
			return taken, defense.energy - cost, "block"
		end
		return damage, 0, "guardbreak"
	end
	return damage, defense.energy, "hit"
end

return DamageMath
