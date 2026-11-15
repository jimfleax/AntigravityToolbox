import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../src/app.js';

describe('Skills REST Endpoints (/api/skills)', () => {
  let tempDir;
  let userConfigSkillsDir;
  let builtinSkillsDir;
  let app;
  let mockSpawn;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-skills-ep-test-'));
    userConfigSkillsDir = path.join(tempDir, 'config', 'skills');
    builtinSkillsDir = path.join(tempDir, 'antigravity-cli', 'builtin', 'skills');

    fs.mkdirSync(userConfigSkillsDir, { recursive: true });
    fs.mkdirSync(builtinSkillsDir, { recursive: true });

    // Seed User skill
    const userSkillDir = path.join(userConfigSkillsDir, 'react-expert');
    fs.mkdirSync(userSkillDir, { recursive: true });
    fs.writeFileSync(
      path.join(userSkillDir, 'SKILL.md'),
      `---
name: react-expert
description: Modern React 19 architecture and hooks
---
# React Best Practices`
    );

    // Seed Builtin skill
    const builtinSkillDir = path.join(builtinSkillsDir, 'docker-tools');
    fs.mkdirSync(builtinSkillDir, { recursive: true });
    fs.writeFileSync(
      path.join(builtinSkillDir, 'SKILL.md'),
      `---
name: docker-tools
description: Containerization and Docker Compose setup
---
# Docker Helper`
    );

    mockSpawn = vi.fn().mockReturnValue({
      pid: 99991,
      on: vi.fn(),
      unref: vi.fn()
    });

    app = createApp({
      rootDir: tempDir,
      spawnFn: mockSpawn
    });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  });

  describe('GET /api/skills', () => {
    it('returns 200 with list of skills, pagination, and stats', async () => {
      const res = await request(app).get('/api/skills');
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('data');
      expect(res.body).toHaveProperty('pagination');
      expect(res.body).toHaveProperty('stats');

      expect(res.body.pagination.total).toBe(2);
      expect(res.body.stats.total).toBe(2);
      expect(res.body.stats.userCount).toBe(1);
      expect(res.body.stats.builtinCount).toBe(1);

      const reactSkill = res.body.data.find(s => s.name === 'react-expert');
      expect(reactSkill).toBeDefined();
      expect(reactSkill.source).toBe('user');
      expect(reactSkill.description).toBe('Modern React 19 architecture and hooks');
    });

    it('filters by source=user and source=builtin', async () => {
      const userRes = await request(app).get('/api/skills?source=user');
      expect(userRes.status).toBe(200);
      expect(userRes.body.pagination.total).toBe(1);
      expect(userRes.body.data[0].name).toBe('react-expert');

      const builtinRes = await request(app).get('/api/skills?source=builtin');
      expect(builtinRes.status).toBe(200);
      expect(builtinRes.body.pagination.total).toBe(1);
      expect(builtinRes.body.data[0].name).toBe('docker-tools');
    });

    it('filters by search term', async () => {
      const res = await request(app).get('/api/skills?search=docker');
      expect(res.status).toBe(200);
      expect(res.body.pagination.total).toBe(1);
      expect(res.body.data[0].name).toBe('docker-tools');
    });

    it('sorts by name desc', async () => {
      const res = await request(app).get('/api/skills?sort=name&order=desc');
      expect(res.status).toBe(200);
      expect(res.body.data[0].name).toBe('react-expert');
      expect(res.body.data[1].name).toBe('docker-tools');
    });

    it('validates invalid page and pageSize parameters with 400', async () => {
      const res1 = await request(app).get('/api/skills?page=0');
      expect(res1.status).toBe(400);
      expect(res1.body.error.code).toBe('INVALID_QUERY_PARAMS');

      const res2 = await request(app).get('/api/skills?pageSize=101');
      expect(res2.status).toBe(400);
      expect(res2.body.error.code).toBe('INVALID_QUERY_PARAMS');
    });
  });

  describe('GET /api/skills/content', () => {
    it('returns 200 with skill content and parsed frontmatter', async () => {
      const skillFile = path.join(userConfigSkillsDir, 'react-expert', 'SKILL.md');
      const res = await request(app).get(`/api/skills/content?path=${encodeURIComponent(skillFile)}`);

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('react-expert');
      expect(res.body.description).toBe('Modern React 19 architecture and hooks');
      expect(res.body.source).toBe('user');
      expect(res.body.content).toContain('# React Best Practices');
      expect(res.body.size).toBeGreaterThan(0);
      expect(res.body.modified_at).toBeDefined();
    });

    it('returns 400 when path query parameter is missing', async () => {
      const res = await request(app).get('/api/skills/content');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_QUERY_PARAMS');
    });

    it('returns 403 FORBIDDEN_PATH on directory traversal attack', async () => {
      const res = await request(app).get('/api/skills/content?path=../../../../etc/passwd');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN_PATH');
    });

    it('returns 404 SKILL_NOT_FOUND when file does not exist', async () => {
      const nonExistent = path.join(userConfigSkillsDir, 'ghost-skill', 'SKILL.md');
      const res = await request(app).get(`/api/skills/content?path=${encodeURIComponent(nonExistent)}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SKILL_NOT_FOUND');
    });
  });
});
