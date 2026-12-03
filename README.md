# NEXORA // STREET OPS — v0.9.4

PC ve mobil tarayıcılar için tasarlanmış, Streamlit Community Cloud üzerinde yayınlanmaya hazır bir araba + silah arenası prototipi.

## Şu an projede çalışan özellikler

- Kullanıcı adı ve şifreyle kayıt/giriş.
- İsteğe bağlı profil fotoğrafı; PC veya telefondan JPG/PNG/WEBP seçimi.
- Yerel geliştirme için SQLite hesap deposu. Parolalar PBKDF2-HMAC-SHA256 ile hash'lenir; düz metin saklanmaz.
- Bulut kullanımı için Supabase Auth + `players` profilleri + `avatars` depolama yapılandırması.
- PC klavye/fare kontrolleri ve telefona özel iki joystick + ateş/araç/doldurma düğmeleri.
- Dört ayrı üstten görünüm spor otomobil, beş silah, mermi/şarjör/doldurma, sağlık/zırh ve toplanabilir ekipman.
- Bot arenası: devriye gezen ve oyuncuya ateş eden botlar, çarpışma alanları, can/hasar, yeniden doğma ve skor.
- Supabase Realtime ile aynı oda kodundaki oyuncuların konum/araç/atış eşitlemesi ve canlı sohbet.
- Sohbet komutları: `/help`, `/who`, `/clear`.
- Streamlit'in güncel `st.iframe` arayüzü; eski `components.html` yöntemine dayanmaz.

> **Gerçekçilik notu:** Bu sürüm, üstten görünümlü 2D bir arena prototipidir. Assetto Corsa seviyesinde fizik veya CS seviyesinde 3D FPS motoru değildir. Araç/silah görselleri oyuna özel üretilmiş varlıklardır. Çevrim içi mod Supabase Realtime üzerinden istemci simülasyonu yapar; henüz otoriter oyun sunucusu, hile önleme, rekabetçi eşleştirme veya kalıcı maç geçmişi değildir.

---

## 1) Bilgisayarda çalıştırma

Python 3.10 veya üzeri önerilir. Streamlit `st.iframe` API’si 1.56 sürümünde geldi; sürüm uyumluluğu için projede Streamlit 1.67.0 sabitlenmiştir.

### Windows

1. ZIP'i bir klasöre çıkar.
2. `run_local.bat` dosyasına çift tıkla.
3. İlk çalıştırmada sanal ortam oluşturulur ve `requirements.txt` paketleri kurulur.
4. Tarayıcıda `http://localhost:8501` açılır.

Komut satırıyla:

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
streamlit run streamlit_app.py
```

Supabase bağlantısı olmadan yerel hesap + bot arenası denenebilir. Yerel hesaplar `data/nexora_local.sqlite3` içinde tutulur.

---

## 2) Bulut hesapları ve çevrim içi arena için Supabase

Bu bölüm yalnızca bir kez yapılır.

1. [Supabase](https://supabase.com/) üzerinde yeni bir proje oluştur.
2. Dashboard → **SQL Editor** bölümünü aç.
3. Bu projedeki `supabase/setup.sql` dosyasının tamamını çalıştır.
4. Authentication → Providers → Email bölümünde **Confirm email** seçeneğini kapat. Uygulama kullanıcı adıyla giriş yapabilsin diye kullanıcı adını dahili e-posta biçimine dönüştürür; bu e-posta adresi gerçek bir posta kutusu değildir. Bu nedenle e-posta doğrulaması kapalı olmalıdır.
5. Project Settings / API veya Connect ekranından Project URL ve **Publishable key** değerini al. Eski projelerde anon key de kullanılabilir.
6. Supabase → Realtime Settings bölümünde private channel yetkilendirmesini kullan. SQL dosyası `realtime.messages` için authenticated politika ekler. Daha sıkı güvenlik için **Allow public access** ayarını kapat.

### Streamlit Cloud Secrets

Streamlit uygulamanın Settings → Secrets bölümüne şunu ekle:

```toml
SUPABASE_URL = "https://PROJECT_REF.supabase.co"
SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xxxxxxxxx"
```

Eski projede Publishable key yerine anon key bulunuyorsa:

```toml
SUPABASE_URL = "https://PROJECT_REF.supabase.co"
SUPABASE_ANON_KEY = "eyJ..."
```

**Önemli:** `service_role` veya `sb_secret_...` anahtarını bu dosyaya, GitHub'a ya da tarayıcıya koyma. Uygulama yalnızca public/publishable anahtarı ve kullanıcının Supabase Auth oturumunu kullanır.

> Supabase Auth parolayı kendisi yönetir. Kullanıcı adı, kullanıcı adı tabanlı bir dahili e-posta kimliğine çevrilir. Parola e-posta ile gönderilmez; Confirm email kapalı olmalıdır.

---

## 3) GitHub'a yükleme

1. GitHub'da yeni, tercihen **Private** bir repository oluştur: `nexora-street-ops`.
2. Bu klasörün **içindeki** tüm dosya ve klasörleri repository köküne yükle. `streamlit_app.py` kökte kalmalı.
3. `data/`, `.venv/`, `.streamlit/secrets.toml` yükleme. `.gitignore` bunları hariç tutar.
4. GitHub'da `requirements.txt`, `streamlit_app.py`, `game/`, `assets/`, `supabase/` ve `.streamlit/config.toml` dosyalarının göründüğünü kontrol et.

GitHub web arayüzüyle yükleme yapmak için repository içinde **Add file → Upload files** seçip proje içeriğini sürükleyebilirsin. Büyük bir güncelleme yaparken GitHub Desktop da kullanılabilir.

---

## 4) Streamlit Community Cloud'a yayınlama

1. [share.streamlit.io](https://share.streamlit.io/) adresine git.
2. **Continue with GitHub** ile giriş yap ve repository erişimine izin ver.
3. **Create app** seç.
4. Repository: `nexora-street-ops`; Branch: `main`; Main file path: `streamlit_app.py` seç.
5. Deploy et.
6. Uygulama açıldıktan sonra Settings → Secrets alanına yukarıdaki Supabase secrets değerlerini ekle ve uygulamayı yeniden başlat.

Streamlit Cloud, GitHub repository'sini kaynak kabul eder. Repository'ye yeni commit gönderdiğinde uygulama güncellenir. `requirements.txt` kök dizinde bulunur.

---

## 5) Oynanış

### PC

| Tuş | İşlev |
|---|---|
| W / A / S / D veya oklar | Araç sürüşü / yaya hareketi |
| Fare | Nişan |
| Sol tık veya Space | Ateş |
| E | Araçtan in / araca bin |
| Shift | Nitro / kısa hız artışı |
| R | Şarjör doldur |
| 1–5 | Silah seç |

### Mobil

Sol joystick hareketi/sürüşü, sağ joystick nişanı kontrol eder. ATEŞ, ARAÇ ve DOLDUR düğmeleri sağ taraftadır. Ekranı yatay tutmak daha geniş görüş sağlar.

### Çevrim içi

1. Supabase bağlantısı hazır olmalı.
2. Supabase hesabıyla kayıt/giriş yap.
3. Oyun modunu **Çevrim İçi Arena** olarak değiştir.
4. Arkadaşlarınla aynı oda kodunu kullan.
5. Chat panelinden mesaj gönder. Mesajlar ve oyun durumu aynı odadaki bağlı oyunculara Realtime üzerinden iletilir.

---

## 6) Proje yapısı

```text
NEXORA_STREET_OPS_v1/
├── streamlit_app.py          # Streamlit giriş dosyası
├── requirements.txt          # Cloud/Python paketleri
├── run_local.bat             # Windows hızlı başlatıcı
├── README_TR.md
├── .streamlit/config.toml
├── assets/                   # Araç, silah ve ekipman PNG varlıkları
├── game/
│   ├── game.html              # Oyun çerçevesi
│   ├── game.css               # PC/mobil arayüzü
│   └── game.js                # Oyun döngüsü, botlar, kontroller, Realtime
├── supabase/setup.sql         # Profil, avatar ve Realtime RLS kurulumu
└── tests/                     # Yerel doğrulama testleri
```

## 7) Sınırlar ve sonraki geliştirme aşaması

Bu ilk çevrim içi prototipte her tarayıcı kendi fizik simülasyonunu çalıştırır; konum ve atış olayları Realtime ile yayınlanır. Ciddi rekabetçi kullanım için bir sonraki aşamada sunucu otoriter fizik/hasar, oda eşleştirme, hile önleme, kalıcı skor tablosu, araç garajı, silah yükseltmeleri, ses/efektler ve daha gelişmiş 3D motor (ör. Godot/Unity) gerekir. Streamlit Community Cloud bu tip sürekli çalışan oyun sunucusu yerine yönetim/lobi ve web arayüzü için kullanışlıdır.
