--!strict
--[[
@nome Slime
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Slime
@etapa 3
@depende Logic.Geometry
@testar Lutar com a Gosma de Breu: sair do círculo antes do salto; matar e ver as gosminhas.
@esperado Marca onde vai cair, salta, machuca quem ficou no círculo; grande vira duas pequenas.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local Slime = {}

function Slime.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local radius = def.radius + 1.8
	if enemy.state == "windup" then
		local landing: Vector3 = enemy.data.landing
		api.leap(enemy, landing, 2.4)
		api.setState(enemy, "attack", 0.45)
		api.after(enemy, 0.45, function()
			local center = enemy.root.Position
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inCircle(center, radius, point, 1.2)
			end, enemy.damage)
		end)
		return
	end
	if enemy.state == "attack" then
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	if distance <= def.attackRange + def.radius + 4 then
		api.stop(enemy)
		api.face(enemy, position)
		enemy.data.landing = position
		api.telegraph(enemy, { shape = "circle", position = position, radius = radius, duration = def.windup + 0.45 })
		api.setState(enemy, "windup", def.windup)
	else
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
	end
end

return Slime
