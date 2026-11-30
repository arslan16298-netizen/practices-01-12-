// Таблица классификации ошибок: какие поля ApiError получаются в каждом случае.
import { ApiError, createApiClient } from "../src/api-client.js";
import { createTaskApi } from "../src/task-api.js";

const baseUrl = process.env.API_URL ?? "http://127.0.0.1:5505/api";
const client = createApiClient({ baseUrl, timeoutMs: 1000 });
const api = createTaskApi(client);
const offline = createApiClient({ baseUrl: "http://127.0.0.1:5599/api", timeoutMs: 1000 });

function show(name, error) {
  if (!(error instanceof ApiError)) {
    console.log(`${name}: не ApiError: ${error}`);
    return;
  }
  const fields = { kind: error.kind, status: error.status, code: error.code, details: error.details };
  const cause = error.cause ? ` cause=${error.cause.name}` : "";
  console.log(`${name}: ${JSON.stringify(fields)} message="${error.message}"${cause}`);
}

const cases = [
  ["Задача 999", () => api.getTaskById(999)],
  ["completed=yes", () => client.requestJson("/tasks", { query: { completed: "yes" } })],
  ["/debug/error", () => client.requestJson("/debug/error")],
  ["/debug/invalid-json", () => client.requestJson("/debug/invalid-json")],
  ["/debug/text", () => client.requestJson("/debug/text")],
  ["Не запущен API (порт 5599)", () => offline.requestJson("/tasks")],
  ["Задержка 150 при тайм-ауте 20", () => client.requestJson("/debug/delay", { query: { ms: 150 }, timeoutMs: 20 })],
  ["AbortController.abort()", () => {
    const controller = new AbortController();
    const pending = client.requestJson("/debug/delay", { query: { ms: 150 }, signal: controller.signal });
    controller.abort();
    return pending;
  }],
];

for (const [name, action] of cases) {
  try {
    await action();
    console.log(`${name}: ошибки не было`);
  } catch (error) {
    show(name, error);
  }
}
