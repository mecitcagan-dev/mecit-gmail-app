const fs = require('fs');
const path = require('path');
const http = require('http');
const { URL } = require('url');
const { google } = require('googleapis');
const { OAuth2Client } = require('google-auth-library');
const open = require('open');
const destroyer = require('server-destroy');
const { ROOT } = require('./config');

// node-fetch v2 (gaxios default) Node 24'te Google token endpoint'inde "Premature close" verir.
const TRANSPORTER_OPTIONS = { fetchImplementation: globalThis.fetch };

// Salt-okunur: uygulama hicbir maili degistiremez/silemez.
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];
const CREDENTIALS_PATH = path.join(ROOT, 'credentials.json');
const TOKEN_PATH = path.join(ROOT, 'token.json');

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
        scope: SCOPES.join(' '),
      });

      open(authorizeUrl, { wait: false }).then((cp) => cp.unref());
    });

    server.on('error', reject);
    destroyer(server);
  });
}

async function authorize() {
  const saved = loadSavedCredentialsIfExist();
  if (saved) return saved;

  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      'credentials.json bulunamadi. Google Cloud\'dan OAuth "Desktop app" kimlik ' +
        'bilgisini indirip proje koküne koyun. Adimlar icin README.md\'ye bakin.'
    );
  }

  // Tarayici acilir, cihazdaki hesapla giris yapip izin verilir.
  const client = await authenticate({ scopes: SCOPES, keyfilePath: CREDENTIALS_PATH });
  if (client.credentials && client.credentials.refresh_token) {
    saveCredentials(client);
  }
  return client;
}

module.exports = { authorize };
