--!strict
--[[
@nome EffectsController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > EffectsController
@etapa 2
@depende Net (eventos Fx), CameraController, AnimationController, HudController, UI.Theme
@testar Bater, aparar, usar habilidades, ver os avisos vermelhos no chão dos inimigos.
@esperado Números de dano, faíscas, arcos, avisos, flechas e sons; tudo some sozinho.
]]
local Debris = game:GetService("Debris")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local SoundService = game:GetService("SoundService")
local TweenService = game:GetService("TweenService")

local Theme = require(script.Parent.Parent.UI.Theme)
local ItemConfig = require(game:GetService("ReplicatedStorage"):WaitForChild("Shared").Config.ItemConfig)
local AnimationController = require(script.Parent.AnimationController)
local CameraController = require(script.Parent.CameraController)
local HudController = require(script.Parent.HudController)

local rgb = Color3.fromRGB
local v = Vector3.new

-- sons que vêm com o Roblox: provisórios, até termos os nossos
local SOUNDS: { [string]: { id: string, volume: number, speed: number } } = {
	swing = { id = "rbxasset://sounds/swordslash.wav", volume = 0.35, speed = 1.1 },
	hit = { id = "rbxasset://sounds/action_jump_land.mp3", volume = 0.5, speed = 1.5 },
	crit = { id = "rbxasset://sounds/action_jump_land.mp3", volume = 0.8, speed = 0.9 },
	parry = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.6, speed = 1.4 },
	hurt = { id = "rbxasset://sounds/snap.mp3", volume = 0.6, speed = 0.7 },
	skill = { id = "rbxasset://sounds/swordlunge.wav", volume = 0.5, speed = 0.8 },
	good = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.5, speed = 0.8 },
	click = { id = "rbxasset://sounds/clickfast.wav", volume = 0.4, speed = 1 },
}

local EffectsController = {}

local folder: Folder
local settings: { sound: boolean } = { sound = true }
local numbers = 0
local lastPlayed: { [string]: number } = {}
local shots: { [number]: { part: Part, dir: Vector3, speed: number, expires: number } } = {}

function EffectsController.sound(name: string)
	local info = SOUNDS[name]
	if not settings.sound or not info or os.clock() - (lastPlayed[name] or 0) < 0.06 then
		return
	end
	lastPlayed[name] = os.clock()
	local sound = Instance.new("Sound")
	sound.SoundId = info.id
	sound.Volume = info.volume
	sound.PlaybackSpeed = info.speed
	sound.Parent = SoundService
	sound:Play()
	Debris:AddItem(sound, 3)
end

local function part(size: Vector3, cframe: CFrame, color: Color3, transparency: number, life: number): Part
	local piece = Instance.new("Part")
	piece.Anchored = true
	piece.CanCollide = false
	piece.CanQuery = false
	piece.CanTouch = false
	piece.CastShadow = false
	piece.Material = Enum.Material.Neon
	piece.Size = size
	piece.CFrame = cframe
	piece.Color = color
	piece.Transparency = transparency
	piece.Parent = folder
	Debris:AddItem(piece, life)
	return piece
end

local function fade(piece: BasePart, seconds: number, goal: { [string]: any }?)
	local target: { [string]: any } = goal or {}
	target.Transparency = 1
	TweenService:Create(piece, TweenInfo.new(seconds, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), target):Play()
end

local function burst(position: Vector3, color: Color3, count: number)
	for index = 1, count do
		local angle = index / count * math.pi * 2 + math.random()
		local out = v(math.cos(angle), 0.6 + math.random(), math.sin(angle)) * (2 + math.random() * 2)
		local bit = part(v(0.35, 0.35, 0.35), CFrame.new(position), color, 0, 0.45)
		fade(bit, 0.4, { CFrame = CFrame.new(position + out) * CFrame.Angles(angle, angle, 0) })
	end
end

function EffectsController.number(position: Vector3, text: string, color: Color3, size: number)
	if numbers >= 24 then
		return
	end
	numbers += 1
	local anchor =
		part(v(0.2, 0.2, 0.2), CFrame.new(position + v(math.random() * 2 - 1, 2.5, math.random() * 2 - 1)), color, 1, 0.8)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(200, 50)
	gui.AlwaysOnTop = true
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Font = Theme.bold
	label.TextSize = size
	label.TextColor3 = color
	label.TextStrokeColor3 = Theme.ink
	label.TextStrokeTransparency = 0.2
	label.Text = text
	label.Parent = gui
	gui.Parent = anchor
	TweenService:Create(anchor, TweenInfo.new(0.7), { CFrame = anchor.CFrame + v(0, 2.5, 0) }):Play()
	task.delay(0.75, function()
		numbers -= 1
	end)
end

local function characterOf(userId: number): Model?
	local player = Players:GetPlayerByUserId(userId)
	return player and player.Character
end

local function arc(character: Model, combo: number, range: number, width: number)
	local root = character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root then
		return
	end
	local spread = math.min(width, 220)
	local radius = math.max(3.5, range - 3)
	local color = if combo == 3 then rgb(255, 204, 120) else rgb(226, 236, 255)
	local segments = 9
	for index = 0, segments do
		local t = index / segments
		local angle = math.rad(-spread / 2 + spread * (if combo == 2 then 1 - t else t))
		local frame = root.CFrame * CFrame.Angles(0, angle, 0) * CFrame.new(0, 0.2, -radius)
		local bit = part(v(radius * math.rad(spread) / segments, 0.25, 0.9), frame, color, 0.35 + 0.4 * (1 - t), 0.25)
		fade(bit, 0.2)
	end
end

local function ringOf(center: Vector3, radius: number, width: number, color: Color3, transparency: number, life: number): { Part }
	local list: { Part } = {}
	local segments = 28
	for index = 1, segments do
		local angle = index / segments * math.pi * 2
		local at = center + v(math.cos(angle), 0, math.sin(angle)) * radius
		local length = 2 * math.pi * radius / segments + 0.3
		table.insert(list, part(v(length, 0.2, width), CFrame.lookAt(at, center), color, transparency, life))
	end
	return list
end

local function disc(center: Vector3, radius: number, color: Color3, transparency: number, life: number): Part
	local piece =
		part(v(0.2, radius * 2, radius * 2), CFrame.new(center) * CFrame.Angles(0, 0, math.pi / 2), color, transparency, life)
	piece.Shape = Enum.PartType.Cylinder
	return piece
end

-- o aviso no chão: a parte cheia cresce até o instante do golpe
local function telegraph(data: { [string]: any })
	local red = rgb(236, 72, 92)
	local ground = (data.ground or 0) + 0.25
	local duration: number = data.duration
	local life = duration + 0.1
	if data.shape == "circle" then
		local center = v(data.position.X, ground, data.position.Z)
		ringOf(center, data.radius, 0.4, red, 0.1, life)
		local fill = disc(center, 0.5, red, 0.65, life)
		TweenService
			:Create(fill, TweenInfo.new(duration, Enum.EasingStyle.Linear), { Size = v(0.2, data.radius * 2, data.radius * 2) })
			:Play()
	elseif data.shape == "rect" then
		local from = v(data.from.X, ground, data.from.Z)
		local frame = CFrame.lookAt(from, from + data.dir)
		part(v(data.width, 0.15, data.length), frame * CFrame.new(0, 0, -data.length / 2), red, 0.75, life)
		local fill = part(v(data.width, 0.2, 0.2), frame, red, 0.45, life)
		TweenService:Create(fill, TweenInfo.new(duration, Enum.EasingStyle.Linear), {
			Size = v(data.width, 0.2, data.length),
			CFrame = frame * CFrame.new(0, 0, -data.length / 2),
		}):Play()
	else
		local center = v(data.position.X, ground, data.position.Z)
		ringOf(center, data.inner, 0.5, rgb(150, 240, 170), 0.1, life)
		local band = ringOf(center, (data.inner + data.outer) / 2, data.outer - data.inner, red, 0.85, life)
		for _, piece in band do
			TweenService:Create(piece, TweenInfo.new(duration, Enum.EasingStyle.Linear), { Transparency = 0.45 }):Play()
		end
	end
end

local function skill(data: { [string]: any })
	local position: Vector3 = data.position
	local mine = data.userId == Players.LocalPlayer.UserId
	if not mine then
		AnimationController.act(characterOf(data.userId), data.skill)
	end
	EffectsController.sound("skill")
	if data.skill == "redemoinho" then
		for _, piece in ringOf(position, 3, 1.4, rgb(226, 236, 255), 0.2, 0.45) do
			local out = piece.Position + (piece.Position - position).Unit * (data.radius - 3)
			fade(piece, 0.4, { CFrame = CFrame.lookAt(out, position) })
		end
		CameraController.shake(if mine then 0.3 else 0)
	elseif data.skill == "lamina_lunar" then
		local frame = CFrame.lookAt(position, position + data.dir)
		for index = -3, 3 do
			local piece = part(
				v(data.width / 6, 0.5, 1.6),
				frame * CFrame.new(index * data.width / 7, 0, -2 + math.abs(index) * 0.7),
				rgb(186, 150, 255),
				0.1,
				0.4
			)
			fade(piece, 0.38, { CFrame = piece.CFrame + data.dir * data.length })
		end
	elseif data.skill == "investida" then
		local frame = CFrame.lookAt(position, position + data.dir)
		local trail = part(
			v(data.width * 0.6, 0.4, data.length),
			frame * CFrame.new(0, -1.5, -data.length / 2),
			rgb(255, 170, 80),
			0.35,
			0.45
		)
		fade(trail, 0.4)
	elseif data.skill == "aurora" then
		local wave = disc(position - v(0, 2.5, 0), 2, rgb(130, 236, 160), 0.5, 0.7)
		fade(wave, 0.65, { Size = v(0.2, data.radius * 2, data.radius * 2) })
	end
end

local function hit(data: { [string]: any })
	local position: Vector3 = data.position
	if data.burn then
		EffectsController.number(position, tostring(data.amount), rgb(255, 150, 70), 16)
		return
	end
	if data.crit then
		EffectsController.number(position, tostring(data.amount) .. "!", Theme.gold, 30)
		burst(position, Theme.gold, 8)
		EffectsController.sound("crit")
		CameraController.shake(0.25)
	else
		EffectsController.number(position, tostring(data.amount), Theme.cream, 21)
		burst(position, rgb(216, 226, 240), 5)
		EffectsController.sound("hit")
		CameraController.shake(0.1)
	end
	local model: Model? = data.model
	if model and model.Parent then
		local highlight = Instance.new("Highlight")
		highlight.FillColor = rgb(255, 255, 255)
		highlight.FillTransparency = 0.35
		highlight.OutlineTransparency = 1
		highlight.DepthMode = Enum.HighlightDepthMode.Occluded
		highlight.Parent = model
		Debris:AddItem(highlight, 0.09)
	end
end

-- o tiro do arco e a onda do cajado
local function bolt(data: { [string]: any })
	local origin: Vector3, dir: Vector3 = data.position, data.dir
	local length: number, width: number = data.length, data.width
	local magic = data.kind == "cajado"
	local color = if magic then rgb(186, 150, 255) else rgb(255, 232, 170)
	local frame = CFrame.lookAt(origin, origin + dir)
	local head = part(
		v(if magic then width * 0.35 else 0.3, if magic then 0.9 else 0.3, if magic then 1.4 else 3),
		frame * CFrame.new(0, 0.4, -2),
		color,
		0.05,
		0.35
	)
	TweenService:Create(head, TweenInfo.new(0.16), { CFrame = frame * CFrame.new(0, 0.4, -length) }):Play()
	local trail = part(v(width * 0.3, 0.15, length), frame * CFrame.new(0, 0.3, -length / 2), color, 0.6, 0.3)
	fade(trail, 0.25)
end

function EffectsController.handle(data: { [string]: any })
	local kind = data.type
	local mine = data.userId == Players.LocalPlayer.UserId
	if kind == "swing" then
		local character = characterOf(data.userId)
		if character then
			if not mine then
				AnimationController.swing(character, data.combo, data.kind)
			end
			local weapon = ItemConfig.Weapons[data.kind]
			if weapon and weapon.ranged then
				bolt(data)
			else
				arc(character, data.combo, data.range, data.arc)
			end
		end
		EffectsController.sound("swing")
	elseif kind == "hit" then
		hit(data)
	elseif kind == "playerHit" then
		local position: Vector3 = data.position
		local reaction = { parry = "aparar", block = "recuo", guardbreak = "quebra" }
		AnimationController.act(characterOf(data.userId), reaction[data.outcome] or "dano")
		if data.outcome == "parry" then
			EffectsController.number(position, "APAROU!", Theme.energy, 26)
			burst(position, Theme.energy, 10)
			EffectsController.sound("parry")
		else
			local color = if data.outcome == "block" then Theme.muted else Theme.hp
			EffectsController.number(position, "-" .. tostring(data.amount), color, 20)
			if mine then
				EffectsController.sound("hurt")
				CameraController.shake(if data.outcome == "block" then 0.2 else 0.55)
				if data.outcome ~= "block" then
					HudController.flash()
				end
			end
		end
	elseif kind == "telegraph" then
		telegraph(data)
	elseif kind == "skill" then
		skill(data)
	elseif kind == "projectile" then
		local frame = CFrame.lookAt(data.from, data.from + data.dir)
		local arrow = part(v(0.35, 0.35, 2.4), frame, rgb(196, 140, 255), 0, data.life + 0.1)
		shots[data.id] = { part = arrow, dir = data.dir, speed = data.speed, expires = os.clock() + data.life }
	elseif kind == "projectileEnd" then
		local shot = shots[data.id]
		if shot then
			burst(shot.part.Position, rgb(196, 140, 255), 4)
			shot.part:Destroy()
			shots[data.id] = nil
		end
	elseif kind == "death" then
		burst(data.position, rgb(150, 96, 220), 12)
	elseif kind == "spawn" then
		local puff = disc(data.position + v(0, 0.3, 0), 0.5, rgb(150, 96, 220), 0.3, 0.6)
		fade(puff, 0.55, { Size = v(0.2, 7, 7) })
	elseif kind == "heal" then
		if data.position and data.amount > 0 then
			EffectsController.number(data.position, "+" .. tostring(data.amount), Theme.good, 22)
		end
		EffectsController.sound("good")
	elseif kind == "levelup" or kind == "forge" then
		local character = characterOf(data.userId)
		local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
		if root then
			local column = part(v(4, 12, 4), CFrame.new(root.Position + v(0, 3, 0)), Theme.gold, 0.55, 0.8)
			fade(column, 0.75, { Size = v(0.5, 18, 0.5) })
		end
		EffectsController.sound("good")
	elseif kind == "dash" then
		if not mine then
			AnimationController.act(characterOf(data.userId), "esquiva")
		end
		local ghost = part(v(2, 4, 1), CFrame.new(data.position), rgb(170, 220, 255), 0.55, 0.35)
		fade(ghost, 0.3)
	end
end

function EffectsController.start(shared: { sound: boolean })
	settings = shared
	folder = Instance.new("Folder")
	folder.Name = "EclipseFx"
	folder.Parent = workspace
	RunService.RenderStepped:Connect(function(dt: number)
		for id, shot in shots do
			if os.clock() >= shot.expires or not shot.part.Parent then
				shot.part:Destroy()
				shots[id] = nil
			else
				shot.part.CFrame += shot.dir * shot.speed * dt
			end
		end
	end)
end

return EffectsController
