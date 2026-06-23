const crypto = require('crypto');

// Refresh token'lari diskte/Firestore'da sifreli tutmak icin AES-256-GCM.
// Anahtar: TOKEN_ENCRYPTION_KEY ortam degiskeninden turetilir (SHA-256 -> 32 byte).

const ALGO = 'aes-256-gcm';
const PREFIX = 'v1';

let warned = false;

function deriveKey() {
  const secret = process.env.TOKEN_ENCRYPTION_KEY;
  if (!secret) {
    // Bulutta anahtar zorunlu; yerelde gelistirme kolayligi icin sabit dev anahtari.
    if (process.env.K_SERVICE) {
      throw new Error(
        'TOKEN_ENCRYPTION_KEY tanimli degil. Bulutta refresh token sifrelemesi icin zorunludur.'
      );
    }
    if (!warned) {
      console.warn(
        'UYARI: TOKEN_ENCRYPTION_KEY tanimli degil; yerel gelistirme dev anahtari kullaniliyor. ' +
          'Uretimde mutlaka ayarlayin.'
      );
      warned = true;
    }
    return crypto.createHash('sha256').update('mecit-gmail-dev-key').digest();
  }
  return crypto.createHash('sha256').update(secret).digest();
}

function encrypt(plain) {
  if (plain == null) return '';
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':');
}

function decrypt(payload) {
  if (!payload) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Sifreli token formati gecersiz.');
  }
  const key = deriveKey();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };
