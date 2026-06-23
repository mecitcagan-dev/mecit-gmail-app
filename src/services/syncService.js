const { loadConfig } = require('../config');
const { getMessagesWithBody } = require('../gmail');
const { groupBySubject } = require('../group');
const { analyzeGroups } = require('../analyze');
const { clientForRefreshToken } = require('./googleOAuth');
const userStore = require('./userStore');

// Bir kullanicinin son N dakikalik gelen kutusunu cek, konuya gore grupla,
// AI ile ozetle ve snapshot olarak kaydet.

function buildQuery(sinceMs) {
  const epochSeconds = Math.floor(sinceMs / 1000);
  return `in:inbox after:${epochSeconds}`;
}

// AI'a/diske gidecek snapshot'i serilestir (Set -> dizi, Date -> ISO).
function serializeGroups(groups) {
  return groups.map((g) => ({
    displaySubject: g.displaySubject,
    count: g.count,
    senders: Array.from(g.senders || []),
    aiSummary: g.aiSummary || '',
    priority: g.priority || 'orta',
    action: g.action || '',
    messages: (g.messages || []).map((m) => ({
      id: m.id,
      subject: m.subject,
      from: m.from,
      date: m.date instanceof Date ? m.date.toISOString() : String(m.date),
      snippet: m.snippet || '',
    })),
  }));
}

const PRIORITY_RANK = { yuksek: 0, orta: 1, dusuk: 2 };

async function syncUser(user) {
  const cfg = loadConfig();
  const settings = user.settings || userStore.defaultSettings();
  const lookbackMinutes = Number(settings.lookbackMinutes) || cfg.monitorLookbackMinutes || 1440;
  const maxMails = Number(settings.maxMailsPerSync) || cfg.maxMailsPerAnalysis || 50;

  const refreshToken = await userStore.getRefreshToken(user.email);
  if (!refreshToken) {
    throw new Error(`${user.email} icin refresh token yok; yeniden baglanmasi gerekiyor.`);
  }

  const auth = await clientForRefreshToken(refreshToken);

  const sinceMs = Date.now() - lookbackMinutes * 60 * 1000;
  const query = buildQuery(sinceMs);

  const messages = await getMessagesWithBody(
    auth,
    query,
    { maxResults: maxMails, concurrency: cfg.concurrency || 15 }
  );

  const groups = groupBySubject(messages);

  let overallSummary = '';
  let analyzedGroups = groups;
  if (messages.length > 0) {
    const result = await analyzeGroups(groups, cfg);
    overallSummary = result.overallSummary;
    analyzedGroups = result.groups;
  }

  const serialized = serializeGroups(analyzedGroups).sort(
    (a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) || b.count - a.count
  );

  const snapshot = {
    overallSummary,
    mailCount: messages.length,
    groupCount: groups.length,
    lookbackMinutes,
    groups: serialized,
  };

  await userStore.saveSnapshot(user.email, snapshot);
  await userStore.saveSyncState(user.email, {
    lastCheckAt: new Date().toISOString(),
    processedIds: messages.map((m) => m.id).slice(0, 1000),
  });

  return snapshot;
}

// Tum etkin kullanicilari sirayla (sinirli paralel) senkronla; hatalar izole edilir.
async function syncAll({ concurrency = 3 } = {}) {
  const users = await userStore.listEnabledUsers();
  const results = [];
  for (let i = 0; i < users.length; i += concurrency) {
    const batch = users.slice(i, i + concurrency);
    const settled = await Promise.allSettled(batch.map((u) => syncUser(u)));
    settled.forEach((r, idx) => {
      const email = batch[idx].email;
      if (r.status === 'fulfilled') {
        results.push({ email, ok: true, mailCount: r.value.mailCount });
      } else {
        results.push({ email, ok: false, error: r.reason.message });
      }
    });
  }
  return results;
}

module.exports = { syncUser, syncAll };
