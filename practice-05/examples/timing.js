// Задание 7: временный эксперимент. Два независимых запроса к /debug/delay
// по 300 мс: последовательно (два await) и совместно (Promise.all).
// В рабочий код искусственные задержки не попадают.
import { createApiClient } from "../src/api-client.js";

const baseUrl = process.env.API_URL ?? "http://127.0.0.1:5505/api";
const client = createApiClient({ baseUrl, timeoutMs: 3000 });
const delay = { query: { ms: 300 } };

async function sequential() {
  const start = performance.now();
  await client.requestJson("/debug/delay", delay);
  await client.requestJson("/debug/delay", delay);
  return performance.now() - start;
}

async function together() {
  const start = performance.now();
  const first = client.requestJson("/debug/delay", delay);
  const second = client.requestJson("/debug/delay", delay);
  await Promise.all([first, second]);
  return performance.now() - start;
}

// Один «прогревочный» запрос, чтобы первое соединение не искажало замер.
await client.requestJson("/health");

for (let run = 1; run <= 3; run += 1) {
  const a = await sequential();
  const b = await together();
  console.log(`Запуск ${run}: последовательно ${a.toFixed(1)} мс; Promise.all ${b.toFixed(1)} мс`);
}
