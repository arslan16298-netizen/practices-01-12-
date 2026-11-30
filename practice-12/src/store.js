import { seedCategories, seedTasks } from './seed.js';
import { buildListTasksQuery, buildUpdateTaskQuery, taskColumns } from './query-builders.js';

const noFilters = { completed: null, priority: null, categoryId: null, q: '' };

export function createPostgresStore(pool) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('Требуется пул PostgreSQL.');

  return {
    async ping() {
      const result = await pool.query('SELECT 1 AS ok');
      return result.rows[0]?.ok === 1;
    },

    async listCategories() {
      const result = await pool.query('SELECT id, name FROM public.categories ORDER BY id');
      return result.rows;
    },

    async listTasks(filters = noFilters) {
      const query = buildListTasksQuery(filters);
      const result = await pool.query(query);
      return result.rows;
    },

    async getTask(id) {
      // id только параметром $1, в текст SQL не подставляется.
      const result = await pool.query(
        `SELECT ${taskColumns} FROM public.tasks WHERE id = $1`,
        [id],
      );
      return result.rows[0] ?? null;
    },

    async createTask(value) {
      // completed не передаю: DEFAULT false. id назначает identity.
      const result = await pool.query(
        `INSERT INTO public.tasks (title, priority, category_id)
VALUES ($1, $2, $3)
RETURNING ${taskColumns}`,
        [value.title, value.priority, value.categoryId],
      );
      return result.rows[0];
    },

    async updateTask(id, changes) {
      const result = await pool.query(buildUpdateTaskQuery(id, changes));
      // Пустой RETURNING: запись удалили между проверкой и UPDATE.
      return result.rows[0] ?? null;
    },

    async deleteTask(id) {
      const result = await pool.query('DELETE FROM public.tasks WHERE id = $1', [id]);
      return result.rowCount === 1;
    },

    async reset() {
      // Вся транзакция на ОДНОМ client: pool.query мог бы взять разные соединения.
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM public.tasks');
        await client.query('DELETE FROM public.categories');
        await client.query(
          `INSERT INTO public.categories (id, name)
SELECT * FROM unnest($1::integer[], $2::text[])`,
          [seedCategories.map(c => c.id), seedCategories.map(c => c.name)],
        );
        await client.query(
          `INSERT INTO public.tasks (id, title, completed, priority, category_id)
SELECT * FROM unnest($1::integer[], $2::text[], $3::boolean[], $4::text[], $5::integer[])`,
          [
            seedTasks.map(t => t.id),
            seedTasks.map(t => t.title),
            seedTasks.map(t => t.completed),
            seedTasks.map(t => t.priority),
            seedTasks.map(t => t.categoryId),
          ],
        );
        await client.query(
          "SELECT setval(pg_get_serial_sequence('public.categories', 'id'), (SELECT max(id) FROM public.categories), true)",
        );
        await client.query(
          "SELECT setval(pg_get_serial_sequence('public.tasks', 'id'), (SELECT max(id) FROM public.tasks), true)",
        );
        await client.query('COMMIT');
        return { reset: true, total: seedTasks.length };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
