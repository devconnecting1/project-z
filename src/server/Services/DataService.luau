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
