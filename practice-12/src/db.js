import { Pool } from 'pg';

export function createPool(connectionString) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });
  pool.on('error', error => console.error('Ошибка простаивающего подключения PostgreSQL:', error.message));
  return pool;
}

// Дополнительное задание: тайминг запросов без значений и секретов.
// В журнал попадает только первое слово SQL и таблица, параметры ($1…) не выводятся.
export function describeQuery(query) {
  const text = typeof query === 'string' ? query : query.text;
  const compact = text.replace(/\s+/g, ' ').trim();
  const command = compact.split(' ')[0].toUpperCase();
  const table = /\b(?:FROM|INTO|UPDATE)\s+(public\.\w+)/i.exec(compact)?.[1] ?? '';
  return table ? `${command} ${table}` : command;
}

export function withQueryTiming(pool, log = console.log, now = () => performance.now()) {
  return {
    async query(query, values) {
      const started = now();
      let outcome = 'ok';
      try {
        return await pool.query(query, values);
      } catch (error) {
        outcome = error?.code ? `error ${error.code}` : 'error';
        throw error;
      } finally {
        log(`[sql] ${describeQuery(query)} — ${(now() - started).toFixed(1)} мс (${outcome})`);
      }
    },
    connect: () => pool.connect(),
    end: () => pool.end(),
    on: (...args) => pool.on(...args),
  };
}
