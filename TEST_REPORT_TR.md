# NEXORA STREET OPS — Doğrulama Raporu

**Paket:** v0.9.4  
**Tarih:** 02.12.2026

## Geçen kontroller

| Kontrol | Sonuç | Not |
|---|---|---|
| Python derleme | GEÇTİ | `streamlit_app.py` için `py_compile` |
| Kullanıcı adı temizleme | GEÇTİ | Özel karakter ve uzunluk sınırı |
| Yerel hesap kaydı/girişi | GEÇTİ | PBKDF2 hash, doğru/yanlış şifre testleri |
| Profil görseli | GEÇTİ | PNG girişinden 512 px altı WEBP üretimi |
| Görsel varlıklar | GEÇTİ | 12 PNG açıldı; RGBA ve boyut kontrolü |
| HTML oyun paketi | GEÇTİ | CSS/JS/config yerleştirildi, 12 görsel eklendi |
| JavaScript sözdizimi | GEÇTİ | `node --check` |
| Oyun mantığı smoke testi | GEÇTİ | Sahte canvas ortamında 102 kare, chat ve touch olayları |

## Bu ortamda yapılamayan dış testler

- Streamlit ve Supabase Python paketleri çalışma ortamına önceden kurulu değildi. Paketleri `pip` ile kurma denemesi, bu çalışma ortamında DNS/internet erişimi olmadığı için tamamlanamadı.
- Gerçek Streamlit sunucusu başlatılamadı; Streamlit Community Cloud deploy işlemi yapılmadı.
- Kullanıcıya ait Supabase proje bilgileri bulunmadığı için Auth, Storage ve Realtime gerçek servis üzerinde uçtan uca denenmedi.
- Oyun mantığı test edildi; gerçek tarayıcıda görsel/çok oyunculu canlı performans testi henüz yapılmadı.

Bu nedenle test raporu yerel kod ve mantık doğrulamasını gösterir; buluta yüklenmiş ve gerçek oyuncularla denenmiş bir sürüm olduğunu iddia etmez.
