import TaskItem from './TaskItem.jsx';

// tasks — уже отфильтрованные записи. Ключ — task.id, не индекс:
// при удалении и фильтрации индексы сдвигаются, а id остаются.
// hasAnyTasks нужен, чтобы отличить «задач нет совсем» от «нет совпадений фильтра».
export default function TaskList({ tasks, hasAnyTasks = true, categories, onToggle, onEdit, onDelete }) {
  const names = new Map(categories.map(category => [category.id, category.name]));

  return (
    <section aria-label="Список задач">
      <h2>Задачи</h2>
      <p>Найдено: <strong data-testid="found">{tasks.length}</strong></p>
      {tasks.length === 0 ? (
        <p className="empty" data-testid="empty">
          {hasAnyTasks ? 'По выбранным условиям задач нет.' : 'Задач пока нет. Добавьте первую с помощью формы.'}
        </p>
      ) : (
        <ul>
          {tasks.map(task => (
            <TaskItem
              key={task.id}
              task={task}
              categoryName={names.get(task.categoryId) ?? 'Без категории'}
              onToggle={onToggle}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
