import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const page = new URL('./public/index.html', import.meta.url);
const RESERVED = ['api'];

export function createApp(dbPath = 'snip.db') {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, url TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS clicks (code TEXT NOT NULL, at TEXT NOT NULL, referrer TEXT NOT NULL, device TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS clicks_code ON clicks(code);
  `);
  const find = db.prepare('SELECT * FROM links WHERE code = ?');

  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  async function readJson(req) {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 10_000) throw new Error('Request too large');
    }
    return JSON.parse(raw);
  }

  function referrerHost(value) {
    try { return new URL(value).hostname; } catch { return 'Direct'; }
  }

  async function handle(req, res) {
    const { pathname } = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(await readFile(page));
    }

    if (req.method === 'POST' && pathname === '/api/links') {
      // Requiring JSON stops other websites from posting plain forms here
      if (!req.headers['content-type']?.startsWith('application/json'))
        return send(res, 415, { error: 'Send JSON' });
      let url, alias;
      try {
        const body = await readJson(req);
        url = new URL(body.url);
        alias = String(body.alias ?? '').trim();
      } catch { return send(res, 400, { error: 'Enter a full URL, like https://example.com' }); }
      if (!['http:', 'https:'].includes(url.protocol))
        return send(res, 400, { error: 'Only http and https links work' });
      if (alias && (!/^[\w-]{3,30}$/.test(alias) || RESERVED.includes(alias)))
        return send(res, 400, { error: 'Use 3–30 letters, numbers, - or _ (not "api")' });
      let code = alias || randomBytes(4).toString('base64url');
      if (find.get(code)) return send(res, 409, { error: 'That alias is taken' });
      db.prepare('INSERT INTO links VALUES (?, ?, ?)').run(code, url.href, new Date().toISOString());
      return send(res, 201, { code, url: url.href });
    }

    if (req.method === 'GET' && pathname === '/api/links') {
      return send(res, 200, db.prepare(`
        SELECT l.code, l.url, COUNT(c.code) AS clicks FROM links l
        LEFT JOIN clicks c ON c.code = l.code
        GROUP BY l.code ORDER BY l.created DESC`).all());
    }

    const stats = pathname.match(/^\/api\/links\/([\w-]+)$/);
    if (req.method === 'GET' && stats) {
      const code = stats[1];
      if (!find.get(code)) return send(res, 404, { error: 'Link not found' });
      const group = (expr) => db.prepare(
        `SELECT ${expr} AS label, COUNT(*) AS count FROM clicks WHERE code = ? GROUP BY label`).all(code);
      return send(res, 200, {
        days: group('substr(at, 1, 10)'),
        referrers: group('referrer'),
        devices: group('device')
      });
    }

    const code = pathname.slice(1);
    const link = req.method === 'GET' && find.get(code);
    if (link) {
      const device = /Mobi|Android|iPhone/i.test(req.headers['user-agent'] ?? '') ? 'Mobile' : 'Desktop';
      db.prepare('INSERT INTO clicks VALUES (?, ?, ?, ?)')
        .run(code, new Date().toISOString(), referrerHost(req.headers.referer), device);
      // 302, not 301: browsers cache 301s and repeat clicks would go uncounted
      res.writeHead(302, { Location: link.url, 'Cache-Control': 'no-store' });
      return res.end();
    }
    send(res, 404, { error: 'Not found' });
  }

  const server = http.createServer((req, res) =>
    handle(req, res).catch((err) => {
      console.error(err);
      send(res, 500, { error: 'Something went wrong' });
    }));
  server.on('close', () => db.close());
  return server;
}
