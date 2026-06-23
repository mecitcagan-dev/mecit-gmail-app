const path = require('path');
const express = require('express');
const cookieSession = require('cookie-session');

// .env yukle (config.js zaten yukluyor ama server tek basina da calisabilsin).
require('./config');

const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const cronRoutes = require('./routes/cron');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

// Cloud Run TLS'i proxy'de sonlandirir; secure cookie icin proxy'ye guven.
app.set('trust proxy', 1);
app.use(express.json());

const sessionKey = process.env.SESSION_SECRET || 'mecit-gmail-dev-session';
app.use(
  cookieSession({
    name: 'sess',
    keys: [sessionKey],
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 gun
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
  })
);

app.use('/auth', authRoutes);
app.use('/api', dashboardRoutes);
app.use('/api/cron', cronRoutes);

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.use(express.static(path.join(__dirname, '..', 'public')));

// Merkezi hata yakalama.
app.use((err, req, res, next) => {
  console.error('HATA:', err.message);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`Gmail AI Dashboard ${PORT} portunda calisiyor (prod=${isProd}).`);
});
