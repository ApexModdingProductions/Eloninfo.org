import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { AnalyticsDurableObject } from '../backend/cloudflare/src/index.js';

class FakeKV {
  constructor() { this.values = new Map(); }
  async get(key, type) {
    const value = this.values.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) { this.values.set(key, value); }
  async delete(key) { this.values.delete(key); }
  async list({ prefix = '' } = {}) {
    return { keys: [...this.values.keys()].filter(key => key.startsWith(prefix)).map(name => ({ name })) };
  }
}

test('owner login rejects another website origin', async () => {
  const env = { SITE_ORIGIN: 'https://eloninfo.org', ADMIN_PASSCODE: 'local-test-passphrase', SESSION_SECRET: 'test-session-secret-long-enough-for-hmac', ADMIN_KV: new FakeKV() };
  const response = await worker.fetch(new Request('https://worker.test/api/admin/login', {
    method: 'POST', headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode: 'local-test-passphrase' })
  }), env);
  assert.equal(response.status, 403);
});

test('owner login issues a session and logout revokes it', async () => {
  const env = { SITE_ORIGIN: 'https://eloninfo.org', ADMIN_PASSCODE: 'local-test-passphrase', SESSION_SECRET: 'test-session-secret-long-enough-for-hmac', ADMIN_KV: new FakeKV() };
  const login = await worker.fetch(new Request('https://worker.test/api/admin/login', {
    method: 'POST', headers: { Origin: 'https://eloninfo.org', 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode: 'local-test-passphrase' })
  }), env);
  assert.equal(login.status, 200);
  const { token } = await login.json();
  assert.ok(token);
  const logout = await worker.fetch(new Request('https://worker.test/api/admin/logout', {
    method: 'POST', headers: { Origin: 'https://eloninfo.org', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}'
  }), env);
  assert.equal(logout.status, 200);
});

test('public analytics records aggregate counts without visitor identifiers', async () => {
  const values = new Map();
  const storage = {
    async get(key) { return values.get(key); },
    async put(key, value) { values.set(key, value); },
    async list({ prefix = '' } = {}) { return new Map([...values].filter(([key]) => key.startsWith(prefix))); },
    async delete(key) { values.delete(key); }
  };
  const analytics = new AnalyticsDurableObject({ storage }, {});
  const track = await analytics.fetch(new Request('https://analytics.internal/record', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'article_view', article_id: 'abc123', path: '/article.html', date: new Date().toISOString().slice(0, 10) })
  }));
  assert.equal(track.status, 202);
  const stats = await analytics.fetch(new Request('https://analytics.internal/stats'));
  const data = await stats.json();
  assert.equal(data.today.article_views, 1);
  assert.equal(data.today.page_views, 1);
  assert.equal(data.top_articles[0].id, 'abc123');
  assert.equal(JSON.stringify(data).includes('ip_address'), false);
});

import { editionSlot, runAutoEdition } from '../backend/cloudflare/src/index.js';

test('health endpoint reports configuration booleans only', async () => {
  const env = { SITE_ORIGIN: 'https://eloninfo.org', ADMIN_PASSCODE: 'local-test-passphrase', SESSION_SECRET: 'test-session-secret-long-enough-for-hmac', ADMIN_KV: new FakeKV() };
  const response = await worker.fetch(new Request('https://worker.test/'), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.configured.admin_passcode, true);
  assert.equal(body.configured.github_token, false);
  assert.ok(!JSON.stringify(body).includes('local-test-passphrase'));
});

test('www and apex origins are both allowed; others are not', async () => {
  const env = { SITE_ORIGIN: 'https://eloninfo.org', ADMIN_PASSCODE: 'local-test-passphrase', SESSION_SECRET: 'test-session-secret-long-enough-for-hmac', ADMIN_KV: new FakeKV() };
  for (const origin of ['https://eloninfo.org', 'https://www.eloninfo.org']) {
    const response = await worker.fetch(new Request('https://worker.test/api/admin/login', {
      method: 'OPTIONS', headers: { Origin: origin }
    }), env);
    assert.equal(response.status, 204, origin);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  }
  const bad = await worker.fetch(new Request('https://worker.test/api/admin/login', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env);
  assert.equal(bad.status, 403);
});

test('edition slots exist only in the Eastern midnight and noon hours', () => {
  assert.equal(editionSlot(new Date('2026-12-04T05:10:00Z')), '2026-12-04-00'); // 00:10 EST
  assert.equal(editionSlot(new Date('2026-12-04T17:02:00Z')), '2026-12-04-12'); // 12:02 EST
  assert.equal(editionSlot(new Date('2026-12-04T09:00:00Z')), '');
  assert.equal(editionSlot(new Date('2026-07-04T04:10:00Z')), '2026-07-04-00'); // 00:10 EDT
});

test('automatic edition dispatches once per window and retries after a failure', async () => {
  const kv = new FakeKV();
  const env = { ADMIN_KV: kv, GITHUB_TOKEN: 't', GITHUB_OWNER: 'o', GITHUB_REPO: 'r', GITHUB_WORKFLOW: 'daily-briefing.yml' };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), body: init?.body }); return new Response(null, { status: 204 }); };
  try {
    const noon = new Date('2026-12-04T17:05:00Z');
    assert.equal(await runAutoEdition(env, noon), 'dispatched');
    assert.equal(await runAutoEdition(env, new Date('2026-12-04T17:10:00Z')), 'already-dispatched');
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /actions\/workflows\/daily-briefing\.yml\/dispatches$/);
    assert.equal(JSON.parse(calls[0].body).inputs.requested_by, 'worker-cron');
    assert.equal(await runAutoEdition(env, new Date('2026-12-04T09:00:00Z')), 'outside-window');

    globalThis.fetch = async () => new Response('nope', { status: 500 });
    assert.equal(await runAutoEdition(env, new Date('2026-12-05T05:05:00Z')), 'failed');
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await runAutoEdition(env, new Date('2026-12-05T05:10:00Z')), 'dispatched');
    assert.equal(await runAutoEdition({ ...env, AUTO_EDITIONS: 'false' }, new Date('2026-12-06T17:05:00Z')), 'disabled');
  } finally { globalThis.fetch = realFetch; }
});
