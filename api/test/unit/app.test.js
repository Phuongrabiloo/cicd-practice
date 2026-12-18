// Unit test: chạy trong vài mili-giây, không cần DB, không cần mạng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createMemoryRepo } from '../../src/repo/memory.js';

const makeApp = () => createApp({ repo: createMemoryRepo(), version: 'test-sha' });

test('GET /health returns ok', async () => {
  const res = await request(makeApp()).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('GET /version returns the build version', async () => {
  const res = await request(makeApp()).get('/version');
  assert.equal(res.body.version, 'test-sha');
});

test('POST /todos creates a todo', async () => {
  const app = makeApp();
  const created = await request(app).post('/todos').send({ title: '  learn CI  ' });
  assert.equal(created.status, 201);
  assert.equal(created.body.title, 'learn CI');

  const list = await request(app).get('/todos');
  assert.equal(list.body.length, 1);
});

test('POST /todos rejects empty title', async () => {
  const res = await request(makeApp()).post('/todos').send({ title: '' });
  assert.equal(res.status, 400);
});
