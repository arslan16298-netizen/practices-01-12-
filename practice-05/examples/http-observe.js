// Задание 3: статус, Content-Type, форма тела и response.ok для шести запросов.
// Это временный инструмент наблюдения, в рабочие модули код не переносится.
const baseUrl = process.env.API_URL ?? "http://127.0.0.1:5505/api";
const paths = [
  "/health",
  "/tasks",
  "/tasks?completed=false&priority=high",
  "/tasks/25",
  "/tasks/999",
  "/categories",
];

function shape(payload) {
  if (payload === null || typeof payload !== "object") return typeof payload;
  return "{ " + Object.entries(payload).map(([key, value]) => {
    if (Array.isArray(value)) return `${key}: array(${value.length})`;
    if (value && typeof value === "object") return `${key}: { ${Object.keys(value).join(", ")} }`;
    return `${key}: ${typeof value}`;
  }).join(", ") + " }";
}

for (const path of paths) {
  const response = await fetch(baseUrl + path);
  const payload = await response.json();
  console.log(`GET /api${path}`);
  console.log(`  status=${response.status} ok=${response.ok} content-type=${response.headers.get("content-type")}`);
  console.log(`  тело: ${shape(payload)}`);
  if (Array.isArray(payload.data)) console.log(`  ids: [${payload.data.map((t) => t.id).join(", ")}]`);
  else if (payload.data) console.log(`  data: ${JSON.stringify(payload.data)}`);
  if (payload.error) console.log(`  error: ${JSON.stringify(payload.error)}`);
}
