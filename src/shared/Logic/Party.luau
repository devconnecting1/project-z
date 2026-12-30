--!strict
--[[
@nome Party
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Party
@etapa 5
@depende (nada)
@testar Testes da CI: convites, prazo, grupo cheio, saída do líder.
@esperado Ninguém entra sem convite válido; o grupo nunca passa do limite; grupo de um se desfaz.
]]
export type Group = { leader: number, members: { number } }
export type Book = {
	max: number,
	ttl: number,
	groups: { [number]: Group }, -- jogador -> grupo dele
	invites: { [number]: { [number]: number } }, -- convidado -> quem chamou -> até quando
}

local Party = {}

function Party.new(max: number, ttl: number): Book
	return { max = max, ttl = ttl, groups = {}, invites = {} }
end

function Party.members(book: Book, id: number): { number }
	local group = book.groups[id]
	return if group then table.clone(group.members) else { id }
end

function Party.leader(book: Book, id: number): number?
	local group = book.groups[id]
	return if group then group.leader else nil
end

-- só quem lidera (ou ainda não tem grupo) chama; só quem está livre é chamado
function Party.canInvite(book: Book, from: number, to: number): (boolean, string?)
	if from == to then
		return false, "Você já está no seu grupo"
	end
	local group = book.groups[from]
	if group and group.leader ~= from then
		return false, "Só o líder chama para o grupo"
	end
	if group and #group.members >= book.max then
		return false, "O grupo está cheio"
	end
	if book.groups[to] then
		return false, "Esse jogador já está em um grupo"
	end
	return true, nil
end

function Party.invite(book: Book, from: number, to: number, now: number): (boolean, string?)
	local ok, reason = Party.canInvite(book, from, to)
	if not ok then
		return false, reason
	end
	local pending = book.invites[to] or {}
	book.invites[to] = pending
	if pending[from] and pending[from] > now then
		return false, "Convite já enviado"
	end
	pending[from] = now + book.ttl
	return true, nil
end

function Party.decline(book: Book, to: number, from: number)
	local pending = book.invites[to]
	if pending then
		pending[from] = nil
	end
end

function Party.accept(book: Book, to: number, from: number, now: number): (boolean, string?)
	local pending = book.invites[to]
	local expires = pending and pending[from]
	Party.decline(book, to, from)
	if not expires or expires < now then
		return false, "O convite venceu"
	end
	local ok, reason = Party.canInvite(book, from, to)
	if not ok then
		return false, reason
	end
	local group = book.groups[from]
	if not group then
		group = { leader = from, members = { from } }
		book.groups[from] = group
	end
	local joined = group :: Group
	table.insert(joined.members, to)
	book.groups[to] = joined
	book.invites[to] = nil
	return true, nil
end

-- devolve todos cujo grupo mudou (inclusive quem saiu)
function Party.leave(book: Book, id: number): { number }
	local group = book.groups[id]
	if not group then
		return {}
	end
	local changed = table.clone(group.members)
	table.remove(group.members, table.find(group.members, id) :: number)
	book.groups[id] = nil
	if #group.members < 2 then
		for _, other in group.members do
			book.groups[other] = nil
		end
	elseif group.leader == id then
		group.leader = group.members[1]
	end
	return changed
end

-- o jogador saiu do jogo: sai do grupo e some dos convites
function Party.forget(book: Book, id: number): { number }
	book.invites[id] = nil
	for _, pending in book.invites do
		pending[id] = nil
	end
	return Party.leave(book, id)
end

return Party
