const express = require('express');
const { Command } = require('commander');
const fs = require('fs');
const path = require('path');
const multer = require('multer'); // Для завантаження файлів
const { v4: uuidv4 } = require('uuid'); // Для генерації ID

const program = new Command();

program
  .requiredOption('-h, --host <host>', 'Адреса сервера')
  .requiredOption('-p, --port <port>', 'Порт сервера')
  .requiredOption('-c, --cache <path>', 'Шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

// Створення папки кешу (код з попереднього кроку)
const cachePath = path.resolve(options.cache);
if (!fs.existsSync(cachePath)) {
    fs.mkdirSync(cachePath, { recursive: true });
}

const app = express();
app.use(express.json());

// --- НОВИЙ КОД ---

// 1. "База даних" у пам'яті
const inventory = [];

// 2. Налаштування Multer (для збереження фото у папку cache)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, cachePath); // Зберігаємо у папку, передану в аргументах
  },
  filename: function (req, file, cb) {
    // Генеруємо унікальне ім'я файлу: ID + розширення
    const uniqueName = uuidv4() + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({ storage: storage });

// 3. Реалізація POST /register
// Опис: Реєстрація нового пристрою через веб форму[cite: 48].
// Приймає multipart/form-data. Поля: inventory_name, description, photo.
app.post('/register', upload.single('photo'), (req, res) => {
  const { inventory_name, description } = req.body;

  // Валідація: Якщо ім'я не задано, повертаємо 400 [cite: 48]
  if (!inventory_name) {
    return res.status(400).send('Bad Request: inventory_name is required');
  }

  // Створюємо об'єкт нової речі
  const newItem = {
    id: uuidv4(),
    name: inventory_name,
    description: description || '',
    photo: req.file ? req.file.filename : null // Зберігаємо лише ім'я файлу
  };

  // Додаємо у "базу"
  inventory.push(newItem);

  // Повертаємо код 201 (Created) [cite: 80]
  res.status(201).json({
    message: 'Item registered successfully',
    id: newItem.id
  });
});

// --- КІНЕЦЬ НОВОГО КОДУ ---
// 4. Реалізація GET /inventory
// Опис: Отримання списку всіх інвентаризованих речей.
app.get('/inventory', (req, res) => {
  // Повертаємо весь масив як JSON
  res.json(inventory);
});

// 5. Реалізація GET /inventory/:id
// Опис: Отримання інформації про конкретну річ.
app.get('/inventory/:id', (req, res) => {
  const { id } = req.params;
  const item = inventory.find(i => i.id === id);

  // Якщо річ не знайдено — повертаємо 404
  if (!item) {
    return res.status(404).send('Item not found');
  }

  // Повертаємо знайдений об'єкт
  res.json(item);
});

// 6. Реалізація GET /inventory/:id/photo
// Опис: Отримання фото зображення конкретної речі.
app.get('/inventory/:id/photo', (req, res) => {
  const { id } = req.params;
  const item = inventory.find(i => i.id === id);

  if (!item || !item.photo) {
    return res.status(404).send('Photo not found');
  }

  // Формуємо повний шлях до файлу в папці кешу
  const filePath = path.join(cachePath, item.photo);

  // Перевіряємо чи файл фізично існує і відправляємо його
  if (fs.existsSync(filePath)) {
    res.sendFile(filePath);
  } else {
    res.status(404).send('File not found on disk');
  }
});

app.listen(options.port, options.host, () => {
  console.log(`Сервер запущено на http://${options.host}:${options.port}`);
});