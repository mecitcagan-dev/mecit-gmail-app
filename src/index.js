const { loadConfig } = require('./config');
const { authorize } = require('./auth');
const { getMessages } = require('./gmail');
const { groupBySubject } = require('./group');
const { writeExcel } = require('./excel');

function fmtDate(d) {
  return d.toISOString().slice(0, 10);
}

async function main() {
  const cfg = loadConfig();
  console.log('mecit-gmail - Gmail konu gruplama');
  console.log(`Tarih araligi : ${fmtDate(cfg.start)} -> ${fmtDate(cfg.end)}`);
  console.log(`Gmail sorgusu : ${cfg.query}`);
  console.log('');

  console.log('Yetkilendirme kontrol ediliyor...');
  const auth = await authorize();

  console.log('Mailler listeleniyor...');
  let lastPct = -1;
  const messages = await getMessages(
    auth,
    cfg.query,
    { maxResults: cfg.maxResults, concurrency: cfg.concurrency },
    {
      onListed: (n) => console.log(`  ${n} mail bulundu, basliklar cekiliyor...`),
      onProgress: (done, total) => {
        const pct = Math.floor((done / total) * 100);
        if (pct !== lastPct && pct % 10 === 0) {
          lastPct = pct;
          process.stdout.write(`  ...${pct}% (${done}/${total})\r`);
        }
      },
    }
  );
  process.stdout.write('\n');

  if (messages.length === 0) {
    console.log('Bu aralikta mail bulunamadi. config.json icindeki tarih araligini kontrol edin.');
    return;
  }

  const groups = groupBySubject(messages);
  console.log(`\nToplam ${messages.length} mail, ${groups.length} konu grubu.`);

  const file = await writeExcel(groups, messages, cfg.outputDir);
  console.log('\nOK - Excel olusturuldu:');
  console.log(`  ${file}`);
}

main().catch((err) => {
  console.error('\nHATA:', err.message);
  process.exitCode = 1;
});
