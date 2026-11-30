# Практическая работа № 9. Сервер на Express: маршруты чтения

## Данные работы

| Поле | Значение |
|---|---|
| Имя | Ахметгалиев Арслан Альбертович |
| Группа | ЭФБО-17-25 |
| Вариант | 2 (номер в журнале N = 2): `?completed=true`, отрицательный сценарий `completed=True` |
| Node.js / npm | v22.23.4 / 10.9.9 |
| Операционная система | Ubuntu 24.04.5 LTS, Linux x64 |

**Цель:** написать собственный HTTP API чтения задач на Express по контракту учебного API ПР5–ПР8: маршруты, фильтры, проверку параметров, ошибки 400/404/405.

**Результат:** реализованы `GET /api/health`, `/api/categories`, `/api/tasks` (4 фильтра через И), `/api/tasks/:id`, HEAD, ответ 405 с `Allow` для изменяющих методов и 404 для неизвестных путей. Модульные проверки 38/38 (настоящий прогон), HTTP-проверки 52/52 (прогон с подменой Express, см. ниже), мои 7/7.

## Установка и запуск

```bash
cd practice-09
npm ci                  # express 5.1.0 из package-lock.json
npm start               # http://127.0.0.1:5505/api
npm run dev             # то же, с перезапуском при изменении файлов
npm run check:unit      # 38 модульных
npm run check:api       # 52 HTTP
npm test                # все наборы в checks/*.test.js (в т. ч. мои)
```

Другой порт: `node src/server.js 5515` или `API_PORT=5515 npm start`.

> **Про мою среду.** В среде, где я выполнял работу, не было доступа к npm registry, и пакет `express` не установился.
>
> - `npm run check:unit` от Express не зависит, его результат (38/38) **настоящий**.
> - Для HTTP-проверок и ручных запросов я написал небольшую совместимую подмену Express (только то, что нужно этой работе: `Router`, параметры `:id`, HEAD через GET, middleware ошибок, `res.status/json/set`). Подмену подключал только в отдельной копии проекта, в репозиторий она не входит, а код работы импортирует настоящий `express`. Чтобы убедиться, что подмена не «пропускает всё», я прогнал на ней исходную заготовку (7 из 90, как и написано в методичке) и две испорченные версии (см. «Обнаруженный дефект»).
> - **У себя нужно выполнить `npm ci` и `npm test`** и заменить сводку в разделе «Автоматические проверки» настоящим выводом. Ручной протокол (`protocol-curl.txt`) тоже стоит повторить командами из раздела 8.2 методички.

## Распределение обязанностей

| Модуль | Отвечает за | Не делает |
|---|---|---|
| `validation.js` | `parsePositiveId(raw)`, `parseFilters(searchParams)` | не читает `req`, не пишет `res` |
| `task-service.js` | `selectTasks` (фильтры через И), `findTask` (по полю `id`) | не знает про HTTP |
| `store.js` (готовый) | своя копия данных на каждый `createApp()` | не формирует ответ |
| `routes.js` | связывает HTTP с логикой, формат `data`/`meta`, 400/404/405 | не хранит массивы |
| `app.js` (готовый) | заголовки, OPTIONS → 204, Router, 404, обработчик ошибок | не открывает порт |
| `server.js` (готовый) | порт и `listen` | |

Порядок в `app.js`: общие заголовки и OPTIONS → Router (сначала GET-маршруты, **после них** `router.all` для 405) → 404 `ROUTE_NOT_FOUND` → обработчик ошибок с четырьмя параметрами.

## Реализованный контракт

| Запрос | Статус | Тело |
|---|---:|---|
| `GET /api/health` | 200 | `{"data":{"status":"ok"}}` |
| `GET /api/categories` | 200 | `{ data: [3 категории], meta: { total: 3 } }` |
| `GET /api/tasks?completed=false&priority=high&categoryId=2` | 200 | id `[4, 34]`, `meta: { total: 2, filters: { completed: false, priority: "high", categoryId: 2, q: "" } }` |
| `GET /api/tasks?q=nothing-xyz` | 200 | `{"data":[],"meta":{"total":0,…}}`: пустая выборка, не 404 |
| `GET /api/tasks/4` | 200 | задача с **id** 4 («Подготовить модель задач»), а не `tasks[4]` |
| `GET /api/tasks/2` | 404 | `{"error":{"code":"TASK_NOT_FOUND","message":"Задача с id 2 не найдена.","details":{"id":2}}}` |
| `GET /api/tasks/4abc` | 400 | `INVALID_ID` |
| `GET /api/tasks?q=a&q=b` | 400 | `INVALID_QUERY`, `details: { parameter: "q" }` |
| `POST /api/tasks` | 405 | `METHOD_NOT_ALLOWED`, заголовок `Allow: GET, HEAD, OPTIONS` |
| `GET /missing` | 404 | `ROUTE_NOT_FOUND` |

### Как проверяются id, повторы и `false`

- **id.** `parsePositiveId`: строка должна целиком подходить под `/^[1-9]\d*$/`, затем `Number.isSafeInteger`. Поэтому `0`, `01`, `-1`, `1.5`, `1e2`, `4abc`, `" 4 "` и `9007199254740992` дают `null`. `parseInt` не подходит: `parseInt('4abc')` равно 4. `%ZZ` до моего кода не доходит: Express не может декодировать `:id` и бросает `URIError`, готовый обработчик превращает её в `400 INVALID_ID`.
- **Повторы и неизвестные параметры.** Список строится из `new URL(req.originalUrl, 'http://localhost').searchParams`, а не из `req.query`: объект потерял бы информацию о повторах. Сначала прохожу по `searchParams.keys()`: имя не из списка `completed/priority/categoryId/q` или уже встречалось → `400 INVALID_QUERY`. Значения проверяю только потом.
- **`false`.** `completed` принимается, только если строка равна `'true'` или `'false'`, и становится `raw === 'true'`. `Boolean('false')` был бы `true`. «Без ограничения» обозначается `null`, поэтому в `selectTasks` проверка идёт `filters.completed === null`, а не `if (filters.completed)` (такая проверка пропустила бы `false`).
- **`q`.** Сначала `trim`, потом длина ≤ 100; `q=` и `q=   ` дают `""`. Поиск через `toLocaleLowerCase('ru-RU')` с обеих сторон.
- **`categoryId`.** Через тот же `parsePositiveId` (без ведущих нулей); `categoryId=999` допустим и даёт пустую выборку.

## Индивидуальный вариант

Вариант 2: `GET /api/tasks?completed=true`, отрицательный сценарий `completed=True`.

| URL | Статус | Фактический ответ | Объяснение |
|---|---:|---|---|
| `http://127.0.0.1:5505/api/tasks?completed=true` | 200 | id `[1, 10, 16, 25, 31]`, `meta.total: 5`, `filters: { completed: true, priority: null, categoryId: null, q: "" }` | совпадает с таблицей; строка `true` стала boolean |
| `http://127.0.0.1:5505/api/tasks?completed=True` | 400 | `{"error":{"code":"INVALID_QUERY","message":"completed должен быть true или false.","details":{"parameter":"completed"}}}` | значения чувствительны к регистру, `True` не равно `true` |
| `http://127.0.0.1:5505/api/tasks/16` (из выборки) | 200 | `{"data":{"id":16,"title":"Проверить учебный API","completed":true,"priority":"high","categoryId":2}}` | поиск по полю `id` |
| `http://127.0.0.1:5505/api/tasks/17` (нет такого) | 404 | `TASK_NOT_FOUND`, `details: { id: 17 }` | id корректный, но записи нет, поэтому 404, а не 400 |

## Автоматические проверки

Исходная заготовка (на подмене Express): `# tests 90 # pass 7 # fail 83`, как в методичке (7 инфраструктурных проходят, 83 нет).

| Набор | Команда | Результат | Как получен |
|---|---|---|---|
| Модульные | `npm run check:unit` | **38 / 0** | настоящий прогон, без Express |
| HTTP | `npm run check:api` | **52 / 0** | прогон с подменой Express; **повторить у себя после `npm ci`** |
| Мои | `node --test checks/own.test.js` | **7 / 0** | с подменой Express (используют HTTP) |
| Всё вместе | `npm test` | 97 / 0 (90 курса + 7 моих) | |

`npm run check:unit`:

```text
ok 1 - id принимает 1
ok 2 - id принимает 4
ok 3 - id принимает 9007199254740991
ok 4 - id отклоняет ""
ok 5 - id отклоняет "0"
ok 6 - id отклоняет "-1"
ok 7 - id отклоняет "01"
ok 8 - id отклоняет "1.5"
ok 9 - id отклоняет "1e2"
ok 10 - id отклоняет "4abc"
ok 11 - id отклоняет " 4 "
ok 12 - id отклоняет "9007199254740992"
ok 13 - Пустой запрос возвращает все значения по умолчанию
ok 14 - Нормализация false, категории и пробелов поиска
ok 15 - true преобразуется в boolean
ok 16 - INVALID_QUERY: unknown=1
ok 17 - INVALID_QUERY: q=a&q=b
ok 18 - INVALID_QUERY: completed=false&completed=true
ok 19 - INVALID_QUERY: priority=low&priority=high
ok 20 - INVALID_QUERY: categoryId=1&categoryId=2
ok 21 - INVALID_QUERY: completed=
ok 22 - INVALID_QUERY: completed=0
ok 23 - INVALID_QUERY: completed=False
ok 24 - INVALID_QUERY: priority=
ok 25 - INVALID_QUERY: priority=HIGH
ok 26 - INVALID_QUERY: categoryId=0
ok 27 - INVALID_QUERY: categoryId=01
ok 28 - INVALID_QUERY: categoryId=2abc
ok 29 - INVALID_QUERY: categoryId=9007199254740992
ok 30 - INVALID_QUERY: q=яяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяя
ok 31 - Граница q: 100 после trim и пустая строка разрешены
ok 32 - Неизвестная положительная категория допустима как фильтр
ok 33 - Фильтры отсутствуют: все задачи без мутации исходных данных
ok 34 - AND: false, high, категория 2
ok 35 - Поиск без учёта регистра и без изменения порядка
ok 36 - Пустая выборка — массив, не ошибка
ok 37 - Поиск по id, отсутствующая задача и разреженные id
ok 38 - Логика работает с другим массивом, без жёстко заданных id
# tests 38
# pass 38
# fail 0
```

`npm test` (подмена Express):

```text
ok 1 - Health: 200 и согласованный JSON
ok 2 - Категории: исходные данные и total
ok 3 - Задачи: исходный массив, total и нормализованные filters
ok 4 - Выборка completed=false
ok 5 - Выборка completed=true
ok 6 - Выборка priority=high
ok 7 - Выборка priority=medium
ok 8 - Выборка priority=low
ok 9 - Выборка categoryId=1
ok 10 - Выборка categoryId=2
ok 11 - Выборка q=%20%20%D0%9F%D0%A0%D0%9E%D0%92%D0%95%D0%A0%20%20
ok 12 - Выборка completed=false&priority=high&categoryId=2
ok 13 - Выборка categoryId=999
ok 14 - Выборка q=not-found-xyz
ok 15 - Выборка q=
ok 16 - GET одной задачи: id не равен индексу
ok 17 - Некорректный id 0
ok 18 - Некорректный id 01
ok 19 - Некорректный id -1
ok 20 - Некорректный id 4abc
ok 21 - Некорректный id 1.5
ok 22 - Некорректный id 1e2
ok 23 - Некорректный id 9007199254740992
ok 24 - Некорректный id %ZZ
ok 25 - Отсутствующий id: 404 TASK_NOT_FOUND с details.id
ok 26 - HTTP INVALID_QUERY completed=0
ok 27 - HTTP INVALID_QUERY completed=
ok 28 - HTTP INVALID_QUERY priority=HIGH
ok 29 - HTTP INVALID_QUERY categoryId=01
ok 30 - HTTP INVALID_QUERY categoryId=2abc
ok 31 - HTTP INVALID_QUERY q=a&q=b
ok 32 - HTTP INVALID_QUERY priority=low&priority=high
ok 33 - HTTP INVALID_QUERY categoryId=1&categoryId=2
ok 34 - HTTP INVALID_QUERY completed=false&completed=true
ok 35 - HTTP INVALID_QUERY sort=id
ok 36 - HTTP INVALID_QUERY q=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
ok 37 - HEAD /api/health: статус и заголовки без тела
ok 38 - HEAD /api/categories: статус и заголовки без тела
ok 39 - HEAD /api/tasks: статус и заголовки без тела
ok 40 - HEAD /api/tasks/4: статус и заголовки без тела
ok 41 - HEAD отсутствующей задачи: 404 без тела
ok 42 - OPTIONS: 204 без тела и CORS чтения
ok 43 - POST /api/tasks: 405 и Allow
ok 44 - PATCH /api/tasks/4: 405 и Allow
ok 45 - DELETE /api/tasks/4: 405 и Allow
ok 46 - PUT /api/categories: 405 и Allow
ok 47 - POST /api/health: 405 и Allow
ok 48 - Неизвестный путь /missing
ok 49 - Неизвестный путь /api/missing
ok 50 - Неизвестный путь /api/tasks/4/extra
ok 51 - Фильтрация и запрещённое удаление не изменяют исходный набор
ok 52 - Неожиданное исключение: 500 без утечки служебного текста
ok 53 - вариант 2: ?completed=true → [1, 10, 16, 25, 31], все выполнены
ok 54 - вариант 2: completed=True (с заглавной) → 400 INVALID_QUERY
ok 55 - вариант 2: задача из выборки (16) и отсутствующая (17)
ok 56 - доп.: граничный безопасный id 2^53-1 — корректный id, но 404; 2^53 — 400
ok 57 - доп.: два createStore() не делят данные и не трогают data.js
ok 58 - доп.: два экземпляра createApp() на разных портах отвечают независимо
ok 59 - свой: регистр в пути и в имени параметра имеет значение
ok 60 - id принимает 1
ok 61 - id принимает 4
ok 62 - id принимает 9007199254740991
ok 63 - id отклоняет ""
ok 64 - id отклоняет "0"
ok 65 - id отклоняет "-1"
ok 66 - id отклоняет "01"
ok 67 - id отклоняет "1.5"
ok 68 - id отклоняет "1e2"
ok 69 - id отклоняет "4abc"
ok 70 - id отклоняет " 4 "
ok 71 - id отклоняет "9007199254740992"
ok 72 - Пустой запрос возвращает все значения по умолчанию
ok 73 - Нормализация false, категории и пробелов поиска
ok 74 - true преобразуется в boolean
ok 75 - INVALID_QUERY: unknown=1
ok 76 - INVALID_QUERY: q=a&q=b
ok 77 - INVALID_QUERY: completed=false&completed=true
ok 78 - INVALID_QUERY: priority=low&priority=high
ok 79 - INVALID_QUERY: categoryId=1&categoryId=2
ok 80 - INVALID_QUERY: completed=
ok 81 - INVALID_QUERY: completed=0
ok 82 - INVALID_QUERY: completed=False
ok 83 - INVALID_QUERY: priority=
ok 84 - INVALID_QUERY: priority=HIGH
ok 85 - INVALID_QUERY: categoryId=0
ok 86 - INVALID_QUERY: categoryId=01
ok 87 - INVALID_QUERY: categoryId=2abc
ok 88 - INVALID_QUERY: categoryId=9007199254740992
ok 89 - INVALID_QUERY: q=яяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяяя
ok 90 - Граница q: 100 после trim и пустая строка разрешены
ok 91 - Неизвестная положительная категория допустима как фильтр
ok 92 - Фильтры отсутствуют: все задачи без мутации исходных данных
ok 93 - AND: false, high, категория 2
ok 94 - Поиск без учёта регистра и без изменения порядка
ok 95 - Пустая выборка — массив, не ошибка
ok 96 - Поиск по id, отсутствующая задача и разреженные id
ok 97 - Логика работает с другим массивом, без жёстко заданных id
# tests 97
# pass 97
# fail 0
```

## Ручной протокол

Полный вывод `curl -i` лежит в [`protocol-curl.txt`](protocol-curl.txt) (снят на подмене Express).

| № | Действие | Ожидаемый результат | Фактический результат | Итог |
|---:|---|---|---|---|
| 1 | GET health | 200, `ok` | 200 `{"data":{"status":"ok"}}` | OK |
| 2 | GET categories | 200, три категории | 200, Учёба / Проект / Организация, total 3 | OK |
| 3 | GET tasks | 200, 12 задач, фильтры по умолчанию | 200, total 12, `filters` все `null`/`""` | OK |
| 4 | Вариант 2 `?completed=true` | `[1, 10, 16, 25, 31]`, total 5 | совпало | OK |
| 5 | Поиск без совпадений | 200, `[]`, total 0 | 200 `"data":[]`, total 0 | OK |
| 6 | GET tasks/4 | задача id 4 | «Подготовить модель задач» | OK |
| 7 | tasks/2 и tasks/4abc | 404 и 400, разные коды | 404 `TASK_NOT_FOUND` / 400 `INVALID_ID` | OK |
| 8 | Неизвестный и повторяющийся query | 400 `INVALID_QUERY` | `sort=id` → 400, `q=a&q=b` → 400 | OK |
| 9 | POST tasks | 405, Allow, задач не прибавилось | 405, `Allow: GET, HEAD, OPTIONS`; потом `meta.total = 12` | OK |
| 10 | Неизвестный путь | 404 `ROUTE_NOT_FOUND` в JSON | совпало | OK |
| 11 | HEAD tasks | 200, JSON-заголовки, без тела | 200, `Content-Type: application/json`, `Content-Length: 1429`, тела нет | OK |
| 12 | OPTIONS tasks | 204, CORS, без тела | 204, `Access-Control-Allow-Methods: GET, HEAD, OPTIONS` | OK |
| 13 | Перезапуск сервера | исходные данные | после перезапуска снова 12 задач | OK |

## Обнаруженный дефект

Во время работы тесты курса не нашли у меня ошибок, поэтому вместо «своего» дефекта показываю два типичных, которые я внёс специально в копию проекта, чтобы проверить, что тесты их ловят.

Первый связан с повторами в query. Если брать фильтры из `req.query` (как в примере с книгами), Express 5 превращает `?q=a&q=b` в массив `['a', 'b']`. Сам повтор при этом не виден как ошибка, а дальше в коде вместо строки окажется массив. Поэтому список читается из `searchParams`, и повторы ищутся через `keys()`.

1. Убрал проверку повтора имени в `parseFilters`:

```text
not ok 31 - HTTP INVALID_QUERY q=a&q=b
not ok 32 - HTTP INVALID_QUERY priority=low&priority=high
not ok 33 - HTTP INVALID_QUERY categoryId=1&categoryId=2
not ok 34 - HTTP INVALID_QUERY completed=false&completed=true
not ok 69 - INVALID_QUERY: q=a&q=b
not ok 70 - INVALID_QUERY: completed=false&completed=true
not ok 71 - INVALID_QUERY: priority=low&priority=high
not ok 72 - INVALID_QUERY: categoryId=1&categoryId=2
# pass 82
# fail 8
```

2. Закомментировал `router.all(...)` для 405. Тогда POST и PATCH проваливаются в общий 404:

```text
not ok 43 - POST /api/tasks: 405 и Allow
not ok 44 - PATCH /api/tasks/4: 405 и Allow
not ok 45 - DELETE /api/tasks/4: 405 и Allow
not ok 46 - PUT /api/categories: 405 и Allow
not ok 47 - POST /api/health: 405 и Allow
# pass 85
# fail 5
```

После возврата кода снова 90 / 0.

## Дополнительное задание

Выбраны тесты: **граничный положительный безопасный id** и **изоляция данных двух экземпляров `createApp()`** (`checks/own.test.js`):

```text
ok 1 - вариант 2: ?completed=true → [1, 10, 16, 25, 31], все выполнены
ok 2 - вариант 2: completed=True (с заглавной) → 400 INVALID_QUERY
ok 3 - вариант 2: задача из выборки (16) и отсутствующая (17)
ok 4 - доп.: граничный безопасный id 2^53-1 — корректный id, но 404; 2^53 — 400
ok 5 - доп.: два createStore() не делят данные и не трогают data.js
ok 6 - доп.: два экземпляра createApp() на разных портах отвечают независимо
ok 7 - свой: регистр в пути и в имени параметра имеет значение
# pass 7
# fail 0
```

- `GET /api/tasks/9007199254740991` (`2^53 - 1`) → id корректный, но задачи нет: **404** с `details.id`; `…992` → **400 INVALID_ID**.
- Два `createStore()` не делят объекты: изменение задачи 4 в первом не видно во втором и в `data.js`.
- Два приложения на разных портах с разными хранилищами отвечают независимо (12 и 0).

## Контрольные вопросы

1. **Node.js и браузер.** В Node нет DOM, `window`, `localStorage`, зато есть файлы, процессы и сетевые серверы (`http`).
2. **Что выбирает маршрут.** Метод и путь. Query в выборе маршрута не участвует: `/tasks?q=API` обслуживает маршрут `/tasks`.
3. **`req.params` и query.** `params` это части пути по шаблону (`/tasks/:id` → `id`); query это `?ключ=значение` после пути.
4. **`'false'`.** Любая непустая строка даёт `Boolean(...) === true`, поэтому сравниваю со строками `'true'`/`'false'` явно.
5. **Весь id и `isSafeInteger`.** Иначе `4abc` станет 4, а огромные числа потеряют точность (`9007199254740993` превращается в `…992`).
6. **200 для пустой выборки, 404 для задачи.** Список существует, просто в нём 0 элементов. Отдельный ресурс `/tasks/2` не существует.
7. **`TASK_NOT_FOUND` и `ROUTE_NOT_FOUND`.** Первый: путь правильный, но записи с таким id нет. Второй: такого пути API вообще не знает.
8. **405 и 404.** 405: путь есть, метод не поддерживается; `Allow` говорит, какие можно. 404: пути нет.
9. **`meta.total` с фильтрами.** Размер полученной выборки, а не всего хранилища.
10. **Порядок middleware.** Выполняется по очереди регистрации. 404 раньше Router перехватил бы всё, `router.all` раньше GET перехватил бы чтение.
11. **Четыре параметра у обработчика ошибок.** По числу параметров Express отличает обработчик ошибок `(error, req, res, next)` от обычного middleware.
12. **Фабрика отдельно от порта.** Тесты создают приложение, открывают его на свободном порту и закрывают; импорт `app.js` не занимает порт 5505.
13. **Что отдавать при 500.** Только код `INTERNAL_ERROR` и общее сообщение, без стека и текста исключения (тест «INTERNAL_SECRET»).
14. **CORS не авторизация.** Это правило браузера, можно ли JS прочитать ответ. `curl` и любой сервер делают запрос без него.
15. **ПР10.** Добавить POST/PATCH/DELETE с разбором JSON-тела и валидацией, расширить `Allow`, добавить `debug/reset`, тогда клиент ПР8 заработает целиком.

## Вывод

Собственный API чтения на Express повторяет контракт учебного сервера: правильные статусы и коды ошибок, строгая проверка id и query (повторы, неизвестные имена, `false`, регистр), HEAD/OPTIONS/405. Логика фильтров отделена от HTTP и проверена 38 модульными тестами без сервера. HTTP-поведение проверено 52 тестами курса и 7 моими на совместимой подмене Express. На компьютере с `npm ci` эти тесты надо повторить с настоящим Express.
