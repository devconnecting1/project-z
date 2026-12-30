--!strict
--[[
@nome DungeonService
@tipo ModuleScript
@local ServerScriptService > Server > Services > DungeonService
@etapa 3
@depende PlayerService, PartyService, EnemyService, World.DungeonBuilder, Logic (DungeonLayout, UpgradeRoller), Config (Dungeon, Upgrade)
@testar Ficar no círculo de um portal, limpar as salas, escolher bênçãos, derrotar a Mãe-Raiz.
@esperado Grupo entra junto, portões fecham no combate, recompensa individual, volta para a vila no fim.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local DungeonConfig = require(Shared.Config.DungeonConfig)
local UpgradeConfig = require(Shared.Config.UpgradeConfig)
local DungeonLayout = require(Shared.Logic.DungeonLayout)
local Geometry = require(Shared.Logic.Geometry)
local RateLimiter = require(Shared.Logic.RateLimiter)
local UpgradeRoller = require(Shared.Logic.UpgradeRoller)
local PlayerService = require(script.Parent.PlayerService)
local PartyService = require(script.Parent.PartyService)
local EnemyService = require(script.Parent.EnemyService)
local DungeonBuilder = require(script.Parent.Parent.World.DungeonBuilder)
local InventoryService = require(script.Parent.InventoryService)

type State = PlayerService.State
type Earned = { gold: number, xp: number, crystals: number }
type Run = {
	zone: string,
	slot: number,
	difficulty: DungeonConfig.Difficulty,
	layout: DungeonLayout.Layout,
	built: DungeonBuilder.Built,
	members: { [State]: Earned },
	partySize: number,
	status: { [string]: string },
	startedAt: number,
	trapAt: number,
	trapUp: boolean,
	hit: { [State]: boolean },
	finished: boolean,
	closeAt: number,
}

local DungeonService = {}

local remotes: Net.Remotes = {}
local runs: { [string]: Run } = {}
local portals: { [string]: BasePart } = {}
local countdown: { [string]: number } = {}
local random = Random.new()

local function now(): number
	return PlayerService.now()
end

local function runOf(state: State): Run?
	return runs[state.zone]
end

local function membersOf(run: Run): { State }
	local list: { State } = {}
	for state in run.members do
		table.insert(list, state)
	end
	table.sort(list, function(a, b)
		return a.player.UserId < b.player.UserId
	end)
	return list
end

local function banner(run: Run, text: string, seconds: number?)
	for state in run.members do
		PlayerService.notify(state, text, "banner", seconds or 3)
	end
end

local function objective(run: Run, text: string)
	for state in run.members do
		PlayerService.notify(state, text, "objective", 0)
	end
end

local function give(run: Run, state: State, gold: number, xp: number, crystals: number)
	local earned = run.members[state]
	if not earned then
		return
	end
	local received = PlayerService.reward(state, gold, xp, crystals)
	earned.gold += received
	earned.xp += xp
	earned.crystals += crystals
end

local function applyUpgrade(state: State, id: string)
	local upgrade = UpgradeConfig.ById[id]
	if not upgrade or (state.upgrades[id] or 0) >= upgrade.max then
		return
	end
	local before = PlayerService.maxHp(state)
	state.upgrades[id] = (state.upgrades[id] or 0) + 1
	local after = PlayerService.maxHp(state)
	if after > before and not state.downed then
		state.hp += after - before
	end
	PlayerService.notify(state, "Bênção: " .. upgrade.name, "toast", 2)
	PlayerService.sync(state)
end

local function sendOffer(state: State)
	local options = UpgradeRoller.roll(function()
		return random:NextNumber()
	end, state.upgrades, UpgradeConfig.Choices)
	if #options == 0 then
		return
	end
	state.offer = options
	state.offerDeadline = now() + DungeonConfig.UpgradeSeconds
	remotes.Offer:FireClient(state.player, { options = options, deadline = state.offerDeadline })
end

function DungeonService.pick(state: State, index: number)
	local options = state.offer
	if not options then
		return
	end
	local id = options[index]
	if not id then
		return
	end
	state.offer = nil
	applyUpgrade(state, id)
	remotes.Offer:FireClient(state.player, { options = {} })
end

local function freeSlot(): number?
	for slot = 1, DungeonConfig.Slots do
		if not runs["d" .. slot] then
			return slot
		end
	end
	return nil
end

-- cada jogador abre as dificuldades na ordem, vencendo a anterior
function DungeonService.unlocked(state: State, difficulty: DungeonConfig.Difficulty): boolean
	return (state.clears.floresta or 0) >= difficulty.tier - 1
end

function DungeonService.start(party: { State }, difficultyId: string): boolean
	local difficulty = DungeonConfig.Difficulties[difficultyId]
	local slot = freeSlot()
	if not difficulty or #party == 0 then
		return false
	end
	for _, state in party do
		if not DungeonService.unlocked(state, difficulty) then
			return false
		end
	end
	if not slot then
		for _, state in party do
			PlayerService.notify(state, "Todas as masmorras estão ocupadas. Tente em instantes.", "banner", 4)
		end
		return false
	end
	local zone = "d" .. slot
	local layout = DungeonLayout.generate(random:NextInteger(1, 1000000))
	local built = DungeonBuilder.build(layout, Vector3.new(1200 + (slot - 1) * DungeonConfig.SlotSpacing, 0, 0))
	local run: Run = {
		zone = zone,
		slot = slot,
		difficulty = difficulty,
		layout = layout,
		built = built,
		members = {},
		partySize = math.min(#party, DungeonConfig.MaxParty),
		status = {},
		startedAt = now(),
		trapAt = now() + DungeonConfig.Trap.period,
		trapUp = false,
		hit = {},
		finished = false,
		closeAt = 0,
	}
	runs[zone] = run

	for _, gate in built.gates do
		if gate.secret then
			-- a parede de cipós no lugar do portão
			local at = Vector3.new(gate.position.X, 0, gate.position.Z)
			local wall = EnemyService.spawn("cipoal", at, zone, "segredo")
			if wall and gate.alongX then
				wall.model:PivotTo(wall.model:GetPivot() * CFrame.Angles(0, math.pi / 2, 0))
			end
		end
	end

	for index, state in party do
		if index > DungeonConfig.MaxParty then
			break
		end
		run.members[state] = { gold = 0, xp = 0, crystals = 0 }
		state.upgrades = {}
		state.offer = nil
		state.hp = PlayerService.maxHp(state)
		state.energy = 100
		local offset = Vector3.new((index - 2.5) * 4, 0, 0)
		PlayerService.setZone(state, zone, built.entry + offset)
		PlayerService.teleport(state, built.entry + offset)
	end

	local chestRoom = layout.byId.tesouro
	local function openChest(prompt: ProximityPrompt)
		local opened: { [State]: boolean } = {}
		prompt.Triggered:Connect(function(player: Player)
			local state = PlayerService.get(player)
			if not state or opened[state] or not run.members[state] or state.downed then
				return
			end
			opened[state] = true
			local chest = DungeonConfig.Chest
			local gold = math.floor(random:NextInteger(chest.goldMin, chest.goldMax) * difficulty.reward)
			local crystals = if random:NextNumber() < chest.crystalChance then 1 else 0
			give(run, state, gold, 0, crystals)
			InventoryService.loot(state, "chest", run.difficulty.id)
			PlayerService.heal(state, PlayerService.maxHp(state) * chest.heal)
			PlayerService.sync(state)
			PlayerService.notify(
				state,
				"Baú: ouro" .. (if crystals > 0 then " e um Cristal de Eclipse" else "") .. ", e um pouco de vida",
				"toast",
				3
			)
			PlayerService.fx(zone, { type = "heal", position = PlayerService.position(state), amount = 0 })
		end)
	end
	local treasureAt = built.centers.tesouro
	if chestRoom.event == "altar" then
		local used: { [State]: boolean } = {}
		DungeonBuilder.altar(built.folder, treasureAt).Triggered:Connect(function(player: Player)
			local state = PlayerService.get(player)
			if not state or used[state] or not run.members[state] or state.downed or state.offer then
				return
			end
			local cost = math.floor(PlayerService.maxHp(state) * DungeonConfig.Altar.hpCost)
			if state.hp <= cost then
				PlayerService.notify(state, "O altar pede mais vida do que você tem", "toast", 2.5)
				return
			end
			local options = UpgradeRoller.roll(function()
				return random:NextNumber()
			end, state.upgrades, 1)
			if options[1] then
				used[state] = true
				state.hp -= cost
				applyUpgrade(state, options[1])
			end
		end)
	else
		openChest(DungeonBuilder.chest(built.folder, treasureAt))
	end
	openChest(DungeonBuilder.chest(built.folder, built.centers.segredo))

	banner(run, "Floresta Esquecida · " .. difficulty.name, 3.5)
	objective(run, "Avance pela floresta")
	return true
end

local function destroy(run: Run)
	runs[run.zone] = nil
	EnemyService.clearZone(run.zone)
	run.built.folder:Destroy()
end

function DungeonService.leave(state: State)
	local run = runOf(state)
	if not run or not run.members[state] then
		return
	end
	run.members[state] = nil
	PlayerService.backToHub(state)
	PlayerService.notify(state, "", "objective", 0)
	remotes.Offer:FireClient(state.player, { options = {} })
	if next(run.members) == nil then
		destroy(run)
	end
end

local function summary(run: Run, victory: boolean)
	local seconds = math.floor(now() - run.startedAt)
	for state, earned in run.members do
		state.offer = nil
		remotes.Offer:FireClient(state.player, { options = {} })
		remotes.Summary:FireClient(state.player, {
			victory = victory,
			difficulty = run.difficulty.name,
			seconds = seconds,
			gold = earned.gold,
			xp = earned.xp,
			crystals = earned.crystals,
			returnIn = if victory then DungeonConfig.ReturnSeconds else 8,
		})
	end
end

local function finish(run: Run, victory: boolean)
	if run.finished then
		return
	end
	run.finished = true
	for state in run.members do
		if state.downed then
			PlayerService.revive(state, 0.5)
		end
		if victory then
			give(run, state, math.floor(80 * run.difficulty.reward), math.floor(120 * run.difficulty.reward), 1)
			local tier = run.difficulty.tier
			if (state.clears.floresta or 0) < tier then
				state.clears.floresta = tier
				local following = DungeonConfig.Order[tier + 1]
				if following then
					local name = DungeonConfig.Difficulties[following].name
					PlayerService.notify(state, name .. " liberado na Floresta Esquecida!", "toast", 5)
				end
				PlayerService.sync(state)
			end
		end
	end
	objective(run, if victory then "A Mãe-Raiz caiu!" else "A floresta venceu desta vez")
	summary(run, victory)
	run.closeAt = now() + (if victory then DungeonConfig.ReturnSeconds else 8)
end

local function onDowned(state: State)
	local run = runOf(state)
	if not run or not run.members[state] then
		-- na vila ninguém fica caído
		if state.zone == "hub" then
			PlayerService.revive(state, 1)
		end
		return
	end
	local standing = false
	for other in run.members do
		if not other.downed then
			standing = true
		end
	end
	if not standing then
		finish(run, false)
		return
	end
	PlayerService.notify(state, "Você caiu! Um aliado pode te levantar.", "banner", 4)
	local _, _, root = PlayerService.character(state)
	if not root then
		return
	end
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "Reviver"
	prompt.ActionText = "Levantar"
	prompt.ObjectText = state.player.DisplayName
	prompt.HoldDuration = DungeonConfig.Downed.reviveHold
	prompt.MaxActivationDistance = 8
	prompt.RequiresLineOfSight = false
	prompt.Parent = root
	prompt.Triggered:Connect(function(helper: Player)
		local ally = PlayerService.get(helper)
		if ally and ally ~= state and not ally.downed and run.members[ally] and state.downed then
			prompt:Destroy()
			PlayerService.revive(state, DungeonConfig.Downed.reviveHp)
			PlayerService.notify(state, ally.player.DisplayName .. " te levantou", "toast", 2)
		end
	end)
end

local function roomEnemies(run: Run, room: DungeonLayout.Room)
	local center = run.built.centers[room.id]
	local size = run.partySize
	local hp = run.difficulty.hp * (1 + DungeonConfig.PartyHpPerExtra * (size - 1))
	local damage = run.difficulty.damage * (1 + DungeonConfig.PartyDamagePerExtra * (size - 1))
	for _, spawn in room.enemies do
		local at = center + Vector3.new(spawn.x, 0, spawn.z)
		EnemyService.spawn(spawn.kind, at, run.zone, room.id, hp, damage, run.difficulty.level)
	end
end

local function setRoomGates(run: Run, roomId: string, closed: boolean)
	for _, gate in run.built.gates do
		if not gate.secret and (gate.a == roomId or gate.b == roomId) then
			DungeonBuilder.setGate(gate, closed)
		end
	end
end

local ROOM_HINTS: { [string]: string } = {
	combat = "Derrote os inimigos",
	miniboss = "Derrote o Cavaleiro Musgoso",
	boss = "Derrote a Mãe-Raiz",
}

local function activate(run: Run, room: DungeonLayout.Room)
	run.status[room.id] = "active"
	setRoomGates(run, room.id, true)
	local center = run.built.centers[room.id]
	local half = DungeonConfig.RoomSize / 2 - 2
	for state in run.members do
		state.checkpoint = CFrame.new(center + Vector3.new(0, 4, half - 4))
		local position = PlayerService.position(state)
		if position and (math.abs(position.X - center.X) > half or math.abs(position.Z - center.Z) > half) then
			PlayerService.teleport(state, state.checkpoint :: CFrame)
		end
	end
	roomEnemies(run, room)
	objective(run, ROOM_HINTS[room.kind] or "")
	if room.kind == "boss" then
		banner(run, "Mãe-Raiz", 3)
	end
end

local function clear(run: Run, room: DungeonLayout.Room)
	run.status[room.id] = "clear"
	setRoomGates(run, room.id, false)
	if room.kind == "boss" then
		finish(run, true)
		return
	end
	banner(run, "Sala limpa!", 2)
	objective(run, "Siga em frente")
	for state in run.members do
		if state.downed then
			PlayerService.revive(state, DungeonConfig.Downed.reviveHp)
		end
		if state.offer then
			DungeonService.pick(state, 1)
		end
		sendOffer(state)
	end
end

local function stepTraps(run: Run, time: number)
	local trap = DungeonConfig.Trap
	local warning = time >= run.trapAt - trap.warn and time < run.trapAt
	local up = time >= run.trapAt and time < run.trapAt + trap.up
	if time >= run.trapAt + trap.up then
		run.trapAt = time + trap.period
		run.hit = {}
	end
	for _, plate in run.built.plates do
		local row = plate:GetAttribute("Row") :: number
		local offRow = row == 2 -- a fileira do meio pisca em outro ritmo
		local active = if offRow then false else up
		local color = if active
			then Color3.fromRGB(214, 72, 84)
			elseif warning and not offRow then Color3.fromRGB(150, 72, 80)
			else Color3.fromRGB(70, 62, 70)
		if plate.Color ~= color then
			plate.Color = color
			plate.Size = Vector3.new(plate.Size.X, if active then 1.6 else 0.3, plate.Size.Z)
		end
		if active then
			for state in run.members do
				local position = PlayerService.position(state)
				if position and not run.hit[state] and not state.downed then
					local local_ = plate.CFrame:PointToObjectSpace(position)
					if math.abs(local_.X) < plate.Size.X / 2 and math.abs(local_.Z) < plate.Size.Z / 2 then
						run.hit[state] = true
						PlayerService.damage(state, trap.damage * run.difficulty.damage)
					end
				end
			end
		end
	end
end

local function stepRun(run: Run, time: number)
	if run.finished then
		if time >= run.closeAt then
			for _, state in membersOf(run) do
				DungeonService.leave(state)
			end
		end
		return
	end
	local half = DungeonConfig.RoomSize / 2 - 3
	for _, room in run.layout.rooms do
		local status = run.status[room.id]
		if room.kind == "combat" or room.kind == "miniboss" or room.kind == "boss" then
			if status == nil then
				local center = run.built.centers[room.id]
				for state in run.members do
					local position = PlayerService.position(state)
					if
						position
						and not state.downed
						and math.abs(position.X - center.X) < half
						and math.abs(position.Z - center.Z) < half
					then
						activate(run, room)
						break
					end
				end
			elseif status == "active" and EnemyService.count(run.zone, room.id) == 0 then
				clear(run, room)
				if run.finished then
					return
				end
			end
		end
	end
	stepTraps(run, time)
	for state in run.members do
		if state.downed and time >= state.downedUntil then
			PlayerService.notify(state, "Você voltou para a vila", "banner", 3)
			DungeonService.leave(state)
		elseif state.offer and time >= state.offerDeadline then
			DungeonService.pick(state, 1)
		end
	end
end

local function withGroups(standing: { State }): { State }
	local party: { State } = {}
	local added: { [State]: boolean } = {}
	local function add(state: State)
		if not added[state] then
			added[state] = true
			table.insert(party, state)
		end
	end
	for _, state in standing do
		local group = PartyService.following(state)
		if #group > 1 then
			for _, member in group do
				add(member)
			end
		end
	end
	for _, state in standing do
		add(state)
	end
	return party
end

-- tira do círculo quem ainda não abriu a dificuldade; um grupo só entra se todos abriram
local function onlyUnlocked(standing: { State }, difficulty: DungeonConfig.Difficulty): { State }
	local blocked: { [number]: State } = {}
	for _, state in standing do
		if not DungeonService.unlocked(state, difficulty) then
			blocked[PartyService.key(state)] = state
		end
	end
	local previous = DungeonConfig.Difficulties[DungeonConfig.Order[difficulty.tier - 1] or ""]
	local allowed: { State } = {}
	for _, state in standing do
		local locked = blocked[PartyService.key(state)]
		if not locked then
			table.insert(allowed, state)
		elseif previous then
			local who = if locked == state
				then "Vença o " .. previous.name .. " para abrir o " .. difficulty.name
				else locked.player.DisplayName .. " ainda não venceu o " .. previous.name
			PlayerService.notify(state, who, "portal", 0.6)
		end
	end
	return allowed
end

local function stepPortals(time: number)
	for id, pad in portals do
		local standing: { State } = {}
		for _, state in PlayerService.inZone("hub") do
			local position = PlayerService.position(state) :: Vector3
			if Geometry.inCircle(pad.Position, pad.Size.X / 2, position, 0) and math.abs(position.Y - pad.Position.Y) < 8 then
				table.insert(standing, state)
			end
		end
		table.sort(standing, function(a, b)
			return a.player.UserId < b.player.UserId
		end)
		-- o líder no círculo leva o grupo inteiro; o grupo tem a preferência das vagas
		standing = withGroups(standing)
		standing = onlyUnlocked(standing, DungeonConfig.Difficulties[id])
		if #standing == 0 then
			countdown[id] = nil
		else
			local deadline = countdown[id]
			if not deadline then
				local alone = #PlayerService.members("hub") == 1
				deadline = time + (if alone then 3 else DungeonConfig.PortalCountdown)
				countdown[id] = deadline
			end
			if #standing >= DungeonConfig.MaxParty then
				deadline = math.min(deadline, time + 2)
				countdown[id] = deadline
			end
			local left = math.max(0, math.ceil(deadline - time))
			for _, state in standing do
				PlayerService.notify(
					state,
					"Entrando em " .. left .. " s · " .. #standing .. "/" .. DungeonConfig.MaxParty,
					"portal",
					0.6
				)
			end
			if time >= deadline then
				countdown[id] = nil
				DungeonService.start(standing, id)
			end
		end
	end
end

local portalClock = 0

function DungeonService.step(dt: number)
	local time = now()
	portalClock += dt
	if portalClock >= 0.25 then
		portalClock = 0
		stepPortals(time)
	end
	for _, run in runs do
		stepRun(run, time)
	end
end

-- para os testes e para o HubService
function DungeonService.runs(): { [string]: Run }
	return runs
end

function DungeonService.init(serverRemotes: Net.Remotes, hubPortals: { [string]: BasePart })
	remotes = serverRemotes
	portals = hubPortals
	PlayerService.Downed:Connect(onDowned)
	PlayerService.Removing:Connect(function(state: State)
		local run = runOf(state)
		if run then
			run.members[state] = nil
			if next(run.members) == nil then
				destroy(run)
			end
		end
	end)
	EnemyService.Died:Connect(function(enemy: EnemyService.Enemy)
		local run = runs[enemy.zone]
		if not run or enemy.def.passive then
			if run and enemy.kind == "cipoal" then
				banner(run, "Passagem secreta!", 2.5)
			end
			return
		end
		if enemy.def.boss then
			for _, other in EnemyService.list(enemy.zone) do
				if other.room == enemy.room and not other.def.passive then
					EnemyService.kill(other)
				end
			end
		end
		for state in run.members do
			give(
				run,
				state,
				math.floor(enemy.def.gold * run.difficulty.reward),
				math.floor(enemy.def.xp * run.difficulty.reward),
				math.floor((enemy.def.crystals or 0) * run.difficulty.reward)
			)
			-- cada um recebe o próprio item
			local source = if enemy.def.boss then "boss" elseif enemy.def.miniBoss then "miniboss" else "enemy"
			InventoryService.loot(state, source, run.difficulty.id)
		end
	end)
	local limiter = RateLimiter.new(5, 10, os.clock)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if kind ~= "pick" and kind ~= "leave" then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) then
			return
		end
		if kind == "pick" and type(value) == "number" then
			DungeonService.pick(state, value)
		elseif kind == "leave" then
			DungeonService.leave(state)
		end
	end)
end

return DungeonService
