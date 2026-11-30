import { useState } from 'react';
import { validateTaskDraft } from '../domain/task-service.js';

// Черновик для создания: пустое название, средний приоритет, первая категория.
// Для редактирования — данные задачи; categoryId переводится в строку для select.
function createDraft(task, categories) {
  if (task) {
    return { title: task.title, priority: task.priority, categoryId: String(task.categoryId) };
  }
  return { title: '', priority: 'medium', categoryId: categories.length ? String(categories[0].id) : '' };
}

// Форма пересоздаётся через key в App при переходе к другой задаче,
// поэтому начальное значение useState берётся заново.
export default function TaskForm({ categories, initialTask = null, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => createDraft(initialTask, categories));
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('');
  const [saveError, setSaveError] = useState('');
  const editing = initialTask !== null;

  function change(event) {
    const { name, value } = event.target;
    setDraft(previous => ({ ...previous, [name]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    setStatus('');
    setSaveError('');
    const result = validateTaskDraft(draft, categories);
    setErrors(result.errors);
    if (!result.valid) return; // ввод остаётся, onSave не вызывается

    const saved = onSave(result.value);
    if (saved) {
      // Очищаю только после успешного сохранения.
      setDraft(createDraft(null, categories));
      setStatus(editing ? 'Изменения сохранены.' : `Задача «${result.value.title}» добавлена.`);
    } else {
      setSaveError('Сохранить не удалось: задача уже отсутствует. Черновик сохранён.');
    }
  }

  const fieldProps = name => ({
    id: `task-${name}`,
    name,
    value: draft[name],
    onChange: change,
    'aria-invalid': errors[name] ? 'true' : undefined,
    'aria-describedby': errors[name] ? `task-${name}-error` : undefined,
  });

  return (
    <section aria-label="Форма задачи">
      <h2>{editing ? `Редактирование задачи № ${initialTask.id}` : 'Новая задача'}</h2>
      <form noValidate onSubmit={handleSubmit}>
        <label htmlFor="task-title">Название</label>
        {/* maxLength не ставлю: длину 101 должна отклонять моя проверка, а не браузер */}
        <input type="text" {...fieldProps('title')} />
        {errors.title && <p id="task-title-error" className="error">{errors.title}</p>}

        <label htmlFor="task-priority">Приоритет</label>
        <select {...fieldProps('priority')}>
          <option value="low">Низкий</option>
          <option value="medium">Средний</option>
          <option value="high">Высокий</option>
        </select>
        {errors.priority && <p id="task-priority-error" className="error">{errors.priority}</p>}

        <label htmlFor="task-categoryId">Категория</label>
        <select {...fieldProps('categoryId')}>
          <option value="">Выберите категорию</option>
          {categories.map(category => (
            <option key={category.id} value={String(category.id)}>{category.name}</option>
          ))}
        </select>
        {errors.categoryId && <p id="task-categoryId-error" className="error">{errors.categoryId}</p>}

        <div className="actions">
          <button type="submit">{editing ? 'Сохранить изменения' : 'Добавить задачу'}</button>
          {editing && <button type="button" onClick={onCancel}>Отменить редактирование</button>}
        </div>
      </form>
      <p role="status">{status}</p>
      {saveError && <p role="alert">{saveError}</p>}
    </section>
  );
}
