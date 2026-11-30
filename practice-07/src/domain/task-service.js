// Чистые функции: без React, DOM, сети, случайных значений и изменения аргументов.
// Точные контракты и допустимые входы приведены в методичке.

const PRIORITIES = new Set(['low', 'medium', 'high']);

// Из select приходит строка. '2' → 2, а '2x', '', '1.5' и 1.5 — ошибка.
// parseInt здесь не подходит: parseInt('2x') даёт 2.
function toCategoryId(raw) {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const id = Number(raw.trim());
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return null;
}

export function validateTaskDraft(draft, categories) {
  const source = draft ?? {};
  const errors = {};

  let title = null;
  if (typeof source.title !== 'string') {
    errors.title = 'Введите название задачи.';
  } else {
    title = source.title.trim();
    if (title.length === 0) errors.title = 'Название не должно быть пустым или состоять из пробелов.';
    else if (title.length > 100) errors.title = `Название не длиннее 100 символов, сейчас ${title.length}.`;
  }

  if (!PRIORITIES.has(source.priority)) {
    errors.priority = 'Выберите приоритет: низкий, средний или высокий.';
  }

  const categoryId = toCategoryId(source.categoryId);
  if (categoryId === null) {
    errors.categoryId = 'Выберите категорию.';
  } else if (!categories.some(category => category.id === categoryId)) {
    errors.categoryId = 'Такой категории нет в справочнике.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    value: valid ? { title, priority: source.priority, categoryId } : null,
    errors,
  };
}

// Фильтры хранятся строками, как в полях формы. '' — фильтр выключен.
// Важно: Boolean('false') === true, поэтому completed сравнивается со строкой явно.
export function selectTasks(tasks, filters) {
  const q = filters.q.trim().toLowerCase();
  return tasks.filter(task =>
    (q === '' || task.title.toLowerCase().includes(q))
    && (filters.completed === '' || task.completed === (filters.completed === 'true'))
    && (filters.priority === '' || task.priority === filters.priority)
    && (filters.categoryId === '' || task.categoryId === Number(filters.categoryId)),
  );
}

export function getTaskStats(tasks) {
  const completed = tasks.filter(task => task.completed).length;
  return { total: tasks.length, completed, active: tasks.length - completed };
}

export function addTask(tasks, value, id) {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new RangeError(`id должен быть положительным целым числом, получено ${id}.`);
  }
  if (tasks.some(task => task.id === id)) {
    throw new RangeError(`Задача с id ${id} уже существует.`);
  }
  const task = {
    id,
    title: value.title,
    completed: false,
    priority: value.priority,
    categoryId: value.categoryId,
  };
  return [...tasks, task];
}

// Для неизвестного id возвращается тот же массив (так разрешено контрактом).
export function updateTask(tasks, id, value) {
  if (!tasks.some(task => task.id === id)) return tasks;
  return tasks.map(task => (task.id === id
    ? { ...task, title: value.title, priority: value.priority, categoryId: value.categoryId }
    : task));
}

export function toggleTask(tasks, id) {
  if (!tasks.some(task => task.id === id)) return tasks;
  return tasks.map(task => (task.id === id ? { ...task, completed: !task.completed } : task));
}

export function removeTask(tasks, id) {
  if (!tasks.some(task => task.id === id)) return tasks;
  return tasks.filter(task => task.id !== id);
}

// Следующий учебный id: максимум ПОЛНОГО массива + 1, для пустого — 1.
export function nextTaskId(tasks) {
  return tasks.reduce((max, task) => Math.max(max, task.id), 0) + 1;
}
