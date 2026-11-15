import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import apiRouter from './routes/api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(dependencies = {}) {
  const app = express();

  if (dependencies.db) {
    app.locals.db = dependencies.db;
  }
  if (dependencies.presenceLocks) {
    app.locals.presenceLocks = dependencies.presenceLocks;
  }
  if (dependencies.rootDir) {
    app.locals.rootDir = dependencies.rootDir;
  }
  if (dependencies.spawnFn) {
    app.locals.spawnFn = dependencies.spawnFn;
  }

  app.use(cors());
  app.use(express.json());
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  // 1. Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'antigravity-conversations-server'
    });
  });

  // 2. Mount API router
  app.use('/api', apiRouter);

  // 3. API 404 Guard: Ensure unknown API routes return JSON 404, never index.html
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      error: {
        message: `API endpoint not found: ${req.method} ${req.path}`,
        code: 'NOT_FOUND'
      }
    });
  });

  // 4. Production Static File & SPA Fallback
  const defaultDistDir = path.resolve(__dirname, '../../client/dist');
  const clientDistDir = dependencies.clientDistDir || defaultDistDir;
  const shouldServeStatic = dependencies.serveStatic !== false && fs.existsSync(clientDistDir);

  if (shouldServeStatic) {
    // Serve static frontend assets (css, js, images, fonts)
    app.use(express.static(clientDistDir));

    // SPA fallback: any non-API GET route returns index.html
    app.get('*', (req, res, next) => {
      const indexPath = path.join(clientDistDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        next();
      }
    });
  }

  // 5. Global Error Handler
  app.use((err, req, res, _next) => {
    console.error('Unhandled server error:', err);
    res.status(err.status || 500).json({
      error: {
        message: err.message || 'Internal Server Error',
        code: err.code || 'INTERNAL_ERROR'
      }
    });
  });

  return app;
}
