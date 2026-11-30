// Дополнительное задание, вариант А: частичный результат через Promise.allSettled.
// Основной loadInitialData не меняется: при любой ошибке он отклоняется целиком.
//
// Контракт результата loadInitialDataSettled(api, filters):
// {
//   tasks:      { ok: true, value: task[], meta }  | { ok: false, error },
//   categories: { ok: true, value: category[] }    | { ok: false, error },
//   complete:   true, если обе части получены
// }
// error — описание ошибки: { kind, status, code, message }.

import { ApiError } from "./api-client.js";

function describe(reason) {
  if (reason instanceof ApiError) {
    return {
      kind: reason.kind,
      status: reason.status,
      code: reason.code,
      message: reason.message,
    };
  }
  return { kind: "unknown", status: null, code: null, message: String(reason?.message ?? reason) };
}

export async function loadInitialDataSettled(api, filters = {}) {
  if (!api || typeof api.getTasks !== "function" || typeof api.getCategories !== "function") {
    throw new TypeError("Нужен объект createTaskApi с getTasks и getCategories.");
  }

  // Оба запроса стартуют сразу, allSettled дожидается обоих, даже если один упал.
  const [tasksResult, categoriesResult] = await Promise.allSettled([
    api.getTasks(filters),
    api.getCategories(),
  ]);

  const tasks = tasksResult.status === "fulfilled"
    ? { ok: true, value: tasksResult.value.tasks, meta: tasksResult.value.meta }
    : { ok: false, error: describe(tasksResult.reason) };

  const categories = categoriesResult.status === "fulfilled"
    ? { ok: true, value: categoriesResult.value }
    : { ok: false, error: describe(categoriesResult.reason) };

  return { tasks, categories, complete: tasks.ok && categories.ok };
}
