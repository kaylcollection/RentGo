import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import health from './api/health.js';
import data from './api/data.js';
import motors from './api/motors.js';
import rentals from './api/rentals.js';
import reviews from './api/reviews.js';
import chats from './api/chats.js';
import users from './api/users.js';
import withdrawals from './api/withdrawals.js';
import state from './api/state.js';
import auth from './api/auth/[action].js';
import admin from './api/admin/[action].js';

try {
  process.loadEnvFile('.env');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const indexPath = fileURLToPath(new URL('./index.html', import.meta.url));
const bodyLimit = 5 * 1024 * 1024;
const routes = new Map([
  ['/api/health', health],
  ['/api/data', data],
  ['/api/motors', motors],
  ['/api/rentals', rentals],
  ['/api/reviews', reviews],
  ['/api/chats', chats],
  ['/api/users', users],
  ['/api/withdrawals', withdrawals],
  ['/api/state', state],
]);

function queryObject(url) {
  const query = {};
  for (const [key, value] of url.searchParams) {
    if (key in query) {
      query[key] = Array.isArray(query[key]) ? [...query[key], value] : [query[key], value];
    } else {
      query[key] = value;
    }
  }
  return query;
}

async function readJsonBody(req) {
  if (!String(req.headers['content-type'] || '').includes('application/json')) return {};

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > bodyLimit) {
      const error = new Error('Request body is too large.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must contain valid JSON.');
    error.statusCode = 400;
    throw error;
  }
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname.startsWith('/api/')) {
    let handler = routes.get(pathname);
    const query = queryObject(url);
    if (!handler) {
      const match = pathname.match(/^\/api\/(auth|admin)\/([^/]+)$/);
      if (match) {
        handler = match[1] === 'auth' ? auth : admin;
        query.action = decodeURIComponent(match[2]);
      }
    }
    if (!handler) return sendJson(res, 404, { error: 'API endpoint not found.' });

    req.query = query;
    req.body = await readJsonBody(req);
    res.status = (status) => {
      res.statusCode = status;
      return res;
    };
    res.send = (body) => res.end(body);
    await handler(req, res);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'HEAD') return res.end();
  res.end(await readFile(indexPath));
}

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) {
      sendJson(res, error.statusCode || 500, {
        error: error.statusCode ? error.message : 'Internal server error.',
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`RentGo listening on port ${port}`);
});
