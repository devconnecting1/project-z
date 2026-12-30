--!strict
--[[
@nome TouchController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > TouchController
@etapa 2
@depende ActionController, HudController, PanelController, UI (Theme, PixelIcon)
@testar No celular: segurar a espada, o escudo, usar esquiva, correr, habilidades e mochila.
@esperado Botões redondos à direita, com recarga visível, sem cobrir a alavanca nem as barras.
]]
local UserInputService = game:GetService("UserInputService")

local UI = script.Parent.Parent.UI
local Theme = require(UI.Theme)
local PixelIcon = require(UI.PixelIcon)
local Widgets = require(UI.Widgets)
local ActionController = require(script.Parent.ActionController)
local HudController = require(script.Parent.HudController)
local PanelController = require(script.Parent.PanelController)

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local CombatConfig = require(ReplicatedStorage:WaitForChild("Shared").Config.CombatConfig)

local TouchController = {}

local holds: { [InputObject]: () -> () } = {}
local sprinting = false

local function button(
	parent: GuiObject,
	icon: string,
	size: number,
	fromRight: number,
	fromBottom: number,
	color: Color3
): ImageButton
	local hit = Instance.new("ImageButton")
	hit.Name = "Botao_" .. icon
	hit.Image = ""
	hit.AutoButtonColor = false
	hit.BackgroundColor3 = Theme.panel
	hit.BackgroundTransparency = 0.2
	hit.AnchorPoint = Vector2.new(0.5, 0.5)
	hit.Position = UDim2.new(1, -fromRight, 1, -fromBottom)
	hit.Size = UDim2.fromOffset(size, size)
	Widgets.corner(hit, size)
	Widgets.stroke(hit, color, 3, 0.15)
	PixelIcon.draw(hit, icon, 0.55)
	hit.Parent = parent
	return hit
end

local function onHold(target: GuiButton, press: () -> (), release: () -> ())
	target.InputBegan:Connect(function(input: InputObject)
		if input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1 then
			holds[input] = release
			press()
		end
	end)
end

function TouchController.start()
	if not HudController.touchOnly() then
		return
	end
	local layer = Widgets.frame({
		Name = "Toque",
		AnchorPoint = Vector2.new(1, 1),
		Position = UDim2.fromScale(1, 1),
		BackgroundTransparency = 1,
		Parent = HudController.gui(),
	})
	-- encolhe em telas baixas; a camada cresce para continuar presa no canto
	local scale = Instance.new("UIScale")
	scale.Parent = layer
	local function rescale()
		local camera = workspace.CurrentCamera
		local height = if camera then camera.ViewportSize.Y else 420
		scale.Scale = math.clamp(height / 430, 0.72, 1.2)
		layer.Size = UDim2.fromScale(1 / scale.Scale, 1 / scale.Scale)
	end
	rescale()
	local camera = workspace.CurrentCamera
	if camera then
		camera:GetPropertyChangedSignal("ViewportSize"):Connect(rescale)
	end

	-- o ataque é o maior, no canto
	onHold(button(layer, "espada", 108, 96, 118, Theme.gold), function()
		ActionController.hold(true)
	end, function()
		ActionController.hold(false)
	end)
	onHold(button(layer, "escudo", 74, 72, 232, Theme.cream), function()
		ActionController.block(true)
	end, function()
		ActionController.block(false)
	end)
	local dash = button(layer, "vento", 74, 204, 80, Theme.energy)
	onHold(dash, ActionController.dash, function() end)
	HudController.addCooldown(dash, "DashReadyAt", function()
		return CombatConfig.Dash.cooldown
	end)
	local run = button(layer, "bota", 58, 196, 172, Theme.muted)
	run.Activated:Connect(function()
		sprinting = not sprinting
		ActionController.sprint(sprinting)
		run.BackgroundColor3 = if sprinting then Theme.energy else Theme.panel
	end)

	local spots = { { 300, 70 }, { 290, 150 }, { 240, 232 }, { 162, 290 } }
	for index, info in CombatConfig.Skills do
		local spot = spots[index]
		local skill = button(layer, HudController.skillIcons[index], 62, spot[1], spot[2], Theme.purple)
		onHold(skill, function()
			ActionController.skill(index)
		end, function() end)
		HudController.addCooldown(skill, "Skill" .. index .. "ReadyAt", function()
			return info.cooldown
		end)
	end

	local bag = button(layer, "mochila", 54, 42, 0, Theme.gold)
	bag.AnchorPoint = Vector2.new(1, 0)
	bag.Position = UDim2.new(1, -14, 0, 6) -- acima do escudo
	bag.Activated:Connect(PanelController.toggleCharacter)

	UserInputService.InputEnded:Connect(function(input: InputObject)
		local release = holds[input]
		if release then
			holds[input] = nil
			release()
		end
	end)
end

return TouchController
