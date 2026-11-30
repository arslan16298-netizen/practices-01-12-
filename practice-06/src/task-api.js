import { ApiError } from "./api-client.js";

const ALLOWED_PRIORITIES = new Set(["low", "medium", "high"]);
const ALLOWED_FILTERS = new Set(["completed", "priority", "categoryId", "q"]);

function invalidResponse(message) {
  return new ApiError(message, { kind: "invalid-response" });
}

function isPositiveSafeInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

export function isTask(value) {
  return Boolean(
    value
    && typeof value === "object"
    && isPositiveSafeInteger(value.id)
    && typeof value.title === "string"
    && value.title.trim().length >= 1
    && value.title.trim().length <= 100
    && typeof value.completed === "boolean"
    && ALLOWED_PRIORITIES.has(value.priority)
    && isPositiveSafeInteger(value.categoryId),
  );
}

export function isCategory(value) {
  return Boolean(
    value
    && typeof value === "object"
    && isPositiveSafeInteger(value.id)
    && typeof value.name === "string"
    && value.name.trim().length >= 1
    && value.name.trim().length <= 100,
  );
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Из ПР5: фильтры проверяются до запроса, ошибка вызывающего кода — TypeError.
function normalizeFilters(filters) {
  if (!isPlainObject(filters)) {
    throw new TypeError("Фильтры должны быть обычным объектом.");
  }
  const query = {};
  for (const [name, value] of Object.entries(filters)) {
    if (!ALLOWED_FILTERS.has(name)) throw new TypeError(`Неизвестный фильтр: ${name}.`);
    if (value === undefined) continue;
    if (name === "completed") {
      if (typeof value !== "boolean") throw new TypeError("completed должен быть true или false.");
      query.completed = value;
    } else if (name === "priority") {
      if (!ALLOWED_PRIORITIES.has(value)) throw new TypeError("priority должен быть low, medium или high.");
      query.priority = value;
    } else if (name === "categoryId") {
      if (!isPositiveSafeInteger(value)) throw new TypeError("categoryId должен быть положительным целым.");
      query.categoryId = value;
    } else if (name === "q") {
      if (typeof value !== "string") throw new TypeError("q должен быть строкой.");
      const text = value.trim();
      if (text.length > 100) throw new TypeError("q должен быть не длиннее 100 символов.");
      if (text !== "") query.q = text;
    }
  }
  return query;
}

function readCollection(payload, isItem, what) {
  if (!isPlainObject(payload) || !Array.isArray(payload.data)) {
    throw invalidResponse(`Ответ со списком (${what}) должен содержать массив data.`);
  }
  const ids = new Set();
  payload.data.forEach((item, index) => {
    if (!isItem(item)) throw invalidResponse(`Элемент ${index} списка (${what}) не соответствует схеме.`);
    if (ids.has(item.id)) throw invalidResponse(`В списке ${what} повторяется id ${item.id}.`);
    ids.add(item.id);
  });
  if (!isPlainObject(payload.meta) || payload.meta.total !== payload.data.length) {
    throw invalidResponse(`meta.total не совпадает с длиной списка ${what}.`);
  }
  return payload.data;
}

function readTask(payload, context) {
  if (!isPlainObject(payload) || !isTask(payload.data)) {
    throw invalidResponse(`${context}: задача в ответе не соответствует схеме.`);
  }
  return payload.data;
}

function checkId(id) {
  if (!isPositiveSafeInteger(id)) {
    throw new TypeError("id задачи должен быть положительным целым числом.");
  }
}

// Оставляю в теле только поля, которые сервер разрешает менять.
// id и completed при создании назначает сервер, их не отправляю.
function pickFields(source, allowed, what) {
  if (!isPlainObject(source)) throw new TypeError(`${what} должен быть обычным объектом.`);
  const body = {};
  for (const key of allowed) {
    if (source[key] !== undefined) body[key] = source[key];
  }
  if (Object.keys(body).length === 0) throw new TypeError(`${what}: нет полей для отправки.`);
  return body;
}

// Методы результата:
// getTasks, getTaskById, getCategories, loadInitialData, createTask, updateTask,
// setTaskCompleted, deleteTask и resetDemoData.
// Последний аргумент каждого метода данных — { signal }.
export function createTaskApi(client) {
  if (!client || typeof client.requestJson !== "function") {
    throw new TypeError("createTaskApi ожидает клиент с методом requestJson.");
  }

  async function getTasks(filters = {}, { signal } = {}) {
    const query = normalizeFilters(filters);
    const payload = await client.requestJson("/tasks", { query, signal });
    return { tasks: readCollection(payload, isTask, "задач"), meta: payload.meta };
  }

  async function getTaskById(id, { signal } = {}) {
    checkId(id);
    return readTask(await client.requestJson(`/tasks/${id}`, { signal }), `GET /tasks/${id}`);
  }

  async function getCategories({ signal } = {}) {
    const payload = await client.requestJson("/categories", { signal });
    return readCollection(payload, isCategory, "категорий");
  }

  async function loadInitialData(filters = {}, options = {}) {
    // Оба запроса стартуют до общего await.
    const [taskResult, categories] = await Promise.all([
      getTasks(filters, options),
      getCategories(options),
    ]);
    return { tasks: taskResult.tasks, categories, meta: taskResult.meta };
  }

  async function createTask(draft, { signal } = {}) {
    const body = pickFields(draft, ["title", "priority", "categoryId"], "draft");
    const payload = await client.requestJson("/tasks", { method: "POST", body, signal });
    return readTask(payload, "POST /tasks");
  }

  async function updateTask(id, changes, { signal } = {}) {
    checkId(id);
    const body = pickFields(changes, ["title", "priority", "categoryId", "completed"], "changes");
    const payload = await client.requestJson(`/tasks/${id}`, { method: "PATCH", body, signal });
    return readTask(payload, `PATCH /tasks/${id}`);
  }

  async function setTaskCompleted(id, completed, options = {}) {
    if (typeof completed !== "boolean") throw new TypeError("completed должен быть boolean.");
    return updateTask(id, { completed }, options);
  }

  async function deleteTask(id, { signal } = {}) {
    checkId(id);
    const payload = await client.requestJson(`/tasks/${id}`, { method: "DELETE", signal });
    // По контракту DELETE отвечает 204, то есть клиент возвращает null.
    if (payload !== null) {
      throw invalidResponse(`DELETE /tasks/${id}: ожидался ответ 204 без тела.`);
    }
    return null;
  }

  async function resetDemoData({ signal } = {}) {
    const payload = await client.requestJson("/debug/reset", { method: "POST", signal });
    const data = isPlainObject(payload) ? payload.data : null;
    if (!isPlainObject(data) || data.reset !== true || !Number.isSafeInteger(data.total) || data.total < 0) {
      throw invalidResponse("POST /debug/reset: неожиданный ответ.");
    }
    return data;
  }

  return {
    getTasks,
    getTaskById,
    getCategories,
    loadInitialData,
    createTask,
    updateTask,
    setTaskCompleted,
    deleteTask,
    resetDemoData,
  };
}
