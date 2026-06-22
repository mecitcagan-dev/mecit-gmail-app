// Yanit/iletme onekleri (kucuk harf, Turkce yerel). Outlook/Gmail varyantlari dahil.
//  re  -> Re:        (yanit, evrensel)
//  fwd -> Fwd:       (iletme, Gmail)
//  fw  -> Fw:/FW:    (iletme)
//  yan -> Yan:       (Yanitla, Outlook TR)
//  ynt -> YNT:       (Yanit)
//  ilt -> Ilt:/Ilet  (Ilet, Outlook TR - noktali I)
//  trf -> Trf:       (Transfer/Aktar)
//  aw/sv/wg/tr -> diger dillerdeki yanit/iletme onekleri
const PREFIXES = new Set([
  're', 'fwd', 'fw', 'yan', 'ynt', 'ilt', 'ilet', 'trf', 'aw', 'sv', 'wg', 'tr',
]);

// Bastaki yanit/iletme oneklerini (tekrarli olanlar dahil) soker, bosluklari sadelestirir.
function normalizeSubject(raw) {
  let s = (raw || '').toString();
  let changed = true;
  while (changed) {
    changed = false;
    s = s.replace(/^\s+/, '');
    // "onek:", "onek :", "onek[2]:" gibi kaliplari yakala
    const m = s.match(/^([^\s:[\]]+)(\s*\[\d+\])?\s*:\s*/);
    if (m) {
      const token = m[1].toLocaleLowerCase('tr');
      if (PREFIXES.has(token)) {
        s = s.slice(m[0].length);
        changed = true;
      }
    }
  }
  s = s.replace(/\s+/g, ' ').trim();
  return s || '(konu yok)';
}

// Mesajlari normalize edilmis konuya gore gruplar, adete gore azalan dondurur.
function groupBySubject(messages) {
  const groups = new Map();
  for (const msg of messages) {
    const display = normalizeSubject(msg.subject);
    const key = display.toLocaleLowerCase('tr');
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        displaySubject: display,
        count: 0,
        firstDate: msg.date,
        lastDate: msg.date,
        senders: new Set(),
        messages: [],
      };
      groups.set(key, g);
    }
    g.count++;
    g.senders.add(msg.from);
    if (msg.date < g.firstDate) g.firstDate = msg.date;
    if (msg.date > g.lastDate) g.lastDate = msg.date;
    g.messages.push(msg);
  }
  return Array.from(groups.values()).sort((a, b) => b.count - a.count);
}

module.exports = { normalizeSubject, groupBySubject };
