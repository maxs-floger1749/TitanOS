const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

// Настройки сервера
const PORT = 8080;
const HOST = 'localhost';

// MIME типы
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg'
};

// Создание сервера
const server = http.createServer((req, res) => {
  console.log(`${req.method} ${req.url}`);
  
  // Обработка CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // Определение пути к файлу
  const parsedUrl = url.parse(req.url);
  let filePath = '.' + parsedUrl.pathname;
  
  // Обработка корневого пути
  if (filePath === './') {
    filePath = './index.html';
  }

  // Разрешенные пути для предотвращения directory traversal
  const safeFilePath = path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, '');
  
  const extname = String(path.extname(safeFilePath)).toLowerCase();
  const contentType = MIME_TYPES[extname] || 'application/octet-stream';

  fs.readFile(safeFilePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        // Если файл не найден, пробуем index.html для SPA
        fs.readFile('./index.html', (err, content) => {
          if (err) {
            res.writeHead(500);
            res.end(`Ошибка сервера: ${err.code}`);
          } else {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(content, 'utf-8');
          }
        });
      } else {
        res.writeHead(500);
        res.end(`Ошибка сервера: ${error.code}`);
      }
    } else {
      // Если это директория - добавляем index.html
      fs.stat(safeFilePath, (err, stats) => {
        if (err) {
          res.writeHead(500);
          res.end(`Ошибка сервера: ${err.code}`);
          return;
        }
        
        if (stats.isDirectory()) {
          const indexFile = path.join(safeFilePath, 'index.html');
          fs.readFile(indexFile, (err, content) => {
            if (err) {
              res.writeHead(403, { 'Content-Type': 'text/plain' });
              res.end('Доступ к директориям запрещен');
            } else {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(content, 'utf-8');
            }
          });
        } else {
          // Отдача файла
          res.writeHead(200, { 'Content-Type': contentType });
          res.end(content, 'utf-8');
        }
      });
    }
  });
});

// Запуск сервера
server.listen(PORT, HOST, () => {
  console.log(`🚀 RSLN v6.0 запущен на http://${HOST}:${PORT}`);
  console.log('Для открытия в браузере: http://localhost:8080');
});