import { ApiError } from "./api-client.js";
import { validateTaskDraft } from "./form-validation.js";

export function messageForError(error) {
  if (!(error instanceof ApiError)) return "Не удалось выполнить операцию.";
  if (error.kind === "timeout") return "Сервер не ответил вовремя. Попробуйте ещё раз.";
  if (error.kind === "network") return "Нет соединения с учебным API. Проверьте, запущен ли npm start.";
  if (error.kind === "invalid-response") return "Сервер вернул ответ неожиданного формата.";
  if (error.kind === "http" && error.status === 404) return "Запись уже отсутствует на сервере. Обновите список.";
  if (error.kind === "http") return error.message || `Сервер вернул ошибку ${error.status}.`;
  return "Не удалось выполнить операцию.";
}

const VIEW_METHODS = [
  "setListState",
  "setTasks",
  "setCategories",
  "setTotal",
  "setFormTask",
  "showFormErrors",
  "setMutationPending",
  "notify",
];
const API_METHODS = [
  "loadInitialData",
  "getTasks",
  "createTask",
  "updateTask",
  "setTaskCompleted",
  "deleteTask",
  "resetDemoData",
];

function isAborted(error) {
  return error instanceof ApiError
    ? error.kind === "aborted"
    : error?.name === "AbortError";
}

// view — адаптер из dom-app.js. Контроллер не должен обращаться к document.
// Обязательные методы результата:
// start, applyFilters, refresh, submit, beginEdit, cancelEdit,
// toggleTask, deleteTask, resetData и destroy.
export function createAppController({ api, view, validateDraft = validateTaskDraft } = {}) {
  if (!api || API_METHODS.some((name) => typeof api[name] !== "function")) {
    throw new TypeError(`api должен содержать методы: ${API_METHODS.join(", ")}.`);
  }
  if (!view || VIEW_METHODS.some((name) => typeof view[name] !== "function")) {
    throw new TypeError(`view должен содержать методы: ${VIEW_METHODS.join(", ")}.`);
  }
  if (typeof validateDraft !== "function") {
    throw new TypeError("validateDraft должен быть функцией.");
  }

  // Состояние контроллера. tasks — только снимок последнего ответа сервера.
  let tasks = [];
  let categories = [];
  let categoriesLoaded = false;
  let filters = {};
  let editingId = null;
  let loadController = null; // AbortController текущей загрузки
  let loadSequence = 0;      // номер последней загрузки

  // Общая загрузка: отмена предыдущей, номер запуска, loading → ready/empty/error.
  async function load() {
    loadController?.abort();
    const controller = new AbortController();
    loadController = controller;
    const sequence = ++loadSequence;
    const requestFilters = { ...filters };

    view.setListState("loading");
    try {
      let result;
      if (categoriesLoaded) {
        result = await api.getTasks(requestFilters, { signal: controller.signal });
      } else {
        // Пока категорий нет (первый запуск или ошибка первого запуска),
        // повтор снова грузит и задачи, и категории.
        result = await api.loadInitialData(requestFilters, { signal: controller.signal });
      }

      // Устаревший ответ: уже начата более новая загрузка.
      if (sequence !== loadSequence) return;

      if (!categoriesLoaded) {
        categories = result.categories;
        categoriesLoaded = true;
        view.setCategories(categories);
      }
      tasks = result.tasks;
      view.setTasks(tasks, categories);
      view.setTotal(tasks.length);
      view.setListState(tasks.length === 0 ? "empty" : "ready");
    } catch (error) {
      if (sequence !== loadSequence) return; // ошибка старого запроса тоже не важна
      if (isAborted(error)) return;          // отмена — не ошибка для пользователя
      view.setListState("error", messageForError(error));
    } finally {
      if (loadController === controller) loadController = null;
    }
  }

  // Общая схема изменяющей операции:
  // блокировка → запрос → сообщение → повторный GET → разблокировка в finally.
  async function mutate(action, successMessage, { afterSuccess } = {}) {
    view.setMutationPending(true);
    try {
      await action();
      afterSuccess?.();
      view.notify(successMessage, "success");
      await load();
    } catch (error) {
      if (!isAborted(error)) view.notify(messageForError(error), "error");
    } finally {
      view.setMutationPending(false);
    }
  }

  function findTask(id) {
    return tasks.find((task) => task.id === id) ?? null;
  }

  function resetForm() {
    editingId = null;
    view.setFormTask(null);
    view.showFormErrors({});
  }

  return {
    start(initialFilters = {}) {
      filters = { ...initialFilters };
      return load();
    },

    applyFilters(nextFilters = {}) {
      filters = { ...nextFilters };
      return load();
    },

    refresh() {
      return load();
    },

    async submit(draft) {
      const result = validateDraft(draft, categories);
      if (!result.valid) {
        // Неверная форма не отправляется на сервер.
        view.showFormErrors(result.errors);
        view.notify("Исправьте ошибки в форме.", "error");
        return;
      }
      view.showFormErrors({});

      if (editingId === null) {
        await mutate(
          () => api.createTask(result.value),
          `Задача «${result.value.title}» создана.`,
          { afterSuccess: resetForm },
        );
      } else {
        const id = editingId;
        await mutate(
          () => api.updateTask(id, result.value),
          `Задача № ${id} изменена.`,
          { afterSuccess: resetForm },
        );
      }
    },

    beginEdit(id) {
      const task = findTask(id);
      if (!task) {
        view.notify("Задача не найдена в текущем списке. Обновите список.", "error");
        return;
      }
      editingId = id;
      view.showFormErrors({});
      view.setFormTask(task);
    },

    cancelEdit() {
      resetForm();
    },

    async toggleTask(id) {
      const task = findTask(id);
      if (!task) {
        view.notify("Задача не найдена в текущем списке. Обновите список.", "error");
        return;
      }
      const next = !task.completed;
      await mutate(
        () => api.setTaskCompleted(id, next),
        next ? `Задача № ${id} выполнена.` : `Задача № ${id} возвращена в работу.`,
      );
    },

    async deleteTask(id) {
      await mutate(
        () => api.deleteTask(id),
        `Задача № ${id} удалена.`,
        { afterSuccess: () => { if (editingId === id) resetForm(); } },
      );
    },

    async resetData() {
      await mutate(
        () => api.resetDemoData(),
        "Учебные данные восстановлены.",
        { afterSuccess: resetForm },
      );
    },

    destroy() {
      loadController?.abort();
      loadController = null;
      loadSequence += 1; // всё, что ещё придёт, станет устаревшим
    },
  };
}
