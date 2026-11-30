// Собственные проверки ПР5 (Ахметгалиев А.А., вариант 2).
// Сервер запускается на свободном порту, как в интеграционном наборе.
import assert from "node:assert/strict";
import { createApiServer } from "../api/server.mjs";
import { ApiError, buildUrl, createApiClient } from "../src/api-client.js";
import { createTaskApi } from "../src/task-api.js";
import { loadInitialDataSettled } from "../src/load-settled.js";
import { variantFilters } from "../src/variant.js";

let passed = 0;
let failed = 0;

async function check(name, action) {
  try {
    await action();
    passed += 1;
    console.log(`OK: ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(error.stack ?? error.message);
  }
}

async function expectApiError(action, kind) {
  let caught;
  try {
    await action();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof ApiError, "Ожидался ApiError");
  assert.equal(caught.kind, kind);
  return caught;
}

const server = createApiServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
const client = createApiClient({ baseUrl, timeoutMs: 1000 });
const api = createTaskApi(client);

try {
  // 1. Кодирование query: своя комбинация.
  await check("1. Своя комбинация query: completed=true и q с пробелом, & и кириллицей", async () => {
    const url = new URL(buildUrl(baseUrl, "tasks", { completed: true, q: "учебный API & отчёт" }));
    assert.equal(url.searchParams.get("q"), "учебный API & отчёт");
    assert.equal(url.search.includes(" "), false, "пробел должен быть закодирован");
    assert.equal(url.search.split("&").length, 2, "& внутри значения не должен создать третий параметр");

    const result = await api.getTasks({ completed: true, q: "  учебный API  " });
    assert.deepEqual(result.tasks.map((task) => task.id), [16]);
    assert.equal(result.meta.filters.q, "учебный API");
  });

  // 2. Дополнительный ошибочный HTTP-сценарий.
  await check("2. Категория 999: http 404 CATEGORY_NOT_FOUND, а не network", async () => {
    const error = await expectApiError(() => client.requestJson("/categories/999"), "http");
    assert.equal(error.status, 404);
    assert.equal(error.code, "CATEGORY_NOT_FOUND");
  });

  await check("3. Повтор параметра (?priority=high&priority=low) даёт 400 INVALID_QUERY", async () => {
    // buildUrl не умеет повторять параметр, поэтому путь написан вручную только в проверке.
    const response = await fetch(`${baseUrl}/tasks?priority=high&priority=low`);
    assert.equal(response.status, 400);
    const error = await expectApiError(
      () => client.requestJson("/tasks", { query: { categoryId: "abc" } }),
      "http",
    );
    assert.equal(error.code, "INVALID_QUERY");
  });

  // 3. Граница отмены/тайм-аута/схемы.
  await check("4. Сигнал отменён ещё до вызова: fetch сразу отклоняется, kind aborted", async () => {
    let fetchCalls = 0;
    const local = createApiClient({
      baseUrl,
      fetchFn: (url, options) => {
        fetchCalls += 1;
        return fetch(url, options);
      },
    });
    const controller = new AbortController();
    controller.abort();
    await expectApiError(() => local.requestJson("/tasks", { signal: controller.signal }), "aborted");
    // fetch вызывается, но сразу отклоняется из-за уже отменённого сигнала.
    assert.equal(fetchCalls, 1);
  });

  await check("5. timeoutMs запроса важнее значения клиента: 400 мс хватает на задержку 150", async () => {
    const strict = createApiClient({ baseUrl, timeoutMs: 20 });
    await expectApiError(() => strict.requestJson("/debug/delay", { query: { ms: 150 } }), "timeout");
    const payload = await strict.requestJson("/debug/delay", { query: { ms: 150 }, timeoutMs: 400 });
    assert.deepEqual(payload, { data: { delayedMs: 150 } });
  });

  await check("6. Схема: повторяющиеся id категорий дают invalid-response", async () => {
    const broken = createTaskApi({
      async requestJson() {
        return { data: [{ id: 1, name: "Учёба" }, { id: 1, name: "Копия" }], meta: { total: 2 } };
      },
    });
    await expectApiError(() => broken.getCategories(), "invalid-response");
  });

  // Вариант 2.
  await check("7. Вариант 2: completed=true даёт [1, 10, 16, 25, 31], все задачи выполнены", async () => {
    assert.deepEqual(variantFilters, { completed: true });
    const url = buildUrl(baseUrl, "/tasks", variantFilters);
    assert.ok(url.endsWith("/tasks?completed=true"));
    const result = await api.getTasks(variantFilters);
    assert.deepEqual(result.tasks.map((task) => task.id), [1, 10, 16, 25, 31]);
    assert.equal(result.meta.total, 5);
    assert.ok(result.tasks.every((task) => task.completed === true));
  });

  // Дополнительное задание А: allSettled.
  const tasksOk = { tasks: [{ id: 1 }], meta: { total: 1 } };
  const categoriesOk = [{ id: 1, name: "Учёба" }];
  const netError = new ApiError("Нет связи.", { kind: "network" });
  const httpError = new ApiError("Недоступно.", { kind: "http", status: 503, code: "SERVICE_UNAVAILABLE" });
  const fake = (tasksFn, categoriesFn) => ({ getTasks: tasksFn, getCategories: categoriesFn });

  await check("8. allSettled: оба запроса успешны (реальный API)", async () => {
    const result = await loadInitialDataSettled(api, { completed: true });
    assert.equal(result.complete, true);
    assert.deepEqual(result.tasks.value.map((task) => task.id), [1, 10, 16, 25, 31]);
    assert.equal(result.categories.value.length, 3);
  });

  await check("9. allSettled: задачи упали, категории сохранены", async () => {
    const result = await loadInitialDataSettled(fake(async () => { throw httpError; }, async () => categoriesOk));
    assert.equal(result.complete, false);
    assert.deepEqual(result.tasks, { ok: false, error: { kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "Недоступно." } });
    assert.deepEqual(result.categories, { ok: true, value: categoriesOk });
  });

  await check("10. allSettled: категории упали, задачи сохранены", async () => {
    const result = await loadInitialDataSettled(fake(async () => tasksOk, async () => { throw netError; }));
    assert.equal(result.complete, false);
    assert.deepEqual(result.tasks, { ok: true, value: tasksOk.tasks, meta: tasksOk.meta });
    assert.equal(result.categories.error.kind, "network");
  });

  await check("11. allSettled: оба упали, функция всё равно не бросает исключение", async () => {
    const result = await loadInitialDataSettled(fake(async () => { throw netError; }, async () => { throw httpError; }));
    assert.equal(result.complete, false);
    assert.equal(result.tasks.error.kind, "network");
    assert.equal(result.categories.error.status, 503);
  });

  await check("12. Основной loadInitialData по-прежнему отклоняется целиком", async () => {
    const strict = createTaskApi({
      async requestJson(path) {
        if (path === "/categories") throw netError;
        return { data: [], meta: { total: 0, filters: {} } };
      },
    });
    await assert.rejects(() => strict.loadInitialData(), (error) => error === netError);
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
}

console.log(`\nИтог собственных проверок: успешно ${passed}, ошибок ${failed}.`);
if (failed > 0) process.exitCode = 1;
