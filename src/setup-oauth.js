// Bir kerelik OAuth kurulumu: tarayicidan giris yapip token.json uretir.
// --upload bayragi ile (GCP_PROJECT_ID gerekli) token + client bilgisini
// Secret Manager'a yukler. Bayrak yoksa gcloud komutlarini ekrana yazar.

const fs = require('fs');
const { runInteractiveAuth, TOKEN_PATH, CREDENTIALS_PATH } = require('./auth');

const CLIENT_SECRET_NAME = process.env.GMAIL_OAUTH_CLIENT_SECRET || 'gmail-oauth-client';
const TOKEN_SECRET_NAME = process.env.GMAIL_TOKEN_SECRET || 'gmail-refresh-token';

async function upsertSecret(client, projectId, name, value) {
  const parent = `projects/${projectId}`;
  try {
    await client.createSecret({
      parent,
      secretId: name,
      secret: { replication: { automatic: {} } },
    });
    console.log(`Secret olusturuldu: ${name}`);
  } catch (e) {
    if (e.code !== 6) throw e; // 6 = ALREADY_EXISTS
    console.log(`Secret mevcut, yeni surum ekleniyor: ${name}`);
  }
  await client.addSecretVersion({
    parent: `${parent}/secrets/${name}`,
    payload: { data: Buffer.from(value, 'utf8') },
  });
}

async function uploadToSecretManager() {
  const projectId = process.env.GCP_PROJECT_ID;
  if (!projectId) {
    throw new Error('--upload icin GCP_PROJECT_ID ortam degiskeni gerekli.');
  }
  const { SecretManagerServiceClient } = require('@google-cloud/secret-manager');
  const client = new SecretManagerServiceClient();

  const credentials = fs.readFileSync(CREDENTIALS_PATH, 'utf8');
  const token = fs.readFileSync(TOKEN_PATH, 'utf8');

  await upsertSecret(client, projectId, CLIENT_SECRET_NAME, credentials);
  await upsertSecret(client, projectId, TOKEN_SECRET_NAME, token);
  console.log('\nSecret Manager yuklemesi tamamlandi.');
}

function printManualSteps() {
  console.log('\nToken olusturuldu:', TOKEN_PATH);
  console.log('\nSecret Manager\'a yuklemek icin (bulut kullanacaksaniz):');
  console.log(`  gcloud secrets create ${CLIENT_SECRET_NAME} --data-file=credentials.json`);
  console.log(`  gcloud secrets create ${TOKEN_SECRET_NAME} --data-file=token.json`);
  console.log('\nVeya bu scripti otomatik yukleme ile calistirin:');
  console.log('  GCP_PROJECT_ID=proje-id npm run setup-oauth -- --upload');
}

async function main() {
  console.log('Gmail OAuth kurulumu basliyor; tarayici acilacak...');
  await runInteractiveAuth();
  console.log('Giris basarili.');

  if (process.argv.includes('--upload')) {
    await uploadToSecretManager();
  } else {
    printManualSteps();
  }
}

main().catch((err) => {
  console.error(`\nHATA: ${err.message}`);
  process.exitCode = 1;
});
