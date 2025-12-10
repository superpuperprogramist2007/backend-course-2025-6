const express = require('express');
const { Command } = require('commander');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

// --- 1. Налаштування CLI (Commander) ---
const program = new Command();

program
  .requiredOption('-h, --host <host>', 'Адреса сервера')
  .requiredOption('-p, --port <port>', 'Порт сервера')
  .requiredOption('-c, --cache <path>', 'Шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

// --- 2. Підготовка файлової системи ---
// Створення папки кешу, якщо її немає [cite: 41]
const cachePath = path.resolve(options.cache);
if (!fs.existsSync(cachePath)) {
  try {
    fs.mkdirSync(cachePath, { recursive: true });
    console.log(`Створено директорію для кешу: ${cachePath}`);
  } catch (err) {
    console.error(`Помилка при створенні директорії: ${err.message}`);
    process.exit(1);
  }
}

// --- 3. Налаштування Express та Middleware ---
const app = express();

app.use(express.json()); // Для обробки JSON тіла запиту
app.use(express.urlencoded({ extended: true })); // Для обробки даних з HTML форм (x-www-form-urlencoded)

// --- 4. Налаштування Multer (Завантаження файлів) ---
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, cachePath);
  },
  filename: function (req, file, cb) {
    // Генеруємо унікальне ім'я: UUID + розширення файлу
    const uniqueName = uuidv4() + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({ storage: storage });

// --- 5. База даних (in-memory) ---
const inventory = [];

// ==========================================
//                 МАРШРУТИ (API)
// ==========================================

// --- POST /register ---
// Реєстрація нового пристрою через веб форму.
app.post('/register', upload.single('photo'), (req, res) => {
  const { inventory_name, description } = req.body;

  if (!inventory_name) {
    return res.status(400).send('Bad Request: inventory_name is required');
  }

  const newItem = {
    id: uuidv4(),
    name: inventory_name,
    description: description || '',
    photo: req.file ? req.file.filename : null
  };

  inventory.push(newItem);

  res.status(201).json({
    message: 'Item registered successfully',
    id: newItem.id
  });
});

// --- GET /inventory ---
// Отримання списку всіх речей.
app.get('/inventory', (req, res) => {
  // Для списку повертаємо масив з повними даними та посиланням на зображення
  const result = inventory.map(item => ({
    ...item,
    photoUrl: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
  }));
  res.json(result);
});

// --- GET /inventory/:id ---
// Отримання інформації про конкретну річ.
app.get('/inventory/:id', (req, res) => {
  const { id } = req.params;
  const item = inventory.find(i => i.id === id);

  if (!item) {
    return res.status(404).send('Item not found');
  }

  res.json({
    ...item,
    photoUrl: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
  });
});

// --- GET /inventory/:id/photo ---
// Отримання файлу фотографії.
app.get('/inventory/:id/photo', (req, res) => {
  const { id } = req.params;
  const item = inventory.find(i => i.id === id);

  if (!item || !item.photo) {
    return res.status(404).send('Photo not found');
  }

  const filePath = path.join(cachePath, item.photo);

  if (fs.existsSync(filePath)) {
    // Встановлюємо правильний Content-Type (для простоти image/jpeg, як в прикладі) [cite: 82]
    res.contentType('image/jpeg'); 
    res.sendFile(filePath);
  } else {
    res.status(404).send('File not found on disk');
  }
});

// --- PUT /inventory/:id ---
// Оновлення імені або опису.
app.put('/inventory/:id', (req, res) => {
  const { id } = req.params;
  const { inventory_name, description } = req.body;

  const item = inventory.find(i => i.id === id);

  if (!item) {
    return res.status(404).send('Item not found');
  }

  if (inventory_name) item.name = inventory_name;
  if (description) item.description = description;

  res.json(item);
});

// --- PUT /inventory/:id/photo ---
// Оновлення фото[cite: 52].
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const { id } = req.params;
  const item = inventory.find(i => i.id === id);

  if (!item) {
    return res.status(404).send('Item not found');
  }

  if (!req.file) {
    return res.status(400).send('No file uploaded');
  }

  item.photo = req.file.filename;

  res.json({
    message: 'Photo updated successfully',
    photo: item.photo
  });
});

// --- DELETE /inventory/:id ---
// Видалення речі[cite: 57].
app.delete('/inventory/:id', (req, res) => {
  const { id } = req.params;
  const index = inventory.findIndex(i => i.id === id);

  if (index === -1) {
    return res.status(404).send('Item not found');
  }

  const deletedItem = inventory.splice(index, 1)[0];

  // Видаляємо фізичний файл (опціонально, але корисно)
  if (deletedItem.photo) {
    const filePath = path.join(cachePath, deletedItem.photo);
    fs.unlink(filePath, (err) => {
      if (err) console.error(`Не вдалося видалити файл: ${filePath}`);
    });
  }

  res.json({ message: `Item ${id} deleted successfully` });
});

// ==========================================
//           HTML ФОРМИ ТА ПОШУК
// ==========================================

// Віддача статичного файлу форми реєстрації [cite: 61]
app.get('/RegisterForm.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'RegisterForm.html'));
});

// Віддача статичного файлу форми пошуку [cite: 64]
app.get('/SearchForm.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'SearchForm.html'));
});

// Функція-обробник пошуку
// Вона універсальна: підтримує і POST (вимога PDF), і GET (вимога наданого HTML файлу)
const searchHandler = (req, res) => {
  // Отримуємо ID (з тіла для POST, з query для GET) [cite: 76]
  const id = req.body.id || req.query.id;
  
  // Отримуємо прапорець.
  // Методичка вимагає 'has_photo', HTML файл шле 'includePhoto'. Підтримуємо обидва.
  const has_photo = req.body.has_photo || req.query.has_photo || req.body.includePhoto || req.query.includePhoto;

  if (!id) {
     return res.status(400).send('ID is required');
  }

  const item = inventory.find(i => i.id === id);

  if (!item) {
    return res.status(404).send('Item not found'); [cite: 78]
  }

  // Створюємо копію об'єкта для відповіді
  const responseItem = { ...item };

  // Логіка додавання посилання на фото до опису [cite: 77]
  // HTML чекбокс передає 'on', якщо відмічений. 
  if ((has_photo === 'on' || has_photo === 'true' || has_photo === true) && responseItem.photo) {
     responseItem.description += ` (Photo URL: http://${options.host}:${options.port}/inventory/${item.id}/photo)`;
  }

  res.json(responseItem);
};

// Маршрути пошуку
app.post('/search', searchHandler); // Для відповідності методичці (POST x-www-form-urlencoded) [cite: 70]
app.get('/search', searchHandler);  // Для працездатності твого HTML файлу (GET)

// Обробка недозволених методів для пошуку [cite: 79]
app.all('/search', (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
        res.status(405).send('Method Not Allowed');
    }
});

// --- Запуск сервера ---
app.listen(options.port, options.host, () => {
  console.log(`Сервер запущено на http://${options.host}:${options.port}`);
});