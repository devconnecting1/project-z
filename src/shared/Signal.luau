--!strict
--[[
@nome Signal
@tipo ModuleScript
@local ReplicatedStorage > Shared > Signal
@etapa 2
@depende (nada)
@testar Usado pelos serviços do servidor para avisar mortes, quedas e saídas.
@esperado Cada função conectada recebe o aviso, sem um serviço precisar requerer o outro.
]]
local Signal = {}
Signal.__index = Signal

export type Signal = typeof(setmetatable({} :: { _handlers: { (...any) -> () } }, Signal))

function Signal.new(): Signal
	return setmetatable({ _handlers = {} :: { (...any) -> () } }, Signal)
end

function Signal.Connect(self: Signal, handler: (...any) -> ())
	table.insert(self._handlers, handler)
end

function Signal.Fire(self: Signal, ...: any)
	for _, handler in self._handlers do
		task.spawn(handler, ...)
	end
end

return Signal
