const express = require('express');
const path = require('path');
const { apiRouter, oauthCallbackHandler } = require('./server-api.cjs');
const { obmlRouter, isOperaMiniRequest, getOrCreateSession, renderObmlWorkspace } = require('./server-obml.cjs');

const app = express();
const PORT = 3000;

app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '15mb' }));

app.use('/api', apiRouter);
app.use('/obml', obmlRouter);
app.get(['/auth/callback', '/auth/callback/'], oauthCallbackHandler);

// Check root route for Opera Mini OBML / preview requests before static files
app.get('/', (req, res, next) => {
  if (isOperaMiniRequest(req)) {
    const session = getOrCreateSession(req, res);
    return renderObmlWorkspace(req, res, session, req.query?.notice, req.query?.error);
  }
  next();
});

// Serve static build from dist
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));

// SPA catch-all (Express 5 compatible)
app.get('/{*path}', (req, res) => {
  if (isOperaMiniRequest(req)) {
    const session = getOrCreateSession(req, res);
    return renderObmlWorkspace(req, res, session, req.query?.notice, req.query?.error);
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});

