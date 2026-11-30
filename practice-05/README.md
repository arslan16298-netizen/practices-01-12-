# Практическая работа № 5. Асинхронные операции и получение данных с сервера

## Данные работы

| Поле | Значение |
|---|---|
| Имя | Ахметгалиев Арслан Альбертович |
| Группа | ЭФБО-17-25 |
| Вариант из ПР2–ПР4 | 2 (номер в журнале N = 2) |
| Node.js | v22.23.4 |
| npm | 10.9.9 |
| Операционная система | Ubuntu 24.04.5 LTS, Linux x64 |

Методичка рассчитана на Node.js 24, у меня v22.23.4. Всё, что нужно в работе (`fetch`, `Response`, `URL`, `AbortSignal.timeout`, `AbortSignal.any`), в Node 22 уже есть, поэтому на результат версия не повлияла. Все выводы ниже получены моими запусками.

## Запуск

Рабочая папка: `practice-05`. `npm install` не нужен.

```bash
npm test             # check:api + check:client + check:integration
npm run check:own    # мои проверки и дополнительное задание
```

Ручной сценарий в двух терминалах:

```bash
# терминал 1
npm start
# терминал 2
npm run example:fetch
npm run client
```

Адрес API: `http://127.0.0.1:5505/api`, порт стандартный, `API_URL` не менял.

Мои вспомогательные команды (добавлены в `package.json`):

| Команда | Что делает |
|---|---|
| `npm run example:order-own` | эксперимент с очередями, мой вариант с меткой G |
| `npm run example:http` | задание 3: статус, `ok`, `Content-Type` и форма тела для шести запросов |
| `npm run example:timing` | задание 7: последовательно против `Promise.all` |
| `node examples/error-kinds.js` | таблица видов ошибок `ApiError` |
| `npm run check:own` | 12 собственных проверок |

## Исходная диагностика (задание 1)

Сразу после копирования заготовки:

- `npm run check:api`: «Итог API: успешно 18, ошибок 0.» Сервер готовый, он работает без моего кода.
- `npm run check:client`: «Итог клиента: успешно 0, ошибок 26.» Все 26 проверок падают с `Error: Не реализовано: buildUrl` / `createApiClient` / `createTaskApi`, то есть из-за TODO.

Команды `package.json`: `start` запускает API, `client` выполняет `src/main.js`, `example:order` и `example:fetch` запускают примеры, `check:api`, `check:client`, `check:integration` запускают три набора проверок, `test` выполняет их по очереди через `&&`.

## Эксперимент с очередями выполнения (задание 2)

| Этап | Порядок меток | Объяснение |
|---|---|---|
| Прогноз до запуска | A, B, C, D, E, F | A, B, C синхронные. B печатается сразу, потому что тело async-функции до первого `await` выполняется синхронно. D и E это микрозадачи, D поставлена в очередь раньше (`then` вызван до `demonstrateAwait()`). F это таймер, он идёт после всех микрозадач. |
| Фактический результат | A, B, C, D, E, F | Совпало с прогнозом. |

Фактический вывод `npm run example:order`:

```text
A: синхронный код
B: начало async-функции
C: конец синхронного кода
D: обработчик Promise
E: продолжение после await
F: задача таймера
```

- Синхронный код: A, B, C.
- Микрозадачи: D (обработчик `then`) и E (продолжение после `await null`). Порядок D, E определяется порядком постановки в очередь.
- `setTimeout(..., 0)` не выполняется сразу: 0 это минимальная задержка, а сам обработчик попадает в очередь задач. Задача берётся только после того, как стек пуст и очередь микрозадач разобрана.
- Если удалить обработчик D, порядок остальных не изменится: A, B, C, E, F.

**Мой вариант** (`examples/event-loop-own.js`): после вызова `demonstrateAwait()` добавил ещё один `Promise.resolve().then(...)` с меткой G.

Прогноз: A, B, C, D, E, G, F. Микрозадача G поставлена в очередь после E, потому что `await null` внутри функции выполнился раньше, чем строка с G. Таймер всё равно последний.

Факт:

```text
A: синхронный код
B: начало async-функции
C: конец синхронного кода
D: обработчик Promise
E: продолжение после await
G: мой обработчик Promise
F: задача таймера
```

Совпало.

## Наблюдение за HTTP-ответом (задание 3)

`npm run example:fetch` при запущенном API:

```text
status: 200
ok: true
content-type: application/json; charset=utf-8
ids: [ 4, 13, 34 ]
meta: {
  total: 3,
  filters: { completed: false, priority: 'high', categoryId: null, q: '' }
}
```

| Свойство | Фактическое значение | Что означает |
|---|---|---|
| URL запроса | `http://127.0.0.1:5505/api/tasks?completed=false&priority=high` | два фильтра в query |
| Метод | `GET` | по умолчанию у `fetch` |
| Статус | `200` | запрос обработан |
| `response.ok` | `true` | статус в диапазоне 200–299 |
| `Content-Type` | `application/json; charset=utf-8` | тело можно разбирать как JSON |
| id полученных задач | `[4, 13, 34]` | незавершённые задачи высокого приоритета |
| `meta.filters` | `{ completed: false, priority: 'high', categoryId: null, q: '' }` | сервер вернул, какие фильтры он понял; неуказанные пришли как `null` и `''` |

Шесть запросов из задания я выполнил скриптом `examples/http-observe.js` (обычный `fetch` без моего клиента, чтобы видеть «сырой» ответ):

```text
GET /api/health
  status=200 ok=true content-type=application/json; charset=utf-8
  тело: { data: { status } }
  data: {"status":"ok"}
GET /api/tasks
  status=200 ok=true content-type=application/json; charset=utf-8
  тело: { data: array(12), meta: { total, filters } }
  ids: [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34]
GET /api/tasks?completed=false&priority=high
  status=200 ok=true content-type=application/json; charset=utf-8
  тело: { data: array(3), meta: { total, filters } }
  ids: [4, 13, 34]
GET /api/tasks/25
  status=200 ok=true content-type=application/json; charset=utf-8
  тело: { data: { id, title, completed, priority, categoryId } }
  data: {"id":25,"title":"Исправить обработку ошибок","completed":true,"priority":"high","categoryId":2}
GET /api/tasks/999
  status=404 ok=false content-type=application/json; charset=utf-8
  тело: { error: { code, message, details } }
  error: {"code":"TASK_NOT_FOUND","message":"Задача с id 999 не найдена.","details":{"id":999}}
GET /api/categories
  status=200 ok=true content-type=application/json; charset=utf-8
  тело: { data: array(3), meta: { total } }
  ids: [1, 2, 3]
```

| Запрос | Статус | `ok` | Тело |
|---|---:|---|---|
| `/api/health` | 200 | true | `{ data: { status: "ok" } }` |
| `/api/tasks` | 200 | true | `data` массив из 12, `meta { total, filters }` |
| `/api/tasks?completed=false&priority=high` | 200 | true | `data` из 3: `[4, 13, 34]` |
| `/api/tasks/25` | 200 | true | `data` один объект задачи |
| `/api/tasks/999` | 404 | **false** | `error { code, message, details }` |
| `/api/categories` | 200 | true | `data` из 3, `meta { total }` |

Во всех случаях `Content-Type: application/json; charset=utf-8`. Главное наблюдение: для `999` промис `fetch` **не отклонился**, ответ пришёл, но `ok = false`. Поэтому статус надо проверять самому.

## Организация кода

| Файл | Ответственность |
|---|---|
| `api/server.mjs` | готовый учебный API (не менял): маршруты, фильтры, ошибки, CORS, отладочные маршруты |
| `src/api-client.js` | транспорт: `buildUrl`, `createApiClient().requestJson`, тайм-аут, отмена, проверка `Response`, статуса, `Content-Type`, JSON, класс `ApiError` |
| `src/task-api.js` | предметная часть: маршруты `/tasks`, `/tasks/:id`, `/categories`, проверка фильтров до запроса и схемы после, `loadInitialData` |
| `src/variant.js` | только данные варианта: `variantNumber = 2`, `variantFilters = { completed: true }` |
| `src/main.js` | консольный сценарий. Добавил одну строку: печать URL запроса через `buildUrl` |
| `src/load-settled.js` | дополнительное задание А (`Promise.allSettled`) |
| `checks/own.checks.js` | мои проверки |

- **Почему `fetchFn` передаётся аргументом.** Тогда в модульных проверках вместо сети подставляется своя функция: она возвращает заранее подготовленный `Response`, бросает ошибку или «зависает». 26 проверок клиента работают без сервера.
- **Почему HTTP-ошибки проверяются отдельно от сетевых.** В `try` завёрнут только вызов `fetchFn`. Если бы туда попала и проверка `response.ok`, то `ApiError` вида `http` ушёл бы в тот же `catch` и превратился бы в `network`. Я проверил это специально (раздел «Отладка»).
- **Почему JSON после разбора ещё раз проверяется.** Корректный JSON не значит правильные данные: `{"data":"не массив"}` разбирается без ошибок, но списком задач не является. Поэтому `task-api.js` проверяет каждую задачу, уникальность id и `meta.total`.

## Реализация общего клиента (задания 4–5)

| Требование | Как реализовано | Проверка |
|---|---|---|
| Нормализация `baseUrl` | `new URL(baseUrl)`. Отказ (`TypeError`) для относительного адреса, схемы не `http/https`, наличия query или hash. Конечные `/` в пути базы и начальные `/` в `path` срезаются, между ними ставится ровно один `/`. | client 01, 04 |
| Кодирование query | `url.searchParams.set(name, String(value))`. Пропускаются только `undefined`, `null`, `""`, а `false` и `0` остаются. Объект `query` только читается. | client 02, 03; own 1 |
| Заголовок `Accept` | `headers: { Accept: "application/json" }`, метод `GET` | client 05 |
| Проверка `response.ok` | сразу после получения `Response`, **вне** `try` вокруг `fetch`. Поля `code`, `message`, `details` берутся из `payload.error`, если тело JSON. Иначе сообщение `Сервер вернул HTTP 502.` | client 08, 09, 16 |
| Проверка `Content-Type` | для успешного ответа, кроме `204`: допускается `application/json` и `*+json`, параметр `charset` отбрасывается | client 10 |
| Разбор JSON | `await response.json()` в своём `try`, `SyntaxError` сохраняется в `cause` | client 11 |
| `204` | возвращается `null` без чтения тела | client 07 |
| Ограничение времени | `AbortSignal.timeout(timeoutMs)`. `timeoutMs` запроса важнее значения клиента, должен быть положительным целым | client 14; own 5 |
| Внешняя отмена | `AbortSignal.any([signal, timeoutSignal])`. В `catch` сначала проверяю `signal.aborted` (значит `aborted`), потом `timeoutSignal.aborted` (значит `timeout`), иначе `network` | client 15; own 4 |
| Не `Response` | `instanceof Response`, иначе `invalid-response` | client 12 |

## Классификация ошибок

Фактические поля получены скриптом `examples/error-kinds.js` при запущенном API (для «не запущен API» используется порт 5599, на котором ничего нет):

```text
Задача 999: {"kind":"http","status":404,"code":"TASK_NOT_FOUND","details":{"id":999}} message="Задача с id 999 не найдена."
completed=yes: {"kind":"http","status":400,"code":"INVALID_QUERY","details":null} message="completed должен быть true или false."
/debug/error: {"kind":"http","status":503,"code":"SERVICE_UNAVAILABLE","details":null} message="Учебная имитация временной недоступности сервиса."
/debug/invalid-json: {"kind":"invalid-response","status":null,"code":null,"details":null} message="Сервер вернул повреждённый JSON." cause=SyntaxError
/debug/text: {"kind":"invalid-response","status":null,"code":null,"details":null} message="Ожидался JSON, получен Content-Type: text/plain; charset=utf-8."
Не запущен API (порт 5599): {"kind":"network","status":null,"code":null,"details":null} message="Не удалось получить ответ сервера (сетевая ошибка)." cause=TypeError
Задержка 150 при тайм-ауте 20: {"kind":"timeout","status":null,"code":null,"details":null} message="Превышено время ожидания ответа: 20 мс." cause=TimeoutError
AbortController.abort(): {"kind":"aborted","status":null,"code":null,"details":null} message="Запрос отменён вызывающим кодом." cause=AbortError
```

| Сценарий | Ожидаемый `kind` | Фактические поля `ApiError` | Итог |
|---|---|---|---|
| Задача `999` | `http` | `status 404`, `code TASK_NOT_FOUND`, `details { id: 999 }` | совпало |
| `completed=yes` | `http` | `status 400`, `code INVALID_QUERY` | совпало |
| `/debug/error` | `http` | `status 503`, `code SERVICE_UNAVAILABLE` | совпало |
| `/debug/invalid-json` | `invalid-response` | `status null`, `cause SyntaxError` | совпало |
| `/debug/text` | `invalid-response` | `Content-Type: text/plain; charset=utf-8` в сообщении | совпало |
| Не запущен API | `network` | `cause TypeError` (`fetch failed`) | совпало |
| Задержка больше тайм-аута | `timeout` | `cause TimeoutError` | совпало |
| Явный `AbortController.abort()` | `aborted` | `cause AbortError` | совпало |

## Доменный модуль задач (задания 6–7)

| Вызов | Результат |
|---|---|
| `getTasks()` | 12 задач, id `[1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34]` |
| `getTasks({ completed: false, priority: "high" })` | 3 задачи, id `[4, 13, 34]` |
| `getTaskById(25)` | `{"id":25,"title":"Исправить обработку ошибок","completed":true,"priority":"high","categoryId":2}` |
| `getCategories()` | 1 «Учёба», 2 «Проект», 3 «Организация» |
| `loadInitialData({ completed: true })` | объект с ключами `tasks` (id `[1, 10, 16, 25, 31]`), `categories` (3), `meta` (`total 5`) |

Правила:

- **Фильтры до запроса** (иначе `TypeError`, запрос не отправляется): только `completed` (boolean), `priority` (`low`/`medium`/`high`), `categoryId` (положительное безопасное целое), `q` (строка, после `trim` не длиннее 100; пустая строка не передаётся). Неизвестный ключ, `null` или массив вместо объекта приводят к отказу. `false` остаётся логическим значением, строкой его делает `URLSearchParams`.
- **Задача:** готовая функция `isTask`, то есть id и `categoryId` положительные целые, `title` 1–100 после `trim`, `completed` boolean, `priority` из трёх значений.
- **Категория:** `isCategory`, то есть id положительное целое, `name` 1–100.
- **Коллекция:** `data` массив, каждый элемент проходит схему, id не повторяются (`Set`), `meta.total === data.length`. Любое нарушение даёт `ApiError` с `kind: "invalid-response"`.
- **`loadInitialData`:** `getTasks(filters)` и `getCategories()` вызываются до `await`, затем `Promise.all`. Проверка client 25 подтверждает, что оба запроса начаты до ответа первого.

## Последовательная и параллельная загрузка

Временный эксперимент `examples/timing.js`: два запроса `/debug/delay?ms=300`, перед замерами один запрос `/health` для прогрева соединения.

```text
Запуск 1: последовательно 618.3 мс; Promise.all 308.7 мс
Запуск 2: последовательно 606.1 мс; Promise.all 304.5 мс
Запуск 3: последовательно 606.2 мс; Promise.all 304.5 мс
```

| Сценарий | Запуск 1, мс | Запуск 2, мс | Запуск 3, мс | Наблюдение |
|---|---:|---:|---:|---|
| Два последовательных `await` | 618.3 | 606.1 | 606.2 | примерно сумма двух задержек (300 + 300) |
| `Promise.all` | 308.7 | 304.5 | 304.5 | примерно одна задержка |

Причина: во втором случае оба запроса начаты до ожидания, и сервер «ждёт» их одновременно. Это работает только для **независимых** запросов. Если второй запрос зависит от первого (например, нужен `categoryId` из задачи), ждать приходится по очереди. Цифры зависят от компьютера, утверждаю только соотношение «около суммы» и «около максимума».

## Общий контрольный сценарий (задание 9)

Вывод `npm run client` до указания варианта (`variantNumber = null` в заготовке):

```text
Общий контрольный запрос
URL запроса задач: http://127.0.0.1:5505/api/tasks?completed=false&priority=high
Фильтры: { completed: false, priority: 'high', categoryId: null, q: '' }
Получено задач: 3; время: 72.3 мс
┌─────────┬────┬────────────────────────────────┬───────────┬──────────┬──────────┐
│ (index) │ id │ title                          │ completed │ priority │ category │
├─────────┼────┼────────────────────────────────┼───────────┼──────────┼──────────┤
│ 0       │ 4  │ 'Подготовить модель задач'     │ false     │ 'high'   │ 'Проект' │
│ 1       │ 13 │ 'Разобрать Promise'            │ false     │ 'high'   │ 'Учёба'  │
│ 2       │ 34 │ 'Провести рефакторинг клиента' │ false     │ 'high'   │ 'Проект' │
└─────────┴────┴────────────────────────────────┴───────────┴──────────┴──────────┘
Контрольная ошибка 404: Тип: http · Задача с id 999 не найдена. · HTTP 404 · Код API: TASK_NOT_FOUND
```

После остановки API (`Ctrl+C`) повторный `npm run client`:

```text
Тип: network · Не удалось получить ответ сервера (сетевая ошибка).
Проверяемый адрес API: http://127.0.0.1:5505/api
exit=1
```

Код выхода 1. После повторного `npm start` клиент снова получил данные (первые строки вывода):

```text
Индивидуальный вариант 2
URL запроса задач: http://127.0.0.1:5505/api/tasks?completed=true
Фильтры: { completed: true, priority: null, categoryId: null, q: '' }
Получено задач: 5; время: 75.8 мс
```

| Шаг | Действие | Ожидаемый результат | Фактический результат | Итог |
|---:|---|---|---|---|
| 1 | Запустить API и проверить `/health` | `200`, JSON со статусом `ok` | `200`, `{"status":"ok"}` | OK |
| 2 | Получить все задачи | 12 задач | 12 | OK |
| 3 | Отобрать незавершённые задачи высокого приоритета | id `[4, 13, 34]` | `[4, 13, 34]` | OK |
| 4 | Параллельно получить задачи и категории | обе части доступны | в таблице есть названия категорий «Проект», «Учёба» | OK |
| 5 | Запросить задачу `999` | `ApiError`, `http`, `404` | `Тип: http · ... · HTTP 404 · Код API: TASK_NOT_FOUND` | OK |
| 6 | Остановить API и повторить | `ApiError`, `network` | `Тип: network`, код выхода 1 | OK |
| 7 | Запустить API повторно | данные снова приходят | получено 5 задач (уже с вариантом 2) | OK |

## Индивидуальный вариант

`src/variant.js`:

```js
export const variantNumber = 2;
export const variantFilters = { completed: true };
```

Вывод `npm run client`:

```text
Индивидуальный вариант 2
URL запроса задач: http://127.0.0.1:5505/api/tasks?completed=true
Фильтры: { completed: true, priority: null, categoryId: null, q: '' }
Получено задач: 5; время: 71.3 мс
┌─────────┬────┬──────────────────────────────┬───────────┬──────────┬───────────────┐
│ (index) │ id │ title                        │ completed │ priority │ category      │
├─────────┼────┼──────────────────────────────┼───────────┼──────────┼───────────────┤
│ 0       │ 1  │ 'Изучить функции'            │ true      │ 'medium' │ 'Учёба'       │
│ 1       │ 10 │ 'Оформить README'            │ true      │ 'medium' │ 'Организация' │
│ 2       │ 16 │ 'Проверить учебный API'      │ true      │ 'high'   │ 'Проект'      │
│ 3       │ 25 │ 'Исправить обработку ошибок' │ true      │ 'high'   │ 'Проект'      │
│ 4       │ 31 │ 'Сверить отчёт'              │ true      │ 'low'    │ 'Организация' │
└─────────┴────┴──────────────────────────────┴───────────┴──────────┴───────────────┘
Контрольная ошибка 404: Тип: http · Задача с id 999 не найдена. · HTTP 404 · Код API: TASK_NOT_FOUND
```

| Поле | Значение |
|---|---|
| Номер варианта | 2 |
| Переданные фильтры | `{ completed: true }` |
| URL запроса | `http://127.0.0.1:5505/api/tasks?completed=true` |
| Полученные id | `[1, 10, 16, 25, 31]` |
| `meta.total` | 5 |
| Соответствие ожидаемому результату | совпадает с таблицей методички (`[1, 10, 16, 25, 31]`, total 5) |

Фильтр один: `completed: true` означает «только выполненные задачи». Логическое `true` превращается в строку `"true"` в URL средствами `URLSearchParams`. Сервер вернул остальные фильтры как `null`/`''`, то есть они не применялись. Код не ветвится по номеру варианта, меняется только объект в `variant.js`. Для этой комбинации есть моя проверка own 7.

## Протокол проверки API

`npm run check:api`:

```text
OK: 01. health возвращает состояние API и обязательные заголовки
OK: 02. список задач сохраняет контрольный порядок
OK: 03. completed=false отбирает невыполненные задачи
OK: 04. несколько фильтров применяются совместно
OK: 05. q выполняет регистронезависимый поиск по названию
OK: 06. пустой q не отбирает задачи
OK: 07. неверное значение completed даёт JSON-ошибку 400
OK: 08. неизвестный и повторяющийся параметры отклоняются
OK: 09. задача запрашивается по положительному id
OK: 10. отсутствующая задача даёт структурированную ошибку 404
OK: 11. неверный формат id даёт ошибку 400
OK: 12. API возвращает категории
OK: 13. категория запрашивается по id, отсутствие даёт 404
OK: 14. HEAD возвращает заголовки без тела
OK: 15. OPTIONS сообщает правила CORS
OK: 16. неподдерживаемый метод даёт 405 и Allow
OK: 17. неизвестный маршрут даёт ошибку 404
OK: 18. отладочные маршруты воспроизводят 503, не-JSON и задержку
Итог API: успешно 18, ошибок 0.
```

## Протокол модульных проверок клиента

`npm run check:client`:

```text
OK: 01. buildUrl соединяет baseUrl и путь без двойного слеша
OK: 02. buildUrl кодирует параметры и сохраняет false и 0
OK: 03. buildUrl не изменяет входной объект query
OK: 04. createApiClient проверяет конфигурацию
OK: 05. requestJson выполняет GET с Accept и signal
OK: 06. requestJson возвращает разобранный JSON успешного ответа
OK: 07. успешный ответ 204 преобразуется в null
OK: 08. JSON-ошибка 404 преобразуется в ApiError с полями контракта
OK: 09. HTTP-ошибка без JSON сохраняет приоритет статуса
OK: 10. успешный ответ с неверным Content-Type отклоняется
OK: 11. повреждённый JSON успешного ответа отклоняется
OK: 12. значение вместо Response отклоняется как неверный ответ
OK: 13. сетевая ошибка преобразуется и сохраняется как cause
OK: 14. превышение времени запроса имеет kind timeout
OK: 15. внешний AbortSignal отличает отмену от тайм-аута
OK: 16. ApiError от обработки ответа не маскируется как network
OK: 17. createTaskApi требует requestJson
OK: 18. getTasks нормализует допустимые фильтры
OK: 19. getTasks отклоняет неверные и неизвестные фильтры до запроса
OK: 20. getTaskById проверяет id и путь
OK: 21. getCategories возвращает проверенный массив
OK: 22. ответы задач проверяются по схеме
OK: 23. коллекция задач отклоняет повторяющиеся id и неверный meta.total
OK: 24. одиночная задача и категории проверяются по схеме
OK: 25. loadInitialData начинает два независимых запроса параллельно
OK: 26. loadInitialData передаёт отказ одного из запросов вызывающему коду
Итог клиента: успешно 26, ошибок 0.
```

## Протокол интеграционных проверок

`npm run check:integration`:

```text
OK: 01. клиент получает полный список от реального API
OK: 02. логические false и несколько фильтров доходят до API
OK: 03. строка поиска кодируется и обрабатывается
OK: 04. клиент получает одну задачу
OK: 05. клиент получает категории
OK: 06. параллельная начальная загрузка собирает общий результат
OK: 07. ошибка 404 сохраняет код и детали API
OK: 08. ошибка запроса 400 не считается сетевой
OK: 09. ошибка сервера 503 сохраняет вид http
OK: 10. повреждённый JSON определяется как invalid-response
OK: 11. неожиданный Content-Type определяется как invalid-response
OK: 12. медленный ответ прерывается по тайм-ауту
OK: 13. внешний AbortController отменяет реальный запрос
Итог интеграции: успешно 13, ошибок 0.
```

## Собственные проверки

Файл `checks/own.checks.js`, команда `npm run check:own`. Сервер запускается внутри проверки на свободном порту, отдельный `npm start` не нужен.

| № | Исходное состояние и действие | Ожидаемый результат | Фактический результат | Итог |
|---:|---|---|---|---|
| 1 | Query: `{ completed: true, q: "учебный API & отчёт" }` в `buildUrl`; затем `getTasks({ completed: true, q: "  учебный API  " })` | пробел закодирован, `&` внутри значения не создаёт новый параметр; от API только id 16, `q` обрезан | `[16]`, `meta.filters.q = "учебный API"` | OK |
| 2 | HTTP: `/categories/999` | `http`, `404`, `CATEGORY_NOT_FOUND` | совпало | OK |
| 3 | HTTP: повтор параметра `priority` и `categoryId: "abc"` | `400 INVALID_QUERY`, вид `http` | совпало | OK |
| 4 | Отмена: сигнал отменён **до** вызова `requestJson` | `aborted`, а не `timeout` и не `network` | `aborted`, `fetch` вызван один раз и сразу отклонён | OK |
| 5 | Тайм-аут: клиент с `timeoutMs: 20`, затем тот же запрос с `timeoutMs: 400` | первый `timeout`, второй успешен | `timeout`, затем `{ data: { delayedMs: 150 } }` | OK |
| 6 | Схема: две категории с id 1 | `invalid-response` | совпало | OK |
| 7 | Вариант 2: `completed: true` | URL `...?completed=true`, id `[1, 10, 16, 25, 31]`, все выполнены | совпало | OK |
| 8–12 | Дополнительное задание (ниже) | | | OK |

Протокол:

```text
OK: 1. Своя комбинация query: completed=true и q с пробелом, & и кириллицей
OK: 2. Категория 999: http 404 CATEGORY_NOT_FOUND, а не network
OK: 3. Повтор параметра (?priority=high&priority=low) даёт 400 INVALID_QUERY
OK: 4. Сигнал отменён ещё до вызова: fetch сразу отклоняется, kind aborted
OK: 5. timeoutMs запроса важнее значения клиента: 400 мс хватает на задержку 150
OK: 6. Схема: повторяющиеся id категорий дают invalid-response
OK: 7. Вариант 2: completed=true даёт [1, 10, 16, 25, 31], все задачи выполнены
OK: 8. allSettled: оба запроса успешны (реальный API)
OK: 9. allSettled: задачи упали, категории сохранены
OK: 10. allSettled: категории упали, задачи сохранены
OK: 11. allSettled: оба упали, функция всё равно не бросает исключение
OK: 12. Основной loadInitialData по-прежнему отклоняется целиком
Итог собственных проверок: успешно 12, ошибок 0.
```

## Отладка

Где ставить точки останова в `src/api-client.js`:

| Место | Строка |
|---|---:|
| до `fetch` | 143 (`response = await fetchFn(...)`) |
| в обработчике сетевой ошибки | 148 (`catch (error)`) |
| после получения `Response`, проверка статуса | 179 (`if (!response.ok)`) |
| перед `response.json()` | 210 |

Значения на этих точках я снял через свою обёртку `fetchFn`, которая печатает URL, статус и тело (тело читается через `response.clone()`, чтобы основной `Response` остался непрочитанным):

```text
--- успешный: /tasks/25
до fetch: url = http://127.0.0.1:5505/api/tasks/25
после Response: status = 200 ok = true content-type = application/json; charset=utf-8
тело перед json(): {"data":{"id":25,"title":"Исправить обработку ошибок","completed":true,"priority":"high","categoryId":2}}
payload: {"data":{"id":25,"title":"Исправить обработку ошибок","completed":true,"priority":"high","categoryId":2}}
--- ошибочный: /tasks/999
до fetch: url = http://127.0.0.1:5505/api/tasks/999
после Response: status = 404 ok = false content-type = application/json; charset=utf-8
тело перед json(): {"error":{"code":"TASK_NOT_FOUND","message":"Задача с id 999 не найдена.","details":{"id":999}}}
ApiError: {"kind":"http","status":404,"code":"TASK_NOT_FOUND","details":{"id":999},"url":"http://127.0.0.1:5505/api/tasks/999","message":"Задача с id 999 не найдена."}
```

**Проверка частых ошибок.** Я специально вносил ошибку во временную копию и запускал `check:client`, потом возвращал файл.

1. `if (!value) continue;` вместо проверки `undefined/null/""` («Ошибка 5» методички):

```text
FAIL: 02. buildUrl кодирует параметры и сохраняет false и 0
FAIL: 05. requestJson выполняет GET с Accept и signal
Итог клиента: успешно 24, ошибок 2.
```

`completed=false` пропадает из URL, это ловят проверки 02 и 05.

2. Проверка `response.ok` внутри `try` вокруг `fetch` («Ошибка 3»):

```text
FAIL: 08. JSON-ошибка 404 преобразуется в ApiError с полями контракта
FAIL: 09. HTTP-ошибка без JSON сохраняет приоритет статуса
FAIL: 16. ApiError от обработки ответа не маскируется как network
Итог клиента: успешно 23, ошибок 3.
```

HTTP-ошибка 404/503 перехватывается общим `catch` и становится `network`.

После возврата файла снова «успешно 26, ошибок 0».

## Дополнительное задание

Выбран **вариант А: частичный результат через `Promise.allSettled`**, файл `src/load-settled.js`.

Контракт `loadInitialDataSettled(api, filters)`: функция никогда не отклоняется из-за ошибки запроса и возвращает:

```js
{
  tasks:      { ok: true, value: task[], meta } | { ok: false, error },
  categories: { ok: true, value: category[] }  | { ok: false, error },
  complete:   boolean   // true, только если обе части получены
}
// error = { kind, status, code, message }
```

Оба запроса стартуют сразу. `Promise.allSettled` ждёт оба, даже если один упал. Основной `loadInitialData` не менялся и по-прежнему отклоняется целиком (проверка 12).

| № | Сценарий | Результат |
|---:|---|---|
| 8 | оба успешны (реальный API, `completed: true`) | `complete: true`, задачи `[1, 10, 16, 25, 31]`, 3 категории |
| 9 | задачи `http 503`, категории успешно | категории сохранены, у задач `error.kind = http`, `status 503` |
| 10 | категории `network`, задачи успешно | задачи сохранены, `categories.error.kind = network` |
| 11 | оба с ошибкой | функция не бросает исключение, обе ошибки описаны |

## Вывод

Сделан клиент учебного API из двух слоёв: общий `api-client.js` (URL, `fetch`, тайм-аут, отмена, статус, `Content-Type`, JSON) и предметный `task-api.js` (маршруты, фильтры, схема данных, параллельная загрузка). Все наборы прошли: API 18/18, клиент 26/26, интеграция 13/13, мои проверки 12/12. Вариант 2 (`completed: true`) дал `[1, 10, 16, 25, 31]`, как в таблице.

Различия, которые я понял в работе:

- **Ожидание Promise.** Пока нет `await`, в переменной Promise, а не данные.
- **HTTP-ошибка.** Сервер ответил, но статус не 2xx. `fetch` при этом не отклоняется, поэтому проверяю `response.ok`.
- **Сетевая ошибка.** Ответа нет вообще (сервер выключен), `fetch` отклоняется с `TypeError`.
- **Неверный ответ.** Статус успешный, но тело не JSON, JSON сломан или не та структура.
- **Тайм-аут.** Сработал мой `AbortSignal.timeout`.
- **Отмена.** Вызывающий код сам вызвал `abort()`.

Порядок `catch` важен: сначала проверяется внешний сигнал, потом тайм-аут, а `network` остаётся «всем остальным».
