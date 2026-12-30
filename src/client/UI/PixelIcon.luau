--!strict
--[[
@nome PixelIcon
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > UI > PixelIcon
@etapa 2
@depende UI.Theme
@testar Ver os botões, as barras e as cartas de bênção.
@esperado Ícones próprios em pixel art, desenhados com Frames (nenhuma imagem enviada).
]]
local Theme = require(script.Parent.Theme)

local rgb = Color3.fromRGB
local STEEL, GOLD, WOOD, RED, TEAL, PURPLE, ORANGE, GREEN =
	rgb(206, 214, 228), Theme.gold, rgb(140, 96, 62), Theme.hp, Theme.energy, rgb(186, 134, 255), rgb(255, 150, 70), Theme.good

type Icon = { rows: { string }, a: Color3, b: Color3 }

local ICONS: { [string]: Icon } = {
	espada = {
		a = STEEL,
		b = GOLD,
		rows = {
			"........##",
			".......###",
			"......###.",
			".....###..",
			"+...###...",
			".+.###....",
			"..+##.....",
			"..++......",
			".++.+.....",
			"++........",
		},
	},
	escudo = {
		a = STEEL,
		b = GOLD,
		rows = {
			"++++++++++",
			"+########+",
			"+###++###+",
			"+##++++##+",
			"+###++###+",
			"+########+",
			".+######+.",
			"..+####+..",
			"...+##+...",
			"....++....",
		},
	},
	vento = {
		a = STEEL,
		b = TEAL,
		rows = {
			"..........",
			"++++++....",
			"......###.",
			"...++...##",
			"++++++###.",
			"..........",
			"..++++++..",
			"........##",
			"++++++###.",
			"..........",
		},
	},
	bota = {
		a = WOOD,
		b = GOLD,
		rows = {
			"..####....",
			"..####....",
			"..####....",
			"..++++....",
			"..####....",
			"..#####...",
			"..#######.",
			"..########",
			"..########",
			"..++++++++",
		},
	},
	redemoinho = {
		a = STEEL,
		b = GOLD,
		rows = {
			"...####...",
			".##....##.",
			".#..++..##",
			"#..+..+..#",
			"#..+.+...#",
			"#..+..++.#",
			"#...+....#",
			"##...++.#.",
			".##....##.",
			"...####...",
		},
	},
	lua = {
		a = PURPLE,
		b = STEEL,
		rows = {
			"....####..",
			"..###+....",
			".##++.....",
			".##+......",
			"###+......",
			"###+......",
			".##++.....",
			".###++...#",
			"..#######.",
			"....####..",
		},
	},
	sol = {
		a = ORANGE,
		b = GOLD,
		rows = {
			"....++....",
			".+..++..+.",
			"..+....+..",
			"...####...",
			"++.####.++",
			"++.####.++",
			"...####...",
			"..+....+..",
			".+..++..+.",
			"....++....",
		},
	},
	aurora = {
		a = GREEN,
		b = STEEL,
		rows = {
			"....##....",
			"....##....",
			"+...##...+",
			"..######..",
			"##########",
			"##########",
			"..######..",
			"+...##...+",
			"....##....",
			"....##....",
		},
	},
	mochila = {
		a = WOOD,
		b = GOLD,
		rows = {
			"...++++...",
			"..+....+..",
			".########.",
			"##########",
			"##++++++##",
			"###+##+###",
			"##########",
			"##########",
			"##########",
			".########.",
		},
	},
	moeda = {
		a = GOLD,
		b = rgb(150, 110, 50),
		rows = {
			"...####...",
			".########.",
			".##++++##.",
			"##++##++##",
			"##++######",
			"##++######",
			"##++##++##",
			".##++++##.",
			".########.",
			"...####...",
		},
	},
	cristal = {
		a = PURPLE,
		b = STEEL,
		rows = {
			"....##....",
			"...#++#...",
			"..#++###..",
			".#++#####.",
			".########.",
			".########.",
			"..######..",
			"...####...",
			"....##....",
			"..........",
		},
	},
	coracao = {
		a = RED,
		b = STEEL,
		rows = {
			"..........",
			".###..###.",
			"#++######.",
			"#+########",
			"##########",
			"##########",
			".########.",
			"..######..",
			"...####...",
			"....##....",
		},
	},
	chama = {
		a = ORANGE,
		b = GOLD,
		rows = {
			"....#.....",
			"....##....",
			"...###..#.",
			".#.####.#.",
			".##########",
			"###++####.",
			"##++++###.",
			"##++++###.",
			".##++###..",
			"..#####...",
		},
	},
	gota = {
		a = RED,
		b = STEEL,
		rows = {
			"....##....",
			"....##....",
			"...####...",
			"..######..",
			".##+#####.",
			".#++#####.",
			"##+#######",
			"##########",
			".########.",
			"...####...",
		},
	},
	espinho = {
		a = GREEN,
		b = WOOD,
		rows = {
			"....#.....",
			"....#...#.",
			".#..##.##.",
			"..#.++.#..",
			"...++++...",
			"###++++###",
			"...++++...",
			"..#.++.#..",
			".##.##..#.",
			".....#....",
		},
	},
	ampulheta = {
		a = STEEL,
		b = GOLD,
		rows = {
			"++++++++++",
			".########.",
			"..#++++#..",
			"...#++#...",
			"....##....",
			"....##....",
			"...#..#...",
			"..#.++.#..",
			".#++++++#.",
			"++++++++++",
		},
	},
	olho = {
		a = STEEL,
		b = PURPLE,
		rows = {
			"..........",
			"..........",
			"...####...",
			".##++++##.",
			"##++##++##",
			"##++##++##",
			".##++++##.",
			"...####...",
			"..........",
			"..........",
		},
	},
	raio = {
		a = GOLD,
		b = STEEL,
		rows = {
			".....####.",
			"....####..",
			"...####...",
			"..####....",
			".#######..",
			"....###...",
			"...###....",
			"..##......",
			".##.......",
			".#........",
		},
	},
}

local PixelIcon = {}

-- desenha o ícone ocupando `parent` inteiro, juntando pixels vizinhos numa só Frame
function PixelIcon.draw(parent: GuiObject, name: string, scale: number?): Frame
	local icon = ICONS[name] or ICONS.espada
	local holder = Instance.new("Frame")
	holder.Name = "Icone"
	holder.BackgroundTransparency = 1
	holder.AnchorPoint = Vector2.new(0.5, 0.5)
	holder.Position = UDim2.fromScale(0.5, 0.5)
	holder.Size = UDim2.fromScale(scale or 0.62, scale or 0.62)
	holder.ZIndex = parent.ZIndex + 1
	local ratio = Instance.new("UIAspectRatioConstraint")
	ratio.Parent = holder
	local size = #icon.rows
	for y, row in icon.rows do
		local x = 1
		while x <= #row do
			local mark = string.sub(row, x, x)
			local finish = x
			while finish < #row and string.sub(row, finish + 1, finish + 1) == mark do
				finish += 1
			end
			if mark ~= "." then
				local pixel = Instance.new("Frame")
				pixel.BorderSizePixel = 0
				pixel.BackgroundColor3 = if mark == "#" then icon.a else icon.b
				pixel.Position = UDim2.fromScale((x - 1) / size, (y - 1) / size)
				pixel.Size = UDim2.new((finish - x + 1) / size, 1, 1 / size, 1)
				pixel.ZIndex = holder.ZIndex
				pixel.Parent = holder
			end
			x = finish + 1
		end
	end
	holder.Parent = parent
	return holder
end

function PixelIcon.has(name: string): boolean
	return ICONS[name] ~= nil
end

return PixelIcon
