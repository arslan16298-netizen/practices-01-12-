const ALLOWED_PRIORITIES = new Set(["low", "medium", "high"]);

// Возвращает { valid, value, errors }.
// value содержит нормализованные title, priority и числовой categoryId.
// Функция не читает DOM и не меняет входные объекты.
export function validateTaskDraft(draft, categories) {
  const source = draft && typeof draft === "object" ? draft : {};
  const knownCategories = Array.isArray(categories) ? categories : [];
  const errors = {};
  const value = {};

  // Название: строка 1–100 символов после trim.
  if (typeof source.title !== "string") {
    errors.title = "Введите название задачи.";
  } else {
    const title = source.title.trim();
    if (title.length === 0) errors.title = "Название не должно быть пустым или состоять из пробелов.";
    else if (title.length > 100) errors.title = `Название длиннее 100 символов (сейчас ${title.length}).`;
    else value.title = title;
  }

  // Приоритет: одно из трёх значений.
  if (!ALLOWED_PRIORITIES.has(source.priority)) {
    errors.priority = "Выберите приоритет: низкий, средний или высокий.";
  } else {
    value.priority = source.priority;
  }

  // Категория: из select приходит строка, превращаю в число и ищу в справочнике.
  const raw = source.categoryId;
  const categoryId = typeof raw === "number"
    ? raw
    : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
  if (!Number.isSafeInteger(categoryId) || categoryId <= 0) {
    errors.categoryId = "Выберите категорию.";
  } else if (!knownCategories.some((category) => category.id === categoryId)) {
    errors.categoryId = "Такой категории нет в загруженном списке.";
  } else {
    value.categoryId = categoryId;
  }

  const valid = Object.keys(errors).length === 0;
  return { valid, value: valid ? value : null, errors };
}
