#!/usr/bin/env bash
# Cok Kullanicili Gmail AI Dashboard - Google Cloud dagitimi.
# Cloud Run Service (web + OAuth) + Firestore + Cloud Scheduler (her 15 dk senkron).
#
# On kosullar:
#   - gcloud CLI kurulu ve `gcloud auth login` yapilmis
#   - Secret'lar hazir (bkz. deploy/setup-secrets.sh):
#       gmail-oauth-web-client, groq-api-key, session-secret, cron-secret, token-encryption-key
set -euo pipefail

# --- Ayarlar (ortam degiskeniyle ezilebilir) ---
PROJECT_ID="${GCP_PROJECT_ID:?GCP_PROJECT_ID gerekli}"
REGION="${REGION:-europe-west1}"
SERVICE_NAME="${SERVICE_NAME:-mail-dashboard}"
REPO="${REPO:-mail-dashboard}"
SCHEDULE="${SCHEDULE:-*/15 * * * *}"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/web:latest"
RUNTIME_SA="${RUNTIME_SA:-mail-dashboard@${PROJECT_ID}.iam.gserviceaccount.com}"
SCHEDULER_SA="${SCHEDULER_SA:-mail-scheduler@${PROJECT_ID}.iam.gserviceaccount.com}"

gcloud config set project "$PROJECT_ID"

echo "==> Gerekli API'ler etkinlestiriliyor"
gcloud services enable \
  run.googleapis.com \
  cloudscheduler.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  firestore.googleapis.com

echo "==> Artifact Registry deposu"
gcloud artifacts repositories describe "$REPO" --location="$REGION" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "$REPO" \
    --repository-format=docker --location="$REGION"

echo "==> Firestore veritabani (Native mode)"
gcloud firestore databases describe --database="(default)" >/dev/null 2>&1 || \
  gcloud firestore databases create --location="$REGION" --type=firestore-native

echo "==> Servis hesaplari"
gcloud iam service-accounts describe "$RUNTIME_SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create mail-dashboard --display-name="Mail Dashboard Runtime"
gcloud iam service-accounts describe "$SCHEDULER_SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create mail-scheduler --display-name="Mail Dashboard Scheduler"

echo "==> IAM izinleri (secret erisimi + Firestore)"
for SECRET in gmail-oauth-web-client groq-api-key session-secret cron-secret token-encryption-key; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:${RUNTIME_SA}" \
    --role="roles/secretmanager.secretAccessor" >/dev/null
done
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/datastore.user" >/dev/null

echo "==> Imaj derleniyor ve gonderiliyor"
gcloud builds submit --tag "$IMAGE"

echo "==> Cloud Run Service olusturuluyor/guncelleniyor"
gcloud run deploy "$SERVICE_NAME" \
  --image="$IMAGE" \
  --region="$REGION" \
  --service-account="$RUNTIME_SA" \
  --allow-unauthenticated \
  --port=8080 \
  --min-instances=0 \
  --max-instances=4 \
  --set-env-vars="NODE_ENV=production,GCP_PROJECT_ID=${PROJECT_ID},USE_FIRESTORE=true" \
  --set-secrets="GROQ_API_KEY=groq-api-key:latest,SESSION_SECRET=session-secret:latest,CRON_SECRET=cron-secret:latest,TOKEN_ENCRYPTION_KEY=token-encryption-key:latest"

SERVICE_URL="$(gcloud run services describe "$SERVICE_NAME" --region="$REGION" --format='value(status.url)')"
echo "==> Servis URL: ${SERVICE_URL}"

echo "==> BASE_URL ve OAuth redirect ayarlaniyor"
gcloud run services update "$SERVICE_NAME" \
  --region="$REGION" \
  --update-env-vars="BASE_URL=${SERVICE_URL}"

echo "==> Cloud Scheduler (her ${SCHEDULE}) -> /api/cron/sync"
CRON_SECRET_VALUE="$(gcloud secrets versions access latest --secret=cron-secret)"
if gcloud scheduler jobs describe "${SERVICE_NAME}-sync" --location="$REGION" >/dev/null 2>&1; then
  gcloud scheduler jobs update http "${SERVICE_NAME}-sync" \
    --location="$REGION" \
    --schedule="$SCHEDULE" \
    --uri="${SERVICE_URL}/api/cron/sync" \
    --http-method=POST \
    --update-headers="X-Cron-Secret=${CRON_SECRET_VALUE}"
else
  gcloud scheduler jobs create http "${SERVICE_NAME}-sync" \
    --location="$REGION" \
    --schedule="$SCHEDULE" \
    --uri="${SERVICE_URL}/api/cron/sync" \
    --http-method=POST \
    --headers="X-Cron-Secret=${CRON_SECRET_VALUE}"
fi

echo ""
echo "Dagitim tamam."
echo "Uygulama:  ${SERVICE_URL}"
echo "ONEMLI:    Google Cloud Console -> OAuth client (Web) -> Authorized redirect URIs'e"
echo "           ${SERVICE_URL}/auth/callback adresini ekleyin."
