# Etapa 7: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ReplicatedStorage > Shared > Logic > SaveData
2. ServerScriptService > Server > Services > DataService

---

## SaveData

1. **Nome:** SaveData
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > SaveData
4. **Código completo** (`src/shared/Logic/SaveData.luau`):

```lua
--!strict
--[[
@nome SaveData
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > SaveData
@etapa 7
@depende Config (Item, Progression), Logic.TalentTree, Logic.ItemMath
@testar Testes da CI: salvar, carregar e dados estragados.
@esperado Só entra o que é válido; versão desconhecida não é lida (nem sobrescrita).
]]
local DungeonConfig = require(script.Parent.Parent.Config.DungeonConfig)
local ItemConfig = require(script.Parent.Parent.Config.ItemConfig)
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)
local TalentTree = require(script.Parent.TalentTree)
local ItemMath = require(script.Parent.ItemMath)

export type Quest = { progress: number, claimed: boolean }
export type Item = {
	id: number,
	kind: string,
	slot: string,
	rarity: number,
	level: number,
	plus: number,
	affixes: { { id: string, value: number } },
	enchant: string?,
	starter: boolean?,
}
export type Profile = {
	level: number,
	xp: number,
	gold: number,
	crystals: number,
	inventory: { items: { Item }, equipped: { [string]: number }, nextId: number, fragments: number },
	quests: { [string]: Quest },
	talents: { [string]: number },
	clears: { [string]: number }, -- maior dificuldade vencida em cada mundo (0 a 3)
	best: ItemMath.Choice, -- o que o "Equipar melhor" leva em conta
}

local SaveData = {}

SaveData.VERSION = 1

local function whole(value: any, low: number, high: number, fallback: number): number
	if type(value) ~= "number" or value ~= value or math.abs(value) > 1e12 then
		return fallback
	end
	return math.clamp(math.floor(value), low, high)
end

local function item(raw: any): Item?
	if type(raw) ~= "table" or type(raw.kind) ~= "string" or type(raw.id) ~= "number" then
		return nil
	end
	local kind: string = raw.kind
	local slot = if ItemConfig.Weapons[kind] then "weapon" elseif ItemConfig.Armors[kind] then kind else nil
	if not slot or raw.slot ~= slot then
		return nil
	end
	local affixes: { { id: string, value: number } } = {}
	if type(raw.affixes) == "table" then
		for _, roll in raw.affixes do
			for _, affix in ItemConfig.Affixes do
				if
					type(roll) == "table"
					and roll.id == affix.id
					and type(roll.value) == "number"
					and roll.value == roll.value
					and #affixes < 4
				then
					table.insert(affixes, { id = affix.id, value = math.clamp(roll.value, 0, affix.max) })
				end
			end
		end
	end
	local enchant: string? = nil
	for _, known in ItemConfig.Enchants do
		if raw.enchant == known.id and slot == "weapon" then
			enchant = known.id
		end
	end
	return {
		id = whole(raw.id, 1, 1e9, 1),
		kind = kind,
		slot = slot,
		rarity = whole(raw.rarity, 1, #ItemConfig.Rarities, 1),
		level = whole(raw.level, 1, Progression.MaxLevel, 1),
		plus = whole(raw.plus, 0, ItemConfig.MaxPlus, 0),
		affixes = affixes,
		enchant = enchant,
		starter = if raw.starter == true and kind == "espada" then true else nil,
	}
end

function SaveData.encode(profile: Profile): { [string]: any }
	local items = {}
	for _, entry in profile.inventory.items do
		local copy = table.clone(entry)
		copy.affixes = {}
		for _, roll in entry.affixes do
			table.insert(copy.affixes, { id = roll.id, value = roll.value })
		end
		table.insert(items, copy)
	end
	local quests = {}
	for id, quest in profile.quests do
		quests[id] = { progress = quest.progress, claimed = quest.claimed }
	end
	return {
		version = SaveData.VERSION,
		level = profile.level,
		xp = profile.xp,
		gold = profile.gold,
		crystals = profile.crystals,
		items = items,
		equipped = table.clone(profile.inventory.equipped),
		nextId = profile.inventory.nextId,
		fragments = profile.inventory.fragments,
		quests = quests,
		talents = table.clone(profile.talents),
		clears = table.clone(profile.clears),
		best = ItemMath.choice(profile.best),
	}
end

-- nil quando não dá para confiar no que veio (outra versão ou formato estranho)
function SaveData.decode(raw: any): Profile?
	if type(raw) ~= "table" or raw.version ~= SaveData.VERSION or type(raw.items) ~= "table" then
		return nil
	end
	local items: { Item } = {}
	local byId: { [number]: Item } = {}
	local nextId = 1
	local starter = false
	for _, entry in raw.items do
		local value = item(entry)
		if value and not byId[value.id] and #items < ItemConfig.Capacity then
			byId[value.id] = value
			table.insert(items, value)
			nextId = math.max(nextId, value.id + 1)
			starter = starter or value.starter == true
		end
	end
	local equipped: { [string]: number } = {}
	if type(raw.equipped) == "table" then
		for _, slot in ItemConfig.Slots do
			local found = byId[raw.equipped[slot]]
			if found and found.slot == slot then
				equipped[slot] = found.id
			end
		end
	end
	if not starter or not equipped.weapon then
		local sword: Item? = nil
		for _, value in items do
			if value.starter then
				sword = value
			end
		end
		if not sword then
			local made: Item =
				{ id = nextId, kind = "espada", slot = "weapon", rarity = 1, level = 1, plus = 0, affixes = {}, starter = true }
			nextId += 1
			table.insert(items, made)
			sword = made
		end
		equipped.weapon = equipped.weapon or (sword :: Item).id
	end
	local quests: { [string]: Quest } = {}
	if type(raw.quests) == "table" then
		for _, quest in Progression.Quests do
			local saved = raw.quests[quest.id]
			if type(saved) == "table" then
				quests[quest.id] = { progress = whole(saved.progress, 0, quest.count, 0), claimed = saved.claimed == true }
			end
		end
	end
	local clears: { [string]: number } = {}
	for _, world in DungeonConfig.Worlds do
		local saved = if type(raw.clears) == "table" then raw.clears[world] else nil
		clears[world] = whole(saved, 0, #DungeonConfig.Order, 0)
	end
	-- quem venceu a Mãe-Raiz antes das três dificuldades começa com o Médio aberto
	local root = quests.primeira_raiz
	if root and root.progress >= 1 then
		clears.floresta = math.max(clears.floresta, 1)
	end
	local level = whole(raw.level, 1, Progression.MaxLevel, 1)
	return {
		level = level,
		xp = whole(raw.xp, 0, 1e9, 0),
		gold = whole(raw.gold, 0, 1e9, 0),
		crystals = whole(raw.crystals, 0, 1e9, 0),
		inventory = {
			items = items,
			equipped = equipped,
			nextId = whole(raw.nextId, nextId, 1e9, nextId),
			fragments = whole(raw.fragments, 0, 1e9, 0),
		},
		quests = quests,
		talents = TalentTree.clean(raw.talents, level),
		clears = clears,
		best = ItemMath.choice(raw.best),
	}
end

return SaveData
```

5. **Dependências:** Config (Item, Progression), Logic.TalentTree, Logic.ItemMath
6. **Como testar:** Testes da CI: salvar, carregar e dados estragados.
7. **Resultado esperado:** Só entra o que é válido; versão desconhecida não é lida (nem sobrescrita).

---

## DataService

1. **Nome:** DataService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > DataService
4. **Código completo** (`src/server/Services/DataService.luau`):

```lua
--!strict
--[[
@nome DataService
@tipo ModuleScript
@local ServerScriptService > Server > Services > DataService
@etapa 7
@depende Shared.Logic.SaveData, Services.PlayerService, DataStoreService
@testar No jogo publicado: ganhar ouro, sair e entrar de novo. No Studio, ligar "API Services" antes.
@esperado O progresso volta; se o carregamento falhar, a tela avisa e nada é sobrescrito.
]]
local DataStoreService = game:GetService("DataStoreService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local SaveData = require(ReplicatedStorage:WaitForChild("Shared").Logic.SaveData)
local PlayerService = require(script.Parent.PlayerService)

type State = PlayerService.State

local STORE = "EclipsePlayers_v1"
-- uma sessão que não se renova por este tempo é de um servidor que caiu
local LOCK_SECONDS = 90
local LOCK_TRIES = 6
local AUTOSAVE_SECONDS = 60

local DataService = {}

local store: DataStore? = nil
local pending = 0

local function key(player: Player): string
	return "p_" .. player.UserId
end

local function open(): DataStore?
	if not store then
		local ok, result = pcall(function()
			return DataStoreService:GetDataStore(STORE)
		end)
		if ok then
			store = result
		else
			warn("DataStore indisponível: " .. tostring(result))
		end
	end
	return store
end

-- devolve o perfil salvo (nil se for novo) e se é seguro gravar depois
function DataService.load(player: Player): (SaveData.Profile?, boolean)
	local data = open()
	if not data then
		return nil, false
	end
	local failures = 0
	for attempt = 1, LOCK_TRIES + 3 do
		local locked = false
		local ok, record = pcall(function()
			return data:UpdateAsync(key(player), function(old: any)
				local value = old or {}
				local session = value.session
				if session and session.job ~= game.JobId and os.time() - session.at < LOCK_SECONDS and attempt < LOCK_TRIES then
					locked = true
					return nil
				end
				value.session = { job = game.JobId, at = os.time() }
				return value
			end)
		end)
		if ok and not locked then
			local saved = (record :: any).profile
			if saved == nil then
				return nil, true
			end
			local profile = SaveData.decode(saved)
			return profile, profile ~= nil
		elseif ok then
			-- outro servidor ainda está gravando este jogador
			task.wait(5)
		else
			failures += 1
			warn("Falha ao carregar " .. player.UserId .. ": " .. tostring(record))
			if failures >= 3 then
				break
			end
			task.wait(2 ^ failures)
		end
	end
	return nil, false
end

-- `release` solta a sessão (o jogador saiu); um servidor que perdeu a sessão não grava
function DataService.save(state: State, release: boolean): boolean
	local data = open()
	if not data or not state.canSave then
		return false
	end
	local profile = SaveData.encode(state)
	for attempt = 1, 3 do
		local ok, err = pcall(function()
			data:UpdateAsync(key(state.player), function(old: any)
				if old and old.session and old.session.job ~= game.JobId then
					return nil
				end
				return {
					profile = profile,
					session = if release then nil else { job = game.JobId, at = os.time() },
					savedAt = os.time(),
				}
			end)
		end)
		if ok then
			return true
		end
		warn("Falha ao salvar " .. state.player.UserId .. ": " .. tostring(err))
		task.wait(2 ^ attempt)
	end
	return false
end

local function saveInBackground(state: State, release: boolean)
	pending += 1
	task.spawn(function()
		DataService.save(state, release)
		pending -= 1
	end)
end

function DataService.init()
	PlayerService.Removing:Connect(function(state: State)
		saveInBackground(state, true)
	end)
	task.spawn(function()
		while true do
			task.wait(AUTOSAVE_SECONDS)
			for _, state in PlayerService.states do
				saveInBackground(state, false)
			end
		end
	end)
	game:BindToClose(function()
		for _, state in PlayerService.states do
			saveInBackground(state, true)
		end
		local deadline = os.clock() + 25
		while pending > 0 and os.clock() < deadline do
			task.wait(0.2)
		end
	end)
end

return DataService
```

5. **Dependências:** Shared.Logic.SaveData, Services.PlayerService, DataStoreService
6. **Como testar:** No jogo publicado: ganhar ouro, sair e entrar de novo. No Studio, ligar "API Services" antes.
7. **Resultado esperado:** O progresso volta; se o carregamento falhar, a tela avisa e nada é sobrescrito.
