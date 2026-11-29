import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../src/app.js';
import { createTestDb } from './helpers/testDb.js';
import { clearStorageCache } from '../src/services/systemService.js';

describe('Storage API Integration Tests', () => {
  let app;
  let testDb;
  let tempDir;

  beforeEach(() => {
    testDb = createTestDb();
    tempDir = path.join(os.tmpdir(), `agy-storage-api-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    fs.mkdirSync(tempDir, { recursive: true });
    const mockSpawn = vi.fn().mockReturnValue({
      pid: 55555,
      on: vi.fn(),
      unref: vi.fn()
    });
    app = createApp({ db: testDb, rootDir: tempDir, spawnFn: mockSpawn });
    clearStorageCache();
  });

  afterEach(() => {
    if (testDb && testDb.close) {
      try { testDb.close(); } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    clearStorageCache();
  });

  it('GET /api/system/storage returns 200 and valid schema with 8 categories', async () => {
    const res = await request(app).get('/api/system/storage');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.total_bytes).toBeDefined();
    expect(res.body.total_formatted).toBeDefined();
    expect(Array.isArray(res.body.categories)).toBe(true);
    expect(res.body.categories).toHaveLength(8);
  });

  it('POST /api/system/storage/clean handles dryRun and execution', async () => {
    const tmpDir = path.join(tempDir, 'tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'dummy.txt'), 'hello world');

    // Dry Run
    const dryRes = await request(app)
      .post('/api/system/storage/clean')
      .send({ target: 'tmp', dryRun: true });

    expect(dryRes.status).toBe(200);
    expect(dryRes.body.dryRun).toBe(true);
    expect(dryRes.body.files_affected).toBe(1);

    // Live Clean
    const liveRes = await request(app)
      .post('/api/system/storage/clean')
      .send({ target: 'tmp', dryRun: false });

    expect(liveRes.status).toBe(200);
    expect(liveRes.body.dryRun).toBe(false);
    expect(liveRes.body.files_affected).toBe(1);
    expect(fs.existsSync(path.join(tmpDir, 'dummy.txt'))).toBe(false);
  });

  it('POST /api/operations/open-directory validates input and responds', async () => {
    const invalidRes = await request(app)
      .post('/api/operations/open-directory')
      .send({ path: '' });
    expect(invalidRes.status).toBe(400);

    const forbiddenRes = await request(app)
      .post('/api/operations/open-directory')
      .send({ path: '/etc' });
    expect(forbiddenRes.status).toBe(403);

    const validRes = await request(app)
      .post('/api/operations/open-directory')
      .send({ path: tempDir });
    expect(validRes.status).toBe(200);
    expect(validRes.body.success).toBe(true);
  });
});
