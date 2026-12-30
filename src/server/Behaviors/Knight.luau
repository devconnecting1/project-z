--!strict
--[[
@nome Knight
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Knight
@etapa 3
@depende Logic.Geometry
@testar Sala do Guardião: desviar da faixa vermelha da investida; aparar o golpe largo.
@esperado Alterna golpe largo e investida com aviso no chão; aparado, fica vulnerável.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local CHARGE_LENGTH = 26
local CHARGE_WIDTH = 7

local Knight = {}

function Knight.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local root = enemy.root
	if enemy.state == "windup" then
		local origin = root.Position
		if enemy.data.attack == "charge" then
			local dir: Vector3 = enemy.data.aim
			local finish = origin + dir * CHARGE_LENGTH
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inSegment(origin, finish, CHARGE_WIDTH, point, 1.2)
			end, enemy.damage * 1.2)
			api.leap(enemy, finish, 6)
			api.setState(enemy, "attack", 0.45)
		else
			local forward = root.CFrame.LookVector
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inArc(origin, forward, point, def.attackRange + def.radius + 1, 170, 1.2)
			end, enemy.damage)
			api.setState(enemy, "recover", def.recover)
		end
		return
	end
	if enemy.state == "attack" then
		api.stop(enemy)
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	if distance > 11 and now >= (enemy.data.chargeAt or 0) then
		api.stop(enemy)
		api.face(enemy, position)
		enemy.data.attack = "charge"
		enemy.data.chargeAt = now + 6
		enemy.data.aim = Geometry.flatUnit(position - root.Position, root.CFrame.LookVector)
		api.telegraph(enemy, {
			shape = "rect",
			from = root.Position,
			dir = enemy.data.aim,
			length = CHARGE_LENGTH,
			width = CHARGE_WIDTH,
			duration = 1,
		})
		api.setState(enemy, "windup", 1)
	elseif distance <= def.attackRange + def.radius then
		api.stop(enemy)
		api.face(enemy, position)
		enemy.data.attack = "swipe"
		api.telegraph(
			enemy,
			{ shape = "circle", position = root.Position, radius = def.attackRange + def.radius + 1, duration = def.windup }
		)
		api.setState(enemy, "windup", def.windup)
	else
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
	end
end

return Knight
