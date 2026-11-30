import { ApiError } from './errors.js';

const PRIORITIES = new Set(['low', 'medium', 'high']);
const ALLOWED = new Set(['completed', 'priority', 'categoryId', 'q']);

// raw: строка; результат: безопасное положительное целое либо null.
// Регулярное выражение отсекает 0, -1, 01, 1.5, 1e2, 4abc и пробелы;
// parseInt тут не подходит: parseInt('4abc') === 4.
export function parsePositiveId(raw) {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function invalidQuery(message, details) {
  return new ApiError(400, 'INVALID_QUERY', message, details);
}

// URLSearchParams -> { completed: boolean|null, priority: string|null,
// categoryId: number|null, q: string }. Ошибка: ApiError(400, 'INVALID_QUERY', ...).
// Неизвестные и повторяющиеся параметры запрещены.
export function parseFilters(searchParams) {
  const seen = new Set();
  for (const name of searchParams.keys()) {
    if (!ALLOWED.has(name)) throw invalidQuery(`Неизвестный параметр: ${name}.`, { parameter: name });
    if (seen.has(name)) throw invalidQuery(`Параметр ${name} указан несколько раз.`, { parameter: name });
    seen.add(name);
  }

  const filters = { completed: null, priority: null, categoryId: null, q: '' };

  if (searchParams.has('completed')) {
    const raw = searchParams.get('completed');
    if (raw !== 'true' && raw !== 'false') {
      throw invalidQuery('completed должен быть true или false.', { parameter: 'completed' });
    }
    filters.completed = raw === 'true';
  }

  if (searchParams.has('priority')) {
    const raw = searchParams.get('priority');
    if (!PRIORITIES.has(raw)) {
      throw invalidQuery('priority должен быть low, medium или high.', { parameter: 'priority' });
    }
    filters.priority = raw;
  }

  if (searchParams.has('categoryId')) {
    const id = parsePositiveId(searchParams.get('categoryId'));
    if (id === null) {
      throw invalidQuery('categoryId должен быть положительным целым без ведущих нулей.', { parameter: 'categoryId' });
    }
    filters.categoryId = id;
  }

  if (searchParams.has('q')) {
    const q = searchParams.get('q').trim();
    if (q.length > 100) {
      throw invalidQuery('q должен быть не длиннее 100 символов.', { parameter: 'q' });
    }
    filters.q = q;
  }

  return filters;
}
