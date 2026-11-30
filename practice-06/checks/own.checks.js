// Мои проверки ПР6: дополнительное задание (длительность запроса).
import assert from "node:assert/strict";
import { ApiError } from "../src/api-client.js";
import { formatTiming, withTiming } from "../src/request-timing.js";

let passed = 0;
let failed = 0;
async function check(name, action) {
  try { await action(); passed += 1; console.log(`OK: ${name}`); }
  catch (error) { failed += 1; console.error(`FAIL: ${name}`); console.error(error.stack ?? error.message); }
}

function fakeClock(...values) {
  return () => values.shift();
}

await check("1. Успешный запрос: результат не меняется, время = разность now()", async () => {
  const records = [];
  const client = withTiming({ requestJson: async () => ({ data: 1 }) }, (r) => records.push(r), fakeClock(100, 142.4));
  assert.deepEqual(await client.requestJson("/tasks", { query: { completed: true } }), { data: 1 });
  assert.deepEqual(records, [{ method: "GET", path: "/tasks", ms: 42.400000000000006, outcome: "ok" }]);
});

await check("2. Ошибка: тот же ApiError пробрасывается, outcome = kind", async () => {
  const source = new ApiError("нет", { kind: "http", status: 404 });
  const records = [];
  const client = withTiming({ requestJson: async () => { throw source; } }, (r) => records.push(r), fakeClock(0, 5));
  await assert.rejects(() => client.requestJson("/tasks/999", { method: "delete" }), (e) => e === source);
  assert.deepEqual(records, [{ method: "DELETE", path: "/tasks/999", ms: 5, outcome: "http" }]);
});

await check("3. Аргументы передаются клиенту без изменений", async () => {
  const seen = [];
  const options = { method: "PATCH", body: { completed: true } };
  const client = withTiming({ requestJson: async (...args) => { seen.push(args); return null; } }, () => {});
  await client.requestJson("/tasks/4", options);
  assert.equal(seen[0][0], "/tasks/4");
  assert.equal(seen[0][1], options);
});

await check("4. Неверные аргументы withTiming отклоняются", () => {
  assert.throws(() => withTiming({}, () => {}), TypeError);
  assert.throws(() => withTiming({ requestJson() {} }, null), TypeError);
});

await check("5. formatTiming", () => {
  assert.equal(formatTiming({ method: "GET", path: "/tasks", ms: 12.6, outcome: "ok" }), "Последний запрос: GET /tasks — 13 мс (успешно)");
  assert.equal(formatTiming({ method: "POST", path: "/tasks", ms: 3000, outcome: "timeout" }), "Последний запрос: POST /tasks — 3000 мс (ошибка: timeout)");
});

console.log(`\nИтог собственных проверок: успешно ${passed}, ошибок ${failed}.`);
if (failed > 0) process.exitCode = 1;
