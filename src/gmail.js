const { google } = require('googleapis');

// Eszamanlilik sinirli havuz: items uzerinde worker'i en fazla `limit` paralel calistirir.
async function mapWithConcurrency(items, limit, worker, onProgress) {
  const results = new Array(items.length);
  let index = 0;
  let done = 0;

  async function run() {
    while (index < items.length) {
      const current = index++;
      try {
        results[current] = await worker(items[current], current);
      } catch (e) {
        results[current] = null;
      }
      done++;
      if (onProgress) onProgress(done, items.length);
    }
  }

  const workers = [];
  const n = Math.min(limit, items.length);
  for (let i = 0; i < n; i++) workers.push(run());
  await Promise.all(workers);
  return results;
}

// Sorguya uyan tum mesaj ID'lerini sayfalama ile topla (maxResults sinirina saygi goster).
async function listMessageIds(gmail, query, maxResults) {
  const ids = [];
  let pageToken;
  do {
    const remaining = maxResults - ids.length;
    if (remaining <= 0) break;
    const res = await gmail.users.messages.list({
      userId: 'me',
      q: query,
      maxResults: Math.min(500, remaining),
      pageToken,
    });
    const messages = res.data.messages || [];
    for (const m of messages) ids.push(m.id);
    pageToken = res.data.nextPageToken;
  } while (pageToken && ids.length < maxResults);
  return ids;
}

function getHeader(headers, name) {
  const lower = name.toLowerCase();
  const h = headers.find((x) => x.name.toLowerCase() === lower);
  return h ? h.value : '';
}

// Her ID icin yalnizca baslik metadata'sini cek (Subject/From/Date) - hizli.
async function fetchMessages(gmail, ids, concurrency, onProgress) {
  const messages = await mapWithConcurrency(
    ids,
    concurrency,
    async (id) => {
      const res = await gmail.users.messages.get({
        userId: 'me',
        id,
        format: 'metadata',
        metadataHeaders: ['Subject', 'From', 'Date'],
      });
      const headers = (res.data.payload && res.data.payload.headers) || [];
      const dateMs = Number(res.data.internalDate);
      return {
        id,
        subject: getHeader(headers, 'Subject'),
        from: getHeader(headers, 'From'),
        date: dateMs ? new Date(dateMs) : new Date(getHeader(headers, 'Date')),
      };
    },
    onProgress
  );
  return messages.filter(Boolean);
}

function decodeBase64Url(data) {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

// HTML govdeden kaba bir duz metin cikar (etiketleri at, bosluklari sadelestir).
function htmlToText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

// payload agacini gez; text/plain'i tercih et, yoksa text/html'i metne cevir.
function extractBody(payload) {
  if (!payload) return '';
  let plain = '';
  let html = '';

  function walk(part) {
    if (!part) return;
    const mime = part.mimeType || '';
    const data = part.body && part.body.data;
    if (data) {
      if (mime === 'text/plain' && !plain) plain = decodeBase64Url(data);
      else if (mime === 'text/html' && !html) html = decodeBase64Url(data);
    }
    if (Array.isArray(part.parts)) part.parts.forEach(walk);
  }
  walk(payload);

  const text = plain || (html ? htmlToText(html) : '');
  return text.trim();
}

// ID'ler icin tam mesaji cek: baslik + snippet + duz metin govde (AI analizi icin).
async function fetchMessagesWithBody(gmail, ids, concurrency, onProgress, bodyMaxChars = 4000) {
  const messages = await mapWithConcurrency(
    ids,
    concurrency,
    async (id) => {
      const res = await gmail.users.messages.get({ userId: 'me', id, format: 'full' });
      const data = res.data;
      const headers = (data.payload && data.payload.headers) || [];
      const dateMs = Number(data.internalDate);
      const body = extractBody(data.payload);
      return {
        id,
        threadId: data.threadId,
        subject: getHeader(headers, 'Subject'),
        from: getHeader(headers, 'From'),
        to: getHeader(headers, 'To'),
        date: dateMs ? new Date(dateMs) : new Date(getHeader(headers, 'Date')),
        snippet: data.snippet || '',
        body: body.slice(0, bodyMaxChars),
      };
    },
    onProgress
  );
  return messages.filter(Boolean);
}

async function getMessages(auth, query, { maxResults, concurrency }, callbacks = {}) {
  const gmail = google.gmail({ version: 'v1', auth });
  const ids = await listMessageIds(gmail, query, maxResults);
  if (callbacks.onListed) callbacks.onListed(ids.length);
  if (ids.length === 0) return [];
  return fetchMessages(gmail, ids, concurrency, callbacks.onProgress);
}

// Monitor icin: sorguya uyan yeni mailleri govdesiyle birlikte getirir.
async function getMessagesWithBody(auth, query, { maxResults, concurrency }, callbacks = {}) {
  const gmail = google.gmail({ version: 'v1', auth });
  const ids = await listMessageIds(gmail, query, maxResults);
  if (callbacks.onListed) callbacks.onListed(ids.length);
  if (ids.length === 0) return [];
  return fetchMessagesWithBody(gmail, ids, concurrency, callbacks.onProgress);
}

function encodeHeaderUtf8(value) {
  // RFC 2047 - basligi UTF-8 base64 olarak kodla (Turkce karakter guvenligi).
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

// HTML bir maili Gmail API ile gonderir (users.messages.send, base64url MIME).
async function sendEmail(auth, { from, fromName, to, subject, html }) {
  const gmail = google.gmail({ version: 'v1', auth });
  const fromHeader = fromName ? `${encodeHeaderUtf8(fromName)} <${from}>` : from;

  const mime = [
    `From: ${fromHeader}`,
    `To: ${to}`,
    `Subject: ${encodeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html, 'utf8').toString('base64'),
  ].join('\r\n');

  const raw = Buffer.from(mime, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await gmail.users.messages.send({ userId: 'me', requestBody: { raw } });
  return res.data;
}

// Yetkili hesabin e-posta adresini dondurur (rapor From alani icin).
async function getProfileEmail(auth) {
  const gmail = google.gmail({ version: 'v1', auth });
  const res = await gmail.users.getProfile({ userId: 'me' });
  return res.data.emailAddress;
}

module.exports = {
  getMessages,
  getMessagesWithBody,
  sendEmail,
  getProfileEmail,
};
