--!nonstrict
-- Partida simulada: servidor e cliente de verdade, num Roblox de mentira (tests/engine).
local roblox = require("@lune/roblox")
local Engine = require("./engine/Engine")
local v = roblox.Vector3.new
local CFrame = roblox.CFrame

local function boot(options)
	local engine = Engine.new(options)
	local world = { engine = engine, fx = {}, Enum = engine.Enum }
	engine.boot(engine.server.Main)
	world.PlayerService = engine.require(engine.server.Services.PlayerService)
	world.EnemyService = engine.require(engine.server.Services.EnemyService)
	world.DungeonService = engine.require(engine.server.Services.DungeonService)
	world.InventoryService = engine.require(engine.server.Services.InventoryService)
	world.PartyService = engine.require(engine.server.Services.PartyService)
	return world
end

local function join(world, name, userId, withClient)
	local engine = world.engine
	local player = engine.addPlayer(name, userId, withClient)
	if withClient then
		engine.boot(engine.client.Main)
		local remotes = engine.game:GetService("ReplicatedStorage").EclipseRemotes
		remotes.Fx.OnClientEvent:Connect(function(data)
			world.fx[data.type] = (world.fx[data.type] or 0) + 1
		end)
		world.Actions = engine.require(engine.client.Controllers.ActionController)
	end
	engine.run(1)
	return player, world.PlayerService.get(player)
end

local function move(player, position)
	player.Character:PivotTo(CFrame.new(position))
end

local function key(world, code, down)
	local input = { KeyCode = world.Enum.KeyCode[code], UserInputType = world.Enum.UserInputType.Keyboard }
	world.engine.input[down and "InputBegan" or "InputEnded"]:Fire(input, false)
end

local function mouse(world, down)
	local input = { KeyCode = world.Enum.KeyCode.Unknown, UserInputType = world.Enum.UserInputType.MouseButton1 }
	world.engine.input[down and "InputBegan" or "InputEnded"]:Fire(input, false)
end

local function panel(player, name)
	local screen = player.PlayerGui:FindFirstChild("EclipsePaineis")
	return screen and screen:FindFirstChild(name)
end

local function button(root, prefix)
	for _, item in root:GetDescendants() do
		if item:IsA("GuiButton") and string.sub(item.Text or "", 1, #prefix) == prefix then
			return item
		end
	end
	return nil
end

local function prompt(world, action)
	for _, item in world.engine.workspace:GetDescendants() do
		if item.ClassName == "ProximityPrompt" and item.ActionText == action then
			return item
		end
	end
	return nil
end

local function nearestHostile(world, player, zone)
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

return function(test)
	local world, player, state

	test("a vila sobe, o jogador entra e o HUD aparece", function()
		world = boot()
		player, state = join(world, "Lia", 101, true)
		assert(state and state.zone == "hub", "sem estado")
		assert(player:GetAttribute("HP") == 110 and player:GetAttribute("MaxHP") == 110, "vida inicial")
		assert(player.PlayerGui:FindFirstChild("EclipseHud"), "sem HUD")
		assert(player.Character:FindFirstChild("Arma"), "sem espada")
		assert(world.engine.workspace:FindFirstChild("VilaCandeia"), "sem vila")
		assert(#world.EnemyService.list("hub") == 2, "bonecos de treino")
	end)

	test("treino: combo no espantalho, habilidades, bloqueio e esquiva", function()
		local engine = world.engine
		engine.input.MouseEnabled = false -- mira no inimigo mais perto
		move(player, v(30, 3, -27))
		mouse(world, true)
		engine.run(1.6)
		mouse(world, false)
		assert((world.fx.swing or 0) >= 3, "golpes: " .. (world.fx.swing or 0))
		assert((world.fx.hit or 0) >= 3, "acertos: " .. (world.fx.hit or 0))
		for _, dummy in world.EnemyService.list("hub") do
			assert(dummy.hp == dummy.maxHp, "o boneco não morre")
		end
		for index, code in { "One", "Two", "Three", "Four" } do
			state.energy = 100
			engine.run(0.3)
			world.Actions.skill(index)
			engine.run(0.6)
		end
		assert((world.fx.skill or 0) == 4, "habilidades: " .. (world.fx.skill or 0))
		assert((player:GetAttribute("Skill1ReadyAt") or 0) > engine.now, "recarga")
		key(world, "F", true)
		engine.run(0.3)
		assert(state.blocking, "bloqueando")
		key(world, "F", false)
		engine.run(0.3)
		assert(not state.blocking, "soltou")
		state.energy = 100
		engine.run(0.2)
		key(world, "Q", true)
		engine.run(0.5)
		assert((world.fx.dash or 0) == 1, "esquiva")
	end)

	test("Tab abre a mochila e o personagem, e fecha", function()
		key(world, "Tab", true)
		world.engine.run(0.2)
		assert(panel(player, "bag"), "não abriu a mochila")
		button(panel(player, "bag"), "Personagem").Activated:Fire()
		world.engine.run(0.2)
		assert(panel(player, "character"), "não abriu o personagem")
		key(world, "Tab", true)
		world.engine.run(0.2)
		assert(not panel(player, "character") and not panel(player, "bag"), "não fechou")
	end)

	test("uma corrida inteira: portal, salas, bênçãos, baús, segredo e chefe", function()
		local engine = world.engine
		move(player, v(-19, 3, -61))
		engine.run(12, function()
			return state.zone ~= "hub"
		end, "o portal levar para a masmorra")
		local zone = state.zone
		local run = world.DungeonService.runs()[zone]
		assert(run, "sem corrida")
		state.level = 12
		state.inventory.items[1].plus = 10
		world.PlayerService.refreshGear(state)
		local started = engine.now
		local rooms = { "bosque", "espinhos", "clareira", "guardiao", "raiz" }
		local offers, chests = 0, {}
		local function openChests()
			for _, item in engine.workspace.Masmorra:GetDescendants() do
				if item.ClassName == "ProximityPrompt" and not chests[item] then
					chests[item] = true
					item.Triggered:Fire(player)
				end
			end
		end
		engine.run(420, function()
			if state.zone == "hub" or panel(player, "summary") then
				return true
			end
			-- deixa apanhar no começo; depois fica invencível para terminar
			if engine.now - started > 12 then
				state.invulnerableUntil = engine.now + 2
				state.stunnedUntil = 0
			elseif state.hp < 40 then
				state.hp = 200
			end
			local offer = panel(player, "offer")
			if offer then
				for _, item in offer:GetDescendants() do
					if item.ClassName == "TextButton" then
						offers += 1
						item.Activated:Fire()
						break
					end
				end
			end
			local enemy = nearestHostile(world, player, zone)
			if enemy then
				move(player, enemy.root.Position + v(0, 1, if enemy.def.boss then 9 else 4))
				world.Actions.attack()
			else
				for _, id in rooms do
					local room = run.layout.byId[id]
					local visit = run.status[id] ~= "clear" and (room.kind ~= "trap" or not run.visitedTrap)
					if visit then
						if room.kind == "trap" then
							run.visitedTrap = true
						end
						move(player, run.built.centers[id] + v(0, 3, if room.kind == "trap" then 0 else 18))
						break
					end
				end
			end
			return false
		end, "vencer a Mãe-Raiz")
		assert(panel(player, "summary"), "sem resumo")
		assert(state.clears.floresta == 1 and player:GetAttribute("Cleared") == 1, "vencer não abriu o Médio")
		assert(offers >= 3, "bênçãos escolhidas: " .. offers)
		assert(next(state.upgrades) ~= nil, "bênçãos ativas")
		assert(state.gold > 100, "ouro: " .. state.gold)
		assert(state.crystals >= 1, "cristais")
		assert(#state.inventory.items >= 3, "itens caídos: " .. #state.inventory.items)
		assert((world.fx.telegraph or 0) > 3, "avisos no chão")
		assert((world.fx.playerHit or 0) > 0, "os inimigos batem")
		openChests()
		engine.run(0.5)
		-- segredo: cortar a parede de cipós
		local wall
		for _, enemy in world.EnemyService.list(zone) do
			if enemy.kind == "cipoal" then
				wall = enemy
			end
		end
		assert(wall, "sem parede secreta")
		engine.run(8, function()
			if not wall.alive then
				return true
			end
			move(player, wall.root.Position + v(5, 0, 0))
			world.Actions.attack()
			return false
		end, "cortar os cipós")
	end)

	test("voltar para a vila apaga a masmorra e as bênçãos", function()
		local engine = world.engine
		local back = button(panel(player, "summary"), "Voltar")
		assert(back, "sem botão de voltar")
		back.Activated:Fire()
		engine.run(1)
		assert(state.zone == "hub", "zona " .. state.zone)
		assert(next(state.upgrades) == nil, "bênçãos ficaram")
		assert(not engine.workspace:FindFirstChild("Masmorra"), "masmorra não apagada")
		assert(next(world.DungeonService.runs()) == nil, "corrida aberta")
	end)

	test("ferreiro e missões pagam e cobram", function()
		local engine = world.engine
		state.inventory.items[1].plus = 0
		world.PlayerService.refreshGear(state)
		move(player, v(42, 3, 0))
		engine.run(0.3)
		prompt(world, "Afiar espada").Triggered:Fire(player)
		engine.run(0.3)
		local gold = state.gold
		button(panel(player, "forge"), "Afiar (").Activated:Fire()
		engine.run(0.3)
		assert(state.inventory.items[1].plus == 1 and state.gold < gold, "não afiou")
		prompt(world, "Ver missões").Triggered:Fire(player)
		engine.run(0.3)
		local claim = button(panel(player, "quests"), "Receber")
		assert(claim, "missão da Mãe-Raiz deveria estar pronta")
		gold = state.gold
		claim.Activated:Fire()
		engine.run(0.3)
		assert(state.gold > gold, "sem pagamento")
	end)

	test("equipar pela mochila troca a arma na mão e os atributos", function()
		local engine = world.engine
		local bag = state.inventory
		bag.items = { bag.items[1] }
		bag.equipped = { weapon = 1 }
		world.InventoryService.give(state, {
			id = 0,
			kind = "machado",
			slot = "weapon",
			rarity = 5,
			level = 12,
			plus = 0,
			affixes = { { id = "vida", value = 15 } },
			enchant = "chama",
		})
		local health = player:GetAttribute("MaxHP")
		key(world, "Tab", true)
		engine.run(0.2)
		panel(player, "bag"):FindFirstChild("Item_1").Activated:Fire()
		button(panel(player, "bag"), "Equipar").Activated:Fire()
		engine.run(0.3)
		assert(player:GetAttribute("WeaponKind") == "machado", "não equipou")
		assert(player:GetAttribute("MaxHP") == health + 15, "bônus de vida")
		assert(player.Character.Arma:FindFirstChild("Corte"), "arma na mão não trocou")
		key(world, "Tab", true)
		engine.run(0.2)
		for _, kind in { "arco", "cajado" } do
			world.InventoryService.give(state, {
				id = 0,
				kind = kind,
				slot = "weapon",
				rarity = 2,
				level = 5,
				plus = 0,
				affixes = {},
			})
			local item = bag.items[#bag.items]
			engine.game:GetService("ReplicatedStorage").EclipseRemotes.Ui:FireServer("equip", item.id)
			engine.run(1)
			move(player, v(30, 3, -27))
			local hits = world.fx.hit or 0
			world.Actions.attack()
			engine.run(1)
			assert((world.fx.hit or 0) > hits, kind .. " não acertou o boneco de longe")
		end
	end)

	test("talentos: comprar pelo personagem muda os atributos e refazer cobra ouro", function()
		local engine = world.engine
		state.level, state.talents, state.gold = 5, {}, 200
		world.PlayerService.refreshGear(state)
		assert(player:GetAttribute("TalentPoints") == 4, "pontos")
		local health = player:GetAttribute("MaxHP")
		key(world, "Tab", true)
		engine.run(0.2)
		button(panel(player, "bag"), "Personagem").Activated:Fire()
		button(panel(player, "character"), "Talentos (4").Activated:Fire()
		engine.run(0.3)
		assert(panel(player, "talents"), "não abriu os talentos")
		panel(player, "talents"):FindFirstChild("Talento_couro").Activated:Fire()
		engine.run(0.3)
		panel(player, "talents"):FindFirstChild("Talento_guarda").Activated:Fire()
		engine.run(0.3)
		assert(player:GetAttribute("MaxHP") == health + 8, "vida do talento")
		assert(state.talents.couro == 1 and not state.talents.guarda, "exigência ignorada")
		assert(player:GetAttribute("TalentPoints") == 3)
		button(panel(player, "talents"), "Refazer (25").Activated:Fire()
		engine.run(0.3)
		assert(state.gold == 175 and next(state.talents) == nil, "não refez")
		assert(player:GetAttribute("MaxHP") == health and player:GetAttribute("TalentPoints") == 4)
		key(world, "Tab", true)
		engine.run(0.2)
		assert(not panel(player, "talents"), "Tab não fechou")
	end)

	test("dois jogadores no Difícil: entram juntos, um levanta o outro, derrota volta para a vila", function()
		local duo = boot()
		local lia, liaState = join(duo, "Lia", 101, true)
		local caio, caioState = join(duo, "Caio", 202, false)
		liaState.clears.floresta, caioState.clears.floresta = 2, 2
		move(lia, v(18, 3, -61))
		move(caio, v(20, 3, -61))
		duo.engine.run(20, function()
			return liaState.zone ~= "hub" and caioState.zone == liaState.zone
		end, "os dois entrarem")
		local run = duo.DungeonService.runs()[liaState.zone]
		assert(run.difficulty.id == "dificil" and run.partySize == 2, "dificuldade e grupo")
		duo.PlayerService.damage(caioState, 10000)
		assert(caioState.downed, "Caio caído")
		local revive = caio.Character.HumanoidRootPart:FindFirstChild("Reviver")
		assert(revive, "sem aviso de levantar")
		revive.Triggered:Fire(lia)
		duo.engine.run(0.3)
		assert(not caioState.downed and caioState.hp > 0, "não levantou")
		duo.engine.run(2.5)
		duo.PlayerService.damage(caioState, 10000)
		duo.PlayerService.damage(liaState, 10000)
		duo.engine.run(1)
		assert(panel(lia, "summary"), "sem tela de derrota")
		duo.engine.run(12, function()
			return liaState.zone == "hub" and caioState.zone == "hub"
		end, "voltarem para a vila")
		assert(not caioState.downed and caioState.hp > 0)
		duo.engine.removePlayer(caio)
		duo.engine.run(0.5)
	end)

	test("grupo: convite, barra do aliado e o líder leva todos pelo portal", function()
		local duo = boot()
		local lia, liaState = join(duo, "Lia", 101, true)
		local caio, caioState = join(duo, "Caio", 202, false)
		duo.PartyService.invite(caioState, 101)
		duo.engine.run(0.3)
		local invite = lia.PlayerGui.EclipsePaineis:FindFirstChild("Convite")
		assert(invite, "sem convite")
		button(invite, "Aceitar").Activated:Fire()
		duo.engine.run(0.6)
		assert(lia:GetAttribute("Party") == 202 and caio:GetAttribute("Party") == 202, "não entrou no grupo")
		assert(lia.PlayerGui.EclipseHud.Raiz.Grupo:FindFirstChild("Aliado_202"), "sem barra do aliado")
		key(duo, "Tab", true)
		duo.engine.run(0.3)
		button(panel(lia, "bag"), "Personagem").Activated:Fire()
		button(panel(lia, "character"), "Grupo").Activated:Fire()
		duo.engine.run(0.3)
		assert(button(panel(lia, "party"), "Sair do grupo"), "painel do grupo")
		key(duo, "Tab", true)
		duo.engine.run(0.3)
		assert(not panel(lia, "party"), "Tab não fechou")
		-- só o líder pisa no círculo; Lia, longe dele, vai junto
		move(caio, v(-19, 3, -61))
		duo.engine.run(20, function()
			return caioState.zone ~= "hub" and liaState.zone == caioState.zone
		end, "o grupo entrar junto")
		duo.PartyService.leave(liaState)
		duo.engine.run(0.6)
		assert(lia:GetAttribute("Party") == 0 and caio:GetAttribute("Party") == 0, "grupo de um não se desfez")
	end)

	test("o avatar do Roblox some e aparece o samurai, com o nome sobre a cabeça", function()
		local solo = boot()
		local lia = join(solo, "Lia", 101, false)
		local character = lia.Character
		local costume = character:FindFirstChild("Visual")
		assert(costume and #costume:GetChildren() > 60, "sem o samurai")
		for _, item in costume:GetChildren() do
			local joint = item:FindFirstChild("Costura")
			assert(joint and joint.Part0.Parent == character and not item.CanCollide and item.Massless, "peça solta")
		end
		for _, name in { "Head", "UpperTorso", "LeftHand", "RightFoot" } do
			assert(character[name].Transparency == 1, "o avatar ainda aparece: " .. name)
		end
		assert(character.Head.Placa.Nome.Text == "Lia  [1]", character.Head.Placa.Nome.Text)
		assert(character.Arma:FindFirstChild("Aro"), "sem a katana")
		assert(#costume:GetChildren() < 160, "peças demais para o celular: " .. #costume:GetChildren())
	end)

	test("a katana inteira fica na mão de cada jogador, também depois de renascer", function()
		local duo = boot()
		local lia = join(duo, "Lia", 101, true)
		local caio = join(duo, "Caio", 102, false)
		local engine = duo.engine
		local function check(player)
			local character = player.Character
			local swords, handle = 0, nil
			for _, child in character:GetChildren() do
				if child.Name == "Arma" then
					swords += 1
					handle = child.PrimaryPart
				end
			end
			assert(swords == 1, player.Name .. ": espadas " .. swords)
			local grip = handle:FindFirstChild("Empunhadura")
			assert(grip.Part0 == character.RightHand and grip.Part1 == handle, player.Name .. ": cabo fora da mão")
			local pieces = 0
			for _, part in handle.Parent:GetDescendants() do
				assert(not part:IsA("WeldConstraint"), "solda que depende da ordem de entrada")
				if part:IsA("BasePart") and part ~= handle then
					pieces += 1
					local joint = part:FindFirstChild("Montagem")
					assert(joint and joint.Part0 == handle and joint.Part1 == part, part.Name .. " solta")
					-- onde o Roblox põe a peça: ao lado ou à frente do corpo, nunca atravessando o tronco
					local at = character.HumanoidRootPart.CFrame:PointToObjectSpace(
						(character.RightHand.CFrame * grip.C0 * joint.C0).Position
					)
					assert(at.X > 1 and at.Z < 1, player.Name .. ": " .. part.Name .. " no corpo, em " .. tostring(at))
				end
			end
			assert(pieces > 5, player.Name .. ": peças " .. pieces)
		end
		check(lia)
		check(caio)
		engine.respawn(lia)
		engine.run(2)
		check(lia)
		check(caio)
		for _, item in engine.workspace:GetChildren() do
			assert(item.Name ~= "Arma", "espada largada no mapa")
		end

		-- sair e entrar de novo, com o progresso salvo
		local stores = {}
		local first = boot({ stores = stores })
		local before = join(first, "Lia", 101, false)
		first.engine.removePlayer(before)
		first.engine.run(1)
		local second = boot({ stores = stores, jobId = "servidor-2" })
		local again = join(second, "Lia", 101, false)
		second.engine.run(2)
		check(again)
	end)

	test("o samurai se mexe: parado, atacando, bloqueando, andando, caindo e levantando", function()
		local duo = boot()
		local lia, liaState = join(duo, "Lia", 101, true)
		local caio = join(duo, "Caio", 102, false)
		local engine = duo.engine
		local character = lia.Character
		local function motor(part, name)
			return character[part][name]
		end
		-- para onde aponta o braço da espada: (0, -1, 0) é solto ao lado do corpo
		local function arm()
			return motor("RightUpperArm", "RightShoulder").Transform:VectorToWorldSpace(v(0, -1, 0))
		end
		engine.run(1)
		assert(arm().Y < -0.8, "parado, o braço fica baixo: " .. tostring(arm()))
		local resting = motor("UpperTorso", "Waist").Transform
		engine.run(0.6)
		assert(motor("UpperTorso", "Waist").Transform ~= resting, "parado, não respira")
		local other = caio.Character.LeftLowerLeg.LeftKnee.Transform
		assert(other ~= CFrame.new(), "o outro jogador não é animado")

		duo.Actions.attack()
		engine.run(0.08)
		assert(arm().Y > 0.2, "o golpe não levantou o braço: " .. tostring(arm()))
		engine.run(1.2)
		assert(arm().Y < -0.8, "o braço não voltou")

		duo.Actions.block(true)
		engine.run(0.5)
		assert(arm().Z < -0.4, "a guarda não pôs o braço à frente: " .. tostring(arm()))
		duo.Actions.block(false)
		engine.run(0.5)

		local root = character.HumanoidRootPart
		local lowest, highest = 1, -1
		for _ = 1, 60 do
			root.AssemblyLinearVelocity = v(0, 0, -16)
			engine.step(1 / 30)
			local leg = motor("RightUpperLeg", "RightHip").Transform:VectorToWorldSpace(v(0, -1, 0))
			lowest, highest = math.min(lowest, leg.Z), math.max(highest, leg.Z)
		end
		assert(lowest < -0.3 and highest > 0.3, "as pernas não andam: " .. lowest .. " " .. highest)
		engine.run(0.6)

		-- na vila o servidor levanta na hora: o teste cai fora dela
		liaState.zone = "treino"
		duo.PlayerService.down(liaState)
		engine.run(1.4)
		local hips = motor("LowerTorso", "Root").Transform.Position.Y
		assert(hips < -0.9, "caído, o corpo não desce: " .. hips)
		assert(character:FindFirstChildOfClass("Humanoid").JumpPower == 0, "caído, ainda pula")
		duo.PlayerService.revive(liaState, 0.5)
		engine.run(1.5)
		hips = motor("LowerTorso", "Root").Transform.Position.Y
		assert(hips > -0.3, "não levantou: " .. hips)
		assert(character:FindFirstChildOfClass("Humanoid").JumpPower == 50, "não voltou a pular")
		liaState.zone = "hub"
		local tail = 0
		for _, part in character.Visual:GetChildren() do
			if part:GetAttribute("Balanca") then
				tail += 1
			end
		end
		assert(tail == 2, "o cachecol sem as duas pontas soltas: " .. tail)
	end)

	test("câmera do jogador em terceira pessoa e golpe virando para o inimigo à frente", function()
		local solo = boot()
		local lia = join(solo, "Lia", 101, true)
		local engine = solo.engine
		engine.run(2)
		local camera = engine.workspace.CurrentCamera
		assert(camera.CameraType == engine.Enum.CameraType.Custom, "câmera presa pelo jogo")
		assert(camera.CameraSubject == lia.Character:FindFirstChildOfClass("Humanoid"), "sem seguir o personagem")
		assert(lia.CameraMinZoomDistance == 8 and lia.CameraMaxZoomDistance == 28, "zoom")
		local dummy = solo.EnemyService.list("hub")[1]
		assert(dummy, "sem boneco de treino")
		local at = dummy.root.Position
		-- de costas para a câmera, o golpe procura quem está à frente dela, não o mouse
		move(lia, v(at.X, 3, at.Z + 9))
		camera.CFrame = CFrame.lookAt(v(at.X, 10, at.Z + 26), v(at.X, 3, at.Z))
		local aim = solo.Actions.aim(16)
		assert(aim.Z < -0.9, "não mirou no boneco: " .. tostring(aim))
		-- olhando para o lado oposto, o inimigo longe atrás não puxa o golpe
		camera.CFrame = CFrame.lookAt(v(at.X, 10, at.Z - 8), v(at.X, 3, at.Z + 30))
		aim = solo.Actions.aim(16)
		assert(aim.Z > 0.9, "virou para trás: " .. tostring(aim))
	end)

	test("dificuldades: cada uma só abre vencendo a anterior, o grupo inteiro precisa ter aberto", function()
		local duo = boot()
		local lia, liaState = join(duo, "Lia", 101, true)
		local caio, caioState = join(duo, "Caio", 202, false)
		local engine = duo.engine
		local sign
		for _, pad in engine.game:GetService("CollectionService"):GetTagged("EclipsePortal") do
			if pad:GetAttribute("Tier") == 2 then
				sign = pad.Placa:FindFirstChildOfClass("TextLabel")
			end
		end
		assert(sign.Text == "Floresta · Médio (trancado)", sign.Text)
		move(lia, v(0, 3, -61))
		engine.run(8)
		assert(liaState.zone == "hub", "entrou no Médio sem vencer o Fácil")
		move(lia, v(0, 3, 0))
		liaState.clears.floresta = 1
		duo.PlayerService.sync(liaState)
		engine.run(0.3)
		assert(sign.Text == "Floresta · Médio", sign.Text)
		-- em grupo, um trancado segura todos
		duo.PartyService.invite(liaState, 202)
		engine.run(0.3)
		duo.PartyService.accept(caioState, 101)
		engine.run(0.3)
		move(lia, v(0, 3, -61))
		engine.run(8)
		assert(liaState.zone == "hub" and caioState.zone == "hub", "o grupo entrou com um trancado")
		caioState.clears.floresta = 1
		engine.run(20, function()
			return liaState.zone ~= "hub" and caioState.zone == liaState.zone
		end, "o grupo entrar no Médio")
		local run = duo.DungeonService.runs()[liaState.zone]
		assert(run.difficulty.id == "medio")
		engine.run(2)
		move(lia, run.built.centers.bosque + v(0, 3, 18))
		engine.run(3, function()
			return nearestHostile(duo, lia, liaState.zone) ~= nil
		end, "inimigos")
		local enemy = nearestHostile(duo, lia, liaState.zone)
		local level = enemy.model:GetAttribute("Level")
		assert(level == enemy.def.level + 6, "nível do inimigo no Médio: " .. tostring(level))
	end)

	test("o samurai também se mexe com as juntas novas do Roblox (AnimationConstraint)", function()
		for _, aju in { false, true } do
			local solo = boot({ aju = aju })
			local lia = join(solo, "Lia", 101, true)
			local engine = solo.engine
			local character = lia.Character
			engine.run(1)
			local shoulder = character.RightUpperArm.RightShoulder
			assert(shoulder:IsA("AnimationConstraint") == aju, "o teste não montou a junta certa")
			assert(character.Animate.Enabled == false, "a animação padrão ficou ligada junto")
			solo.Actions.attack()
			engine.run(0.08)
			local arm = shoulder.Transform:VectorToWorldSpace(v(0, -1, 0))
			assert(arm.Y > 0.2, "o golpe não levantou o braço: " .. tostring(arm))
		end
	end)

	test("equipar melhor pela mochila veste o melhor e guarda a escolha", function()
		local solo = boot()
		local _, liaState = join(solo, "Lia", 101, true)
		local best
		for _, rarity in { 1, 3, 2 } do
			local ring = { id = 0, kind = "anel", slot = "anel", rarity = rarity, level = 1, plus = 0, affixes = {} }
			solo.InventoryService.give(liaState, ring)
			if rarity == 3 then
				best = liaState.inventory.items[#liaState.inventory.items].id
			end
		end
		local remotes = solo.engine.game:GetService("ReplicatedStorage").EclipseRemotes
		remotes.Ui:FireServer("best", { weapon = "dano", armor = "vida" })
		solo.engine.run(0.5)
		assert(liaState.inventory.equipped.anel == best, "não vestiu o melhor anel")
		assert(liaState.best.weapon == "dano" and liaState.best.armor == "vida", "não guardou a escolha")
	end)

	test("o progresso é salvo ao sair e volta em outro servidor", function()
		local stores = {}
		local first = boot({ stores = stores })
		local lia, liaState = join(first, "Lia", 101, false)
		assert(lia:GetAttribute("Saving") == true, "não está salvando")
		liaState.gold, liaState.level = 500, 7
		liaState.talents = { couro = 2 }
		first.InventoryService.give(liaState, {
			id = 0,
			kind = "anel",
			slot = "anel",
			rarity = 3,
			level = 7,
			plus = 0,
			affixes = { { id = "vida", value = 9 } },
		})
		first.engine.removePlayer(lia)
		first.engine.run(1)

		local second = boot({ stores = stores, jobId = "servidor-2" })
		local _, again = join(second, "Lia", 101, false)
		assert(again.gold == 500 and again.level == 7, "ouro e nível")
		assert(#again.inventory.items == 2 and again.inventory.items[2].kind == "anel", "mochila")
		assert(again.talents.couro == 2, "talentos")
		again.gold = 900
		second.engine.close()
		second.engine.run(1)
		assert(stores.EclipsePlayers_v1.p_101.profile.gold == 900, "não salvou ao fechar o servidor")
		assert(stores.EclipsePlayers_v1.p_101.session == nil, "sessão presa")
		-- o jogo pode morar na mesma experiência do Last Town: nada fora do prefixo dele
		for name in stores do
			assert(string.sub(name, 1, 7) == "Eclipse", "DataStore sem o prefixo do jogo: " .. name)
		end
	end)

	test("se o DataStore falha, dá para jogar e nada é sobrescrito", function()
		local stores = { EclipsePlayers_v1 = { p_101 = { profile = { version = 99, items = {} } } } }
		local world101 = boot({ stores = stores })
		local lia, liaState = join(world101, "Lia", 101, false)
		assert(liaState and lia:GetAttribute("Saving") == false, "versão desconhecida não pode ser gravada")
		world101.engine.removePlayer(lia)
		world101.engine.run(1)
		assert(stores.EclipsePlayers_v1.p_101.profile.version == 99, "sobrescreveu")

		world101.engine.dataStoreDown = true
		local caio = world101.engine.addPlayer("Caio", 202, false)
		world101.engine.run(12)
		assert(world101.PlayerService.get(caio), "não entrou sem o DataStore")
		assert(caio:GetAttribute("Saving") == false)
		assert(stores.EclipsePlayers_v1.p_202 == nil)
	end)

	test("celular: botões de toque aparecem e atacam", function()
		local phone = boot({ touch = true })
		local nina = join(phone, "Nina", 303, true)
		local layer = nina.PlayerGui.EclipseHud:FindFirstChild("Toque")
		assert(layer, "sem botões de toque")
		local attack = layer:FindFirstChild("Botao_espada")
		move(nina, v(30, 3, -27))
		local touch = { UserInputType = phone.Enum.UserInputType.Touch, KeyCode = phone.Enum.KeyCode.Unknown }
		attack.InputBegan:Fire(touch)
		phone.engine.run(1)
		phone.engine.input.InputEnded:Fire(touch, false)
		phone.engine.run(0.5)
		assert((phone.fx.hit or 0) >= 2, "toque não atacou: " .. (phone.fx.hit or 0))
		local swings = phone.fx.swing
		phone.engine.run(1)
		assert(phone.fx.swing == swings, "soltar o botão tem de parar o ataque")
		layer:FindFirstChild("Botao_mochila").Activated:Fire()
		phone.engine.run(0.3)
		assert(panel(nina, "bag"), "mochila não abre")
	end)
end
