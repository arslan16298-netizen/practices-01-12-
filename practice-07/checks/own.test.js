// Мои проверки ПР7 (дополнительное задание): последовательность
// «создание → редактирование → переключение → удаление» на чистых функциях,
// так же, как это делает App, и вариант 2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { categories, tasks } from '../src/data.js';
import { createInitialFilters, variant } from '../src/variant.js';
import {
  addTask, getTaskStats, nextTaskId, removeTask, selectTasks, toggleTask, updateTask, validateTaskDraft,
} from '../src/domain/task-service.js';

const ids = list => list.map(task => task.id);

test('свой 1: создание → редактирование → удаление, исходный массив не меняется', () => {
  const snapshot = JSON.stringify(tasks);
  const draft = validateTaskDraft({ title: '  Сдать ПР7  ', priority: 'high', categoryId: '3' }, categories);
  assert.equal(draft.valid, true);

  const created = addTask(tasks, draft.value, nextTaskId(tasks));
  assert.equal(created.at(-1).id, 35);
  assert.deepEqual(created.at(-1), { id: 35, title: 'Сдать ПР7', completed: false, priority: 'high', categoryId: 3 });

  const edit = validateTaskDraft({ title: 'Сдать и защитить ПР7', priority: 'medium', categoryId: '2' }, categories);
  const edited = updateTask(created, 35, edit.value);
  const toggled = toggleTask(edited, 35);
  assert.deepEqual(toggled.find(t => t.id === 35), { id: 35, title: 'Сдать и защитить ПР7', completed: true, priority: 'medium', categoryId: 2 });

  // Редактирование выполненной задачи не сбрасывает completed.
  const editedAgain = updateTask(toggled, 35, { title: 'Защитить ПР7', priority: 'low', categoryId: 1 });
  assert.equal(editedAgain.find(t => t.id === 35).completed, true);

  const removed = removeTask(editedAgain, 35);
  assert.deepEqual(ids(removed), ids(tasks));
  assert.equal(JSON.stringify(tasks), snapshot);
  // Промежуточные массивы тоже не испорчены последующими шагами.
  assert.equal(created.at(-1).title, 'Сдать ПР7');
  assert.equal(edited.find(t => t.id === 35).completed, false);
});

test('свой 2: следующий id берётся по полному набору, а не по выборке и не по длине', () => {
  const visible = selectTasks(tasks, { ...createInitialFilters(), completed: 'true' }); // max id 31
  assert.equal(nextTaskId(visible), 32);   // так делать нельзя
  assert.equal(nextTaskId(tasks), 35);     // так делает App
  assert.equal(tasks.length + 1, 13);      // и длина не подходит: id 13 занят
  assert.ok(tasks.some(t => t.id === 13));
  assert.equal(nextTaskId([]), 1);
});

test('свой 3: вариант 2 — «Выполненные», задача 25 после возврата в работу исчезает из выборки', () => {
  assert.equal(variant, 2);
  const filters = createInitialFilters();
  assert.deepEqual(filters, { q: '', completed: 'true', priority: '', categoryId: '' });
  assert.deepEqual(ids(selectTasks(tasks, filters)), [1, 10, 16, 25, 31]);

  const next = toggleTask(tasks, 25);
  assert.deepEqual(ids(selectTasks(next, filters)), [1, 10, 16, 31]);
  assert.deepEqual(getTaskStats(next), { total: 12, completed: 4, active: 8 });
});

test('свой 4: categoryId с пробелами и ведущим нулём, но не дробь и не "2x"', () => {
  const base = { title: 'X', priority: 'low' };
  assert.equal(validateTaskDraft({ ...base, categoryId: ' 2 ' }, categories).value.categoryId, 2);
  assert.equal(validateTaskDraft({ ...base, categoryId: '02' }, categories).value.categoryId, 2);
  for (const bad of ['2.0', '-1', '0', '2x', 'abc', null]) {
    assert.equal(validateTaskDraft({ ...base, categoryId: bad }, categories).valid, false, String(bad));
  }
});
