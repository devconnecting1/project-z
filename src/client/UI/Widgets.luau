--!strict
--[[
@nome Widgets
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > UI > Widgets
@etapa 2
@depende UI.Theme
@testar Abrir qualquer painel.
@esperado Painéis, textos, botões, barras e sombras de recarga com o mesmo estilo.
]]
local Theme = require(script.Parent.Theme)

export type Props = { [string]: any }
export type Bar = { frame: Frame, set: (ratio: number, text: string?) -> () }

local Widgets = {}

local function apply(instance: Instance, props: Props?)
	if props then
		for key, value in props do
			if key ~= "Parent" then
				(instance :: any)[key] = value
			end
		end
		if props.Parent then
			instance.Parent = props.Parent
		end
	end
end

function Widgets.corner(parent: GuiObject, radius: number)
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, radius)
	corner.Parent = parent
end

function Widgets.stroke(parent: GuiObject, color: Color3, thickness: number, transparency: number?)
	local stroke = Instance.new("UIStroke")
	stroke.Color = color
	stroke.Thickness = thickness
	stroke.Transparency = transparency or 0
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Parent = parent
end

function Widgets.frame(props: Props?): Frame
	local frame = Instance.new("Frame")
	frame.BorderSizePixel = 0
	frame.BackgroundColor3 = Theme.panel
	apply(frame, props)
	return frame
end

function Widgets.panel(props: Props?): Frame
	local frame = Widgets.frame(props)
	Widgets.corner(frame, 8)
	Widgets.stroke(frame, Theme.gold, 2, 0.25)
	return frame
end

function Widgets.label(text: string, size: number, color: Color3, font: Enum.Font, props: Props?): TextLabel
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Text = text
	label.TextSize = size
	label.TextColor3 = color
	label.Font = font
	label.TextWrapped = true
	apply(label, props)
	return label
end

function Widgets.button(text: string, props: Props?, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.BorderSizePixel = 0
	button.BackgroundColor3 = Theme.raised
	button.TextColor3 = Theme.cream
	button.Font = Theme.bold
	button.TextSize = 18
	button.Text = text
	button.AutoButtonColor = true
	apply(button, props)
	Widgets.corner(button, 8)
	Widgets.stroke(button, Theme.gold, 1.5, 0.3)
	button.Activated:Connect(onClick)
	return button
end

function Widgets.bar(color: Color3, props: Props?): Bar
	local frame = Widgets.frame(props)
	frame.BackgroundColor3 = Theme.ink
	Widgets.corner(frame, 5)
	Widgets.stroke(frame, Theme.gold, 1, 0.55)
	local fill =
		Widgets.frame({ BackgroundColor3 = color, Size = UDim2.fromScale(1, 1), ZIndex = frame.ZIndex + 1, Parent = frame })
	Widgets.corner(fill, 5)
	local label = Widgets.label("", 13, Theme.cream, Theme.bold, {
		Size = UDim2.fromScale(1, 1),
		ZIndex = frame.ZIndex + 2,
		TextStrokeTransparency = 0.5,
		Parent = frame,
	})
	return {
		frame = frame,
		set = function(ratio: number, text: string?)
			fill.Size = UDim2.fromScale(math.clamp(ratio, 0, 1), 1)
			fill.Visible = ratio > 0.001
			label.Text = text or ""
		end,
	}
end

-- sombra que desce enquanto a habilidade recarrega
function Widgets.cooldown(parent: GuiObject): (remaining: number, total: number) -> ()
	local shade = Widgets.frame({
		BackgroundColor3 = Theme.ink,
		BackgroundTransparency = 0.3,
		AnchorPoint = Vector2.new(0, 1),
		Position = UDim2.fromScale(0, 1),
		Size = UDim2.fromScale(1, 0),
		ZIndex = parent.ZIndex + 3,
		Visible = false,
		Parent = parent,
	})
	Widgets.corner(shade, 8)
	local seconds = Widgets.label("", 18, Theme.cream, Theme.bold, {
		Size = UDim2.fromScale(1, 1),
		ZIndex = parent.ZIndex + 4,
		Parent = parent,
	})
	return function(remaining: number, total: number)
		local active = remaining > 0.05
		shade.Visible = active
		if active then
			shade.Size = UDim2.fromScale(1, math.clamp(remaining / math.max(total, 0.1), 0, 1))
			seconds.Text = if remaining >= 1 then tostring(math.ceil(remaining)) else ""
		else
			seconds.Text = ""
		end
	end
end

return Widgets
