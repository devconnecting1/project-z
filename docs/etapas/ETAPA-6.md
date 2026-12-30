# Etapa 6: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ServerScriptService > Server > World > Skins

---

## Skins

1. **Nome:** Skins
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > World > Skins
4. **Código completo** (`src/server/World/Skins.luau`):

```lua
--!strict
--[[
@nome Skins
@tipo ModuleScript
@local ServerScriptService > Server > World > Skins
@etapa 6
@depende (nada)
@testar Entrar no jogo: o avatar do Roblox some e aparece o samurai; andar, atacar e usar habilidades.
@esperado Peças próprias presas em cada parte do corpo, que se mexem com as animações; nada de roupa ou chapéu do avatar.
]]

-- Pixel art em 3D: muitas placas pequenas, três tons por cor e fios de contraste.
-- Cada peça é medida no corpo padrão R15 e esticada para o tamanho real da parte.

type Box = {
	size: Vector3,
	at: Vector3,
	color: Color3,
	tilt: Vector3?, -- graus
	glow: boolean?,
}

local rgb = Color3.fromRGB
local v = Vector3.new

local function box(size: Vector3, at: Vector3, color: Color3, tilt: Vector3?, glow: boolean?): Box
	return { size = size, at = at, color = color, tilt = tilt, glow = glow }
end

local function add(list: { Box }, more: { Box })
	for _, value in more do
		table.insert(list, value)
	end
end

-- espelha para o lado esquerdo do corpo
local function mirrored(list: { Box }): { Box }
	local copy: { Box } = {}
	for _, value in list do
		local tilt = value.tilt
		table.insert(copy, {
			size = value.size,
			at = v(-value.at.X, value.at.Y, value.at.Z),
			color = value.color,
			tilt = if tilt then v(tilt.X, -tilt.Y, -tilt.Z) else nil,
			glow = value.glow,
		})
	end
	return copy
end

type Palette = {
	cloth: Color3,
	clothDark: Color3,
	clothLight: Color3,
	sash: Color3,
	sashDark: Color3,
	sashLight: Color3,
	leg: Color3,
	legDark: Color3,
	legLight: Color3,
	leather: Color3,
	leatherDark: Color3,
	straw: Color3,
	strawDark: Color3,
	strawLight: Color3,
}

local SKIN = rgb(244, 198, 150)
local EMBER = rgb(255, 170, 72)
local FLAME = rgb(255, 222, 120)
local HAIR = rgb(30, 24, 34)
local WHITE = rgb(232, 226, 212)
local BRASS = rgb(222, 178, 90)
local STEEL = rgb(108, 116, 134)
local INK = rgb(26, 20, 30)

local RONIN: Palette = {
	cloth = rgb(52, 62, 112),
	clothDark = rgb(36, 42, 82),
	clothLight = rgb(78, 92, 150),
	sash = rgb(180, 50, 54),
	sashDark = rgb(128, 30, 42),
	sashLight = rgb(222, 88, 72),
	leg = rgb(62, 56, 74),
	legDark = rgb(42, 38, 54),
	legLight = rgb(88, 80, 102),
	leather = rgb(128, 82, 50),
	leatherDark = rgb(86, 52, 34),
	straw = rgb(214, 170, 90),
	strawDark = rgb(166, 122, 58),
	strawLight = rgb(240, 204, 122),
}

local function face(p: Palette): { Box }
	local list = {
		box(v(1.08, 1.06, 1.06), v(0, -0.02, 0), SKIN),
		-- olhos com um pixel de brilho, sobrancelhas firmes
		box(v(0.22, 0.18, 0.04), v(-0.24, 0.04, -0.54), INK),
		box(v(0.22, 0.18, 0.04), v(0.24, 0.04, -0.54), INK),
		box(v(0.08, 0.08, 0.02), v(-0.2, 0.09, -0.565), WHITE),
		box(v(0.08, 0.08, 0.02), v(0.28, 0.09, -0.565), WHITE),
		box(v(0.34, 0.08, 0.05), v(-0.25, 0.21, -0.55), HAIR, v(0, 0, -12)),
		box(v(0.34, 0.08, 0.05), v(0.25, 0.21, -0.55), HAIR, v(0, 0, 12)),
		-- lenço cobrindo a boca
		box(v(1.16, 0.4, 1.14), v(0, -0.34, 0), p.sash),
		box(v(1.18, 0.09, 1.16), v(0, -0.5, 0), p.sashDark),
		box(v(0.4, 0.07, 0.04), v(-0.2, -0.2, -0.58), p.sashLight),
		-- cabelo atrás e mechas na frente
		box(v(1.14, 0.9, 0.2), v(0, 0.08, 0.52), HAIR),
		box(v(0.12, 0.66, 0.74), v(-0.57, 0.12, 0.14), HAIR),
		box(v(0.12, 0.66, 0.74), v(0.57, 0.12, 0.14), HAIR),
		box(v(0.13, 0.56, 0.13), v(-0.53, -0.04, -0.5), HAIR, v(0, 0, -6)),
		box(v(0.13, 0.4, 0.13), v(0.53, 0.04, -0.5), HAIR, v(0, 0, 6)),
		box(v(0.3, 0.55, 0.26), v(0, -0.25, 0.68), HAIR, v(25, 0, 0)),
	}
	return list
end

-- o brasão: a chama da Candeia em pixels
local function crest(x: number, y: number, z: number): { Box }
	return {
		box(v(0.22, 0.1, 0.03), v(x, y - 0.14, z), BRASS),
		box(v(0.18, 0.14, 0.03), v(x, y - 0.03, z), EMBER),
		box(v(0.1, 0.1, 0.03), v(x + 0.03, y + 0.08, z), EMBER),
		box(v(0.06, 0.08, 0.03), v(x, y + 0.16, z), FLAME),
		box(v(0.07, 0.07, 0.035), v(x, y - 0.03, z), FLAME),
	}
end

-- chapéu de palha largo, em degraus
local function kasa(p: Palette): { Box }
	local list = {
		box(v(2.9, 0.12, 2.9), v(0, 0.46, 0), p.straw),
		box(v(2.4, 0.13, 2.4), v(0, 0.57, 0), p.strawLight),
		box(v(1.92, 0.13, 1.92), v(0, 0.69, 0), p.straw),
		box(v(1.44, 0.13, 1.44), v(0, 0.81, 0), p.strawLight),
		box(v(0.96, 0.13, 0.96), v(0, 0.93, 0), p.straw),
		box(v(0.5, 0.13, 0.5), v(0, 1.05, 0), p.strawDark),
		box(v(0.2, 0.14, 0.2), v(0, 1.17, 0), p.sash),
		-- aba: borda escura e trama
		box(v(3.02, 0.08, 0.14), v(0, 0.41, -1.45), p.strawDark),
		box(v(3.02, 0.08, 0.14), v(0, 0.41, 1.45), p.strawDark),
		box(v(0.14, 0.08, 2.76), v(-1.45, 0.41, 0), p.strawDark),
		box(v(0.14, 0.08, 2.76), v(1.45, 0.41, 0), p.strawDark),
		box(v(2.9, 0.03, 0.1), v(0, 0.53, 0.75), p.strawDark),
		box(v(2.9, 0.03, 0.1), v(0, 0.53, -0.75), p.strawDark),
		box(v(0.1, 0.03, 2.9), v(0.75, 0.535, 0), p.strawDark),
		box(v(0.1, 0.03, 2.9), v(-0.75, 0.535, 0), p.strawDark),
	}
	for _, index in { -1.5, 0, 1.5 } do
		local at = index * 0.55
		add(list, {
			box(v(0.22, 0.03, 0.14), v(at + 0.14, 0.525, -1.28), p.strawLight),
			box(v(0.14, 0.03, 0.22), v(1.28, 0.525, at + 0.14), p.strawLight),
			box(v(0.14, 0.03, 0.22), v(-1.28, 0.525, at - 0.14), p.strawLight),
		})
	end
	return list
end

local function chest(p: Palette): { Box }
	local list = {
		box(v(1.86, 1.56, 0.96), v(0, 0, 0), p.cloth),
		-- sombra nas laterais e luz no alto: três tons
		box(v(0.22, 1.5, 1.0), v(-0.84, -0.02, 0), p.clothDark),
		box(v(0.22, 1.5, 1.0), v(0.84, -0.02, 0), p.clothDark),
		box(v(1.44, 0.14, 1.0), v(0, 0.7, 0), p.clothLight),
		box(v(1.9, 0.2, 1.02), v(0, -0.66, 0), p.clothDark),
		box(v(1.5, 0.07, 1.04), v(0, -0.38, 0), p.clothLight),
		-- golas do quimono em V e o peito
		box(v(0.34, 0.36, 0.03), v(0, 0.6, -0.5), SKIN),
		box(v(0.14, 1.06, 0.06), v(-0.24, 0.3, -0.52), WHITE, v(0, 0, -24)),
		box(v(0.14, 1.06, 0.06), v(0.24, 0.3, -0.53), WHITE, v(0, 0, 24)),
		box(v(0.2, 1.08, 0.05), v(-0.38, 0.28, -0.515), p.clothLight, v(0, 0, -24)),
		box(v(0.2, 1.08, 0.05), v(0.38, 0.28, -0.515), p.clothLight, v(0, 0, 24)),
		-- correia de couro atravessada, com fivela
		box(v(0.24, 1.86, 0.06), v(0.02, 0, -0.55), p.leather, v(0, 0, 46)),
		box(v(0.06, 1.86, 0.02), v(0.02, 0, -0.585), p.leatherDark, v(0, 0, 46)),
		box(v(0.3, 0.3, 0.05), v(-0.04, 0.06, -0.6), BRASS, v(0, 0, 46)),
		box(v(0.14, 0.14, 0.03), v(-0.04, 0.06, -0.63), p.leatherDark, v(0, 0, 46)),
		box(v(0.24, 1.86, 0.06), v(-0.02, 0, 0.53), p.leatherDark, v(0, 0, -46)),
		-- capa de palha nas costas
		box(v(1.8, 0.28, 0.16), v(0, 0.56, 0.58), p.strawDark, v(-8, 0, 0)),
		box(v(1.6, 0.28, 0.13), v(0, 0.32, 0.6), p.straw, v(-10, 0, 0)),
		box(v(1.3, 0.26, 0.1), v(0, 0.09, 0.6), p.strawDark, v(-12, 0, 0)),
		-- cachecol e as duas pontas soltas
		box(v(1.34, 0.26, 1.16), v(0, 0.8, 0), p.sash),
		box(v(1.36, 0.08, 1.18), v(0, 0.72, 0), p.sashDark),
		box(v(0.34, 0.86, 0.1), v(0.4, 0.4, 0.72), p.sash, v(14, 0, -10)),
		box(v(0.26, 0.66, 0.08), v(0.08, 0.46, 0.76), p.sashLight, v(20, 0, 8)),
	}
	add(list, crest(0.55, 0.3, -0.5))
	add(list, crest(-0.3, -0.28, 0.51))
	return list
end

local function waist(p: Palette): { Box }
	return {
		box(v(2.08, 0.44, 1.1), v(0, 0.04, 0), p.sash),
		box(v(2.1, 0.1, 1.12), v(0, 0.14, 0), p.sashLight),
		box(v(2.1, 0.09, 1.12), v(0, -0.14, 0), p.sashDark),
		-- nó e pontas
		box(v(0.36, 0.36, 0.16), v(-0.34, 0.02, -0.62), p.sashLight),
		box(v(0.17, 0.62, 0.08), v(-0.44, -0.42, -0.61), p.sash, v(0, 0, -7)),
		box(v(0.15, 0.5, 0.08), v(-0.22, -0.38, -0.63), p.sashDark, v(0, 0, 6)),
		box(v(0.9, 0.34, 0.06), v(0.22, -0.3, -0.54), p.legLight),
		-- bainha da katana na cintura, do lado esquerdo
		box(v(0.24, 0.26, 2.3), v(-1.14, -0.16, 0.4), rgb(54, 24, 34), v(20, 0, 0)),
		box(v(0.28, 0.3, 0.16), v(-1.14, 0.21, -0.62), BRASS, v(20, 0, 0)),
		box(v(0.28, 0.3, 0.18), v(-1.14, -0.54, 1.44), BRASS, v(20, 0, 0)),
		box(v(0.3, 0.32, 0.12), v(-1.14, 0.02, -0.1), p.sash, v(20, 0, 0)),
	}
end

local function sleeve(p: Palette): { Box }
	return {
		box(v(0.9, 1.18, 0.94), v(0, 0, 0), p.cloth),
		box(v(0.92, 0.16, 0.96), v(0, 0.5, 0), p.clothLight),
		box(v(1.02, 0.32, 1.06), v(0, -0.42, 0), p.clothDark),
		box(v(1.04, 0.07, 1.08), v(0, -0.55, 0), p.clothLight),
	}
end

-- ombreira de três placas amarradas (do lado esquerdo, à moda de quem anda só)
local function shoulderGuard(p: Palette): { Box }
	local list: { Box } = {}
	for row = 0, 2 do
		local x, y = 0.5 + row * 0.09, 0.5 - row * 0.27
		add(list, {
			box(v(0.34, 0.24, 1.26 + row * 0.08), v(x, y, 0), if row == 1 then p.leatherDark else p.leather, v(0, 0, -10)),
			box(v(0.36, 0.05, 1.3 + row * 0.08), v(x + 0.01, y - 0.11, 0), p.sash, v(0, 0, -10)),
			box(v(0.04, 0.1, 0.1), v(x + 0.19, y + 0.03, -0.4), BRASS),
			box(v(0.04, 0.1, 0.1), v(x + 0.19, y + 0.03, 0.4), BRASS),
		})
	end
	return list
end

local function bracer(p: Palette): { Box }
	return {
		box(v(0.72, 1.06, 0.76), v(0, 0, 0), p.legDark),
		box(v(0.8, 0.1, 0.84), v(0, 0.28, 0), p.leather),
		box(v(0.8, 0.1, 0.84), v(0, -0.06, 0), p.leather),
		box(v(0.84, 0.15, 0.88), v(0, -0.42, 0), p.sashDark),
		box(v(0.12, 0.66, 0.54), v(0.39, 0, 0), STEEL),
		box(v(0.14, 0.66, 0.1), v(0.4, 0, 0), BRASS),
	}
end

local function glove(p: Palette): { Box }
	return {
		box(v(0.74, 0.36, 0.78), v(0, 0, 0), p.leatherDark),
		box(v(0.68, 0.16, 0.34), v(0, -0.1, -0.26), SKIN),
	}
end

local function thigh(p: Palette): { Box }
	return {
		box(v(0.9, 1.24, 1.0), v(0.03, 0, 0), p.leg),
		box(v(0.12, 1.2, 0.05), v(-0.1, 0, -0.51), p.legDark),
		box(v(0.08, 1.1, 0.05), v(0.24, -0.04, -0.51), p.legLight),
		box(v(0.12, 1.2, 0.05), v(0.1, 0, 0.51), p.legDark),
	}
end

local function shin(p: Palette): { Box }
	return {
		-- boca larga da calça sobre a caneleira
		box(v(0.98, 0.46, 1.16), v(0.05, 0.38, 0), p.leg),
		box(v(1.0, 0.09, 1.18), v(0.05, 0.17, 0), p.legDark),
		box(v(0.08, 0.4, 0.05), v(0.24, 0.4, -0.59), p.legLight),
		box(v(0.72, 0.82, 0.82), v(0, -0.2, 0), rgb(54, 42, 48)),
		box(v(0.12, 0.7, 0.07), v(-0.22, -0.2, -0.43), p.leather),
		box(v(0.12, 0.74, 0.07), v(0, -0.2, -0.44), p.leather),
		box(v(0.12, 0.7, 0.07), v(0.22, -0.2, -0.43), p.leather),
		box(v(0.8, 0.08, 0.9), v(0, 0.02, 0), p.sash),
		box(v(0.8, 0.08, 0.9), v(0, -0.46, 0), p.sash),
	}
end

local function foot(p: Palette): { Box }
	return {
		box(v(0.76, 0.3, 1.0), v(0, 0.03, -0.02), WHITE),
		box(v(0.88, 0.13, 1.18), v(0, -0.14, -0.06), p.strawDark),
		box(v(0.78, 0.06, 0.12), v(0, 0.19, -0.28), p.sash),
		box(v(0.05, 0.2, 0.05), v(0, 0.05, -0.54), INK),
	}
end

local function ronin(): { [string]: { Box } }
	local p = RONIN
	local head = face(p)
	add(head, kasa(p))
	local leftArm = sleeve(p)
	add(leftArm, mirrored(shoulderGuard(p)))
	return {
		Head = head,
		UpperTorso = chest(p),
		LowerTorso = waist(p),
		RightUpperArm = sleeve(p),
		LeftUpperArm = leftArm,
		RightLowerArm = bracer(p),
		LeftLowerArm = mirrored(bracer(p)),
		RightHand = glove(p),
		LeftHand = mirrored(glove(p)),
		RightUpperLeg = thigh(p),
		LeftUpperLeg = mirrored(thigh(p)),
		RightLowerLeg = shin(p),
		LeftLowerLeg = mirrored(shin(p)),
		RightFoot = foot(p),
		LeftFoot = mirrored(foot(p)),
	}
end

local LOOKS: { [string]: () -> { [string]: { Box } } } = {
	ronin = ronin,
}

-- tamanhos do corpo R15 padrão: as medidas acima são para ele
local BASE: { [string]: Vector3 } = {
	Head = v(1.2, 1.2, 1.2),
	UpperTorso = v(2, 1.6, 1),
	LowerTorso = v(2, 0.4, 1),
	RightUpperArm = v(1, 1.17, 1),
	LeftUpperArm = v(1, 1.17, 1),
	RightLowerArm = v(1, 1.05, 1),
	LeftLowerArm = v(1, 1.05, 1),
	RightHand = v(1, 0.3, 1),
	LeftHand = v(1, 0.3, 1),
	RightUpperLeg = v(1, 1.22, 1),
	LeftUpperLeg = v(1, 1.22, 1),
	RightLowerLeg = v(1, 1.19, 1),
	LeftLowerLeg = v(1, 1.19, 1),
	RightFoot = v(1, 0.3, 1),
	LeftFoot = v(1, 0.3, 1),
}

-- corpo antigo (R6): cada parte junta várias regiões, deslocadas para cima ou para baixo
local R6: { [string]: { [string]: number } } = {
	Head = { Head = 0 },
	Torso = { UpperTorso = 0.2, LowerTorso = -0.8 },
	["Right Arm"] = { RightUpperArm = 0.4, RightLowerArm = -0.45, RightHand = -0.9 },
	["Left Arm"] = { LeftUpperArm = 0.4, LeftLowerArm = -0.45, LeftHand = -0.9 },
	["Right Leg"] = { RightUpperLeg = 0.4, RightLowerLeg = -0.45, RightFoot = -0.87 },
	["Left Leg"] = { LeftUpperLeg = 0.4, LeftLowerLeg = -0.45, LeftFoot = -0.87 },
}

local Skins = {}

local function weld(folder: Instance, limb: BasePart, value: Box, scale: Vector3, lift: number)
	local part = Instance.new("Part")
	part.Name = "Peca"
	part.Size = value.size * scale
	part.Color = value.color
	part.Material = if value.glow then Enum.Material.Neon else Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.CanCollide = false
	part.CanQuery = false
	part.CanTouch = false
	part.Massless = true
	-- peças miúdas não fazem sombra: é o que mais pesa no celular
	part.CastShadow = value.size.X * value.size.Y * value.size.Z > 0.25
	local tilt = value.tilt or v(0, 0, 0)
	local offset = CFrame.new(value.at * scale + v(0, lift, 0))
		* CFrame.Angles(math.rad(tilt.X), math.rad(tilt.Y), math.rad(tilt.Z))
	part.CFrame = limb.CFrame * offset
	local joint = Instance.new("Weld")
	joint.Name = "Costura"
	joint.Part0 = limb
	joint.Part1 = part
	joint.C0 = offset
	joint.Parent = part
	part.Parent = folder
end

-- some com o avatar do Roblox: roupas, chapéus, rosto e o corpo em si
-- (a arma é um modelo à parte e as peças do samurai ficam numa pasta: nenhum é tocado)
function Skins.hide(item: Instance)
	if item:IsA("Accessory") or item:IsA("Shirt") or item:IsA("Pants") or item:IsA("ShirtGraphic") then
		task.defer(item.Destroy, item)
	elseif item:IsA("BasePart") then
		item.Transparency = 1
		for _, child in item:GetChildren() do
			if child:IsA("Decal") then
				child.Transparency = 1
			end
		end
	end
end

-- o nome sobre a cabeça, no lugar do nome padrão do Roblox
function Skins.nameplate(character: Model, name: string, level: number, title: string)
	local head = character:FindFirstChild("Head") :: BasePart?
	if not head then
		return
	end
	local plate = head:FindFirstChild("Placa") :: BillboardGui?
	if not plate then
		local made = Instance.new("BillboardGui")
		made.Name = "Placa"
		made.Size = UDim2.fromOffset(200, 40)
		made.StudsOffsetWorldSpace = v(0, 2.4, 0)
		made.MaxDistance = 70
		made.Adornee = head
		local function line(lineName: string, order: number, color: Color3, size: number)
			local label = Instance.new("TextLabel")
			label.Name = lineName
			label.BackgroundTransparency = 1
			label.Size = UDim2.new(1, 0, 0, 20)
			label.Position = UDim2.fromOffset(0, order * 20)
			label.Font = Enum.Font.GothamBold
			label.TextSize = size
			label.TextColor3 = color
			label.TextStrokeTransparency = 0.3
			label.Parent = made
		end
		line("Nome", 0, rgb(244, 238, 226), 15)
		line("Titulo", 1, rgb(255, 208, 110), 13)
		made.Parent = head
		plate = made
	end
	local shown = plate :: BillboardGui
	local first = shown:FindFirstChild("Nome") :: TextLabel?
	local second = shown:FindFirstChild("Titulo") :: TextLabel?
	if first and second then
		first.Text = name .. "  [" .. level .. "]"
		second.Text = title
	end
end

function Skins.apply(character: Model, id: string)
	local look = (LOOKS[id] or LOOKS.ronin)()
	local old = character:FindFirstChild("Visual")
	if old then
		old:Destroy()
	end
	for _, item in character:GetChildren() do
		Skins.hide(item)
	end
	local folder = Instance.new("Folder")
	folder.Name = "Visual"
	local r15 = character:FindFirstChild("UpperTorso") ~= nil
	if r15 then
		for region, boxes in look do
			local limb = character:FindFirstChild(region) :: BasePart?
			if limb then
				local scale = limb.Size / BASE[region]
				for _, value in boxes do
					weld(folder, limb, value, scale, 0)
				end
			end
		end
	else
		for name, regions in R6 do
			local limb = character:FindFirstChild(name) :: BasePart?
			if limb then
				for region, lift in regions do
					for _, value in look[region] do
						weld(folder, limb, value, v(1, 1, 1), lift)
					end
				end
			end
		end
	end
	folder.Parent = character
end

return Skins
```

5. **Dependências:** (nada)
6. **Como testar:** Entrar no jogo: o avatar do Roblox some e aparece o samurai; andar, atacar e usar habilidades.
7. **Resultado esperado:** Peças próprias presas em cada parte do corpo, que se mexem com as animações; nada de roupa ou chapéu do avatar.
