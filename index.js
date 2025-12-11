const express = require('express');
const { Command } = require('commander');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
// Підключаємо бібліотеки для Swagger
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

const program = new Command();

program
  .requiredOption('-h, --host <host>', 'Адреса сервера')
  .requiredOption('-p, --port <port>', 'Порт сервера')
  .requiredOption('-c, --cache <path>', 'Шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

// Підготовка папки кешу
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

const app = express();

// --- НАЛАШТУВАННЯ SWAGGER ---
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Inventory API',
      version: '1.0.0',
      description: 'API для сервісу інвентаризації (Лабораторна робота №6)',
    },
    servers: [
      {
        url: `http://${options.host}:${options.port}`,
      },
    ],
  },
  apis: [__filename], // Вказуємо, що документація знаходиться в цьому ж файлі
};

const swaggerDocs = swaggerJsdoc(swaggerOptions);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Налаштування Multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, cachePath);
  },
  filename: function (req, file, cb) {
    const uniqueName = uuidv4() + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({ storage: storage });

const inventory = [];

// --- API МАРШРУТИ ---

/**
 * @swagger
 * components:
 * schemas:
 * Item:
 * type: object
 * required:
 * - id
 * - name
 * properties:
 * id:
 * type: string
 * description: Унікальний ID речі
 * name:
 * type: string
 * description: Назва речі
 * description:
 * type: string
 * description: Опис речі
 * photo:
 * type: string
 * description: Ім'я файлу фото
 */

/**
 * @swagger
 * /register:
 * post:
 * summary: Реєстрація нового пристрою
 * description: Додає нову річ у систему з фото.
 * requestBody:
 * content:
 * multipart/form-data:
 * schema:
 * type: object
 * properties:
 * inventory_name:
 * type: string
 * description:
 * type: string
 * photo:
 * type: string
 * format: binary
 * responses:
 * 201:
 * description: Успішно створено
 * 400:
 * description: Не вказано ім'я
 */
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

/**
 * @swagger
 * /inventory:
 * get:
 * summary: Отримання списку всіх речей
 * responses:
 * 200:
 * description: Список речей
 * content:
 * application/json:
 * schema:
 * type: array
 * items:
 * $ref: '#/components/schemas/Item'
 */
app.get('/inventory', (req, res) => {
  const result = inventory.map(item => ({
    ...item,
    photoUrl: item.photo ? `http://${options.host}:${options.port}/inventory/${item.id}/photo` : null
  }));
  res.json(result);
});

/**
 * @swagger
 * /inventory/{id}:
 * get:
 * summary: Отримання інформації про конкретну річ
 * parameters:
 * - in: path
 * name: id
 * required: true
 * schema:
 * type: string
 * responses:
 * 200:
 * description: Інформація про річ
 * 404:
 * description: Річ не знайдено
 */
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

/**
 * @swagger
 * /inventory/{id}/photo:
 * get:
 * summary: Отримання фото зображення конкретної речі
 * parameters:
 * - in: path
 * name: id
 * required: true
 * schema:
 * type: string
 * responses:
 * 200:
 * description: Зображення (image/jpeg)
 * 404:
 * description: Фото не знайдено
 */
app.get('/inventory/:id/photo', (req, res) => {
  const { id } = req.params;
  const item = inventory.find(i => i.id === id);

  if (!item || !item.photo) {
    return res.status(404).send('Photo not found');
  }

  const filePath = path.join(cachePath, item.photo);

  if (fs.existsSync(filePath)) {
    res.contentType('image/jpeg');
    res.sendFile(filePath);
  } else {
    res.status(404).send('File not found on disk');
  }
});

/**
 * @swagger
 * /inventory/{id}:
 * put:
 * summary: Оновлення імені або опису
 * parameters:
 * - in: path
 * name: id
 * required: true
 * schema:
 * type: string
 * requestBody:
 * content:
 * application/json:
 * schema:
 * type: object
 * properties:
 * inventory_name:
 * type: string
 * description:
 * type: string
 * responses:
 * 200:
 * description: Оновлено успішно
 * 404:
 * description: Річ не знайдено
 */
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

/**
 * @swagger
 * /inventory/{id}/photo:
 * put:
 * summary: Оновлення фото
 * parameters:
 * - in: path
 * name: id
 * required: true
 * schema:
 * type: string
 * requestBody:
 * content:
 * multipart/form-data:
 * schema:
 * type: object
 * properties:
 * photo:
 * type: string
 * format: binary
 * responses:
 * 200:
 * description: Фото оновлено
 * 404:
 * description: Річ не знайдено
 */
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

/**
 * @swagger
 * /inventory/{id}:
 * delete:
 * summary: Видалення речі
 * parameters:
 * - in: path
 * name: id
 * required: true
 * schema:
 * type: string
 * responses:
 * 200:
 * description: Видалено успішно
 * 404:
 * description: Річ не знайдено
 */
app.delete('/inventory/:id', (req, res) => {
  const { id } = req.params;
  const index = inventory.findIndex(i => i.id === id);

  if (index === -1) {
    return res.status(404).send('Item not found');
  }

  const deletedItem = inventory.splice(index, 1)[0];

  if (deletedItem.photo) {
    const filePath = path.join(cachePath, deletedItem.photo);
    fs.unlink(filePath, (err) => {
      if (err) console.error(`Не вдалося видалити файл: ${filePath}`);
    });
  }

  res.json({ message: `Item ${id} deleted successfully` });
});

// --- HTML ТА ПОШУК ---

app.get('/RegisterForm.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'RegisterForm.html'));
});

app.get('/SearchForm.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'SearchForm.html'));
});

// Функція-обробник пошуку
const searchHandler = (req, res) => {
  // Безпечна перевірка параметрів
  const id = (req.body && req.body.id) || req.query.id;
  
  const bodyHasPhoto = req.body && (req.body.has_photo || req.body.includePhoto);
  const queryHasPhoto = req.query.has_photo || req.query.includePhoto;
  
  const has_photo = bodyHasPhoto || queryHasPhoto;

  if (!id) {
     return res.status(400).send('ID is required');
  }

  const item = inventory.find(i => i.id === id);

  if (!item) {
    return res.status(404).send('Item not found');
  }

  const responseItem = { ...item };

  if ((has_photo === 'on' || has_photo === 'true' || has_photo === true) && responseItem.photo) {
     responseItem.description += ` (Photo URL: http://${options.host}:${options.port}/inventory/${item.id}/photo)`;
  }

  res.json(responseItem);
};

/**
 * @swagger
 * /search:
 * post:
 * summary: Пошук речі (завдання)
 * requestBody:
 * content:
 * application/x-www-form-urlencoded:
 * schema:
 * type: object
 * properties:
 * id:
 * type: string
 * has_photo:
 * type: string
 * description: 'on' щоб додати посилання на фото
 * responses:
 * 200:
 * description: Знайдена річ
 */
app.post('/search', searchHandler);
app.get('/search', searchHandler);

app.all('/search', (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
        res.status(405).send('Method Not Allowed');
    }
});

// Запуск сервера
app.listen(options.port, options.host, () => {
  console.log(`Сервер запущено на http://${options.host}:${options.port}`);
  console.log(`Документація доступна на http://${options.host}:${options.port}/docs`);
});