--!strict
--[[
@nome CombatService
@tipo ModuleScript
@local ServerScriptService > Server > Services > CombatService
@etapa 2
@depende PlayerService, EnemyService, Config.CombatConfig, Logic (Geometry, DamageMath, RateLimiter), Net
@testar No boneco de treino: combo de três golpes, bloqueio, esquiva e as habilidades 1 a 4.
@esperado O servidor confere recarga, energia e alcance; pedidos estranhos ou rápidos demais são ignorados.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local CombatConfig = require(Shared.Config.CombatConfig)
local DamageMath = require(Shared.Logic.DamageMath)
local Geometry = require(Shared.Logic.Geometry)
local RateLimiter = require(Shared.Logic.RateLimiter)
local ItemConfig = require(Shared.Config.ItemConfig)
local ItemMath = require(Shared.Logic.ItemMath)
local PlayerService = require(script.Parent.PlayerService)
local EnemyService = require(script.Parent.EnemyService)

local CombatService = {}

local random = Random.new()

local function canAct(state: PlayerService.State): BasePart?
	if state.downed or state.hp <= 0 or PlayerService.now() < state.stunnedUntil then
		return nil
	end
	local _, _, root = PlayerService.character(state)
	return root
end

-- direção horizontal vinda do cliente: nada de NaN, infinito ou zero
local function aimFrom(value: any): Vector3?
	if typeof(value) ~= "Vector3" then
		return nil
	end
	local vector = value :: Vector3
	if not Geometry.isFinite(vector) then
		return nil
	end
	local flat = Geometry.flat(vector)
	if flat.Magnitude < 0.1 or flat.Magnitude > 10 then
		return nil
	end
	return flat.Unit
end

local function rollCrit(state: PlayerService.State): boolean
	if PlayerService.now() < state.parryCritUntil then
		state.parryCritUntil = 0
		return true
	end
	return random:NextNumber() < CombatConfig.CritChance + DamageMath.bonus(state.upgrades, "foco") + state.gear.crit
end

local function hitEnemies(
	state: PlayerService.State,
	origin: Vector3,
	test: (EnemyService.Enemy) -> boolean,
	mult: number,
	knockback: number,
	stun: number?
): number
	local crit = rollCrit(state)
	local amount = DamageMath.hit(PlayerService.attackPower(state), mult, crit)
	local burn = DamageMath.bonus(state.upgrades, "fogo") + state.gear.burn
	local dealt, count = 0, 0
	for _, enemy in EnemyService.list(state.zone) do
		if enemy.alive and math.abs(enemy.root.Position.Y - origin.Y) < 14 and test(enemy) then
			count += 1
			local daze = stun
			if not daze and state.gear.stun > 0 and random:NextNumber() < state.gear.stun then
				daze = 0.6
			end
			dealt += EnemyService.damage(enemy, amount, state.player, {
				crit = crit,
				knockback = knockback,
				from = origin,
				stun = daze,
				burnDps = burn,
			})
		end
	end
	local steal = DamageMath.bonus(state.upgrades, "sanguessuga") + state.gear.lifesteal
	if steal > 0 and dealt > 0 then
		PlayerService.heal(state, dealt * steal)
	end
	return count
end

function CombatService.attack(state: PlayerService.State, aim: Vector3)
	local root = canAct(state)
	local now = PlayerService.now()
	-- 0,05 s de folga para o atraso da rede
	if not root or state.blocking or now < state.attackReadyAt - 0.05 then
		return
	end
	if now - state.lastAttackAt > CombatConfig.ComboResetSeconds then
		state.combo = 1
	else
		state.combo = state.combo % #CombatConfig.Combo + 1
	end
	local kind = state.gear.weaponKind
	local weapon = ItemConfig.Weapons[kind]
	local step = ItemMath.comboStep(kind, state.combo)
	state.lastAttackAt = now
	state.attackReadyAt = now + step.delay
	local origin = root.Position
	-- arco e cajado acertam numa linha; o resto, num leque na frente
	local length, width = weapon.length, weapon.width * (if state.combo == 3 then 1.6 else 1)
	PlayerService.fx(state.zone, {
		type = "swing",
		userId = state.player.UserId,
		combo = state.combo,
		kind = kind,
		position = origin,
		dir = aim,
		length = length,
		width = width,
		range = step.range,
		arc = step.arc,
	})
	if weapon.ranged then
		local finish = origin + aim * length
		hitEnemies(state, origin, function(enemy)
			return Geometry.inSegment(origin, finish, width, enemy.root.Position, enemy.def.radius)
		end, step.mult, step.knockback, nil)
	else
		hitEnemies(state, origin, function(enemy)
			return Geometry.inArc(origin, aim, enemy.root.Position, step.range, step.arc, enemy.def.radius)
		end, step.mult, step.knockback, nil)
	end
end

function CombatService.block(state: PlayerService.State, on: boolean)
	if on then
		if not canAct(state) or state.blocking then
			return
		end
		state.blocking = true
		state.blockStartedAt = PlayerService.now()
	else
		state.blocking = false
	end
	PlayerService.sync(state)
end

function CombatService.dash(state: PlayerService.State)
	local root = canAct(state)
	local now = PlayerService.now()
	if not root or now < state.dashReadyAt - 0.05 or not PlayerService.spendEnergy(state, CombatConfig.Dash.cost) then
		return
	end
	state.dashReadyAt = now + CombatConfig.Dash.cooldown
	state.invulnerableUntil = math.max(state.invulnerableUntil, now + CombatConfig.Dash.iframes)
	state.blocking = false
	PlayerService.fx(state.zone, { type = "dash", userId = state.player.UserId, position = root.Position })
	PlayerService.sync(state)
end

function CombatService.skill(state: PlayerService.State, index: number, aim: Vector3)
	local skill = CombatConfig.Skills[index]
	local root = canAct(state)
	local now = PlayerService.now()
	if not skill or not root or state.blocking or now < (state.skillReadyAt[index] or 0) - 0.05 then
		return
	end
	if not PlayerService.spendEnergy(state, skill.energy) then
		PlayerService.notify(state, "Sem energia", "toast", 1.2)
		return
	end
	state.skillReadyAt[index] = now + skill.cooldown * (1 - DamageMath.bonus(state.upgrades, "recarga"))
	local origin = root.Position
	local radius, length, width = skill.radius or 10, skill.length or 20, skill.width or 6
	PlayerService.fx(state.zone, {
		type = "skill",
		userId = state.player.UserId,
		skill = skill.id,
		position = origin,
		dir = aim,
		radius = radius,
		length = length,
		width = width,
	})
	if skill.id == "redemoinho" then
		hitEnemies(state, origin, function(enemy)
			return Geometry.inCircle(origin, radius, enemy.root.Position, enemy.def.radius)
		end, skill.mult, skill.knockback or 0, nil)
	elseif skill.id == "lamina_lunar" or skill.id == "investida" then
		local finish = origin + aim * length
		if skill.id == "investida" then
			state.invulnerableUntil = math.max(state.invulnerableUntil, now + 0.35)
		end
		hitEnemies(state, origin, function(enemy)
			return Geometry.inSegment(origin, finish, width, enemy.root.Position, enemy.def.radius)
		end, skill.mult, 1, skill.stun)
	elseif skill.id == "aurora" then
		for _, ally in PlayerService.inZone(state.zone) do
			local position = PlayerService.position(ally) :: Vector3
			if Geometry.inCircle(origin, radius, position, 1) then
				local healed = PlayerService.heal(ally, PlayerService.maxHp(ally) * (skill.heal or 0))
				PlayerService.fx(state.zone, { type = "heal", position = position, amount = math.floor(healed) })
				PlayerService.sync(ally)
			end
		end
	end
	PlayerService.sync(state)
end

function CombatService.init(remotes: Net.Remotes)
	local limiter = RateLimiter.new(15, 25, os.clock)
	PlayerService.Removing:Connect(function(state)
		limiter:forget(state.player)
	end)
	remotes.Combat.OnServerEvent:Connect(function(player: Player, kind: any, a: any, b: any)
		if not limiter:allow(player) then
			return
		end
		local state = PlayerService.get(player)
		if not state then
			return
		end
		if kind == "attack" then
			local aim = aimFrom(a)
			if aim then
				CombatService.attack(state, aim)
			end
		elseif kind == "block" and type(a) == "boolean" then
			CombatService.block(state, a)
		elseif kind == "dash" then
			CombatService.dash(state)
		elseif kind == "sprint" and type(a) == "boolean" then
			state.sprinting = a and not state.downed
		elseif kind == "skill" and type(a) == "number" then
			local aim = aimFrom(b)
			if aim and CombatConfig.Skills[a] then
				CombatService.skill(state, a, aim)
			end
		end
	end)
end

return CombatService
