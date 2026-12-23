'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { readStore, addStory, updateStoryUserFields } = require('./add-story');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 3456);
const WEB_DIR = path.join(__dirname, 'web');
const DATA_DIR = path.join(__dirname, 'data');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function createServer(baseDir = __dirname) {
  const webDir = path.join(baseDir, 'web');
  const dataDir = path.join(baseDir, 'data');
  const sseClients = new Set();

  let watchTimer = null;
  let watcher = null;

  function broadcastUpdate() {
    let count = 0;
    try {
      count = readStore(baseDir).stories.length;
    } catch {
      return;
    }
    const msg = `event: update\ndata: ${JSON.stringify({ count, ts: Date.now() })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(msg);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  if (fs.existsSync(dataDir)) {
    // Watch directory rather than file directly because atomic rename replaces the inode on Windows/POSIX.
    watcher = fs.watch(dataDir, (_event, filename) => {
      if (filename && !filename.includes('stories.json')) return;
      clearTimeout(watchTimer);
      watchTimer = setTimeout(broadcastUpdate, 150);
    });
    watcher.on('error', () => {});
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/api/health' && req.method === 'GET') {
      try {
        const store = readStore(baseDir);
        return sendJson(res, 200, { ok: true, count: store.stories.length });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (pathname === '/api/stories' && req.method === 'GET') {
      try {
        return sendJson(res, 200, readStore(baseDir));
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    }

    if (pathname === '/api/stories' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const saved = addStory(body, baseDir);
        broadcastUpdate();
        return sendJson(res, 201, saved);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    const patchMatch = pathname.match(/^\/api\/stories\/([^/]+)$/);
    if (patchMatch && req.method === 'PATCH') {
      try {
        const body = await readJsonBody(req);
        const updated = updateStoryUserFields(patchMatch[1], body, baseDir);
        if (!updated) return sendJson(res, 404, { error: 'Story not found' });
        broadcastUpdate();
        return sendJson(res, 200, updated);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      sseClients.add(res);
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 25000);
      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    // Serve static files from webDir
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      return res.end('Method Not Allowed');
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolvedWebDir = path.resolve(webDir);
    const fullPath = path.resolve(resolvedWebDir, relPath);
    if (fullPath !== resolvedWebDir && !fullPath.startsWith(resolvedWebDir + path.sep)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    fs.readFile(fullPath, (err, content) => {
      if (err) {
        res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    });
  });

  server.on('close', () => {
    clearTimeout(watchTimer);
    if (watcher) watcher.close();
    for (const res of sseClients) {
      try {
        res.end();
      } catch {}
    }
    sseClients.clear();
  });

  return server;
}

if (require.main === module) {
  const server = createServer(__dirname);
  server.listen(PORT, HOST, () => {
    console.log(`Curio running at http://localhost:${PORT}`);
  });
}

module.exports = { createServer };
