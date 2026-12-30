--!strict
--[[
@nome EnemyService
@tipo ModuleScript
@local ServerScriptService > Server > Services > EnemyService
@etapa 3
@depende PlayerService, World.Models, Behaviors, Config (Enemy, Combat), Logic (Geometry, DamageMath)
@testar Lutar em cada sala; usar Chama da Candeia e Casca de Espinhos; aparar um golpe.
@esperado Inimigos nascem, pensam 10x por segundo, desviam de obstáculos, levam dano, queimam, morrem e soltam recompensa.
]]
local CollectionService = game:GetService("CollectionService")
local Debris = game:GetService("Debris")
local PathfindingService = game:GetService("PathfindingService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Signal = require(Shared.Signal)
local CombatConfig = require(Shared.Config.CombatConfig)
local EnemyConfig = require(Shared.Config.EnemyConfig)
local DamageMath = require(Shared.Logic.DamageMath)
local Geometry = require(Shared.Logic.Geometry)
local PlayerService = require(script.Parent.PlayerService)
local Models = require(script.Parent.Parent.World.Models)
local Behaviors = script.Parent.Parent.Behaviors

local BEHAVIORS: { [string]: any } = {
	melee = require(Behaviors.Melee),
	archer = require(Behaviors.Archer),
	slime = require(Behaviors.Slime),
	knight = require(Behaviors.Knight),
	rootmother = require(Behaviors.RootMother),
	dummy = require(Behaviors.Dummy),
}

local THINK = 0.1
local MAX_PER_ZONE = 24

export type Enemy = {
	id: number,
	kind: string,
	def: EnemyConfig.EnemyDef,
	model: Model,
	root: BasePart,
	humanoid: Humanoid?,
	zone: string,
	room: string,
	hp: number,
	maxHp: number,
	damage: number,
	state: string,
	stateUntil: number,
	alive: boolean,
	burnUntil: number,
	burnDps: number,
	nextBurnAt: number,
	burnSource: Player?,
	data: { [string]: any },
}

export type HitInfo = { crit: boolean?, knockback: number?, from: Vector3?, stun: number?, burnDps: number?, burnTick: boolean? }

type Scheduled = { enemy: Enemy, at: number, run: () -> () }
type Projectile = { id: number, enemy: Enemy, pos: Vector3, dir: Vector3, speed: number, damage: number, expires: number }

local EnemyService = {}
EnemyService.Died = Signal.new()

local alive: { [number]: Enemy } = {}
local scheduled: { Scheduled } = {}
local projectiles: { Projectile } = {}
local nextId = 0
local thinkClock = 0
local folder: Folder

local function now(): number
	return PlayerService.now()
end

local function raycastParams(): RaycastParams
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	local ignore: { Instance } = { folder }
	for _, state in PlayerService.states do
		if state.player.Character then
			table.insert(ignore, state.player.Character)
		end
	end
	params.FilterDescendantsInstances = ignore
	return params
end

local function blocked(from: Vector3, to: Vector3): boolean
	local delta = Vector3.new(to.X - from.X, 0, to.Z - from.Z)
	return workspace:Raycast(from, delta, raycastParams()) ~= nil
end

function EnemyService.setState(enemy: Enemy, name: string, duration: number)
	enemy.stateUntil = now() + duration
	if enemy.state ~= name then
		enemy.state = name
		enemy.model:SetAttribute("State", name)
	end
end

function EnemyService.stop(enemy: Enemy)
	local humanoid = enemy.humanoid
	if humanoid then
		humanoid.WalkSpeed = enemy.def.speed
		humanoid:MoveTo(enemy.root.Position)
	end
end

local function computePath(enemy: Enemy, goal: Vector3)
	enemy.data.pathAt = now()
	task.spawn(function()
		local path = PathfindingService:CreatePath({ AgentRadius = enemy.def.radius, AgentHeight = 5, AgentCanJump = false })
		local ok = pcall(function()
			path:ComputeAsync(enemy.root.Position, goal)
		end)
		if ok and path.Status == Enum.PathStatus.Success then
			local points: { Vector3 } = {}
			for _, waypoint in path:GetWaypoints() do
				table.insert(points, waypoint.Position)
			end
			enemy.data.path = points
		end
	end)
end

function EnemyService.moveTo(enemy: Enemy, goal: Vector3)
	local humanoid = enemy.humanoid
	if not humanoid then
		return
	end
	humanoid.WalkSpeed = enemy.def.speed
	local target = goal
	if blocked(enemy.root.Position, goal) then
		if now() - (enemy.data.pathAt or 0) > 1.2 then
			computePath(enemy, goal)
		end
		local path: { Vector3 }? = enemy.data.path
		if path and #path > 0 then
			while #path > 1 and Geometry.flat(path[1] - enemy.root.Position).Magnitude < 3 do
				table.remove(path, 1)
			end
			target = path[1]
		end
	else
		enemy.data.path = nil
	end
	humanoid:MoveTo(target)
end

-- avanço rápido (salto da gosma, investida do cavaleiro)
function EnemyService.leap(enemy: Enemy, goal: Vector3, multiplier: number)
	local humanoid = enemy.humanoid
	if humanoid then
		humanoid.WalkSpeed = enemy.def.speed * multiplier
		humanoid:MoveTo(goal)
	end
end

function EnemyService.face(enemy: Enemy, point: Vector3)
	if enemy.root.Anchored then
		return
	end
	local origin = enemy.root.Position
	local flat = Vector3.new(point.X, origin.Y, point.Z)
	if (flat - origin).Magnitude > 0.1 then
		enemy.root.CFrame = CFrame.lookAt(origin, flat)
	end
end

function EnemyService.targets(zone: string)
	return PlayerService.inZone(zone)
end

function EnemyService.positionOf(state: PlayerService.State): Vector3
	return PlayerService.position(state) or Vector3.zero
end

function EnemyService.target(enemy: Enemy): (PlayerService.State?, number, Vector3)
	local best: PlayerService.State? = nil
	local bestDistance = math.huge
	local bestPosition = Vector3.zero
	local range = if enemy.data.aggro then 90 else enemy.def.detect
	for _, state in PlayerService.inZone(enemy.zone) do
		local position = PlayerService.position(state) :: Vector3
		local distance = Geometry.flat(position - enemy.root.Position).Magnitude
		if distance < bestDistance and distance <= range then
			best, bestDistance, bestPosition = state, distance, position
		end
	end
	return best, bestDistance, bestPosition
end

function EnemyService.telegraph(enemy: Enemy, payload: { [string]: any })
	payload.type = "telegraph"
	payload.ground = enemy.data.ground
	PlayerService.fx(enemy.zone, payload)
end

function EnemyService.message(zone: string, text: string)
	for _, state in PlayerService.members(zone) do
		PlayerService.notify(state, text, "banner", 3)
	end
end

function EnemyService.after(enemy: Enemy, delay: number, run: () -> ())
	table.insert(scheduled, { enemy = enemy, at = now() + delay, run = run })
end

function EnemyService.stun(enemy: Enemy, seconds: number)
	if not enemy.alive or enemy.def.passive then
		return
	end
	EnemyService.stop(enemy)
	EnemyService.setState(enemy, "stunned", seconds)
end

function EnemyService.strike(enemy: Enemy, state: PlayerService.State, amount: number)
	local outcome, taken = PlayerService.damage(state, math.floor(amount + 0.5))
	if outcome == "parry" then
		local isBoss = enemy.def.boss or enemy.def.miniBoss
		EnemyService.stun(enemy, if isBoss then CombatConfig.Parry.bossStun else CombatConfig.Parry.enemyStun)
	end
	local thorns = DamageMath.bonus(state.upgrades, "espinhos")
	if taken > 0 and thorns > 0 then
		EnemyService.damage(enemy, taken * thorns, state.player, {})
	end
end

function EnemyService.strikeWhere(enemy: Enemy, test: (Vector3) -> boolean, amount: number)
	for _, state in PlayerService.inZone(enemy.zone) do
		local position = PlayerService.position(state) :: Vector3
		if math.abs(position.Y - enemy.root.Position.Y) < 12 and test(position) then
			EnemyService.strike(enemy, state, amount)
		end
	end
end

function EnemyService.projectile(enemy: Enemy, from: Vector3, dir: Vector3, speed: number, amount: number)
	nextId += 1
	local life = 48 / speed + 0.2
	table.insert(
		projectiles,
		{ id = nextId, enemy = enemy, pos = from, dir = dir, speed = speed, damage = amount, expires = now() + life }
	)
	PlayerService.fx(enemy.zone, { type = "projectile", id = nextId, from = from, dir = dir, speed = speed, life = life })
end

function EnemyService.list(zone: string): { Enemy }
	local result: { Enemy } = {}
	for _, enemy in alive do
		if enemy.zone == zone then
			table.insert(result, enemy)
		end
	end
	table.sort(result, function(a, b)
		return a.id < b.id
	end)
	return result
end

function EnemyService.count(zone: string, room: string?): number
	local total = 0
	for _, enemy in alive do
		if enemy.zone == zone and not enemy.def.passive and (room == nil or enemy.room == room) then
			total += 1
		end
	end
	return total
end

function EnemyService.spawn(
	kind: string,
	ground: Vector3,
	zone: string,
	room: string,
	hpMult: number?,
	damageMult: number?,
	levelBonus: number?
): Enemy?
	local def = EnemyConfig[kind]
	assert(def, "inimigo desconhecido: " .. kind)
	if not def.passive and EnemyService.count(zone) >= MAX_PER_ZONE then
		return nil
	end
	local model = Models.enemy(kind)
	local root = model.PrimaryPart :: BasePart
	local height = root.Position.Y
	nextId += 1
	local hp = math.floor(def.hp * (hpMult or 1))
	local enemy: Enemy = {
		id = nextId,
		kind = kind,
		def = def,
		model = model,
		root = root,
		humanoid = model:FindFirstChildOfClass("Humanoid"),
		zone = zone,
		room = room,
		hp = hp,
		maxHp = hp,
		damage = def.damage * (damageMult or 1),
		state = "idle",
		stateUntil = now() + 0.6,
		alive = true,
		burnUntil = 0,
		burnDps = 0,
		nextBurnAt = 0,
		burnSource = nil,
		data = {
			ground = ground.Y,
			hpMult = hpMult or 1,
			damageMult = damageMult or 1,
			levelBonus = levelBonus or 0,
		},
	}
	-- de frente para a entrada (+Z)
	model:PivotTo(CFrame.new(ground + Vector3.new(0, height, 0)) * CFrame.Angles(0, math.pi, 0))
	model:SetAttribute("Kind", kind)
	model:SetAttribute("Zone", zone)
	model:SetAttribute("DisplayName", def.name)
	model:SetAttribute("Level", def.level + (levelBonus or 0))
	model:SetAttribute("HP", hp)
	model:SetAttribute("MaxHP", hp)
	model:SetAttribute("State", "idle")
	model:SetAttribute("Boss", def.boss == true)
	model:SetAttribute("MiniBoss", def.miniBoss == true)
	model.Parent = folder
	if enemy.humanoid then
		root:SetNetworkOwner(nil)
	end
	CollectionService:AddTag(model, "EclipseEnemy")
	alive[enemy.id] = enemy
	PlayerService.fx(zone, { type = "spawn", position = ground })
	return enemy
end

local function die(enemy: Enemy, source: Player?)
	enemy.alive = false
	alive[enemy.id] = nil
	EnemyService.stop(enemy)
	EnemyService.setState(enemy, "dead", 0)
	for _, item in enemy.model:GetDescendants() do
		if item:IsA("BasePart") then
			item.CanCollide = false
			item.CanQuery = false
		end
	end
	enemy.root.Anchored = true
	Debris:AddItem(enemy.model, 1.2)
	PlayerService.fx(enemy.zone, { type = "death", position = enemy.root.Position, kind = enemy.kind })
	local splitInto = enemy.def.splitInto
	if splitInto then
		local ground = Vector3.new(enemy.root.Position.X, enemy.data.ground, enemy.root.Position.Z)
		for index = 1, enemy.def.splitCount or 2 do
			local side = if index % 2 == 0 then 2.5 else -2.5
			local child = EnemyService.spawn(
				splitInto,
				ground + Vector3.new(side, 0, 0),
				enemy.zone,
				enemy.room,
				enemy.data.hpMult,
				enemy.data.damageMult,
				enemy.data.levelBonus
			)
			if child then
				child.data.aggro = true
			end
		end
	end
	EnemyService.Died:Fire(enemy, source)
end

function EnemyService.damage(enemy: Enemy, amount: number, source: Player?, info: HitInfo): number
	if not enemy.alive or amount <= 0 then
		return 0
	end
	if (enemy.def.boss or enemy.def.miniBoss) and enemy.state == "stunned" then
		amount *= 1.4
	end
	amount = math.max(1, math.floor(amount + 0.5))
	local dealt = math.min(enemy.hp, amount)
	enemy.hp -= amount
	enemy.data.aggro = true
	if enemy.kind == "espantalho" then
		enemy.hp = enemy.maxHp
	end
	enemy.model:SetAttribute("HP", math.max(0, enemy.hp))
	PlayerService.fx(enemy.zone, {
		type = "hit",
		position = enemy.root.Position,
		amount = amount,
		crit = info.crit == true,
		burn = info.burnTick == true,
		model = enemy.model,
	})
	if info.knockback and info.from and not enemy.def.boss and not enemy.def.passive then
		local push = info.knockback * (if enemy.def.miniBoss then 0.3 else 1)
		local dir = Geometry.flatUnit(enemy.root.Position - info.from, Vector3.new(0, 0, -1))
		if not workspace:Raycast(enemy.root.Position, dir * (push + enemy.def.radius), raycastParams()) then
			enemy.model:PivotTo(enemy.model:GetPivot() + dir * push)
		end
	end
	if info.stun and not enemy.def.boss then
		EnemyService.stun(enemy, info.stun)
	end
	if info.burnDps and info.burnDps > 0 then
		enemy.burnUntil = now() + 3
		enemy.burnDps = info.burnDps
		enemy.burnSource = source
		if enemy.nextBurnAt < now() then
			enemy.nextBurnAt = now() + 0.5
		end
	end
	if enemy.hp <= 0 then
		die(enemy, source)
	end
	return dealt
end

-- derruba sem recompensa de golpe (os brotos quando a Mãe-Raiz cai)
function EnemyService.kill(enemy: Enemy)
	if enemy.alive then
		die(enemy, nil)
	end
end

function EnemyService.clearZone(zone: string)
	for _, enemy in EnemyService.list(zone) do
		enemy.alive = false
		alive[enemy.id] = nil
		enemy.model:Destroy()
	end
end

function EnemyService.init()
	folder = Instance.new("Folder")
	folder.Name = "EclipseEnemies"
	folder.Parent = workspace
end

local function stepProjectiles(dt: number, time: number)
	for index = #projectiles, 1, -1 do
		local shot = projectiles[index]
		local after = shot.pos + shot.dir * shot.speed * dt
		local finished = time >= shot.expires
		if not finished then
			for _, state in PlayerService.inZone(shot.enemy.zone) do
				local position = PlayerService.position(state) :: Vector3
				if math.abs(position.Y - shot.pos.Y) < 6 and Geometry.inSegment(shot.pos, after, 2.4, position, 1) then
					EnemyService.strike(shot.enemy, state, shot.damage)
					finished = true
					break
				end
			end
		end
		if not finished and blocked(shot.pos, after) then
			finished = true
		end
		if finished then
			PlayerService.fx(shot.enemy.zone, { type = "projectileEnd", id = shot.id })
			table.remove(projectiles, index)
		else
			shot.pos = after
		end
	end
end

function EnemyService.step(dt: number)
	local time = now()
	local due: { Scheduled } = {}
	for index = #scheduled, 1, -1 do
		if time >= scheduled[index].at then
			table.insert(due, 1, scheduled[index])
			table.remove(scheduled, index)
		end
	end
	for _, item in due do
		if item.enemy.alive then
			item.run()
		end
	end
	stepProjectiles(dt, time)
	thinkClock += dt
	if thinkClock < THINK then
		return
	end
	thinkClock %= THINK
	-- cópia: um inimigo pode morrer e outros nascerem durante o laço
	local thinking: { Enemy } = {}
	for _, enemy in alive do
		table.insert(thinking, enemy)
	end
	for _, enemy in thinking do
		if not enemy.alive then
			continue
		end
		if enemy.burnUntil > time and time >= enemy.nextBurnAt then
			enemy.nextBurnAt = time + 0.5
			EnemyService.damage(enemy, enemy.burnDps * 0.5, enemy.burnSource, { burnTick = true })
		end
		if enemy.alive and not (enemy.state == "stunned" and time < enemy.stateUntil) then
			BEHAVIORS[enemy.def.behavior].step(enemy, EnemyService, time)
		end
	end
end

return EnemyService
