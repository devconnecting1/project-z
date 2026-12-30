--!strict
--[[
@nome PanelController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > PanelController
@etapa 2
@depende UI (Theme, Widgets, PixelIcon), Config (Upgrade), Net (Ui, Offer, Panel, Summary)
@testar Limpar uma sala (cartas), falar com o ferreiro e a capitã, apertar Tab, terminar uma corrida.
@esperado Um painel por vez; todo botão faz alguma coisa; fechar volta ao jogo.
]]
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local UpgradeConfig = require(Shared.Config.UpgradeConfig)
local UI = script.Parent.Parent.UI
local Theme = require(UI.Theme)
local Widgets = require(UI.Widgets)
local PixelIcon = require(UI.PixelIcon)

local PanelController = {}

local player = Players.LocalPlayer
local remotes: Net.Remotes = {}
local settings = { sound = true, shake = true }
local gui: ScreenGui
local current: Frame? = nil
local currentName = ""
local token = 0

local function viewport(): Vector2
	local camera = workspace.CurrentCamera
	return if camera then camera.ViewportSize else Vector2.new(1280, 720)
end

function PanelController.close()
	token += 1
	if current then
		current:Destroy()
		current = nil
		currentName = ""
	end
end

-- um painel central, que encolhe em telas pequenas
local function open(name: string, width: number, height: number, title: string, closable: boolean): Frame
	PanelController.close()
	local panel = Widgets.panel({
		Name = name,
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.5),
		Size = UDim2.fromOffset(width, height),
		Parent = gui,
	})
	local scale = Instance.new("UIScale")
	local size = viewport()
	scale.Scale = math.clamp(math.min((size.X - 24) / width, (size.Y - 80) / height), 0.45, 1)
	scale.Parent = panel
	Widgets.label(
		title,
		24,
		Theme.gold,
		Theme.title,
		{ Size = UDim2.new(1, -60, 0, 44), Position = UDim2.fromOffset(30, 8), Parent = panel }
	)
	if closable then
		Widgets.button(
			"X",
			{ Size = UDim2.fromOffset(36, 36), Position = UDim2.new(1, -46, 0, 10), Parent = panel },
			PanelController.close
		)
	end
	current = panel
	currentName = name
	return panel
end

local function text(parent: Frame, value: string, y: number, height: number, color: Color3?, size: number?): TextLabel
	return Widgets.label(value, size or 17, color or Theme.cream, Theme.body, {
		Position = UDim2.fromOffset(20, y),
		Size = UDim2.new(1, -40, 0, height),
		Parent = parent,
	})
end

local function offer(data: { options: { string }, deadline: number? })
	if #data.options == 0 then
		if currentName == "offer" then
			PanelController.close()
		end
		return
	end
	local width = 210 * #data.options + 40
	local panel = open("offer", width, 330, "Escolha uma bênção", false)
	for index, id in data.options do
		local upgrade = UpgradeConfig.ById[id]
		if upgrade then
			local card = Instance.new("TextButton")
			card.Text = ""
			card.BorderSizePixel = 0
			card.BackgroundColor3 = Theme.raised
			card.Position = UDim2.fromOffset(25 + (index - 1) * 210, 60)
			card.Size = UDim2.fromOffset(200, 230)
			Widgets.corner(card, 10)
			Widgets.stroke(card, if upgrade.rare then Theme.purple else Theme.gold, 2, 0.1)
			local art = Widgets.frame({
				BackgroundColor3 = Theme.ink,
				Position = UDim2.fromOffset(56, 14),
				Size = UDim2.fromOffset(88, 88),
				Parent = card,
			})
			Widgets.corner(art, 10)
			PixelIcon.draw(art, upgrade.icon, 0.7)
			Widgets.label(
				upgrade.name,
				18,
				Theme.cream,
				Theme.title,
				{ Position = UDim2.fromOffset(8, 108), Size = UDim2.fromOffset(184, 44), Parent = card }
			)
			Widgets.label(
				upgrade.desc,
				15,
				Theme.muted,
				Theme.body,
				{ Position = UDim2.fromOffset(12, 154), Size = UDim2.fromOffset(176, 48), Parent = card }
			)
			Widgets.label(
				if upgrade.rare then "Rara" else "Comum",
				13,
				if upgrade.rare then Theme.purple else Theme.gold,
				Theme.bold,
				{ Position = UDim2.fromOffset(8, 204), Size = UDim2.fromOffset(184, 18), Parent = card }
			)
			card.Activated:Connect(function()
				remotes.Ui:FireServer("pick", index)
				PanelController.close()
			end)
			card.Parent = panel
		end
	end
	local clock = text(panel, "", 298, 24, Theme.muted, 14)
	local mine = token
	task.spawn(function()
		while token == mine and data.deadline do
			local left = math.max(0, math.ceil((data.deadline :: number) - workspace:GetServerTimeNow()))
			clock.Text = "Escolha automática em " .. left .. " s"
			task.wait(0.5)
		end
	end)
end

local function summary(data: {
	victory: boolean,
	difficulty: string,
	seconds: number,
	gold: number,
	xp: number,
	crystals: number,
	returnIn: number,
})
	local panel = open("summary", 420, 320, if data.victory then "Vitória!" else "Derrota", false)
	text(panel, "Floresta Esquecida · " .. data.difficulty, 56, 24, Theme.muted)
	text(panel, string.format("Tempo: %d min %02d s", data.seconds // 60, data.seconds % 60), 90, 24)
	text(panel, "Ouro: " .. data.gold, 120, 24, Theme.gold, 20)
	text(panel, "Experiência: " .. data.xp, 148, 24, Theme.xp, 20)
	text(panel, "Cristais de Eclipse: " .. data.crystals, 176, 24, Theme.purple, 20)
	local clock = text(panel, "", 212, 22, Theme.muted, 14)
	Widgets.button(
		"Voltar para a vila",
		{ Position = UDim2.new(0.5, -120, 1, -66), Size = UDim2.fromOffset(240, 48), Parent = panel },
		function()
			remotes.Ui:FireServer("leave")
			PanelController.close()
		end
	)
	local mine = token
	local finish = os.clock() + data.returnIn
	task.spawn(function()
		while token == mine do
			local left = math.ceil(finish - os.clock())
			if left <= 0 then
				PanelController.close()
				break
			end
			clock.Text = "Volta automática em " .. left .. " s"
			task.wait(0.5)
		end
	end)
end

local function character()
	local panel = open("character", 440, 420, "Seu Candeeiro", true)
	local function number(name: string): number
		local value = player:GetAttribute(name)
		return if type(value) == "number" then value else 0
	end
	text(panel, "Nível " .. number("Level") .. " · XP " .. number("XP") .. "/" .. number("XPNext"), 58, 24, Theme.gold)
	text(panel, "Vida máxima: " .. number("MaxHP"), 90, 22)
	text(panel, "Dano: " .. number("Attack") .. "  ·  Crítico: " .. math.floor(number("Crit") * 100 + 0.5) .. "%", 114, 22)
	text(panel, "Lâmina da Candeia +" .. number("SwordLevel"), 138, 22)
	local names: { string } = {}
	local list = player:GetAttribute("Upgrades")
	if type(list) == "string" then
		for _, entry in string.split(list, ",") do
			local parts = string.split(entry, ":")
			local upgrade = UpgradeConfig.ById[parts[1]]
			if upgrade then
				table.insert(names, upgrade.name .. (if parts[2] ~= "1" then " x" .. parts[2] else ""))
			end
		end
	end
	text(
		panel,
		if #names > 0 then "Bênçãos: " .. table.concat(names, ", ") else "Sem bênçãos nesta corrida",
		168,
		54,
		Theme.muted,
		15
	)

	local function toggle(label: string, key: "sound" | "shake", y: number)
		local button: TextButton
		button = Widgets.button(
			"",
			{ Position = UDim2.fromOffset(40, y), Size = UDim2.new(1, -80, 0, 40), Parent = panel },
			function()
				settings[key] = not settings[key]
				button.Text = label .. ": " .. (if settings[key] then "ligado" else "desligado")
			end
		)
		button.Text = label .. ": " .. (if settings[key] then "ligado" else "desligado")
	end
	toggle("Som", "sound", 236)
	toggle("Tremor da câmera", "shake", 284)
	if player:GetAttribute("Zone") ~= "hub" then
		Widgets.button(
			"Sair da masmorra",
			{ Position = UDim2.fromOffset(40, 340), Size = UDim2.new(1, -80, 0, 44), BackgroundColor3 = Theme.hp, Parent = panel },
			function()
				remotes.Ui:FireServer("leave")
				PanelController.close()
			end
		)
	else
		text(panel, "O progresso ainda não é salvo nesta versão.", 346, 40, Theme.muted, 14)
	end
end

function PanelController.toggleCharacter()
	if currentName == "character" then
		PanelController.close()
	elseif currentName ~= "offer" and currentName ~= "summary" then
		character()
	end
end

local function forge(data: { level: number, max: number, cost: number, gold: number, damage: number, nextDamage: number })
	local panel = open("forge", 400, 250, "Mestre Bento", true)
	text(panel, "Lâmina da Candeia +" .. data.level, 62, 26, Theme.gold, 20)
	if data.level >= data.max then
		text(panel, "Dano " .. data.damage .. ". Essa lâmina já está no máximo.", 100, 60)
		return
	end
	text(panel, "Dano " .. data.damage .. "  →  " .. data.nextDamage, 96, 26)
	text(panel, "Você tem " .. data.gold .. " de ouro", 126, 24, Theme.muted)
	Widgets.button("Afiar (" .. data.cost .. " de ouro)", {
		Position = UDim2.new(0.5, -130, 1, -70),
		Size = UDim2.fromOffset(260, 48),
		BackgroundColor3 = if data.gold >= data.cost then Theme.raised else Theme.ink,
		Parent = panel,
	}, function()
		remotes.Ui:FireServer("forge")
	end)
end

local function quests(data: { quests: { any } })
	local panel = open("quests", 460, 100 + 110 * #data.quests, "Missões da Capitã Iara", true)
	for index, quest in data.quests do
		local y = 60 + (index - 1) * 110
		local box = Widgets.panel({
			BackgroundColor3 = Theme.raised,
			Position = UDim2.fromOffset(16, y),
			Size = UDim2.new(1, -32, 0, 102),
			Parent = panel,
		})
		Widgets.label(
			quest.name,
			18,
			Theme.cream,
			Theme.title,
			{
				Position = UDim2.fromOffset(12, 6),
				Size = UDim2.new(1, -24, 0, 24),
				TextXAlignment = Enum.TextXAlignment.Left,
				Parent = box,
			}
		)
		Widgets.label(
			quest.desc .. " (" .. quest.progress .. "/" .. quest.count .. ")",
			14,
			Theme.muted,
			Theme.body,
			{
				Position = UDim2.fromOffset(12, 30),
				Size = UDim2.new(1, -24, 0, 22),
				TextXAlignment = Enum.TextXAlignment.Left,
				Parent = box,
			}
		)
		local reward = quest.gold
			.. " de ouro · "
			.. quest.xp
			.. " XP"
			.. (if quest.crystals > 0 then " · " .. quest.crystals .. " cristais" else "")
		Widgets.label(
			reward,
			14,
			Theme.gold,
			Theme.body,
			{
				Position = UDim2.fromOffset(12, 66),
				Size = UDim2.new(1, -160, 0, 24),
				TextXAlignment = Enum.TextXAlignment.Left,
				Parent = box,
			}
		)
		if quest.claimed then
			Widgets.label(
				"Recebida",
				15,
				Theme.good,
				Theme.bold,
				{ Position = UDim2.new(1, -136, 0, 62), Size = UDim2.fromOffset(124, 32), Parent = box }
			)
		elseif quest.progress >= quest.count then
			Widgets.button(
				"Receber",
				{ Position = UDim2.new(1, -136, 0, 62), Size = UDim2.fromOffset(124, 32), TextSize = 15, Parent = box },
				function()
					remotes.Ui:FireServer("quest", quest.id)
				end
			)
		else
			Widgets.label(
				"Em andamento",
				14,
				Theme.muted,
				Theme.body,
				{ Position = UDim2.new(1, -136, 0, 62), Size = UDim2.fromOffset(124, 32), Parent = box }
			)
		end
	end
end

function PanelController.start(serverRemotes: Net.Remotes, shared: { sound: boolean, shake: boolean })
	remotes = serverRemotes
	settings = shared
	gui = Instance.new("ScreenGui")
	gui.Name = "EclipsePaineis"
	gui.ResetOnSpawn = false
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	gui.DisplayOrder = 10
	gui.Parent = player:WaitForChild("PlayerGui")
	remotes.Offer.OnClientEvent:Connect(offer)
	remotes.Summary.OnClientEvent:Connect(summary)
	remotes.Panel.OnClientEvent:Connect(function(data: any)
		if data.panel == "forge" then
			forge(data)
		elseif data.panel == "quests" then
			quests(data)
		end
	end)
	-- mudou de zona (portal ou volta): fecha painéis da vila
	player:GetAttributeChangedSignal("Zone"):Connect(function()
		if currentName == "forge" or currentName == "quests" then
			PanelController.close()
		end
	end)
end

return PanelController
