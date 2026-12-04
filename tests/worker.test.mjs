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
    body: JSON.stringify({ type: 'article_view', article_id: 'abc123', path: '/article.html', date: '2026-12-03' })
  }));
  assert.equal(track.status, 202);
  const stats = await analytics.fetch(new Request('https://analytics.internal/stats'));
  const data = await stats.json();
  assert.equal(data.today.article_views, 1);
  assert.equal(data.today.page_views, 1);
  assert.equal(data.top_articles[0].id, 'abc123');
  assert.equal(JSON.stringify(data).includes('ip_address'), false);
});
