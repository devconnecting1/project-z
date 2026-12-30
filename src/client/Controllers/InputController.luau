--!strict
--[[
@nome InputController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > InputController
@etapa 2
@depende ActionController, PanelController
@testar No PC: clique, botão direito/F, Q, Shift, 1 a 4 e Tab.
@esperado Cada tecla faz a ação da tabela do GDD; digitar no chat não ataca.
]]
local UserInputService = game:GetService("UserInputService")

local ActionController = require(script.Parent.ActionController)
local PanelController = require(script.Parent.PanelController)

local InputController = {}

local SKILL_KEYS: { [Enum.KeyCode]: number } = {
	[Enum.KeyCode.One] = 1,
	[Enum.KeyCode.Two] = 2,
	[Enum.KeyCode.Three] = 3,
	[Enum.KeyCode.Four] = 4,
}

function InputController.start()
	UserInputService.InputBegan:Connect(function(input: InputObject, processed: boolean)
		if input.KeyCode == Enum.KeyCode.Tab then
			PanelController.toggleCharacter()
			return
		end
		if processed then
			return
		end
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			ActionController.hold(true)
		elseif input.UserInputType == Enum.UserInputType.MouseButton2 or input.KeyCode == Enum.KeyCode.F then
			ActionController.block(true)
		elseif input.KeyCode == Enum.KeyCode.Q then
			ActionController.dash()
		elseif input.KeyCode == Enum.KeyCode.LeftShift then
			ActionController.sprint(true)
		elseif SKILL_KEYS[input.KeyCode] then
			ActionController.skill(SKILL_KEYS[input.KeyCode])
		end
	end)
	UserInputService.InputEnded:Connect(function(input: InputObject)
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			ActionController.hold(false)
		elseif input.UserInputType == Enum.UserInputType.MouseButton2 or input.KeyCode == Enum.KeyCode.F then
			ActionController.block(false)
		elseif input.KeyCode == Enum.KeyCode.LeftShift then
			ActionController.sprint(false)
		end
	end)
end

return InputController
