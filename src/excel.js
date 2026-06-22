const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { normalizeSubject } = require('./group');

function pad(n) {
  return String(n).padStart(2, '0');
}

function timestamp(d) {
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `_${pad(d.getHours())}${pad(d.getMinutes())}`
  );
}

function styleHeader(sheet, lastCol) {
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: 'middle' };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = `A1:${lastCol}1`;
}

function gmailMessageUrl(messageId) {
  return `https://mail.google.com/mail/u/0/#all/${messageId}`;
}

function gmailSubjectSearchUrl(subject) {
  const q = `in:inbox subject:"${String(subject).replace(/"/g, '')}"`;
  return `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(q)}`;
}

function groupMailUrl(group) {
  if (group.count === 1) {
    return gmailMessageUrl(group.messages[0].id);
  }
  return gmailSubjectSearchUrl(group.displaySubject);
}

function setHyperlinkCell(cell, url, text) {
  cell.value = {
    text,
    hyperlink: url,
    tooltip: url,
  };
  cell.font = { color: { argb: 'FF0563C1' }, underline: true };
}

async function writeExcel(groups, messages, outputDir) {
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'mecit-gmail';

  // --- Sayfa 1: Ozet (grup + adet, adete gore azalan) ---
  const ozet = wb.addWorksheet('Ozet');
  ozet.columns = [
    { header: 'Konu', key: 'subject', width: 60 },
    { header: 'Adet', key: 'count', width: 10 },
    { header: 'Ilk Tarih', key: 'first', width: 20 },
    { header: 'Son Tarih', key: 'last', width: 20 },
    { header: 'Farkli Gonderen', key: 'senderCount', width: 16 },
    { header: 'Gonderenler', key: 'senders', width: 50 },
    { header: "Mail'e erisim linki", key: 'link', width: 24 },
  ];
  for (const g of groups) {
    const row = ozet.addRow({
      subject: g.displaySubject,
      count: g.count,
      first: g.firstDate,
      last: g.lastDate,
      senderCount: g.senders.size,
      senders: Array.from(g.senders).sort().join('; '),
    });
    const linkLabel = g.count === 1 ? "Gmail'de ac" : `Gmail'de ac (${g.count} mail)`;
    setHyperlinkCell(row.getCell('link'), groupMailUrl(g), linkLabel);
  }
  ozet.getColumn('first').numFmt = 'yyyy-mm-dd hh:mm';
  ozet.getColumn('last').numFmt = 'yyyy-mm-dd hh:mm';
  styleHeader(ozet, 'G');

  // --- Sayfa 2: Detay (tum mailler, tarihe gore artan) ---
  const detay = wb.addWorksheet('Detay');
  detay.columns = [
    { header: 'Tarih', key: 'date', width: 20 },
    { header: 'Gonderen', key: 'from', width: 40 },
    { header: 'Konu (orijinal)', key: 'subject', width: 60 },
    { header: 'Grup (normalize)', key: 'group', width: 60 },
    { header: "Mail'e erisim linki", key: 'link', width: 22 },
  ];
  const sorted = [...messages].sort((a, b) => a.date - b.date);
  for (const m of sorted) {
    const row = detay.addRow({
      date: m.date,
      from: m.from,
      subject: m.subject,
      group: normalizeSubject(m.subject),
    });
    setHyperlinkCell(row.getCell('link'), gmailMessageUrl(m.id), "Gmail'de ac");
  }
  detay.getColumn('date').numFmt = 'yyyy-mm-dd hh:mm';
  styleHeader(detay, 'E');

  const file = path.join(outputDir, `gmail-konu-gruplama_${timestamp(new Date())}.xlsx`);
  await wb.xlsx.writeFile(file);
  return file;
}

module.exports = { writeExcel };
