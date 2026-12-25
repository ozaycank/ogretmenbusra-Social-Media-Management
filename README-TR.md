# ÖğretmenBüşra Sosyal Medya Merkezi

**https://ogretmenbusra.com** için hazırlanmış, tamamen **ücretsiz** ve **yerel bilgisayarda çalışan** sosyal medya içerik hazırlama ve Telegram yayınlama uygulaması.

Bu uygulama mevcut web sitesinin kod deposundan bağımsız çalışır, hiçbir ücretli yapay zekâ veya SaaS servisi kullanmaz ve tüm gizli anahtarları yalnızca yerel backend sunucusunda tutar.

---

## Temel Özellikler

- **Gerçek Site API Senkronizasyonu:** `ogretmenbusra.com` sosyal akışından materyal ve haberleri güvenli biçimde çeker, değişiklikleri yerel tarayıcı veritabanında (**IndexedDB**) saklar.
- **Gerçek Dosya Önizleme:** Materyallerin `PDF`, `JPG`, `JPEG`, `DOCX` ve `ZIP` (içerik seçici ile) dosyalarından ilk sayfa önizlemesi üretir; önizleme üretilemezse sitenin mevcut `/api/og` görselini yedek olarak kullanır.
- **Sıfır Maliyetli Görsel Üretim Motoru:** Tarayıcı içindeki HTML5 Canvas ile Türkçe tipografi ve marka kimliğine uygun, indirilebilir PNG görseller üretir:
  - Instagram Gönderisi (`1080x1350`)
  - Instagram Hikâyesi (`1080x1920`)
  - X (Twitter) Yatay Kartı (`1200x675`)
  - Telegram Kanal Kartı (`1200x1200`)
  - WhatsApp Paylaşım Kartı (`1080x1080`)
- **Platforma Özel Metin Şablonları ve UTM Bağlantıları:** Telegram, Instagram, X ve WhatsApp için ayrı metinler ve tıklama takibi için otomatik UTM bağlantıları oluşturur; tüm metinler düzenlenebilir.
- **Gerçek Telegram Bot API Entegrasyonu (`sendPhoto`):**
  - Ayarlar ekranından mesaj göndermeden **salt okunur bağlantı ve yetki testi** (`getMe`, `getChat`, `getChatMember`, `can_post_messages`).
  - Stüdyo ekranından **iki adımlı manuel onay** ile kanala gerçek PNG görsel, açıklama (`≤ 1024` karakter) ve tıklanabilir içerik bağlantısı butonu (`inline_keyboard`) gönderimi.
  - Çift gönderim koruması, revizyon kilidi, belirsiz ağ yanıtlarında otomatik tekrar göndermeme (`Sonuç Doğrulanamadı`) ve IndexedDB tabanlı **Paylaşım Geçmişi**.
- **Manuel Paylaşım Akışları:** Instagram, Instagram Hikâye, X ve WhatsApp için metin kopyalama, görsel indirme ve doğrudan paylaşım yardımcıları.

---

## Sistem Gereksinimleri (Windows)

- Windows 10 veya Windows 11
- **Node.js 20 LTS** veya **Node.js 22 LTS** (`https://nodejs.org`)
- Güncel bir web tarayıcısı (Chrome, Edge veya Firefox)

---

## Kurulum Adımları

### 1. Ortam Değişkenlerini Hazırlayın (`.env.local`)

Proje ana klasöründeki `.env.example` dosyasını kopyalayıp adını **`.env.local`** yapın ve kendi gizli değerlerinizi girin:

```env
SITE_FEED_URL=https://ogretmenbusra.com/api/social/feed
SOCIAL_FEED_SECRET=BURAYA_GIZLI_FEED_ANAHTARI
TELEGRAM_BOT_TOKEN=BURAYA_BOTFATHER_TOKENI
TELEGRAM_CHANNEL_ID=@kanal_kullanici_adiniz_veya_-100xxxxxxxxxx
```

> **Önemli:** `.env.local` dosyası `.gitignore` içinde tanımlıdır; GitHub'a veya başka bir depoya kesinlikle yüklenmez. Gizli değerleri kimseyle paylaşmayın.

#### `HOST` ve `PORT` Ayarları
`HOST` ve `PORT` tanımlamanız zorunlu değildir:
- Yerel Windows kullanımında uygulama otomatik olarak **`127.0.0.1:3000`** üzerinde çalışır.
- Bulut/önizleme ortamlarında otomatik olarak uygun arayüze bağlanır.

---

### 2. Telegram Botu Oluşturma ve Kanal Yetkilendirme

1. Telegram'da **@BotFather** ile sohbet başlatın ve `/newbot` komutuyla yeni bir bot oluşturun.
2. BotFather'ın verdiği **HTTP API Token** değerini `.env.local` içindeki `TELEGRAM_BOT_TOKEN` satırına yapıştırın.
3. Hedef Telegram kanalınızın ayarlarına gidin → **Yöneticiler (Administrators)** → **Yönetici Ekle** seçeneğiyle botunuzu ekleyin.
4. Botun yönetici izinlerinde **"Mesaj Gönder / Post Messages" (`can_post_messages`)** yetkisinin açık olduğundan emin olun.
5. `TELEGRAM_CHANNEL_ID` değerini girin:
   - Herkese açık (public) kanallar için: `@kanal_kullanici_adi`
   - Gizli (private) kanallar için: `-100` ile başlayan sayısal kanal kimliği.
6. Uygulamayı açtıktan sonra **Ayarlar** ekranına gidip **"Telegram Bağlantısını Test Et"** butonuna tıklayın. Bu test kanala hiçbir mesaj göndermez; botun kimliğini, kanal erişimini ve `can_post_messages` yetkisini doğrular.

---

## Windows'ta Çalıştırma

### Kolay Yöntem (Önerilen)
Proje klasöründeki **`START-WINDOWS.bat`** dosyasına çift tıklayın.

Bu dosya:
1. Node.js kurulumunu kontrol eder.
2. İlk çalıştırmada `.env.local` yoksa şablon oluşturup sizi yönlendirir.
3. `node_modules` klasörü yoksa bağımlılıkları otomatik kurar (`npm install`).
4. Uygulamayı **`http://127.0.0.1:3000`** adresinde başlatır ve tarayıcınızı otomatik açar.

### Terminal (Komut İstemi / PowerShell) ile Çalıştırma

```bash
npm install
npm run dev
```

Ardından tarayıcınızda **`http://127.0.0.1:3000`** adresini açın.

---

## Günlük Kullanım Akışı

1. **İçerik Senkronizasyonu:** Üst bardaki **"Şimdi Senkronize Et"** butonuna tıklayın.
2. **İçerik Seçimi:** **Materyaller** veya **Haberler** sayfasından paylaşmak istediğiniz içeriğin **"Gönderi Hazırla"** butonuna basın.
3. **Önizleme ve Düzenleme:**
   - Gerekirse ZIP içindeki sayfayı/dosyayı seçin.
   - Her platformun metnini dilediğiniz gibi düzenleyin.
4. **Telegram Yayını:**
   - Telegram kartındaki **"Telegram'a Gönder"** butonuna tıklayın.
   - Açılan onay penceresinde hedef kanalı, görseli, açıklamayı ve buton bağlantısını son kez kontrol edin.
   - **"Onayla ve Telegram'a Gönder"** butonuna tıklayın.
   - Gönderim tamamlandığında Telegram `message_id` değeri kaydedilir ve aynı revizyon için çift gönderim kilitlenir.
5. **Diğer Platformlar:** Instagram, Instagram Hikâye, X ve WhatsApp kartlarından PNG görseli indirip metni kopyalayarak manuel paylaşım yapın; isterseniz durumu **"Paylaşıldı Olarak İşaretle"** ile takip edin.
6. **Paylaşım Geçmişi:** Sol menüdeki **Paylaşım Geçmişi** ekranından Telegram gönderim kayıtlarını (`message_id`, kanal adı, durum, hata detayı) ve yerel senkronizasyon geçmişini inceleyin.

---

## Güvenlik ve Yayın Koruma İlkeleri

- **Sıfır Ücretli API:** Gemini, OpenAI, ücretli görsel servisi veya Telegram ücretli yayın (`allow_paid_broadcast`) kesinlikle kullanılmaz.
- **Sunucu Taraflı Gizli Anahtarlar:** `SOCIAL_FEED_SECRET` ve `TELEGRAM_BOT_TOKEN` yalnızca Node.js backend katmanında okunur; tarayıcıya, IndexedDB'ye, `localStorage`'a veya hata mesajlarına yazılmaz.
- **İki Adımlı Manuel Onay:** Zamanlanmış otomatik gönderim yoktur; her Telegram yayını kullanıcının açık onayıyla gerçekleşir.
- **Çift Gönderim ve Belirsiz Yanıt Koruması:**
  - Aynı içerik revizyonu başarıyla gönderildiyse buton kilitlenir; içerik güncellendiğinde yeni revizyon için tekrar açılır.
  - Ağ zaman aşımı veya belirsiz bağlantı kopmalarında sistem **asla otomatik tekrar gönderim yapmaz**; kaydı **"Sonuç Doğrulanamadı"** olarak işaretler ve yeniden denemeden önce kanalı kontrol etmenizi ister.

---

## Geliştirici Komutları

```bash
npm run dev    # Yerel geliştirme sunucusunu başlatır (http://127.0.0.1:3000)
npm test       # Tüm backend ve frontend birim/entegrasyon testlerini çalıştırır
npm run lint   # TypeScript tip kontrolünü çalıştırır (tsc --noEmit)
npm run build  # Üretim paketini derler (dist/)
```
