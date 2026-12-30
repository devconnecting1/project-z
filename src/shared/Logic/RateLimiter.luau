--!strict
--[[
@nome RateLimiter
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > RateLimiter
@etapa 2
@depende (nada)
@testar Testes da CI; no jogo, clicar muito rápido não faz mais do que a recarga permite.
@esperado Rajadas acima do limite são ignoradas; o balde enche de novo com o tempo.
]]
local RateLimiter = {}
RateLimiter.__index = RateLimiter

type Bucket = { tokens: number, at: number }
export type RateLimiter = typeof(setmetatable(
	{} :: { rate: number, burst: number, clock: () -> number, buckets: { [any]: Bucket } },
	RateLimiter
))

function RateLimiter.new(rate: number, burst: number, clock: () -> number): RateLimiter
	return setmetatable({ rate = rate, burst = burst, clock = clock, buckets = {} :: { [any]: Bucket } }, RateLimiter)
end

function RateLimiter.allow(self: RateLimiter, key: any): boolean
	local now = self.clock()
	local bucket = self.buckets[key]
	if not bucket then
		bucket = { tokens = self.burst, at = now }
		self.buckets[key] = bucket
	end
	bucket.tokens = math.min(self.burst, bucket.tokens + (now - bucket.at) * self.rate)
	bucket.at = now
	if bucket.tokens < 1 then
		return false
	end
	bucket.tokens -= 1
	return true
end

function RateLimiter.forget(self: RateLimiter, key: any)
	self.buckets[key] = nil
end

return RateLimiter
