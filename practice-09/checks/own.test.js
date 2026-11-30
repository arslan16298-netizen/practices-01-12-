// Мои проверки ПР9 (Ахметгалиев А.А., вариант 2) и дополнительное задание:
// граничный безопасный id и изоляция данных двух экземпляров createApp().
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { createStore } from '../src/store.js';
import { tasks as seed } from '../src/data.js';

const servers = [];
async function start(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}
async function get(base, path, options = {}) {
  const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(3000) });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}
let base;
before(async () => { base = await start(createApp()); });
after(async () => {
  for (const server of servers) await new Promise(resolve => server.close(resolve));
});

test('вариант 2: ?completed=true → [1, 10, 16, 25, 31], все выполнены', async () => {
  const r = await get(base, '/api/tasks?completed=true');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.map(t => t.id), [1, 10, 16, 25, 31]);
  assert.ok(r.body.data.every(t => t.completed === true));
  assert.deepEqual(r.body.meta, { total: 5, filters: { completed: true, priority: null, categoryId: null, q: '' } });
});

test('вариант 2: completed=True (с заглавной) → 400 INVALID_QUERY', async () => {
  for (const raw of ['True', 'TRUE', '1', 'yes']) {
    const r = await get(base, `/api/tasks?completed=${raw}`);
    assert.equal(r.status, 400, raw);
    assert.equal(r.body.error.code, 'INVALID_QUERY');
  }
});

test('вариант 2: задача из выборки (16) и отсутствующая (17)', async () => {
  const ok = await get(base, '/api/tasks/16');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.title, 'Проверить учебный API');
  assert.equal(ok.body.data.completed, true);
  const missing = await get(base, '/api/tasks/17');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body.error.details, { id: 17 });
});

test('доп.: граничный безопасный id 2^53-1 — корректный id, но 404; 2^53 — 400', async () => {
  const max = await get(base, `/api/tasks/${Number.MAX_SAFE_INTEGER}`);
  assert.equal(max.status, 404);
  assert.equal(max.body.error.code, 'TASK_NOT_FOUND');
  assert.deepEqual(max.body.error.details, { id: Number.MAX_SAFE_INTEGER });
  const over = await get(base, `/api/tasks/${Number.MAX_SAFE_INTEGER + 1}`);
  assert.equal(over.status, 400);
  assert.equal(over.body.error.code, 'INVALID_ID');
});

test('доп.: два createStore() не делят данные и не трогают data.js', () => {
  const first = createStore();
  const second = createStore();
  first.getTask(4).title = 'Изменено только в первом хранилище';
  assert.equal(second.getTask(4).title, 'Подготовить модель задач');
  assert.equal(seed[1].title, 'Подготовить модель задач');
  assert.notEqual(first.getTask(4), second.getTask(4));
});

test('доп.: два экземпляра createApp() на разных портах отвечают независимо', async () => {
  const brokenStore = { ...createStore(), listTasks() { return []; } };
  const otherBase = await start(createApp({ store: brokenStore }));
  const [a, b] = await Promise.all([get(base, '/api/tasks'), get(otherBase, '/api/tasks')]);
  assert.equal(a.body.meta.total, 12);
  assert.equal(b.body.meta.total, 0);
});

test('свой: регистр в пути и в имени параметра имеет значение', async () => {
  assert.equal((await get(base, '/api/Tasks')).status, 404);
  const r = await get(base, '/api/tasks?Completed=true');
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'INVALID_QUERY');
});
