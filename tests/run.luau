--!nonstrict
-- Roda todos os testes: `lune run tests/run` (na CI).
local process = require("@lune/process")

local passed, failed = 0, {}
local function test(name, body)
	local ok, err = pcall(body)
	if ok then
		passed += 1
		print("ok   " .. name)
	else
		table.insert(failed, name)
		print("FAIL " .. name .. "\n     " .. tostring(err))
	end
end

require("./logic_spec")(test)
require("./smoke_spec")(test)

print(string.format("\n%d passaram, %d falharam", passed, #failed))
if #failed > 0 then
	process.exit(1)
end
