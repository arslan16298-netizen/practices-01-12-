import { ApiError } from './errors.js';

const PRIORITIES = new Set(['low', 'medium', 'high']);
const FIELDS_POST = ['title', 'priority', 'categoryId'];
const FIELDS_PATCH = ['title', 'priority', 'categoryId', 'completed'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// categoryIds — Set существующих id категорий.
// Возвращает НОВЫЙ объект только с нормализованными разрешёнными полями.
// partial=false (POST): title, priority, categoryId обязательны; completed и id запрещены.
// partial=true (PATCH): хотя бы одно из title, priority, categoryId, completed; id запрещён.
// Ошибка: ApiError(400, 'VALIDATION_ERROR', сообщение, details), в details — все ошибки сразу.
export function validateTaskInput(value, { partial = false, categoryIds } = {}) {
  // details без прототипа: ключ "__proto__" из тела станет обычным полем,
  // а не заменой прототипа.
  const details = Object.create(null);
  const fail = () => new ApiError(400, 'VALIDATION_ERROR', 'Данные задачи не прошли проверку.', details);

  if (!isPlainObject(value)) {
    details.body = 'Тело запроса должно быть JSON-объектом.';
    throw fail();
  }

  const allowed = partial ? FIELDS_PATCH : FIELDS_POST;
  const keys = Object.keys(value); // собственные ключи, включая "__proto__" из JSON.parse

  for (const key of keys) {
    if (allowed.includes(key)) continue;
    if (key === 'id') details.id = 'id назначает сервер, его нельзя передавать.';
    else if (key === 'completed') details.completed = 'При создании completed назначает сервер (false).';
    else details[key] = `Неизвестное поле: ${key}.`;
  }

  if (partial && !keys.some(key => FIELDS_PATCH.includes(key))) {
    details.body = 'Нужно передать хотя бы одно поле: title, priority, categoryId или completed.';
  }

  const result = {};
  const has = key => Object.hasOwn(value, key);

  // title: обязателен для POST, для PATCH — только если передан.
  if (has('title')) {
    if (typeof value.title !== 'string') {
      details.title = 'Название должно быть строкой.';
    } else {
      const title = value.title.trim();
      if (title.length < 1 || title.length > 100) details.title = 'Название: от 1 до 100 символов после удаления пробелов.';
      else result.title = title;
    }
  } else if (!partial) {
    details.title = 'Название обязательно.';
  }

  if (has('priority')) {
    if (!PRIORITIES.has(value.priority)) details.priority = 'Приоритет: low, medium или high.';
    else result.priority = value.priority;
  } else if (!partial) {
    details.priority = 'Приоритет обязателен.';
  }

  // categoryId: именно число из JSON. Строку "2" не привожу, это нарушение контракта.
  if (has('categoryId')) {
    const id = value.categoryId;
    if (!Number.isSafeInteger(id) || id <= 0) details.categoryId = 'categoryId должен быть положительным целым числом.';
    else if (!categoryIds?.has(id)) details.categoryId = 'Неизвестная категория.';
    else result.categoryId = id;
  } else if (!partial) {
    details.categoryId = 'Категория обязательна.';
  }

  // completed только в PATCH и только boolean (false — тоже значение).
  if (partial && has('completed')) {
    if (typeof value.completed !== 'boolean') details.completed = 'completed должен быть true или false.';
    else result.completed = value.completed;
  }

  if (Object.keys(details).length > 0) throw fail();
  return result;
}
