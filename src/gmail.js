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

async function getMessages(auth, query, { maxResults, concurrency }, callbacks = {}) {
  const gmail = google.gmail({ version: 'v1', auth });
  const ids = await listMessageIds(gmail, query, maxResults);
  if (callbacks.onListed) callbacks.onListed(ids.length);
  if (ids.length === 0) return [];
  return fetchMessages(gmail, ids, concurrency, callbacks.onProgress);
}

module.exports = { getMessages };
