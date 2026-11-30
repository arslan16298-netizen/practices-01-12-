const PRIORITY_LABELS = { low: 'Низкий', medium: 'Средний', high: 'Высокий' };

// Карточка не хранит копию задачи в своём состоянии: всё берётся из props.
// Название выводится как обычный текст {task.title}, без dangerouslySetInnerHTML.
export default function TaskItem({ task, categoryName, onToggle, onEdit, onDelete }) {
  return (
    <li className={task.completed ? 'task is-completed' : 'task'} data-task-id={task.id}>
      <h3 className="task-title">{task.title}</h3>
      <p className="task-meta">
        <span className="task-status">{task.completed ? 'Выполнена' : 'В работе'}</span>
        {' · '}
        <span className="task-priority">Приоритет: {PRIORITY_LABELS[task.priority]}</span>
        {' · '}
        <span className="task-category">{categoryName}</span>
      </p>
      <div className="actions">
        <button type="button" data-action="toggle" onClick={() => onToggle(task.id)}>
          {task.completed ? 'Вернуть в работу' : 'Выполнить'}
        </button>
        <button type="button" data-action="edit" onClick={() => onEdit(task.id)}
          aria-label={`Редактировать: ${task.title}`}>
          Редактировать
        </button>
        <button type="button" data-action="delete" onClick={() => onDelete(task.id)}
          aria-label={`Удалить: ${task.title}`}>
          Удалить
        </button>
      </div>
    </li>
  );
}
