// Мои проверки ПР10 (Ахметгалиев А.А., вариант 2) и дополнительное задание:
// изоляция двух экземпляров HTTP-приложения при записи.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';

const servers = [];
async function start() {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/api`;
}
after(async () => { for (const s of servers) await new Promise(resolve => s.close(resolve)); });

async function call(base, method, path, body) {
  const init = { method, signal: AbortSignal.timeout(3000) };
  if (body !== undefined) { init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(body); }
  const response = await fetch(base + path, init);
  const text = await response.text();
  return { status: response.status, location: response.headers.get('location'), body: text ? JSON.parse(text) : null };
}

test('вариант 2: правка названия выполненной задачи сохраняет completed, затем она уходит из ?completed=true', async () => {
  const base = await start();
  const before = await call(base, 'GET', '/tasks?completed=true');
  assert.deepEqual(before.body.data.map(t => t.id), [1, 10, 16, 25, 31]);

  // форма ПР8 отправляет title/priority/categoryId без completed
  const edit = await call(base, 'PATCH', '/tasks/25', { title: '  Исправить обработку ошибок сервера  ', priority: 'high', categoryId: 2 });
  assert.equal(edit.status, 200);
  assert.deepEqual(edit.body.data, { id: 25, title: 'Исправить обработку ошибок сервера', completed: true, priority: 'high', categoryId: 2 });

  const toggle = await call(base, 'PATCH', '/tasks/25', { completed: false });
  assert.equal(toggle.body.data.completed, false);
  assert.equal(toggle.body.data.title, 'Исправить обработку ошибок сервера');

  const after = await call(base, 'GET', '/tasks?completed=true');
  assert.deepEqual(after.body.data.map(t => t.id), [1, 10, 16, 31]);
});

test('вариант 2: неверный PATCH напрямую ничего не меняет (ни title, ни completed)', async () => {
  const base = await start();
  const before = (await call(base, 'GET', '/tasks/16')).body.data;
  const bad = await call(base, 'PATCH', '/tasks/16', { title: 'Не должно примениться', completed: 'false' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(Object.keys(bad.body.error.details), ['completed']);
  assert.deepEqual((await call(base, 'GET', '/tasks/16')).body.data, before);
});

test('доп.: два приложения не делят ни задачи, ни счётчик id', async () => {
  const [a, b] = [await start(), await start()];
  const createdA = await call(a, 'POST', '/tasks', { title: 'Только в A', priority: 'low', categoryId: 1 });
  assert.equal(createdA.status, 201);
  assert.equal(createdA.location, '/api/tasks/35');
  assert.equal((await call(a, 'DELETE', '/tasks/4')).status, 204);

  assert.equal((await call(b, 'GET', '/tasks/35')).status, 404, 'в B задачи 35 нет');
  assert.equal((await call(b, 'GET', '/tasks/4')).status, 200, 'удаление в A не затронуло B');
  assert.equal((await call(b, 'GET', '/tasks')).body.meta.total, 12);

  const createdB = await call(b, 'POST', '/tasks', { title: 'Только в B', priority: 'low', categoryId: 1 });
  assert.equal(createdB.body.data.id, 35, 'у B свой счётчик, он тоже начинается с 35');
  assert.equal((await call(a, 'GET', '/tasks')).body.meta.total, 12); // 12 + 1 - 1
});

test('свой: POST с правильным телом, но лишним полем "completed": false отклоняется целиком', async () => {
  const base = await start();
  const r = await call(base, 'POST', '/tasks', { title: 'X', priority: 'low', categoryId: 1, completed: false });
  assert.equal(r.status, 400);
  assert.ok(Object.hasOwn(r.body.error.details, 'completed'));
  const next = await call(base, 'POST', '/tasks', { title: 'Y', priority: 'low', categoryId: 1 });
  assert.equal(next.body.data.id, 35, 'неудачный POST не сдвинул счётчик');
});
