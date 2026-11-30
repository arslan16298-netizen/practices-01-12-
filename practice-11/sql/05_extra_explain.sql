-- Дополнительное задание: EXPLAIN для выборки по category_id.
-- Только чтение; SET LOCAL действует до конца транзакции, ROLLBACK ничего не меняет в данных.
ANALYZE public.tasks;

-- 1. Обычный план: на 12 строках планировщик выбирает последовательный просмотр.
EXPLAIN (COSTS ON)
SELECT id, title FROM public.tasks WHERE category_id = 2 ORDER BY id;

-- 2. Тот же запрос, если временно запретить Seq Scan: видно, что индекс
--    tasks_category_id_idx существует и может использоваться.
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (COSTS ON)
SELECT id, title FROM public.tasks WHERE category_id = 2 ORDER BY id;
ROLLBACK;

-- 3. Размер таблицы в страницах: вся таблица помещается в одну страницу 8 КБ.
SELECT relname, relpages, reltuples FROM pg_class WHERE relname IN ('tasks', 'tasks_category_id_idx') ORDER BY relname;
