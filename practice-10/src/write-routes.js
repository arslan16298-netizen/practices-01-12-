import { ApiError } from './errors.js';
import { jsonBody } from './json-body.js';
import { requireTask } from './task-resource.js';
import { validateTaskInput } from './task-validation.js';

function categoryIds(store) {
  return new Set(store.listCategories().map(category => category.id));
}

function notFound(id) {
  return new ApiError(404, 'TASK_NOT_FOUND', `Задача с id ${id} не найдена.`, { id });
}

export function registerWriteRoutes(router, store) {
  // POST: сначала Content-Type и разбор JSON (jsonBody), потом валидация, потом запись.
  router.post('/tasks', ...jsonBody, (req, res) => {
    const value = validateTaskInput(req.body, { categoryIds: categoryIds(store) });
    const task = store.createTask(value);
    res.status(201).location(`/api/tasks/${task.id}`).json({ data: task });
  });

  // PATCH: requireTask проверяет id и наличие записи ДО разбора тела.
  router.patch('/tasks/:id', requireTask(store), ...jsonBody, (req, res) => {
    const changes = validateTaskInput(req.body, { partial: true, categoryIds: categoryIds(store) });
    // Пока читалось тело, запись могли удалить: проверяю результат ещё раз.
    const task = store.updateTask(req.task.id, changes);
    if (task === null) throw notFound(req.task.id);
    res.json({ data: task });
  });

  router.delete('/tasks/:id', requireTask(store), (req, res) => {
    if (!store.deleteTask(req.task.id)) throw notFound(req.task.id);
    res.status(204).end(); // без тела
  });
}
