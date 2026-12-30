--!strict
--[[
@nome Theme
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > UI > Theme
@etapa 2
@depende (nada)
@testar Abrir os painéis e olhar o HUD.
@esperado Mesmas cores e fontes em toda a interface: índigo, dourado de vela e roxo do eclipse.
]]
local rgb = Color3.fromRGB

return {
	bg = rgb(22, 18, 36),
	panel = rgb(36, 30, 58),
	raised = rgb(52, 43, 80),
	gold = rgb(214, 170, 92),
	cream = rgb(244, 236, 220),
	muted = rgb(172, 162, 190),
	hp = rgb(208, 68, 82),
	energy = rgb(78, 186, 168),
	xp = rgb(232, 190, 90),
	purple = rgb(150, 96, 220),
	good = rgb(118, 204, 134),
	ink = rgb(14, 11, 24),
	title = Enum.Font.Merriweather,
	body = Enum.Font.GothamMedium,
	bold = Enum.Font.GothamBold,
}
