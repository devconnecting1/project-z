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
	local ItemConfig = engine.require(engine.shared.Config.ItemConfig)
	local ItemMath = engine.require(Logic.ItemMath)
	local ItemRoller = engine.require(Logic.ItemRoller)
	local Inventory = engine.require(Logic.Inventory)
	local SaveData = engine.require(Logic.SaveData)
	local TalentTree = engine.require(Logic.TalentTree)
	local TalentConfig = engine.require(engine.shared.Config.TalentConfig)
	local Party = engine.require(Logic.Party)

	test("grupo: convite vale por um tempo, limite de 4 e saída do líder", function()
		local book = Party.new(4, 20)
		assert(not Party.invite(book, 1, 1, 0), "a si mesmo")
		assert(not Party.accept(book, 2, 1, 0), "sem convite")
		assert(Party.invite(book, 1, 2, 0))
		assert(not Party.invite(book, 1, 2, 5), "convite repetido")
		assert(not Party.accept(book, 2, 1, 30), "venceu")
		assert(Party.invite(book, 1, 2, 30) and Party.accept(book, 2, 1, 31))
		assert(Party.leader(book, 2) == 1 and #Party.members(book, 1) == 2)
		assert(not Party.invite(book, 2, 3, 31), "só o líder chama")
		assert(Party.invite(book, 1, 3, 31) and Party.accept(book, 3, 1, 32))
		assert(Party.invite(book, 1, 4, 32) and Party.invite(book, 1, 5, 32))
		assert(Party.accept(book, 4, 1, 33))
		assert(not Party.accept(book, 5, 1, 33), "cheio")
		assert(#Party.leave(book, 1) == 4 and Party.leader(book, 2) == 2 and Party.leader(book, 1) == nil)
		Party.forget(book, 2)
		Party.forget(book, 3)
		assert(Party.leader(book, 4) == nil and #Party.members(book, 4) == 1, "grupo de um se desfaz")
	end)

	test("talentos: um ponto por nível, exigências, tetos e árvore estragada", function()
		local talents = {}
		assert(TalentTree.available(talents, 1) == 0 and not TalentTree.buy(talents, 1, "fio"), "sem ponto no nível 1")
		assert(not TalentTree.buy(talents, 10, "olho"), "exige 3 pontos no ramo")
		assert(not TalentTree.buy(talents, 10, "nada"))
		for _ = 1, 5 do
			assert(TalentTree.buy(talents, 10, "fio"))
		end
		assert(not TalentTree.buy(talents, 10, "fio"), "passou do máximo")
		assert(TalentTree.buy(talents, 10, "olho"))
		local totals = TalentTree.apply(ItemMath.empty(), talents)
		assert(math.abs(totals.damagePct - 0.15) < 1e-9 and math.abs(totals.crit - 0.02) < 1e-9, "bônus")
		local total = 0
		for _, branch in TalentConfig.Branches do
			for _, talent in branch.talents do
				total += talent.max
			end
		end
		assert(total > 29, "a árvore precisa obrigar a escolher")
		local fast = ItemMath.empty()
		fast.speed = 0.29
		assert(TalentTree.apply(fast, { passo = 5 }).speed == 0.3, "teto de velocidade")
		local clean = TalentTree.clean({ fio = 99, furia = 1, xyz = 3, olho = "2" }, 4)
		assert(clean.fio == 3 and not clean.furia and not clean.xyz and not clean.olho, "árvore estragada")
		assert(next(TalentTree.clean("x", 30)) == nil)
	end)

	test("salvar: ida e volta, e dados estragados não entram", function()
		local bag = Inventory.new()
		bag.fragments = 12
		local profile = {
			level = 4,
			xp = 10,
			gold = 77,
			crystals = 2,
			inventory = bag,
			quests = {},
			talents = { fio = 2 },
			clears = { floresta = 2 },
		}
		local saved = SaveData.encode(profile)
		local back = SaveData.decode(saved)
		assert(back.gold == 77 and back.inventory.fragments == 12 and back.inventory.equipped.weapon == 1)
		assert(back.talents.fio == 2, "talentos")
		assert(back.clears.floresta == 2, "dificuldades vencidas")
		saved.clears = { floresta = 99, lua = 3 }
		assert(SaveData.decode(saved).clears.floresta == 3, "teto")
		-- progresso de antes das três dificuldades: quem venceu o chefe começa no Médio
		saved.clears, saved.quests = nil, { primeira_raiz = { progress = 1, claimed = true } }
		assert(SaveData.decode(saved).clears.floresta == 1, "vitória antiga não contou")
		saved.quests = nil
		assert(SaveData.decode(saved).clears.floresta == 0)
		saved.gold, saved.level = -5, 9999
		table.insert(saved.items, { id = 2, kind = "canhao", slot = "weapon" })
		table.insert(saved.items, { id = 1, kind = "anel", slot = "anel" })
		saved.equipped = { weapon = 42 }
		back = SaveData.decode(saved)
		assert(back.gold == 0 and back.level == 30, "limites")
		assert(#back.inventory.items == 1 and back.inventory.equipped.weapon == 1, "itens inválidos ou repetidos")
		assert(SaveData.decode({ version = 2, items = {} }) == nil and SaveData.decode("x") == nil)
	end)

	local function sequence(seed)
		local state = seed
		return function()
			state = (state * 48271) % 2147483647
			return state / 2147483647
		end
	end

	test("itens: a arma inicial mantém o dano, raridade e aprimoramento somam", function()
		local bag = Inventory.new()
		local starter = Inventory.weapon(bag)
		assert(ItemMath.totals({ starter }).weapon == 8, "dano inicial")
		local sharp = table.clone(starter)
		sharp.plus = 10
		local rare = table.clone(starter)
		rare.starter, rare.rarity = nil, 4
		assert(ItemMath.totals({ rare }).weapon > 8, "raridade")
		assert(ItemMath.totals({ sharp }).weapon > ItemMath.totals({ rare }).weapon, "comum +10 passa o épico +0")
		assert(ItemMath.comboStep("adaga", 1).delay < ItemMath.comboStep("espadao", 1).delay, "velocidade")
		assert(ItemMath.comboStep("lanca", 1).range > ItemMath.comboStep("espada", 1).range, "alcance")
	end)

	test("equipar melhor: pelo atributo escolhido, anel por Poder e sem trocar à toa", function()
		local bag = Inventory.new()
		local function add(kind, rarity, affixes)
			local item = { id = 0, kind = kind, slot = kind, rarity = rarity, level = 1, plus = 0, affixes = affixes or {} }
			assert(Inventory.add(bag, item))
			return item.id
		end
		local strong = add("capacete", 3)
		local fast = add("capacete", 1, { { id = "velocidade", value = 0.05 } })
		local ring = add("anel", 2)
		assert(Inventory.equipBest(bag, { weapon = "poder", armor = "velocidade" }) == 2, "elmo e anel")
		assert(bag.equipped.capacete == fast and bag.equipped.anel == ring, "velocidade")
		assert(Inventory.equipBest(bag, { weapon = "poder", armor = "vida" }) == 1, "vida")
		assert(bag.equipped.capacete == strong, "elmo com mais vida")
		assert(Inventory.equipBest(bag, { weapon = "poder", armor = "vida" }) == 0, "trocou à toa")
		local choice = ItemMath.choice({ weapon = "x", armor = "defesa" })
		assert(choice.weapon == "poder" and choice.armor == "defesa", "escolha inválida")
	end)

	test("sorteio: a origem decide a raridade e lendário ou melhor vem encantado", function()
		local rand = sequence(7)
		local seen = {}
		for _ = 1, 600 do
			local item = ItemRoller.roll("boss", "dificil", 10, rand)
			assert(item.rarity >= 2 and item.rarity <= #ItemConfig.Rarities, "chefe nunca dá comum")
			assert(#item.affixes == ItemConfig.Rarities[item.rarity].affixes, "bônus")
			assert((item.enchant ~= nil) == (item.rarity >= 5 and item.slot == "weapon"), "encanto")
			assert(ItemMath.power(item) > 0, "sem atributo: " .. item.kind)
			seen[item.kind] = true
			local common = ItemRoller.roll("enemy", "facil", 1, rand)
			assert(common.rarity <= 4, "inimigo comum não dá lendário")
		end
		for _, kind in ItemConfig.WeaponOrder do
			assert(seen[kind], "nunca caiu " .. kind)
		end
		for _, kind in ItemConfig.ArmorOrder do
			assert(seen[kind], "nunca caiu " .. kind)
		end
	end)

	test("mochila: equipar, desmontar, aprimorar, encantar e limite", function()
		local rand = sequence(11)
		local bag = Inventory.new()
		local item = ItemRoller.roll("chest", "facil", 3, rand)
		assert(Inventory.add(bag, item) and item.id == 2)
		assert(Inventory.dismantle(bag, 1) == nil, "a arma inicial fica")
		assert(Inventory.equip(bag, item.id))
		assert(Inventory.dismantle(bag, item.id) == nil, "equipado não desmonta")
		assert(not Inventory.unequip(bag, "weapon"), "nunca sem arma")
		local spare = ItemRoller.roll("chest", "facil", 3, rand)
		Inventory.add(bag, spare)
		if Inventory.isEquipped(bag, spare.id) == false then
			local gained = Inventory.dismantle(bag, spare.id)
			assert(gained and gained > 0 and bag.fragments == gained, "fragmentos")
		end
		local cost = Inventory.upgrade(bag, 1, 1000)
		assert(cost == 40 and Inventory.weapon(bag) ~= nil, "primeiro aprimoramento")
		local nothing, reason = Inventory.upgrade(bag, 1, 0)
		assert(nothing == nil and reason == "Ouro insuficiente")
		bag.fragments = 100
		local crystals = Inventory.enchant(bag, 1, 5, rand)
		local first = Inventory.get(bag, 1).enchant
		assert(crystals == ItemConfig.EnchantCrystals and first ~= nil)
		Inventory.enchant(bag, 1, 5, rand)
		assert(Inventory.get(bag, 1).enchant ~= first, "troca de encanto")
		while not Inventory.full(bag) do
			Inventory.add(bag, ItemRoller.roll("enemy", "facil", 1, rand))
		end
		assert(not Inventory.add(bag, ItemRoller.roll("enemy", "facil", 1, rand)), "limite")
		assert(#bag.items == ItemConfig.Capacity)
	end)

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

	test("dano: nível, arma, bênçãos e crítico aumentam", function()
		local function hit(level, gear, stacks, crit, percent)
			return DamageMath.hit(DamageMath.attack(level, gear, stacks, percent), 1, crit)
		end
		local base = hit(1, 8, {}, false)
		assert(base == 16, "dano inicial")
		assert(hit(5, 8, {}, false) > base)
		assert(hit(1, 15, {}, false) > base)
		assert(hit(1, 8, { dano = 2 }, false) > base)
		assert(hit(1, 8, {}, false, 0.2) > base)
		assert(hit(1, 8, {}, true) > base)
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
		assert(ItemMath.upgradeGold({ plus = 3 }) > ItemMath.upgradeGold({ plus = 2 }), "cada afiada custa mais")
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

	test("poses: toda ação fica inteira do começo ao fim e os golpes seguem a arma", function()
		local Poses = engine.require(Logic.Poses)
		local joints = 0
		local seen = {}
		for _, key in Poses.Motors do
			if not seen[key] then
				seen[key] = true
				joints += 1
			end
		end
		assert(joints == 15, "juntas: " .. joints)
		local function check(input, what)
			local pose = Poses.sample(input)
			for key in seen do
				local value = pose[key]
				assert(value and value.X == value.X and math.abs(value.X) < 400, what .. ": " .. key)
			end
			assert(pose.offset and math.abs(pose.offset.Y) < 2, what .. ": corpo fora do lugar")
		end
		local input = { clock = 3, phase = 1, speed = 0, airborne = false, vertical = 0, blocking = false }
		check(input, "parado")
		for name in Poses.Durations do
			for _, progress in { 0, 0.3, 0.55, 1 } do
				input.action, input.progress = name, progress
				check(input, name)
				input.speed = 20
				check(input, name .. " correndo")
				input.speed = 0
			end
		end
		input.action = nil
		input.airborne, input.vertical = true, 30
		check(input, "pulo")
		input.vertical = -30
		check(input, "queda")
		input.airborne, input.downed = false, 2
		check(input, "caído")
		for _, kind in ItemConfig.WeaponOrder do
			for combo = 1, 3 do
				local name = Poses.forSwing(kind, combo)
				assert(Poses.Durations[name], kind .. " sem pose: " .. name)
			end
		end
		assert(Poses.forSwing("espada", 3) == "golpe3" and Poses.forSwing("arco", 1) == "tiro")
	end)
end
