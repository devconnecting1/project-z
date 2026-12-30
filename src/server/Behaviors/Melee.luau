--!strict
--[[
@nome Melee
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Melee
@etapa 3
@depende Logic.Geometry (recebe o EnemyService como `api`)
@testar Deixar um Cipó-Vivo chegar perto; dar um passo para trás quando o braço subir.
@esperado Persegue, ergue o porrete (aviso), bate só em quem está na frente e perto, descansa.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local Melee = {}

function Melee.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	if enemy.state == "windup" then
		local origin = enemy.root.Position
		local forward = enemy.root.CFrame.LookVector
		api.strikeWhere(enemy, function(point: Vector3): boolean
			return Geometry.inArc(origin, forward, point, def.attackRange + def.radius, 130, 1.2)
		end, enemy.damage)
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	if distance <= def.attackRange + def.radius then
		api.stop(enemy)
		api.face(enemy, position)
		api.setState(enemy, "windup", def.windup)
	else
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
	end
end

return Melee
