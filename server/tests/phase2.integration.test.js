import { describe, it, expect } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import { createApp } from '../src/app.js';
import { PATHS } from '../src/config/paths.js';

describe('Phase 2 Live Storage API Integration Test', () => {
  const app = createApp();

  it('GET /api/conversations against real storage returns live 1,462+ conversations', async () => {
    if (!fs.existsSync(PATHS.cli.summariesDb)) return;

    const res = await request(app).get('/api/conversations?pageSize=5');
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBeGreaterThanOrEqual(1400);
    expect(res.body.data.length).toBe(5);

    const first = res.body.data[0];
    expect(first).toHaveProperty('conversation_id');
    expect(first).toHaveProperty('project_name');
    expect(first).toHaveProperty('step_count');
    expect(first).toHaveProperty('source');
  });

  it('GET /api/conversations/stats against real storage aggregates metrics', async () => {
    if (!fs.existsSync(PATHS.cli.summariesDb)) return;

    const res = await request(app).get('/api/conversations/stats');
    expect(res.status).toBe(200);
    expect(res.body.total_conversations).toBeGreaterThanOrEqual(1400);
    expect(res.body.source_distribution.cli).toBeGreaterThan(1000);
    expect(res.body.source_distribution.ide).toBeGreaterThan(100);
    expect(Array.isArray(res.body.top_projects)).toBe(true);
  });

  it('GET /api/projects against real storage discovers projects', async () => {
    if (!fs.existsSync(PATHS.cli.summariesDb)) return;

    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(200);
    expect(res.body.projects.length).toBeGreaterThan(0);
    expect(res.body.total).toBeGreaterThan(0);
  });
});
