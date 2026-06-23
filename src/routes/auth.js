const crypto = require('crypto');
const express = require('express');
const { buildAuthUrl, exchangeCode } = require('../services/googleOAuth');
const userStore = require('../services/userStore');

const router = express.Router();

// "Google ile Baglan" - kullaniciyi Google izin ekranina yonlendir.
router.get('/google', async (req, res, next) => {
  try {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    const url = await buildAuthUrl(state);
    res.redirect(url);
  } catch (err) {
    next(err);
  }
});

// Google geri donus: code -> token -> kullanici kaydi -> oturum.
router.get('/callback', async (req, res, next) => {
  try {
    const { code, state, error } = req.query;
    if (error) return res.redirect(`/?error=${encodeURIComponent(error)}`);
    if (!code) return res.redirect('/?error=missing_code');
    if (!state || state !== req.session.oauthState) {
      return res.redirect('/?error=invalid_state');
    }
    req.session.oauthState = undefined;

    const { email, displayName, refreshToken } = await exchangeCode(code);
    if (!email) return res.redirect('/?error=no_email');

    await userStore.upsertUser({ email, displayName, refreshToken });
    req.session.userEmail = email;
    res.redirect('/');
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

module.exports = router;
