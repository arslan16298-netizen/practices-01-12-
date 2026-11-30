-- Q1–Q7 (только SELECT, данные не меняются). У каждого запроса явный ORDER BY.

-- Q1: все задачи с названием категории, порядок по id задачи.
SELECT t.id, t.title, t.completed, t.priority, t.category_id, c.name AS category_name
FROM public.tasks AS t
JOIN public.categories AS c ON c.id = t.category_id
ORDER BY t.id;

-- Q2: невыполненные задачи высокого приоритета в категории 2 (ожидается 4, 34).
SELECT t.id, t.title, t.priority, t.category_id
FROM public.tasks AS t
WHERE NOT t.completed
  AND t.priority = 'high'
  AND t.category_id = 2
ORDER BY t.id;

-- Q3: в названии есть «ПРОВЕР» без учёта регистра (ожидается 7, 16).
-- ILIKE: % и _ здесь шаблонные символы; слово фиксированное, поэтому это не мешает.
SELECT t.id, t.title
FROM public.tasks AS t
WHERE t.title ILIKE '%ПРОВЕР%'
ORDER BY t.id;

-- Q4: число задач в каждой категории, включая пустые.
-- LEFT JOIN сохраняет категорию без задач, count(t.id) даёт для неё 0 (count(*) дал бы 1).
SELECT c.id, c.name, count(t.id) AS task_count
FROM public.categories AS c
LEFT JOIN public.tasks AS t ON t.category_id = c.id
GROUP BY c.id, c.name
ORDER BY c.id;

-- Q5: выполненные и невыполненные по категориям.
SELECT c.id, c.name,
       count(t.id) FILTER (WHERE t.completed)     AS completed_count,
       count(t.id) FILTER (WHERE NOT t.completed) AS active_count
FROM public.categories AS c
LEFT JOIN public.tasks AS t ON t.category_id = c.id
GROUP BY c.id, c.name
ORDER BY c.id;

-- Q6: категории, где задач не меньше четырёх (условие на группу — HAVING).
SELECT c.id, c.name, count(t.id) AS task_count
FROM public.categories AS c
JOIN public.tasks AS t ON t.category_id = c.id
GROUP BY c.id, c.name
HAVING count(t.id) >= 4
ORDER BY c.id;

-- Q7: задача 4 с именами полей как в API; кавычки сохраняют регистр "categoryId".
SELECT t.id, t.title, t.completed, t.priority, t.category_id AS "categoryId"
FROM public.tasks AS t
WHERE t.id = 4
ORDER BY t.id;
