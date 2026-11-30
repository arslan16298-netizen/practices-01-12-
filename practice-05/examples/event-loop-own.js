// Мой вариант эксперимента: к исходному примеру добавлен ещё один
// обработчик Promise (метка G), зарегистрированный ПОСЛЕ вызова async-функции.
const log = (label) => console.log(label);

log("A: синхронный код");

setTimeout(() => {
  log("F: задача таймера");
}, 0);

Promise.resolve().then(() => {
  log("D: обработчик Promise");
});

async function demonstrateAwait() {
  log("B: начало async-функции");
  await null;
  log("E: продолжение после await");
}

demonstrateAwait();

// Добавлено мной: третья микрозадача, она встаёт в очередь после E.
Promise.resolve().then(() => {
  log("G: мой обработчик Promise");
});

log("C: конец синхронного кода");
