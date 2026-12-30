--!strict
--[[
@nome ActionController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > ActionController
@etapa 2
@depende Net (Combat), AnimationController, EffectsController, Config.CombatConfig
@testar Atacar mirando com o mouse (PC) ou perto de um inimigo (celular); dar dash enquanto anda.
@esperado O personagem vira para o alvo, anima na hora e o servidor confirma o dano.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local CombatConfig = require(Shared.Config.CombatConfig)
local ItemConfig = require(Shared.Config.ItemConfig)
local ItemMath = require(Shared.Logic.ItemMath)
local AnimationController = require(script.Parent.AnimationController)
local EffectsController = require(script.Parent.EffectsController)

local ActionController = {}

local player = Players.LocalPlayer
local remotes: Net.Remotes = {}
local combo = 0
local lastAttack = 0
local nextAttack = 0
local holding = false
local blocking = false
local moving: RBXScriptConnection? = nil

local function parts(): (Model?, Humanoid?, BasePart?)
	local character = player.Character
	if not character then
		return nil, nil, nil
	end
	return character, character:FindFirstChildOfClass("Humanoid"), character:FindFirstChild("HumanoidRootPart") :: BasePart?
end

local function canAct(): boolean
	return player:GetAttribute("Downed") ~= true
end

local function number(name: string): number
	local value = player:GetAttribute(name)
	return if type(value) == "number" then value else 0
end

-- no celular: o inimigo mais perto
local function nearestEnemy(origin: Vector3, range: number): Vector3?
	local zone = player:GetAttribute("Zone")
	local best: Vector3? = nil
	local bestDistance = range
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		local model = instance :: Model
		local root = model.PrimaryPart
		if root and model:GetAttribute("Zone") == zone and model:GetAttribute("State") ~= "dead" then
			local distance = Vector3.new(root.Position.X - origin.X, 0, root.Position.Z - origin.Z).Magnitude
			if distance < bestDistance then
				best, bestDistance = root.Position, distance
			end
		end
	end
	return best
end

function ActionController.aim(range: number): Vector3
	local _, _, root = parts()
	if not root then
		return Vector3.new(0, 0, -1)
	end
	local target: Vector3? = nil
	local camera = workspace.CurrentCamera
	if UserInputService.MouseEnabled and camera then
		local mouse = UserInputService:GetMouseLocation()
		local ray = camera:ViewportPointToRay(mouse.X, mouse.Y)
		if ray.Direction.Y < -0.01 then
			local t = (root.Position.Y - ray.Origin.Y) / ray.Direction.Y
			target = ray.Origin + ray.Direction * t
		end
	else
		target = nearestEnemy(root.Position, range)
	end
	if target then
		local flat = Vector3.new(target.X - root.Position.X, 0, target.Z - root.Position.Z)
		if flat.Magnitude > 0.5 then
			return flat.Unit
		end
	end
	local look = root.CFrame.LookVector
	return Vector3.new(look.X, 0, look.Z).Unit
end

local function face(direction: Vector3)
	local _, humanoid, root = parts()
	if root and humanoid then
		humanoid.AutoRotate = false
		root.CFrame = CFrame.lookAt(root.Position, root.Position + direction)
		task.delay(0.25, function()
			humanoid.AutoRotate = true
		end)
	end
end

function ActionController.attack()
	local now = os.clock()
	if not canAct() or blocking or now < nextAttack then
		return
	end
	if now - lastAttack > CombatConfig.ComboResetSeconds then
		combo = 1
	else
		combo = combo % #CombatConfig.Combo + 1
	end
	local kind = tostring(player:GetAttribute("WeaponKind") or "espada")
	local weapon = ItemConfig.Weapons[kind] or ItemConfig.Weapons.espada
	lastAttack = now
	nextAttack = now + ItemMath.comboStep(kind, combo).delay
	local direction = ActionController.aim(if weapon.ranged then weapon.length else 16)
	face(direction)
	remotes.Combat:FireServer("attack", direction)
	local character = player.Character
	AnimationController.swing(character, combo, kind)
end

-- segurar o botão repete o combo
function ActionController.hold(on: boolean)
	holding = on
	if on then
		ActionController.attack()
	end
end

function ActionController.block(on: boolean)
	if on and not canAct() then
		return
	end
	if blocking == on then
		return
	end
	blocking = on
	remotes.Combat:FireServer("block", on)
	AnimationController.block(player.Character, on)
end

local function push(direction: Vector3, speed: number, seconds: number)
	local _, _, root = parts()
	if not root then
		return
	end
	if moving then
		moving:Disconnect()
	end
	local start = os.clock()
	moving = RunService.Heartbeat:Connect(function()
		if os.clock() - start > seconds or not root.Parent then
			if moving then
				moving:Disconnect()
				moving = nil
			end
			return
		end
		root.AssemblyLinearVelocity = Vector3.new(direction.X * speed, root.AssemblyLinearVelocity.Y, direction.Z * speed)
	end)
end

function ActionController.dash()
	local _, humanoid, root = parts()
	if not canAct() or not root or not humanoid then
		return
	end
	if number("DashReadyAt") > workspace:GetServerTimeNow() or number("Energy") < CombatConfig.Dash.cost then
		return
	end
	local direction = humanoid.MoveDirection
	if direction.Magnitude < 0.1 then
		direction = root.CFrame.LookVector
	end
	ActionController.block(false)
	remotes.Combat:FireServer("dash")
	AnimationController.act(player.Character, "esquiva")
	push(Vector3.new(direction.X, 0, direction.Z).Unit, CombatConfig.Dash.speed, CombatConfig.Dash.duration)
end

function ActionController.sprint(on: boolean)
	remotes.Combat:FireServer("sprint", on)
end

function ActionController.skill(index: number)
	local skill = CombatConfig.Skills[index]
	if not skill or not canAct() or blocking then
		return
	end
	if number("Skill" .. index .. "ReadyAt") > workspace:GetServerTimeNow() or number("Energy") < skill.energy then
		return
	end
	local direction = ActionController.aim(skill.length or skill.radius or 20)
	face(direction)
	remotes.Combat:FireServer("skill", index, direction)
	AnimationController.act(player.Character, skill.id)
	if skill.id == "investida" then
		push(direction, (skill.length or 20) / 0.22, 0.22)
	end
	EffectsController.sound("click")
end

function ActionController.start(serverRemotes: Net.Remotes)
	remotes = serverRemotes
	RunService.Heartbeat:Connect(function()
		if holding then
			ActionController.attack()
		end
	end)
	player.CharacterAdded:Connect(function()
		blocking = false
		holding = false
	end)
end

return ActionController
