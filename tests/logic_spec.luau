--!nonstrict
-- Regras puras: geometria dos golpes, dano, níveis, bênçãos, limitador e mapa.
local roblox = require("@lune/roblox")
local Engine = require("./engine/Engine")
local v = roblox.Vector3.new

return function(test)
	local engine = Engine.new()
	local Logic = engine.shared.Logic
	local Geometry = engine.require(Logic.Geometry)
	local DamageMath = engine.require(Logic.DamageMath)
	local Leveling = engine.require(Logic.Leveling)
	local UpgradeRoller = engine.require(Logic.UpgradeRoller)
	local RateLimiter = engine.require(Logic.RateLimiter)
	local DungeonLayout = engine.require(Logic.DungeonLayout)
	local UpgradeConfig = engine.require(engine.shared.Config.UpgradeConfig)

	test("leque: acerta na frente, não nas costas", function()
		local origin, forward = v(0, 0, 0), v(0, 0, -1)
		assert(Geometry.inArc(origin, forward, v(0, 0, -6), 8, 120, 1), "na frente")
		assert(not Geometry.inArc(origin, forward, v(0, 0, 6), 8, 120, 1), "nas costas")
		assert(not Geometry.inArc(origin, forward, v(0, 0, -12), 8, 120, 1), "longe")
		assert(Geometry.inArc(origin, forward, v(1.5, 0, 0.5), 8, 90, 1.5), "colado")
	end)

	test("linha, círculo e anel", function()
		assert(Geometry.inSegment(v(0, 0, 0), v(0, 0, -20), 4, v(1.5, 0, -10), 0))
		assert(not Geometry.inSegment(v(0, 0, 0), v(0, 0, -20), 4, v(5, 0, -10), 0))
		assert(Geometry.inCircle(v(0, 0, 0), 5, v(0, 9, 4), 0), "altura não conta")
		assert(not Geometry.inRing(v(0, 0, 0), 10, 20, v(3, 0, 0), 0), "o meio é seguro")
		assert(Geometry.inRing(v(0, 0, 0), 10, 20, v(15, 0, 0), 0))
	end)

	test("dano: nível, ferreiro, bênçãos e crítico aumentam", function()
		local base = DamageMath.hit(1, 0, {}, 1, false)
		assert(DamageMath.hit(5, 0, {}, 1, false) > base)
		assert(DamageMath.hit(1, 3, {}, 1, false) > base)
		assert(DamageMath.hit(1, 0, { dano = 2 }, 1, false) > base)
		assert(DamageMath.hit(1, 0, {}, 1, true) > base)
	end)

	test("defesa: esquiva, aparo, bloqueio e guarda quebrada", function()
		local function hit(overrides)
			local defense = { invulnerable = false, blocking = false, sinceBlock = 9, ping = 0, energy = 100 }
			for key, value in overrides do
				defense[key] = value
			end
			return DamageMath.incoming(20, defense)
		end
		local taken, _, outcome = hit({})
		assert(taken == 20 and outcome == "hit")
		taken, _, outcome = hit({ invulnerable = true })
		assert(taken == 0 and outcome == "evade")
		taken, _, outcome = hit({ blocking = true, sinceBlock = 0.1 })
		assert(taken == 0 and outcome == "parry")
		local energy
		taken, energy, outcome = hit({ blocking = true })
		assert(taken == 6 and outcome == "block" and energy < 100)
		taken, energy, outcome = hit({ blocking = true, energy = 1 })
		assert(taken == 20 and energy == 0 and outcome == "guardbreak")
	end)

	test("XP que sobra passa de nível e o nível tem teto", function()
		local level, xp, gained = Leveling.add(1, 0, Leveling.xpToNext(1) + 7)
		assert(level == 2 and xp == 7 and gained == 1)
		level, xp = Leveling.add(1, 0, 10 ^ 9)
		assert(level == 30 and xp == 0)
		assert(Leveling.forgeCost(3) > Leveling.forgeCost(2))
	end)

	test("bênçãos: três diferentes, sem passar do limite", function()
		local random = DungeonLayout.random(7)
		for _ = 1, 200 do
			local options = UpgradeRoller.roll(random, { dano = 3, vida = 3 }, 3)
			assert(#options == 3)
			local seen = {}
			for _, id in options do
				assert(id ~= "dano" and id ~= "vida", "no limite")
				assert(not seen[id], "repetida")
				seen[id] = true
			end
		end
		local maxed = {}
		for _, upgrade in UpgradeConfig.List do
			maxed[upgrade.id] = upgrade.max
		end
		assert(#UpgradeRoller.roll(random, maxed, 3) == 0)
	end)

	test("limitador: rajada e recarga", function()
		local now = 0
		local limiter = RateLimiter.new(2, 3, function()
			return now
		end)
		assert(limiter:allow("a") and limiter:allow("a") and limiter:allow("a"))
		assert(not limiter:allow("a"))
		assert(limiter:allow("b"), "cada jogador tem o seu")
		now = 1
		assert(limiter:allow("a") and limiter:allow("a") and not limiter:allow("a"))
	end)

	test("mapa: 300 sementes ligadas, portas livres, mesma semente = mesmo mapa", function()
		for seed = 1, 300 do
			local layout = DungeonLayout.generate(seed * 977)
			local reached, queue = { entrada = true }, { "entrada" }
			while #queue > 0 do
				local room = layout.byId[table.remove(queue)]
				for _, other in room.links do
					if not reached[other] then
						reached[other] = true
						table.insert(queue, other)
					end
				end
			end
			for _, room in layout.rooms do
				assert(reached[room.id], "sala solta: " .. room.id)
				for _, obstacle in room.obstacles do
					assert(math.abs(obstacle.x) > 8 and math.abs(obstacle.z) > 8, "obstáculo no corredor, semente " .. seed)
				end
				for _, spawn in room.enemies do
					assert(math.abs(spawn.x) <= 26 and math.abs(spawn.z) <= 26, "inimigo fora da sala")
				end
			end
		end
		local a, b = DungeonLayout.generate(12345), DungeonLayout.generate(12345)
		for index, room in a.rooms do
			local other = b.rooms[index]
			assert(room.id == other.id and #room.enemies == #other.enemies)
			for spawnIndex, spawn in room.enemies do
				assert(spawn.kind == other.enemies[spawnIndex].kind and spawn.x == other.enemies[spawnIndex].x)
			end
		end
	end)
end
