// Дополнительное задание 5: длительность последнего запроса через performance.now().
// withTiming оборачивает готовый клиент и возвращает объект с тем же requestJson,
// поэтому предметный API (task-api.js) не меняется.

export function withTiming(client, onRecord, now = () => performance.now()) {
  if (!client || typeof client.requestJson !== "function") {
    throw new TypeError("withTiming ожидает клиент с методом requestJson.");
  }
  if (typeof onRecord !== "function") {
    throw new TypeError("onRecord должен быть функцией.");
  }

  return {
    async requestJson(path, options = {}) {
      const method = (options.method ?? "GET").toUpperCase();
      const started = now();
      try {
        const result = await client.requestJson(path, options);
        onRecord({ method, path, ms: now() - started, outcome: "ok" });
        return result;
      } catch (error) {
        // Ошибку не глотаю: записываю время и пробрасываю дальше как есть.
        onRecord({ method, path, ms: now() - started, outcome: error?.kind ?? "error" });
        throw error;
      }
    },
  };
}

export function formatTiming({ method, path, ms, outcome }) {
  const result = outcome === "ok" ? "успешно" : `ошибка: ${outcome}`;
  return `Последний запрос: ${method} ${path} — ${ms.toFixed(0)} мс (${result})`;
}
