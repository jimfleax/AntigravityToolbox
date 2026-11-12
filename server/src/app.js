import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import apiRouter from './routes/api.js';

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

  app.use(cors());
  app.use(express.json());
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'antigravity-conversations-server'
    });
  });

  // Mount API router
  app.use('/api', apiRouter);

  // Global Error Handler
  app.use((err, req, res, next) => {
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
