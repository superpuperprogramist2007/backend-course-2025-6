const express = require('express');
const { Command } = require('commander');
const fs = require('fs');
const path = require('path');

// Ініціалізація програми Commander
const program = new Command();

// 1. Налаштування аргументів командного рядка
program
  .requiredOption('-h, --host <host>', 'Адреса сервера')
  .requiredOption('-p, --port <port>', 'Порт сервера')
  .requiredOption('-c, --cache <path>', 'Шлях до директорії кешу');

// Парсимо аргументи
program.parse(process.argv);

// Отримуємо значення аргументів
const options = program.opts();

// 2. Перевірка та створення папки для кешу
// Якщо передано шлях до директорії якої не існує, програма має її створити 
const cachePath = path.resolve(options.cache);

if (!fs.existsSync(cachePath)) {
  try {
    fs.mkdirSync(cachePath, { recursive: true });
    console.log(`Створено директорію для кешу: ${cachePath}`);
  } catch (err) {
    console.error(`Помилка при створенні директорії: ${err.message}`);
    process.exit(1);
  }
} else {
    console.log(`Використовується існуюча директорія кешу: ${cachePath}`);
}

// 3. Запуск сервера
const app = express();

// Middleware для парсингу JSON (знадобиться пізніше)
app.use(express.json());

// Запускаємо сервер
// Значення параметрів --host, --port передаються у метод listen 
app.listen(options.port, options.host, () => {
  console.log(`Сервер запущено на http://${options.host}:${options.port}`);
});