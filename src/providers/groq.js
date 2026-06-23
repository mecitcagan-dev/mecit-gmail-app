// Groq API istemcisi (OpenAI uyumlu chat completions).
// Ucretsiz katman cok yuksek gunluk limit sunar (~14.400 RPD, llama-3.1-8b-instant).

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// system + user mesajlarini Groq'a gonderir, JSON modunda metin dondurur.
async function chatJson({ apiKey, model, system, user, temperature = 0.2 }) {
  if (!apiKey) {
    throw new Error(
      'GROQ_API_KEY tanimli degil. https://console.groq.com/keys adresinden ucretsiz ' +
        'anahtar alip .env dosyasina (veya Secret Manager\'a) ekleyin.'
    );
  }

  const body = JSON.stringify({
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature,
    response_format: { type: 'json_object' },
  });

  const maxRetries = 4;
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body,
    });

    if (res.ok) {
      const data = await res.json();
      return data?.choices?.[0]?.message?.content || '';
    }

    const detail = await res.text().catch(() => '');
    lastError = new Error(`Groq API hatasi (${res.status}): ${detail.slice(0, 300)}`);

    // 429 (rate) veya 5xx -> retry-after / exponential backoff.
    if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = retryAfter ? retryAfter * 1000 : 2000 * (attempt + 1);
      console.log(`  Groq ${res.status}: ${Math.round(waitMs / 1000)}s bekleniyor...`);
      await sleep(waitMs);
      continue;
    }
    break;
  }

  throw lastError || new Error('Groq API cagrisi basarisiz.');
}

module.exports = { chatJson };
