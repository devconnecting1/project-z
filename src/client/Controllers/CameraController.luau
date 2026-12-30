--!strict
--[[
@nome CameraController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > CameraController
@etapa 2
@depende (nada)
@testar Girar a câmera (botão direito no PC, arrastar no celular), aproximar (roda ou pinça), entrar num portal e levar um golpe.
@esperado A câmera normal do Roblox, em terceira pessoa, que o jogador gira; depois do portal ela fica atrás do personagem.
]]
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local CameraController = {}

local MIN_ZOOM, START_ZOOM, MAX_ZOOM = 8, 17, 28

local player = Players.LocalPlayer
local shake = 0
local settings: { shake: boolean } = { shake = true }

function CameraController.shake(strength: number)
	if settings.shake then
		shake = math.min(1.2, shake + strength)
	end
end

-- depois de um teleporte, a câmera volta para trás do personagem
local function behind()
	local camera = workspace.CurrentCamera
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not camera or not root then
		return
	end
	local look = root.CFrame.LookVector
	local flat = Vector3.new(look.X, 0, look.Z)
	if flat.Magnitude < 0.1 then
		return
	end
	local from = root.Position - flat.Unit * START_ZOOM + Vector3.new(0, 7, 0)
	camera.CFrame = CFrame.lookAt(from, root.Position + Vector3.new(0, 2, 0))
end

local function update(dt: number)
	local camera = workspace.CurrentCamera
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if not camera or not humanoid then
		return
	end
	if camera.CameraType ~= Enum.CameraType.Custom then
		camera.CameraType = Enum.CameraType.Custom
	end
	if camera.CameraSubject ~= humanoid then
		camera.CameraSubject = humanoid
	end
	-- o tremor dos golpes mexe só no ponto que a câmera segue
	local jitter = Vector3.zero
	if shake > 0.01 then
		jitter = Vector3.new(math.sin(os.clock() * 71), math.sin(os.clock() * 93), 0) * shake * 0.5
		shake *= math.exp(-9 * dt)
	end
	humanoid.CameraOffset = jitter
end

function CameraController.start(shared: { shake: boolean })
	settings = shared
	-- começa um pouco afastada; o jogador aproxima e afasta à vontade depois
	player.CameraMaxZoomDistance = MAX_ZOOM
	player.CameraMinZoomDistance = START_ZOOM
	task.delay(1, function()
		player.CameraMinZoomDistance = MIN_ZOOM
	end)
	RunService:BindToRenderStep("EclipseCamera", Enum.RenderPriority.Camera.Value - 1, update)
	player:GetAttributeChangedSignal("Zone"):Connect(function()
		task.delay(0.2, behind)
	end)
end

return CameraController
