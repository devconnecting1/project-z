--!strict
--[[
@nome PlayerService
@tipo ModuleScript
@local ServerScriptService > Server > Services > PlayerService
@etapa 2
@depende Shared (Net, Signal, Config, Logic), World (Models, Skins)
@testar Levar dano de um inimigo, bloquear, aparar, correr até a energia acabar, subir de nível.
@esperado Vida, energia, XP, ouro e recargas mudam só no servidor e aparecem na tela; a espada aparece na mão.
]]
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local Signal = require(Shared.Signal)
local CombatConfig = require(Shared.Config.CombatConfig)
local Progression = require(Shared.Config.ProgressionConfig)
local DamageMath = require(Shared.Logic.DamageMath)
local Leveling = require(Shared.Logic.Leveling)
local ItemConfig = require(Shared.Config.ItemConfig)
local Inventory = require(Shared.Logic.Inventory)
local ItemMath = require(Shared.Logic.ItemMath)
local SaveData = require(Shared.Logic.SaveData)
local TalentTree = require(Shared.Logic.TalentTree)
local Models = require(script.Parent.Parent.World.Models)
local Skins = require(script.Parent.Parent.World.Skins)

export type QuestState = { progress: number, claimed: boolean }

export type State = {
	player: Player,
	level: number,
	xp: number,
	gold: number,
	crystals: number,
	inventory: Inventory.Inventory,
	gear: ItemMath.Totals,
	talents: TalentTree.Talents,
	best: ItemMath.Choice,
	weaponLook: string,
	hp: number,
	energy: number,
	lastSpendAt: number,
	zone: string,
	downed: boolean,
	downedUntil: number,
	combo: number,
	lastAttackAt: number,
	attackReadyAt: number,
	blocking: boolean,
	blockStartedAt: number,
	sprinting: boolean,
	dashReadyAt: number,
	invulnerableUntil: number,
	stunnedUntil: number,
	parryCritUntil: number,
	skillReadyAt: { number },
	upgrades: { [string]: number },
	offer: { string }?,
	offerDeadline: number,
	checkpoint: CFrame?,
	quests: { [string]: QuestState },
	clears: { [string]: number },
	canSave: boolean,
}

local PlayerService = {}

local SKIN_TITLE = "Rônin da Candeia"

PlayerService.states = {} :: { [Player]: State }
PlayerService.Downed = Signal.new()
PlayerService.Removing = Signal.new()

local remotes: Net.Remotes = {}
local hubSpawn = CFrame.new(0, 4, 0)

function PlayerService.now(): number
	return workspace:GetServerTimeNow()
end

function PlayerService.get(player: Player): State?
	return PlayerService.states[player]
end

function PlayerService.character(state: State): (Model?, Humanoid?, BasePart?)
	local character = state.player.Character
	if not character then
		return nil, nil, nil
	end
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	local root = character:FindFirstChild("HumanoidRootPart") :: BasePart?
	return character, humanoid, root
end

function PlayerService.position(state: State): Vector3?
	local _, _, root = PlayerService.character(state)
	return if root then root.Position else nil
end

-- vivos e de pé numa zona: alvos de inimigos, curas, recompensas
function PlayerService.inZone(zone: string): { State }
	local list: { State } = {}
	for _, state in PlayerService.states do
		if state.zone == zone and not state.downed and PlayerService.position(state) then
			table.insert(list, state)
		end
	end
	return list
end

function PlayerService.members(zone: string): { State }
	local list: { State } = {}
	for _, state in PlayerService.states do
		if state.zone == zone then
			table.insert(list, state)
		end
	end
	return list
end

function PlayerService.maxHp(state: State): number
	return DamageMath.maxHp(state.level, state.upgrades) + math.floor(state.gear.hp)
end

function PlayerService.attackPower(state: State): number
	return DamageMath.attack(state.level, state.gear.weapon + state.gear.damage, state.upgrades, state.gear.damagePct)
end

function PlayerService.fx(zone: string, payload: { [string]: any })
	for _, state in PlayerService.states do
		if state.zone == zone then
			remotes.Fx:FireClient(state.player, payload)
		end
	end
end

function PlayerService.notify(state: State, text: string, kind: string?, seconds: number?, color: Color3?)
	remotes.Notice:FireClient(state.player, { text = text, kind = kind or "toast", seconds = seconds or 3, color = color })
end

function PlayerService.sync(state: State)
	local player = state.player
	local function set(name: string, value: any)
		if player:GetAttribute(name) ~= value then
			player:SetAttribute(name, value)
		end
	end
	set("HP", math.ceil(math.max(0, state.hp)))
	set("MaxHP", PlayerService.maxHp(state))
	set("Energy", math.floor(state.energy))
	set("MaxEnergy", Progression.BaseEnergy)
	set("Level", state.level)
	set("XP", math.floor(state.xp))
	set("XPNext", Leveling.xpToNext(state.level))
	set("Gold", state.gold)
	set("Crystals", state.crystals)
	local weapon = Inventory.weapon(state.inventory)
	set("WeaponName", ItemMath.name(weapon))
	set("WeaponKind", weapon.kind)
	set("WeaponPlus", weapon.plus)
	set("Defense", state.gear.defense)
	set("Zone", state.zone)
	set("Cleared", state.clears.floresta or 0)
	set("Downed", state.downed)
	set("DownedUntil", if state.downed then state.downedUntil else 0)
	set("Blocking", state.blocking)
	set("DashReadyAt", state.dashReadyAt)
	set("Attack", math.floor(PlayerService.attackPower(state) + 0.5))
	set("Crit", CombatConfig.CritChance + DamageMath.bonus(state.upgrades, "foco") + state.gear.crit)
	for index in CombatConfig.Skills do
		set("Skill" .. index .. "ReadyAt", state.skillReadyAt[index] or 0)
	end
	local parts: { string } = {}
	for id, count in state.upgrades do
		table.insert(parts, id .. ":" .. count)
	end
	table.sort(parts)
	set("Upgrades", table.concat(parts, ","))
	set("TalentPoints", TalentTree.available(state.talents, state.level))
end

function PlayerService.walkSpeed(state: State, now: number): number
	if state.downed or now < state.stunnedUntil then
		return 0
	end
	local speed = Progression.BaseSpeed * (1 + DamageMath.bonus(state.upgrades, "velocidade") + state.gear.speed)
	if state.blocking then
		return speed * CombatConfig.Block.moveMult
	end
	if state.sprinting then
		speed *= CombatConfig.Sprint.multiplier
	end
	return speed
end

function PlayerService.spendEnergy(state: State, cost: number): boolean
	if state.energy < cost then
		return false
	end
	state.energy -= cost
	state.lastSpendAt = PlayerService.now()
	return true
end

function PlayerService.heal(state: State, amount: number): number
	if state.downed then
		return 0
	end
	local before = state.hp
	state.hp = math.min(PlayerService.maxHp(state), state.hp + amount)
	return state.hp - before
end

function PlayerService.addXp(state: State, amount: number)
	local level, xp, gained = Leveling.add(state.level, state.xp, amount)
	state.level, state.xp = level, xp
	if gained > 0 then
		state.hp = PlayerService.maxHp(state)
		PlayerService.fx(state.zone, { type = "levelup", userId = state.player.UserId })
		PlayerService.notify(state, "Nível " .. state.level .. "! +" .. gained .. " de talento", "banner", 2.5)
		local character = state.player.Character
		if character then
			Skins.nameplate(character, state.player.DisplayName, state.level, SKIN_TITLE)
		end
	end
end

-- devolve o ouro realmente recebido (a Fita da Sorte aumenta)
function PlayerService.reward(state: State, gold: number, xp: number, crystals: number): number
	local bonus = math.floor(gold * (1 + DamageMath.bonus(state.upgrades, "sorte") + state.gear.gold) + 0.5)
	state.gold += bonus
	state.crystals += crystals
	PlayerService.addXp(state, xp)
	PlayerService.sync(state)
	return bonus
end

local function setJump(humanoid: Humanoid, allowed: boolean)
	humanoid.JumpPower = if allowed then 50 else 0
	humanoid.JumpHeight = if allowed then 7.2 else 0
end

function PlayerService.down(state: State)
	if state.downed then
		return
	end
	state.hp = 0
	state.downed = true
	state.downedUntil = PlayerService.now() + 20
	state.blocking = false
	state.sprinting = false
	local _, humanoid = PlayerService.character(state)
	if humanoid then
		-- fica de joelhos (animado no cliente), sem andar nem pular
		setJump(humanoid, false)
	end
	PlayerService.sync(state)
	PlayerService.fx(state.zone, { type = "downed", userId = state.player.UserId })
	PlayerService.Downed:Fire(state)
end

function PlayerService.revive(state: State, fraction: number)
	state.downed = false
	state.hp = math.max(1, math.floor(PlayerService.maxHp(state) * fraction))
	state.invulnerableUntil = PlayerService.now() + 2
	local _, humanoid, root = PlayerService.character(state)
	if humanoid then
		setJump(humanoid, true)
	end
	local prompt = root and root:FindFirstChild("Reviver")
	if prompt then
		prompt:Destroy()
	end
	PlayerService.sync(state)
end

-- devolve o que aconteceu e quanto de dano entrou
function PlayerService.damage(state: State, amount: number): (string, number)
	local now = PlayerService.now()
	local position = PlayerService.position(state)
	if state.downed or not position then
		return "evade", 0
	end
	local taken, energy, outcome = DamageMath.incoming(amount * (1 - state.gear.defense), {
		invulnerable = now < state.invulnerableUntil,
		blocking = state.blocking,
		sinceBlock = now - state.blockStartedAt,
		ping = state.player:GetNetworkPing(),
		energy = state.energy,
	})
	state.energy = energy
	if outcome == "parry" then
		state.energy = math.min(Progression.BaseEnergy, state.energy + CombatConfig.Parry.energyRefund)
		state.parryCritUntil = now + CombatConfig.Parry.critWindow
		state.invulnerableUntil = now + 0.3
	elseif outcome == "block" then
		state.lastSpendAt = now
	elseif outcome == "guardbreak" then
		state.lastSpendAt = now
		state.blocking = false
		state.stunnedUntil = now + CombatConfig.Block.guardBreakStun
	end
	if outcome ~= "evade" then
		PlayerService.fx(state.zone, {
			type = "playerHit",
			userId = state.player.UserId,
			position = position,
			amount = taken,
			outcome = outcome,
		})
	end
	state.hp -= taken
	if state.hp <= 0 then
		PlayerService.down(state)
	end
	PlayerService.sync(state)
	return outcome, taken
end

function PlayerService.teleport(state: State, target: CFrame)
	local character, _, root = PlayerService.character(state)
	if character and root then
		root.AssemblyLinearVelocity = Vector3.zero
		character:PivotTo(target)
	end
end

function PlayerService.setZone(state: State, zone: string, checkpoint: CFrame?)
	state.zone = zone
	state.checkpoint = checkpoint
	PlayerService.sync(state)
end

function PlayerService.backToHub(state: State)
	state.upgrades = {}
	state.offer = nil
	state.downed = false
	state.blocking = false
	state.sprinting = false
	state.hp = PlayerService.maxHp(state)
	local _, humanoid = PlayerService.character(state)
	if humanoid then
		setJump(humanoid, true)
	end
	PlayerService.setZone(state, "hub", nil)
	PlayerService.teleport(state, hubSpawn)
end

-- a arma equipada vai para a mão; troca quando muda o tipo ou a raridade
local function attachWeapon(state: State, character: Model)
	local hand = character:FindFirstChild("RightHand") or character:WaitForChild("RightHand", 3)
	local offset = CFrame.new(0, -0.15, 0)
	if not hand then
		hand = character:FindFirstChild("Right Arm")
		offset = CFrame.new(0, -1, 0)
	end
	if not hand or state.player.Character ~= character then
		return
	end
	local item = Inventory.weapon(state.inventory)
	local look = item.kind .. ":" .. item.rarity .. (if item.starter then ":inicial" else "")
	local old = character:FindFirstChild("Arma")
	if old and state.weaponLook == look then
		return
	end
	if old then
		old:Destroy()
	end
	state.weaponLook = look
	local tint = if item.starter then Color3.fromRGB(255, 196, 104) else ItemConfig.Rarities[item.rarity].color
	local model = Models.weapon(item.kind, tint)
	local handle = model.PrimaryPart :: BasePart
	local weld = Instance.new("Weld")
	weld.Name = "Empunhadura"
	weld.Part0 = hand :: BasePart
	weld.Part1 = handle
	-- a arma sai para a frente da mão
	weld.C0 = offset * CFrame.Angles(math.rad(-90), 0, 0)
	weld.Parent = handle
	-- a arma já entra no jogo dentro da mão, não na origem do mapa
	model:PivotTo((hand :: BasePart).CFrame * weld.C0)
	model.Parent = character
end

-- equipamento vestido mais talentos comprados
local function bonuses(state: State): ItemMath.Totals
	return TalentTree.apply(ItemMath.totals(Inventory.equipped(state.inventory)), state.talents)
end

-- recalcula depois de qualquer mudança na mochila ou nos talentos
function PlayerService.refreshGear(state: State)
	state.gear = bonuses(state)
	state.hp = math.min(state.hp, PlayerService.maxHp(state))
	local character = state.player.Character
	if character then
		task.spawn(attachWeapon, state, character)
	end
	PlayerService.sync(state)
end

local function onCharacter(state: State, character: Model)
	local humanoid = character:WaitForChild("Humanoid", 10) :: Humanoid?
	local root = character:WaitForChild("HumanoidRootPart", 10) :: BasePart?
	if not humanoid or not root or state.player.Character ~= character then
		return
	end
	-- o samurai do jogo no lugar do avatar; o que chegar atrasado também some
	character:WaitForChild("Head", 5)
	if humanoid.RigType == Enum.HumanoidRigType.R15 then
		character:WaitForChild("LeftFoot", 5)
	end
	if state.player.Character ~= character then
		return
	end
	humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
	Skins.apply(character, "ronin")
	Skins.nameplate(character, state.player.DisplayName, state.level, SKIN_TITLE)
	character.ChildAdded:Connect(Skins.hide)
	humanoid.UseJumpPower = true
	humanoid.JumpPower = 0
	humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
	state.downed = false
	state.blocking = false
	state.sprinting = false
	state.hp = PlayerService.maxHp(state)
	task.defer(function()
		if state.checkpoint and state.zone ~= "hub" then
			PlayerService.teleport(state, state.checkpoint :: CFrame)
		end
	end)
	state.weaponLook = ""
	task.spawn(attachWeapon, state, character)
	PlayerService.sync(state)
end

-- ligado pelo Main ao DataService: devolve o perfil salvo e se é seguro gravar
PlayerService.loader = nil :: ((Player) -> (SaveData.Profile?, boolean))?
local loading: { [Player]: boolean } = {}

local function onPlayer(player: Player)
	if PlayerService.states[player] or loading[player] then
		return
	end
	local profile: SaveData.Profile? = nil
	local canSave = false
	local loader = PlayerService.loader
	if loader then
		loading[player] = true
		profile, canSave = loader(player)
		loading[player] = nil
		if player.Parent ~= Players then
			return
		end
	end
	local state: State = {
		player = player,
		level = 1,
		xp = 0,
		gold = 0,
		crystals = 0,
		inventory = Inventory.new(),
		gear = ItemMath.empty(),
		talents = {},
		weaponLook = "",
		hp = DamageMath.maxHp(1, {}),
		energy = Progression.BaseEnergy,
		lastSpendAt = 0,
		zone = "hub",
		downed = false,
		downedUntil = 0,
		combo = 0,
		lastAttackAt = 0,
		attackReadyAt = 0,
		blocking = false,
		blockStartedAt = 0,
		sprinting = false,
		dashReadyAt = 0,
		invulnerableUntil = 0,
		stunnedUntil = 0,
		parryCritUntil = 0,
		skillReadyAt = { 0, 0, 0, 0 },
		upgrades = {},
		offer = nil,
		offerDeadline = 0,
		checkpoint = nil,
		quests = {},
		clears = {},
		best = ItemMath.choice(nil),
		canSave = canSave,
	}
	if profile then
		state.level, state.xp = profile.level, profile.xp
		state.gold, state.crystals = profile.gold, profile.crystals
		state.inventory = profile.inventory
		state.quests = profile.quests
		state.talents = profile.talents
		state.clears = profile.clears
		state.best = profile.best
	end
	state.gear = bonuses(state)
	state.hp = PlayerService.maxHp(state)
	player:SetAttribute("Saving", canSave)
	PlayerService.states[player] = state
	player.CharacterAdded:Connect(function(character)
		onCharacter(state, character)
	end)
	if player.Character then
		task.spawn(onCharacter, state, player.Character)
	end
	PlayerService.sync(state)
	if not canSave then
		PlayerService.notify(state, "Não deu para carregar seu progresso: nada será salvo agora", "toast", 8)
	end
end

function PlayerService.init(serverRemotes: Net.Remotes, spawnAt: CFrame)
	remotes = serverRemotes
	hubSpawn = spawnAt
	Players.PlayerAdded:Connect(onPlayer)
	Players.PlayerRemoving:Connect(function(player)
		local state = PlayerService.states[player]
		if state then
			PlayerService.states[player] = nil
			PlayerService.Removing:Fire(state)
		end
	end)
	for _, player in Players:GetPlayers() do
		task.spawn(onPlayer, player)
	end
end

function PlayerService.step(dt: number)
	local now = PlayerService.now()
	for _, state in PlayerService.states do
		local _, humanoid, root = PlayerService.character(state)
		if humanoid and root then
			if state.sprinting and humanoid.MoveDirection.Magnitude > 0.1 then
				state.energy -= CombatConfig.Sprint.drainPerSecond * dt
				state.lastSpendAt = now
				if state.energy <= 0 then
					state.energy = 0
					state.sprinting = false
				end
			elseif now - state.lastSpendAt >= Progression.EnergyRegenDelay and not state.blocking then
				local regen = Progression.EnergyRegen * (1 + DamageMath.bonus(state.upgrades, "folego") + state.gear.energy)
				state.energy = math.min(Progression.BaseEnergy, state.energy + regen * dt)
			end
			if state.zone == "hub" and not state.downed then
				PlayerService.heal(state, PlayerService.maxHp(state) * Progression.HubHealPerSecond * dt)
			end
			local speed = PlayerService.walkSpeed(state, now)
			if math.abs(humanoid.WalkSpeed - speed) > 0.05 then
				humanoid.WalkSpeed = speed
			end
			-- caiu do mapa: volta para o último ponto seguro
			if root.Position.Y < -40 then
				PlayerService.teleport(state, state.checkpoint or hubSpawn)
			end
		end
		PlayerService.sync(state)
	end
end

return PlayerService
