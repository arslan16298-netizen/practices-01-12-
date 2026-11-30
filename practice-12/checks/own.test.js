// Мои проверки ПР12 (Ахметгалиев А.А., вариант 2) и дополнительное задание.
import assert from 'node:assert/strict';
import test from 'node:test';
import { describeQuery, withQueryTiming } from '../src/db.js';
import { errorHandler } from '../src/errors.js';
import { buildListTasksQuery, buildUpdateTaskQuery } from '../src/query-builders.js';
import { createPostgresStore } from '../src/store.js';

function fakeRes() {
  return { headersSent: false, statusCode: 0, body: null, status(code) { this.statusCode = code; return this; }, json(v) { this.body = v; return this; } };
}

test('исправление: ECONNREFUSED и тайм-аут подключения → 503 DATABASE_UNAVAILABLE', () => {
  for (const error of [
    Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }),
    new Error('timeout exceeded when trying to connect'),
    new Error('Connection terminated unexpectedly'),
    Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01' }),
  ]) {
    const res = fakeRes();
    errorHandler(error, {}, res, () => {});
    assert.equal(res.statusCode, 503, error.message);
    assert.equal(res.body.error.code, 'DATABASE_UNAVAILABLE');
    assert.doesNotMatch(JSON.stringify(res.body), /127\.0\.0\.1|5432|ECONNREFUSED/);
  }
  const other = fakeRes();
  errorHandler(new Error('что-то иное'), {}, other, () => {});
  assert.equal(other.statusCode, 500);
});

test('вариант 2: выборка completed=true и переименование не трогают completed', () => {
  const list = buildListTasksQuery({ completed: true, priority: null, categoryId: null, q: '' });
  assert.deepEqual(list.values, [true]);
  const update = buildUpdateTaskQuery(25, { title: 'Исправить обработку ошибок сервера' });
  assert.deepEqual(update.values, ['Исправить обработку ошибок сервера', 25]);
  assert.doesNotMatch(update.text.split('WHERE')[0], /completed/, 'в SET нет completed');
});

test('SQL-инъекция в q остаётся значением, а не текстом SQL', () => {
  const evil = "x'; DROP TABLE public.tasks; --";
  const query = buildListTasksQuery({ completed: null, priority: null, categoryId: null, q: evil });
  assert.doesNotMatch(query.text, /DROP/);
  assert.deepEqual(query.values, [`%${evil}%`]);
});

test('доп.: тайминг пишет команду и таблицу, но не значения', async () => {
  const lines = [];
  let clock = 0;
  const pool = { async query() { return { rows: [], rowCount: 0 }; }, connect: async () => ({}), end: async () => {}, on() {} };
  const timed = withQueryTiming(pool, line => lines.push(line), () => (clock += 5));
  const store = createPostgresStore(timed);
  await store.getTask(4);
  await store.createTask({ title: 'Секретное название', priority: 'low', categoryId: 1 });
  assert.deepEqual(lines, [
    '[sql] SELECT public.tasks — 5.0 мс (ok)',
    '[sql] INSERT public.tasks — 5.0 мс (ok)',
  ]);
  assert.ok(lines.every(line => !line.includes('Секретное')));
});

test('доп.: тайминг записывает SQLSTATE ошибки и пробрасывает её без изменений', async () => {
  const lines = [];
  const failure = Object.assign(new Error('fk'), { code: '23503' });
  const timed = withQueryTiming({ async query() { throw failure; } }, line => lines.push(line), () => 0);
  await assert.rejects(() => timed.query('UPDATE public.tasks SET category_id = $1 WHERE id = $2', [999, 4]), e => e === failure);
  assert.equal(lines[0], '[sql] UPDATE public.tasks — 0.0 мс (error 23503)');
  assert.equal(describeQuery({ text: 'DELETE FROM public.tasks WHERE id = $1' }), 'DELETE public.tasks');
});
