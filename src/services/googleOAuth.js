const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
// googleapis v173, google-auth-library v10 kullanir; kok v9 OAuth2Client Gmail isteklerine auth eklemez.
const OAuth2Client = google.auth.OAuth2;
const { ROOT } = require('../config');

// Web tabanli "Google ile Baglan" akisi.
// node-fetch v2 Node 24'te token endpoint'inde sorun cikardigi icin native fetch.
const TRANSPORTER_OPTIONS = { fetchImplementation: globalThis.fetch };

// Sadece okuma + kimlik (e-posta/profil). Rapor maili gondermek istenmiyor.
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'openid',
  'email',
  'profile',
];

let cachedConfig = null;

async function readSecretJson(name) {
  const projectId = process.env.GCP_PROJECT_ID;
  if (!projectId) return null;
  const { SecretManagerServiceClient } = require('@google-cloud/secret-manager');
  const client = new SecretManagerServiceClient();
  const [version] = await client.accessSecretVersion({
    name: `projects/${projectId}/secrets/${name}/versions/latest`,
  });
  return version.payload.data.toString('utf8');
}

function redirectUri() {
  if (process.env.OAUTH_REDIRECT_URI) return process.env.OAUTH_REDIRECT_URI;
  const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return `${base}/auth/callback`;
}

// OAuth client kimligini coz: once env, sonra Secret Manager, sonra yerel credentials.json (web).
async function getOAuthConfig() {
  if (cachedConfig) return cachedConfig;

  let clientId = process.env.GOOGLE_CLIENT_ID;
  let clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    const secretName = process.env.GMAIL_OAUTH_CLIENT_SECRET || 'gmail-oauth-web-client';
    const raw = await readSecretJson(secretName).catch(() => null);
    if (raw) {
      const parsed = JSON.parse(raw);
      const key = parsed.web || parsed.installed || parsed;
      clientId = clientId || key.client_id;
      clientSecret = clientSecret || key.client_secret;
    }
  }

  if (!clientId || !clientSecret) {
    const credPath = path.join(ROOT, 'credentials.json');
    if (fs.existsSync(credPath)) {
      const parsed = JSON.parse(fs.readFileSync(credPath, 'utf8'));
      const key = parsed.web || parsed.installed || parsed;
      clientId = clientId || key.client_id;
      clientSecret = clientSecret || key.client_secret;
    }
  }

  if (!clientId || !clientSecret) {
    throw new Error(
      'Google OAuth istemci bilgisi bulunamadi. GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET ' +
        'ortam degiskenlerini ayarlayin veya credentials.json (Web app) ekleyin.'
    );
  }

  cachedConfig = { clientId, clientSecret, redirectUri: redirectUri() };
  return cachedConfig;
}

async function newClient() {
  const { clientId, clientSecret, redirectUri: ru } = await getOAuthConfig();
  return new OAuth2Client({
    clientId,
    clientSecret,
    redirectUri: ru,
    transporterOptions: TRANSPORTER_OPTIONS,
  });
}

// Kullaniciyi Google izin ekranina yonlendirecek URL'i uret (CSRF icin state).
async function buildAuthUrl(state) {
  const client = await newClient();
  const cfg = await getOAuthConfig();
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state,
    include_granted_scopes: true,
    redirect_uri: cfg.redirectUri,
  });
}

function profileFromIdToken(idToken) {
  if (!idToken) return null;
  try {
    const b64 = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    if (!payload.email) return null;
    return { email: payload.email, displayName: payload.name || payload.email };
  } catch (e) {
    return null;
  }
}

// callback'teki code'u token'a cevir, kullanici profilini al.
async function exchangeCode(code) {
  const client = await newClient();
  const cfg = await getOAuthConfig();
  const { tokens } = await client.getToken({ code, redirect_uri: cfg.redirectUri });
  client.setCredentials(tokens);

  let email;
  let displayName;
  const fromId = profileFromIdToken(tokens.id_token);
  if (fromId) {
    email = fromId.email;
    displayName = fromId.displayName;
  } else {
    await client.getAccessToken();
    const oauth2 = google.oauth2({ version: 'v2', auth: client });
    const { data: profile } = await oauth2.userinfo.get();
    email = profile.email;
    displayName = profile.name || profile.email;
  }

  return {
    email,
    displayName,
    refreshToken: tokens.refresh_token || null,
  };
}

// Kaydedilmis refresh token'dan Gmail API icin yetkili istemci kur.
async function clientForRefreshToken(refreshToken) {
  const client = await newClient();
  client.setCredentials({ refresh_token: refreshToken });
  const refreshed = await client.refreshAccessToken();
  client.setCredentials(refreshed.credentials);
  return client;
}

module.exports = { buildAuthUrl, exchangeCode, clientForRefreshToken, SCOPES };
