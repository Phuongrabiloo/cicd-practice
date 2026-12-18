// Integration test: chạy với Postgres THẬT (CI dựng bằng service container).
// Bắt được loại lỗi unit test không thấy: sai SQL, thiếu migration, sai kiểu dữ liệu...
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createPostgresRepo } from '../../src/repo/postgres.js';

const url = process.env.DATABASE_URL;

test('todos are persisted in postgres', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new pg.Pool({ connectionString: url });
  try {
    const app = createApp({ repo: createPostgresRepo(pool) });

    const ready = await request(app).get('/ready');
    assert.equal(ready.status, 200);

    const created = await request(app).post('/todos').send({ title: 'from integration test' });
    assert.equal(created.status, 201);

    const { rows } = await pool.query('SELECT title FROM todos WHERE id = $1', [created.body.id]);
    assert.equal(rows[0].title, 'from integration test');
  } finally {
    await pool.end();
  }
});
