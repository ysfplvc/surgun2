# Görev 8 — Arayüz düzeni ve dört oyun kuralı

Proje: `surgun-claude` (Sürgün; TypeScript + Vite + Three.js). Önce kökteki `CLAUDE.md` dosyasını oku.

## Genel kurallar

- Oyun **telefonda yatay** oynanıyor. Her ekranı **915×412** boyutunda dene. Dokunma hedefleri en az 36 px.
- Mevcut tema, boyalı ikonlar ve kitap paneli görünümü korunacak.
- Görünen her metin `src/i18n/tr.ts` üzerinden `t('anahtar')` ile yazılır.
- `src/sim` ve `src/data` tarayıcıdan bağımsız kalır; `Math.random` kullanılmaz. Sayılar `src/data` içine yazılır.
- `SAVE_VERSION` 1'de kalır.
- İki bölüm sırayla yapılır: önce **A (arayüz)**, sonra **B (oyun kuralları)**.
- Her bölümün sonunda `npm run typecheck`, `npm test`, `npm run build` geçmeli. B bölümünde ayrıca `npm run sim` çalıştırılmalı ve sonucu aynen bildirilmeli (denetimleri geçirmek için eşik değerleri değiştirme).
- **Commit ve push yapma.** Bitince değiştirdiğin dosyaları, yapamadığın ya da emin olmadığın maddeleri yaz.

Sayfalı ekranlarda ortak kural: sekmeler **tek sıra**, mevcut `segmented` / sekme stiliyle; panel kapanıp açılınca son sekme hatırlanır; panel yeniden çizilirken kaydırma konumu korunur (`ui/panel.ts`).

---

## A. Arayüz

### A1. Bina kartı: büyütme ve aynı binalar arasında geçiş (`ui/building-card.ts`)
**Büyütme** (telefonda kart çok küçük kalıyor, içeriğin çoğu görünmüyor):
- Kart üstten ekranın **altına kadar** uzansın (altta küçük bir pay kalsın). Gerekirse sol alttaki düğmelerin (hız, menü, kamera) üstünü örtebilir. Genişlik bugünkü gibi kalsın.
- Başlık sabit kalsın, sığmayan içerik kartın içinde kaydırılsın. 915×412'de işçi satırı, açıklama kutusu ve "İşçi seç" düğmesi birlikte görünmeli.
- Bütün bina kartları için geçerli. Kart kapanınca alttaki düğmeler yine dokunulabilir olmalı.
- İşçi satırı kısa yazılsın: **`mevcut / en fazla`** (örn. `1/2`); bugünkü "İşçi: 0 / 0 (en fazla 2)" kalkacak. +/− düğmeleri aynı kalır.

**Geçiş düğmeleri:**
- İşçi çalışan bir binadan birden fazla varsa kartın **en üstünde, ortada** iki yönlü geçiş düğmesi (◀ ▶) olacak.
- Boyutu kapatma (✕) düğmesi kadar.
- Basınca sıradaki aynı tür binaya geçilir: kamera oraya gider, kart o binayı gösterir. Sıra inşa sırasıdır (bina kimliği), sondan başa döner.
- Yalnızca bir tane varsa düğmeler görünmez. Telefonda kart küçültülmüşken de taşma olmamalı.

### A2. İnşa Et ekranı (`ui/build-menu.ts`)
- Yollar sayfasında **Yollar** ve **Emirler** bölümleri yan yana dursun (solda Yollar, sağda Emirler). 915×412'de kaydırmadan sığsın.

### A3. Köy ekranı 3 sayfa (`ui/village-panel.ts`)
Sekmeler: **Genel · Köylüler · İş takibi**

**Genel sayfası:**
- Sağlık ve Mutluluk yüzdesi, altında nüfus bilgileri ve yaş piramidi.
- Mutluluk oranının altında, mutluluğu etkileyen şeylerin dökümü: artılar (+, yeşil) ve eksiler (−, kırmızı).
- Veri: `sim/systems/happiness.ts` içindeki `happinessFactors` bütün köylüler için toplanır. Her etken için: adı, köy ortalamasına katkısı (toplam puan / nüfus, örn. `+4`) ve etkilenen kişi sayısı. En büyük etkiden küçüğe sıralanır. Hesap mantığını kopyalama, aynı fonksiyonu kullan; arayüz durumu değiştirmez.
- Listede **"Suya Erişim"** satırı da görünecek (bkz. B4).

**Köylüler sayfası:** arama kutusu ve ailelere göre köylü listesi. Köylü kartı bugünkü gibi açılır.

**İş takibi sayfası:**
- Meslek seçimi tarayıcının açılır listesi (`<select>`) yerine **oyunun kendi görünümünde** olsun (dokunulabilir meslek düğmeleri ya da panel içinde açılan liste).
- Üstteki **Çalışanlar / Yolda / Dinleniyor / Boşta** kutuları dokunulabilir olsun ve listeyi süzsün. Seçili kutu belli olsun, tekrar basınca süzme kalksın. Meslek süzmesiyle birlikte çalışsın.
- Mevcut yapıyı koru: liste bir kez kurulur, metinler yerinde güncellenir (dokunuş kaçmasın).

### A4. Ekonomi ekranı (`ui/economy-panel.ts`)
Sekmeler tek sıra: **Stoklar · Tahminler · Grafikler · Üretim ağacı · Ticaret**
- Üretim ağacı ve Ticaret artık düğme değil, panelin içinde sayfa olsun. Mevcut içerikleri yeniden kullan (`ui/guide-panel.ts`, `ui/trade-panel.ts`), kopyalama.
- **Ticaret davranışı korunacak:** tüccar varken ticaret sayfası açıksa oyun durur (`App.effectiveSpeed`). T kısayolu ve ekrandaki tüccar rozeti bu sayfayı açar.
- **Stoklar** kendi içinde 3 sayfa: **Gıda · Malzeme · Eşya**.
- Tek "depo toplamı" yerine **Depo** ve **Ambar** ayrı ayrı gösterilecek, her biri `Toplam miktar / Kapasite` biçiminde (çubukla). Ambar = yiyecek depoları (`storage.kind === 'food'`, küçük tahıl ambarı dahil); Depo = `general` + `goods` depoları. Miktar her binanın `inv` içeriğinden hesaplanır (`sim/storage.ts`).
- **Grafikler:** grafik küçülsün; seçim düğmeleriyle birlikte 915×412'de kaydırmadan sığsın.

### A5. Gelişim ekranı (`ui/progress-panel.ts`)
- "Gelişme" adı her yerde **"Gelişim"** olacak (düğme, panel başlığı, rehber ve öğretici metinleri dahil).
- Sekmeler: **Kademe · Lord · Bilgi ve Teknoloji · Başarımlar**

### A6. Bildirimler (`ui/alerts-panel.ts`)
- 2 sayfa: **Uyarılar** (şu anki uyarılar) · **Köy Günlüğü**

### A7. İşler ekranı (`ui/jobs-panel.ts`)
- Üstte tek satıra sığan üç bilgi: **Çalışabilir Köylüler · İş Sahibi Olanlar · Genel İşçiler**.
- Bir binanın **resmine dokununca** panel kapanır, kamera o binaya gider ve bina kartı açılır. O türden birden fazla bina varsa **işçisi olanlar içinde ilk inşa edilene** gidilir; hiçbirinde işçi yoksa ilk inşa edilene.
- "en çok …" yazısı kalkacak. İşçi sayısı **`mevcut / en fazla`** biçiminde (örn. `3 / 6`). +/− düğmeleri istenen işçi sayısını değiştirmeye devam eder; istenen kadar kişi bulunamıyorsa mevcut "… kişi eksik" uyarısı kalır.

### A8. Ana ekrandaki rozetler (`ui/hud.ts`)
- **Nüfus** → Köy ekranı, Genel sayfası
- **Yiyecek** → Ekonomi, Stoklar, Gıda sayfası
- **Yakacak** → Ekonomi, Stoklar, Malzeme sayfası
- **Mutluluk** → Köy ekranı, Genel sayfası (sağlık ve mutluluk dökümü görünür olacak şekilde)

### A9. İkonlar
- **Köy** düğmesi: köy binası ve köylülerden oluşan yeni boyalı ikon.
- **İşler** düğmesi: çark yerine başka bir boyalı ikon (örn. çapraz alet ve iş önlüğü).
- Kamerayı ortalama düğmesi de şu an köy ikonunu kullanıyor: ona küçük boyutta okunan sade bir **ev** ikonu çiz.
- Yeni görselleri `scripts/sheets/` altına ekle, adlarını `scripts/slice-icons.mjs` içine yaz (dosya uzantısı birebir aynı olmalı), `node scripts/slice-icons.mjs` çalıştır ve `ui/icons.ts` eşlemesini güncelle.

---

## B. Oyun kuralları

Bu maddeler simülasyonu değiştirir. Değişen kuralı `docs/GDD.md` içindeki karar günlüğüne (Bölüm 23) yaz ve her biri için test ekle.

### B1. Balıkçı uzun kenarı suya gelecek şekilde kurulur
- Balıkçı kulübesinin taban izi 3×2 karodur; **3 karoluk uzun kenar su kıyısında** olmalı. Kısa kenarı suya gelen yerleştirme kabul edilmez.
- Yön kıyıya göre belirlenir: su üstte ya da alttaysa 3 geniş × 2 derin, su solda ya da sağdaysa 2 geniş × 3 derin. Oyuncu yanlış yöne döndürememeli (ya da yanlış yönde önizleme kırmızı olup nedeni yazmalı).
- Kıyı düzensiz olabildiği için uzun kenarın 3 komşu karosundan **en az 2'si** su olmalı.
- İskele zaten suya uzanıyor; bu görünüm korunacak. Model yeni yöne uymalı (`render/camp-models.ts`; model suyu yerel +z'de varsayıyor, `waterSide` yönüne çevriliyor).
- Botlar ve akıllı yer seçimi (`sim/siting.ts`, `src/ai/`) yeni kurala göre balıkçı kurabilmeli.

### B2. Binalar arasında 1 karo boşluk şartı
- **Tarla dışındaki** bütün binalar ve yapılar arasında (çaprazlar dahil) en az 1 boş karo kalacak. Bu bir yerleştirme şartıdır.
- Tarlalar muaf: hem yan yana hem binalara bitişik olabilir.
- Boşluktan yol geçebilir.
- Uymayan yerde önizleme kırmızı olsun ve nedeni yazsın (`sim/placement.ts`).
- Başlangıç köyü ve deneme köyü zaten boşluklu kuruluyor; yeniden düzenlemeye gerek yok. Yalnızca başlangıç, botlar ve akıllı yer seçiminin de bu şartı kullandığını doğrula. Eski kayıtlardaki bitişik binalar olduğu gibi kalır.
- `npm run sim` sonucunu bildir.

### B3. Depodan çıkış kapıdan olsun
- Köylüler depoya kapıdan giriyor ama çıkarken binanın herhangi bir yerinden beliriyor. Çıkış da **kapı karosundan** (`placement.doorTile`) başlamalı.
- Önce nedenini bul (büyük olasılıkla `render/citizens-view.ts` yol başlangıcı), sonra düzelt. Aynı sorun başka binalarda da varsa hepsinde düzelt.

### B4. "Suya Erişim" mutluluk artısı
- Evi bir **kuyunun** yarıçapında olan köylü mutluluk artısı alır: **+5** (`data/society.ts`, `HAPPINESS`).
- `sim/systems/happiness.ts` içinde `coverage.well` kullanılır; metin `tr.ts`'e "Suya Erişim" olarak eklenir. Köylü kartında ve Köy → Genel dökümünde görünür.
- Kuyunun mevcut etkileri (ishal riskini azaltma, yangın söndürme) aynen kalır.

---

## Teslimde kontrol listesi

- [ ] A1–A9, 915×412'de tek tek denendi
- [ ] Ticaret sayfasında oyun duruyor, takas yapılabiliyor
- [ ] B1–B4 testleri eklendi
- [ ] `typecheck`, `test`, `build`, `sim` sonuçları yazıldı
- [ ] Commit/push yapılmadı
