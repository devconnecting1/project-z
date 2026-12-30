--!strict
--[[
@nome ActionController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > ActionController
@etapa 2
@depende Net (Combat), AnimationController, EffectsController, Config.CombatConfig
@testar Atacar perto de um inimigo (o personagem vira para quem está à frente); dar dash enquanto anda.
@esperado O personagem vira para o alvo, anima na hora e o servidor confirma o dano.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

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

local function flat(value: Vector3): Vector3
	return Vector3.new(value.X, 0, value.Z)
end

-- para onde o golpe vai: o inimigo mais perto à frente (na direção em que anda ou em que a câmera olha);
-- sem inimigo ao alcance, essa própria direção
function ActionController.aim(range: number): Vector3
	local _, humanoid, root = parts()
	if not root then
		return Vector3.new(0, 0, -1)
	end
	local camera = workspace.CurrentCamera
	local forward = flat(if camera then camera.CFrame.LookVector else root.CFrame.LookVector)
	local walking = flat(if humanoid then humanoid.MoveDirection else Vector3.zero)
	if walking.Magnitude > 0.1 then
		forward = walking
	elseif forward.Magnitude < 0.1 then
		forward = flat(root.CFrame.LookVector)
	end
	forward = forward.Unit
	local zone = player:GetAttribute("Zone")
	local best: Vector3? = nil
	local bestScore = math.huge
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		local model = instance :: Model
		local body = model.PrimaryPart
		if body and model:GetAttribute("Zone") == zone and model:GetAttribute("State") ~= "dead" then
			local to = flat(body.Position - root.Position)
			local distance = to.Magnitude
			if distance > 0.5 and distance < range then
				local facing = to.Unit:Dot(forward)
				-- na frente (até uns 100 graus para cada lado) ou colado no jogador
				if facing > -0.2 or distance < 7 then
					local score = distance * (2 - facing)
					if score < bestScore then
						best, bestScore = to.Unit, score
					end
				end
			end
		end
	end
	return best or forward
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
