const fs = require('fs');
const path = require('path');
const { ROOT } = require('../config');
const { encrypt, decrypt } = require('./tokenCrypto');

// Kullanici kayitlari + senkron durumu + son analiz snapshot'i icin depolama.
// Bulut (K_SERVICE veya USE_FIRESTORE=true): Firestore. Yerel: data/ altinda JSON dosyalari.

const USER_COLLECTION = 'gmailUsers';
const SNAPSHOT_COLLECTION = 'gmailSnapshots';
const DATA_DIR = path.join(ROOT, 'data');

function useFirestore() {
  return Boolean(process.env.K_SERVICE || process.env.USE_FIRESTORE === 'true');
}

function defaultSettings() {
  return { lookbackMinutes: 1440, maxMailsPerSync: 50 };
}

// --- Firestore arka ucu ---
let _db = null;
function db() {
  if (!_db) {
    const { Firestore } = require('@google-cloud/firestore');
    _db = new Firestore();
  }
  return _db;
}

// --- Yerel dosya arka ucu ---
function slug(email) {
  return String(email).toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

function ensureDirs() {
  fs.mkdirSync(path.join(DATA_DIR, 'users'), { recursive: true });
  fs.mkdirSync(path.join(DATA_DIR, 'snapshots'), { recursive: true });
}

function userFile(email) {
  return path.join(DATA_DIR, 'users', `${slug(email)}.json`);
}

function snapshotFile(email) {
  return path.join(DATA_DIR, 'snapshots', `${slug(email)}.json`);
}

function readJsonFile(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

// Disari verirken refresh token'i hicbir zaman acmayiz; sadece dahili kullanim icin cozeriz.
function publicUser(doc) {
  if (!doc) return null;
  const { refreshTokenEnc, ...rest } = doc;
  return { ...rest, hasToken: Boolean(refreshTokenEnc) };
}

async function getUserRaw(email) {
  if (useFirestore()) {
    const snap = await db().collection(USER_COLLECTION).doc(email).get();
    return snap.exists ? snap.data() : null;
  }
  return readJsonFile(userFile(email));
}

async function getUser(email) {
  return publicUser(await getUserRaw(email));
}

// Dahili: refresh token'i cozulmus haliyle dondurur (sync sirasinda gerekir).
async function getRefreshToken(email) {
  const raw = await getUserRaw(email);
  if (!raw || !raw.refreshTokenEnc) return null;
  return decrypt(raw.refreshTokenEnc);
}

async function upsertUser({ email, displayName, refreshToken }) {
  const existing = (await getUserRaw(email)) || {};
  const now = new Date().toISOString();
  const doc = {
    email,
    displayName: displayName || existing.displayName || email,
    enabled: existing.enabled !== undefined ? existing.enabled : true,
    createdAt: existing.createdAt || now,
    updatedAt: now,
    lastSyncAt: existing.lastSyncAt || null,
    settings: existing.settings || defaultSettings(),
    syncState: existing.syncState || { lastCheckAt: null, processedIds: [] },
    // Yeni refresh token geldiyse guncelle; gelmezse mevcudu koru (Google bazen donmez).
    refreshTokenEnc: refreshToken ? encrypt(refreshToken) : existing.refreshTokenEnc || '',
  };

  if (useFirestore()) {
    await db().collection(USER_COLLECTION).doc(email).set(doc);
  } else {
    ensureDirs();
    fs.writeFileSync(userFile(email), JSON.stringify(doc, null, 2));
  }
  return publicUser(doc);
}

async function patchUser(email, patch) {
  const existing = await getUserRaw(email);
  if (!existing) return null;
  const doc = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  if (useFirestore()) {
    await db().collection(USER_COLLECTION).doc(email).set(doc);
  } else {
    ensureDirs();
    fs.writeFileSync(userFile(email), JSON.stringify(doc, null, 2));
  }
  return publicUser(doc);
}

async function setEnabled(email, enabled) {
  return patchUser(email, { enabled: Boolean(enabled) });
}

async function saveSyncState(email, syncState) {
  return patchUser(email, {
    syncState,
    lastSyncAt: new Date().toISOString(),
  });
}

async function listUsers() {
  if (useFirestore()) {
    const snap = await db().collection(USER_COLLECTION).get();
    return snap.docs.map((d) => publicUser(d.data()));
  }
  ensureDirs();
  const dir = path.join(DATA_DIR, 'users');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
  return files.map((f) => publicUser(readJsonFile(path.join(dir, f)))).filter(Boolean);
}

async function listEnabledUsers() {
  const users = await listUsers();
  return users.filter((u) => u.enabled && u.hasToken);
}

async function deleteUser(email) {
  if (useFirestore()) {
    await db().collection(USER_COLLECTION).doc(email).delete();
    await db().collection(SNAPSHOT_COLLECTION).doc(email).delete();
    return;
  }
  for (const file of [userFile(email), snapshotFile(email)]) {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

async function getSnapshot(email) {
  if (useFirestore()) {
    const snap = await db().collection(SNAPSHOT_COLLECTION).doc(email).get();
    return snap.exists ? snap.data() : null;
  }
  return readJsonFile(snapshotFile(email));
}

async function saveSnapshot(email, snapshot) {
  const doc = { email, ...snapshot, syncedAt: new Date().toISOString() };
  if (useFirestore()) {
    await db().collection(SNAPSHOT_COLLECTION).doc(email).set(doc);
  } else {
    ensureDirs();
    fs.writeFileSync(snapshotFile(email), JSON.stringify(doc, null, 2));
  }
  return doc;
}

module.exports = {
  getUser,
  getUserRaw,
  getRefreshToken,
  upsertUser,
  patchUser,
  setEnabled,
  saveSyncState,
  listUsers,
  listEnabledUsers,
  deleteUser,
  getSnapshot,
  saveSnapshot,
  defaultSettings,
};
