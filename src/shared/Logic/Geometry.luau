--!strict
--[[
@nome Geometry
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Geometry
@etapa 2
@depende (nada)
@testar Bater de lado e de costas num inimigo; os testes da CI (tests/logic.spec.luau).
@esperado Só acerta quem está dentro do leque, da linha, do círculo ou do anel do golpe.
]]
local Geometry = {}

function Geometry.flat(v: Vector3): Vector3
	return Vector3.new(v.X, 0, v.Z)
end

function Geometry.flatUnit(v: Vector3, fallback: Vector3): Vector3
	local flat = Vector3.new(v.X, 0, v.Z)
	if flat.Magnitude < 1e-3 then
		return fallback
	end
	return flat.Unit
end

function Geometry.isFinite(v: Vector3): boolean
	return v.X == v.X and v.Y == v.Y and v.Z == v.Z and v.Magnitude < 1e6
end

function Geometry.inCircle(center: Vector3, radius: number, point: Vector3, pointRadius: number): boolean
	return Geometry.flat(point - center).Magnitude <= radius + pointRadius
end

function Geometry.inRing(center: Vector3, inner: number, outer: number, point: Vector3, pointRadius: number): boolean
	local distance = Geometry.flat(point - center).Magnitude
	return distance + pointRadius >= inner and distance - pointRadius <= outer
end

function Geometry.inArc(
	origin: Vector3,
	direction: Vector3,
	target: Vector3,
	range: number,
	arcDegrees: number,
	targetRadius: number
): boolean
	local delta = Geometry.flat(target - origin)
	local distance = delta.Magnitude
	if distance > range + targetRadius then
		return false
	end
	-- colado no jogador acerta mesmo de lado
	if distance <= targetRadius + 1.5 then
		return true
	end
	local forward = Geometry.flatUnit(direction, Vector3.new(0, 0, -1))
	local cos = math.clamp(forward:Dot(delta.Unit), -1, 1)
	-- o raio do alvo alarga um pouco o leque
	local slack = math.atan2(targetRadius, distance)
	return math.acos(cos) <= math.rad(arcDegrees) / 2 + slack
end

function Geometry.inSegment(a: Vector3, b: Vector3, width: number, point: Vector3, pointRadius: number): boolean
	local ab = Geometry.flat(b - a)
	local ap = Geometry.flat(point - a)
	local lengthSq = ab:Dot(ab)
	local t = 0
	if lengthSq > 1e-6 then
		t = math.clamp(ap:Dot(ab) / lengthSq, 0, 1)
	end
	local closest = ab * t
	return (ap - closest).Magnitude <= width / 2 + pointRadius
end

return Geometry
