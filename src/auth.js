const fs = require('fs');
const path = require('path');
const http = require('http');
const { URL } = require('url');
const { google } = require('googleapis');
const OAuth2Client = google.auth.OAuth2;
const open = require('open');
const destroyer = require('server-destroy');
const { ROOT } = require('./config');

// node-fetch v2 (gaxios default) Node 24'te Google token endpoint'inde "Premature close" verir.
const TRANSPORTER_OPTIONS = { fetchImplementation: globalThis.fetch };

// Salt-okunur okuma + rapor maili gonderme izni.
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
];
const CREDENTIALS_PATH = path.join(ROOT, 'credentials.json');
const TOKEN_PATH = path.join(ROOT, 'token.json');

// Bulut ortaminda miyiz? Cloud Run Job/Service bu degiskenleri ayarlar.
function isCloudRuntime() {
  return Boolean(
    process.env.USE_SECRET_MANAGER || process.env.CLOUD_RUN_JOB || process.env.K_SERVICE
  );
}

// token.json varsa yetkili istemciyi yukle (tarayici acmadan).
function loadSavedCredentialsIfExist() {
  if (!fs.existsSync(TOKEN_PATH)) return null;
  try {
    const content = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
    return google.auth.fromJSON(content, { transporterOptions: TRANSPORTER_OPTIONS });
  } catch (e) {
    return null;
  }
}

// Secret Manager'dan bir secret'in en guncel surumunu duz metin olarak okur.
async function readSecret(client, projectId, name) {
  const [version] = await client.accessSecretVersion({
    name: `projects/${projectId}/secrets/${name}/versions/latest`,
  });
  return version.payload.data.toString('utf8');
}

// Bulut modu: OAuth client + refresh token'i Secret Manager'dan al, yetkili istemci kur.
async function loadFromSecretManager() {
  const projectId = process.env.GCP_PROJECT_ID;
  if (!projectId) {
    throw new Error('GCP_PROJECT_ID tanimli degil; Secret Manager kullanilamaz.');
  }
  const { SecretManagerServiceClient } = require('@google-cloud/secret-manager');
  const client = new SecretManagerServiceClient();

  const clientSecretName = process.env.GMAIL_OAUTH_CLIENT_SECRET || 'gmail-oauth-client';
  const tokenSecretName = process.env.GMAIL_TOKEN_SECRET || 'gmail-refresh-token';

  const credRaw = await readSecret(client, projectId, clientSecretName);
  const tokenRaw = await readSecret(client, projectId, tokenSecretName);

  const credParsed = JSON.parse(credRaw);
  const key = credParsed.installed || credParsed.web || credParsed;
  const token = JSON.parse(tokenRaw);

  return google.auth.fromJSON(
    {
      type: 'authorized_user',
      client_id: token.client_id || key.client_id,
      client_secret: token.client_secret || key.client_secret,
      refresh_token: token.refresh_token,
    },
    { transporterOptions: TRANSPORTER_OPTIONS }
  );
}

// OAuth sonrasi refresh_token'i token.json'a kaydet (sonraki calistirmalar sessiz).
function saveCredentials(client) {
  const content = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
  const key = content.installed || content.web;
  const payload = JSON.stringify({
    type: 'authorized_user',
    client_id: key.client_id,
    client_secret: key.client_secret,
    refresh_token: client.credentials.refresh_token,
  });
  fs.writeFileSync(TOKEN_PATH, payload);
}

// @google-cloud/local-auth ile ayni akis; Node 24 uyumlulugu icin native fetch kullanilir.
function authenticate(options) {
  const keyFile = JSON.parse(fs.readFileSync(options.keyfilePath, 'utf8'));
  const keys = keyFile.installed || keyFile.web;

  if (!keys?.redirect_uris?.length) {
    throw new Error('credentials.json redirect_uris eksik');
  }

  const redirectUri = new URL(keys.redirect_uris[0] ?? 'http://localhost');
  const client = new OAuth2Client({
    clientId: keys.client_id,
    clientSecret: keys.client_secret,
    transporterOptions: TRANSPORTER_OPTIONS,
  });

  return new Promise((resolve, reject) => {
    let listenPort = keyFile.installed ? 0 : redirectUri.port ? Number(redirectUri.port) : 3000;

    const server = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url, 'http://localhost:3000');

      try {
        if (reqUrl.pathname !== redirectUri.pathname) {
          res.end('Invalid callback URL');
          return;
        }
        if (reqUrl.searchParams.has('error')) {
          res.end('Authorization rejected.');
          reject(new Error(reqUrl.searchParams.get('error')));
          return;
        }
        if (!reqUrl.searchParams.has('code')) {
          res.end('No authentication code provided.');
          reject(new Error('Cannot read authentication code.'));
          return;
        }

        const { tokens } = await client.getToken({
          code: reqUrl.searchParams.get('code'),
          redirect_uri: redirectUri.toString(),
        });

        client.credentials = tokens;
        resolve(client);
        res.end('Authentication successful! Please return to the console.');
      } catch (e) {
        if (!res.headersSent) {
          res.end('Authentication failed. Please check the console and try again.');
        }
        reject(e);
      } finally {
        server.destroy();
      }
    });

    server.listen(listenPort, () => {
      const address = server.address();
      if (address && typeof address === 'object' && address.port) {
        redirectUri.port = String(address.port);
        listenPort = address.port;
      }

      const authorizeUrl = client.generateAuthUrl({
        redirect_uri: redirectUri.toString(),
        access_type: 'offline',
        prompt: 'consent',
        scope: SCOPES.join(' '),
      });

      open(authorizeUrl, { wait: false }).then((cp) => cp.unref());
    });

    server.on('error', reject);
    destroyer(server);
  });
}

// Tarayici acarak yeniden giris yapar ve token.json'a kaydeder (setup-oauth icin).
async function runInteractiveAuth() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      'credentials.json bulunamadi. Google Cloud\'dan OAuth "Desktop app" kimlik ' +
        'bilgisini indirip proje koküne koyun. Adimlar icin README.md\'ye bakin.'
    );
  }
  const client = await authenticate({ scopes: SCOPES, keyfilePath: CREDENTIALS_PATH });
  if (client.credentials && client.credentials.refresh_token) {
    saveCredentials(client);
  }
  return client;
}

async function authorize() {
  // 1) Bulut: Secret Manager'dan oku (tarayici yok).
  if (isCloudRuntime()) {
    return loadFromSecretManager();
  }

  // 2) Yerel: kayitli token.json varsa kullan.
  const saved = loadSavedCredentialsIfExist();
  if (saved) return saved;

  // 3) Yerel ilk kurulum: tarayicidan giris yap.
  return runInteractiveAuth();
}

module.exports = { authorize, runInteractiveAuth, TOKEN_PATH, CREDENTIALS_PATH };
