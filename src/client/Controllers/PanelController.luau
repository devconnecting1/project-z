--!strict
--[[
@nome PanelController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > PanelController
@etapa 2
@depende UI (Theme, Widgets, PixelIcon), Config (Upgrade, Item, Talent), Logic (ItemMath, TalentTree), Net (Ui, Offer, Panel, Summary)
@testar Limpar uma sala (cartas), falar com o ferreiro e a capitã, apertar Tab (mochila), terminar uma corrida.
@esperado Um painel por vez; todo botão faz alguma coisa; fechar volta ao jogo.
]]
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local UpgradeConfig = require(Shared.Config.UpgradeConfig)
local ItemConfig = require(Shared.Config.ItemConfig)
local ItemMath = require(Shared.Logic.ItemMath)
local TalentConfig = require(Shared.Config.TalentConfig)
local TalentTree = require(Shared.Logic.TalentTree)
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
local selected = 0
local waitingBag = false
local waitingTalents = false
local waitingParty = false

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
	local panel = open("character", 440, 470, "Seu Candeeiro", true)
	Widgets.button(
		"Mochila",
		{ Position = UDim2.fromOffset(12, 12), Size = UDim2.fromOffset(92, 34), TextSize = 15, Parent = panel },
		function()
			waitingBag = true
			remotes.Ui:FireServer("bag")
		end
	)
	local function number(name: string): number
		local value = player:GetAttribute(name)
		return if type(value) == "number" then value else 0
	end
	text(panel, "Nível " .. number("Level") .. " · XP " .. number("XP") .. "/" .. number("XPNext"), 58, 24, Theme.gold)
	text(panel, "Vida máxima: " .. number("MaxHP"), 90, 22)
	text(panel, "Dano: " .. number("Attack") .. "  ·  Crítico: " .. math.floor(number("Crit") * 100 + 0.5) .. "%", 114, 22)
	text(
		panel,
		tostring(player:GetAttribute("WeaponName"))
			.. " +"
			.. number("WeaponPlus")
			.. "  ·  Defesa "
			.. math.floor(number("Defense") * 100 + 0.5)
			.. "%",
		138,
		22
	)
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
	local points = number("TalentPoints")
	Widgets.button(if points > 0 then "Talentos (" .. points .. ")" else "Talentos", {
		Position = UDim2.fromOffset(40, 228),
		Size = UDim2.fromOffset(174, 44),
		BackgroundColor3 = if points > 0 then Theme.purple else Theme.raised,
		Parent = panel,
	}, function()
		waitingTalents = true
		remotes.Ui:FireServer("talents")
	end)
	Widgets.button(
		"Grupo",
		{ Position = UDim2.fromOffset(226, 228), Size = UDim2.fromOffset(174, 44), Parent = panel },
		function()
			waitingParty = true
			remotes.Ui:FireServer("party")
		end
	)
	toggle("Som", "sound", 282)
	toggle("Tremor da câmera", "shake", 330)
	if player:GetAttribute("Zone") ~= "hub" then
		Widgets.button(
			"Sair da masmorra",
			{ Position = UDim2.fromOffset(40, 390), Size = UDim2.new(1, -80, 0, 44), BackgroundColor3 = Theme.hp, Parent = panel },
			function()
				remotes.Ui:FireServer("leave")
				PanelController.close()
			end
		)
	else
		local saving = player:GetAttribute("Saving") == true
		text(
			panel,
			if saving then "Seu progresso é salvo sozinho." else "Sem salvar: o progresso não carregou.",
			392,
			40,
			if saving then Theme.muted else Theme.hp,
			14
		)
	end
end

-- mochila -------------------------------------------------------------------
type Bag = {
	items: { ItemMath.Item },
	equipped: { [string]: number },
	fragments: number,
	gold: number,
	crystals: number,
	hub: boolean,
	best: ItemMath.Choice?,
}

local SLOT_NAMES: { [string]: string } = {
	weapon = "Arma",
	capacete = "Elmo",
	peitoral = "Peitoral",
	calcas = "Calças",
	botas = "Botas",
	anel = "Anel",
	amuleto = "Amuleto",
}

local function iconOf(kind: string): string
	if kind == "capacete" then
		return "elmo"
	elseif kind == "botas" then
		return "bota"
	end
	return kind
end

local function cell(parent: GuiObject, item: ItemMath.Item?, size: number, position: UDim2, chosen: boolean): TextButton
	local button = Instance.new("TextButton")
	button.Text = ""
	button.BorderSizePixel = 0
	button.BackgroundColor3 = if chosen then Theme.raised else Theme.ink
	button.Position = position
	button.Size = UDim2.fromOffset(size, size)
	Widgets.corner(button, 6)
	if item then
		local color = ItemConfig.Rarities[item.rarity].color
		Widgets.stroke(button, color, if chosen then 3 else 1.5, 0)
		PixelIcon.draw(button, iconOf(item.kind), 0.72)
	else
		Widgets.stroke(button, Theme.muted, 1, 0.7)
	end
	button.Parent = parent
	return button
end

local renderBag: (data: Bag) -> ()

local function details(panel: Frame, data: Bag, item: ItemMath.Item)
	local rarity = ItemConfig.Rarities[item.rarity]
	local worn = data.equipped[item.slot] == item.id
	local x, width = 422, 244
	local function line(value: string, y: number, height: number, color: Color3, size: number, font: Enum.Font?)
		return Widgets.label(value, size, color, font or Theme.body, {
			Position = UDim2.fromOffset(x, y),
			Size = UDim2.fromOffset(width, height),
			TextXAlignment = Enum.TextXAlignment.Left,
			TextYAlignment = Enum.TextYAlignment.Top,
			Parent = panel,
		})
	end
	line(ItemMath.name(item), 58, 44, rarity.color, 18, Theme.title)
	line(rarity.name .. " · Nv " .. item.level .. (if item.plus > 0 then " · +" .. item.plus else ""), 102, 18, Theme.muted, 14)

	local power = ItemMath.power(item)
	local current: ItemMath.Item? = nil
	for _, other in data.items do
		if other.id == data.equipped[item.slot] then
			current = other
		end
	end
	local delta = power - (if current then ItemMath.power(current) else 0)
	local compare = if worn then "  (equipado)" elseif delta >= 0 then "  (+" .. delta .. ")" else "  (" .. delta .. ")"
	line(
		"Poder " .. power .. compare,
		122,
		18,
		if worn then Theme.cream elseif delta >= 0 then Theme.good else Theme.hp,
		15,
		Theme.bold
	)
	local stats: { string } = {}
	for _, entry in ItemMath.lines(item) do
		table.insert(stats, ItemMath.format(entry))
	end
	for _, enchant in ItemConfig.Enchants do
		if enchant.id == item.enchant then
			table.insert(stats, "Encanto " .. enchant.name .. ": " .. enchant.desc)
		end
	end
	line(table.concat(stats, "\n"), 144, 120, Theme.cream, 14)

	local y = 270
	local function action(label: string, enabled: boolean, kind: string, value: any)
		Widgets.button(label, {
			Position = UDim2.fromOffset(x, y),
			Size = UDim2.fromOffset(width, 34),
			TextSize = 15,
			BackgroundColor3 = if enabled then Theme.raised else Theme.ink,
			Parent = panel,
		}, function()
			waitingBag = true
			remotes.Ui:FireServer(kind, value)
		end)
		y += 40
	end
	if not worn then
		action("Equipar", true, "equip", item.id)
		if not item.starter then
			action("Desmontar (+" .. ItemMath.fragments(item) .. " fragmentos)", true, "dismantle", item.id)
		end
	elseif item.slot ~= "weapon" then
		action("Tirar", true, "unequip", item.slot)
	end
	if data.hub then
		if item.plus < ItemConfig.MaxPlus then
			local cost, fragments = ItemMath.upgradeGold(item), ItemMath.upgradeFragments(item)
			local price = cost .. " de ouro" .. (if fragments > 0 then " · " .. fragments .. " frag." else "")
			action("Aprimorar: " .. price, data.gold >= cost and data.fragments >= fragments, "upgrade", item.id)
		end
		if item.slot == "weapon" then
			local fragments = ItemMath.enchantFragments(item)
			local price = ItemConfig.EnchantCrystals .. " cristais · " .. fragments .. " frag."
			action(
				"Encantar: " .. price,
				data.crystals >= ItemConfig.EnchantCrystals and data.fragments >= fragments,
				"enchant",
				item.id
			)
		end
	else
		line("Aprimorar e encantar: na vila", y + 4, 20, Theme.muted, 13)
	end
end

local PRIORITY_NAMES = {
	poder = "Poder",
	dano = "Dano",
	critico = "Crítico",
	vida = "Vida",
	defesa = "Defesa",
	velocidade = "Velocidade",
}
-- o que o "Equipar melhor" leva em conta; começa pelo que o servidor guardou
local bestChoice: ItemMath.Choice? = nil

-- o botão e as duas escolhas, embaixo da grade
local function equipBestRow(panel: Frame, data: Bag)
	local choice = bestChoice or ItemMath.choice(data.best)
	bestChoice = choice
	local function button(label: string, x: number, width: number, color: Color3, onTap: () -> ())
		Widgets.button(label, {
			Position = UDim2.fromOffset(x, 428),
			Size = UDim2.fromOffset(width, 34),
			TextSize = 13,
			BackgroundColor3 = color,
			Parent = panel,
		}, onTap)
	end
	local function cycle(group: "weapon" | "armor")
		local list = ItemMath.Priorities[group]
		local index = table.find(list, (choice :: any)[group]) or 1
		local after: any = table.clone(choice)
		after[group] = list[index % #list + 1]
		bestChoice = after
		renderBag(data)
	end
	button("Equipar melhor", 14, 134, Theme.raised, function()
		waitingBag = true
		remotes.Ui:FireServer("best", choice)
	end)
	button("Arma: " .. PRIORITY_NAMES[choice.weapon], 154, 112, Theme.ink, function()
		cycle("weapon")
	end)
	button("Armadura: " .. PRIORITY_NAMES[choice.armor], 272, 134, Theme.ink, function()
		cycle("armor")
	end)
end

renderBag = function(data: Bag)
	local panel = open("bag", 680, 470, "Mochila", true)
	local byId: { [number]: ItemMath.Item } = {}
	for _, item in data.items do
		byId[item.id] = item
	end
	if not byId[selected] then
		selected = data.equipped.weapon
	end
	local function choose(item: ItemMath.Item)
		selected = item.id
		renderBag(data)
	end
	-- o que está vestido, à esquerda
	for index, slot in ItemConfig.Slots do
		local y = 58 + (index - 1) * 48
		local item = byId[data.equipped[slot] or 0]
		local box = cell(panel, item, 44, UDim2.fromOffset(14, y), item ~= nil and item.id == selected)
		box.Name = "Slot_" .. slot
		Widgets.label(
			if item then ItemMath.name(item) else SLOT_NAMES[slot],
			13,
			if item then ItemConfig.Rarities[item.rarity].color else Theme.muted,
			Theme.body,
			{
				Position = UDim2.fromOffset(64, y),
				Size = UDim2.fromOffset(106, 44),
				TextXAlignment = Enum.TextXAlignment.Left,
				Parent = panel,
			}
		)
		if item then
			box.Activated:Connect(function()
				choose(item)
			end)
		end
	end
	-- o resto, numa grade: melhores primeiro
	local loose: { ItemMath.Item } = {}
	for _, item in data.items do
		if data.equipped[item.slot] ~= item.id then
			table.insert(loose, item)
		end
	end
	table.sort(loose, function(a, b)
		if a.rarity ~= b.rarity then
			return a.rarity > b.rarity
		end
		local left, right = ItemMath.power(a), ItemMath.power(b)
		return if left ~= right then left > right else a.id < b.id
	end)
	for index = 1, ItemConfig.Capacity do
		local item = loose[index]
		local column, row = (index - 1) % 5, (index - 1) // 5
		local position = UDim2.fromOffset(180 + column * 46, 58 + row * 46)
		local box = cell(panel, item, 42, position, item ~= nil and item.id == selected)
		box.Name = "Item_" .. index
		if item then
			box.Activated:Connect(function()
				choose(item)
			end)
		end
	end
	local chosen = byId[selected]
	if chosen then
		details(panel, data, chosen)
	end
	equipBestRow(panel, data)
	Widgets.label(
		"Fragmentos " .. data.fragments .. "  ·  Ouro " .. data.gold .. "  ·  Cristais " .. data.crystals,
		14,
		Theme.gold,
		Theme.body,
		{
			Position = UDim2.fromOffset(14, 14),
			Size = UDim2.fromOffset(264, 30),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = panel,
		}
	)
	Widgets.button(
		"Personagem",
		{ Position = UDim2.fromOffset(530, 428), Size = UDim2.fromOffset(136, 34), TextSize = 15, Parent = panel },
		character
	)
end

-- talentos -------------------------------------------------------------------
type Tree = { talents: TalentTree.Talents, points: number, gold: number, respecCost: number, hub: boolean }

local function percent(value: number): string
	-- vírgula decimal, como se escreve em português
	return (string.gsub(tostring(math.floor(value * 1000 + 0.5) / 10), "%.", ",")) .. "%"
end

local function renderTalents(data: Tree)
	local panel = open("talents", 680, 470, "Talentos", true)
	text(panel, "Pontos para gastar: " .. data.points, 46, 22, Theme.gold)
	-- o nível que a árvore do servidor permite: pontos livres mais os gastos
	local level = data.points + TalentTree.spent(data.talents) + 1
	for column, branch in TalentConfig.Branches do
		local x = 14 + (column - 1) * 220
		local spent = TalentTree.branchSpent(data.talents, branch)
		Widgets.label(
			branch.name .. " · " .. spent,
			18,
			branch.color,
			Theme.title,
			{ Position = UDim2.fromOffset(x, 72), Size = UDim2.fromOffset(212, 26), Parent = panel }
		)
		for row, talent in branch.talents do
			local rank = data.talents[talent.id] or 0
			local locked = spent < talent.need
			local buyable = TalentTree.canBuy(data.talents, level, talent.id)
			local value = if talent.percent then percent(talent.value) else tostring(talent.value)
			local detail = if locked
				then "Pede " .. talent.need .. " pontos em " .. branch.name
				else "+" .. value .. " " .. talent.label .. " por nível"
			local box = Widgets.button(talent.name .. "  " .. rank .. "/" .. talent.max .. "\n" .. detail, {
				Name = "Talento_" .. talent.id,
				Position = UDim2.fromOffset(x, 102 + (row - 1) * 78),
				Size = UDim2.fromOffset(212, 72),
				TextSize = 14,
				TextColor3 = if locked then Theme.muted elseif rank > 0 then branch.color else Theme.cream,
				BackgroundColor3 = if buyable then Theme.raised else Theme.ink,
				Parent = panel,
			}, function()
				remotes.Ui:FireServer("talent", talent.id)
			end)
			box.TextWrapped = true
		end
	end
	Widgets.button(
		"Personagem",
		{ Position = UDim2.fromOffset(530, 424), Size = UDim2.fromOffset(136, 34), TextSize = 15, Parent = panel },
		character
	)
	if data.hub and data.respecCost > 0 then
		Widgets.button("Refazer (" .. data.respecCost .. " de ouro)", {
			Position = UDim2.fromOffset(14, 424),
			Size = UDim2.fromOffset(220, 34),
			TextSize = 15,
			BackgroundColor3 = if data.gold >= data.respecCost then Theme.raised else Theme.ink,
			Parent = panel,
		}, function()
			remotes.Ui:FireServer("respec")
		end)
	end
end

-- grupo ---------------------------------------------------------------------
type PartyData = {
	members: { { userId: number, name: string, leader: boolean } },
	others: { { userId: number, name: string, free: boolean } },
	canInvite: boolean,
}

local function renderParty(data: PartyData)
	local panel = open("party", 440, 470, "Grupo", true)
	local y = 56
	local function line(value: string, color: Color3): TextLabel
		return Widgets.label(value, 16, color, Theme.body, {
			Position = UDim2.fromOffset(20, y),
			Size = UDim2.fromOffset(260, 34),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = panel,
		})
	end
	if #data.members == 0 then
		line("Você está sozinho.", Theme.muted)
		y += 36
	end
	for _, member in data.members do
		line(member.name .. (if member.leader then " · líder" else ""), if member.leader then Theme.gold else Theme.cream)
		y += 36
	end
	if #data.members > 0 then
		Widgets.button(
			"Sair do grupo",
			{ Position = UDim2.fromOffset(270, y), Size = UDim2.fromOffset(150, 32), TextSize = 15, Parent = panel },
			function()
				remotes.Ui:FireServer("leaveParty")
			end
		)
		y += 40
	end
	text(panel, "Na vila agora", y + 6, 22, Theme.gold, 16)
	y += 34
	if #data.others == 0 then
		line("Ninguém mais por aqui.", Theme.muted)
	end
	for _, other in data.others do
		if y > 380 then
			break
		end
		line(other.name, Theme.cream)
		if other.free and data.canInvite then
			local invite = Widgets.button(
				"Convidar",
				{ Position = UDim2.fromOffset(300, y), Size = UDim2.fromOffset(120, 32), TextSize = 15, Parent = panel },
				function()
					remotes.Ui:FireServer("invite", other.userId)
				end
			)
			invite.Name = "Convidar_" .. other.userId
		end
		y += 36
	end
	text(panel, "O líder no círculo do portal leva o grupo todo.", 428, 28, Theme.muted, 14)
end

-- um aviso à parte: não fecha o que estiver aberto
local function showInvite(data: { from: number, name: string, seconds: number })
	local old = gui:FindFirstChild("Convite")
	if old then
		old:Destroy()
	end
	local popup = Widgets.panel({
		Name = "Convite",
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, 70),
		Size = UDim2.fromOffset(340, 104),
		ZIndex = 20,
		Parent = gui,
	})
	Widgets.label(data.name .. " te chamou para o grupo", 17, Theme.cream, Theme.title, {
		Position = UDim2.fromOffset(10, 8),
		Size = UDim2.new(1, -20, 0, 40),
		ZIndex = 21,
		Parent = popup,
	})
	local function answer(kind: string)
		remotes.Ui:FireServer(kind, data.from)
		popup:Destroy()
	end
	Widgets.button(
		"Aceitar",
		{ Position = UDim2.fromOffset(20, 56), Size = UDim2.fromOffset(140, 36), ZIndex = 21, Parent = popup },
		function()
			answer("accept")
		end
	)
	Widgets.button(
		"Recusar",
		{ Position = UDim2.fromOffset(180, 56), Size = UDim2.fromOffset(140, 36), ZIndex = 21, Parent = popup },
		function()
			answer("decline")
		end
	)
	task.delay(data.seconds, function()
		popup:Destroy()
	end)
end

function PanelController.toggleBag()
	if currentName == "bag" or currentName == "character" or currentName == "talents" or currentName == "party" then
		PanelController.close()
	elseif currentName ~= "offer" and currentName ~= "summary" then
		waitingBag = true
		remotes.Ui:FireServer("bag")
	end
end

local function forge(data: {
	name: string,
	level: number,
	max: number,
	cost: number,
	fragments: number,
	haveFragments: number,
	gold: number,
	damage: number,
	nextDamage: number,
})
	local panel = open("forge", 400, 250, "Mestre Bento", true)
	text(panel, data.name .. " +" .. data.level, 62, 26, Theme.gold, 20)
	if data.level >= data.max then
		text(panel, "Dano " .. data.damage .. ". Essa arma já está no máximo.", 100, 60)
		return
	end
	text(panel, "Dano " .. data.damage .. "  →  " .. data.nextDamage, 96, 26)
	text(panel, "Você tem " .. data.gold .. " de ouro e " .. data.haveFragments .. " fragmentos", 126, 24, Theme.muted, 15)
	local price = data.cost .. " de ouro" .. (if data.fragments > 0 then " · " .. data.fragments .. " frag." else "")
	Widgets.button("Afiar (" .. price .. ")", {
		Position = UDim2.new(0.5, -130, 1, -70),
		Size = UDim2.fromOffset(260, 48),
		BackgroundColor3 = if data.gold >= data.cost and data.haveFragments >= data.fragments then Theme.raised else Theme.ink,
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
		Widgets.label(quest.name, 18, Theme.cream, Theme.title, {
			Position = UDim2.fromOffset(12, 6),
			Size = UDim2.new(1, -24, 0, 24),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = box,
		})
		Widgets.label(quest.desc .. " (" .. quest.progress .. "/" .. quest.count .. ")", 14, Theme.muted, Theme.body, {
			Position = UDim2.fromOffset(12, 30),
			Size = UDim2.new(1, -24, 0, 22),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = box,
		})
		local reward = quest.gold
			.. " de ouro · "
			.. quest.xp
			.. " XP"
			.. (if quest.crystals > 0 then " · " .. quest.crystals .. " cristais" else "")
		Widgets.label(reward, 14, Theme.gold, Theme.body, {
			Position = UDim2.fromOffset(12, 66),
			Size = UDim2.new(1, -160, 0, 24),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = box,
		})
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
		elseif data.panel == "bag" then
			if waitingBag or currentName == "bag" then
				waitingBag = false
				renderBag(data)
			end
		elseif data.panel == "talents" then
			if waitingTalents or currentName == "talents" then
				waitingTalents = false
				renderTalents(data)
			end
		elseif data.panel == "party" then
			if waitingParty or currentName == "party" then
				waitingParty = false
				renderParty(data)
			end
		elseif data.panel == "invite" then
			showInvite(data)
		elseif data.panel == "quests" then
			quests(data)
		end
	end)
	-- mudou de zona (portal ou volta): fecha painéis da vila
	player:GetAttributeChangedSignal("Zone"):Connect(function()
		if
			currentName == "forge"
			or currentName == "quests"
			or currentName == "bag"
			or currentName == "talents"
			or currentName == "party"
		then
			PanelController.close()
		end
	end)
end

return PanelController
