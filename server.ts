import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { apiRouter, oauthCallbackHandler } = require('./server-api.cjs');
const {
  obmlRouter,
  isOperaMiniRequest,
  getOrCreateSession,
  renderObmlWorkspace,
} = require('./server-obml.cjs');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '15mb' }));

app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  next();
});
app.use('/api', apiRouter);
app.use('/api', (req: Request, res: Response) => {
  res.status(404).json({
    ok: false,
    error: `Unknown API route: ${req.method} ${req.originalUrl}`,
  });
});

app.use('/obml', obmlRouter);
app.get(['/auth/callback', '/auth/callback/'], oauthCallbackHandler);

// Check root route for Opera Mini OBML / preview requests before static files
app.get('/', (req: Request, res: Response, next: NextFunction) => {
  if (isOperaMiniRequest(req)) {
    const session = getOrCreateSession(req, res);
    return renderObmlWorkspace(
      req,
      res,
      session,
      req.query?.notice,
      req.query?.error
    );
  }
  next();
});

// Serve static build from dist
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));

// SPA catch-all (Express 5 compatible)
app.get('/{*path}', (req: Request, res: Response) => {
  if (isOperaMiniRequest(req)) {
    const session = getOrCreateSession(req, res);
    return renderObmlWorkspace(
      req,
      res,
      session,
      req.query?.notice,
      req.query?.error
    );
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

// Express 5 JSON error handler so /api/* never emits HTML error pages
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  const isApi =
    (req.originalUrl || req.path || '').startsWith('/api') ||
    err?.type === 'entity.parse.failed';
  if (!isApi) return next(err);
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ ok: false, error: 'Malformed JSON request body' });
  }
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({ ok: false, error: 'Request payload too large' });
  }
  const status = Number(err?.status || err?.statusCode || 500);
  const safeStatus =
    status === 403
      ? 401
      : [502, 503, 504].includes(status)
        ? 500
        : status >= 400 && status < 600
          ? status
          : 500;
  return res.status(safeStatus).json({
    ok: false,
    error: err?.message || 'Internal API error',
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});
