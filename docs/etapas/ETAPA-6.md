# Etapa 6: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ReplicatedStorage > Shared > Logic > Poses
2. ServerScriptService > Server > World > Skins

---

## Poses

1. **Nome:** Poses
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > Poses
4. **Código completo** (`src/shared/Logic/Poses.luau`):

```lua
--!strict
--[[
@nome Poses
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Poses
@etapa 6
@depende (nada)
@testar Andar, correr, pular, atacar em combo, usar as habilidades, esquivar, bloquear, apanhar, cair e ser levantado.
@esperado Cada estado do samurai tem a sua pose, calculada em código: nenhuma animação precisa ser enviada ao Roblox.
]]

-- Ângulos em graus, nos eixos do corpo de quem olha para a frente:
--   x positivo leva o braço ou a perna para a frente (e inclina o tronco para trás)
--   y positivo gira para a esquerda
--   z positivo abre o braço ou a perna da direita para fora (na esquerda é o contrário)
-- "offset" sobe, desce ou recua o corpo inteiro, em studs.
-- Juntas: root waist neck, ombro rs/ls, cotovelo re/le, punho rw/lw, quadril rh/lh, joelho rk/lk, tornozelo ra/la.
export type Pose = { [string]: Vector3 }

export type Input = {
	clock: number,
	phase: number, -- ciclo das pernas, em radianos
	speed: number, -- velocidade no chão
	airborne: boolean,
	vertical: number,
	landed: number?, -- segundos desde que pousou
	action: string?,
	progress: number?, -- 0 a 1 dentro da ação
	blocking: boolean,
	downed: number?, -- segundos caído
	risen: number?, -- segundos desde que foi levantado
}

type Frame = { at: number, pose: Pose }

local v = Vector3.new

local Poses = {}

Poses.LandSeconds = 0.22
Poses.RiseSeconds = 0.7

-- nome do Motor6D (corpo R15 e o antigo R6) -> junta
Poses.Motors = {
	Root = "root",
	RootJoint = "root",
	Waist = "waist",
	Neck = "neck",
	RightShoulder = "rs",
	LeftShoulder = "ls",
	RightElbow = "re",
	LeftElbow = "le",
	RightWrist = "rw",
	LeftWrist = "lw",
	RightHip = "rh",
	LeftHip = "lh",
	RightKnee = "rk",
	LeftKnee = "lk",
	RightAnkle = "ra",
	LeftAnkle = "la",
	["Right Shoulder"] = "rs",
	["Left Shoulder"] = "ls",
	["Right Hip"] = "rh",
	["Left Hip"] = "lh",
} :: { [string]: string }

-- membro R15 movido pela junta -> junta
Poses.Limbs = {
	LowerTorso = "root",
	UpperTorso = "waist",
	Head = "neck",
	RightUpperArm = "rs",
	LeftUpperArm = "ls",
	RightLowerArm = "re",
	LeftLowerArm = "le",
	RightHand = "rw",
	LeftHand = "lw",
	RightUpperLeg = "rh",
	LeftUpperLeg = "lh",
	RightLowerLeg = "rk",
	LeftLowerLeg = "lk",
	RightFoot = "ra",
	LeftFoot = "la",
} :: { [string]: string }

Poses.Durations = {
	golpe1 = 0.38,
	golpe2 = 0.38,
	golpe3 = 0.62,
	estocada = 0.4,
	soco1 = 0.3,
	soco2 = 0.3,
	tiro = 0.45,
	magia = 0.5,
	redemoinho = 0.55,
	lamina_lunar = 0.5,
	investida = 0.32,
	aurora = 0.8,
	esquiva = 0.28,
	aparar = 0.35,
	recuo = 0.2,
	dano = 0.3,
	quebra = 1.0,
} :: { [string]: number }

local LEGS = { "offset", "rh", "lh", "rk", "lk", "ra", "la" }
-- estas levam o corpo junto mesmo com o jogador correndo
local FULL_BODY = { redemoinho = true, investida = true, esquiva = true, quebra = true }

local function smooth(t: number): number
	local x = math.clamp(t, 0, 1)
	return x * x * (3 - 2 * x)
end

local function merge(base: Pose, over: Pose): Pose
	local result = table.clone(base)
	for key, value in over do
		result[key] = value
	end
	return result
end

local function mix(from: Pose, to: Pose, t: number): Pose
	local result = table.clone(from)
	for key, value in to do
		local start = from[key] or v(0, 0, 0)
		result[key] = start:Lerp(value, t)
	end
	return result
end

-- o mesmo movimento com o outro lado do corpo
local function mirror(pose: Pose): Pose
	local result: Pose = {}
	for key, value in pose do
		local other = key
		if string.sub(key, 1, 1) == "r" and key ~= "root" then
			other = "l" .. string.sub(key, 2)
		elseif string.sub(key, 1, 1) == "l" then
			other = "r" .. string.sub(key, 2)
		end
		result[other] = if key == "offset" then v(-value.X, value.Y, value.Z) else v(value.X, -value.Y, -value.Z)
	end
	return result
end

-- parado: respira, a katana solta à frente e a mão esquerda perto da bainha
local function idle(clock: number): Pose
	local breath = math.sin(clock * 1.9)
	return {
		offset = v(0, breath * 0.03, 0),
		root = v(0, 0, 0),
		waist = v(-2 + breath * 1.8, 0, 0),
		neck = v(1 - breath, math.sin(clock * 0.6) * 5, 0),
		rs = v(16 + breath * 2, 0, 10 + breath),
		re = v(22, 0, 0),
		rw = v(-28, 0, 0),
		ls = v(-6 + breath, 0, -12 - breath),
		le = v(30, 0, 0),
		lw = v(0, 0, 0),
		rh = v(9, 0, 5),
		rk = v(-12, 0, 0),
		ra = v(3, 0, -5),
		lh = v(-7, 0, -5),
		lk = v(-6, 0, 0),
		la = v(13, 0, 5),
	}
end

-- andar (trote) e correr; correndo, os braços vão para trás com a lâmina rente ao chão
local function stride(phase: number, run: number): Pose
	local s, c = math.sin(phase), math.cos(phase)
	local reach = 32 + 18 * run
	local bend = 45 + 45 * run
	local rh, lh = s * reach + 5 * run, -s * reach + 5 * run
	local rk, lk = -(8 + bend * math.max(0, c)), -(8 + bend * math.max(0, -c))
	local walk: Pose = {
		rs = v(14 - s * 12, 0, 11),
		re = v(24, 0, 0),
		rw = v(-30, 0, 0),
		ls = v(s * 32, 0, -9),
		le = v(20 + 20 * math.max(0, s), 0, 0),
	}
	local sprint: Pose = {
		rs = v(-40 - s * 9, 0, 18),
		re = v(12, 0, 0),
		rw = v(-105, 0, 0),
		ls = v(-36 + s * 11, 0, -18),
		le = v(18, 0, 0),
	}
	return merge(mix(walk, sprint, run), {
		offset = v(0, math.abs(c) * (0.12 + 0.08 * run) - 0.08 - 0.14 * run, 0),
		root = v(0, 0, 0),
		waist = v(-4 - 14 * run, s * 7, 0),
		neck = v(2 + 10 * run, -s * 5, 0),
		lw = v(0, 0, 0),
		rh = v(rh, 0, 3),
		rk = v(rk, 0, 0),
		ra = v(-(rh + rk) * 0.6, 0, 0),
		lh = v(lh, 0, -3),
		lk = v(lk, 0, 0),
		la = v(-(lh + lk) * 0.6, 0, 0),
	})
end

local JUMP: Pose = {
	offset = v(0, 0, 0),
	root = v(0, 0, 0),
	waist = v(-8, 0, 0),
	neck = v(6, 0, 0),
	rs = v(38, 0, 34),
	re = v(32, 0, 0),
	rw = v(-44, 0, 0),
	ls = v(58, 0, -30),
	le = v(42, 0, 0),
	lw = v(0, 0, 0),
	rh = v(64, 0, 4),
	rk = v(-88, 0, 0),
	ra = v(22, 0, 0),
	lh = v(2, 0, -4),
	lk = v(-48, 0, 0),
	la = v(30, 0, 0),
}

local FALL: Pose = {
	offset = v(0, 0, 0),
	root = v(0, 0, 0),
	waist = v(-3, 0, 0),
	neck = v(-10, 0, 0),
	rs = v(34, 0, 62),
	re = v(26, 0, 0),
	rw = v(-38, 0, 0),
	ls = v(34, 0, -62),
	le = v(26, 0, 0),
	lw = v(0, 0, 0),
	rh = v(30, 0, 8),
	rk = v(-36, 0, 0),
	ra = v(0, 0, 0),
	lh = v(-8, 0, -8),
	lk = v(-28, 0, 0),
	la = v(18, 0, 0),
}

local LAND: Pose = {
	offset = v(0, -0.45, 0),
	waist = v(-16, 0, 0),
	rh = v(46, 0, 7),
	rk = v(-76, 0, 0),
	ra = v(30, 0, 0),
	lh = v(30, 0, -7),
	lk = v(-64, 0, 0),
	la = v(34, 0, 0),
}

local GUARD: Pose = {
	offset = v(0, -0.2, 0),
	waist = v(-8, 14, 0),
	neck = v(6, -12, 0),
	rs = v(48, 0, -18),
	re = v(52, 0, 0),
	rw = v(-20, 48, 0),
	ls = v(58, 0, 28),
	le = v(62, 0, 0),
	rh = v(22, 0, 8),
	rk = v(-30, 0, 0),
	ra = v(8, 0, -8),
	lh = v(-12, 0, -8),
	lk = v(-22, 0, 0),
	la = v(34, 0, 8),
}

local function frame(at: number, pose: Pose): Frame
	return { at = at, pose = pose }
end

local function thrustPose(): Pose
	return {
		offset = v(0, -0.32, -0.25),
		waist = v(-18, 24, 0),
		neck = v(10, -16, 0),
		rs = v(88, 0, -8),
		re = v(4, 0, 0),
		rw = v(-90, 0, 0),
		ls = v(-32, 0, -30),
		le = v(20, 0, 0),
		rh = v(46, 0, 4),
		rk = v(-50, 0, 0),
		ra = v(4, 0, 0),
		lh = v(-30, 0, -4),
		lk = v(-14, 0, 0),
		la = v(40, 0, 0),
	}
end

local punch: { Frame } = {
	frame(0, {
		waist = v(-4, -24, 0),
		rs = v(28, 0, 16),
		re = v(112, 0, 0),
		rw = v(-20, 0, 0),
		ls = v(52, 0, -12),
		le = v(96, 0, 0),
	}),
	frame(0.34, {
		offset = v(0, -0.15, -0.15),
		waist = v(-10, 32, 0),
		neck = v(4, -20, 0),
		rs = v(94, 0, -10),
		re = v(2, 0, 0),
		rw = v(0, 0, 0),
		ls = v(30, 0, -18),
		le = v(118, 0, 0),
		rh = v(26, 0, 4),
		rk = v(-30, 0, 0),
		lh = v(-20, 0, -4),
		lk = v(-12, 0, 0),
	}),
	frame(1, {
		waist = v(-4, 0, 0),
		rs = v(40, 0, 10),
		re = v(82, 0, 0),
		ls = v(40, 0, -10),
		le = v(82, 0, 0),
	}),
}

local otherPunch: { Frame } = {}
for index, value in punch do
	otherPunch[index] = frame(value.at, mirror(value.pose))
end

local spin: Pose = {
	offset = v(0, -0.36, 0),
	waist = v(-10, -18, 0),
	neck = v(8, 16, 0),
	rs = v(10, 0, 92),
	re = v(4, 0, 0),
	rw = v(-90, 0, 0),
	ls = v(10, 0, -82),
	le = v(10, 0, 0),
	rh = v(22, 0, 16),
	rk = v(-48, 0, 0),
	lh = v(-12, 0, -16),
	lk = v(-32, 0, 0),
}

local lunge: Pose = merge(thrustPose(), {
	offset = v(0, -0.5, 0),
	waist = v(-34, 16, 0),
	neck = v(28, -10, 0),
	ls = v(-52, 0, -30),
	rh = v(64, 0, 4),
	rk = v(-74, 0, 0),
	lh = v(-44, 0, -4),
	lk = v(-18, 0, 0),
})

local rush: Pose = {
	offset = v(0, -0.5, 0),
	waist = v(-38, 0, 0),
	neck = v(30, 0, 0),
	rs = v(-50, 0, 28),
	re = v(14, 0, 0),
	rw = v(-105, 0, 0),
	ls = v(-54, 0, -28),
	le = v(16, 0, 0),
	rh = v(60, 0, 3),
	rk = v(-74, 0, 0),
	ra = v(10, 0, 0),
	lh = v(-42, 0, -3),
	lk = v(-28, 0, 0),
	la = v(42, 0, 0),
}

local praise: Pose = {
	offset = v(0, 0.3, 0),
	waist = v(12, 0, 0),
	neck = v(22, 0, 0),
	rs = v(160, 0, -10),
	re = v(18, 0, 0),
	rw = v(-72, 0, 0),
	ls = v(60, 0, -74),
	le = v(22, 0, 0),
	rh = v(6, 0, 3),
	rk = v(-10, 0, 0),
	lh = v(-6, 0, -3),
	lk = v(-22, 0, 0),
}

local deflect: Pose = {
	offset = v(0, -0.1, 0),
	waist = v(6, -24, 0),
	neck = v(4, 16, 0),
	rs = v(118, 0, 28),
	re = v(28, 0, 0),
	rw = v(-30, 40, 0),
	ls = v(40, 0, -52),
	le = v(30, 0, 0),
}

local ACTIONS: { [string]: { Frame } } = {
	-- corte de cima à direita para baixo à esquerda
	golpe1 = {
		frame(0, {
			waist = v(2, -32, 0),
			neck = v(0, 24, 0),
			rs = v(138, 0, 34),
			re = v(52, 0, 0),
			rw = v(-12, 0, 0),
			ls = v(34, 0, -24),
			le = v(50, 0, 0),
		}),
		frame(0.2, {
			waist = v(4, -42, 0),
			neck = v(0, 32, 0),
			rs = v(160, 0, 42),
			re = v(44, 0, 0),
			rw = v(-12, 0, 0),
			ls = v(42, 0, -28),
			le = v(50, 0, 0),
		}),
		frame(0.46, {
			offset = v(0, -0.18, -0.1),
			waist = v(-14, 30, 0),
			neck = v(6, -22, 0),
			rs = v(52, 0, -34),
			re = v(12, 0, 0),
			rw = v(-62, 0, 0),
			ls = v(-18, 0, -32),
			le = v(30, 0, 0),
			rh = v(30, 0, 4),
			rk = v(-34, 0, 0),
			lh = v(-22, 0, -6),
			lk = v(-12, 0, 0),
		}),
		frame(0.7, {
			offset = v(0, -0.18, -0.1),
			waist = v(-16, 40, 0),
			neck = v(8, -30, 0),
			rs = v(30, 0, -46),
			re = v(14, 0, 0),
			rw = v(-60, 0, 0),
			ls = v(-22, 0, -34),
			le = v(30, 0, 0),
			rh = v(30, 0, 4),
			rk = v(-34, 0, 0),
			lh = v(-22, 0, -6),
			lk = v(-12, 0, 0),
		}),
		frame(1, { waist = v(-6, 14, 0), rs = v(28, 0, -18), re = v(24, 0, 0), rw = v(-36, 0, 0) }),
	},
	-- volta na horizontal, da esquerda para a direita
	golpe2 = {
		frame(0, {
			waist = v(-6, 38, 0),
			neck = v(0, -28, 0),
			rs = v(80, 0, -62),
			re = v(46, 0, 0),
			rw = v(-80, 0, 0),
			ls = v(-10, 0, -34),
			le = v(36, 0, 0),
		}),
		frame(0.2, {
			waist = v(-4, 50, 0),
			neck = v(0, -38, 0),
			rs = v(86, 0, -74),
			re = v(56, 0, 0),
			rw = v(-80, 0, 0),
			ls = v(-14, 0, -36),
			le = v(36, 0, 0),
		}),
		frame(0.46, {
			offset = v(0, -0.18, -0.1),
			waist = v(-8, -24, 0),
			neck = v(2, 18, 0),
			rs = v(92, 0, 26),
			re = v(8, 0, 0),
			rw = v(-84, 0, 0),
			ls = v(10, 0, -52),
			le = v(20, 0, 0),
			lh = v(28, 0, -4),
			lk = v(-32, 0, 0),
			rh = v(-18, 0, 6),
			rk = v(-12, 0, 0),
		}),
		frame(0.7, {
			offset = v(0, -0.18, -0.1),
			waist = v(-6, -40, 0),
			neck = v(2, 30, 0),
			rs = v(82, 0, 66),
			re = v(10, 0, 0),
			rw = v(-80, 0, 0),
			ls = v(16, 0, -54),
			le = v(20, 0, 0),
			lh = v(28, 0, -4),
			lk = v(-32, 0, 0),
			rh = v(-18, 0, 6),
			rk = v(-12, 0, 0),
		}),
		frame(1, { waist = v(-4, -12, 0), rs = v(46, 0, 34), re = v(22, 0, 0), rw = v(-45, 0, 0) }),
	},
	-- o golpe final: salto e corte com as duas mãos, de cima para baixo
	golpe3 = {
		frame(0, {
			waist = v(6, 0, 0),
			rs = v(120, 0, -8),
			re = v(50, 0, 0),
			rw = v(-10, 0, 0),
			ls = v(118, 0, 14),
			le = v(56, 0, 0),
		}),
		frame(0.34, {
			offset = v(0, 0.45, 0),
			waist = v(18, 0, 0),
			neck = v(8, 0, 0),
			rs = v(176, 0, -16),
			re = v(38, 0, 0),
			rw = v(8, 0, 0),
			ls = v(172, 0, 18),
			le = v(42, 0, 0),
			rh = v(38, 0, 4),
			rk = v(-66, 0, 0),
			lh = v(-4, 0, -4),
			lk = v(-42, 0, 0),
		}),
		frame(0.52, {
			offset = v(0, -0.6, -0.2),
			waist = v(-34, 0, 0),
			neck = v(20, 0, 0),
			rs = v(52, 0, -18),
			re = v(6, 0, 0),
			rw = v(-38, 0, 0),
			ls = v(56, 0, 22),
			le = v(14, 0, 0),
			rh = v(58, 0, 7),
			rk = v(-64, 0, 0),
			ra = v(6, 0, 0),
			lh = v(-30, 0, -7),
			lk = v(-40, 0, 0),
			la = v(40, 0, 0),
		}),
		frame(0.8, {
			offset = v(0, -0.55, -0.2),
			waist = v(-30, 0, 0),
			neck = v(18, 0, 0),
			rs = v(46, 0, -18),
			re = v(8, 0, 0),
			rw = v(-40, 0, 0),
			ls = v(50, 0, 22),
			le = v(16, 0, 0),
			rh = v(56, 0, 7),
			rk = v(-62, 0, 0),
			ra = v(6, 0, 0),
			lh = v(-28, 0, -7),
			lk = v(-38, 0, 0),
			la = v(38, 0, 0),
		}),
		frame(1, { waist = v(-8, 0, 0), rs = v(34, 0, 4), re = v(24, 0, 0), rw = v(-36, 0, 0) }),
	},
	estocada = {
		frame(0, {
			waist = v(-4, -34, 0),
			neck = v(0, 26, 0),
			rs = v(-10, 0, 14),
			re = v(96, 0, 0),
			rw = v(-86, 0, 0),
			ls = v(60, 0, -10),
			le = v(30, 0, 0),
		}),
		frame(0.24, {
			waist = v(-2, -44, 0),
			neck = v(0, 34, 0),
			rs = v(-22, 0, 16),
			re = v(106, 0, 0),
			rw = v(-84, 0, 0),
			ls = v(66, 0, -10),
			le = v(30, 0, 0),
		}),
		frame(0.44, thrustPose()),
		frame(0.72, thrustPose()),
		frame(1, { waist = v(-6, 0, 0), rs = v(30, 0, 6), re = v(30, 0, 0), rw = v(-50, 0, 0) }),
	},
	soco1 = punch,
	soco2 = otherPunch,
	tiro = {
		frame(0, {
			waist = v(0, 30, 0),
			neck = v(0, -26, 0),
			rs = v(92, 0, -30),
			re = v(2, 0, 0),
			rw = v(-90, 0, 0),
			ls = v(86, 0, 18),
			le = v(60, 0, 0),
		}),
		frame(0.34, {
			waist = v(4, 40, 0),
			neck = v(0, -36, 0),
			rs = v(94, 0, -40),
			re = v(0, 0, 0),
			rw = v(-90, 0, 0),
			ls = v(84, 0, -26),
			le = v(124, 0, 0),
		}),
		frame(0.5, {
			offset = v(0, 0, 0.18),
			waist = v(8, 36, 0),
			neck = v(0, -32, 0),
			rs = v(100, 0, -38),
			re = v(0, 0, 0),
			rw = v(-96, 0, 0),
			ls = v(70, 0, -60),
			le = v(70, 0, 0),
		}),
		frame(1, { waist = v(0, 10, 0), rs = v(46, 0, -4), re = v(20, 0, 0), rw = v(-44, 0, 0) }),
	},
	magia = {
		frame(0, { waist = v(4, -14, 0), rs = v(62, 0, 20), re = v(40, 0, 0), rw = v(-40, 0, 0) }),
		frame(0.34, {
			waist = v(10, -22, 0),
			neck = v(8, 16, 0),
			rs = v(150, 0, 14),
			re = v(30, 0, 0),
			rw = v(-20, 0, 0),
			ls = v(62, 0, -30),
			le = v(44, 0, 0),
		}),
		frame(0.56, {
			offset = v(0, -0.22, -0.1),
			waist = v(-16, 14, 0),
			neck = v(8, -10, 0),
			rs = v(92, 0, -4),
			re = v(6, 0, 0),
			rw = v(-82, 0, 0),
			ls = v(40, 0, -44),
			le = v(30, 0, 0),
			rh = v(30, 0, 4),
			rk = v(-36, 0, 0),
			lh = v(-20, 0, -4),
			lk = v(-12, 0, 0),
		}),
		frame(1, { rs = v(30, 0, 8), re = v(24, 0, 0), rw = v(-30, 0, 0) }),
	},
	redemoinho = {
		frame(0, merge(spin, { root = v(0, 0, 0), waist = v(-6, -46, 0), rs = v(76, 0, 46), re = v(24, 0, 0) })),
		frame(0.16, merge(spin, { root = v(0, 0, 0) })),
		frame(0.84, merge(spin, { root = v(0, 360, 0) })),
		frame(1, { root = v(0, 360, 0), waist = v(-4, 0, 0), rs = v(30, 0, 34), re = v(20, 0, 0) }),
	},
	lamina_lunar = {
		frame(0, {
			offset = v(0, -0.25, 0),
			waist = v(0, -44, 0),
			neck = v(0, 32, 0),
			rs = v(60, 0, 50),
			re = v(70, 0, 0),
			ls = v(62, 0, 30),
			le = v(80, 0, 0),
			rh = v(24, 0, 8),
			rk = v(-36, 0, 0),
			lh = v(-14, 0, -8),
			lk = v(-30, 0, 0),
		}),
		frame(0.38, {
			offset = v(0, -0.3, 0),
			waist = v(8, -60, 0),
			neck = v(0, 46, 0),
			rs = v(150, 0, 50),
			re = v(40, 0, 0),
			rw = v(-10, 0, 0),
			ls = v(120, 0, 22),
			le = v(60, 0, 0),
			rh = v(24, 0, 8),
			rk = v(-36, 0, 0),
			lh = v(-14, 0, -8),
			lk = v(-30, 0, 0),
		}),
		frame(0.58, {
			offset = v(0, -0.4, -0.2),
			waist = v(-22, 36, 0),
			neck = v(8, -22, 0),
			rs = v(60, 0, -46),
			re = v(6, 0, 0),
			rw = v(-70, 0, 0),
			ls = v(40, 0, -20),
			le = v(10, 0, 0),
			rh = v(42, 0, 5),
			rk = v(-52, 0, 0),
			lh = v(-30, 0, -5),
			lk = v(-20, 0, 0),
		}),
		frame(1, { waist = v(-6, 10, 0), rs = v(30, 0, -10), re = v(24, 0, 0), rw = v(-36, 0, 0) }),
	},
	investida = {
		frame(0, { waist = v(-24, -20, 0), rs = v(-30, 0, 16), re = v(80, 0, 0), rw = v(-80, 0, 0) }),
		frame(0.14, lunge),
		frame(0.84, lunge),
		frame(1, { waist = v(-8, 0, 0), rs = v(30, 0, 6), re = v(30, 0, 0), rw = v(-50, 0, 0) }),
	},
	aurora = {
		frame(0, { rs = v(60, 0, -10), re = v(60, 0, 0), ls = v(60, 0, 10), le = v(60, 0, 0) }),
		frame(0.32, praise),
		frame(0.74, praise),
		frame(1, { rs = v(30, 0, 8), re = v(24, 0, 0), rw = v(-30, 0, 0) }),
	},
	esquiva = {
		frame(0, rush),
		frame(0.72, rush),
		frame(1, {
			offset = v(0, -0.2, 0),
			waist = v(-16, 0, 0),
			rs = v(0, 0, 14),
			ls = v(-10, 0, -12),
			rh = v(20, 0, 3),
			rk = v(-30, 0, 0),
			lh = v(-10, 0, -3),
			lk = v(-20, 0, 0),
		}),
	},
	aparar = {
		frame(0, GUARD),
		frame(0.26, merge(GUARD, deflect)),
		frame(0.6, merge(GUARD, deflect)),
		frame(1, GUARD),
	},
	recuo = {
		frame(0, GUARD),
		frame(0.3, merge(GUARD, { offset = v(0, -0.32, 0.28), waist = v(4, 14, 0), re = v(68, 0, 0) })),
		frame(1, GUARD),
	},
	dano = {
		frame(0, {}),
		frame(0.28, {
			offset = v(0, -0.1, 0.24),
			waist = v(18, 0, 0),
			neck = v(20, 0, 0),
			rs = v(-10, 0, 38),
			ls = v(-10, 0, -38),
			re = v(36, 0, 0),
			le = v(36, 0, 0),
		}),
		frame(1, {}),
	},
	quebra = {
		frame(0, {
			offset = v(0, -0.2, 0.32),
			waist = v(26, 0, 0),
			neck = v(20, 0, 0),
			rs = v(72, 0, 72),
			re = v(20, 0, 0),
			ls = v(72, 0, -72),
			le = v(20, 0, 0),
			rh = v(28, 0, 6),
			rk = v(-44, 0, 0),
			lh = v(-18, 0, -6),
			lk = v(-30, 0, 0),
		}),
		frame(0.35, {
			offset = v(0, -0.48, 0.2),
			waist = v(-14, 14, 0),
			neck = v(-16, -10, 0),
			rs = v(18, 0, 22),
			re = v(14, 0, 0),
			ls = v(12, 0, -22),
			le = v(14, 0, 0),
			rh = v(36, 0, 6),
			rk = v(-68, 0, 0),
			lh = v(14, 0, -6),
			lk = v(-56, 0, 0),
		}),
		frame(0.75, {
			offset = v(0, -0.48, 0.2),
			waist = v(-14, -12, 0),
			neck = v(-18, 10, 0),
			rs = v(18, 0, 18),
			ls = v(12, 0, -18),
			rh = v(36, 0, 6),
			rk = v(-68, 0, 0),
			lh = v(14, 0, -6),
			lk = v(-56, 0, 0),
		}),
		frame(1, {}),
	},
}

-- caído: ajoelha e depois tomba para a frente
local KNEEL: Pose = {
	offset = v(0, -1.15, 0),
	root = v(0, 0, 0),
	waist = v(-10, 0, 0),
	neck = v(-14, 0, 0),
	rs = v(22, 0, 14),
	re = v(20, 0, 0),
	rw = v(-50, 0, 0),
	ls = v(10, 0, -14),
	le = v(30, 0, 0),
	lw = v(0, 0, 0),
	rh = v(-4, 0, 5),
	rk = v(-92, 0, 0),
	ra = v(48, 0, 0),
	lh = v(84, 0, -5),
	lk = v(-88, 0, 0),
	la = v(4, 0, 0),
}

local SLUMP: Pose = merge(KNEEL, {
	offset = v(0, -1.25, 0.1),
	waist = v(-28, 8, 0),
	neck = v(0, 12, 0),
	rs = v(50, 0, 16),
	re = v(16, 0, 0),
	rw = v(-62, 0, 0),
	ls = v(34, 0, -22),
	le = v(46, 0, 0),
})

local function sampleFrames(frames: { Frame }, base: Pose, progress: number, keepLegs: boolean): Pose
	local from, to = frames[1], frames[#frames]
	for index = 1, #frames - 1 do
		if progress >= frames[index].at and progress <= frames[index + 1].at then
			from, to = frames[index], frames[index + 1]
			break
		end
	end
	local span = to.at - from.at
	local t = if span > 0 then smooth((progress - from.at) / span) else 1
	local start, goal = merge(base, from.pose), merge(base, to.pose)
	if not keepLegs then
		for _, key in LEGS do
			start[key], goal[key] = base[key], base[key]
		end
	end
	return mix(start, goal, t)
end

-- as ações de um golpe, conforme a arma
function Poses.forSwing(kind: string, combo: number): string
	if kind == "arco" then
		return "tiro"
	elseif kind == "cajado" then
		return "magia"
	elseif kind == "lanca" then
		return if combo == 3 then "golpe2" else "estocada"
	elseif kind == "manopla" and combo < 3 then
		return "soco" .. combo
	end
	return "golpe" .. math.clamp(combo, 1, 3)
end

local function grounded(input: Input): Pose
	local standing = idle(input.clock)
	if input.speed < 0.5 then
		return standing
	end
	local run = math.clamp((input.speed - 17) / 5, 0, 1)
	return mix(standing, stride(input.phase, run), math.clamp(input.speed / 8, 0, 1))
end

function Poses.sample(input: Input): Pose
	local downed = input.downed
	if downed then
		if downed < 0.35 then
			return mix(idle(input.clock), KNEEL, smooth(downed / 0.35))
		end
		local pose = mix(KNEEL, SLUMP, smooth((downed - 0.35) / 0.65))
		pose.waist += v(math.sin(input.clock * 2.4) * 1.5, 0, 0)
		return pose
	end
	local base: Pose
	if input.airborne then
		base = mix(JUMP, FALL, math.clamp((8 - input.vertical) / 24, 0, 1))
	else
		base = grounded(input)
		local landed = input.landed
		if landed and landed < Poses.LandSeconds then
			base = mix(base, merge(base, LAND), math.sin(math.pi * landed / Poses.LandSeconds))
		end
	end
	local risen = input.risen
	if risen and risen < Poses.RiseSeconds then
		return mix(KNEEL, base, smooth(risen / Poses.RiseSeconds))
	end
	local moving = input.airborne or input.speed > 4
	local action = input.action
	if input.blocking then
		local guard = table.clone(GUARD)
		if moving then
			for _, key in LEGS do
				guard[key] = nil
			end
		end
		base = merge(base, guard)
	end
	local frames = if action then ACTIONS[action] else nil
	if action and frames then
		return sampleFrames(frames, base, input.progress or 0, not moving or FULL_BODY[action] == true)
	end
	return base
end

-- o que vai no Motor6D.Transform. "rest" é só a rotação do C0 da junta (o R6 tem os eixos girados)
function Poses.transform(pose: Pose, key: string, rest: CFrame): CFrame
	local angles = pose[key] or v(0, 0, 0)
	local turn = CFrame.Angles(math.rad(angles.X), math.rad(angles.Y), math.rad(angles.Z))
	if key == "root" then
		turn = CFrame.new(pose.offset or v(0, 0, 0)) * turn
	end
	return rest:Inverse() * turn * rest
end

return Poses
```

5. **Dependências:** (nada)
6. **Como testar:** Andar, correr, pular, atacar em combo, usar as habilidades, esquivar, bloquear, apanhar, cair e ser levantado.
7. **Resultado esperado:** Cada estado do samurai tem a sua pose, calculada em código: nenhuma animação precisa ser enviada ao Roblox.

---

## Skins

1. **Nome:** Skins
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > World > Skins
4. **Código completo** (`src/server/World/Skins.luau`):

```lua
--!strict
--[[
@nome Skins
@tipo ModuleScript
@local ServerScriptService > Server > World > Skins
@etapa 6
@depende (nada)
@testar Entrar no jogo: o avatar do Roblox some e aparece o samurai; andar, atacar e usar habilidades.
@esperado Peças próprias presas em cada parte do corpo, que se mexem com as animações; nada de roupa ou chapéu do avatar.
]]

-- Pixel art em 3D: muitas placas pequenas, três tons por cor e fios de contraste.
-- Cada peça é medida no corpo padrão R15 e esticada para o tamanho real da parte.

type Box = {
	size: Vector3,
	at: Vector3,
	color: Color3,
	tilt: Vector3?, -- graus
	glow: boolean?,
	sway: boolean?, -- balança com o movimento (o cachecol)
}

local rgb = Color3.fromRGB
local v = Vector3.new

local function box(size: Vector3, at: Vector3, color: Color3, tilt: Vector3?, glow: boolean?): Box
	return { size = size, at = at, color = color, tilt = tilt, glow = glow }
end

local function swaying(value: Box): Box
	value.sway = true
	return value
end

local function add(list: { Box }, more: { Box })
	for _, value in more do
		table.insert(list, value)
	end
end

-- espelha para o lado esquerdo do corpo
local function mirrored(list: { Box }): { Box }
	local copy: { Box } = {}
	for _, value in list do
		local tilt = value.tilt
		table.insert(copy, {
			size = value.size,
			at = v(-value.at.X, value.at.Y, value.at.Z),
			color = value.color,
			tilt = if tilt then v(tilt.X, -tilt.Y, -tilt.Z) else nil,
			glow = value.glow,
			sway = value.sway,
		})
	end
	return copy
end

type Palette = {
	cloth: Color3,
	clothDark: Color3,
	clothLight: Color3,
	sash: Color3,
	sashDark: Color3,
	sashLight: Color3,
	leg: Color3,
	legDark: Color3,
	legLight: Color3,
	leather: Color3,
	leatherDark: Color3,
	straw: Color3,
	strawDark: Color3,
	strawLight: Color3,
}

local SKIN = rgb(244, 198, 150)
local EMBER = rgb(255, 170, 72)
local FLAME = rgb(255, 222, 120)
local HAIR = rgb(30, 24, 34)
local WHITE = rgb(232, 226, 212)
local BRASS = rgb(222, 178, 90)
local STEEL = rgb(108, 116, 134)
local INK = rgb(26, 20, 30)

local RONIN: Palette = {
	cloth = rgb(52, 62, 112),
	clothDark = rgb(36, 42, 82),
	clothLight = rgb(78, 92, 150),
	sash = rgb(180, 50, 54),
	sashDark = rgb(128, 30, 42),
	sashLight = rgb(222, 88, 72),
	leg = rgb(62, 56, 74),
	legDark = rgb(42, 38, 54),
	legLight = rgb(88, 80, 102),
	leather = rgb(128, 82, 50),
	leatherDark = rgb(86, 52, 34),
	straw = rgb(214, 170, 90),
	strawDark = rgb(166, 122, 58),
	strawLight = rgb(240, 204, 122),
}

local function face(p: Palette): { Box }
	local list = {
		box(v(1.08, 1.06, 1.06), v(0, -0.02, 0), SKIN),
		-- olhos com um pixel de brilho, sobrancelhas firmes
		box(v(0.22, 0.18, 0.04), v(-0.24, 0.04, -0.54), INK),
		box(v(0.22, 0.18, 0.04), v(0.24, 0.04, -0.54), INK),
		box(v(0.08, 0.08, 0.02), v(-0.2, 0.09, -0.565), WHITE),
		box(v(0.08, 0.08, 0.02), v(0.28, 0.09, -0.565), WHITE),
		box(v(0.34, 0.08, 0.05), v(-0.25, 0.21, -0.55), HAIR, v(0, 0, -12)),
		box(v(0.34, 0.08, 0.05), v(0.25, 0.21, -0.55), HAIR, v(0, 0, 12)),
		-- lenço cobrindo a boca
		box(v(1.16, 0.4, 1.14), v(0, -0.34, 0), p.sash),
		box(v(1.18, 0.09, 1.16), v(0, -0.5, 0), p.sashDark),
		box(v(0.4, 0.07, 0.04), v(-0.2, -0.2, -0.58), p.sashLight),
		-- cabelo atrás e mechas na frente
		box(v(1.14, 0.9, 0.2), v(0, 0.08, 0.52), HAIR),
		box(v(0.12, 0.66, 0.74), v(-0.57, 0.12, 0.14), HAIR),
		box(v(0.12, 0.66, 0.74), v(0.57, 0.12, 0.14), HAIR),
		box(v(0.13, 0.56, 0.13), v(-0.53, -0.04, -0.5), HAIR, v(0, 0, -6)),
		box(v(0.13, 0.4, 0.13), v(0.53, 0.04, -0.5), HAIR, v(0, 0, 6)),
		box(v(0.3, 0.55, 0.26), v(0, -0.25, 0.68), HAIR, v(25, 0, 0)),
	}
	return list
end

-- o brasão: a chama da Candeia em pixels
local function crest(x: number, y: number, z: number): { Box }
	return {
		box(v(0.22, 0.1, 0.03), v(x, y - 0.14, z), BRASS),
		box(v(0.18, 0.14, 0.03), v(x, y - 0.03, z), EMBER),
		box(v(0.1, 0.1, 0.03), v(x + 0.03, y + 0.08, z), EMBER),
		box(v(0.06, 0.08, 0.03), v(x, y + 0.16, z), FLAME),
		box(v(0.07, 0.07, 0.035), v(x, y - 0.03, z), FLAME),
	}
end

-- chapéu de palha largo, em degraus
local function kasa(p: Palette): { Box }
	local list = {
		box(v(2.9, 0.12, 2.9), v(0, 0.46, 0), p.straw),
		box(v(2.4, 0.13, 2.4), v(0, 0.57, 0), p.strawLight),
		box(v(1.92, 0.13, 1.92), v(0, 0.69, 0), p.straw),
		box(v(1.44, 0.13, 1.44), v(0, 0.81, 0), p.strawLight),
		box(v(0.96, 0.13, 0.96), v(0, 0.93, 0), p.straw),
		box(v(0.5, 0.13, 0.5), v(0, 1.05, 0), p.strawDark),
		box(v(0.2, 0.14, 0.2), v(0, 1.17, 0), p.sash),
		-- aba: borda escura e trama
		box(v(3.02, 0.08, 0.14), v(0, 0.41, -1.45), p.strawDark),
		box(v(3.02, 0.08, 0.14), v(0, 0.41, 1.45), p.strawDark),
		box(v(0.14, 0.08, 2.76), v(-1.45, 0.41, 0), p.strawDark),
		box(v(0.14, 0.08, 2.76), v(1.45, 0.41, 0), p.strawDark),
		box(v(2.9, 0.03, 0.1), v(0, 0.53, 0.75), p.strawDark),
		box(v(2.9, 0.03, 0.1), v(0, 0.53, -0.75), p.strawDark),
		box(v(0.1, 0.03, 2.9), v(0.75, 0.535, 0), p.strawDark),
		box(v(0.1, 0.03, 2.9), v(-0.75, 0.535, 0), p.strawDark),
	}
	for _, index in { -1.5, 0, 1.5 } do
		local at = index * 0.55
		add(list, {
			box(v(0.22, 0.03, 0.14), v(at + 0.14, 0.525, -1.28), p.strawLight),
			box(v(0.14, 0.03, 0.22), v(1.28, 0.525, at + 0.14), p.strawLight),
			box(v(0.14, 0.03, 0.22), v(-1.28, 0.525, at - 0.14), p.strawLight),
		})
	end
	return list
end

local function chest(p: Palette): { Box }
	local list = {
		box(v(1.86, 1.56, 0.96), v(0, 0, 0), p.cloth),
		-- sombra nas laterais e luz no alto: três tons
		box(v(0.22, 1.5, 1.0), v(-0.84, -0.02, 0), p.clothDark),
		box(v(0.22, 1.5, 1.0), v(0.84, -0.02, 0), p.clothDark),
		box(v(1.44, 0.14, 1.0), v(0, 0.7, 0), p.clothLight),
		box(v(1.9, 0.2, 1.02), v(0, -0.66, 0), p.clothDark),
		box(v(1.5, 0.07, 1.04), v(0, -0.38, 0), p.clothLight),
		-- golas do quimono em V e o peito
		box(v(0.34, 0.36, 0.03), v(0, 0.6, -0.5), SKIN),
		box(v(0.14, 1.06, 0.06), v(-0.24, 0.3, -0.52), WHITE, v(0, 0, -24)),
		box(v(0.14, 1.06, 0.06), v(0.24, 0.3, -0.53), WHITE, v(0, 0, 24)),
		box(v(0.2, 1.08, 0.05), v(-0.38, 0.28, -0.515), p.clothLight, v(0, 0, -24)),
		box(v(0.2, 1.08, 0.05), v(0.38, 0.28, -0.515), p.clothLight, v(0, 0, 24)),
		-- correia de couro atravessada, com fivela
		box(v(0.24, 1.86, 0.06), v(0.02, 0, -0.55), p.leather, v(0, 0, 46)),
		box(v(0.06, 1.86, 0.02), v(0.02, 0, -0.585), p.leatherDark, v(0, 0, 46)),
		box(v(0.3, 0.3, 0.05), v(-0.04, 0.06, -0.6), BRASS, v(0, 0, 46)),
		box(v(0.14, 0.14, 0.03), v(-0.04, 0.06, -0.63), p.leatherDark, v(0, 0, 46)),
		box(v(0.24, 1.86, 0.06), v(-0.02, 0, 0.53), p.leatherDark, v(0, 0, -46)),
		-- capa de palha nas costas
		box(v(1.8, 0.28, 0.16), v(0, 0.56, 0.58), p.strawDark, v(-8, 0, 0)),
		box(v(1.6, 0.28, 0.13), v(0, 0.32, 0.6), p.straw, v(-10, 0, 0)),
		box(v(1.3, 0.26, 0.1), v(0, 0.09, 0.6), p.strawDark, v(-12, 0, 0)),
		-- cachecol e as duas pontas soltas
		box(v(1.34, 0.26, 1.16), v(0, 0.8, 0), p.sash),
		box(v(1.36, 0.08, 1.18), v(0, 0.72, 0), p.sashDark),
		swaying(box(v(0.34, 0.86, 0.1), v(0.4, 0.4, 0.72), p.sash, v(14, 0, -10))),
		swaying(box(v(0.26, 0.66, 0.08), v(0.08, 0.46, 0.76), p.sashLight, v(20, 0, 8))),
	}
	add(list, crest(0.55, 0.3, -0.5))
	add(list, crest(-0.3, -0.28, 0.51))
	return list
end

local function waist(p: Palette): { Box }
	return {
		box(v(2.08, 0.44, 1.1), v(0, 0.04, 0), p.sash),
		box(v(2.1, 0.1, 1.12), v(0, 0.14, 0), p.sashLight),
		box(v(2.1, 0.09, 1.12), v(0, -0.14, 0), p.sashDark),
		-- nó e pontas
		box(v(0.36, 0.36, 0.16), v(-0.34, 0.02, -0.62), p.sashLight),
		box(v(0.17, 0.62, 0.08), v(-0.44, -0.42, -0.61), p.sash, v(0, 0, -7)),
		box(v(0.15, 0.5, 0.08), v(-0.22, -0.38, -0.63), p.sashDark, v(0, 0, 6)),
		box(v(0.9, 0.34, 0.06), v(0.22, -0.3, -0.54), p.legLight),
		-- bainha da katana na cintura, do lado esquerdo
		box(v(0.24, 0.26, 2.3), v(-1.14, -0.16, 0.4), rgb(54, 24, 34), v(20, 0, 0)),
		box(v(0.28, 0.3, 0.16), v(-1.14, 0.21, -0.62), BRASS, v(20, 0, 0)),
		box(v(0.28, 0.3, 0.18), v(-1.14, -0.54, 1.44), BRASS, v(20, 0, 0)),
		box(v(0.3, 0.32, 0.12), v(-1.14, 0.02, -0.1), p.sash, v(20, 0, 0)),
	}
end

local function sleeve(p: Palette): { Box }
	return {
		box(v(0.9, 1.18, 0.94), v(0, 0, 0), p.cloth),
		box(v(0.92, 0.16, 0.96), v(0, 0.5, 0), p.clothLight),
		box(v(1.02, 0.32, 1.06), v(0, -0.42, 0), p.clothDark),
		box(v(1.04, 0.07, 1.08), v(0, -0.55, 0), p.clothLight),
	}
end

-- ombreira de três placas amarradas (do lado esquerdo, à moda de quem anda só)
local function shoulderGuard(p: Palette): { Box }
	local list: { Box } = {}
	for row = 0, 2 do
		local x, y = 0.5 + row * 0.09, 0.5 - row * 0.27
		add(list, {
			box(v(0.34, 0.24, 1.26 + row * 0.08), v(x, y, 0), if row == 1 then p.leatherDark else p.leather, v(0, 0, -10)),
			box(v(0.36, 0.05, 1.3 + row * 0.08), v(x + 0.01, y - 0.11, 0), p.sash, v(0, 0, -10)),
			box(v(0.04, 0.1, 0.1), v(x + 0.19, y + 0.03, -0.4), BRASS),
			box(v(0.04, 0.1, 0.1), v(x + 0.19, y + 0.03, 0.4), BRASS),
		})
	end
	return list
end

local function bracer(p: Palette): { Box }
	return {
		box(v(0.72, 1.06, 0.76), v(0, 0, 0), p.legDark),
		box(v(0.8, 0.1, 0.84), v(0, 0.28, 0), p.leather),
		box(v(0.8, 0.1, 0.84), v(0, -0.06, 0), p.leather),
		box(v(0.84, 0.15, 0.88), v(0, -0.42, 0), p.sashDark),
		box(v(0.12, 0.66, 0.54), v(0.39, 0, 0), STEEL),
		box(v(0.14, 0.66, 0.1), v(0.4, 0, 0), BRASS),
	}
end

local function glove(p: Palette): { Box }
	return {
		box(v(0.74, 0.36, 0.78), v(0, 0, 0), p.leatherDark),
		box(v(0.68, 0.16, 0.34), v(0, -0.1, -0.26), SKIN),
	}
end

local function thigh(p: Palette): { Box }
	return {
		box(v(0.9, 1.24, 1.0), v(0.03, 0, 0), p.leg),
		box(v(0.12, 1.2, 0.05), v(-0.1, 0, -0.51), p.legDark),
		box(v(0.08, 1.1, 0.05), v(0.24, -0.04, -0.51), p.legLight),
		box(v(0.12, 1.2, 0.05), v(0.1, 0, 0.51), p.legDark),
	}
end

local function shin(p: Palette): { Box }
	return {
		-- boca larga da calça sobre a caneleira
		box(v(0.98, 0.46, 1.16), v(0.05, 0.38, 0), p.leg),
		box(v(1.0, 0.09, 1.18), v(0.05, 0.17, 0), p.legDark),
		box(v(0.08, 0.4, 0.05), v(0.24, 0.4, -0.59), p.legLight),
		box(v(0.72, 0.82, 0.82), v(0, -0.2, 0), rgb(54, 42, 48)),
		box(v(0.12, 0.7, 0.07), v(-0.22, -0.2, -0.43), p.leather),
		box(v(0.12, 0.74, 0.07), v(0, -0.2, -0.44), p.leather),
		box(v(0.12, 0.7, 0.07), v(0.22, -0.2, -0.43), p.leather),
		box(v(0.8, 0.08, 0.9), v(0, 0.02, 0), p.sash),
		box(v(0.8, 0.08, 0.9), v(0, -0.46, 0), p.sash),
	}
end

local function foot(p: Palette): { Box }
	return {
		box(v(0.76, 0.3, 1.0), v(0, 0.03, -0.02), WHITE),
		box(v(0.88, 0.13, 1.18), v(0, -0.14, -0.06), p.strawDark),
		box(v(0.78, 0.06, 0.12), v(0, 0.19, -0.28), p.sash),
		box(v(0.05, 0.2, 0.05), v(0, 0.05, -0.54), INK),
	}
end

local function ronin(): { [string]: { Box } }
	local p = RONIN
	local head = face(p)
	add(head, kasa(p))
	local leftArm = sleeve(p)
	add(leftArm, mirrored(shoulderGuard(p)))
	return {
		Head = head,
		UpperTorso = chest(p),
		LowerTorso = waist(p),
		RightUpperArm = sleeve(p),
		LeftUpperArm = leftArm,
		RightLowerArm = bracer(p),
		LeftLowerArm = mirrored(bracer(p)),
		RightHand = glove(p),
		LeftHand = mirrored(glove(p)),
		RightUpperLeg = thigh(p),
		LeftUpperLeg = mirrored(thigh(p)),
		RightLowerLeg = shin(p),
		LeftLowerLeg = mirrored(shin(p)),
		RightFoot = foot(p),
		LeftFoot = mirrored(foot(p)),
	}
end

local LOOKS: { [string]: () -> { [string]: { Box } } } = {
	ronin = ronin,
}

-- tamanhos do corpo R15 padrão: as medidas acima são para ele
local BASE: { [string]: Vector3 } = {
	Head = v(1.2, 1.2, 1.2),
	UpperTorso = v(2, 1.6, 1),
	LowerTorso = v(2, 0.4, 1),
	RightUpperArm = v(1, 1.17, 1),
	LeftUpperArm = v(1, 1.17, 1),
	RightLowerArm = v(1, 1.05, 1),
	LeftLowerArm = v(1, 1.05, 1),
	RightHand = v(1, 0.3, 1),
	LeftHand = v(1, 0.3, 1),
	RightUpperLeg = v(1, 1.22, 1),
	LeftUpperLeg = v(1, 1.22, 1),
	RightLowerLeg = v(1, 1.19, 1),
	LeftLowerLeg = v(1, 1.19, 1),
	RightFoot = v(1, 0.3, 1),
	LeftFoot = v(1, 0.3, 1),
}

-- corpo antigo (R6): cada parte junta várias regiões, deslocadas para cima ou para baixo
local R6: { [string]: { [string]: number } } = {
	Head = { Head = 0 },
	Torso = { UpperTorso = 0.2, LowerTorso = -0.8 },
	["Right Arm"] = { RightUpperArm = 0.4, RightLowerArm = -0.45, RightHand = -0.9 },
	["Left Arm"] = { LeftUpperArm = 0.4, LeftLowerArm = -0.45, LeftHand = -0.9 },
	["Right Leg"] = { RightUpperLeg = 0.4, RightLowerLeg = -0.45, RightFoot = -0.87 },
	["Left Leg"] = { LeftUpperLeg = 0.4, LeftLowerLeg = -0.45, LeftFoot = -0.87 },
}

local Skins = {}

local function weld(folder: Instance, limb: BasePart, value: Box, scale: Vector3, lift: number)
	local part = Instance.new("Part")
	part.Name = "Peca"
	part.Size = value.size * scale
	part.Color = value.color
	part.Material = if value.glow then Enum.Material.Neon else Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.CanCollide = false
	part.CanQuery = false
	part.CanTouch = false
	part.Massless = true
	-- peças miúdas não fazem sombra: é o que mais pesa no celular
	part.CastShadow = value.size.X * value.size.Y * value.size.Z > 0.25
	local tilt = value.tilt or v(0, 0, 0)
	local offset = CFrame.new(value.at * scale + v(0, lift, 0))
		* CFrame.Angles(math.rad(tilt.X), math.rad(tilt.Y), math.rad(tilt.Z))
	part.CFrame = limb.CFrame * offset
	if value.sway then
		part:SetAttribute("Balanca", true)
	end
	local joint = Instance.new("Weld")
	joint.Name = "Costura"
	joint.Part0 = limb
	joint.Part1 = part
	joint.C0 = offset
	joint.Parent = part
	part.Parent = folder
end

-- some com o avatar do Roblox: roupas, chapéus, rosto e o corpo em si
-- (a arma é um modelo à parte e as peças do samurai ficam numa pasta: nenhum é tocado)
function Skins.hide(item: Instance)
	if item:IsA("Accessory") or item:IsA("Shirt") or item:IsA("Pants") or item:IsA("ShirtGraphic") then
		task.defer(item.Destroy, item)
	elseif item:IsA("BasePart") then
		item.Transparency = 1
		for _, child in item:GetChildren() do
			if child:IsA("Decal") then
				child.Transparency = 1
			end
		end
	end
end

-- o nome sobre a cabeça, no lugar do nome padrão do Roblox
function Skins.nameplate(character: Model, name: string, level: number, title: string)
	local head = character:FindFirstChild("Head") :: BasePart?
	if not head then
		return
	end
	local plate = head:FindFirstChild("Placa") :: BillboardGui?
	if not plate then
		local made = Instance.new("BillboardGui")
		made.Name = "Placa"
		made.Size = UDim2.fromOffset(200, 40)
		made.StudsOffsetWorldSpace = v(0, 2.4, 0)
		made.MaxDistance = 70
		made.Adornee = head
		local function line(lineName: string, order: number, color: Color3, size: number)
			local label = Instance.new("TextLabel")
			label.Name = lineName
			label.BackgroundTransparency = 1
			label.Size = UDim2.new(1, 0, 0, 20)
			label.Position = UDim2.fromOffset(0, order * 20)
			label.Font = Enum.Font.GothamBold
			label.TextSize = size
			label.TextColor3 = color
			label.TextStrokeTransparency = 0.3
			label.Parent = made
		end
		line("Nome", 0, rgb(244, 238, 226), 15)
		line("Titulo", 1, rgb(255, 208, 110), 13)
		made.Parent = head
		plate = made
	end
	local shown = plate :: BillboardGui
	local first = shown:FindFirstChild("Nome") :: TextLabel?
	local second = shown:FindFirstChild("Titulo") :: TextLabel?
	if first and second then
		first.Text = name .. "  [" .. level .. "]"
		second.Text = title
	end
end

function Skins.apply(character: Model, id: string)
	local look = (LOOKS[id] or LOOKS.ronin)()
	local old = character:FindFirstChild("Visual")
	if old then
		old:Destroy()
	end
	for _, item in character:GetChildren() do
		Skins.hide(item)
	end
	local folder = Instance.new("Folder")
	folder.Name = "Visual"
	local r15 = character:FindFirstChild("UpperTorso") ~= nil
	if r15 then
		for region, boxes in look do
			local limb = character:FindFirstChild(region) :: BasePart?
			if limb then
				local scale = limb.Size / BASE[region]
				for _, value in boxes do
					weld(folder, limb, value, scale, 0)
				end
			end
		end
	else
		for name, regions in R6 do
			local limb = character:FindFirstChild(name) :: BasePart?
			if limb then
				for region, lift in regions do
					for _, value in look[region] do
						weld(folder, limb, value, v(1, 1, 1), lift)
					end
				end
			end
		end
	end
	folder.Parent = character
end

return Skins
```

5. **Dependências:** (nada)
6. **Como testar:** Entrar no jogo: o avatar do Roblox some e aparece o samurai; andar, atacar e usar habilidades.
7. **Resultado esperado:** Peças próprias presas em cada parte do corpo, que se mexem com as animações; nada de roupa ou chapéu do avatar.
