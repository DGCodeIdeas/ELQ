const express = require('express');
const { apiRouter, oauthCallbackHandler } = require('./server-api.cjs');
const { obmlRouter } = require('./server-obml.cjs');

const app = express();
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '15mb' }));

// Enable CORS for safety
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use('/api', apiRouter);
app.use('/obml', obmlRouter);
app.get(['/auth/callback', '/auth/callback/'], oauthCallbackHandler);

try {
  const server = app.listen(3001, '127.0.0.1', () => {
    console.log('[API Proxy] Server listening on http://127.0.0.1:3001');
  });
  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') {
      console.error('[API Proxy] Server error:', err);
    }
  });
} catch (e) {
  console.warn('[API Proxy] Listen exception:', e);
}

module.exports = {
  '/api': {
    target: 'http://127.0.0.1:3001',
    changeOrigin: true,
    secure: false
  },
  '/obml': {
    target: 'http://127.0.0.1:3001',
    changeOrigin: true,
    secure: false
  },
  '/auth/callback': {
    target: 'http://127.0.0.1:3001',
    changeOrigin: true,
    secure: false
  }
};
