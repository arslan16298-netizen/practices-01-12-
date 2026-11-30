const PRIORITY_LABELS = Object.freeze({
  low: "Низкий",
  medium: "Средний",
  high: "Высокий",
});

function textElement(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text; // только textContent: данные с сервера не считаются HTML
  return node;
}

function actionButton(action, label, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.className = action === "delete" ? "button-danger" : "button-secondary";
  button.setAttribute("aria-label", ariaLabel);
  button.append(textElement("span", "action-label", label));
  return button;
}

export function createTaskElement(task, category) {
  const item = document.createElement("li");
  item.className = task.completed ? "task-card is-completed" : "task-card";
  item.dataset.taskId = String(task.id);

  const meta = document.createElement("p");
  meta.className = "task-meta";
  meta.append(
    textElement("span", "task-status", task.completed ? "Выполнена" : "В работе"),
    textElement("span", "task-priority", `Приоритет: ${PRIORITY_LABELS[task.priority] ?? task.priority}`),
    textElement("span", "task-category", category ? category.name : "Без категории"),
    textElement("span", "task-id", `№ ${task.id}`),
  );

  const actions = document.createElement("div");
  actions.className = "task-actions";
  actions.append(
    actionButton(
      "toggle",
      task.completed ? "Вернуть в работу" : "Отметить выполненной",
      `${task.completed ? "Вернуть в работу" : "Отметить выполненной"}: ${task.title}`,
    ),
    actionButton("edit", "Изменить", `Изменить: ${task.title}`),
    actionButton("delete", "Удалить", `Удалить: ${task.title}`),
  );

  item.append(textElement("h3", "task-title", task.title), meta, actions);
  return item;
}

export function renderTaskList(list, tasks, categories) {
  const byId = new Map(categories.map((category) => [category.id, category]));
  // replaceChildren удаляет старые карточки, повторная отрисовка их не копит.
  list.replaceChildren(...tasks.map((task) => createTaskElement(task, byId.get(task.categoryId))));
}
