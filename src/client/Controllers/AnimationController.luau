--!strict
--[[
@nome AnimationController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > AnimationController
@etapa 2
@depende (nada)
@testar Atacar em combo, bloquear e olhar os inimigos se movendo.
@esperado Animações feitas em código (sem upload): golpes, guarda, braços que avisam, gosma que salta.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local AnimationController = {}

type Swing = { start: number, duration: number, combo: number }

local swings: { [Model]: Swing } = {}
local blocking: { [Model]: boolean? } = {}
local angles: { [Motor6D]: number } = {}
local stateSince: { [Model]: { state: string, at: number } } = {}

local function shoulder(character: Model): (Motor6D?, boolean)
	local upper = character:FindFirstChild("RightUpperArm")
	if upper then
		return upper:FindFirstChild("RightShoulder") :: Motor6D?, false
	end
	local torso = character:FindFirstChild("Torso")
	if torso then
		return torso:FindFirstChild("Right Shoulder") :: Motor6D?, true
	end
	return nil, false
end

function AnimationController.swing(character: Model?, combo: number)
	if character then
		swings[character] = { start = os.clock(), duration = if combo == 3 then 0.34 else 0.24, combo = combo }
	end
end

function AnimationController.block(character: Model?, on: boolean)
	if character then
		blocking[character] = if on then true else nil
	end
end

local function pose(character: Model): CFrame?
	local motor, classic = shoulder(character)
	if not motor then
		return nil
	end
	local function raise(forward: number, side: number): CFrame
		-- R6 tem o ombro girado: o "para a frente" é o eixo Z
		if classic then
			return CFrame.Angles(0, math.rad(side), math.rad(forward))
		end
		return CFrame.Angles(math.rad(forward), math.rad(side), 0)
	end
	local swing = swings[character]
	if swing then
		local t = (os.clock() - swing.start) / swing.duration
		if t >= 1 then
			swings[character] = nil
		elseif swing.combo == 1 then
			return raise(160 - 140 * t, -20 * t)
		elseif swing.combo == 2 then
			return raise(90, -70 + 150 * t)
		else
			return raise(185 - 170 * math.min(1, t * 1.4), 0)
		end
	end
	if blocking[character] then
		return raise(85, 55)
	end
	return nil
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
	local memory = stateSince[model]
	if not memory or memory.state ~= state then
		memory = { state = state, at = clock }
		stateSince[model] = memory
	end
	local age = clock - (memory :: { state: string, at: number }).at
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
		for _, player in Players:GetPlayers() do
			local character = player.Character
			if character then
				local transform = pose(character)
				if transform then
					local motor = shoulder(character)
					if motor then
						motor.Transform = transform
					end
				end
			end
		end
		local clock = os.clock()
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
	Players.PlayerRemoving:Connect(function(player: Player)
		if player.Character then
			swings[player.Character] = nil
			blocking[player.Character] = nil
		end
	end)
end

return AnimationController
