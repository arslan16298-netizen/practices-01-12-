export class ApiError extends Error {
  constructor(message, {
    kind,
    status = null,
    code = null,
    details = null,
    url = null,
    cause,
  } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.details = details;
    this.url = url;
  }
}

// Проверяет baseUrl и возвращает объект URL.
// Допускаются только абсолютные http/https адреса без query и hash.
function parseBaseUrl(baseUrl) {
  if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
    throw new TypeError("baseUrl должен быть непустой строкой.");
  }

  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    // Относительный адрес вроде "/api" сюда и попадает.
    throw new TypeError(`baseUrl должен быть абсолютным адресом: ${baseUrl}`);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TypeError(`baseUrl должен использовать http или https: ${baseUrl}`);
  }
  if (url.search !== "" || url.hash !== "") {
    throw new TypeError("baseUrl не должен содержать query или hash.");
  }
  return url;
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Соединяет абсолютный baseUrl, путь и непустые query-параметры.
// Перенесено из ПР5 без изменений.
export function buildUrl(baseUrl, path, query = {}) {
  const base = parseBaseUrl(baseUrl);

  if (typeof path !== "string" || path.trim() === "") {
    throw new TypeError("path должен быть непустой строкой.");
  }
  if (!isPlainObject(query)) {
    throw new TypeError("query должен быть обычным объектом.");
  }

  // Убираю лишние "/" на стыке, чтобы не получилось /api//tasks.
  const basePath = base.pathname.replace(/\/+$/, "");
  const relativePath = path.trim().replace(/^\/+/, "");
  if (relativePath === "" || /^[a-z][a-z0-9+.-]*:/i.test(relativePath)) {
    throw new TypeError(`path должен быть относительным путём: ${path}`);
  }

  const url = new URL(base.href);
  url.pathname = `${basePath}/${relativePath}`;

  // Объект query только читается. false и 0 сохраняются,
  // пропускаются только undefined, null и пустая строка.
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(name, String(value));
  }

  return url.href;
}

function validateTimeout(value, name = "timeoutMs") {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`${name} должен быть положительным целым числом миллисекунд.`);
  }
}

function isJsonContentType(contentType) {
  // application/json или application/что-то+json, параметры charset допускаются.
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

// Пробует прочитать тело ошибки. Если JSON нет или он сломан, возвращает null,
// чтобы ошибка всё равно осталась видом http со своим статусом.
async function readErrorPayload(response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!isJsonContentType(contentType)) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

const ALLOWED_METHODS = new Set(["GET", "POST", "PATCH", "DELETE"]);

// requestJson(path, { method, query, body, signal, timeoutMs } = {})
// поддерживает GET, POST, PATCH и DELETE; ответ 204 преобразуется в null.
// Решение ПР5 расширено параметрами method и body.
export function createApiClient({
  baseUrl,
  fetchFn = globalThis.fetch,
  timeoutMs = 3000,
} = {}) {
  const base = parseBaseUrl(baseUrl);
  if (typeof fetchFn !== "function") {
    throw new TypeError("fetchFn должен быть функцией.");
  }
  validateTimeout(timeoutMs);
  const defaultTimeoutMs = timeoutMs;
  const normalizedBaseUrl = base.href;

  async function requestJson(path, {
    method = "GET",
    query = {},
    body,
    signal,
    timeoutMs: requestTimeoutMs = defaultTimeoutMs,
  } = {}) {
    // Метод проверяется до запроса: "patch" допустим, "PUT" нет.
    if (typeof method !== "string" || !ALLOWED_METHODS.has(method.toUpperCase())) {
      throw new TypeError(`Неподдерживаемый HTTP-метод: ${method}.`);
    }
    const httpMethod = method.toUpperCase();
    if (httpMethod === "GET" && body !== undefined) {
      throw new TypeError("У GET-запроса не может быть тела.");
    }

    const url = buildUrl(normalizedBaseUrl, path, query);
    validateTimeout(requestTimeoutMs);
    if (signal !== undefined && !(signal instanceof AbortSignal)) {
      throw new TypeError("signal должен быть AbortSignal.");
    }

    // Content-Type добавляется только когда тело есть.
    const headers = { Accept: "application/json" };
    const init = { method: httpMethod, headers };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }

    const timeoutSignal = AbortSignal.timeout(requestTimeoutMs);
    init.signal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

    // Отдельный try только для получения Response (как в ПР5).
    let response;
    try {
      response = await fetchFn(url, init);
    } catch (error) {
      if (signal?.aborted) {
        throw new ApiError("Запрос отменён вызывающим кодом.", { kind: "aborted", url, cause: error });
      }
      if (timeoutSignal.aborted) {
        throw new ApiError(`Превышено время ожидания ответа: ${requestTimeoutMs} мс.`, {
          kind: "timeout",
          url,
          cause: error,
        });
      }
      throw new ApiError("Не удалось получить ответ сервера (сетевая ошибка).", {
        kind: "network",
        url,
        cause: error,
      });
    }

    if (!(response instanceof Response)) {
      throw new ApiError("fetchFn вернул значение, которое не является Response.", {
        kind: "invalid-response",
        url,
      });
    }

    // Сначала HTTP-ошибка, потом формат успешного ответа.
    if (!response.ok) {
      const payload = await readErrorPayload(response);
      const apiError = payload && typeof payload === "object" ? payload.error : null;
      const message = typeof apiError?.message === "string" && apiError.message !== ""
        ? apiError.message
        : `Сервер вернул HTTP ${response.status}.`;
      throw new ApiError(message, {
        kind: "http",
        status: response.status,
        code: typeof apiError?.code === "string" ? apiError.code : null,
        details: apiError?.details ?? null,
        url,
      });
    }

    // 204 No Content: тела нет, json() не вызываю.
    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!isJsonContentType(contentType)) {
      throw new ApiError(`Ожидался JSON, получен Content-Type: ${contentType || "(нет)"}.`, {
        kind: "invalid-response",
        url,
      });
    }

    try {
      return await response.json();
    } catch (error) {
      if (signal?.aborted || timeoutSignal.aborted) {
        const kind = signal?.aborted ? "aborted" : "timeout";
        throw new ApiError(
          kind === "aborted" ? "Запрос отменён вызывающим кодом." : "Превышено время чтения ответа.",
          { kind, url, cause: error },
        );
      }
      throw new ApiError("Сервер вернул повреждённый JSON.", {
        kind: "invalid-response",
        url,
        cause: error,
      });
    }
  }

  return { requestJson };
}
