const { sendEmail } = require('./gmail');

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PRIORITY_COLORS = {
  yuksek: '#d93025',
  orta: '#f9ab00',
  dusuk: '#188038',
};

function priorityBadge(priority) {
  const key = String(priority || '').toLocaleLowerCase('tr');
  const color = PRIORITY_COLORS[key] || '#5f6368';
  return (
    `<span style="display:inline-block;padding:2px 8px;border-radius:10px;` +
    `background:${color};color:#fff;font-size:12px;">${escapeHtml(priority || '-')}</span>`
  );
}

function reportSubject(analysis) {
  const total = analysis.stats.total;
  const urgent = analysis.stats.urgent;
  const urgentPart = urgent > 0 ? ` — ${urgent} acil` : '';
  return `[Mail Raporu] ${total} yeni mail${urgentPart}`;
}

function buildHtml(analysis, generatedAt) {
  const rows = analysis.highlights
    .map(
      (h) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(h.subject)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(h.from)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;">${priorityBadge(h.priority)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(h.action)}</td>
      </tr>`
    )
    .join('');

  const actions = analysis.actionItems
    .map((a) => `<li style="margin-bottom:4px;">${escapeHtml(a)}</li>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="tr">
<body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#202124;">
  <div style="max-width:680px;margin:0 auto;padding:24px;">
    <h2 style="margin:0 0 4px;">Otomatik Mail Raporu</h2>
    <p style="margin:0 0 16px;color:#5f6368;font-size:13px;">${escapeHtml(generatedAt)}</p>

    <div style="background:#fff;border-radius:8px;padding:16px;margin-bottom:16px;">
      <p style="margin:0;line-height:1.5;">${escapeHtml(analysis.summary)}</p>
      <p style="margin:12px 0 0;font-size:13px;color:#5f6368;">
        Toplam ${analysis.stats.total} mail · ${analysis.stats.urgent} acil
      </p>
    </div>

    ${
      analysis.highlights.length
        ? `<div style="background:#fff;border-radius:8px;padding:16px;margin-bottom:16px;">
      <h3 style="margin:0 0 12px;font-size:15px;">One Cikan Mailler</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="text-align:left;color:#5f6368;">
            <th style="padding:8px;border-bottom:2px solid #eee;">Konu</th>
            <th style="padding:8px;border-bottom:2px solid #eee;">Gonderen</th>
            <th style="padding:8px;border-bottom:2px solid #eee;">Oncelik</th>
            <th style="padding:8px;border-bottom:2px solid #eee;">Aksiyon</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`
        : ''
    }

    ${
      analysis.actionItems.length
        ? `<div style="background:#fff;border-radius:8px;padding:16px;margin-bottom:16px;">
      <h3 style="margin:0 0 12px;font-size:15px;">Yapilacaklar</h3>
      <ul style="margin:0;padding-left:20px;font-size:13px;line-height:1.5;">${actions}</ul>
    </div>`
        : ''
    }

    <p style="color:#9aa0a6;font-size:12px;text-align:center;margin-top:24px;">
      Bu rapor otomatik olarak olusturulmustur.
    </p>
  </div>
</body>
</html>`;
}

// Analiz sonucunu HTML rapor olarak rapor adresine gonderir.
async function sendReport(auth, analysis, cfg, fromEmail) {
  const html = buildHtml(analysis, new Date().toLocaleString('tr-TR'));
  return sendEmail(auth, {
    from: fromEmail,
    fromName: cfg.reportFromName,
    to: cfg.reportEmail,
    subject: reportSubject(analysis),
    html,
  });
}

module.exports = { sendReport, buildHtml, reportSubject };
