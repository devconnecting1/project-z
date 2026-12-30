--!strict
--[[
@nome Net
@tipo ModuleScript
@local ReplicatedStorage > Shared > Net
@etapa 2
@depende (nada)
@testar Jogar e atacar: os pedidos passam pelos RemoteEvents criados aqui.
@esperado A pasta ReplicatedStorage.EclipseRemotes aparece com um RemoteEvent para cada nome.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Net = {}

Net.FOLDER = "EclipseRemotes"
-- Combat, Ui: cliente -> servidor. Os outros: servidor -> cliente.
Net.NAMES = { "Combat", "Ui", "Fx", "Notice", "Offer", "Panel", "Summary" }

export type Remotes = { [string]: RemoteEvent }

function Net.create(): Remotes
	local folder = Instance.new("Folder")
	folder.Name = Net.FOLDER
	local remotes: Remotes = {}
	for _, name in Net.NAMES do
		local remote = Instance.new("RemoteEvent")
		remote.Name = name
		remote.Parent = folder
		remotes[name] = remote
	end
	folder.Parent = ReplicatedStorage
	return remotes
end

function Net.wait(): Remotes
	local folder = ReplicatedStorage:WaitForChild(Net.FOLDER)
	local remotes: Remotes = {}
	for _, name in Net.NAMES do
		remotes[name] = folder:WaitForChild(name) :: RemoteEvent
	end
	return remotes
end

return Net
