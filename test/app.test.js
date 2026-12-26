import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';

test('shortens, redirects, counts clicks and rejects bad input', async (t) => {
  const server = createApp(':memory:').listen(0);
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const create = (body) => fetch(base + '/api/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });

  assert.equal((await create({ url: 'https://example.com', alias: 'demo' })).status, 201);
  assert.equal((await create({ url: 'https://example.com', alias: 'demo' })).status, 409);
  assert.equal((await create({ url: 'javascript:alert(1)' })).status, 400);

  const hit = await fetch(base + '/demo', { redirect: 'manual' });
  assert.equal(hit.status, 302);
  assert.equal(hit.headers.get('location'), 'https://example.com/');

  const stats = await (await fetch(base + '/api/links/demo')).json();
  assert.equal(stats.days[0].count, 1);
  assert.equal(stats.referrers[0].label, 'Direct');
});
