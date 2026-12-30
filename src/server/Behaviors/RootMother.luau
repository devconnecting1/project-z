--!strict
--[[
@nome RootMother
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > RootMother
@etapa 3
@depende Logic.Geometry
@testar Chefe: sair dos círculos, desviar da linha de espinhos; na fase 2, ficar perto do tronco no anel.
@esperado Três ataques com aviso, brotos em 66% e 33% da vida, fase 2 mais rápida com o anel.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local SLAM_RADIUS = 7
local RING_INNER = 13
local RING_OUTER = 34

local RootMother = {}

local function sprout(enemy: any, api: any)
	local ground = enemy.data.ground
	for index, offset in { Vector3.new(-12, 0, 8), Vector3.new(12, 0, 8), Vector3.new(0, 0, 14) } do
		local at = enemy.root.Position + offset
		api.spawn(
			"cipo",
			Vector3.new(at.X, ground, at.Z),
			enemy.zone,
			enemy.room,
			enemy.data.hpMult,
			enemy.data.damageMult,
			enemy.data.levelBonus
		)
		if index == 1 then
			api.message(enemy.zone, "A Mãe-Raiz chama os brotos!")
		end
	end
end

function RootMother.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local root = enemy.root
	local target, distance, position = api.target(enemy)
	if not target then
		api.setState(enemy, "idle", 0.3)
		return
	end
	local ratio = enemy.hp / enemy.maxHp
	local phase2 = ratio <= 0.5
	if phase2 and not enemy.data.phase2 then
		enemy.data.phase2 = true
		enemy.model:SetAttribute("Phase", 2)
		api.message(enemy.zone, "A Mãe-Raiz desperta de vez!")
	end
	for index, threshold in { 0.66, 0.33 } do
		if ratio <= threshold and not enemy.data["sprout" .. index] then
			enemy.data["sprout" .. index] = true
			sprout(enemy, api)
		end
	end
	if enemy.state == "windup" then
		api.setState(enemy, "recover", if phase2 then def.recover * 0.6 else def.recover)
		return
	end
	if distance <= def.attackRange + 2 then
		local center = root.Position
		local radius = def.attackRange + 3
		api.telegraph(enemy, { shape = "circle", position = center, radius = radius, duration = def.windup })
		api.after(enemy, def.windup, function()
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inCircle(center, radius, point, 1)
			end, enemy.damage)
		end)
		api.setState(enemy, "windup", def.windup)
		return
	end
	local order = if phase2 then { "slam", "thorns", "ring", "thorns" } else { "slam", "thorns", "slam" }
	enemy.data.step = (enemy.data.step or 0) + 1
	local attack = order[(enemy.data.step - 1) % #order + 1]
	if attack == "slam" then
		for _, state in api.targets(enemy.zone) do
			local at: Vector3 = api.positionOf(state)
			api.telegraph(enemy, { shape = "circle", position = at, radius = SLAM_RADIUS, duration = 1.1 })
			api.after(enemy, 1.1, function()
				api.strikeWhere(enemy, function(point: Vector3): boolean
					return Geometry.inCircle(at, SLAM_RADIUS, point, 0.8)
				end, enemy.damage)
			end)
		end
		api.setState(enemy, "windup", 1.1)
	elseif attack == "thorns" then
		local origin = root.Position
		local dir = Geometry.flatUnit(position - origin, Vector3.new(0, 0, 1))
		local finish = origin + dir * 46
		api.telegraph(enemy, { shape = "rect", from = origin, dir = dir, length = 46, width = 7, duration = 1 })
		api.after(enemy, 1, function()
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inSegment(origin, finish, 7, point, 1)
			end, enemy.damage * 1.15)
		end)
		api.setState(enemy, "windup", 1)
	else
		local center = root.Position
		api.telegraph(enemy, { shape = "ring", position = center, inner = RING_INNER, outer = RING_OUTER, duration = 1.5 })
		api.after(enemy, 1.5, function()
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inRing(center, RING_INNER, RING_OUTER, point, -0.8)
			end, enemy.damage * 1.25)
		end)
		api.setState(enemy, "windup", 1.5)
	end
end

return RootMother
