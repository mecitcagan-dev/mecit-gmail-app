// Mailleri AI ile analiz eder; Turkce ozet + oncelik + aksiyon maddeleri uretir.
// Saglayici: "groq" (uretim, ucretsiz API), "gemini" veya "ollama" (yerel test).

const { chatJson } = require('./providers/groq');

const SYSTEM_INSTRUCTION =
  'Sen bir e-posta asistanisin. Sana verilen yeni gelen mailleri Turkce analiz et. ' +
  'Kisa ve yoneticiye uygun bir ozet cikar, onemli maddeleri ve yapilmasi gereken ' +
  'aksiyonlari belirle. Yalnizca istenen JSON formatinda cevap ver.';

const SYSTEM_INSTRUCTION_GROUPS =
  'Sen bir e-posta asistanisin. Sana gelen kutusundaki maillerin konu basligina gore ' +
  'gruplanmis halini veriyorum. Her grubu Turkce analiz et: kisa bir ozet, oncelik ' +
  '(yuksek/orta/dusuk) ve onerilen aksiyon belirle. Yalnizca istenen JSON formatinda cevap ver.';

const MODEL_FALLBACKS = ['gemini-2.5-flash', 'gemini-2.0-flash-lite'];

function chunkArray(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// AI'a gonderilecek mail listesini sade metne cevirir (token tasarrufu).
function buildMailsText(messages, bodyMaxChars = 600) {
  return messages
    .map((m, i) => {
      const date = m.date instanceof Date ? m.date.toISOString() : String(m.date);
      const content = (m.body || m.snippet || '').slice(0, bodyMaxChars);
      return [
        `### Mail ${i + 1}`,
        `Gonderen: ${m.from}`,
        `Tarih: ${date}`,
        `Konu: ${m.subject}`,
        `Icerik: ${content}`,
      ].join('\n');
    })
    .join('\n\n');
}

function buildPrompt(messages, bodyMaxChars) {
  return [
    `Toplam ${messages.length} yeni mail geldi. Asagidaki mailleri analiz et.`,
    '',
    buildMailsText(messages, bodyMaxChars),
    '',
    'Cevabini su JSON semasinda ver:',
    '{',
    '  "summary": "Tum mailleri ozetleyen 2-4 cumlelik genel ozet",',
    '  "highlights": [',
    '    { "subject": "mail konusu", "from": "gonderen", "priority": "yuksek|orta|dusuk", "action": "onerilen aksiyon" }',
    '  ],',
    '  "actionItems": ["yapilmasi gereken kisa madde", "..."],',
    '  "stats": { "total": sayi, "urgent": acil_mail_sayisi }',
    '}',
  ].join('\n');
}

function parseJsonResponse(text) {
  if (!text) throw new Error('AI bos cevap dondurdu.');
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start !== -1 && end !== -1) s = s.slice(start, end + 1);
  return JSON.parse(s);
}

function normalizeAnalysis(parsed, messages) {
  const stats = parsed.stats || {};
  return {
    summary: parsed.summary || 'Ozet uretilemedi.',
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
    stats: {
      total: Number(stats.total) || messages.length,
      urgent: Number(stats.urgent) || 0,
    },
  };
}

function mergeAnalyses(parts, allMessages) {
  const highlights = [];
  const actionItems = [];
  const summaries = [];
  let urgent = 0;

  for (const part of parts) {
    highlights.push(...part.highlights);
    actionItems.push(...part.actionItems);
    summaries.push(part.summary);
    urgent += part.stats.urgent || 0;
  }

  return {
    summary: summaries.join(' '),
    highlights,
    actionItems: [...new Set(actionItems)],
    stats: {
      total: allMessages.length,
      urgent,
    },
  };
}

async function callGemini(apiKey, model, prompt, { batchIndex, totalBatches }) {
  const modelsToTry = [model, ...MODEL_FALLBACKS.filter((m) => m !== model)];
  let lastError = null;

  for (const currentModel of modelsToTry) {
    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent` +
      `?key=${apiKey}`;

    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    });

    const maxRetries = 5;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
        if (attempt > 0) await sleep(8000);
        return text;
      }

      const detail = await res.text().catch(() => '');
      const limitZero = detail.includes('limit: 0');

      lastError = new Error(`Gemini API hatasi (${res.status}): ${detail.slice(0, 300)}`);

      if (limitZero) break;
      if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
        const waitMs = res.status === 503 ? 5000 * (attempt + 1) : 3000 * (attempt + 1);
        console.log(
          `  AI batch ${batchIndex}/${totalBatches} (${currentModel}): ` +
            `${res.status}, ${waitMs / 1000}s bekleniyor...`
        );
        await sleep(waitMs);
        continue;
      }
      break;
    }
  }

  throw lastError || new Error('Gemini API cagrisi basarisiz.');
}

async function analyzeBatchWithGemini(messages, cfg, batchIndex, totalBatches) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY tanimli degil. https://aistudio.google.com adresinden ucretsiz ' +
        'anahtar alip .env dosyasina (veya Secret Manager\'a) ekleyin.'
    );
  }
  const model = cfg.aiModel || 'gemini-2.5-flash';
  const bodyMaxChars = Number(cfg.aiBodyMaxChars) || 500;
  const prompt = buildPrompt(messages, bodyMaxChars);
  const text = await callGemini(apiKey, model, prompt, { batchIndex, totalBatches });
  return normalizeAnalysis(parseJsonResponse(text), messages);
}

async function analyzeWithGemini(messages, cfg) {
  const batchSize = Math.max(1, Number(cfg.aiBatchSize) || 10);
  const batchDelay = Number(cfg.aiBatchDelayMs) || 15000;
  const batches = chunkArray(messages, batchSize);

  if (batches.length === 1) {
    console.log(`  AI: ${messages.length} mail tek istekte analiz ediliyor...`);
    return analyzeBatchWithGemini(messages, cfg, 1, 1);
  }

  const parts = [];
  const failedBatches = [];
  for (let i = 0; i < batches.length; i++) {
    if (i > 0) {
      console.log(`  ${batchDelay / 1000}s bekleniyor (RPM limiti)...`);
      await sleep(batchDelay);
    }
    console.log(`  AI batch ${i + 1}/${batches.length} analiz ediliyor...`);
    try {
      parts.push(await analyzeBatchWithGemini(batches[i], cfg, i + 1, batches.length));
    } catch (err) {
      console.log(`  Batch ${i + 1} basarisiz, 30s sonra son deneme...`);
      await sleep(30000);
      try {
        parts.push(await analyzeBatchWithGemini(batches[i], cfg, i + 1, batches.length));
      } catch (retryErr) {
        failedBatches.push(i + 1);
      }
    }
  }

  if (parts.length === 0) {
    throw new Error('Hicbir mail batch\'i analiz edilemedi (Gemini kota/RPM limiti).');
  }

  const merged = mergeAnalyses(parts, messages);
  if (failedBatches.length) {
    merged.summary +=
      ` (${failedBatches.length} batch atlandi: ${failedBatches.join(', ')})`;
    console.log(`  Uyari: batch ${failedBatches.join(', ')} atlandi; kismi rapor uretildi.`);
  }

  return merged;
}

async function analyzeWithOllama(messages, cfg) {
  const base = cfg.aiBaseUrl || process.env.AI_BASE_URL || 'http://localhost:11434';
  const model = cfg.aiModel && cfg.aiModel.startsWith('gemini') ? 'llama3.2' : cfg.aiModel;
  const bodyMaxChars = Number(cfg.aiBodyMaxChars) || 500;

  const res = await fetch(`${base.replace(/\/$/, '')}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: model || 'llama3.2',
      system: SYSTEM_INSTRUCTION,
      prompt: buildPrompt(messages, bodyMaxChars),
      format: 'json',
      stream: false,
      options: { temperature: 0.2 },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Ollama hatasi (${res.status}): ${detail.slice(0, 300)}`);
  }
  const data = await res.json();
  return normalizeAnalysis(parseJsonResponse(data.response || ''), messages);
}

async function analyze(messages, cfg) {
  const provider = (cfg.aiProvider || 'groq').toLowerCase();
  if (provider === 'ollama') return analyzeWithOllama(messages, cfg);
  if (provider === 'groq') {
    // Tek mesaj listesini tek grupmus gibi grup analizine yonlendir (geriye uyum).
    const fakeGroup = [{ displaySubject: 'Tum mailler', count: messages.length, senders: new Set(messages.map((m) => m.from)), messages }];
    const out = await analyzeGroups(fakeGroup, cfg);
    return normalizeAnalysis(
      {
        summary: out.overallSummary,
        highlights: out.groups.map((g) => ({
          subject: g.displaySubject,
          from: Array.from(g.senders || []).slice(0, 1).join(''),
          priority: g.priority,
          action: g.action,
        })),
        actionItems: out.groups.map((g) => g.action).filter(Boolean),
        stats: { total: messages.length, urgent: out.groups.filter((g) => g.priority === 'yuksek').length },
      },
      messages
    );
  }
  return analyzeWithGemini(messages, cfg);
}

// --- Grup bazli analiz (web dashboard): konu gruplari -> tek AI istegi ---

function newestMessage(group) {
  if (!group.messages || !group.messages.length) return null;
  return group.messages.reduce((a, b) => (new Date(a.date) > new Date(b.date) ? a : b));
}

function buildGroupsPrompt(groups, bodyMaxChars) {
  const blocks = groups.map((g, i) => {
    const senders = Array.from(g.senders || []).slice(0, 3).join(', ');
    const newest = newestMessage(g);
    const sample = ((newest && (newest.body || newest.snippet)) || '').slice(0, bodyMaxChars);
    return [
      `### Grup ${i + 1}`,
      `Konu: ${g.displaySubject}`,
      `Mail sayisi: ${g.count}`,
      `Gonderenler: ${senders}`,
      `Ornek icerik: ${sample}`,
    ].join('\n');
  });

  return [
    `Gelen kutusundaki maillerin konu basligina gore gruplanmis hali asagidadir.`,
    `Toplam ${groups.length} konu grubu var.`,
    '',
    blocks.join('\n\n'),
    '',
    'Cevabini su JSON semasinda ver (groups dizisinde her grup icin index bire bir eslesir):',
    '{',
    '  "overallSummary": "Tum gruplari ozetleyen 2-4 cumlelik genel ozet",',
    '  "groups": [',
    '    { "index": 1, "summary": "grup ozeti", "priority": "yuksek|orta|dusuk", "action": "onerilen aksiyon" }',
    '  ]',
    '}',
  ].join('\n');
}

async function runGroupsProvider(cfg, prompt) {
  const provider = (cfg.aiProvider || 'groq').toLowerCase();

  if (provider === 'groq') {
    return chatJson({
      apiKey: process.env.GROQ_API_KEY,
      model: cfg.aiModel || 'llama-3.1-8b-instant',
      system: SYSTEM_INSTRUCTION_GROUPS,
      user: prompt,
    });
  }

  if (provider === 'ollama') {
    const base = cfg.aiBaseUrl || process.env.AI_BASE_URL || 'http://localhost:11434';
    const model = cfg.aiModel && cfg.aiModel.startsWith('gemini') ? 'llama3.2' : cfg.aiModel;
    const res = await fetch(`${base.replace(/\/$/, '')}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || 'llama3.2',
        system: SYSTEM_INSTRUCTION_GROUPS,
        prompt,
        format: 'json',
        stream: false,
        options: { temperature: 0.2 },
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Ollama hatasi (${res.status}): ${detail.slice(0, 300)}`);
    }
    const data = await res.json();
    return data.response || '';
  }

  // gemini
  return callGemini(process.env.GEMINI_API_KEY, cfg.aiModel || 'gemini-2.5-flash', prompt, {
    batchIndex: 1,
    totalBatches: 1,
  });
}

// groups: groupBySubject ciktisi (displaySubject, count, senders:Set, messages[]).
// Donus: { overallSummary, groups: [...orijinal + aiSummary, priority, action] }
async function analyzeGroups(groups, cfg) {
  if (!groups || !groups.length) {
    return { overallSummary: 'Yeni mail yok.', groups: [] };
  }
  const bodyMaxChars = Number(cfg.aiBodyMaxChars) || 300;
  const maxGroups = Number(cfg.maxGroupsPerAnalysis) || 40;
  const limited = groups.slice(0, maxGroups);

  const prompt = buildGroupsPrompt(limited, bodyMaxChars);
  const text = await runGroupsProvider(cfg, prompt);
  const parsed = parseJsonResponse(text);

  const byIndex = new Map(
    (Array.isArray(parsed.groups) ? parsed.groups : []).map((x) => [Number(x.index), x])
  );

  const enriched = groups.map((g, i) => {
    const ai = byIndex.get(i + 1) || {};
    return {
      ...g,
      aiSummary: ai.summary || '',
      priority: ['yuksek', 'orta', 'dusuk'].includes(ai.priority) ? ai.priority : 'orta',
      action: ai.action || '',
    };
  });

  return { overallSummary: parsed.overallSummary || '', groups: enriched };
}

module.exports = { analyze, analyzeGroups };
