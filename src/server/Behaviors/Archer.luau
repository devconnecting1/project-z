--!strict
--[[
@nome Archer
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Archer
@etapa 3
@depende Logic.Geometry
@testar Chegar perto de um Arqueiro Oco e depois se afastar; esquivar da linha roxa.
@esperado Mantém distância, mostra a linha de mira, atira uma flecha que dá para desviar ou aparar.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local Archer = {}

function Archer.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local root = enemy.root
	if enemy.state == "windup" then
		api.projectile(enemy, root.Position + Vector3.new(0, 0.5, 0), enemy.data.aim, def.projectileSpeed, enemy.damage)
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	-- recua quando encostam, mas não foge para sempre
	if distance < def.keepAway and now - (enemy.data.retreatedAt or -10) > 3 then
		enemy.data.retreatedAt = now
		local away = Geometry.flatUnit(root.Position - position, Vector3.new(0, 0, -1))
		api.moveTo(enemy, root.Position + away * 14)
		api.setState(enemy, "chase", 0.9)
		return
	end
	if distance > def.attackRange then
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
		return
	end
	api.stop(enemy)
	api.face(enemy, position)
	enemy.data.aim = Geometry.flatUnit(position - root.Position, root.CFrame.LookVector)
	api.telegraph(enemy, {
		shape = "rect",
		from = root.Position,
		dir = enemy.data.aim,
		length = math.min(distance + 6, def.attackRange + 6),
		width = 1,
		duration = def.windup,
	})
	api.setState(enemy, "windup", def.windup)
end

return Archer
