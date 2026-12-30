--!strict
--[[
@nome HudController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > HudController
@etapa 2
@depende UI (Theme, Widgets, PixelIcon), Config.CombatConfig, evento Notice e atributos do jogador
@testar Entrar na masmorra, levar dano, usar habilidades, enfrentar o chefe, cair.
@esperado Vida, energia, XP, nível, ouro, cristais, objetivo, barra do chefe, vida sobre os inimigos e recargas.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local UI = script.Parent.Parent.UI
local Theme = require(UI.Theme)
local Widgets = require(UI.Widgets)
local PixelIcon = require(UI.PixelIcon)
local CombatConfig = require(ReplicatedStorage:WaitForChild("Shared").Config.CombatConfig)

local SKILL_ICONS = { "redemoinho", "lua", "sol", "aurora" }

local HudController = {}
HudController.skillIcons = SKILL_ICONS

local player = Players.LocalPlayer
local gui: ScreenGui
local scale: UIScale
local hpBar: Widgets.Bar
local energyBar: Widgets.Bar
local xpBar: Widgets.Bar
local bossBar: Widgets.Bar
local bossName: TextLabel
local bossFrame: Frame
local levelLabel: TextLabel
local goldLabel: TextLabel
local crystalLabel: TextLabel
local objectiveLabel: TextLabel
local bannerLabel: TextLabel
local toastList: Frame
local portalLabel: TextLabel
local allyList: Frame
local allyRows: { [number]: { frame: Frame, bar: Widgets.Bar } } = {}
local allyClock = 0
local damageFlash: Frame
local downedFrame: Frame
local downedLabel: TextLabel
local bannerToken = 0
local portalUntil = 0
local cooldowns: { { update: (number, number) -> (), ready: string, total: () -> number } } = {}
local enemyBars: { [Model]: BillboardGui } = {}

local function attr(name: string): number
	local value = player:GetAttribute(name)
	return if type(value) == "number" then value else 0
end

function HudController.touchOnly(): boolean
	return UserInputService.TouchEnabled and not UserInputService.MouseEnabled
end

function HudController.gui(): ScreenGui
	return gui
end

-- uma habilidade (ou a esquiva) mostra a sombra de recarga sobre `button`
function HudController.addCooldown(button: GuiObject, readyAttribute: string, total: () -> number)
	table.insert(cooldowns, { update = Widgets.cooldown(button), ready = readyAttribute, total = total })
end

local function refresh()
	local maxHp = math.max(1, attr("MaxHP"))
	hpBar.set(attr("HP") / maxHp, attr("HP") .. " / " .. maxHp)
	energyBar.set(attr("Energy") / math.max(1, attr("MaxEnergy")), "")
	xpBar.set(attr("XP") / math.max(1, attr("XPNext")), "")
	levelLabel.Text = "Nv " .. math.max(1, attr("Level"))
	goldLabel.Text = tostring(attr("Gold"))
	crystalLabel.Text = tostring(attr("Crystals"))
	downedFrame.Visible = player:GetAttribute("Downed") == true
end

-- quem é do grupo, ou está na mesma masmorra, aparece com a barra de vida
local function updateAllies()
	local party = attr("Party")
	local zone = player:GetAttribute("Zone")
	local seen: { [number]: boolean } = {}
	for _, other in Players:GetPlayers() do
		local grouped = party ~= 0 and other:GetAttribute("Party") == party
		local together = zone ~= "hub" and other:GetAttribute("Zone") == zone
		if other ~= player and (grouped or together) then
			local id = other.UserId
			seen[id] = true
			local row = allyRows[id]
			if not row then
				local frame = Widgets.frame({
					Name = "Aliado_" .. id,
					BackgroundTransparency = 1,
					Size = UDim2.new(1, 0, 0, 30),
					Parent = allyList,
				})
				Widgets.label(other.DisplayName, 13, Theme.cream, Theme.bold, {
					Size = UDim2.new(1, 0, 0, 16),
					TextXAlignment = Enum.TextXAlignment.Left,
					TextStrokeTransparency = 0.4,
					Parent = frame,
				})
				local bar =
					Widgets.bar(Theme.hp, { Size = UDim2.new(1, 0, 0, 10), Position = UDim2.fromOffset(0, 18), Parent = frame })
				row = { frame = frame, bar = bar }
				allyRows[id] = row
			end
			local shown = row :: { frame: Frame, bar: Widgets.Bar }
			local hp, maxHp = other:GetAttribute("HP"), other:GetAttribute("MaxHP")
			if type(hp) == "number" and type(maxHp) == "number" then
				shown.bar.set(hp / math.max(1, maxHp), "")
			end
		end
	end
	for id, row in allyRows do
		if not seen[id] then
			row.frame:Destroy()
			allyRows[id] = nil
		end
	end
end

function HudController.flash()
	damageFlash.BackgroundTransparency = 0.72
	TweenService:Create(damageFlash, TweenInfo.new(0.4), { BackgroundTransparency = 1 }):Play()
end

local function toast(text: string, seconds: number, color: Color3?)
	local label = Widgets.label(text, 16, color or Theme.cream, Theme.body, {
		Size = UDim2.new(1, 0, 0, 32),
		BackgroundTransparency = 0.15,
		BackgroundColor3 = Theme.panel,
		Parent = toastList,
	})
	Widgets.corner(label, 6)
	task.delay(seconds, function()
		label:Destroy()
	end)
end

function HudController.notice(data: { text: string, kind: string, seconds: number, color: Color3? })
	if data.kind == "objective" then
		objectiveLabel.Text = data.text
		objectiveLabel.Visible = data.text ~= ""
	elseif data.kind == "banner" then
		bannerToken += 1
		local token = bannerToken
		bannerLabel.Text = data.text
		bannerLabel.TextTransparency = 0
		bannerLabel.TextStrokeTransparency = 0.3
		bannerLabel.Visible = true
		task.delay(data.seconds, function()
			if token == bannerToken then
				bannerLabel.Visible = false
			end
		end)
	elseif data.kind == "portal" then
		portalLabel.Text = data.text
		portalLabel.Visible = true
		portalUntil = os.clock() + data.seconds
	elseif data.text ~= "" then
		toast(data.text, data.seconds, data.color)
	end
end

local function addEnemyBar(instance: Instance)
	local model = instance :: Model
	local root = model.PrimaryPart or model:WaitForChild("HumanoidRootPart", 5) :: BasePart?
	if not root or model:GetAttribute("Boss") == true or model:GetAttribute("Kind") == "cipoal" then
		return
	end
	local billboard = Instance.new("BillboardGui")
	billboard.Name = "Vida"
	billboard.Size = UDim2.fromOffset(130, 22)
	billboard.StudsOffsetWorldSpace = Vector3.new(0, if model:GetAttribute("MiniBoss") == true then 6.5 else 4.4, 0)
	billboard.AlwaysOnTop = true
	billboard.MaxDistance = 70
	billboard.Adornee = root
	local text = tostring(model:GetAttribute("DisplayName") or "") .. "  Nv. " .. tostring(model:GetAttribute("Level") or 1)
	local name = Widgets.label(text, 11, Theme.cream, Theme.body, {
		Size = UDim2.new(1, 0, 0, 12),
		TextStrokeTransparency = 0.3,
		Parent = billboard,
	})
	name.TextWrapped = false
	local bar =
		Widgets.bar(Theme.hp, { Size = UDim2.new(0, 72, 0, 7), Position = UDim2.new(0.5, -36, 0, 13), Parent = billboard })
	local function update()
		bar.set((model:GetAttribute("HP") :: number? or 0) / math.max(1, model:GetAttribute("MaxHP") :: number? or 1), "")
		billboard.Enabled = model:GetAttribute("State") ~= "dead"
	end
	model:GetAttributeChangedSignal("HP"):Connect(update)
	model:GetAttributeChangedSignal("State"):Connect(update)
	update()
	billboard.Parent = gui
	enemyBars[model] = billboard
end

local function updateBoss()
	local zone = player:GetAttribute("Zone")
	local found: Model? = nil
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		local model = instance :: Model
		if
			(model:GetAttribute("Boss") == true or model:GetAttribute("MiniBoss") == true)
			and model:GetAttribute("Zone") == zone
			and model:GetAttribute("State") ~= "dead"
		then
			found = model
		end
	end
	bossFrame.Visible = found ~= nil
	if found then
		local hp = found:GetAttribute("HP") :: number? or 0
		local maxHp = found:GetAttribute("MaxHP") :: number? or 1
		bossName.Text = tostring(found:GetAttribute("DisplayName"))
			.. "  Nv. "
			.. tostring(found:GetAttribute("Level") or 1)
			.. (if found:GetAttribute("Phase") == 2 then " · Fase 2" else "")
		bossBar.set(hp / math.max(1, maxHp), "")
	end
end

local function rescale()
	local camera = workspace.CurrentCamera
	if camera then
		local size = camera.ViewportSize
		scale.Scale = math.clamp(math.min(size.X / 1100, size.Y / 680), 0.62, 1.15)
	end
end

local function skillBar(parent: GuiObject)
	local holder = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 1),
		Position = UDim2.new(0.5, 0, 1, -118),
		Size = UDim2.fromOffset(330, 62),
		Parent = parent,
	})
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center
	layout.Padding = UDim.new(0, 8)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = holder
	local function slot(order: number, icon: string, key: string): Frame
		local box = Widgets.panel({ Size = UDim2.fromOffset(58, 58), LayoutOrder = order, Parent = holder })
		PixelIcon.draw(box, icon)
		Widgets.label(
			key,
			12,
			Theme.gold,
			Theme.bold,
			{ Size = UDim2.fromOffset(18, 16), Position = UDim2.fromOffset(2, 1), ZIndex = 8, Parent = box }
		)
		return box
	end
	for index, info in CombatConfig.Skills do
		local box = slot(index, SKILL_ICONS[index], tostring(index))
		HudController.addCooldown(box, "Skill" .. index .. "ReadyAt", function()
			return info.cooldown
		end)
	end
	HudController.addCooldown(slot(5, "vento", "Q"), "DashReadyAt", function()
		return CombatConfig.Dash.cooldown
	end)
end

-- portais: cada jogador vê quais dificuldades ainda estão trancadas para ele
local function portalSign(pad: Instance)
	local plate = pad:WaitForChild("Placa", 10)
	local label = plate and plate:FindFirstChildOfClass("TextLabel")
	if not label or not pad:IsA("BasePart") then
		return
	end
	local title, color = label.Text, pad.Color
	local function update()
		local locked = (player:GetAttribute("Cleared") :: number? or 0) < (pad:GetAttribute("Tier") :: number? or 1) - 1
		label.Text = if locked then title .. " (trancado)" else title
		pad.Color = if locked then Color3.fromRGB(110, 108, 120) else color
	end
	player:GetAttributeChangedSignal("Cleared"):Connect(update)
	update()
end

function HudController.start()
	for _, pad in CollectionService:GetTagged("EclipsePortal") do
		task.spawn(portalSign, pad)
	end
	CollectionService:GetInstanceAddedSignal("EclipsePortal"):Connect(portalSign)
	gui = Instance.new("ScreenGui")
	gui.Name = "EclipseHud"
	gui.ResetOnSpawn = false
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	gui.DisplayOrder = 5

	damageFlash =
		Widgets.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = Theme.hp, BackgroundTransparency = 1, Parent = gui })

	local root = Widgets.frame({ Name = "Raiz", Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Parent = gui })
	scale = Instance.new("UIScale")
	scale.Parent = root

	-- barras, embaixo no centro
	local bottom = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 1),
		Position = UDim2.new(0.5, 0, 1, -14),
		Size = UDim2.fromOffset(360, 92),
		Parent = root,
	})
	local badge = Widgets.panel({ Size = UDim2.fromOffset(74, 26), Position = UDim2.fromOffset(0, 0), Parent = bottom })
	levelLabel = Widgets.label("Nv 1", 15, Theme.gold, Theme.bold, { Size = UDim2.fromScale(1, 1), Parent = badge })
	xpBar = Widgets.bar(Theme.xp, { Size = UDim2.new(1, -84, 0, 10), Position = UDim2.fromOffset(84, 8), Parent = bottom })
	hpBar = Widgets.bar(Theme.hp, { Size = UDim2.new(1, 0, 0, 28), Position = UDim2.fromOffset(0, 32), Parent = bottom })
	energyBar = Widgets.bar(Theme.energy, { Size = UDim2.new(1, 0, 0, 14), Position = UDim2.fromOffset(0, 66), Parent = bottom })

	-- moedas, no alto à esquerda (abaixo da barra do Roblox)
	local purse = Widgets.panel({
		Position = UDim2.fromOffset(12, 8),
		Size = UDim2.fromOffset(190, 34),
		BackgroundTransparency = 0.15,
		Parent = root,
	})
	local coin = Widgets.frame({
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(6, 4),
		Size = UDim2.fromOffset(26, 26),
		Parent = purse,
	})
	PixelIcon.draw(coin, "moeda", 1)
	goldLabel = Widgets.label("0", 16, Theme.cream, Theme.bold, {
		Position = UDim2.fromOffset(36, 0),
		Size = UDim2.fromOffset(62, 34),
		TextXAlignment = Enum.TextXAlignment.Left,
		Parent = purse,
	})
	local gem = Widgets.frame({
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(104, 4),
		Size = UDim2.fromOffset(26, 26),
		Parent = purse,
	})
	PixelIcon.draw(gem, "cristal", 1)
	crystalLabel = Widgets.label("0", 16, Theme.cream, Theme.bold, {
		Position = UDim2.fromOffset(134, 0),
		Size = UDim2.fromOffset(52, 34),
		TextXAlignment = Enum.TextXAlignment.Left,
		Parent = purse,
	})

	objectiveLabel = Widgets.label("", 17, Theme.cream, Theme.body, {
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, 8),
		Size = UDim2.fromOffset(420, 24),
		TextStrokeTransparency = 0.3,
		Visible = false,
		Parent = root,
	})
	bossFrame = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, 36),
		Size = UDim2.fromOffset(460, 40),
		Visible = false,
		Parent = root,
	})
	bossName = Widgets.label(
		"",
		18,
		Theme.gold,
		Theme.title,
		{ Size = UDim2.new(1, 0, 0, 22), TextStrokeTransparency = 0.3, Parent = bossFrame }
	)
	bossBar = Widgets.bar(Theme.purple, { Size = UDim2.new(1, 0, 0, 14), Position = UDim2.fromOffset(0, 24), Parent = bossFrame })

	bannerLabel = Widgets.label("", 34, Theme.gold, Theme.title, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.3),
		Size = UDim2.fromOffset(680, 90),
		Visible = false,
		Parent = root,
	})
	portalLabel = Widgets.label("", 22, Theme.cream, Theme.title, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.4),
		Size = UDim2.fromOffset(520, 40),
		TextStrokeTransparency = 0.2,
		Visible = false,
		Parent = root,
	})
	toastList = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0, 0),
		Position = UDim2.fromOffset(12, 50),
		Size = UDim2.fromOffset(280, 180),
		Parent = root,
	})
	local toastLayout = Instance.new("UIListLayout")
	toastLayout.Padding = UDim.new(0, 6)
	toastLayout.Parent = toastList

	allyList = Widgets.frame({
		Name = "Grupo",
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(12, 240),
		Size = UDim2.fromOffset(150, 140),
		Parent = root,
	})
	local allyLayout = Instance.new("UIListLayout")
	allyLayout.Padding = UDim.new(0, 4)
	allyLayout.Parent = allyList

	downedFrame = Widgets.frame({
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = Color3.fromRGB(70, 10, 20),
		BackgroundTransparency = 0.55,
		Visible = false,
		Parent = gui,
	})
	downedLabel = Widgets.label("", 24, Theme.cream, Theme.title, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.42),
		Size = UDim2.new(0.9, 0, 0, 80),
		Parent = downedFrame,
	})

	if not HudController.touchOnly() then
		skillBar(root)
	end

	gui.Parent = player:WaitForChild("PlayerGui")

	-- UIScale não encolhe a posição relativa: a raiz cresce para compensar
	scale:GetPropertyChangedSignal("Scale"):Connect(function()
		root.Size = UDim2.fromScale(1 / scale.Scale, 1 / scale.Scale)
	end)
	rescale()
	root.Size = UDim2.fromScale(1 / scale.Scale, 1 / scale.Scale)
	local camera = workspace.CurrentCamera
	if camera then
		camera:GetPropertyChangedSignal("ViewportSize"):Connect(rescale)
	end

	player.AttributeChanged:Connect(refresh)
	refresh()

	CollectionService:GetInstanceAddedSignal("EclipseEnemy"):Connect(function(instance)
		task.spawn(addEnemyBar, instance)
	end)
	CollectionService:GetInstanceRemovedSignal("EclipseEnemy"):Connect(function(instance)
		local billboard = enemyBars[instance :: Model]
		if billboard then
			billboard:Destroy()
			enemyBars[instance :: Model] = nil
		end
	end)
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		task.spawn(addEnemyBar, instance)
	end

	RunService.RenderStepped:Connect(function(dt: number)
		allyClock += dt
		if allyClock >= 0.2 then
			allyClock = 0
			updateAllies()
		end
		local now = workspace:GetServerTimeNow()
		for _, item in cooldowns do
			item.update(attr(item.ready) - now, item.total())
		end
		if portalLabel.Visible and os.clock() > portalUntil then
			portalLabel.Visible = false
		end
		if downedFrame.Visible then
			local left = math.max(0, math.ceil(attr("DownedUntil") - now))
			downedLabel.Text = "Você caiu!\nUm aliado pode te levantar · " .. left .. " s"
		end
		updateBoss()
	end)
end

return HudController
