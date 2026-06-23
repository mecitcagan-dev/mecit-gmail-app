# Gmail AI Dashboard — Kurulum Rehberi

Çok kullanıcılı web uygulaması: kullanıcılar **"Google ile Bağlan"** ile Gmail hesaplarını
bağlar (şifre girilmez). Son **1 günün** mailleri konu başlığına göre gruplanır, **Groq**
yapay zekası ile özetlenir ve web panosunda gösterilir.

Bu rehber **sıfırdan** yazılmıştır. Her anahtarın **nereden alınacağı**, **nereye
yazılacağı** ve **ne işe yaradığı** adım adım anlatılır.

---

## İki aşamalı kurulum


| Aşama                | Ne yaparsınız?                 | Nerede çalışır?                   |
| -------------------- | ------------------------------ | --------------------------------- |
| **A — Yerel test**   | Bilgisayarınızda `npm run dev` | `http://localhost:3000`           |
| **B — Bulut (7/24)** | Google Cloud'a deploy          | İnternetten herkesin eriştiği URL |


**Önce A'yı bitirin.** Panoda "Google ile Bağlan" ve "Şimdi Senkronla" çalışıyorsa B'ye geçin.

Groq API anahtarını aldıysanız **Adım 3**'ten devam edin.

---

## Tüm değerler — özet tablo

Aşağıdaki tabloda her değişken tek satırda özetlenir. Detaylı adımlar sonraki bölümlerde.


| Değişken               | Zorunlu mu? (yerel) | Nereden alınır?                                        | Nereye yazılır?                    | Ne işe yarar?                   |
| ---------------------- | ------------------- | ------------------------------------------------------ | ---------------------------------- | ------------------------------- |
| `GROQ_API_KEY`         | **Evet**            | [console.groq.com/keys](https://console.groq.com/keys) | `.env`                             | Mailleri özetleyen yapay zeka   |
| `GOOGLE_CLIENT_ID`     | **Evet**            | Google Cloud Console → OAuth Web client                | `.env` **veya** `credentials.json` | "Google ile Bağlan" butonu      |
| `GOOGLE_CLIENT_SECRET` | **Evet**            | Aynı OAuth Web client                                  | `.env` **veya** `credentials.json` | OAuth güvenliği                 |
| `BASE_URL`             | **Evet**            | Siz yazarsınız (yerelde sabit)                         | `.env`                             | OAuth geri dönüş adresinin kökü |
| `TOKEN_ENCRYPTION_KEY` | Önerilir            | Siz üretirsiniz (rastgele)                             | `.env`                             | Gmail refresh token şifreleme   |
| `SESSION_SECRET`       | Önerilir            | Siz üretirsiniz (rastgele)                             | `.env`                             | Oturum çerezi imzalama          |
| `CRON_SECRET`          | Hayır (yerelde)     | Siz üretirsiniz / deploy script                        | `.env` (sadece bulut)              | Arka plan senkron koruması      |
| `GCP_PROJECT_ID`       | Hayır (yerelde)     | Google Cloud proje ID                                  | `.env` (sadece bulut)              | Firestore + Secret Manager      |
| `USE_FIRESTORE`        | Hayır (yerelde)     | `true` yazarsınız                                      | `.env` (sadece bulut)              | Veritabanı olarak Firestore     |


 `credentials.json` dosyası proje kökünde varsa `GOOGLE_CLIENT_ID` ve `GOOGLE_CLIENT_SECRET`
`.env`'e yazılmasa da olur — uygulama önce `credentials.json`'a bakar.

**Yerelde Firestore ve GCP_PROJECT_ID gerekmez.** Veriler `data/` klasörüne JSON olarak yazılır.

---

## AŞAMA A — Yerel kurulum (bilgisayarınızda test)

### Adım 0 — Ön koşullar

1. [Node.js](https://nodejs.org) **18 veya üzeri** kurulu olsun. Terminalde kontrol:

```powershell
node -v
npm -v
```

1. Proje klasörüne girin:

```powershell
cd C:\Users\Gaming\Desktop\mecit-gmail
```

1. Bağımlılıkları kurun (bir kez):

```powershell
npm install
```

---

### Adım 1 — `.env` dosyasını oluşturun

Proje kökünde `.env.example` var. Bunu kopyalayıp `.env` yapın:

```powershell
copy .env.example .env
```

Bundan sonra tüm gizli anahtarları `**.env**` dosyasına yazacaksınız. Bu dosya Git'e
girmez (güvenli).

---

### Adım 2 — Groq API anahtarı (`GROQ_API_KEY`)

**Ne işe yarar?** Mailleri konu gruplarına göre Türkçe özetler. Ücretsiz; kredi kartı gerekmez.

1. [https://console.groq.com](https://console.groq.com) → giriş yapın (Google veya e-posta).
2. Sol menüden **API Keys** (veya [console.groq.com/keys](https://console.groq.com/keys)).
3. **Create API Key** → anahtarı kopyalayın (`gsk_...` ile başlar).
4. `.env` dosyasını açın, şu satırı doldurun:

```env
GROQ_API_KEY=gsk_buraya_yapistirin
```

> Tırnak işareti koymayın. Boşluk bırakmayın.

---

### Adım 3 — Google Cloud projesi ve Gmail API

**Ne işe yarar?** Uygulamanın Gmail kutusuna (izinle) erişmesi için Google'ın onayı gerekir.

1. [Google Cloud Console](https://console.cloud.google.com) açın.
2. Üstteki proje seçiciden **yeni proje** oluşturun (ör. `mecit-gmail`) veya mevcut projeyi seçin.
3. Sol menü: **APIs & Services → Library**.
4. Arama kutusuna `Gmail API` yazın → **Gmail API** → **Enable** (Etkinleştir).

Proje ID'nizi not edin (ör. `mecit-gmail-500313`). Bulut deploy'da `GCP_PROJECT_ID` olarak
kullanılır; **yerel test için şimdilik gerekmez.**

---

### Adım 4 — OAuth izin ekranı (Consent Screen)

**Ne işe yarar?** Kullanıcı "Google ile Bağlan" dediğinde gördüğü izin sayfasının ayarları.

1. **APIs & Services → OAuth consent screen**.
2. **User Type:** **External** → Create.
3. Doldurun:
  - **App name:** `Gmail AI Dashboard` (istediğiniz isim)
  - **User support email:** kendi e-postanız
  - **Developer contact:** kendi e-postanız
4. **Scopes** adımında **Add or Remove Scopes**:
  - `.../auth/gmail.readonly` (Gmail okuma) ekleyin.
  - `openid`, `email`, `profile` genelde otomatik gelir.
5. **Test users** adımı — **çok önemli:**
  - Bağlamak istediğiniz her Gmail adresini **+ ADD USERS** ile ekleyin.
  - Örnek: `mecitcagan.dev@gmail.com`
  - Uygulama "Testing" modundayken **sadece bu listedeki hesaplar** bağlanabilir.
6. **Save and Continue** ile bitirin.

> İleride herkese açmak için: OAuth consent screen → **Publish App**. Şimdilik test için
> Test users yeterli.

---

### Adım 5 — OAuth Web Client (`GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`)

**Ne işe yarar?** "Google ile Bağlan" butonunun teknik kimliği. Şifre değil; Google'ın
verdiği uygulama kimliği.

**Önemli:** Eski **Desktop app** kimliği bu web uygulaması için uygun değil. **Web application**
tipinde olmalı.

#### 5a) Yeni Web client oluşturma (henüz yoksa)

1. **APIs & Services → Credentials**.
2. **+ CREATE CREDENTIALS → OAuth client ID**.
3. **Application type:** **Web application**.
4. **Name:** `Gmail Dashboard Local` (istediğiniz isim).
5. **Authorized redirect URIs** — **tam olarak** şunu ekleyin:

```
http://localhost:3000/auth/callback
```

1. **Create**.
2. Açılan pencerede:
  - **Client ID** → `GOOGLE_CLIENT_ID`
  - **Client secret** → `GOOGLE_CLIENT_SECRET`
3. İsterseniz **Download JSON** deyin; dosyayı proje köküne `**credentials.json`** adıyla kaydedin.

#### 5b) Değerleri `.env`'e yazma

`.env` dosyasında:

```env
GOOGLE_CLIENT_ID=123456789-xxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxx
BASE_URL=http://localhost:3000
```

**VEYA** indirdiğiniz JSON'u doğrudan proje köküne `credentials.json` olarak koyun. İçinde
`"web": { "client_id": "...", "client_secret": "..." }` olmalı. Bu durumda `.env`'deki
`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` satırlarını boş bırakabilirsiniz.

`BASE_URL` yerelde **değiştirmeyin** — OAuth geri dönüşü şu adrese gider:

```
http://localhost:3000/auth/callback
```

Bu adres Adım 5a'daki redirect URI ile **birebir aynı** olmalı (sonunda `/` olmadan).

---

### Adım 6 — Güvenlik anahtarları (`SESSION_SECRET` + `TOKEN_ENCRYPTION_KEY`)

**Ne işe yarar?**


| Anahtar                | Açıklama                                                          |
| ---------------------- | ----------------------------------------------------------------- |
| `SESSION_SECRET`       | Tarayıcıda oturum çerezini imzalar. Başkası taklit edemesin diye. |
| `TOKEN_ENCRYPTION_KEY` | Gmail refresh token'ı diskte (`data/`) şifreli saklar.            |


Bunları **siz üretirsiniz**; Google veya Groq'tan alınmaz. Rastgele, uzun bir metin olmalı.

**Windows PowerShell** ile üretin:

```powershell
# SESSION_SECRET için (bir satır kopyalayın):
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))

# TOKEN_ENCRYPTION_KEY için (ayrı bir satır üretin):
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

Her komut farklı bir çıktı verir. İkisini `.env`'e yazın:

```env
SESSION_SECRET=ilk_komuttan_gelen_uzun_metin
TOKEN_ENCRYPTION_KEY=ikinci_komuttan_gelen_uzun_metin
```

> Yerelde boş bırakırsanız uygulama geliştirme varsayılanı kullanır; **canlıya çıkmadan
> önce mutlaka doldurun.**

`CRON_SECRET` yerelde **gerekmez** (yorum satırı olarak kalabilir).

---

### Adım 7 — Yerelde bilinçli olarak BOŞ bırakılacaklar

`.env` dosyanız yerel test için kabaca şöyle görünmeli:

```env
GROQ_API_KEY=gsk_...
GOOGLE_CLIENT_ID=...          # veya credentials.json kullanıyorsanız boş
GOOGLE_CLIENT_SECRET=...
BASE_URL=http://localhost:3000
SESSION_SECRET=...
TOKEN_ENCRYPTION_KEY=...

# Asagidakiler YERELDE BOS / YORUM — dokunmayin:
# USE_FIRESTORE=
# GCP_PROJECT_ID=
# CRON_SECRET=
```


| Değişken         | Yerelde neden boş?                                           |
| ---------------- | ------------------------------------------------------------ |
| `USE_FIRESTORE`  | Veriler `data/users/` ve `data/snapshots/` klasörüne yazılır |
| `GCP_PROJECT_ID` | Sadece Google Cloud deploy için                              |
| `CRON_SECRET`    | Sadece bulutta Scheduler'ın arka plan senkronu için          |


---

### Adım 8 — Uygulamayı çalıştırın ve test edin

```powershell
npm run dev
```

Terminalde şunu görmelisiniz:

```
Gmail AI Dashboard 3000 portunda calisiyor (prod=false).
```

Tarayıcıda açın: **[http://localhost:3000](http://localhost:3000)**

#### Test akışı

1. **Google ile Bağlan** → Google hesabınızı seçin → izinleri onaylayın.
2. Panoya dönersiniz; üstte e-posta adresiniz görünür.
3. **Şimdi Senkronla** → son 1 günün mailleri çekilir, gruplanır, Groq ile özetlenir.
4. Konu grupları, öncelik rozetleri ve AI özetleri listelenir.

Başarılı senkron sonrası proje kökünde `data/` klasörü oluşur (git'e girmez).

---

## AŞAMA B — Bulut dağıtımı (7/24, bilgisayar kapalıyken)

Yerel test çalışıyorsa bu aşamaya geçin. Ek olarak [gcloud CLI](https://cloud.google.com/sdk/docs/install)
kurulu olmalı.

### Bulutta eklenen kavramlar


| Kavram              | Basit açıklama                                                                       |
| ------------------- | ------------------------------------------------------------------------------------ |
| **GCP_PROJECT_ID**  | Google Cloud'daki projenizin kimliği (Console üst çubukta veya proje ayarlarında)    |
| **Firestore**       | Kullanıcı ve mail özetlerinin tutulduğu Google veritabanı (yereldeki `data/` yerine) |
| **Secret Manager**  | API anahtarlarının güvenli saklandığı kasa (`.env` yerine)                           |
| **Cloud Run**       | Uygulamanın 7/24 çalıştığı sunucu                                                    |
| **Cloud Scheduler** | Her 15 dakikada "tüm kullanıcıları senkronla" diyen zamanlayıcı                      |


### Adım 9 — gcloud ile giriş ve proje

**Ne yapıyorsunuz?** Bilgisayarınızı Google Cloud hesabınıza ve doğru projeye bağlıyorsunuz.

#### 9.1 — gcloud kurulu mu?

PowerShell veya Cursor terminalinde:

```powershell
gcloud --version
```

- **Çalışıyorsa** → 9.2'ye geçin.
- **`gcloud is not recognized` hatası** → [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) kurun.
  Kurulum sırasında açılan sihirbazda giriş yapıp projeyi seçebilirsiniz.
  **Cursor'u tamamen kapatıp yeniden açın** (PATH güncellenmesi için). Bilgisayarı
  yeniden başlatmanız genelde gerekmez.

#### 9.2 — Giriş ve proje seçimi

Kurulum sihirbazında zaten giriş yaptıysanız `gcloud auth login` **tekrar gerekmez**.
Yine de emin olmak için:

```powershell
gcloud auth login
gcloud config set project SIZIN_PROJE_ID
```

`SIZIN_PROJE_ID` = Adım 3'teki proje kimliği (ör. `mecit-gmail-500313`).
[Cloud Console](https://console.cloud.google.com) üst çubukta yazar; **proje adı değil,
proje ID'si** kullanın.

Doğrulama:

```powershell
gcloud config get-value project
```

Çıktıda `mecit-gmail-500313` gibi ID'niz görünmeli.

---

### Adım 10 — Secret'ları Google'a yükleme

**Ne yapıyorsunuz?** Yerelde `.env` dosyasındaki gizli anahtarları Google'ın **Secret
Manager** kasasına yüklüyorsunuz. Bulutta uygulama `.env` okumaz; secret'ları oradan alır.

**Bu adım deploy'dan ÖNCE yapılmalıdır.** Adım 11 (`deploy.sh`) bu secret'ların var
olduğunu varsayar.

#### 10.1 — Ön koşullar (kontrol listesi)

| # | Kontrol | Nasıl? |
| - | ------- | ------ |
| 1 | Adım 9 tamam | `gcloud config get-value project` doğru ID döndürüyor |
| 2 | Faturalandırma açık | [Cloud Console → Billing](https://console.cloud.google.com/billing) — Cloud Run / Firestore / Secret Manager için gerekli (çoğu kullanımda düşük maliyet veya ücretsiz kota) |
| 3 | `credentials.json` proje kökünde | Adım 5'te indirdiğiniz **Web application** JSON dosyası `mecit-gmail\credentials.json` konumunda |
| 4 | Groq anahtarı hazır | `.env` dosyanızdaki `GROQ_API_KEY=gsk_...` değerini kopyalayın |
| 5 | Bash terminali | Aşağıdaki komutlar **PowerShell'de çalışmaz**; **Git Bash** veya **WSL** kullanın |

**Git Bash yoksa:** [Git for Windows](https://git-scm.com/download/win) kurun. Kurulumdan
sonra Başlat menüsünden **Git Bash** açın.

#### 10.2 — Proje klasörüne gidin

Git Bash'te:

```bash
cd /c/Users/Gaming/Desktop/mecit-gmail
```

(Kendi kullanıcı adınıza göre yolu düzeltin. `pwd` ile doğrulayın; `deploy/` klasörü
görünmeli.)

#### 10.3 — Değişkenleri ayarlayıp script'i çalıştırın

Aşağıdaki komutlarda **iki yeri** kendi değerlerinizle değiştirin:

- `SIZIN_PROJE_ID` → örn. `mecit-gmail-500313`
- `gsk_...` → `.env` dosyanızdaki gerçek Groq anahtarı

```bash
export GCP_PROJECT_ID="mecit-gmail-500313"
export GROQ_API_KEY="gsk_buraya_env_dosyasindan_yapistirin"
export OAUTH_CLIENT_FILE="credentials.json"
bash deploy/setup-secrets.sh
```

**Ne olur?** Script sırayla şunları yapar:

1. Google Cloud projenizi seçer
2. Secret Manager'da 5 gizli değer oluşturur veya günceller
3. Son satırda `Tamamlandi.` yazar

**Başarılı çıktı örneği:**

```
==> gmail-oauth-web-client (credentials.json)
  gmail-oauth-web-client olusturuluyor.
==> groq-api-key
...
==> token-encryption-key
Tamamlandi.
```

#### 10.4 — Oluşturulan secret'lar

| Secret adı | İçerik | Kim sağlar? |
| ---------- | ------ | ----------- |
| `gmail-oauth-web-client` | `credentials.json` dosyasının tamamı | Siz (dosya) |
| `groq-api-key` | Groq API anahtarı | Siz (`.env`'den) |
| `session-secret` | Oturum çerezi imzalama anahtarı | Script (rastgele üretir) |
| `cron-secret` | Arka plan senkron koruması | Script (rastgele üretir) |
| `token-encryption-key` | Gmail refresh token şifreleme | Script (rastgele üretir) |

**Önemli:** Yerel `.env` içindeki `SESSION_SECRET` ve `TOKEN_ENCRYPTION_KEY` ile buluttaki
**farklıdır**; bu normal. Bulutta script'in ürettiği değerler kullanılır.

#### 10.5 — Sık hatalar (Adım 10)

| Hata / belirti | Çözüm |
| -------------- | ----- |
| `GCP_PROJECT_ID gerekli` | `export GCP_PROJECT_ID="..."` satırını çalıştırdınız mı? |
| `GROQ_API_KEY gerekli` | `export GROQ_API_KEY="gsk_..."` — tırnak içinde, boşluksuz |
| `credentials.json bulunamadi` | Git Bash'te proje kökünde misiniz? `ls credentials.json` |
| `Permission denied` / billing | Cloud Console'da faturalandırmayı etkinleştirin |
| `openssl: command not found` | Git for Windows ile gelen OpenSSL yeterli; Git Bash kullanın |
| PowerShell'de `export` çalışmıyor | Git Bash veya WSL kullanın |

---

### Adım 11 — Deploy (uygulamayı buluta yükleme)

**Ne yapıyorsunuz?** Uygulama kodunu Docker imajı olarak derleyip **Cloud Run**'a
yüklüyorsunuz. Script ayrıca Firestore veritabanını, IAM izinlerini ve 15 dakikalık
otomatik senkron zamanlayıcısını kurar.

**Süre:** İlk deploy genelde **5–15 dakika** sürer (imaj derleme dahil).

#### 11.1 — Komutlar

Yine **Git Bash**'te, proje kökünde:

```bash
cd /c/Users/Gaming/Desktop/mecit-gmail

export GCP_PROJECT_ID="mecit-gmail-500313"
export REGION="europe-west1"
bash deploy/deploy.sh
```

`REGION` varsayılanı `europe-west1` (Belçika). Türkiye'ye yakın bölge; değiştirmeniz
gerekmez.

#### 11.2 — Script adım adım ne yapar?

| Sıra | Ekranda göreceğiniz | Anlamı |
| ---- | ------------------- | ------ |
| 1 | `Gerekli API'ler etkinlestiriliyor` | Cloud Run, Firestore, Secret Manager vb. açılır |
| 2 | `Artifact Registry deposu` | Docker imajlarının saklandığı depo |
| 3 | `Firestore veritabani` | Kullanıcı ve mail özetleri için veritabanı (yereldeki `data/` yerine) |
| 4 | `Servis hesaplari` / `IAM izinleri` | Uygulamanın secret ve Firestore'a erişim izni |
| 5 | `Imaj derleniyor` | `gcloud builds submit` — en uzun adım |
| 6 | `Cloud Run Service` | Uygulama yayına alınır |
| 7 | `Servis URL: https://...` | **Bu URL'yi kopyalayın** — Adım 12 ve 13 için gerekli |
| 8 | `BASE_URL ve OAuth redirect ayarlaniyor` | Uygulama kendi canlı adresini bilir hale gelir |
| 9 | `Cloud Scheduler` | Her 15 dakikada otomatik senkron |

**Başarılı son satırlar örneği:**

```
Dagitim tamam.
Uygulama:  https://mail-dashboard-xxxxx-ew.a.run.app
ONEMLI:    Google Cloud Console -> OAuth client (Web) -> Authorized redirect URIs'e
           https://mail-dashboard-xxxxx-ew.a.run.app/auth/callback adresini ekleyin.
```

Terminaldeki `https://mail-dashboard-...` adresini bir yere not edin.

#### 11.3 — Yerel veriler buluta taşınır mı?

**Hayır.** `data/` klasöründeki kullanıcılar ve özetler yalnızca bilgisayarınızdadır.
Canlı sitede herkes **yeniden "Google ile Bağlan"** demelidir.

#### 11.4 — Sık hatalar (Adım 11)

| Hata / belirti | Çözüm |
| -------------- | ----- |
| Secret bulunamadı | Önce Adım 10'u (`setup-secrets.sh`) bitirin |
| Cloud Build failed | Terminaldeki kırmızı hata satırını okuyun; çoğunlukla billing veya API etkin değil |
| `gcloud builds submit` uzun sürüyor | Normal; bekleyin |
| Deploy bitti ama site açılmıyor | 1–2 dk bekleyin; Cloud Run soğuk başlatma olabilir |

---

### Adım 12 — OAuth redirect URI'yi buluta ekleyin (kritik)

**Ne yapıyorsunuz?** Google'a, canlı site adresinizden dönüşe izin veriyorsunuz.
**Bu adımı atlamanız halinde** canlı sitede "Google ile Bağlan" → `redirect_uri_mismatch`
hatası alırsınız.

**Ne zaman?** Adım 11 bittikten **sonra** — çünkü canlı URL'yi ancak o zaman bilirsiniz.

#### 12.1 — Redirect URI'yi oluşturun

Adım 11'deki servis URL'nize `/auth/callback` ekleyin:

```
https://mail-dashboard-xxxxx-ew.a.run.app/auth/callback
```

- `https://` ile başlamalı
- Sonda `/` **olmamalı** (`.../auth/callback/` yanlış)
- `localhost` değil; deploy çıktısındaki **gerçek Cloud Run adresi**

#### 12.2 — Google Cloud Console'da ekleyin

1. [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials) açın.
2. **OAuth 2.0 Client IDs** listesinde **Web application** tipindeki client'ınıza tıklayın
   (Adım 5'te oluşturduğunuz).
3. **Authorized redirect URIs** bölümünde **+ ADD URI**.
4. Adım 12.1'deki adresi yapıştırın:

   ```
   https://mail-dashboard-xxxxx-ew.a.run.app/auth/callback
   ```

5. **Save** (Kaydet).

**Yerel URI'yi silmeyin.** Listede şunların **ikisi birden** kalabilir:

```
http://localhost:3000/auth/callback          ← yerel geliştirme
https://mail-dashboard-xxxxx-ew.a.run.app/auth/callback   ← canlı site
```

Değişikliğin etkili olması birkaç saniye sürebilir.

---

### Adım 13 — Canlı test

**Ne yapıyorsunuz?** Buluttaki uygulamanın uçtan uca çalıştığını doğruluyorsunuz.

#### 13.1 — Test adımları

1. Tarayıcıda Adım 11'deki **servis URL**'ini açın (ör. `https://mail-dashboard-xxxxx-ew.a.run.app`).
2. **Google ile Bağlan** → hesabınızı seçin → izinleri onaylayın.
   - "Uygulama doğrulanmadı" uyarısı: Testing modunda normal → **Gelişmiş → Git**.
   - `access_denied`: OAuth consent screen → **Test users** listesine Gmail'inizi ekleyin.
   - `redirect_uri_mismatch`: Adım 12'yi tekrar kontrol edin (URI birebir aynı mı?).
3. Panoda e-posta adresiniz görünmeli.
4. **Şimdi Senkronla** → mailler çekilmeli, konu grupları ve AI özetleri listelenmeli.
5. (İsteğe bağlı) 15 dakika sonra sayfayı yenileyin — Cloud Scheduler arka planda da
   senkron yapar (yeni mail varsa snapshot güncellenir).

#### 13.2 — Başarı kriterleri

| Kontrol | Beklenen |
| ------- | -------- |
| Ana sayfa açılıyor | Landing veya dashboard görünür |
| Google ile Bağlan | Hata yok, panele yönlendirme |
| Şimdi Senkronla | Özetler yüklenir; terminal yok (artık bulutta çalışıyor) |
| Firestore | [Console → Firestore](https://console.cloud.google.com/firestore) → `gmailUsers` / `gmailSnapshots` koleksiyonları oluşur |

#### 13.3 — Güncelleme (kod değiştirdikten sonra)

Kodu değiştirdikten sonra yeniden yayınlamak için Adım 11'i tekrarlayın:

```bash
export GCP_PROJECT_ID="mecit-gmail-500313"
export REGION="europe-west1"
bash deploy/deploy.sh
```

Adım 10 ve 12'yi yalnızca secret veya URL değiştiyse tekrar gerekir.

---

### Aşama B — özet akış

```
Adım 9   → gcloud giriş + proje seçimi
Adım 10  → setup-secrets.sh  (Git Bash, .env + credentials.json)
Adım 11  → deploy.sh           (Git Bash, URL'yi not et)
Adım 12  → OAuth redirect URI ekle  (Console, manuel)
Adım 13  → Canlı URL'de test
```

**Hangi terminal?**

| İş | Terminal |
| -- | -------- |
| `gcloud auth login`, `gcloud config` | PowerShell veya Cursor |
| `deploy/setup-secrets.sh`, `deploy/deploy.sh` | **Git Bash** (veya WSL) |
| Tarayıcı testi | Herhangi bir tarayıcı |

---

## Sık sorulan sorular

### `credentials.json` ile `.env` arasındaki fark?

İkisi de OAuth kimliği sağlar. **Biri yeterli:**

- `credentials.json` (Web tipi JSON) proje kökünde → uygulama otomatik okur.
- Veya aynı `client_id` / `client_secret` değerlerini `.env`'e yazarsınız.

İkisini birden doldurmanız şart değil.

### Eski `token.json` gerekli mi?

**Hayır.** Web uygulamasında her kullanıcının token'ı `data/` (yerel) veya Firestore
(bulut) içinde tutulur. `token.json` eski tek hesaplı `monitor` aracı içindir.

### "Google bu uygulamayı doğrulamadı" uyarısı

Testing modunda normal. **Advanced → Go to ... (unsafe)** ile devam edin. Test user
listesinde olmanız gerekir.

### `access_denied` hatası

OAuth consent screen → **Test users** listesine bağlamaya çalıştığınız Gmail'i ekleyin.

### `redirect_uri_mismatch` hatası

Google Console'daki redirect URI ile uygulamanın kullandığı adres uyuşmuyor.

- Yerel: tam olarak `http://localhost:3000/auth/callback`
- `.env` içinde `BASE_URL=http://localhost:3000` (sonunda `/` yok)

### Groq kotası biterse?

[console.groq.com](https://console.groq.com) → kullanım/limit sayfası. Günde ~14.400
istek (model bazlı değişebilir). Grup başına tek istek tasarruf sağlar.

---

## `config.json` ayarları (isteğe bağlı)

Genelde dokunmanız gerekmez; varsayılanlar uygundur.


| Alan                     | Varsayılan             | Anlamı                                |
| ------------------------ | ---------------------- | ------------------------------------- |
| `monitorLookbackMinutes` | `1440`                 | Son kaç dakikalık mail (1440 = 1 gün) |
| `maxMailsPerAnalysis`    | `50`                   | Bir senkronda en fazla kaç mail       |
| `aiProvider`             | `groq`                 | Yapay zeka sağlayıcısı                |
| `aiModel`                | `llama-3.1-8b-instant` | Groq model adı                        |


---

## Sorun giderme


| Belirti                                   | Kontrol                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| `GROQ_API_KEY tanimli degil`              | `.env` var mı? Anahtar `gsk_` ile başlıyor mu? Sunucuyu yeniden başlatın. |
| `Google OAuth istemci bilgisi bulunamadi` | `credentials.json` veya `GOOGLE_CLIENT_ID` + `SECRET`                     |
| `invalid_state`                           | Çerez engeli; gizli pencerede deneyin veya `SESSION_SECRET` sabit kalsın  |
| Bağlandı ama mail yok                     | Son 1 günde gelen kutusunda mail var mı? **Şimdi Senkronla**              |
| Bulutta Firestore hatası                  | `deploy.sh` çalıştı mı? `USE_FIRESTORE=true` Cloud Run'da ayarlı mı?      |
| `gcloud is not recognized` (Cursor)       | Google Cloud CLI kurun; **Cursor'u tamamen kapatıp açın**                 |
| `export: command not found`               | PowerShell'de değil; **Git Bash** kullanın (Adım 10–11)                    |
| `redirect_uri_mismatch` (canlı site)      | Adım 12: Cloud Run URL + `/auth/callback` Console'a eklendi mi?           |
| Deploy secret hatası                      | Önce `bash deploy/setup-secrets.sh` (Adım 10) bitmiş olmalı               |


---

## Nasıl çalışır? (kısa)

```mermaid
flowchart LR
  User[Kullanici] -->|Google ile Baglan| App[Web Uygulamasi]
  App --> Gmail[Gmail API]
  App --> Groq[Groq API]
  App --> Store[(data/ veya Firestore)]
  Scheduler[Cloud Scheduler] -->|15 dk| App
```



---

## Eski yardımcı komutlar

Web panosundan bağımsız; tek hesap + eski `token.json` ile çalışır:

```powershell
npm run excel      # Excel konu gruplama
npm run monitor    # E-posta raporu (eski sistem)
npm run setup-oauth # Desktop OAuth (eski sistem)
```

---

## Dosya yapısı (özet)

```
mecit-gmail/
  .env                 ← GİZLİ: tüm yerel anahtarlar (siz doldurursunuz)
  credentials.json     ← GİZLİ: Google OAuth Web client JSON (isteğe bağlı)
  config.json          ← Genel ayarlar (lookback, model)
  data/                ← Yerel kullanıcı + snapshot (otomatik oluşur)
  src/                 ← Uygulama kodu
  public/              ← Web arayüzü
  deploy/              ← Bulut kurulum scriptleri
```

**Asla Git'e commit etmeyin:** `.env`, `credentials.json`, `token.json`, `data/`