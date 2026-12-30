--!strict
--[[
@nome CameraController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > CameraController
@etapa 2
@depende (nada)
@testar Andar, girar a roda do mouse (ou pinçar no celular) e levar um golpe.
@esperado Câmera de cima e de trás que segue suave, com zoom e um leve tremor nos impactos.
]]
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")

local OFFSET = Vector3.new(0, 31, 24)

local CameraController = {}

local zoom = 1
local shake = 0
local focus: Vector3? = nil
local settings: { shake: boolean } = { shake = true }

function CameraController.shake(strength: number)
	if settings.shake then
		shake = math.min(1.2, shake + strength)
	end
end

local function update(dt: number)
	local camera = workspace.CurrentCamera
	local character = Players.LocalPlayer.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not camera or not root then
		return
	end
	camera.CameraType = Enum.CameraType.Scriptable
	camera.FieldOfView = 60
	local goal = root.Position + Vector3.new(0, 2, 0)
	local current: Vector3 = focus or goal
	-- teleporte (portal, volta para a vila): pula direto
	if (goal - current).Magnitude > 60 then
		current = goal
	end
	current = current:Lerp(goal, 1 - math.exp(-12 * dt))
	focus = current
	local jitter = Vector3.zero
	if shake > 0.01 then
		jitter = Vector3.new(math.sin(os.clock() * 71), math.sin(os.clock() * 93), 0) * shake * 0.6
		shake *= math.exp(-9 * dt)
	end
	camera.CFrame = CFrame.lookAt(current + OFFSET * zoom + jitter, current + jitter)
	camera.Focus = CFrame.new(current)
end

local function setZoom(value: number)
	zoom = math.clamp(value, 0.6, 1.5)
end

function CameraController.start(shared: { shake: boolean })
	settings = shared
	RunService:BindToRenderStep("EclipseCamera", Enum.RenderPriority.Camera.Value + 1, update)
	UserInputService.InputChanged:Connect(function(input: InputObject, processed: boolean)
		if not processed and input.UserInputType == Enum.UserInputType.MouseWheel then
			setZoom(zoom - input.Position.Z * 0.1)
		end
	end)
	local pinchStart = 1
	UserInputService.TouchPinch:Connect(
		function(_positions, scale: number, _velocity, state: Enum.UserInputState, processed: boolean)
			if processed then
				return
			end
			if state == Enum.UserInputState.Begin then
				pinchStart = zoom
			else
				setZoom(pinchStart / math.max(scale, 0.1))
			end
		end
	)
end

return CameraController
