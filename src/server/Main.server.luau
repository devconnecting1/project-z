--!strict
--[[
@nome Main
@tipo Script
@local ServerScriptService > Server > Main
@etapa 2
@depende Shared.Net, World.HubBuilder, Services (Data, Player, Enemy, Combat, Inventory, Talent, Party, Dungeon, Hub)
@testar Apertar Play no Studio (ou entrar no jogo publicado).
@esperado A vila é montada, os remotes aparecem e nenhum erro vermelho na saída.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Net = require(ReplicatedStorage:WaitForChild("Shared").Net)
local Server = script.Parent
local HubBuilder = require(Server.World.HubBuilder)
local PlayerService = require(Server.Services.PlayerService)
local EnemyService = require(Server.Services.EnemyService)
local CombatService = require(Server.Services.CombatService)
local DungeonService = require(Server.Services.DungeonService)
local HubService = require(Server.Services.HubService)
local InventoryService = require(Server.Services.InventoryService)
local TalentService = require(Server.Services.TalentService)
local PartyService = require(Server.Services.PartyService)
local DataService = require(Server.Services.DataService)

local remotes = Net.create()
EnemyService.init()
local hub = HubBuilder.build()
DataService.init()
PlayerService.loader = DataService.load
PlayerService.init(remotes, hub.spawn)
CombatService.init(remotes)
InventoryService.init(remotes)
TalentService.init(remotes)
PartyService.init(remotes)
DungeonService.init(remotes, hub.portals)
HubService.init(remotes, hub)

RunService.Heartbeat:Connect(function(dt: number)
	PlayerService.step(dt)
	EnemyService.step(dt)
	DungeonService.step(dt)
end)
