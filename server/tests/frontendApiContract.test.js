import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../src/app.js';
import { createTestDb } from './helpers/testDb.js';

describe('Frontend API Contract Verification (All 11 Endpoints)', () => {
  let app;
  let testDb;
  let tempDir;
  let mockPresenceLocks;

  beforeEach(() => {
    testDb = createTestDb();
    mockPresenceLocks = new Set(['conv-root-1']);
    tempDir = path.join(os.tmpdir(), `agy-contract-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    fs.mkdirSync(tempDir, { recursive: true });

    // Seed mock transcript for conv-root-1
    const brainDir = path.join(tempDir, 'antigravity-cli', 'brain', 'conv-root-1', '.system_generated', 'logs');
    fs.mkdirSync(brainDir, { recursive: true });
    fs.writeFileSync(
      path.join(brainDir, 'transcript.jsonl'),
      [
        JSON.stringify({
          type: 'USER_INPUT',
          content: '<USER_REQUEST>Contract test turn 1</USER_REQUEST>',
          created_at: '2026-11-12T17:55:00Z'
        }),
        JSON.stringify({
          type: 'PLANNER_RESPONSE',
          content: 'Contract test response 1',
          thinking: 'Reasoning about contracts',
          tool_calls: [{ name: 'run_command', args: { CommandLine: 'npm test' } }],
          created_at: '2026-11-12T17:56:00Z'
        })
      ].join('\n')
    );

    // Seed an artifact
    const artifactDir = path.join(tempDir, 'antigravity-cli', 'brain', 'conv-root-1');
    fs.writeFileSync(path.join(artifactDir, 'task.md'), '# Contract Task\nVerify API shapes.');

    app = createApp({
      db: testDb,
      presenceLocks: mockPresenceLocks,
      rootDir: tempDir
    });
  });

  afterEach(() => {
    if (testDb && testDb.close) {
      try { testDb.close(); } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('1. GET /api/search matches search contract', async () => {
    const res = await request(app).get('/api/search?q=test');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body).toHaveProperty('pagination');
    expect(res.body.pagination).toHaveProperty('total');
    expect(res.body.pagination).toHaveProperty('page');
    expect(res.body.pagination).toHaveProperty('pageSize');
  });

  it('2. GET /api/conversations/stats matches stats contract', async () => {
    const res = await request(app).get('/api/conversations/stats');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('total_conversations');
    expect(res.body).toHaveProperty('total_steps');
    expect(res.body).toHaveProperty('active_presence_count');
    expect(res.body).toHaveProperty('source_distribution');
    expect(res.body).toHaveProperty('top_projects');
  });

  it('3. GET /api/conversations/:id/tree matches tree contract', async () => {
    const res = await request(app).get('/api/conversations/conv-root-1/tree');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('conversation_id', 'conv-root-1');
    expect(res.body).toHaveProperty('children');
    expect(Array.isArray(res.body.children)).toBe(true);
  });

  it('4. GET /api/conversations/:id/transcript matches transcript contract', async () => {
    const res = await request(app).get('/api/conversations/conv-root-1/transcript');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('conversation_id', 'conv-root-1');
    expect(res.body).toHaveProperty('turns');
    expect(Array.isArray(res.body.turns)).toBe(true);
    expect(res.body.turns[0]).toHaveProperty('role', 'user');
    expect(res.body.turns[0]).toHaveProperty('content');
    expect(res.body.turns[1]).toHaveProperty('role', 'assistant');
  });

  it('5. GET /api/conversations/:id/artifacts matches artifacts contract', async () => {
    const res = await request(app).get('/api/conversations/conv-root-1/artifacts');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('conversation_id', 'conv-root-1');
    expect(res.body).toHaveProperty('artifacts');
    expect(Array.isArray(res.body.artifacts)).toBe(true);
  });

  it('6. GET /api/conversations/:id/export matches export contract', async () => {
    const resMarkdown = await request(app).get('/api/conversations/conv-root-1/export?format=markdown');
    expect(resMarkdown.status).toBe(200);
    expect(resMarkdown.headers['content-type']).toContain('text/markdown');

    const resJson = await request(app).get('/api/conversations/conv-root-1/export?format=json');
    expect(resJson.status).toBe(200);
    expect(resJson.headers['content-type']).toContain('application/json');
    expect(resJson.body).toHaveProperty('metadata');
    expect(resJson.body.metadata).toHaveProperty('conversation_id', 'conv-root-1');
    expect(resJson.body).toHaveProperty('turns');
  });

  it('7. GET /api/conversations/:id matches single conversation contract', async () => {
    const res = await request(app).get('/api/conversations/conv-root-1');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('conversation_id', 'conv-root-1');
    expect(res.body).toHaveProperty('has_presence_lock');
    expect(res.body).toHaveProperty('operations');
    expect(res.body.operations).toHaveProperty('resume_command');
  });

  it('8. POST /api/conversations/:id/launch matches launch contract', async () => {
    const res = await request(app).post('/api/conversations/conv-root-1/launch');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(res.body).toHaveProperty('conversation_id', 'conv-root-1');
    expect(res.body).toHaveProperty('command');
  });

  it('9. DELETE /api/conversations/:id matches delete contract and 409 conflict handling', async () => {
    // Locked conversation without force should return 409
    const resLocked = await request(app).delete('/api/conversations/conv-root-1');
    expect(resLocked.status).toBe(409);
    expect(resLocked.body.error).toHaveProperty('code', 'PRESENCE_LOCKED');

    // Locked conversation with force=true should delete
    const resForce = await request(app).delete('/api/conversations/conv-root-1?force=true');
    expect(resForce.status).toBe(200);
    expect(resForce.body).toHaveProperty('success', true);
    expect(resForce.body).toHaveProperty('conversation_id', 'conv-root-1');
  });

  it('10. GET /api/conversations matches list conversations contract', async () => {
    const res = await request(app).get('/api/conversations?page=1&pageSize=10');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body).toHaveProperty('pagination');
    expect(res.body.pagination).toHaveProperty('total');
    expect(res.body.pagination).toHaveProperty('page', 1);
  });

  it('11. GET /api/projects matches projects contract', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('projects');
    expect(Array.isArray(res.body.projects)).toBe(true);
  });

  it('12. GET /api/artifacts matches global artifacts catalog contract', async () => {
    const res = await request(app).get('/api/artifacts');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body).toHaveProperty('pagination');
    expect(res.body).toHaveProperty('stats');
    expect(res.body.pagination).toHaveProperty('total');
  });

  it('13. GET /api/artifacts/content matches artifact content reader contract', async () => {
    const res = await request(app).get('/api/artifacts/content?conversationId=conv-root-1&path=task.md');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('conversation_id', 'conv-root-1');
    expect(res.body).toHaveProperty('name', 'task.md');
    expect(res.body).toHaveProperty('content');
    expect(res.body.content).toContain('Contract Task');
  });

  it('14. GET /api/artifacts/raw matches artifact raw stream contract', async () => {
    const res = await request(app).get('/api/artifacts/raw?conversationId=conv-root-1&path=task.md');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/markdown');
    expect(res.text).toContain('Contract Task');
  });
});
