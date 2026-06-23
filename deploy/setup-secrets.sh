#!/usr/bin/env bash
# Cok Kullanicili Gmail AI Dashboard - Secret Manager kurulumu.
# Gerekli secret'lari olusturur/gunceller:
#   - gmail-oauth-web-client : Google OAuth "Web application" client JSON (indirilen dosya)
#   - groq-api-key           : Groq API anahtari (https://console.groq.com/keys)
#   - session-secret         : Cookie imzalama anahtari (rastgele)
#   - cron-secret            : /api/cron/sync korumasi (rastgele)
#   - token-encryption-key   : Refresh token sifreleme anahtari (rastgele)
set -euo pipefail

: "${GCP_PROJECT_ID:?GCP_PROJECT_ID gerekli}"
: "${GROQ_API_KEY:?GROQ_API_KEY gerekli}"
OAUTH_CLIENT_FILE="${OAUTH_CLIENT_FILE:-credentials.json}"

gcloud config set project "$GCP_PROJECT_ID"

# Bir secret'i olustur veya yeni surum ekle (stdin'den).
put_secret() {
  local name="$1"
  if gcloud secrets describe "$name" >/dev/null 2>&1; then
    echo "  $name mevcut, yeni surum ekleniyor."
    gcloud secrets versions add "$name" --data-file=-
  else
    echo "  $name olusturuluyor."
    gcloud secrets create "$name" --data-file=-
  fi
}

echo "==> gmail-oauth-web-client (${OAUTH_CLIENT_FILE})"
if [ ! -f "$OAUTH_CLIENT_FILE" ]; then
  echo "HATA: $OAUTH_CLIENT_FILE bulunamadi. Google Cloud'dan OAuth 'Web application' JSON indirin."
  exit 1
fi
put_secret gmail-oauth-web-client < "$OAUTH_CLIENT_FILE"

echo "==> groq-api-key"
printf '%s' "$GROQ_API_KEY" | put_secret groq-api-key

echo "==> session-secret"
openssl rand -base64 32 | tr -d '\n' | put_secret session-secret

echo "==> cron-secret"
openssl rand -hex 24 | tr -d '\n' | put_secret cron-secret

echo "==> token-encryption-key"
openssl rand -base64 32 | tr -d '\n' | put_secret token-encryption-key

echo "Tamamlandi."
