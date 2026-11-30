export const taskColumns = `
  id,
  title,
  completed,
  priority,
  category_id AS "categoryId"`;

// В LIKE/ILIKE символы %, _ и \ имеют специальный смысл. API ПР10 выполнял
// буквальный поиск подстроки, поэтому перед добавлением % их нужно экранировать.
export function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

// Возвращает { text, values }. В текст SQL попадают только фиксированные
// фрагменты, все значения уходят в values как $1, $2, ...
// Номер параметра = текущая длина values.
export function buildListTasksQuery(filters) {
  const where = [];
  const values = [];
  const param = value => {
    values.push(value);
    return `$${values.length}`;
  };

  // null означает «без ограничения»; false — настоящее значение фильтра.
  if (filters.completed !== null) where.push(`completed = ${param(filters.completed)}`);
  if (filters.priority !== null) where.push(`priority = ${param(filters.priority)}`);
  if (filters.categoryId !== null) where.push(`category_id = ${param(filters.categoryId)}`);
  if (filters.q !== '') {
    // Буквальная подстрока, как в ПР10: %, _ и \ экранируются.
    where.push(`title ILIKE ${param(`%${escapeLikePattern(filters.q)}%`)} ESCAPE '\\'`);
  }

  const text = `SELECT ${taskColumns}
FROM public.tasks${where.length ? `
WHERE ${where.join('\n  AND ')}` : ''}
ORDER BY id`;
  return { text, values };
}

// Фиксированный порядок и отображение имён JSON → SQL.
// Имена колонок берутся только отсюда, из ключей запроса в SQL ничего не попадает.
const UPDATE_COLUMNS = [
  ['title', 'title'],
  ['completed', 'completed'],
  ['priority', 'priority'],
  ['categoryId', 'category_id'],
];
const UPDATE_KEYS = new Set(UPDATE_COLUMNS.map(([key]) => key));

export function buildUpdateTaskQuery(id, changes) {
  const unknown = Object.keys(changes).filter(key => !UPDATE_KEYS.has(key));
  if (unknown.length > 0) {
    throw new TypeError(`Неизвестные поля для изменения: ${unknown.join(', ')}.`);
  }

  const assignments = [];
  const values = [];
  for (const [key, column] of UPDATE_COLUMNS) {
    // Наличие свойства, а не truthy: completed:false тоже изменение.
    if (!Object.hasOwn(changes, key)) continue;
    values.push(changes[key]);
    assignments.push(`${column} = $${values.length}`);
  }
  if (assignments.length === 0) {
    throw new TypeError('Нет полей для изменения.');
  }

  values.push(id); // id всегда последним параметром
  const text = `UPDATE public.tasks
SET ${assignments.join(', ')}
WHERE id = $${values.length}
RETURNING ${taskColumns}`;
  return { text, values };
}
