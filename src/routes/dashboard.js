const express = require('express');
const userStore = require('../services/userStore');
const { syncUser } = require('../services/syncService');

const router = express.Router();

function requireAuth(req, res, next) {
  if (!req.session || !req.session.userEmail) {
    return res.status(401).json({ error: 'Oturum yok. Once Google ile baglanin.' });
  }
  next();
}

// Oturumdaki kullanicinin bilgileri (UI baslik + durum icin).
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await userStore.getUser(req.session.userEmail);
    if (!user) {
      req.session = null;
      return res.status(401).json({ error: 'Kullanici bulunamadi.' });
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

// Son kaydedilmis analiz snapshot'i (Gmail'e gitmeden hizli goster).
router.get('/snapshot', requireAuth, async (req, res, next) => {
  try {
    const snapshot = await userStore.getSnapshot(req.session.userEmail);
    res.json({ snapshot: snapshot || null });
  } catch (err) {
    next(err);
  }
});

// Manuel senkron: simdi Gmail'i cek, analiz et, snapshot guncelle.
router.post('/sync', requireAuth, async (req, res, next) => {
  try {
    const user = await userStore.getUser(req.session.userEmail);
    if (!user || !user.hasToken) {
      return res.status(400).json({ error: 'Gmail baglantisi yok; yeniden baglanin.' });
    }
    const snapshot = await syncUser(user);
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
