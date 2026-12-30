--!strict
--[[
@nome Dummy
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Dummy
@etapa 2
@depende (nada)
@testar Bater no espantalho da vila e na parede de cipós.
@esperado Não anda nem ataca; só recebe dano.
]]
local Dummy = {}

function Dummy.step(_enemy: any, _api: any, _now: number) end

return Dummy
