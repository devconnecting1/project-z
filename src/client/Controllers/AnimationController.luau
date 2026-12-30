--!strict
--[[
@nome AnimationController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > AnimationController
@etapa 2
@depende Logic (Poses, ItemMath)
@testar Ficar parado, andar, correr, pular, atacar em combo, usar as habilidades, esquivar, bloquear, apanhar, cair e ser levantado; olhar os inimigos se movendo.
@esperado Animações feitas em código (sem upload) para todos os jogadores: cada um é animado na tela de quem olha.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Poses = require(Shared.Logic.Poses)
local ItemMath = require(Shared.Logic.ItemMath)

local AnimationController = {}

type Scarf = { joint: Weld, base: CFrame, half: number }

type Rig = {
	-- Motor6D (avatar antigo) ou AnimationConstraint (juntas novas do Roblox)
	motors: { [Instance]: { key: string, rest: CFrame } },
	scarves: { Scarf },
	pose: Poses.Pose,
	scanAt: number,
	found: boolean,
	since: number,
	warned: boolean?,
	phase: number,
	airborne: boolean,
	calm: number, -- há quanto tempo parou de subir ou cair
	landedAt: number?,
	downedAt: number?,
	risenAt: number?,
	action: string?,
	actionAt: number,
	duration: number,
}

local rigs: { [Model]: Rig } = {}
local blocking: { [Model]: boolean? } = {}
local angles: { [Motor6D]: number } = {}
local stateSince: { [Model]: { state: string, at: number } } = {}

-- reações que um golpe já começado não deixa passar por cima
local WEAK = { dano = true, recuo = true }

local function rigOf(character: Model): Rig
	local rig = rigs[character]
	if not rig then
		local made: Rig = {
			motors = {},
			scarves = {},
			pose = {},
			scanAt = 0,
			found = false,
			since = os.clock(),
			phase = 0,
			airborne = false,
			calm = 0,
			actionAt = 0,
			duration = 0,
		}
		rigs[character] = made
		return made
	end
	return rig
end

-- o Roblox está trocando o Motor6D do avatar pelo AnimationConstraint: as duas juntas têm Transform
local function isJoint(item: Instance): boolean
	return item:IsA("Motor6D") or item:IsA("AnimationConstraint")
end

local function keyOf(item: Instance): string?
	local key = Poses.Motors[item.Name]
	if key or item:IsA("Motor6D") then
		return key
	end
	-- junta nova com outro nome: vale o membro que ela move
	local attachment = (item :: any).Attachment1
	local limb = attachment and attachment.Parent
	return limb and Poses.Limbs[limb.Name]
end

-- só a rotação em que a junta descansa
local function restOf(item: Instance): CFrame
	local joint = item :: any
	local frame: CFrame? = nil
	if item:IsA("Motor6D") then
		frame = joint.C0
	elseif joint.Attachment0 then
		frame = joint.Attachment0.CFrame
	end
	return if frame then frame - frame.Position else CFrame.new()
end

-- a animação padrão só sai de cena quando estas poses têm juntas para mexer
local function quiet(character: Model)
	local animate = character:FindFirstChild("Animate")
	if not (animate and animate:IsA("LocalScript") and animate.Enabled) then
		return
	end
	animate.Enabled = false
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	local animator = humanoid and humanoid:FindFirstChildOfClass("Animator")
	if animator then
		for _, track in animator:GetPlayingAnimationTracks() do
			track:Stop(0)
		end
	end
end

-- as juntas e o cachecol podem chegar depois do personagem: procura de novo até achar
local function scan(rig: Rig, player: Player, character: Model)
	for _, item in character:GetDescendants() do
		if isJoint(item) and not rig.motors[item] then
			local key = keyOf(item)
			if key then
				rig.motors[item] = { key = key, rest = restOf(item) }
				rig.found = true
			end
		end
	end
	if #rig.scarves == 0 then
		local costume = character:FindFirstChild("Visual")
		if costume then
			for _, part in costume:GetChildren() do
				local joint = part:FindFirstChild("Costura")
				if joint and part:IsA("BasePart") and part:GetAttribute("Balanca") then
					local weld = joint :: Weld
					table.insert(rig.scarves, { joint = weld, base = weld.C0, half = part.Size.Y / 2 })
				end
			end
		end
	end
	if player ~= Players.LocalPlayer then
		return
	end
	if rig.found then
		quiet(character)
	elseif not rig.warned and os.clock() - rig.since > 5 then
		-- aparece no console do jogo (F9), para dar para ver o que o Roblox montou
		rig.warned = true
		local seen = {}
		for _, item in character:GetDescendants() do
			if item:IsA("JointInstance") or item:IsA("Constraint") then
				table.insert(seen, item.ClassName .. " " .. item.Name)
			end
		end
		warn("[Eclipse] sem juntas para animar: " .. table.concat(seen, ", "))
	end
end

function AnimationController.act(character: Model?, name: string, seconds: number?)
	if not character then
		return
	end
	local rig = rigOf(character)
	local now = os.clock()
	if WEAK[name] and rig.action and not WEAK[rig.action] and now - rig.actionAt < rig.duration then
		return
	end
	if name == "quebra" then
		blocking[character] = nil
	end
	rig.action = name
	rig.actionAt = now
	rig.duration = seconds or Poses.Durations[name] or 0.3
end

function AnimationController.swing(character: Model?, combo: number, kind: string?)
	local weapon = kind or "espada"
	local name = Poses.forSwing(weapon, combo)
	-- a arma pesada bate mais devagar, e o desenho do golpe acompanha
	AnimationController.act(character, name, ItemMath.comboStep(weapon, combo).delay)
end

function AnimationController.block(character: Model?, on: boolean)
	if character then
		blocking[character] = if on then true else nil
	end
end

local function animatePlayer(player: Player, character: Model, dt: number, clock: number)
	local root = character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root then
		return
	end
	local rig = rigOf(character)
	if clock >= rig.scanAt then
		rig.scanAt = clock + (if rig.found and #rig.scarves > 0 then 2 else 0.3)
		scan(rig, player, character)
	end
	if not rig.found then
		return
	end
	local velocity = root.AssemblyLinearVelocity
	local speed = math.sqrt(velocity.X * velocity.X + velocity.Z * velocity.Z)
	local vertical = velocity.Y
	if math.abs(vertical) > (if rig.airborne then 2 else 10) then
		rig.airborne = true
		rig.calm = 0
	elseif rig.airborne then
		rig.calm += dt
		-- no alto do pulo a velocidade passa por zero: só conta como chão se ficar parada um instante
		if rig.calm > 0.1 then
			rig.airborne = false
			rig.landedAt = clock
		end
	end
	local down = player:GetAttribute("Downed") == true
	if down and not rig.downedAt then
		rig.downedAt = clock
		rig.action = nil
		blocking[character] = nil
	elseif not down and rig.downedAt then
		rig.downedAt = nil
		rig.risenAt = clock
	end
	local run = math.clamp((speed - 17) / 5, 0, 1)
	rig.phase = (rig.phase + dt * 2 * math.pi * speed / (7 + 3 * run)) % (2 * math.pi)
	local action = rig.action
	local progress = 0
	if action then
		progress = (clock - rig.actionAt) / rig.duration
		if progress >= 1 then
			rig.action = nil
			action = nil
		end
	end
	local guard = blocking[character] == true
	if player ~= Players.LocalPlayer then
		guard = player:GetAttribute("Blocking") == true
	end
	local target = Poses.sample({
		clock = clock,
		phase = rig.phase,
		speed = speed,
		airborne = rig.airborne,
		vertical = vertical,
		landed = if rig.landedAt then clock - rig.landedAt else nil,
		action = action,
		progress = progress,
		blocking = guard,
		downed = if rig.downedAt then clock - rig.downedAt else nil,
		risen = if rig.risenAt then clock - rig.risenAt else nil,
	})
	-- transições suaves; nos golpes, quase sem atraso
	local alpha = 1 - math.exp(-(if action then 34 else 14) * dt)
	for key, goal in target do
		local current = rig.pose[key] or goal
		local delta = goal - current
		if key == "root" then
			-- uma volta inteira do redemoinho termina onde começou
			delta = Vector3.new(delta.X, (delta.Y + 180) % 360 - 180, delta.Z)
		end
		rig.pose[key] = current + delta * alpha
	end
	for joint, info in rig.motors do
		(joint :: any).Transform = Poses.transform(rig.pose, info.key, info.rest)
	end
	-- o cachecol voa para trás conforme a velocidade
	local lift = math.min(62, speed * 2.8) + (if rig.airborne then math.clamp(-vertical, -8, 30) else 0)
	for index, scarf in rig.scarves do
		local flutter = math.sin(clock * (2.6 + speed * 0.35) + index * 1.9) * (3 + speed * 0.25)
		local angle = -math.rad(math.clamp(4 + lift + flutter, -3, 80))
		scarf.joint.C0 = scarf.base * CFrame.new(0, scarf.half, 0) * CFrame.Angles(angle, 0, 0) * CFrame.new(0, -scarf.half, 0)
	end
end

local function approach(motor: Motor6D, goal: number, dt: number): number
	local value = angles[motor] or 0
	value += (goal - value) * math.min(1, dt * 16)
	angles[motor] = value
	return value
end

local function animateEnemy(model: Model, dt: number, clock: number)
	local root = model.PrimaryPart
	if not root then
		return
	end
	local state = tostring(model:GetAttribute("State") or "idle")
	local previous = stateSince[model]
	local since = clock
	if previous and previous.state == state then
		since = previous.at
	else
		stateSince[model] = { state = state, at = clock }
	end
	local age = clock - since
	local walking = state == "chase" or root.AssemblyLinearVelocity.Magnitude > 2
	for _, motor in root:GetChildren() do
		if motor:IsA("Motor6D") then
			local name = motor.Name
			if name == "Braco" or name == "Braco2" then
				local boss = model:GetAttribute("Boss") == true
				local goal = if walking then math.sin(clock * 9) * 30 else math.sin(clock * 1.7) * 5
				if state == "windup" then
					goal = if boss then 42 else 155
				elseif state == "attack" or (state == "recover" and age < 0.3) then
					goal = if boss then -28 else 25
				elseif state == "stunned" then
					goal = -12
				end
				motor.Transform = CFrame.Angles(math.rad(approach(motor, goal, dt)), 0, 0)
			elseif name == "Cabeca" then
				local tilt = if state == "stunned"
					then math.sin(clock * 12) * 0.25
					else math.sin(clock * (if walking then 9 else 2)) * 0.06
				motor.Transform = CFrame.Angles(0, 0, tilt)
			elseif name == "Corpo" then
				local height = math.sin(clock * (if walking then 10 else 3)) * (if walking then 0.35 else 0.1)
				if state == "windup" then
					height = -0.45
				elseif state == "attack" then
					height = math.sin(math.clamp(age / 0.45, 0, 1) * math.pi) * 4
				end
				motor.Transform = CFrame.new(0, height, 0)
			end
		end
	end
	if state == "dead" then
		for _, part in model:GetDescendants() do
			if part:IsA("BasePart") and part ~= root then
				part.LocalTransparencyModifier = math.min(1, age * 1.2)
			end
		end
	end
end

function AnimationController.start()
	RunService.Stepped:Connect(function(_time: number, dt: number)
		local clock = os.clock()
		for _, player in Players:GetPlayers() do
			local character = player.Character
			if character then
				animatePlayer(player, character, dt, clock)
			end
		end
		for character in rigs do
			if not character.Parent then
				rigs[character] = nil
				blocking[character] = nil
			end
		end
		for _, model in CollectionService:GetTagged("EclipseEnemy") do
			animateEnemy(model :: Model, dt, clock)
		end
	end)
	CollectionService:GetInstanceRemovedSignal("EclipseEnemy"):Connect(function(model: Instance)
		stateSince[model :: Model] = nil
		for _, child in model:GetDescendants() do
			if child:IsA("Motor6D") then
				angles[child] = nil
			end
		end
	end)
end

return AnimationController
