import { useState } from 'react';
import { tasks as initialTasks, categories } from './data.js';
import { createInitialFilters } from './variant.js';
import {
  addTask,
  getTaskStats,
  nextTaskId,
  removeTask,
  selectTasks,
  toggleTask,
  updateTask,
} from './domain/task-service.js';
import TaskForm from './components/TaskForm.jsx';
import TaskFilters from './components/TaskFilters.jsx';
import TaskList from './components/TaskList.jsx';
import TaskStats from './components/TaskStats.jsx';

export default function App() {
  const [tasks, setTasks] = useState(() => initialTasks.map(task => ({ ...task })));
  const [filters, setFilters] = useState(createInitialFilters);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');

  // Производные значения считаются при каждом рендере, отдельного useState нет.
  const visibleTasks = selectTasks(tasks, filters);
  const stats = getTaskStats(tasks);
  const editingTask = editingId === null ? null : tasks.find(task => task.id === editingId) ?? null;

  function handleToggle(id) {
    const task = tasks.find(item => item.id === id);
    setTasks(previous => toggleTask(previous, id));
    if (task) setMessage(task.completed ? `Задача «${task.title}» возвращена в работу.` : `Задача «${task.title}» выполнена.`);
  }

  function handleDelete(id) {
    const task = tasks.find(item => item.id === id);
    // confirm — побочное действие, поэтому до setTasks, а не внутри функции обновления.
    if (!window.confirm(`Удалить задачу «${task?.title ?? id}»?`)) return;
    setTasks(previous => removeTask(previous, id));
    if (editingId === id) setEditingId(null);
    setMessage(`Задача «${task?.title ?? id}» удалена.`);
  }

  function handleSave(value) {
    if (editingId === null) {
      // id считается внутри чистого обновления по полному массиву previous.
      setTasks(previous => addTask(previous, value, nextTaskId(previous)));
      setMessage(''); // о создании сообщает сама форма
      return true;
    }
    if (!tasks.some(task => task.id === editingId)) {
      return false; // редактируемая запись уже удалена
    }
    const id = editingId;
    setTasks(previous => updateTask(previous, id, value));
    setEditingId(null);
    setMessage(`Задача № ${id} изменена.`);
    return true;
  }

  return (
    <main>
      <h1>Задачи на React</h1>
      <p>ПР7: данные в памяти. Обновление страницы восстанавливает исходный набор.</p>
      <p role="status" className="message">{message}</p>
      <TaskStats stats={stats} />
      <TaskFilters filters={filters} categories={categories} onChange={setFilters} />
      <TaskForm
        key={editingId ?? 'new'}
        categories={categories}
        initialTask={editingTask}
        onSave={handleSave}
        onCancel={() => setEditingId(null)}
      />
      <TaskList
        tasks={visibleTasks}
        hasAnyTasks={tasks.length > 0}
        categories={categories}
        onToggle={handleToggle}
        onEdit={setEditingId}
        onDelete={handleDelete}
      />
    </main>
  );
}
