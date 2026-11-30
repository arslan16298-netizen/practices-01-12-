-- Вариант 2 (номер в журнале N = 2): выполненные задачи категории «Проект».
-- Ожидается: 16, 25. Категория выбирается по названию через JOIN, а не по числу 2.
SELECT t.id, t.title, t.completed, t.priority, c.name AS category_name
FROM public.tasks AS t
JOIN public.categories AS c ON c.id = t.category_id
WHERE c.name = 'Проект'
  AND t.completed
ORDER BY t.id;
