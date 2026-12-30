--!nonstrict
-- Joga uma partida no Roblox de mentira (tests/engine) e anota o que estaria na tela em alguns momentos:
-- peças, câmera e interface. tools/previews/render.py desenha as imagens a partir disso. São desenhos feitos
-- do código do jogo, não capturas do Roblox. Uso (na CI): lune run tools/previews/export
local fs = require("@lune/fs")
local serde = require("@lune/serde")
local roblox = require("@lune/roblox")
local Engine = require("../../tests/engine/Engine")

local v = roblox.Vector3.new
local CFrame = roblox.CFrame
local Vector2 = roblox.Vector2

-- anotação ------------------------------------------------------------------
local function xyz(value)
	return { value.X, value.Y, value.Z }
end

local function matrix(cf)
	local p, r, u, l = cf.Position, cf.RightVector, cf.UpVector, cf.LookVector
	return { p.X, p.Y, p.Z, r.X, r.Y, r.Z, u.X, u.Y, u.Z, -l.X, -l.Y, -l.Z }
end

local function rgb(color)
	return if color then { color.R, color.G, color.B } else nil
end

local function udim2(value)
	return if value then { value.X.Scale, value.X.Offset, value.Y.Scale, value.Y.Offset } else nil
end

local function enumName(value, fallback)
	return if value then value.Name else fallback
end

local GUI = { Frame = true, TextLabel = true, TextButton = true, ImageButton = true, ImageLabel = true }
local TEXT = { TextLabel = true, TextButton = true }

local function guiNode(item)
	local node = {
		c = item.ClassName,
		visible = item.Visible ~= false,
		pos = udim2(item.Position),
		size = udim2(item.Size),
		anchor = if item.AnchorPoint then { item.AnchorPoint.X, item.AnchorPoint.Y } else nil,
		z = item.ZIndex,
		order = item.LayoutOrder or 0,
		rot = item.Rotation,
		bg = rgb(item.BackgroundColor3),
		bgT = item.BackgroundTransparency,
		children = {},
	}
	if TEXT[item.ClassName] then
		node.text = item.Text
		node.tc = rgb(item.TextColor3)
		node.tt = item.TextTransparency
		node.st = item.TextStrokeTransparency
		node.ts = item.TextSize
		node.scaled = item.TextScaled == true
		node.wrapped = item.TextWrapped == true
		node.font = enumName(item.Font, "SourceSans")
		node.xa = enumName(item.TextXAlignment, "Center")
		node.ya = enumName(item.TextYAlignment, "Center")
	end
	for _, child in item:GetChildren() do
		local class = child.ClassName
		if class == "UICorner" then
			node.corner = { child.CornerRadius.Scale, child.CornerRadius.Offset }
		elseif class == "UIStroke" then
			node.stroke = { color = rgb(child.Color), width = child.Thickness, t = child.Transparency or 0 }
		elseif class == "UIScale" then
			node.scale = child.Scale
		elseif class == "UIListLayout" then
			node.list = {
				dir = enumName(child.FillDirection, "Vertical"),
				halign = enumName(child.HorizontalAlignment, "Left"),
				valign = enumName(child.VerticalAlignment, "Top"),
				pad = if child.Padding then { child.Padding.Scale, child.Padding.Offset } else { 0, 0 },
			}
		elseif class == "UIAspectRatioConstraint" then
			node.aspect = child.AspectRatio
		elseif GUI[class] then
			table.insert(node.children, guiNode(child))
		end
	end
	return node
end

-- as peças do personagem viram um boneco genérico (no jogo aparece o avatar de cada um)
local function characters(engine)
	local list = {}
	for _, player in engine.players:GetPlayers() do
		if player.Character then
			list[player.Character] = true
		end
	end
	return list
end

local function inside(item, set)
	local node = item
	while node do
		if set[node] then
			return true
		end
		node = node.Parent
	end
	return false
end

local function partEntry(item, cframe)
	return {
		cf = matrix(cframe or item.CFrame),
		size = xyz(item.Size),
		color = rgb(item.Color),
		tr = item.Transparency or 0,
		mat = enumName(item.Material, "SmoothPlastic"),
		shape = enumName(item.Shape, "Block"),
	}
end

local function capture(engine, name, options)
	options = options or {}
	local camera = engine.workspace.CurrentCamera
	-- a câmera em terceira pessoa é a do próprio Roblox: no desenho ela vai para trás do personagem
	local viewer = engine.players.LocalPlayer
	local body = viewer and viewer.Character and viewer.Character:FindFirstChild("HumanoidRootPart")
	if body and not options.clean then
		local look = body.CFrame.LookVector
		local behind = v(look.X, 0, look.Z).Unit * -19
		camera.CFrame = CFrame.lookAt(body.Position + behind + v(0, 10, 0), body.Position + v(0, 1.5, 0))
		camera.Focus = body.CFrame
		camera.FieldOfView = 70
	end
	local scene = {
		name = name,
		viewport = { camera.ViewportSize.X, camera.ViewportSize.Y },
		camera = matrix(camera.CFrame),
		fov = camera.FieldOfView or 60,
		focus = if camera.Focus then xyz(camera.Focus.Position) else nil,
		parts = {},
		avatars = {},
		billboards = {},
		screens = {},
		topDown = options.topDown,
		title = options.title,
	}
	local mine = characters(engine)
	local root = options.under or engine.workspace
	for _, item in root:GetDescendants() do
		if item:IsA("BasePart") and not inside(item, mine) then
			if (item.Transparency or 0) + (item.LocalTransparencyModifier or 0) < 0.98 then
				table.insert(scene.parts, partEntry(item))
			end
		end
	end
	for character in mine do
		local body = character:FindFirstChild("HumanoidRootPart")
		local costume = character:FindFirstChild("Visual")
		if costume then
			-- o samurai: cada peça na posição que a costura daria
			for _, item in costume:GetChildren() do
				local joint = item:FindFirstChild("Costura")
				if joint then
					table.insert(scene.parts, partEntry(item, joint.Part0.CFrame * joint.C0))
				end
			end
		elseif body then
			table.insert(scene.avatars, matrix(body.CFrame))
		end
		-- a espada é soldada na mão: calcula a posição que o Roblox daria
		local sword = character:FindFirstChild("Arma")
		local hand = character:FindFirstChild("RightHand")
		local handle = sword and sword:FindFirstChild("Cabo")
		local weld = handle and handle:FindFirstChild("Empunhadura")
		if hand and weld then
			for _, item in sword:GetDescendants() do
				if item:IsA("BasePart") then
					-- cada peça onde a junta dela mandaria, como o Roblox faz
					local joint = item:FindFirstChild("Montagem")
					local place = hand.CFrame * weld.C0
					if joint then
						place *= joint.C0
					end
					table.insert(scene.parts, partEntry(item, place))
				end
			end
		end
	end
	local viewer = engine.players.LocalPlayer
	local function billboard(gui)
		local adornee = gui.Adornee or (gui.Parent and gui.Parent:IsA("BasePart") and gui.Parent)
		if not adornee or gui.Enabled == false then
			return
		end
		local offset = gui.StudsOffsetWorldSpace or v(0, 0, 0)
		local node = { pos = xyz(adornee.Position + offset), size = udim2(gui.Size), max = gui.MaxDistance, children = {} }
		for _, child in gui:GetChildren() do
			if GUI[child.ClassName] then
				table.insert(node.children, guiNode(child))
			end
		end
		table.insert(scene.billboards, node)
	end
	for _, item in engine.workspace:GetDescendants() do
		if item:IsA("BillboardGui") and not options.noPlates then
			billboard(item)
		end
	end
	-- retrato: sem as telas por cima
	if viewer and not options.clean then
		for _, screen in viewer.PlayerGui:GetChildren() do
			local entry = {
				order = screen.DisplayOrder or 0,
				inset = screen.IgnoreGuiInset ~= true,
				enabled = screen.Enabled ~= false,
				children = {},
			}
			for _, child in screen:GetChildren() do
				if GUI[child.ClassName] then
					table.insert(entry.children, guiNode(child))
				elseif child:IsA("BillboardGui") then
					billboard(child)
				end
			end
			table.insert(scene.screens, entry)
		end
	end
	return scene
end

-- partida -------------------------------------------------------------------
local function boot(options)
	local engine = Engine.new(options)
	engine.boot(engine.server.Main)
	return {
		engine = engine,
		Enum = engine.Enum,
		PlayerService = engine.require(engine.server.Services.PlayerService),
		EnemyService = engine.require(engine.server.Services.EnemyService),
		DungeonService = engine.require(engine.server.Services.DungeonService),
		InventoryService = engine.require(engine.server.Services.InventoryService),
		ItemRoller = engine.require(engine.shared.Logic.ItemRoller),
		PartyService = engine.require(engine.server.Services.PartyService),
	}
end

local function join(world, name, userId)
	local engine = world.engine
	local player = engine.addPlayer(name, userId, true)
	engine.boot(engine.client.Main)
	world.Actions = engine.require(engine.client.Controllers.ActionController)
	engine.run(1)
	return player, world.PlayerService.get(player)
end

local function move(player, position, lookAt)
	player.Character:PivotTo(if lookAt then CFrame.lookAt(position, v(lookAt.X, position.Y, lookAt.Z)) else CFrame.new(position))
end

local function panel(player, name)
	local screen = player.PlayerGui:FindFirstChild("EclipsePaineis")
	return screen and screen:FindFirstChild(name)
end

local function prompt(world, action)
	for _, item in world.engine.workspace:GetDescendants() do
		if item.ClassName == "ProximityPrompt" and item.ActionText == action then
			return item
		end
	end
	return nil
end

local function key(world, code)
	local input = { KeyCode = world.Enum.KeyCode[code], UserInputType = world.Enum.UserInputType.Keyboard }
	world.engine.input.InputBegan:Fire(input, false)
	world.engine.run(0.3)
	world.engine.input.InputEnded:Fire(input, false)
end

local function nearest(world, player, zone)
	local root = player.Character.HumanoidRootPart
	local best, bestDistance = nil, math.huge
	for _, enemy in world.EnemyService.list(zone) do
		if not enemy.def.passive then
			local distance = (enemy.root.Position - root.Position).Magnitude
			if distance < bestDistance then
				best, bestDistance = enemy, distance
			end
		end
	end
	return best
end

local scenes = {}
local function shot(world, name, options)
	table.insert(scenes, capture(world.engine, name, options))
end

-- 0. o samurai de perto, de frente e de costas
do
	local world = boot()
	local player = join(world, "Lia", 101)
	move(player, v(8, 3, -14), v(8, 3, -40))
	world.engine.run(3)
	local camera = world.engine.workspace.CurrentCamera
	local root = player.Character.HumanoidRootPart
	local function portrait(name, from, title)
		camera.FieldOfView = 34
		camera.CFrame = CFrame.lookAt(root.CFrame:PointToWorldSpace(from), root.Position + v(0, -0.2, 0))
		camera.Focus = root.CFrame
		shot(world, name, { title = title, clean = true })
	end
	portrait("samurai", v(4.5, 2, -10.5), "Rônin da Candeia (de frente)")
	portrait("samurai_costas", v(-5, 4, 10), "Rônin da Candeia (de costas)")

	-- as poses principais: a mesma conta do jogo, aplicada junta a junta como o Roblox faria
	local Poses = world.engine.require(world.engine.shared.Logic.Poses)
	local character = player.Character
	local chain = {
		{ "LowerTorso", "Root" },
		{ "UpperTorso", "Waist" },
		{ "Head", "Neck" },
	}
	for _, side in { "Right", "Left" } do
		for _, pair in
			{
				{ "UpperArm", "Shoulder" },
				{ "LowerArm", "Elbow" },
				{ "Hand", "Wrist" },
				{ "UpperLeg", "Hip" },
				{ "LowerLeg", "Knee" },
				{ "Foot", "Ankle" },
			}
		do
			table.insert(chain, { side .. pair[1], side .. pair[2] })
		end
	end
	local function posed(name, title, input, lift)
		local pose = Poses.sample(input)
		for _, pair in chain do
			local part = character[pair[1]]
			local motor = part[pair[2]]
			motor.Transform = Poses.transform(pose, Poses.Motors[pair[2]], CFrame.new())
			part.CFrame = motor.Part0.CFrame * motor.C0 * motor.Transform * motor.C1:Inverse()
		end
		camera.FieldOfView = 38
		camera.CFrame = CFrame.lookAt(root.CFrame:PointToWorldSpace(v(8, 2.2, -9)), root.Position + v(0, -0.4 + (lift or 0), 0))
		camera.Focus = root.CFrame
		shot(world, name, { title = title, clean = true, noPlates = true })
	end
	local function state(extra)
		local input = { clock = 1, phase = 1.2, speed = 0, airborne = false, vertical = 0, blocking = false }
		for key, value in extra do
			input[key] = value
		end
		return input
	end
	posed("pose_01", "parado", state({}))
	posed("pose_02", "andando", state({ speed = 16 }))
	posed("pose_03", "correndo", state({ speed = 23, phase = 1.5 }))
	posed("pose_04", "pulando", state({ airborne = true, vertical = 30 }))
	posed("pose_05", "golpe 1", state({ action = "golpe1", progress = 0.2 }))
	posed("pose_06", "golpe 2", state({ action = "golpe2", progress = 0.46 }))
	posed("pose_07", "golpe final (no alto)", state({ action = "golpe3", progress = 0.34 }))
	posed("pose_08", "golpe final (descendo)", state({ action = "golpe3", progress = 0.52 }))
	posed("pose_09", "esquiva", state({ action = "esquiva", progress = 0.3 }))
	posed("pose_10", "guarda", state({ blocking = true }))
	posed("pose_11", "apanhando", state({ action = "dano", progress = 0.28 }))
	posed("pose_12", "caído", state({ downed = 2 }))
end

-- os três portais, com o Difícil ainda trancado
do
	local world = boot()
	local player, state = join(world, "Lia", 101)
	state.clears.floresta = 1
	world.PlayerService.sync(state)
	move(player, v(0, 3, -44), v(0, 3, -62))
	world.engine.run(2)
	local camera = world.engine.workspace.CurrentCamera
	camera.FieldOfView = 55
	camera.CFrame = CFrame.lookAt(v(0, 18, -22), v(0, 7, -63))
	camera.Focus = CFrame.new(0, 7, -63)
	shot(world, "portais", { title = "Os três portais (Difícil ainda trancado)", clean = true })
end

-- 1. vila e painéis no computador
do
	local world = boot()
	local player, state = join(world, "Lia", 101)
	move(player, v(16, 3, -22), v(34, 3, -30))
	world.engine.run(3)
	shot(world, "vila", { title = "Vila Candeia (computador)" })
	local seed = 2027
	local function rand()
		seed = (seed * 48271) % 2147483647
		return seed / 2147483647
	end
	state.level = 9
	for _ = 1, 14 do
		world.InventoryService.give(state, world.ItemRoller.roll("boss", "facil", 9, rand))
	end
	world.PlayerService.sync(state)
	world.engine.run(4)
	key(world, "Tab")
	world.engine.run(0.3)
	local bag = panel(player, "bag")
	if bag then
		bag:FindFirstChild("Item_1").Activated:Fire()
	end
	world.engine.run(0.5)
	shot(world, "mochila", { title = "Mochila: itens, raridades e comparação" })
	key(world, "Tab")
	local ui = world.engine.game:GetService("ReplicatedStorage").EclipseRemotes.Ui
	for _, id in { "fio", "fio", "fio", "olho", "couro", "couro", "passo" } do
		ui:FireServer("talent", id)
		world.engine.run(0.2)
	end
	key(world, "Tab")
	world.engine.run(0.3)
	local function press(root, prefix)
		for _, item in root:GetDescendants() do
			if item:IsA("GuiButton") and string.sub(item.Text or "", 1, #prefix) == prefix then
				item.Activated:Fire()
				break
			end
		end
		world.engine.run(0.4)
	end
	press(panel(player, "bag"), "Personagem")
	press(panel(player, "character"), "Talentos")
	shot(world, "talentos", { title = "Árvore de talentos" })
	key(world, "Tab")
	move(player, v(42, 3, 0), v(42, 3, -10))
	world.engine.run(0.5)
	prompt(world, "Afiar espada").Triggered:Fire(player)
	world.engine.run(0.5)
	shot(world, "ferreiro", { title = "Ferreiro" })
end

-- grupo: um amigo chama, ela aceita e abre a tela do grupo
do
	local world = boot()
	local player = join(world, "Lia", 101)
	local friend = world.engine.addPlayer("Caio", 202, false)
	world.engine.run(1)
	move(player, v(16, 3, -22), v(34, 3, -30))
	move(friend, v(22, 3, -26), v(16, 3, -22))
	world.PartyService.invite(world.PlayerService.get(friend), 101)
	world.engine.run(0.5)
	local ui = world.engine.game:GetService("ReplicatedStorage").EclipseRemotes.Ui
	shot(world, "convite", { title = "Convite para o grupo" })
	-- aceita pelo próprio aviso, para ele sair da frente
	for _, item in player.PlayerGui.EclipsePaineis.Convite:GetDescendants() do
		if item:IsA("GuiButton") and item.Text == "Aceitar" then
			item.Activated:Fire()
			break
		end
	end
	world.engine.run(4)
	ui:FireServer("party")
	key(world, "Tab")
	world.engine.run(0.3)
	local function press(root, prefix)
		for _, item in root:GetDescendants() do
			if item:IsA("GuiButton") and string.sub(item.Text or "", 1, #prefix) == prefix then
				item.Activated:Fire()
				break
			end
		end
		world.engine.run(0.4)
	end
	press(panel(player, "bag"), "Personagem")
	press(panel(player, "character"), "Grupo")
	shot(world, "grupo", { title = "Grupo: aliados e quem chamar" })
end

-- 2. masmorra, bênçãos, chefe e o mapa visto de cima
do
	local world = boot()
	local player, state = join(world, "Lia", 101)
	local engine = world.engine
	state.level = 12
	state.inventory.items[1].plus = 10
	world.PlayerService.refreshGear(state)
	move(player, v(-19, 3, -61))
	engine.run(12, function()
		return state.zone ~= "hub"
	end, "o portal")
	local zone = state.zone
	local run = world.DungeonService.runs()[zone]
	engine.run(0.5)
	shot(world, "mapa", { title = "Masmorra vista de cima", topDown = true, under = engine.workspace.Masmorra })

	local center = run.built.centers.bosque
	state.invulnerableUntil = engine.now + 30
	move(player, center + v(0, 3, 12), center)
	engine.run(4) -- espera o nome da masmorra sair da tela
	world.Actions.attack()
	engine.run(0.12)
	shot(world, "masmorra", { title = "Primeira sala de combate" })

	engine.run(90, function()
		if panel(player, "offer") then
			return true
		end
		state.invulnerableUntil = engine.now + 2
		local enemy = nearest(world, player, zone)
		if enemy then
			move(player, enemy.root.Position + v(0, 1, 4), enemy.root.Position)
			world.Actions.attack()
		end
		return false
	end, "limpar a sala")
	engine.run(0.6)
	shot(world, "bencao", { title = "Escolha de bênção depois da sala" })
	for _, item in panel(player, "offer"):GetDescendants() do
		if item.ClassName == "TextButton" then
			item.Activated:Fire()
			break
		end
	end

	-- direto para a sala do chefe
	local boss = run.built.centers.raiz
	state.invulnerableUntil = engine.now + 60
	move(player, boss + v(0, 3, 14), boss)
	engine.run(4) -- o nome do chefe sai da tela
	engine.run(20, function()
		for _, enemy in world.EnemyService.list(zone) do
			if enemy.def.boss then
				move(player, enemy.root.Position + v(0, 1, 11), enemy.root.Position)
				return enemy.state == "windup"
			end
		end
		return false
	end, "o chefe preparar um golpe")
	engine.run(0.25)
	shot(world, "chefe", { title = "Mãe-Raiz, chefe da Floresta" })
end

-- 3. celular deitado
do
	local world = boot({ touch = true, viewport = Vector2.new(844, 390) })
	local player, state = join(world, "Lia", 101)
	move(player, v(30, 3, -24), v(30, 3, -34))
	world.engine.run(2)
	local layer = player.PlayerGui.EclipseHud:FindFirstChild("Toque")
	local touch = { UserInputType = world.Enum.UserInputType.Touch, KeyCode = world.Enum.KeyCode.Unknown }
	layer:FindFirstChild("Botao_espada").InputBegan:Fire(touch)
	world.engine.run(0.45)
	shot(world, "celular", { title = "No celular deitado, treinando" })
end

-- saída ---------------------------------------------------------------------
local ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local function base64(data)
	local out = {}
	for index = 1, #data, 3 do
		local a, b, c = string.byte(data, index, index + 2)
		local n = a * 65536 + (b or 0) * 256 + (c or 0)
		for slot = 1, 4 do
			local value = bit32.extract(n, (4 - slot) * 6, 6)
			local used = slot <= 2 or (slot == 3 and b ~= nil) or (slot == 4 and c ~= nil)
			table.insert(out, if used then string.sub(ALPHABET, value + 1, value + 1) else "=")
		end
	end
	return table.concat(out)
end

local text = serde.encode("json", scenes)
if not fs.isDir("previews") then
	fs.writeDir("previews")
end
fs.writeFile("previews/scenes.json", text)
-- o log é o caminho de volta: sai compactado e em linhas curtas
local packed = base64(serde.compress("gzip", text))
local size = 8000
local total = math.ceil(#packed / size)
for index = 1, total do
	print("PV|" .. index .. "|" .. string.sub(packed, (index - 1) * size + 1, index * size))
end
print("PVEND|" .. total .. "|" .. #scenes)
