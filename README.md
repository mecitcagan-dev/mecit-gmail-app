# mecit-gmail

Gmail **gelen kutusundaki** maillerin konu başlıklarını gruplayıp **Excel** çıktısı üreten
Node.js uygulaması. `Re:` / `Fwd:` / `Yan:` / `İlt:` gibi önekler temizlenir, aynı yazışma tek
grupta toplanır. Çıktı iki sayfalıdır: **Özet** (konu + adet) ve **Detay** (tüm maillerin dökümü).

Erişim **Gmail API (OAuth2)** ile, **salt-okunur** izinle yapılır — uygulama hiçbir maili
değiştirmez veya silmez.

---

## Gereksinimler

- [Node.js](https://nodejs.org) 18 veya üzeri (kurulu değilse linkten indirin).

---

## Tek Seferlik Kurulum (Google Cloud)

Bu adımlar yalnızca bir kez yapılır. Sonunda elde edeceğiniz `credentials.json` dosyasını
projenin kök klasörüne koyacaksınız.

1. **Google Cloud Console**'a girin: https://console.cloud.google.com
2. Üstteki proje seçiciden **yeni bir proje** oluşturun (örn. "mecit-gmail").
3. Sol menü → **APIs & Services → Library** → arama kutusuna **Gmail API** yazıp açın ve
   **Enable** (Etkinleştir) deyin.
4. Sol menü → **APIs & Services → OAuth consent screen**:
   - User type: **External** seçin → Create.
   - Uygulama adı (örn. "mecit-gmail"), destek e-postası ve geliştirici e-postası alanlarına
     kendi adresinizi yazın → kaydedip devam edin.
   - **Test users** adımında **kendi Gmail adresinizi** (ve kullanacak diğer kişileri, en fazla 100) ekleyin.
     > Test modunda çalışır; ancak girişin **7 günde bir geçersiz olması** ve çoklu kullanıcı
     > durumu için aşağıdaki **"Kimler kullanabilir?"** bölümüne bakın.
5. Sol menü → **APIs & Services → Credentials** → **Create Credentials → OAuth client ID**:
   - Application type: **Desktop app** seçin → Create.
   - Açılan pencerede **Download JSON** ile dosyayı indirin.
6. İndirdiğiniz dosyayı **`credentials.json`** adıyla bu projenin kök klasörüne koyun
   (`C:\projects\mecit-gmail\credentials.json`).

---

## Kimler kullanabilir? (kimlik bilgisi & çoklu kullanıcı)

**Her kullanıcının kendi "API anahtarı"nı alması zorunlu değildir.** `credentials.json`
**uygulamaya** aittir, kullanıcıya değil — bir kez oluşturulur ve paylaşılabilir. Kullanıcılar
yalnızca tarayıcıdan **kendi Gmail hesaplarıyla giriş yapar**; bu giriş onlara özel `token.json`
dosyasını otomatik üretir (manuel anahtar adımı yoktur).

| Dosya              | Kime ait                              | Nasıl gelir                                    |
|--------------------|---------------------------------------|------------------------------------------------|
| `credentials.json` | Uygulamaya (tek, siz oluşturursunuz)  | Google Cloud'dan bir kez indirilir, paylaşılabilir |
| `token.json`       | Her kullanıcıya özel                   | İlk girişte tarayıcıdan otomatik oluşur        |

> Not: Gmail teknik olarak "API key" değil **OAuth client** kullanır (API key'ler herkese açık
> veriler içindir). Tümü **ücretsizdir**; kredi kartı/fatura gerekmez.

### İki dağıtım modeli

**Model A — Tek ortak `credentials.json`**
Siz bir proje açıp `credentials.json`'ı kullanacak herkese verirsiniz. **OAuth consent screen →
Test users** listesine her kişinin Gmail adresini eklemeniz gerekir (en fazla 100 kişi).

**Model B — Herkes kendi projesini açar**
Her kişi yukarıdaki "Tek Seferlik Kurulum"u kendisi için bir kez yapar. Kimse kimseye bağımlı
olmaz, ortak sır paylaşılmaz; herkes kendi projesini bağımsız yönetir.

> **Kod her iki modelde de aynıdır** — değişiklik gerekmez. Fark yalnızca Google Cloud tarafında
> ve hangi `credentials.json`'ın projeye konduğundadır.

### ⚠️ "7 gün" kuralı ve production'a alma

Proje **"Testing"** durumundayken, Gmail gibi hassas izinlerde **giriş 7 günde bir geçersiz olur**
ve kullanıcı yeniden login yapmak zorunda kalır. Kalıcı kullanım için bunu kapatın:

**APIs & Services → OAuth consent screen → Publishing status → "Publish app"** ile durumu
**"In production"** yapın. "Doğrulanmamış uygulama" uyarısı çıkar, ancak siz (ve en fazla 100
kullanıcı) **Advanced → Go to … (unsafe)** ile geçebilirsiniz; giriş bundan sonra kalıcı olur.

> Çok sayıda **tanımadığınız** kullanıcıya açık dağıtım, Gmail "restricted" (en hassas) izin
> sınıfında olduğundan Google'ın **doğrulama + güvenlik denetimi** istemesine yol açar — kişisel
> kullanım veya küçük ekip için buna gerek yoktur.

### Hızlı öneri

- **Sadece siz veya 1-2 kişi:** Kendi projeniz + kişileri test user ekleyin, sonra **production'a
  alın** (7 gün sorununu bitirir). En az uğraş.
- **Tanıdığınız küçük ekip (≤100 kişi):** Tek ortak proje (Model A) + production.
- **Tam bağımsızlık isteniyorsa:** Model B — herkes kendi projesini açar.

---

## Kullanım

### Kolay yol (Windows)
`run.bat` dosyasına **çift tıklayın**. İlk çalıştırmada bağımlılıklar otomatik kurulur.

### Komut satırı
```bat
npm install
npm start
```

**İlk çalıştırmada** tarayıcı açılır → cihazınızdaki Gmail hesabıyla giriş yapıp izni onaylayın.
Erişim bilgisi `token.json` dosyasına kaydedilir; **sonraki çalıştırmalarda tarayıcı açılmaz**.

> "Google bu uygulamayı doğrulamadı" uyarısı görürseniz: **Advanced → Go to mecit-gmail (unsafe)**
> deyin. Bu, kendi oluşturduğunuz test uygulaması olduğu için normaldir.

Çıktı `output/` klasörüne `gmail-konu-gruplama_YYYY-MM-DD_HHmm.xlsx` adıyla yazılır.

---

## Ayarlar (`config.json`)

| Alan          | Açıklama                                                                 | Varsayılan |
|---------------|--------------------------------------------------------------------------|-----------|
| `daysBack`    | Son kaç günün maili taransın (göreli aralık).                            | `30`      |
| `startDate`   | Açık başlangıç tarihi `"YYYY-MM-DD"`. Doluysa `daysBack` yok sayılır.    | `""`      |
| `endDate`     | Açık bitiş tarihi `"YYYY-MM-DD"`. `startDate` ile birlikte kullanılır.   | `""`      |
| `scope`       | `"inbox"` → yalnızca gelen kutusu. Boş bırakılırsa tüm posta taranır.    | `"inbox"` |
| `maxResults`  | Güvenlik üst sınırı (en fazla kaç mail çekilsin).                        | `2000`    |
| `concurrency` | Başlık çekiminde eşzamanlı istek sayısı (hız ↔ kota dengesi).            | `15`      |
| `outputDir`   | Excel dosyalarının yazılacağı klasör.                                    | `"output"`|

**Örnek — belirli bir tarih aralığı:**
```json
{
  "startDate": "2026-01-01",
  "endDate": "2026-03-31",
  "scope": "inbox",
  "maxResults": 5000,
  "concurrency": 15,
  "outputDir": "output"
}
```

---

## Excel Çıktısı

- **Özet** sayfası: `Konu | Adet | İlk Tarih | Son Tarih | Farklı Gönderen` — adet'e göre azalan,
  başlık satırı sabit, filtre açık.
- **Detay** sayfası: `Tarih | Gönderen | Konu (orijinal) | Grup (normalize)` — tarihe göre sıralı.

---

## Güvenlik Notları

- `credentials.json` ve `token.json` **gizli** dosyalardır; `.gitignore` ile dışarıda tutulur,
  kimseyle paylaşmayın.
- İzin **salt-okunur** (`gmail.readonly`); uygulama mail gönderemez, silemez, değiştiremez.
- Erişimi istediğiniz an https://myaccount.google.com/permissions üzerinden geri çekebilirsiniz.

---

## Sorun Giderme

| Belirti                                   | Çözüm                                                                 |
|-------------------------------------------|----------------------------------------------------------------------|
| `credentials.json bulunamadi`             | Kurulum adımlarını tamamlayıp dosyayı kök klasöre koyun.             |
| `access_denied` / izin ekranı reddi       | OAuth consent screen'de kendinizi **test user** olarak eklediniz mi? |
| Tarayıcı açılmıyor                         | `token.json` zaten var demektir; silip tekrar çalıştırın.            |
| Mail bulunamadı                           | `config.json`'daki tarih aralığını genişletin.                       |
| Hesabı değiştirmek istiyorum              | `token.json`'ı silin; sonraki çalıştırmada tarayıcı yeniden açılır.  |
