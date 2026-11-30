# Практическая работа № 12. Подключение API к базе данных PostgreSQL

## Данные работы

| Поле | Значение |
|---|---|
| Имя | Ахметгалиев Арслан Альбертович |
| Группа | ЭФБО-17-25 |
| Вариант | 2 (номер в журнале N = 2): `completed=true`, переименовать выполненную задачу, перезапустить API |
| Node.js / npm | v22.23.4 / 10.9.9 |
| PostgreSQL / psql | 16.15 / 16.15 |
| Операционная система | Ubuntu 24.04.5 LTS, Linux x64 |
| Подключение | `127.0.0.1:5432`, база `tip_tasks` (из ПР11), роль `tip_app`, пароль только в локальном `.env` |
| Клиент | собственная [ПР8](../practice-08/README.md) |

**Цель:** перевести API ПР10 с хранения в памяти на PostgreSQL: один пул соединений, параметризованные запросы, транзакция reset и безопасное преобразование ошибок базы в ответы API.

**Результат:** все операции идут в базу ПР11, данные переживают перезапуск API. Пользовательские значения передаются только через `$1…$n`, поиск `q` буквальный (экранируются `%`, `_`, `\`), reset атомарный на одном клиенте. Недоступная база даёт 503, а не 500 (это исправленный дефект). Тесты: 26/26 курса (с `DATABASE_URL`) + 5 моих; без `DATABASE_URL` один DB-тест пропускается.

## Запуск

```bash
cd practice-12
cp .env.example .env      # вписать свой пароль вместо CHANGE_ME
npm ci                    # express 5.1.0, pg 8.23.0
npm start                 # http://127.0.0.1:5505/api
npm run check:queries     # builder + store (без базы)
npm run check:api         # HTTP-контракт с тестовым хранилищем
npm run check:db          # реальный CRUD в базе из .env
npm test                  # всё; DB-тест skipped, если в окружении нет DATABASE_URL
```

`.env` в `.gitignore`, в репозиторий попадает только `.env.example`. В нём добавлена одна строка `LOG_SQL_TIMING=false` для дополнительного задания. Клиент: `practice-08`, `npm run dev`, адрес API по умолчанию тот же (`http://127.0.0.1:5505/api`). Серверы ПР8 и ПР10 при этом остановлены.

> **Про мою среду.** Доступа к npm registry не было, поэтому пакеты `express` и `pg` не установились. PostgreSQL 16 при этом был, и база ПР11 настоящая.
>
> - `npm run check:queries` (14 тестов) не зависит ни от Express, ни от `pg`, **его результат настоящий**.
> - Для остального я подключал в отдельной копии проекта (не в репозитории) свою подмену Express (как в ПР9–ПР10) и свой минимальный клиент протокола PostgreSQL вместо `pg`: подключение со SCRAM-SHA-256, запросы с параметрами `$1…`, разбор ответов, коды ошибок SQLSTATE, пул с `connect/release/query/end`. **Все запросы при этом выполнялись настоящим сервером PostgreSQL** на настоящей базе `tip_tasks`.
> - **У себя нужно выполнить `npm ci`, `npm test` и `npm run check:db`** с настоящими `express` и `pg` и вставить вывод в раздел «Автоматические проверки».

## Слои

```text
HTTP ─▶ routes.js ─▶ task-validation.js        (готовый, из ПР10)
            │
            └──▶ store.js ─▶ query-builders.js ─▶ { text, values }
                    │
                    └──▶ Pool (db.js, один на процесс) ─▶ PostgreSQL
```

| Слой | Что сделал |
|---|---|
| `query-builders.js` | `buildListTasksQuery`, `buildUpdateTaskQuery` |
| `store.js` | `getTask`, `createTask`, `updateTask`, `deleteTask`, `reset` |
| `seed.js` (новый) | исходные 3 категории и 12 задач для reset (те же, что в `sql/02_seed.sql`); файл SQL не читается с диска на каждый запрос |
| `errors.js` | дописал распознавание сетевых ошибок подключения (см. «Исправленный дефект») |
| `db.js`, `config.js`, `server.js` | дополнительное задание (тайминг) |

**Пул.** Создаётся один раз при старте (`max: 5`). Каждый HTTP-запрос берёт свободное соединение и возвращает его, а не открывает новое TCP-подключение с авторизацией. Сервер начинает слушать порт только после успешного `store.ping()`. По `Ctrl+C` сначала закрывается HTTP, потом `pool.end()`.

## SQL операций и параметры

| Операция | SQL | `values` (пример) |
|---|---|---|
| `getTask(4)` | `SELECT id, title, completed, priority, category_id AS "categoryId" FROM public.tasks WHERE id = $1` | `[4]` |
| `listTasks` (все 4 фильтра) | `SELECT … FROM public.tasks WHERE completed = $1 AND priority = $2 AND category_id = $3 AND title ILIKE $4 ESCAPE '\' ORDER BY id` | `[false, "high", 2, "%модель%"]` |
| `listTasks` (без фильтров) | `SELECT … FROM public.tasks ORDER BY id` | `[]` |
| `createTask` | `INSERT INTO public.tasks (title, priority, category_id) VALUES ($1, $2, $3) RETURNING …` | `["Проверить PostgreSQL", "high", 2]` |
| `updateTask(25, { title })` | `UPDATE public.tasks SET title = $1 WHERE id = $2 RETURNING …` | `["Исправить обработку ошибок сервера", 25]` |
| `updateTask(34, все 4)` | `… SET title = $1, completed = $2, priority = $3, category_id = $4 WHERE id = $5 RETURNING …` | `["Готово", true, "low", 3, 34]` |
| `deleteTask(36)` | `DELETE FROM public.tasks WHERE id = $1` → `rowCount === 1` | `[36]` |

- **Фильтры** добавляются в фиксированном порядке, номер параметра равен длине `values`. `null` означает «без условия», `false` остаётся условием `completed = $1`.
- **Порядок в UPDATE** фиксирован (`title, completed, priority, categoryId`) и не зависит от порядка ключей JSON. Имена колонок берутся из моей таблицы соответствий, а не из запроса. Наличие поля проверяется `Object.hasOwn`, поэтому `{ completed: false }` работает. Пустые изменения и неизвестные поля дают ошибку до SQL.
- **`category_id AS "categoryId"`** в кавычках, иначе PostgreSQL вернёт `categoryid`.
- **Поиск `q`.** `escapeLikePattern` экранирует `\`, `%`, `_`, значение оборачивается в `%…%` и уходит в `values`, в SQL стоит `ESCAPE '\'`. Проверка: строка `x'; DROP TABLE public.tasks; --` целиком остаётся в `values` (мой тест 3).
- **id нового ряда** назначает identity: не `max(id)+1` и не JS. Поэтому после удаления id не повторяется (ручной шаг 9).
- **`RETURNING`** возвращает созданную или изменённую строку без второго SELECT. Пустой `RETURNING` в UPDATE означает, что запись удалили между проверкой и изменением; тогда `null` и 404.

## Транзакция reset

```js
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('DELETE FROM public.tasks');
  await client.query('DELETE FROM public.categories');
  await client.query('INSERT INTO public.categories (id, name) SELECT * FROM unnest($1::integer[], $2::text[])', [...]);
  await client.query('INSERT INTO public.tasks (…) SELECT * FROM unnest($1::integer[], …)', [...]);
  await client.query("SELECT setval(pg_get_serial_sequence('public.categories','id'), (SELECT max(id) FROM public.categories), true)");
  await client.query("SELECT setval(pg_get_serial_sequence('public.tasks','id'), (SELECT max(id) FROM public.tasks), true)");
  await client.query('COMMIT');
  return { reset: true, total: 12 };
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

Все команды идут через **один** `client`: `pool.query` мог бы отдать каждую команду разному соединению, и `BEGIN` с `COMMIT` оказались бы в разных сессиях. `release()` стоит в `finally`: без него соединение не вернётся в пул, и после пяти неудачных reset пул исчерпается. Данные вставляются массивами через `unnest`, по одному INSERT на таблицу, значения переданы параметрами.

Проверка ошибки в середине reset **на настоящей базе** (шаг 13): обёртка над клиентом бросает исключение перед вставкой категорий, когда оба DELETE уже выполнены внутри транзакции:

```text
до reset: { c: 3, t: 13 }
выполнено в транзакции до сбоя: BEGIN → DELETE FROM public.tasks → DELETE FROM public.categories
client.release() вызван, последняя команда: ROLLBACK
reset отклонён: искусственный сбой перед вставкой категорий
после неудачного reset: { c: 3, t: 13 } (задачи не удалены)
idle-клиентов в пуле: 1 / всего: 1
после нормального reset: { c: 3, t: 12 }
```

Удаления не зафиксировались, клиент освобождён (в пуле 1 свободный из 1).

## Ошибки базы в API

| Ситуация | Код | Ответ |
|---|---|---|
| несуществующая категория (FK) | `23503` | 400 `VALIDATION_ERROR`, `details.categoryId` |
| NOT NULL / CHECK / длина | `23502`, `23514`, `22001` | 400 `VALIDATION_ERROR` |
| соединение: SQLSTATE `08xxx`, `57P01` | | 503 `DATABASE_UNAVAILABLE` |
| соединение: ошибка сокета `ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`…, тайм-аут подключения пула | **добавил я** | 503 `DATABASE_UNAVAILABLE` |
| другое | | 500 `INTERNAL_ERROR` |

Анализируется код (`error.code`), а не текст сообщения: текст зависит от языка и версии сервера. Клиенту не отправляются SQL, `detail`, имя ограничения, адрес и порт базы, пароль и stack trace (мой тест 1 проверяет, что в ответе нет `127.0.0.1`, `5432`, `ECONNREFUSED`).

## Исправленный дефект

**Проявление.** Ручной шаг 11: остановил PostgreSQL (`pg_ctl stop -m fast`) и запросил `/api/health`. API ответил быстро, но **500 INTERNAL_ERROR**, а не 503:

```text
$ (PostgreSQL остановлен) curl -i http://127.0.0.1:5505/api/health
HTTP/1.1 500 Internal Server Error
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, HEAD, POST, PATCH, DELETE, OPTIONS
Access-Control-Allow-Headers: Accept, Content-Type
Access-Control-Expose-Headers: Location
Cache-Control: no-store
X-Content-Type-Options: nosniff
Content-Type: application/json; charset=utf-8
Content-Length: 86

{"error":{"code":"INTERNAL_ERROR","message":"Внутренняя ошибка API."}}

время ответа: .016460243 с
```

**Причина.** Когда сервер базы выключен, драйвер не получает SQLSTATE: новое подключение падает на уровне сокета с `error.code = 'ECONNREFUSED'` (у `pg` при превышении `connectionTimeoutMillis` вместо этого приходит ошибка без кода с текстом `timeout exceeded when trying to connect`). Готовый `databaseError` узнавал только коды `08…` и `57P01`, поэтому ошибка уходила в 500.

**Исправление** (`src/errors.js`): функция `isConnectionError` дополнительно узнаёт сетевые коды сокета и два сообщения `pg` о подключении. После исправления:

```text
$ curl -s /api/health  (PostgreSQL работает)
{"data":{"status":"ok","database":"connected"}}
$ pg_ctl stop -m fast
waiting for server to shut down.... done
server stopped
$ curl -i /api/health  (PostgreSQL остановлен)
HTTP/1.1 503 Service Unavailable
{"error":{"code":"DATABASE_UNAVAILABLE","message":"База данных временно недоступна."}}
время ответа: .010043948 с
$ curl -s /api/tasks/4
{"error":{"code":"DATABASE_UNAVAILABLE","message":"База данных временно недоступна."}}
$ pg_ctl start
server started
$ curl -s /api/health  (без перезапуска API)
{"data":{"status":"ok","database":"connected"}}
--- журнал API:
API ПР12: http://127.0.0.1:5505/api
Хранилище: PostgreSQL. Остановка: Ctrl+C.
Ошибка простаивающего подключения PostgreSQL: terminating connection due to administrator command
Ошибка простаивающего подключения PostgreSQL: Connection terminated unexpectedly
```

API не завис, ответил 503 за ~10 мс. После запуска PostgreSQL соединение восстановилось **без перезапуска API**: пул создал новое подключение. Сообщения о закрытых простаивающих подключениях пишутся в журнал через `pool.on('error')`, процесс не падает. Тест на это — мой тест 1.

## Индивидуальный вариант

Вариант 2: начальная выборка `completed=true`; переименовать выполненную задачу, перезапустить API; новое название и статус должны сохраниться. Перед сценарием выполнен reset.

```text
V1. Клиент ПР8 → API ПР12, фильтр completed=true: ["GET /tasks?completed=true","GET /categories","GET /tasks?completed=true","GET /categories"]; ["Изучить функции","Оформить README","Проверить учебный API","Исправить обработку ошибок","Сверить отчёт"]
V2. Переименование 25: ["PATCH /tasks/25 {\"title\":\"Исправить обработку ошибок сервера\",\"priority\":\"high\",\"categoryId\":2}","  ← 200","GET /tasks?completed=true","GET /categories","  ← 200","  ← 200"]
V3. SELECT в psql:
id |               title                | completed | priority | category_id 
----+------------------------------------+-----------+----------+-------------
 25 | Исправить обработку ошибок сервера | t         | high     |           2
(1 row)
V4. API перезапущен: GET /api/tasks/25 → {"id":25,"title":"Исправить обработку ошибок сервера","completed":true,"priority":"high","categoryId":2}; в выборке «Выполненные» есть=true
V5. Неверный PATCH напрямую {"title":"Частично не применится","categoryId":999} → 400 {"error":{"code":"VALIDATION_ERROR","message":"Проверьте данные задачи.","details":{"categoryId":"Категория не найдена."}}}
V6. SELECT после неверного запроса:
id |               title                | completed | category_id 
----+------------------------------------+-----------+-------------
 25 | Исправить обработку ошибок сервера | t         |           2
(1 row)
V7. Preview: ["POST /tasks {\"title\":\"Создано в preview ПР12\",\"priority\":\"medium\",\"categoryId\":1}","  ← 201","PATCH /tasks/35 {\"completed\":true}","DELETE /tasks/35","  ← 204"]
```

| Шаг | Запрос | Статус | Факт |
|---|---|---:|---|
| Загрузка в React | `GET /api/tasks?completed=true` | 200 | 5 выполненных задач |
| Переименование 25 в форме | `PATCH /api/tasks/25` `{"title":"Исправить обработку ошибок сервера","priority":"high","categoryId":2}` | 200 | затем GET с тем же фильтром |
| Прямой SELECT | `SELECT … WHERE id = 25` | | `Исправить обработку ошибок сервера`, `completed = t` |
| Перезапуск API, GET | `GET /api/tasks/25` | 200 | название новое, `completed: true`, задача по-прежнему в «Выполненных» |
| **Неверный запрос напрямую** | `PATCH /api/tasks/25` `{"title":"Частично не применится","categoryId":999}` | **400** | `VALIDATION_ERROR`; SELECT показывает, что название **не** изменилось |
| Preview, CRUD | POST → PATCH → DELETE | 201 / 200 / 204 | |

Скриншот: `screenshots/01-variant-after-restart.png`.

## Автоматические проверки

| Набор | Результат | Как получен |
|---|---|---|
| `npm run check:queries` | **14 / 0** | настоящий прогон, без подмен |
| `npm test` (без `DATABASE_URL`) | 30 pass, 1 skipped (26 курса + 5 моих, DB пропущен) | подмены `express` и `pg` |
| `node --env-file=.env --test checks/*.test.js` | `# tests 31 # pass 31 # fail 0 # skipped 0` | подмены, **настоящая база** |
| `npm run check:db` | **1 / 0** | подмена `pg`, **настоящая база** |

`npm run check:queries`:

```text
ok 1 - escapeLikePattern сохраняет буквальный смысл специальных символов
ok 2 - список без фильтров не содержит WHERE и всегда упорядочен
ok 3 - все фильтры используют последовательные параметры
ok 4 - один фильтр q начинается с $1
ok 5 - UPDATE отображает поля в фиксированном порядке и id передаёт последним
ok 6 - UPDATE одного boolean-поля не теряет false
ok 7 - UPDATE отклоняет пустой или неизвестный набор изменений
ok 8 - ping и категории выполняют фиксированные запросы
ok 9 - getTask не склеивает id с SQL
ok 10 - getTask возвращает null для отсутствующей строки
ok 11 - createTask использует default completed и RETURNING
ok 12 - updateTask и deleteTask учитывают гонку удаления
ok 13 - reset выполняет транзакцию одним client и освобождает его
ok 14 - reset откатывает ошибку и освобождает client
# tests 14
# pass 14
# fail 0
```

`npm test`:

```text
ok 1 - health подтверждает соединение с БД
ok 2 - список, фильтры и категории сохраняют контракт ПР10
ok 3 - GET по id различает неверный, отсутствующий и существующий id
ok 4 - POST создаёт задачу и возвращает Location
ok 5 - PATCH изменяет только переданные поля, включая false
ok 6 - DELETE возвращает 204 без JSON
ok 7 - валидация отклоняет неверный тип, категорию и неизвестное поле
ok 8 - парсер различает media type, пустое тело и сломанный JSON
ok 9 - неподдерживаемый метод сообщает Allow, OPTIONS использует CORS
ok 10 - debug reset выключен по умолчанию и включается явно
ok 11 - коды PostgreSQL переводятся в безопасные ошибки API
ok 12 - полный CRUD сохраняется в PostgreSQL # SKIP
ok 13 - исправление: ECONNREFUSED и тайм-аут подключения → 503 DATABASE_UNAVAILABLE
ok 14 - вариант 2: выборка completed=true и переименование не трогают completed
ok 15 - SQL-инъекция в q остаётся значением, а не текстом SQL
ok 16 - доп.: тайминг пишет команду и таблицу, но не значения
ok 17 - доп.: тайминг записывает SQLSTATE ошибки и пробрасывает её без изменений
ok 18 - escapeLikePattern сохраняет буквальный смысл специальных символов
ok 19 - список без фильтров не содержит WHERE и всегда упорядочен
ok 20 - все фильтры используют последовательные параметры
ok 21 - один фильтр q начинается с $1
ok 22 - UPDATE отображает поля в фиксированном порядке и id передаёт последним
ok 23 - UPDATE одного boolean-поля не теряет false
ok 24 - UPDATE отклоняет пустой или неизвестный набор изменений
ok 25 - ping и категории выполняют фиксированные запросы
ok 26 - getTask не склеивает id с SQL
ok 27 - getTask возвращает null для отсутствующей строки
ok 28 - createTask использует default completed и RETURNING
ok 29 - updateTask и deleteTask учитывают гонку удаления
ok 30 - reset выполняет транзакцию одним client и освобождает его
ok 31 - reset откатывает ошибку и освобождает client
# tests 31
# pass 30
# fail 0
# skipped 1
```

`npm run check:db`:

```text
ok 1 - полный CRUD сохраняется в PostgreSQL
# tests 1
# pass 1
# fail 0
# skipped 0
```

Мои проверки (`checks/own.test.js`):

```text
ok 1 - исправление: ECONNREFUSED и тайм-аут подключения → 503 DATABASE_UNAVAILABLE
ok 2 - вариант 2: выборка completed=true и переименование не трогают completed
ok 3 - SQL-инъекция в q остаётся значением, а не текстом SQL
ok 4 - доп.: тайминг пишет команду и таблицу, но не значения
ok 5 - доп.: тайминг записывает SQLSTATE ошибки и пробрасывает её без изменений
# pass 5
# fail 0
```

## Ручной протокол

API на подмене Express и `pg`, база настоящая (PostgreSQL 16). Журнал шагов 1–10 и 12:

```text
### 1. Запуск с .env
API ПР12: http://127.0.0.1:5505/api
Хранилище: PostgreSQL. Остановка: Ctrl+C.
$ curl -s http://127.0.0.1:5505/api/health
{"data":{"status":"ok","database":"connected"}}

### 2. Запуск без DATABASE_URL
API не запущен: Не задан DATABASE_URL. Создайте .env по образцу .env.example.
(код выхода 1)
порт 5505 открыт? 000 нет (curl не смог подключиться)

{"data":{"reset":true,"total":12}}

### 3. Категории и список
{"data":[{"id":1,"name":"Учёба"},{"id":2,"name":"Проект"},{"id":3,"name":"Организация"}],"meta":{"total":3}}
total 12 ids 1,4,7,10,13,16,19,22,25,28,31,34 ключи первой: id,title,completed,priority,categoryId

### 4. Четыре фильтра
{"data":[{"id":4,"title":"Подготовить модель задач","completed":false,"priority":"high","categoryId":2}],"meta":{"total":1,"filters":{"completed":false,"priority":"high","categoryId":2,"q":"модель"}}}
SQL: SELECT id, title, completed, priority, category_id AS "categoryId" FROM public.tasks WHERE completed = $1 AND priority = $2 AND category_id = $3 AND title ILIKE $4 ESCAPE '\' ORDER BY id
values: [false,"high",2,"%модель%"]

### 5. Буквальные %, _ и \
{"data":{"id":35,"title":"Готово на 50%_проверка\\\\слеш","completed":false,"priority":"low","categoryId":1}}
q=%25_ →
   35 Готово на 50%_проверка\\слеш
q=50%25_ →
   35 Готово на 50%_проверка\\слеш
q=%5C →
   35 Готово на 50%_проверка\\слеш
q=_ →
   35 Готово на 50%_проверка\\слеш

### 6. Создание
HTTP/1.1 201 Created
Location: /api/tasks/36
{"data":{"id":36,"title":"Проверить PostgreSQL","completed":false,"priority":"high","categoryId":2}}
id = 36

### 7. Перезапуск API
{"data":{"id":36,"title":"Проверить PostgreSQL","completed":false,"priority":"high","categoryId":2}}

### 8. PATCH одного поля, перезапуск
{"data":{"id":36,"title":"Проверить PostgreSQL","completed":true,"priority":"high","categoryId":2}}
{"data":{"id":36,"title":"Проверить PostgreSQL","completed":true,"priority":"high","categoryId":2}}

### 9. Удаление и новая запись
DELETE → 204
повторный DELETE → 404
Location: /api/tasks/37

### 10. categoryId 999
HTTP/1.1 400 Bad Request
{"error":{"code":"VALIDATION_ERROR","message":"Проверьте данные задачи.","details":{"categoryId":"Категория не найдена."}}}
строк до: 14, после: 14
прямо в базу (вторая линия защиты):
ERROR:  insert or update on table "tasks" violates foreign key constraint "tasks_category_fk"
DETAIL:  Key (category_id)=(999) is not present in table "categories".

### 12. reset
{"data":{"reset":true,"total":12}}
3 категории, 12 задач
```

| № | Действие | Ожидаемый результат | Фактический результат | Итог |
|---:|---|---|---|---|
| 1 | Запуск с `.env` | старт после ping, health connected | `{"status":"ok","database":"connected"}` | OK |
| 2 | Без `DATABASE_URL` | понятная ошибка, порт не открыт | «Не задан DATABASE_URL…», код 1, порт закрыт | OK |
| 3 | Категории и список | 3, 12, camelCase | 3 и 12, ключ `categoryId` | OK |
| 4 | Четыре фильтра | `$1…$4`, верный результат | SQL и `values` выше, результат id 4 | OK |
| 5 | Поиск `%`, `_`, `\` | буквально | создана задача с `50%_` и обратными слешами в названии (id 35). `q=%_`, `q=50%_`, `q=\`, `q=_` находят **только её**. Если бы `_` работал как шаблон, `q=_` нашёл бы все 13 задач | OK |
| 6 | Создать | 201, Location, id > прежнего максимума | 201, `Location: /api/tasks/36` | OK |
| 7 | Перезапуск API, GET | запись на месте | id 36 на месте | OK |
| 8 | PATCH одного поля, перезапуск | остальное сохранено, изменение осталось | `completed: true`, остальные поля прежние, после перезапуска так же | OK |
| 9 | Удалить и создать новую | id не повторяется | DELETE 204, повторно 404, новая id 37 | OK |
| 10 | `categoryId 999` | 400, строки нет, внутренности не видны | 400 `VALIDATION_ERROR`, строк 14 и 14. Прямой INSERT в базу отклоняет FK | OK |
| 11 | Остановить PostgreSQL, health | ошибка/503 без зависания, потом восстановление | **сначала 500** → исправил → 503 за ~10 мс, после запуска БД ok без перезапуска API | OK после исправления |
| 12 | reset | 3 и 12 | `{"reset":true,"total":12}`, psql: 3 и 12 | OK |
| 13 | Ошибка в середине reset | ROLLBACK, удаление не зафиксировано | 13 задач до и после, `release()` вызван | OK |
| 14 | Вариант через React и preview | UI и SELECT совпадают | см. «Индивидуальный вариант» | OK |

## Дополнительное задание

Выбран **тайминг запросов без значений и секретов**. `withQueryTiming(pool)` в `db.js` оборачивает `pool.query`, замеряет `performance.now()` и пишет одну строку: команду, таблицу, время и результат (`ok` или `error <SQLSTATE>`). Значения параметров в журнал не попадают. Включается переменной `LOG_SQL_TIMING=true`, по умолчанию выключен. Ошибка пробрасывается тем же объектом, так что 400/503 работают как раньше. Транзакция reset идёт через `pool.connect()` и в журнал не попадает: обёртка замеряет только `pool.query`.

Журнал при `LOG_SQL_TIMING=true` (health, поиск, POST «Секретный текст», PATCH, DELETE):

```text
[sql] SELECT — 7.6 мс (ok)
API ПР12: http://127.0.0.1:5505/api
Хранилище: PostgreSQL. Остановка: Ctrl+C.
[sql] SELECT — 1.0 мс (ok)
[sql] SELECT public.tasks — 2.4 мс (ok)
[sql] SELECT public.categories — 1.0 мс (ok)
[sql] INSERT public.tasks — 1.9 мс (ok)
[sql] SELECT public.tasks — 0.6 мс (ok)
[sql] SELECT public.categories — 0.3 мс (ok)
[sql] UPDATE public.tasks — 1.8 мс (ok)
[sql] SELECT public.tasks — 0.5 мс (ok)
[sql] DELETE public.tasks — 0.7 мс (ok)

Получен SIGTERM. Завершение работы...
```

Слово «Секретный» в журнале не встречается ни разу. Проверки: мои тесты 4 и 5.

## Контрольные вопросы

1. **Зачем Pool.** Новое подключение означает TCP и авторизацию на каждый запрос, это медленно и ограничено числом соединений сервера. Пул переиспользует готовые соединения и ограничивает их число (`max: 5`).
2. **`pool.query` и `client.query`.** `pool.query` каждый раз берёт любое свободное соединение. `client.query` работает на одном выбранном соединении.
3. **Почему транзакция на одном клиенте.** Транзакция принадлежит сессии. `BEGIN` на одном соединении и `COMMIT` на другом ничего не объединяют.
4. **Без `release()`.** Соединение не вернётся в пул. После `max` таких случаев все запросы будут ждать бесконечно (до тайм-аута).
5. **Параметры и имена колонок.** `$1` подставляет только значение. Имя колонки или `ASC/DESC` параметром быть не может, поэтому выбираю их из фиксированного списка.
6. **Фиксированный порядок.** Одинаковые изменения дают одинаковый SQL. Номера `$n` предсказуемы и проверяемы, а порядок ключей JSON ни на что не влияет.
7. **`%`, `_`, `\` в ILIKE.** Это шаблоны: `%` означает любые символы, `_` один любой символ. Без экранирования поиск `_` нашёл бы всё (шаг 5).
8. **`AS "categoryId"`.** Без кавычек PostgreSQL приводит имя к нижнему регистру, и получится `categoryid`.
9. **id не в JS.** Два параллельных POST получили бы одинаковый `max+1`. Identity выдаёт уникальные значения атомарно.
10. **Нет строки и ошибка.** Пустой результат: запрос выполнен, `rows = []`, это `null` и 404. Ошибка: запрос не выполнился (исключение с SQLSTATE).
11. **`RETURNING`.** Сразу отдаёт итоговую строку, включая id и `completed` по умолчанию, без отдельного SELECT и без гонки между ними.
12. **UPDATE вернул 0 строк.** Между `requireTask` (GET) и UPDATE запись мог удалить другой запрос.
13. **Почему FK не заменить JS.** Категорию могут удалить между проверкой и INSERT, кто-то может писать в базу в обход API. FK проверяет в момент записи (шаг 10, прямой INSERT).
14. **SQLSTATE, а не текст.** Код стабилен и описан в документации, а текст зависит от языка, версии и деталей.
15. **Что не отправлять клиенту.** SQL, значения параметров, `detail`, имя ограничения или таблицы, адрес и порт базы, роль, пароль, stack trace.
16. **F5 и перезапуск API.** F5 перечитывает данные. В ПР10 они жили в памяти процесса и терялись при перезапуске API; теперь они в PostgreSQL и сохраняются (шаги 7–8, вариант).
17. **Почему reset нельзя публиковать.** Любой без авторизации одним запросом удалит все данные. Поэтому он включается только через `ENABLE_DEBUG_RESET=true`.
18. **Что гарантирует ROLLBACK.** Отменяет изменения строк внутри транзакции (шаг 13). Не возвращает значения sequence: взятые id пропадают.
19. **`npm test` без `DATABASE_URL`.** DB-тест помечается skipped, и проверяются только builder и HTTP с тестовым хранилищем. Реальную связку с базой подтверждает только `check:db`.
20. **Пользователи и авторизация.** Таблица `users` и колонка владельца в `tasks`, фильтр `WHERE owner_id = $n` во всех запросах store, проверка токена или сессии в middleware, коды 401/403. Reset убрать.

## Вывод

API теперь хранит задачи в PostgreSQL. Один пул на процесс, все значения передаются параметрами, поиск буквальный, порядок полей фиксированный, reset атомарный на одном клиенте с `ROLLBACK` и `release()` в `finally`. Данные переживают перезапуск API (вариант 2: новое название и статус задачи 25 сохранились, неверный PATCH ничего не изменил). При проверке нашёл и исправил дефект: остановка базы давала 500 вместо 503, потому что сетевые ошибки подключения не распознавались. Проверки `check:queries` 14/14 настоящие. Остальные 26 + 5 прошли на настоящей базе через мои подмены `express` и `pg`; их нужно подтвердить после `npm ci`.
