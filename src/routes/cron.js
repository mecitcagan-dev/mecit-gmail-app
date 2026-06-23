const express = require('express');
const { syncAll } = require('../services/syncService');

const router = express.Router();

// Cloud Scheduler -> tum etkin kullanicilari senkronla.
// X-Cron-Secret basligi ile korunur (Scheduler disindan cagrilamaz).
router.post('/sync', async (req, res, next) => {
  try {
    const expected = process.env.CRON_SECRET;
    if (expected) {
      const provided = req.get('X-Cron-Secret');
      if (provided !== expected) {
        return res.status(403).json({ error: 'Yetkisiz.' });
      }
    }
    const results = await syncAll({ concurrency: 3 });
    const ok = results.filter((r) => r.ok).length;
    console.log(`[cron] ${ok}/${results.length} kullanici senkronlandi.`);
    res.json({ ok: true, total: results.length, succeeded: ok, results });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
