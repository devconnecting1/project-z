--!nonstrict
-- Um Roblox de mentira, só com o que o jogo usa, para a CI jogar uma partida sem o Studio.
-- Cada Engine.new() é um mundo separado: árvore de instâncias, relógio virtual e módulos carregados.
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local serde = require("@lune/serde")
local roblox = require("@lune/roblox")

local Vector3, Vector2, CFrame, Color3, UDim, UDim2 =
	roblox.Vector3, roblox.Vector2, roblox.CFrame, roblox.Color3, roblox.UDim, roblox.UDim2

-- enums com identidade estável (servem como chave de tabela, como no Roblox)
local Enum = setmetatable({}, {
	__index = function(all, name)
		local enum = roblox.Enum[name]
		local cache = setmetatable({}, {
			__index = function(items, item)
				-- a base de dados do lune não traz KeyCode.Unknown, que o Roblox tem
				local value = if name == "KeyCode" and item == "Unknown" then { Name = item } else enum[item]
				rawset(items, item, value)
				return value
			end,
		})
		rawset(all, name, cache)
		return cache
	end,
})

local EVENTS = {}
for _, name in
	{
		"Triggered",
		"Heartbeat",
		"Stepped",
		"RenderStepped",
		"PreSimulation",
		"ChildAdded",
		"ChildRemoved",
		"Activated",
		"InputBegan",
		"InputEnded",
		"InputChanged",
		"TouchPinch",
		"Died",
		"MoveToFinished",
		"AttributeChanged",
		"PlayerAdded",
		"PlayerRemoving",
		"CharacterAdded",
		"OnServerEvent",
		"OnClientEvent",
	}
do
	EVENTS[name] = true
end

local BASE_PARTS = { Part = true, SpawnLocation = true, MeshPart = true }
local GUI_OBJECTS = { Frame = true, TextLabel = true, TextButton = true, ImageButton = true, ImageLabel = true }
local GUI_BUTTONS = { TextButton = true, ImageButton = true }

local Engine = {}

function Engine.new(options)
	options = options or {}
	local engine = { now = 1000, errors = {}, frame = 0 }
	local timers, deferred, sequence = {}, {}, 0

	local function resume(thread, ...)
		if coroutine.status(thread) ~= "suspended" then
			return
		end
		local ok, err = coroutine.resume(thread, ...)
		if not ok then
			table.insert(engine.errors, tostring(err) .. "\n" .. debug.traceback(thread))
		end
	end

	local task = {}
	function task.spawn(what, ...)
		local thread = if type(what) == "thread" then what else coroutine.create(what)
		resume(thread, ...)
		return thread
	end
	function task.defer(what, ...)
		local thread = coroutine.create(what)
		table.insert(deferred, { thread = thread, args = table.pack(...) })
		return thread
	end
	function task.delay(seconds, what, ...)
		local thread = coroutine.create(what)
		sequence += 1
		table.insert(timers, { at = engine.now + seconds, seq = sequence, thread = thread, args = table.pack(...) })
		return thread
	end
	function task.wait(seconds)
		local start = engine.now
		sequence += 1
		table.insert(
			timers,
			{ at = engine.now + (seconds or 0.03), seq = sequence, thread = coroutine.running(), args = { n = 0 } }
		)
		coroutine.yield()
		return engine.now - start
	end
	function task.cancel(thread)
		pcall(coroutine.close, thread)
	end

	-- sinais ---------------------------------------------------------------
	local function newSignal()
		local signal = { connections = {} }
		function signal:Connect(handler)
			local connection = { Connected = true, handler = handler }
			function connection:Disconnect()
				self.Connected = false
				local index = table.find(signal.connections, self)
				if index then
					table.remove(signal.connections, index)
				end
			end
			table.insert(signal.connections, connection)
			return connection
		end
		function signal:Fire(...)
			for _, connection in table.clone(signal.connections) do
				if connection.Connected then
					task.spawn(connection.handler, ...)
				end
			end
		end
		return signal
	end

	-- instâncias -----------------------------------------------------------
	local tags, tagAdded, tagRemoved = {}, {}, {}
	local humanoids = {}
	local methods = {}
	local meta = {}

	local function isA(instance, class)
		local own = rawget(instance, "_class")
		if own == class or class == "Instance" then
			return true
		end
		if class == "BasePart" then
			return BASE_PARTS[own] == true
		end
		if class == "GuiObject" then
			return GUI_OBJECTS[own] == true
		end
		if class == "GuiButton" then
			return GUI_BUTTONS[own] == true
		end
		return false
	end

	local function defaults(instance, key)
		if isA(instance, "BasePart") then
			local values = {
				CFrame = CFrame.new(),
				Size = Vector3.new(4, 1, 2),
				Color = Color3.new(0.6, 0.6, 0.6),
				Transparency = 0,
				Anchored = false,
				CanCollide = true,
				CanQuery = true,
				AssemblyLinearVelocity = Vector3.zero,
				LocalTransparencyModifier = 0,
			}
			return values[key]
		end
		local class = rawget(instance, "_class")
		if class == "Humanoid" then
			local values = {
				WalkSpeed = 16,
				MoveDirection = Vector3.zero,
				Health = 100,
				MaxHealth = 100,
				PlatformStand = false,
				AutoRotate = true,
				JumpPower = 50,
			}
			return values[key]
		end
		if isA(instance, "GuiObject") then
			local values = { Visible = true, Size = UDim2.new(), Position = UDim2.new(), ZIndex = 1, Text = "" }
			return values[key]
		end
		if key == "Enabled" then
			return true
		end
		return nil
	end

	local function signalOf(instance, bucket, key)
		local all = rawget(instance, bucket)
		local signal = all[key]
		if not signal then
			signal = newSignal()
			all[key] = signal
		end
		return signal
	end

	local function create(class, name)
		local instance = setmetatable({
			_class = class,
			_props = { Name = name or class },
			_children = {},
			_attributes = {},
			_signals = {},
			_propertySignals = {},
			_attributeSignals = {},
		}, meta)
		if class == "Humanoid" then
			humanoids[instance] = true
		end
		return instance
	end

	local function setParent(instance, parent)
		local old = rawget(instance, "_parent")
		if old == parent then
			return
		end
		assert(not rawget(instance, "_destroyed") or parent == nil, "Parent de instância destruída: " .. instance.Name)
		if old then
			local index = table.find(rawget(old, "_children"), instance)
			if index then
				table.remove(rawget(old, "_children"), index)
			end
		end
		rawset(instance, "_parent", parent)
		if parent then
			table.insert(rawget(parent, "_children"), instance)
			signalOf(parent, "_signals", "ChildAdded"):Fire(instance)
		end
	end

	meta.__index = function(self, key)
		local method = methods[key]
		if method then
			return method
		end
		local props = rawget(self, "_props")
		if props[key] ~= nil then
			return props[key]
		end
		if key == "Parent" then
			return rawget(self, "_parent")
		end
		if key == "ClassName" then
			return rawget(self, "_class")
		end
		if EVENTS[key] then
			return signalOf(self, "_signals", key)
		end
		if key == "Position" and isA(self, "BasePart") then
			return self.CFrame.Position
		end
		local value = defaults(self, key)
		if value ~= nil then
			return value
		end
		for _, child in rawget(self, "_children") do
			if rawget(child, "_props").Name == key then
				return child
			end
		end
		return nil
	end

	meta.__newindex = function(self, key, value)
		if key == "Parent" then
			setParent(self, value)
			return
		end
		if key == "Position" and isA(self, "BasePart") then
			self.CFrame = CFrame.new(value) * self.CFrame.Rotation
			return
		end
		local props = rawget(self, "_props")
		local changed = props[key] ~= value
		props[key] = value
		if changed then
			local signal = rawget(self, "_propertySignals")[key]
			if signal then
				signal:Fire()
			end
		end
	end

	function methods:GetChildren()
		return table.clone(rawget(self, "_children"))
	end
	function methods:GetDescendants()
		local list = {}
		local function walk(node)
			for _, child in rawget(node, "_children") do
				table.insert(list, child)
				walk(child)
			end
		end
		walk(self)
		return list
	end
	function methods:FindFirstChild(name, recursive)
		for _, child in rawget(self, "_children") do
			if child.Name == name then
				return child
			end
		end
		if recursive then
			for _, child in rawget(self, "_children") do
				local found = child:FindFirstChild(name, true)
				if found then
					return found
				end
			end
		end
		return nil
	end
	function methods:WaitForChild(name, timeout)
		local deadline = engine.now + (timeout or 20)
		while true do
			local child = self:FindFirstChild(name)
			if child then
				return child
			end
			if engine.now >= deadline then
				if timeout then
					return nil
				end
				error("WaitForChild sem fim: " .. self.Name .. "." .. name)
			end
			task.wait(0.1)
		end
	end
	function methods:FindFirstChildOfClass(class)
		for _, child in rawget(self, "_children") do
			if rawget(child, "_class") == class then
				return child
			end
		end
		return nil
	end
	function methods:IsA(class)
		return isA(self, class)
	end
	function methods:Destroy()
		for _, child in table.clone(rawget(self, "_children")) do
			child:Destroy()
		end
		for tag, set in tags do
			if set[self] then
				set[self] = nil
				if tagRemoved[tag] then
					tagRemoved[tag]:Fire(self)
				end
			end
		end
		setParent(self, nil)
		rawset(self, "_destroyed", true)
		humanoids[self] = nil
	end
	function methods:GetAttribute(name)
		return rawget(self, "_attributes")[name]
	end
	function methods:SetAttribute(name, value)
		local attributes = rawget(self, "_attributes")
		if attributes[name] == value then
			return
		end
		attributes[name] = value
		signalOf(self, "_signals", "AttributeChanged"):Fire(name)
		local signal = rawget(self, "_attributeSignals")[name]
		if signal then
			signal:Fire()
		end
	end
	function methods:GetAttributeChangedSignal(name)
		return signalOf(self, "_attributeSignals", name)
	end
	function methods:GetPropertyChangedSignal(name)
		return signalOf(self, "_propertySignals", name)
	end
	function methods:GetPivot()
		if isA(self, "BasePart") then
			return self.CFrame
		end
		local primary = rawget(self, "_props").PrimaryPart
		if not primary then
			for _, item in self:GetDescendants() do
				if isA(item, "BasePart") then
					primary = item
					break
				end
			end
		end
		return if primary then primary.CFrame else CFrame.new()
	end
	function methods:PivotTo(target)
		if isA(self, "BasePart") then
			self.CFrame = target
			return
		end
		local delta = target * self:GetPivot():Inverse()
		for _, item in self:GetDescendants() do
			if isA(item, "BasePart") then
				item.CFrame = delta * item.CFrame
			end
		end
	end
	function methods:SetNetworkOwner() end
	function methods:MoveTo(point)
		assert(rawget(self, "_class") == "Humanoid", "MoveTo só no Humanoid")
		rawset(self, "_moveTarget", point)
	end
	function methods:Play() end
	function methods:Emit() end

	-- árvore e serviços ----------------------------------------------------
	local game = create("DataModel", "Game")
	local services = {}
	local function service(name, class)
		local value = create(class or name, name)
		setParent(value, game)
		services[name] = value
		return value
	end
	local workspace = service("Workspace")
	local players = service("Players")
	local replicated = service("ReplicatedStorage")
	local serverScripts = service("ServerScriptService")
	local starter = service("StarterPlayer")
	local run = service("RunService")
	local input = service("UserInputService")
	local lighting = service("Lighting")
	service("SoundService")
	service("StarterGui")
	service("TweenService")
	service("Debris")
	service("CollectionService")
	service("PathfindingService")
	service("DataStoreService")
	game.JobId = options.jobId or "servidor-1"

	function methods:GetService(name)
		assert(self == game, "GetService fora do game")
		assert(services[name], "serviço que o teste não conhece: " .. name)
		return services[name]
	end
	function methods:SetCoreGuiEnabled() end
	function methods:BindToRenderStep(_name, _priority, handler)
		engine.renderStep = handler
	end
	function methods:GetMouseLocation()
		return Vector2.new(640, 360)
	end
	function methods:AddItem(instance, seconds)
		task.delay(seconds or 10, function()
			instance:Destroy()
		end)
	end
	function methods:Create(instance, info, goal)
		assert(rawget(self, "_class") == "TweenService", "Create fora do TweenService")
		for key in goal do
			assert(type(key) == "string", "propriedade de tween inválida")
		end
		return {
			Play = function()
				task.delay(info.Time, function()
					if not rawget(instance, "_destroyed") then
						for key, value in goal do
							instance[key] = value
						end
					end
				end)
			end,
			Cancel = function() end,
		}
	end
	function methods:AddTag(instance, tag)
		tags[tag] = tags[tag] or {}
		tags[tag][instance] = true
		if tagAdded[tag] then
			tagAdded[tag]:Fire(instance)
		end
	end
	function methods:GetTagged(tag)
		local list = {}
		for instance in tags[tag] or {} do
			table.insert(list, instance)
		end
		return list
	end
	function methods:GetInstanceAddedSignal(tag)
		tagAdded[tag] = tagAdded[tag] or newSignal()
		return tagAdded[tag]
	end
	function methods:GetInstanceRemovedSignal(tag)
		tagRemoved[tag] = tagRemoved[tag] or newSignal()
		return tagRemoved[tag]
	end
	function methods:CreatePath()
		return {
			Status = Enum.PathStatus.NoPath,
			ComputeAsync = function() end,
			GetWaypoints = function()
				return {}
			end,
		}
	end
	function methods:Raycast()
		return nil
	end
	function methods:GetServerTimeNow()
		return engine.now
	end
	function methods:ViewportPointToRay()
		return { Origin = self.CFrame.Position, Direction = self.CFrame.LookVector }
	end
	function methods:GetPlayers()
		local list = {}
		for _, child in rawget(players, "_children") do
			if rawget(child, "_class") == "Player" then
				table.insert(list, child)
			end
		end
		return list
	end
	function methods:GetPlayerByUserId(userId)
		for _, player in players:GetPlayers() do
			if player.UserId == userId then
				return player
			end
		end
		return nil
	end
	function methods:GetNetworkPing()
		return 0.04
	end

	-- remotes: copia as tabelas, como a rede do Roblox faz
	local function copy(value, seen)
		if type(value) ~= "table" or rawget(value, "_class") then
			return value
		end
		assert(getmetatable(value) == nil, "tabela com metatable num remote")
		seen = seen or {}
		assert(not seen[value], "tabela cíclica num remote")
		seen[value] = true
		local result = {}
		for key, item in value do
			result[key] = copy(item, seen)
		end
		seen[value] = nil
		return result
	end
	local function packed(...)
		local args = table.pack(...)
		for index = 1, args.n do
			args[index] = copy(args[index])
		end
		return table.unpack(args, 1, args.n)
	end
	-- DataStore em memória; `stores` pode ser passado a outro Engine para imitar outro servidor
	local stores = options.stores or {}
	engine.stores = stores
	function methods:GetDataStore(name)
		assert(rawget(self, "_class") == "DataStoreService", "GetDataStore fora do serviço")
		stores[name] = stores[name] or {}
		local data = stores[name]
		return {
			UpdateAsync = function(_, key, transform)
				assert(not engine.dataStoreDown, "DataStore fora do ar")
				local result = transform(copy(data[key]))
				if result ~= nil then
					data[key] = copy(result)
				end
				return copy(data[key])
			end,
		}
	end
	local closers = {}
	function methods:BindToClose(handler)
		table.insert(closers, handler)
	end
	function engine.close()
		for _, handler in closers do
			task.spawn(handler)
		end
	end

	function methods:FireServer(...)
		self.OnServerEvent:Fire(players.LocalPlayer, packed(...))
	end
	function methods:FireClient(player, ...)
		assert(rawget(player, "_class") == "Player", "FireClient sem jogador")
		if player == players.LocalPlayer then
			self.OnClientEvent:Fire(packed(...))
		else
			packed(...)
		end
	end

	workspace.CurrentCamera = create("Camera", "Camera")
	workspace.CurrentCamera.ViewportSize = options.viewport or Vector2.new(1280, 720)
	workspace.CurrentCamera.CFrame = CFrame.lookAt(Vector3.new(0, 30, 24), Vector3.zero)
	setParent(workspace.CurrentCamera, workspace)
	input.TouchEnabled = options.touch == true
	input.MouseEnabled = options.touch ~= true

	-- scripts do projeto (mesmo mapa do default.project.json) --------------
	local sources = {}
	local function script(path, name, class, parent)
		if class == nil then
			if string.sub(name, -12) == ".server.luau" then
				name, class = string.sub(name, 1, -13), "Script"
			elseif string.sub(name, -12) == ".client.luau" then
				name, class = string.sub(name, 1, -13), "LocalScript"
			else
				name, class = string.gsub(name, "%.luau$", ""), "ModuleScript"
			end
		end
		local instance = create(class, name)
		-- lê agora: fs.readFile pausa a corrotina no lune, e um `require` não pode pausar
		sources[instance] = { path = path, code = fs.readFile(path) }
		setParent(instance, parent)
		return instance
	end
	local function folder(path, instance)
		local names = fs.readDir(path)
		table.sort(names)
		for _, name in names do
			local full = path .. "/" .. name
			if fs.isDir(full) then
				local child = create("Folder", name)
				setParent(child, instance)
				folder(full, child)
			else
				script(full, name, nil, instance)
			end
		end
	end
	local function mount(node, parent)
		for name, child in node do
			if string.sub(name, 1, 1) ~= "$" then
				local path = child["$path"]
				local existing = if parent == game then services[name] else parent:FindFirstChild(name)
				if path and fs.isDir(path) then
					local target = existing or create("Folder", name)
					setParent(target, parent)
					folder(path, target)
				elseif path then
					local class = if string.sub(path, -12) == ".server.luau" then "Script" else "ModuleScript"
					script(path, name, class, parent)
				else
					local target = existing or create(child["$className"] or "Folder", name)
					setParent(target, parent)
					mount(child, target)
				end
			end
		end
	end
	mount(serde.decode("json", fs.readFile("default.project.json")).tree, game)

	-- ambiente dos scripts -------------------------------------------------
	local Random = {}
	function Random.new(seed)
		local state = seed or 4242
		local random = {}
		function random:NextNumber(low, high)
			state = (state * 48271) % 2147483647
			local value = state / 2147483647
			return if low then low + value * (high - low) else value
		end
		function random:NextInteger(low, high)
			return math.floor(low + random:NextNumber() * (high - low + 1))
		end
		return random
	end

	local function typeofFake(value)
		local kind = type(value)
		if kind == "table" and rawget(value, "_class") then
			return "Instance"
		end
		if kind == "userdata" or kind == "vector" then
			local ok = pcall(function()
				return value.Magnitude + value.Z
			end)
			if ok then
				return "Vector3"
			end
			return "userdata"
		end
		return kind
	end

	local cache = {}
	local environment
	local function requireModule(instance)
		assert(type(instance) == "table" and sources[instance], "require de algo que não é script")
		local entry = cache[instance]
		if entry then
			if entry.failure then
				error(entry.failure, 0)
			end
			assert(entry.done, "require circular: " .. instance.Name)
			return entry.value
		end
		entry = { done = false }
		cache[instance] = entry
		local source = sources[instance]
		local ok, result = pcall(function()
			local chunk = luau.load(source.code, { debugName = source.path, environment = environment(instance) })
			return chunk()
		end)
		if not ok then
			entry.failure = source.path .. ": " .. tostring(result)
			error(entry.failure, 0)
		end
		entry.value = result
		entry.done = true
		return entry.value
	end

	environment = function(instance)
		return {
			script = instance,
			require = requireModule,
			game = game,
			workspace = workspace,
			task = task,
			typeof = typeofFake,
			os = {
				clock = function()
					return engine.now
				end,
				time = os.time,
			},
			Instance = {
				new = function(class)
					return create(class)
				end,
			},
			Vector3 = Vector3,
			Vector2 = Vector2,
			CFrame = CFrame,
			Color3 = Color3,
			UDim = UDim,
			UDim2 = UDim2,
			Enum = Enum,
			TweenInfo = {
				new = function(seconds)
					return { Time = seconds or 1 }
				end,
			},
			RaycastParams = {
				new = function()
					return {}
				end,
			},
			Random = Random,
		}
	end

	-- jogadores ------------------------------------------------------------
	local function makeCharacter(player)
		local character = create("Model", player.Name)
		local function limb(name, size, offset)
			local part = create("Part", name)
			part.Size = size
			part.CFrame = CFrame.new(offset)
			setParent(part, character)
			return part
		end
		local root = limb("HumanoidRootPart", Vector3.new(2, 2, 1), Vector3.new(0, 0, 0))
		root.Transparency = 1
		-- o corpo R15 padrão, com os tamanhos e alturas em relação à raiz
		limb("Head", Vector3.new(1.2, 1.2, 1.2), Vector3.new(0, 1.6, 0))
		limb("UpperTorso", Vector3.new(2, 1.6, 1), Vector3.new(0, 0.2, 0))
		limb("LowerTorso", Vector3.new(2, 0.4, 1), Vector3.new(0, -0.8, 0))
		limb("RightHand", Vector3.new(1, 0.3, 1), Vector3.new(1.5, -1.25, 0))
		limb("RightUpperArm", Vector3.new(1, 1.17, 1), Vector3.new(1.5, 0.4, 0))
		limb("RightLowerArm", Vector3.new(1, 1.05, 1), Vector3.new(1.5, -0.6, 0))
		limb("LeftUpperArm", Vector3.new(1, 1.17, 1), Vector3.new(-1.5, 0.4, 0))
		limb("LeftLowerArm", Vector3.new(1, 1.05, 1), Vector3.new(-1.5, -0.6, 0))
		limb("LeftHand", Vector3.new(1, 0.3, 1), Vector3.new(-1.5, -1.25, 0))
		for _, side in { { "Right", 0.5 }, { "Left", -0.5 } } do
			limb(side[1] .. "UpperLeg", Vector3.new(1, 1.22, 1), Vector3.new(side[2], -1.5, 0))
			limb(side[1] .. "LowerLeg", Vector3.new(1, 1.19, 1), Vector3.new(side[2], -2.3, 0))
			limb(side[1] .. "Foot", Vector3.new(1, 0.3, 1), Vector3.new(side[2], -2.95, 0))
		end
		-- as juntas do R15: onde giram, em relação à raiz
		local function joint(name, part0, part1, at)
			-- as juntas novas do avatar (Avatar Joint Upgrade): restrição entre dois Attachments
			if options.aju then
				local ends = {}
				for _, limbName in { part0, part1 } do
					local part = character:FindFirstChild(limbName)
					local attachment = create("Attachment", name .. "RigAttachment")
					attachment.CFrame = CFrame.new(at - part.CFrame.Position)
					setParent(attachment, part)
					table.insert(ends, attachment)
				end
				local constraint = create("AnimationConstraint", name)
				constraint.Attachment0, constraint.Attachment1 = ends[1], ends[2]
				constraint.Transform = CFrame.new()
				setParent(constraint, character:FindFirstChild(part1))
				return
			end
			local motor = create("Motor6D", name)
			motor.Part0 = character:FindFirstChild(part0)
			motor.Part1 = character:FindFirstChild(part1)
			motor.C0 = CFrame.new(at - motor.Part0.CFrame.Position)
			motor.C1 = CFrame.new(at - motor.Part1.CFrame.Position)
			motor.Transform = CFrame.new()
			setParent(motor, motor.Part1)
		end
		joint("Root", "HumanoidRootPart", "LowerTorso", Vector3.new(0, -0.8, 0))
		joint("Waist", "LowerTorso", "UpperTorso", Vector3.new(0, -0.6, 0))
		joint("Neck", "UpperTorso", "Head", Vector3.new(0, 1, 0))
		for _, side in { { "Right", 1 }, { "Left", -1 } } do
			local name, x = side[1], side[2]
			joint(name .. "Shoulder", "UpperTorso", name .. "UpperArm", Vector3.new(x * 1.3, 0.75, 0))
			joint(name .. "Elbow", name .. "UpperArm", name .. "LowerArm", Vector3.new(x * 1.5, -0.1, 0))
			joint(name .. "Wrist", name .. "LowerArm", name .. "Hand", Vector3.new(x * 1.5, -1.12, 0))
			joint(name .. "Hip", "LowerTorso", name .. "UpperLeg", Vector3.new(x * 0.5, -0.95, 0))
			joint(name .. "Knee", name .. "UpperLeg", name .. "LowerLeg", Vector3.new(x * 0.5, -1.9, 0))
			joint(name .. "Ankle", name .. "LowerLeg", name .. "Foot", Vector3.new(x * 0.5, -2.82, 0))
		end
		character.PrimaryPart = root
		local humanoid = create("Humanoid")
		setParent(humanoid, character)
		local animate = create("LocalScript", "Animate")
		animate.Enabled = true
		setParent(animate, character)
		local spawnPad = workspace:FindFirstChild("Nascimento", true)
		character:PivotTo(CFrame.new(if spawnPad then spawnPad.Position + Vector3.new(0, 3, 0) else Vector3.new(0, 4, 0)))
		setParent(character, workspace)
		return character
	end

	function engine.addPlayer(name, userId, isLocal)
		local player = create("Player", name)
		player.UserId = userId
		player.DisplayName = name
		local gui = create("PlayerGui", "PlayerGui")
		setParent(gui, player)
		setParent(player, players)
		if isLocal then
			players.LocalPlayer = player
		end
		players.PlayerAdded:Fire(player)
		player.Character = makeCharacter(player)
		player.CharacterAdded:Fire(player.Character)
		return player
	end

	-- renascer: o personagem antigo sai e um novo entra
	function engine.respawn(player)
		if player.Character then
			player.Character:Destroy()
		end
		player.Character = makeCharacter(player)
		player.CharacterAdded:Fire(player.Character)
	end

	function engine.removePlayer(player)
		players.PlayerRemoving:Fire(player)
		if player.Character then
			player.Character:Destroy()
		end
		player:Destroy()
	end

	-- física mínima: Humanoid:MoveTo e a velocidade da esquiva
	local function physics(dt)
		for humanoid in humanoids do
			local model = rawget(humanoid, "_parent")
			local root = model and model:FindFirstChild("HumanoidRootPart")
			if root and not root.Anchored then
				local goal = rawget(humanoid, "_moveTarget")
				if goal then
					local delta = Vector3.new(goal.X - root.Position.X, 0, goal.Z - root.Position.Z)
					local distance = delta.Magnitude
					if distance > 0.05 then
						local step = math.min(distance, humanoid.WalkSpeed * dt)
						model:PivotTo(model:GetPivot() + delta.Unit * step)
					end
				end
				local velocity = root.AssemblyLinearVelocity
				if velocity.Magnitude > 0.1 then
					model:PivotTo(model:GetPivot() + Vector3.new(velocity.X, 0, velocity.Z) * dt)
					root.AssemblyLinearVelocity = Vector3.zero
				end
			end
		end
	end

	function engine.step(dt)
		engine.now += dt
		engine.frame += 1
		while #deferred > 0 do
			local item = table.remove(deferred, 1)
			resume(item.thread, table.unpack(item.args, 1, item.args.n))
		end
		local due = {}
		for index = #timers, 1, -1 do
			if timers[index].at <= engine.now then
				table.insert(due, table.remove(timers, index))
			end
		end
		table.sort(due, function(a, b)
			return if a.at == b.at then a.seq < b.seq else a.at < b.at
		end)
		for _, item in due do
			resume(item.thread, table.unpack(item.args, 1, item.args.n))
		end
		run.Stepped:Fire(engine.now, dt)
		if engine.renderStep then
			task.spawn(engine.renderStep, dt)
		end
		run.RenderStepped:Fire(dt)
		run.Heartbeat:Fire(dt)
		physics(dt)
		if #engine.errors > 0 then
			error("erro nos scripts do jogo:\n" .. engine.errors[1], 0)
		end
	end

	-- avança até `done()` ser verdadeiro; falha se passar do limite
	function engine.run(seconds, done, what)
		local limit = engine.now + seconds
		while engine.now < limit do
			engine.step(0.1)
			if done and done() then
				return
			end
		end
		if done then
			error("não aconteceu em " .. seconds .. " s: " .. (what or "?"), 2)
		end
	end

	function engine.boot(instance)
		task.spawn(function()
			requireModule(instance)
		end)
		if #engine.errors > 0 then
			error("erro ao iniciar " .. instance.Name .. ":\n" .. engine.errors[1], 0)
		end
	end

	engine.game = game
	engine.workspace = workspace
	engine.players = players
	engine.input = input
	engine.require = requireModule
	engine.Enum = Enum
	engine.server = serverScripts.Server
	engine.shared = replicated.Shared
	engine.client = starter.StarterPlayerScripts.Client
	engine.lighting = lighting
	return engine
end

return Engine
