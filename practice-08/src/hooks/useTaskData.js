import { useCallback, useEffect, useRef, useState } from 'react';

const EMPTY_SNAPSHOT = { tasks: [], categories: [], meta: { total: 0 } };

function isAbortError(error) {
  return error?.kind === 'aborted' || error?.name === 'AbortError';
}

// Основное задание ПР8. Реализовать эффекты и операции по контракту методички.
// api передаётся зависимостью, поэтому хук проверяется без настоящей сети.
export function useTaskData({ api, filters }) {
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [pending, setPending] = useState(false);
  // Счётчик обновлений: refresh() и успешная мутация увеличивают его,
  // и эффект загрузки запускается снова с актуальными фильтрами.
  const [revision, setRevision] = useState(0);
  // Дополнительное задание: время последнего успешного получения снимка.
  const [updatedAt, setUpdatedAt] = useState(null);

  // Служебные значения, которые не нужно рисовать: useRef не вызывает рендер.
  const mountedRef = useRef(false);
  const mutationRef = useRef(null); // AbortController текущей мутации или null

  // Признак монтирования. В StrictMode setup → cleanup → setup,
  // поэтому true ставится в setup, а не один раз при объявлении.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Размонтирование отменяет текущую мутацию (это не откат на сервере).
      mutationRef.current?.abort();
    };
  }, []);

  // Примитивные значения фильтров: зависимость от объекта filters
  // запускала бы эффект при каждом новом объекте с теми же значениями.
  const { q, completed, priority, categoryId } = filters;

  useEffect(() => {
    let active = true;                       // актуален ли этот запуск эффекта
    const controller = new AbortController(); // свой контроллер на каждый запуск

    async function load() {
      setStatus('loading');
      setError(null); // старый снимок не трогаю: он показывается, пока идёт загрузка
      try {
        const next = await api.loadInitialData(
          { q, completed, priority, categoryId },
          { signal: controller.signal },
        );
        if (!active) return; // запоздавший успех старого запроса
        setSnapshot(next);
        setStatus('ready');
        setUpdatedAt(new Date());
      } catch (loadError) {
        // Проверка и в catch: старая ошибка не должна испортить свежий результат.
        if (!active || controller.signal.aborted || isAbortError(loadError)) return;
        setError(loadError);
        setStatus('error');
      }
    }

    void load();
    return () => {
      active = false;      // сначала помечаю запрос неактуальным,
      controller.abort();  // потом отменяю его
    };
  }, [api, q, completed, priority, categoryId, revision]);

  const refresh = useCallback(() => {
    setRevision(previous => previous + 1);
  }, []);

  // Общая схема всех изменений. Возвращает Promise<boolean>.
  const mutate = useCallback(async (operation) => {
    if (!mountedRef.current) return false;
    // Блокировка через ref ставится ДО первого await,
    // поэтому второй синхронный вызов сразу получает false.
    if (mutationRef.current) return false;
    const controller = new AbortController();
    mutationRef.current = controller;

    setPending(true);
    setMutationError(null);
    try {
      await operation(controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return false;
      // Запись подтверждена. Новый GET запустит эффект с текущими фильтрами.
      setRevision(previous => previous + 1);
      return true;
    } catch (operationError) {
      if (!mountedRef.current || controller.signal.aborted) return false;
      setMutationError(operationError);
      return false;
    } finally {
      // Освобождаю только свою блокировку, чужую не затираю.
      if (mutationRef.current === controller) {
        mutationRef.current = null;
        if (mountedRef.current) setPending(false);
      }
    }
  }, []);

  const saveTask = useCallback((id, value) => mutate(signal => (
    id === null
      ? api.createTask(value, { signal })
      : api.updateTask(id, value, { signal })
  )), [api, mutate]);

  const toggleTask = useCallback(task => mutate(signal => (
    api.setTaskCompleted(task.id, !task.completed, { signal })
  )), [api, mutate]);

  const deleteTask = useCallback(id => mutate(signal => api.deleteTask(id, { signal })), [api, mutate]);

  const resetData = useCallback(() => mutate(signal => api.resetDemoData({ signal })), [api, mutate]);

  return {
    snapshot, status, error, mutationError, pending, updatedAt,
    refresh, saveTask, toggleTask, deleteTask, resetData,
  };
}
