import { Router } from 'express';
import { ApiError } from './errors.js';
import { parseFilters, parsePositiveId } from './validation.js';

const ALLOW = 'GET, HEAD, OPTIONS';

// Для известного пути, но другого метода: 405 и заголовок Allow.
function methodNotAllowed(req, res, next) {
  res.set('Allow', ALLOW);
  next(new ApiError(405, 'METHOD_NOT_ALLOWED', `Метод ${req.method} не поддерживается. Разрешены: ${ALLOW}.`));
}

export function createRouter(store) {
  const router = Router({ caseSensitive: true });
  router.get('/health', (req, res) => res.json({ data: { status: 'ok' } }));

  router.get('/categories', (req, res) => {
    const data = store.listCategories();
    res.json({ data, meta: { total: data.length } });
  });

  router.get('/tasks', (req, res) => {
    // req.query не использую: он склеивает повторы и не даёт увидеть ?q=a&q=b.
    const searchParams = new URL(req.originalUrl, 'http://localhost').searchParams;
    const filters = parseFilters(searchParams);
    const data = store.listTasks(filters);
    res.json({ data, meta: { total: data.length, filters } });
  });

  router.get('/tasks/:id', (req, res) => {
    // Express уже декодировал :id, повторный decodeURIComponent не нужен.
    const id = parsePositiveId(req.params.id);
    if (id === null) {
      throw new ApiError(400, 'INVALID_ID', 'id задачи должен быть положительным целым числом.');
    }
    const task = store.getTask(id);
    if (!task) {
      throw new ApiError(404, 'TASK_NOT_FOUND', `Задача с id ${id} не найдена.`, { id });
    }
    res.json({ data: task });
  });

  // После GET-маршрутов: остальные методы на известных путях → 405.
  // OPTIONS уже обработан в app.js, HEAD обслуживают GET-маршруты.
  for (const path of ['/health', '/categories', '/tasks', '/tasks/:id']) {
    router.all(path, methodNotAllowed);
  }
  return router;
}
