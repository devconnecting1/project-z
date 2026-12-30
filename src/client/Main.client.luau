--!strict
--[[
@nome Main
@tipo LocalScript
@local StarterPlayer > StarterPlayerScripts > Client > Main
@etapa 2
@depende Net e todos os Controllers
@testar Entrar no jogo: a câmera de cima assume, o HUD aparece e os controles respondem.
@esperado Nenhum erro vermelho; PC e celular recebem a interface certa.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local StarterGui = game:GetService("StarterGui")

local Net = require(ReplicatedStorage:WaitForChild("Shared").Net)
local Controllers = script.Parent.Controllers
local ActionController = require(Controllers.ActionController)
local AnimationController = require(Controllers.AnimationController)
local CameraController = require(Controllers.CameraController)
local EffectsController = require(Controllers.EffectsController)
local HudController = require(Controllers.HudController)
local InputController = require(Controllers.InputController)
local PanelController = require(Controllers.PanelController)
local TouchController = require(Controllers.TouchController)

local remotes = Net.wait()
local settings = { sound = true, shake = true }

-- 1 a 4 e Tab são nossos; a barra de vida padrão dá lugar à nossa
for _, gui in { Enum.CoreGuiType.Backpack, Enum.CoreGuiType.Health, Enum.CoreGuiType.PlayerList } do
	StarterGui:SetCoreGuiEnabled(gui, false)
end

CameraController.start(settings)
AnimationController.start()
EffectsController.start(settings)
HudController.start()
PanelController.start(remotes, settings)
ActionController.start(remotes)
InputController.start()
TouchController.start()

remotes.Fx.OnClientEvent:Connect(EffectsController.handle)
remotes.Notice.OnClientEvent:Connect(HudController.notice)
