# SÜRGÜN — Oyun Tasarım Belgesi (GDD)

> **Sürüm:** 0.2 (taslak) · **Tarih:** 2026-12-04 · *0.2: Açık sorular karara bağlandı (Bölüm 23).*
> Bu canlı bir belgedir. Kararlar değiştikçe güncellenir. Kod ile belge çelişirse belge esas alınır ya da önce belge güncellenir.
>
> **Etiketler:**
> - ✅ **Karar**: Netleşti.
> - 💡 **Öneri**: Varsayılan; itiraz edilmezse uygulanır.
> - ❓ **Açık**: Kullanıcı kararı bekliyor.
>
> **Sayılar hakkında:** Belgedeki tüm sayılar **başlangıç değerleridir**. Kesin değerler denge testleriyle (Bölüm 17) belirlenir.

---

## 1. Vizyon

**Tek cümle:** Sürgün edilmiş bir avuç aile, ıssız bir vadide sıfırdan bir köy kurar. Oyuncu onları nesiller boyunca açlığa, soğuğa ve hastalığa karşı hayatta tutar ve bir kasabaya dönüştürür.

- ✅ **Tür:** Askersiz, ekonomi yönetimi tabanlı şehir kurma ve hayatta kalma.
- ✅ **İlham kaynakları:**
  - *Banished*: Hayatta kalma ve nüfus dinamiği.
  - *Foundation*: Organik büyüme, köylülerin canlılığı.
  - *Manor Lords*: Ortaçağ atmosferi, tarla verimi.
- ✅ **Tema:** Klasik Avrupa ortaçağı. Hikâye kancası "sürgün": Geri dönüş yok, düşman savaş değil, doğa ve kıtlık.
- ✅ **Platform:** Web tarayıcısı (masaüstü ve mobil). Telefona uygulama gibi yüklenebilir (PWA).
- ✅ **Oturum yapısı:** Saatlerce süren tek bir şehir, kayıt dosyasıyla devam edilir.

### 1.1 Tasarım sütunları
Her yeni özellik bu dört sütundan en az birine hizmet etmeli.

1. **Her kriz önceden görülebilir.** Kıtlık sürpriz bir ceza değil, planlama sınavıdır. Oyuncu tehlikeyi en az bir mevsim önce görebilmeli.
2. **Bolluk kalıcı değildir.** Yiyecek bozulur, alet aşınır, orman tükenir. Fazlalık daima bir yere akar.
3. **İnsanlar sayı değil, kişidir.** Her köylünün adı, yaşı, ailesi, sağlığı ve hikâyesi var. Ölümler hissedilir.
4. **Mobilde rahat oynanır.** Her işlem parmakla, tek elle ve birkaç dokunuşla yapılabilir.

---

## 2. Oyun döngüsü

**Saniyeler / dakikalar:**
1. Ekonomiyi gözlemle (uyarılar, tahminler).
2. Bina yerleştir, iş gücünü yeniden dağıt.
3. Köylülerin işlerini izle.

**Mevsim:**
- **İlkbahar:** Ekim yarışı.
- **Yaz:** İnşaat ve hazırlık.
- **Sonbahar:** Hasat yarışı, kış stoğu.
- **Kış:** Hayatta kalma, planlama.

**Yıllar / nesiller:**
- Evler, evlilikler, doğumlar.
- Yeni teknolojiler.
- Köyün kademe atlaması (Bölüm 14).
- Kurucuların ölümü ve torunların devralması.

**Oturum hedefi:** 3 saatlik oyun yaklaşık 15 oyun yılı eder, yani kabaca bir nesil. 20–40 saatlik bir kayıtta köy kasabaya dönüşür.

---

## 3. Zaman ve takvim

- 💡 **1 yıl = 12 ay, 1 ay = 30 gün.**
- 💡 **1x hızda 1 ay = 60 sn**, yani **1 yıl ≈ 12 dakika**. 1 gün = 2 saniye.
- 💡 **Hız seçenekleri:** ⏸ / 1x / 2x / 4x. Masaüstünde 8x de olabilir (performans izin verirse).
- ✅ **Tutarlılık kuralı:** Yaşlanma, gebelik, bozulma ve aşınma **aynı oyun takvimine** bağlıdır. (Prototipte insanlar takvimden 7,5 kat hızlı yaşlanıyordu.)
- 💡 **Mevsimler:**

| Mevsim | Aylar | Soğuk katsayısı | Özellik |
|---|---|---|---|
| İlkbahar | Mart–Mayıs | 0,2 (Mart) → 0 | Ekim penceresi: Mart–Nisan |
| Yaz | Haziran–Ağustos | 0 | Büyüme, toplayıcılık zirvesi |
| Sonbahar | Eylül–Kasım | 0 → 0,5 | Hasat penceresi: Eylül–Ekim |
| Kış | Aralık–Şubat | 1,0 | Yakacak tüketimi, hastalık riski artar |

- 💡 **Hava durumu:** Her yıl rastgele bir "yıl karakteri" seçilir: normal, kurak, yağışlı, sert kış. Yaz sonunda bir **tahmin** yayınlanır ("Yaşlılar bu kışın sert geçeceğini söylüyor"). Bu, Sütun 1'e hizmet eder.

---

## 4. Harita ve arazi

- ✅ **Boyut:** oyun başında seçilir: Normal 128×128 karo, Büyük 180×180 karo (kenar 1,4 kat, alan ~2 kat); 1 karo ≈ 2 m. Büyük haritada göl ve kaya yatağı sayısı alanla artar, bir demir yatağı fazladır. Normal harita aynı tohumla eskisiyle birebir aynıdır.
- 💡 **Prosedürel üretim, tohumlu:** Aynı tohum aynı haritayı verir. Kayıt ve test için gerekli.
- 💡 **Arazi katmanları:**
  - Yükseklik
  - Su (nehir, göl)
  - Toprak verimi (0–100)
  - Orman yoğunluğu
  - Taş ve demir yatakları
  - Yabani yiyecek (meyve, mantar)
  - Av hayvanı yoğunluğu
- 💡 **Binalar çok karolu ve döndürülebilir.** Örneğin ev 2×2, pazar 4×4.
- 💡 **Tarlalar ve otlaklar oyuncunun çizdiği alanlardır** (örneğin 4×4 ile 12×12 arası). Verim, alan ve toprak veriminden hesaplanır.
- 💡 **Yollar:** Toprak yol yürüme hızını +%30, taş yol +%60 artırır. Lojistiğin temel aracı yollardır.
- 💡 **Yenilenebilir kaynaklar:**
  - **Orman:** Kesilen ağaç ormancı dikmezse çok yavaş geri gelir. Fidanın olgunlaşması 4–6 yıl sürer.
  - **Av hayvanı:** Nüfus fazla avlanırsa azalır.
  - **Balık:** Stok aşırı avda düşer ve yavaşça toparlanır.
  - **Toprak verimi:** Aynı ürün her yıl ekilirse düşer. Nadas veya ürün değişimi (münavebe) toparlar.
  - **Maden:** Yatak sonludur ama büyüktür.

---

## 5. Nüfus ve yaşam döngüsü

Her köylü ayrı bir varlık olarak simüle edilir. Mobil hedef 500 köylü, masaüstünde daha fazlası.

### 5.1 Köylü özellikleri
- Ad, soyad, cinsiyet, doğum tarihi
- Aile ve ev
- Meslek ve beceri: Eğitimli mi? Deneyim kazanır mı?
- Sağlık (0–100), tokluk (0–100), sıcaklık durumu, mutluluk (0–100)
- Aleti var mı (dayanıklılığı), giysisi var mı (dayanıklılığı)
- Hastalık durumu
- Kısa yaşam günlüğü: Doğdu, evlendi, çocuğu oldu, hastalandı…

### 5.2 Yaş evreleri

| Evre | Yaş | Tüketim (yetişkin = 1,0) | İş |
|---|---|---|---|
| Bebek | 0–4 | 0,4 | Yok |
| Çocuk | 5–9 | 0,6 | Okul çağı. Okul gününde okulda; okulda değilse genel işçi gibi hafif işlerde yardım eder (%30 verim, yarım yük, el arabası ve alet yok). Mesleğe atanmaz |
| Genç | 10–14 | 0,8 | Mesleğe atanabilir, %70 verimle çalışır; evlenmez |
| Yetişkin | 15–54 | 1,0 | Tam verim; evlenebilir |
| Yaşlı | 55+ | 0,8 | Verim yıl başına %3 düşer. İsterse emekli olur ve aile içinde çocuk bakımına katkı sağlar. |

✅ **M11 (kullanıcı kararı, 2026-12-08):** okul yazın kapalı, ilkbahar ve sonbaharda yarım dönem (çocuk günlerin yarısında okulda), kışın tam dönem; yılda ~180 okul günü, mezuniyet 720 gün (~4 yıl). **Değişti (2026-12-11, kullanıcı kararı):** okul dönemi 1 Kasım – 30 Nisan, her gün; Mayıs–Ekim tatil; mezuniyet 720 ders günü (~4 yıl). Evlilik yaşı 18 → 15. Doğum için alt yaş 18'de kaldı. Okuldaki çocuk okul binasına yürür.

### 5.3 Evlilik
- 💡 **Koşullar:**
  - İki taraf da en az 15 yaşında ve bekâr (M11; önce 18).
  - Yaş farkı en fazla 12.
  - Kardeş veya birinci derece kuzen değiller (soy ağacından kontrol edilir).
  - **Boş bir ev var.** Banished'ın nüfus freni: Doğum oranını oyuncu dolaylı olarak ev inşa ederek yönetir.
- Evlenen çift baba evinden ayrılıp yeni eve taşınır ve yeni bir hane kurar.
- ✅ **Daha iyi eve taşınma (M1):** Çadırda ya da dolu bir evde yaşayan aile, daha geniş bir boş ev bulunca oraya taşınır. Boşalan konut yeni evliler için kullanılabilir.
- 💡 **Dul kalanlar** bir yıllık yas süresinden sonra yeniden evlenebilir.
- 💡 **Köyde uygun eş yoksa evlilik durur.** Bu, göçmen kabulüne (Bölüm 5.6) bir sebep verir.

### 5.4 Doğum
- 💡 Kadın 18–44 yaş arasında ve evli olmalı.
- ✅ **Yıllık gebe kalma ihtimali** temel olarak %60 (M1 denge testiyle; %35 nüfusu eritiyordu). Ortalama doğum aralığı ~2,5–3 yıl olur. Çarpanlar:
  - Yaş: 35'ten sonra azalır, 42'den sonra çok düşer.
  - Hane doluluğu: Ev kapasitesine yaklaştıkça hızla düşer.
  - Hanenin tokluğu: Aç hane çocuk yapmaz.
  - Sağlık ve mutluluk.
- **Gebelik 9 ay sürer.** Gebeliğin son 2 ayında anne yarım verimle çalışır.
- **İki doğum arası en az 18 ay**, gebelik dahil (yani doğumdan sonra 9 ay emzirme, sonra yeniden gebelik mümkün).
- 💡 **Doğumda ölüm riski:** Anne için %1–3, bebek için %3–8. Şifacı ve ebe (ileri teknoloji) riski düşürür.
- 💡 **Ev kapasitesi:** Ahşap ev 6 kişi, taş ev 8 kişi. Kapasite aşılırsa mutluluk ve sağlık cezası uygulanır.

### 5.5 Ölüm
💡 Her ay, her köylü için bir **ölüm riski** hesaplanır:

`aylık risk = taban risk (yaşa göre, Gompertz eğrisi) × sağlık çarpanı + hastalık riski + açlık riski + soğuk riski + kaza riski`

- **Taban risk (yıllık):**

| Yaş | Yıllık ölüm ihtimali |
|---|---|
| 0–4 | ~%3 (bebek ve çocuk ölümü yüksek) |
| 5–14 | ~%0,5 |
| 30 | ~%0,4 |
| 40 | ~%0,8 |
| 50 | ~%1,9 |
| 60 | ~%4,5 |
| 70 | ~%11 |
| 80 | ~%27 |

*(M1'de güncellendi: ilk tablo 16 yaşını görenlere ortalama 54 yıl ömür veriyordu; bu tablo ideal koşullarda ~61 verir.)*

- 💡 **Hedef yaşam süresi:** 16 yaşını gören bir köylü iyi koşullarda ortalama 60–65 yaşına kadar yaşar. Doğumdaki ortalama ömür, çocuk ölümleri yüzünden 40–50 olur. Bu tarihe uygundur ama oyunu fazla acımasız yapmaz.
- **Ölüm sebepleri:** Yaşlılık, hastalık, açlık, soğuk, doğum, iş kazası (madenci, oduncu ve inşaatçı için daha yüksek).
- **Açlık bireyseldir.** Köylü yiyecek bulamadığı her gün tokluk kaybeder. Tokluk sıfıra yakınken sağlık düşer, birkaç hafta sonra ölüm gelir. Ölmeden önce mutlaka uyarı çıkar.
- **Mezarlık:** Ölüleri gömmek gerekir. Mezarlık yoksa ya da doluysa yakınların mutluluğu uzun süre düşük kalır.

### 5.6 Göç (sürgün teması)
- 💡 **Yeni sürgünler gelir:** Köy itibarı (mutluluk, nüfus, boş ev sayısı) yeterliyse arada bir yeni bir sürgün kafilesi gelir (3–10 kişi). Oyuncu kabul eder veya reddeder.
  - Kabulün getirisi: Yeni iş gücü, evlilik havuzunun genişlemesi.
  - Kabulün riski: Hastalık getirebilirler. Yiyecek ve ev yükü artar.
- 💡 **Köyden ayrılma:** Mutluluk uzun süre çok düşükse genç bekârlar köyü terk edebilir.

---

## 6. İş gücü ve meslekler

- 💡 **Atama modeli Banished tarzıdır:** Oyuncu her bina için işçi sayısı belirler. Kimin gideceğini oyun seçer: en yakın evde oturan, eğitimli olan önce. Mobil için en kolay model bu.
- 💡 **Genel işler:** Atanmamış yetişkinler taşıma, inşaat ve hasat yardımı yapar. Bu yüzden "boşta" köylü israf değildir.
- 💡 **Deneyim:** Aynı meslekte yıllarca çalışan köylü %20'ye kadar verim kazanır. Meslek değiştirmek bu birikimi kaybettirir. Sık işçi kaydırmanın gizli bir maliyeti olur.
- ✅ **Eğitim (M6):** Okuldan mezun olanlar +%20 verimlidir. 6–12 yaş arası, evi okul yarıçapında olan çocuk okula gider (öğretmen başına 15 öğrenci); 600 okul gününde mezun olur. Bazı meslekler eğitim ister: öğretmen, şifacı, rahip/bilge.
- **Çalışma döngüsü:** İş, yemek (eve veya pazara gider), dinlenme ve kışın ısınma. Yürüme mesafesi doğrudan verimi etkiler; şehir planlamasının anlamı burada.

**Meslek listesi (ilk sürüm):**
- Çiftçi, çoban, toplayıcı, avcı, balıkçı
- Ormancı, oduncu (yakacak kesen), taşçı, madenci
- Değirmenci, fırıncı, kasap/tütsücü, bira ustası
- Marangoz, demirci, dökümcü, dabbağ (deri işleyici), dokumacı, terzi
- Pazarcı, taşıyıcı
- İnşaatçı, öğretmen, şifacı, rahip, bilge

---

## 7. Kaynaklar ve ekonomi

### 7.1 Kaynak listesi

| Grup | Kaynaklar |
|---|---|
| Ham gıda | Buğday, arpa, sebze (lahana, şalgam), meyve, mantar, yabani et, balık, süt, yumurta, bal |
| İşlenmiş gıda | Un, ekmek, tütsülenmiş et/balık, peynir, bira |
| Yapı malzemesi | Kütük, kereste, taş, kil, tuğla |
| Yakacak | Yakacak odun, kömür (yalnızca sanayi: izabe ocağı) |
| Metal | Demir cevheri, demir külçe |
| Tekstil | Post, deri, yün, keten, kumaş |
| Eşya | Alet, giysi, şifalı bitki |

### 7.2 Örnek üretim zincirleri
- Buğday → (değirmen) un → (fırın + yakacak) ekmek
- Arpa → (bira evi) bira (mutluluk)
- Kütük → (oduncu) yakacak odun
- Kütük → (bıçkıhane) kereste
- Av / çiftlik hayvanı → et + post → (dabbağ) deri → (terzi) giysi
- Koyun → yün → (dokumacı) kumaş → (terzi) giysi
- Kütük → (kömür ocağı) kömür
- Demir cevheri → (izabe ocağı + kömür) külçe → (demirci + kütük) alet
- Kil → (fırın + yakacak) tuğla

- ✅ **M6 malları:** arpa (ara ürün; bira ve hayvan yemi), yün, kumaş, kereste, kil, tuğla, süt, yumurta, peynir, tütsülenmiş et, gümüş (para; depoda yer tutmaz). Keten, mantar ve bal henüz yok.
- ✅ **Kömür:** Kömür ocağı (köy kademesi, 2 kömürcü) günde işçi başına 1,5 kütükten 1 kömür yapar. İzabe ocağı yalnızca kömürle yanar: 0,8 cevher + 0,4 kömür → 0,4 demir (yakacak odunla demir erimez). Kömür evde yakılmaz; başka atölyeler (tuğla, fırın, bira, tütsü) yakacak odun kullanmaya devam eder. Mum yok.
- ✅ **M6 tarifleri (günlük, işçi başına):** kil kazıcı 1,2 kil; tuğlacı 1 kil + 0,25 yakacak → 1 tuğla; bıçkıcı 1,2 kütük → 1,2 kereste; dokumacı 0,4 yün → 0,4 kumaş; tütsücü 3 et (ya da balık) + 0,3 yakacak → 3 tütsülenmiş; peynirci 4 süt → 4 peynir; biracı 5 arpa (ya da buğday) + 0,3 yakacak → 5 bira; terzi deri yerine 0,25 kumaş da kullanabilir; bahçıvan mevsimine göre ~3 meyve (bahçe 3 yılda olgunlaşır).

### 7.3 Kaynak korunumu kuralı
✅ **Hiçbir tarif yoktan kaynak üretemez.** Her dönüşümde girdi ve çıktı açıkça tanımlıdır. Tarifler tek bir veri dosyasında tutulur ve otomatik testle doğrulanır.
- ✅ Örnek (M3): fırıncı günde 8 un + 0,5 yakacak → 8 ekmek. Birim sayısı artmaz; değer doyuruculuktan gelir (1 ekmek = 1,4 öğün). Ekmek tahıldan çabuk bozulur (%8/ay), bu yüzden ihtiyaç kadar pişirilir.
- Prototipteki "un ekmeğe 2,2 kat dönüşür" kaçağı bu kuralla engellenir.

### 7.4 Depolama
- 💡 **Envanter modeli: Banished tarzı "küresel ama yerleşik".**
  - Kaynaklar fiziksel depolarda (stok alanı, ambar, depo) durur ve kapasite sınırlıdır.
  - Herkes her depodaki malı kullanabilir, ama **yürüme mesafesi** gerçektir. Uzak depo, zaman kaybı demektir.
  - ~~Her malın tek tek taşındığı tam lojistik yapılmayacak.~~ (M3–M8 böyleydi.)
  - ✅ **M9'da değişti:** köylüler gerçek ajan olur, mallar elde taşınır ve her deponun kendi envanteri olur (Bölüm 7.7). Yürüme mesafesi artık formülle değil, yürüyerek ödenir.
- **Depo türleri:**
  - **Açık stok alanı:** Ucuz. Yiyecek burada hızlı bozulur.
  - **Ambar:** Yiyecek için; bozulmayı yarıya indirir.
  - **Depo:** Eşya ve malzeme için.
  - **Kiler:** İleride; tütsülenmiş ve tuzlanmış gıdayı uzun korur.
- ✅ **M3 kapasiteleri:** köy meydanı 1000 (genel), stok alanı 800 (genel, 4×4, ucuz), ambar 1500 (yalnızca gıda, bozulma yarıya iner), depo 1500 (yalnızca mal). Depo dolunca üretim durur, var olan stok silinmez. Avcının postu gibi yan ürünler sığmazsa atılır ama işi durdurmaz.

### 7.5 Bozulma
💡 Aylık bozulma oranları (bolluğun ana dengeleyicisi):

| Gıda | Açıkta | Ambarda |
|---|---|---|
| Meyve, mantar | %12 | %6 |
| Taze et, balık, süt | %10 | %5 |
| Ekmek | %8 | %4 |
| Sebze | %5 | %2,5 |
| Peynir, tütsülenmiş et | %2 | %1 |
| Tahıl, un | %1 | %0,5 |

Doğal sonuç:
- Kışa taze meyveyle girilmez. Tahıl ve işlenmiş gıda stratejik değer kazanır.
- Aşırı stok kendiliğinden erir; sınırsız birikim olmaz.

### 7.6 Aşınma
- ✅ **Alet:** Her işçinin kendi aleti olur; 900 çalışma günü dayanır (~2,5 yıl). Biten alet stoktan yenilenir. Aletsiz işçi **%50 verimle** çalışır.
- ✅ **Giysi:** Herkesin giysisi 720 gün dayanır (çocuklar %30 yavaş eskitir). Giysisiz köylü kışın ısınan evde de üşür (soğuk hasarının %30'u); evi soğuksa ya da evsizse hasar +%50 artar.
- ✅ **Başlangıç:** Sürgünler eskimiş alet ve giysilerle gelir (kalan ömür rastgele). Stok: Kolay 12/12, Normal 6/6, Zor 2 alet / 0 giysi.
- ✅ **Binalar bakım istemez** (şimdilik). Denge testlerinde malzeme bolluğu görülürse ayarlardan açılabilen bir seçenek olarak eklenebilir.

### 7.7 Yaşayan köylüler (M9)
✅ Kullanıcı kararı: ekranda görünen her köylü simülasyondaki köylünün kendisidir (Banished, Foundation, Manor Lords gibi). Görünen iş ile üretim aynı şeydir.

**İlk adım (M8 sonu, yapıldı):** haritada köylüye dokununca köylü kartı açılır: şu an ne yaptığı, karşılanmayan ihtiyaçları (yiyecek, ev, şifacı, giysi, alet, eğlence), işi, ailesi. "Takip et" kamerayı köylüye bağlar; üstte ad ve iş yazan bir şerit çıkar, kamerayı elle kaydırmak veya ✕ takibi bırakır. Bu aşamada iş hâlâ görseldir.

**Tam model (M9):**
- **Konum ve görev durumda.** Her köylünün nerede olduğu, nereye yürüdüğü ve o anki görevi `GameState`'tedir (düz veri). Yürüme süresi simülasyonda, deterministik yol maliyetinden hesaplanır (yollar hızlıdır). Ekrandaki karo karo yol görseldir.
- **Görev döngüsü.** Her köylü sırayla bir görev seçer: acil ihtiyaç (aç → yiyecek al, üşüyor → eve odun, hasta → şifacı), sonra işi, sonra ev işleri, sonra boş vakit. Gece/gündüz döngüsü yoktur (Bölüm 19); dinlenme ihtiyacı evde kısa molalarla karşılanır.
- **Üretim işçi oradayken olur.** Bir bina yalnızca işçisi içindeyken veya iş alanındayken üretir. Üretim önce binanın küçük çıktı yığınına gider; işçi yığın dolunca veya iş bitince yükü (kişi başı taşıma sınırıyla) en yakın uygun depoya götürür. Girdi gerekiyorsa işçi depodan alır.
- **Her deponun kendi envanteri.** Köy toplamı depoların toplamıdır; arayüz toplamı gösterir, bina kartı o deponun içeriğini.
- **İnşaat malzeme ister.** Bina yerleştirilince malzeme düşülmez; şantiye "gerekli malzeme" listesi tutar. Taşıyıcılar (inşaatçılar ve boştaki köylüler) malzemeyi depodan şantiyeye getirir. İnşaatçı ancak şantiyede gerekli malzeme varken ve kendisi oradayken ilerletir. İptal edilen şantiyedeki malzeme yerinde kalır, sonra depoya taşınır.
- **Hane ihtiyaçları evde.** Her evin küçük bir yiyecek ve odun stoğu olur; hane bireyleri depodan alıp eve taşır. Köylü evinde yer, ev odunu yakarak ısınır. Ev stoğu biterse köylü acil göreve geçer.
- **Denge.** Yürüme verimi formülü (`logistics.ts`) kalkar; aynı etki gerçek yürüyüş süresinden gelir. Depo yerleşimi, yol ve ev-iş mesafesi doğrudan önemli hâle gelir. Tüm sayılar `src/data/`'da kalır; denge koşucusu ve botlar yeni modelle yeniden ayarlanır (Bölüm 17).
- **Performans.** Hedef 250 köylü. Yol bulma önbellekli (yerleşim sürümüne göre), görev seçimi günde birkaç kez, hareket her tick'te ucuz bir adım. Botlar ve koşucu aynı sistemi kullanır, 100 yıllık koşu süresi ölçülür.
- **Kayıt.** Oyun yayında olduğu için `SAVE_VERSION` artar ve eski kayıt dönüştürülür: köylüler evlerine konur, depolar köy toplamını kapasiteye göre paylaşır, yarım şantiyelere eksik malzeme listesi yazılır.

**Aşama 1 (yapıldı):** görev döngüsü simülasyonda (`sim/systems/agents.ts`, her tick). Her köylünün `Citizen.agent`'ı vardır: nereden çıktığı, şu anki ayak (nereye, ne iş, ne taşıyor, binaya giriyor mu), çıkış/varış/kalış tick'leri ve sıradaki ayaklar. Görev zincirleri rol başınadır (oduncu ormanda keser ve kütüğü depoya taşır, çiftçi tarlada kazar, inşaatçı depodan malzeme alıp şantiyede çakar, ev halkı su ve erzak taşır, çocuklar oynar).
- Yürüme süresi = yol maliyeti / hız (`data/agents.ts`; yük taşırken yavaş). Maliyet bina kapıları arasında A* ile bulunur ve lojistikle ortak önbellekte tutulur; kapıdan çalışma noktasına kalan kısa mesafe kuş uçuşu eklenir. Çalışma noktaları her bina için birkaç sabit karodur.
- Render karo yolunu kendisi bulur ve köylüyü bu yolda, simülasyonun verdiği varış zamanına sığacak hızla yürütür; tick'ler arası akıcı olsun diye zamanı yumuşatır.
- Rastgelelik `GameState.rng`'den değil, durumsuz bir özetten (`hashFloat`) gelir; bu aşamada köylü hareketi ekonomiyi etkilemez (test edilir). Eski kayıtlarda köylülere görev ilk adımda verilir.
- Bedeli: tek köyün 40 yıllık koşusu ~%45 yavaşladı (tam denge koşusu 4×8×100 yıl ≈ 6 dk). Eski lojistik formülü kalkınca (aşama 3) bir kısmı geri gelir.

**Aşama 2 (yapıldı):** malzemeli inşaat.
- Malzeme yerleştirmede stoktan **ayrılır** (yıkımda geri döner), ama şantiyeye köylüler taşır: depodan bir yük (`CARRY_LOAD` = 20 birim) alıp şantiyeye götürürler. Şantiye `Building.delivered`'da gelen malzemeyi tutar; yoldaki yük köylünün elindedir (`Agent.load`).
- Şantiye **ancak gelen malzeme oranında** ilerleyebilir: malzemenin yarısı gelmişse işin en fazla yarısı yapılır. Eski yürüme çarpanı (`constructionFactor`) kaldırıldı; mesafenin bedeli artık gerçek taşıma süresidir.
- Korunum: toplam maliyet = şantiyede + yolda + depoda ayrılmış. Taşıyıcı ölürse yükü kendiliğinden ayrılmış paya döner; yıkılan şantiyeye giden yük varınca stoğa döner.
- Taşıyanlar: boştaki işçiler, inşaatçılar ve kışın çiftçiler. Malzemesi eksik en eski 3 şantiyeye dağılırlar; yükü bırakınca hemen yeni sefere çıkarlar. Bütün malzeme gelince şantiyede çakarlar.
- Bina kartı gelen malzemeyi gösterir ("Gelen malzeme: 🪵12/20 🪨0/6 · 2 yük yolda").
- Yürüme hızı 0,18 karo/tick'e (yükle 0,15) çıkarıldı. İnşaat eskisine göre yaklaşık 3 kat uzun sürer (ev medyanı 8 → 24 gün; 1x'te yaklaşık 50 sn), bu da Banished'a yakın bir tempo. Denge denetimleri geçti.
- (Aşama 3'te değişti: çakma emeği artık şantiyede bulunmaktan gelir.)

**Aşama 3 (yapıldı):** üretim, taşıma ve depo envanterleri.
- **Emek iş başında geçen zamandan gelir.** Köylü iş yerinde (ormanda, ocakta, atölyede) geçirdiği her tick'te verimi kadar emeği binasına yazar. Gün başında dünün birikimi emeğe çevrilir: işçi zamanının `PRESENCE_FULL` (%30) kadarını iş başında geçirirse tam verimle çalışmış sayılır. Vardiyalar birkaç gün sürdüğü için binanın emeği günlük değerin kayan ortalamasıdır (son ~10 gün) ve işçilerin tam veriminden fazla olamaz. Eski yürüme formülü (`travelFactor`) emekten çıktı; yalnızca "uzun yol" mutsuzluğu için bilgi olarak kalır.
- Ürün taşımayan işçiler (hizmetler, tarla, mera, ormancı) taşıma yolu olmadığı için daha çok iş başındadır; onlar için eşik %22'dir. Sonuçta ortalama emek eski yürüme formülüne yakındır (doğadan toplayan ve hizmetler ~%85–95); çok mal işleyen atölyeler depo uzaksa belirgin biçimde düşer (değirmen, izabe ~%45–55). Atölyenin yanına depo kurmak gerçekten işe yarar.
- **Ürün iş yerinde birikir.** Üretim önce binanın yığınına (`Building.pile`) gider. İşçi yük dolacaksa (yükün %75'i ya da az üreten atölyede 3 vardiyanın ürünü) vardiyadan sonra yığını en yakın, yeri olan depoya taşır; yığın bir yükü aştıysa vardiyadan önce de taşır. Yığın 2 yükü bulunca üretim durur. Bir yük: gıda 80, mal 30 birim (şantiye malzemesi 20).
- **Atölye girdisi depodan gelir.** Atölyenin kendi girdi stoğu vardır (`Building.input`); 10 günlük ihtiyacın altına inince işçi en yakın, o maldan bulunduran depodan bir yük getirir. Ana girdi yoksa seçenek girdi getirilir.
- **Her deponun kendi envanteri vardır** (`Building.inv`); köy toplamı `GameState.resources`, depoların toplamıdır. Taşınan mal belirli bir depoya girer ve belirli bir depodan çıkar. Yemek, aşınma, takas gibi sistemler toplamı değiştirir; envanterler toplama uydurulur (azalan miktar depolardan orantılı düşer, artan miktar yeri olan depolara girer). Depo doluysa yük yığına geri döner.
- **Şantiye, orada çalışanların emeğiyle ilerler.** Şantiyede (yük bırakırken de) geçen her tick emek sayılır; inşaatçılar `BUILDER_EFFICIENCY` katıyla. Kimse yoksa şantiye ilerlemez. Kışın çiftçiler de şantiyeye gider.
- **Boştaki köylüler yığın taşır.** Şantiye yoksa işi olmayan köylüler en dolu yığınları (en az 0,3 yük) depoya götürür; işçisi gitmiş binanın yığını da böyle boşalır.
- Bot, lord bir mal istediğinde o malı üreten binaya (oduncu, taş ocağı, yakacak, kereste, tuğla, bira) ek işçi koyar.
- Hız: A* sezgiseli düz kuş uçuşu mesafeye çevrildi (yolla bölünmüş tahmin aramayı çok genişletiyordu; bulunan yol en çok %30, pratikte çok az uzun olabilir). Yol maliyeti önbelleği yerleşim sürümüne değil yürünebilirlik izine bağlı (bina tamamlanınca silinmez). 100 yıllık büyük köy ~20 sn.
- Elinde yük olan köylü ölür ya da köyü terk ederse yük stoğa döner; şantiye yükü şantiyenin ayrılmış payına döner.
- Dinlenme artık ayak sayısına değil olasılığa bağlıdır (çalışanlar her turda 1/4, boştakiler 1/8). Av ve balıkta kalış süresi normal vardiyaya indi.
- Bina kartı: depoda o deponun içeriği; atölyede girdi ve taşınmayı bekleyen ürün; işçilerin zamanının ne kadarının iş başında geçtiği.
- Henüz aşama 3'te olmayanlar: tarla hasadı ve sürü ürünleri doğrudan depoya girer; şantiye malzemesi hâlâ yerleştirmede stoktan ayrılır (aşama 4–5).

**Aşama 4 (yapıldı):** hane kilerleri ve acil ihtiyaçlar.
- **Her hanenin kileri vardır** (`Household.pantry`). Evi olan aile önce kilerinden yer ve yakar. Kiler yetmezse eksiği köy deposundan aceleyle karşılar (`PANTRY_FALLBACK` = tamamı); bedeli "Kiler boş" mutsuzluğudur (eksiğin oranıyla, en çok −8). %80 denendi: depo doluyken bile açlık ölümleri çıktı. Evsiz aileler ortak stoktan yer.
- **Kileri ev halkı doldurur.** Köylü depodan bir yük alıp eve taşır (gıda 80, yakacak 30 birim). Hedef 30 günlük ihtiyaçtır, gıdada en az bir dolu yük: yürüyüş uzun sürdüğü için seferler az ve dolu olmalı. Gıda, kilerde en az bulunan gruptan, köyde en çok bulunanı seçilir. Yakacak önümüzdeki soğuğa göredir; sonbahar ve kışta en az bir yük alınır, ilkbaharda odun evlerde birikmez.
- **Kim taşır:** işi olmayanlar ve yaşlılar ev işi olarak (eksik bir yükün %60'ını bulunca); işçiler eve dinlenmeye giderken depoya uğrayarak. Kiler 4 günlüğün altına inerse aileden bir işçi işini bırakıp depoya koşar (acil görev); köyde getirmeye değecek kadar yoksa gitmez. Odun için acil sefer yalnızca kışın. Aynı haneye yolda bir yük varsa başka üye çıkmaz.
- Sürgünler ilk ayın erzağını yanlarında getirir: kilerler dolu başlar. Kilerdeki gıda ambar hızında bozulur. Hane dağılınca kilerindekiler köy stoğuna döner; yetim çocuklar kileri yanlarında götürür; köyü terk eden aile kilerini de götürür.
- Arayüz: üst çubuktaki ve ekonomi panelindeki gıda (ve "kaç ay yeter") kilerleri de sayar. Ev kartı her ailenin kilerini gösterir.
- Bedeli: işçilerin zamanının ortalama ~%4–8'i (kışın daha çok) kiler yoluna gider; depoyu evlerin yakınına kurmak bu kaybı azaltır. Botlar gıda stoğunu kilerlerle birlikte sayar.
- Denge (100 yıl, 4 bot × 8 tohum): 14 denetimin hepsi geçer; makul ve açgözlü bot hiçbir tohumda yok olmaz (makul nüfus medyanı 150, açgözlü 166). İlk koşuda makul bot bir tohumda (48514) yok oluyordu; sebep kiler değil hasattı: bot tarla başına en çok 2 işçi veriyordu, 8×8 tarlanın hasadı tam 60 gün sürüyordu ve hasat ortasında işçi olgun tarladan nadas tarlaya kayıyordu, ürün her yıl tarlada çürüyordu. Bot artık ekim ve hasat aylarında işi kalan tarlalara kalan güne yetecek kadar işçi verir (tarla kapasitesine kadar), işi olmayan tarlaların çiftçileri onlara geçer; gerçek oyuncunun yapacağı şey. Denenip geri alınanlar: hasatta çiftçilerin kiler seferine çıkmaması, botun yalnızca depoya bakması, düşük stokta daha sert tepki.

**Aşama 5 (yapıldı):** hasat ve sürü ürünü taşınır.
- **Hasat tarla kenarında birikir.** Hasat edilen ürün ambara değil tarlanın yığınına gider; çiftçiler vardiyadan sonra (yük dolacaksa) ambara taşır, boştaki köylüler de yardım eder. Yığın 4 yükü (320 birim; 8×8 tarla ~12 yük verir) bulunca hasat durur, ürün tarlada bekler ve Kasım'da çürür. Ambarın tarlalara yakın olması önem kazanır. Hasat bitince tarla kenarında kalan ürün hemen taşınır.
- Hasat mevsiminde çiftçi ürün taşıyan işçi sayılır (tam emek eşiği %30); ekim ve büyüme mevsiminde taşıma yoktur (%22).
- **Sürü ürünü merada birikir.** Süt, yün, yumurta ve kesilen hayvanın eti ve postu meranın yığınına gider; çoban depoya taşır. Yığın doluysa (2 yük) günlük ürün boşa gider.
- **Bahçıvan kendi ürününü taşır** (aşama 3'te meyve yığına gidiyor ama yalnızca boştakiler taşıyordu).
- **İş yerlerindeki yığınlarda bekleyen yiyecek açıkta bozulur** (açık hız).
- Bot: ekim ve hasat aylarında işi kalan tarlalara kalan güne yetecek kadar çiftçi verir (bkz. aşama 4 denge notu).
- Denge (100 yıl, 4 bot × 8 tohum): 14 denetimin hepsi geçer; makul ve açgözlü bot hiçbir tohumda yok olmaz (nüfus medyanı 153 / 149). Açlık ve soğuk ölümleri %0,5'ten %4'e çıktı (sınır %5), ortalama ömür 55,3 yıl (sınır 55): ikisi de sınıra yakın.
- Şantiye malzemesi yerleştirmede ayrılmaya devam eder (aşama 2 kararı). Kayıt sürümü 1'de kalır (CLAUDE.md kural 4).

**Aşamalar:** (1) konum, yol bulma ve görev döngüsü (yapıldı); (2) inşaat malzeme taşıma (yapıldı); (3) üretim ve depo envanterleri (yapıldı); (4) hane kilerleri, acil ihtiyaçlar (yapıldı); (5) hasat ve sürü ürününün taşınması, bot hasat ayarı (yapıldı). Hastanın şifacıya gitmesi de yapıldı (Bölüm 10). Eski kayıtlar dönüştürülmez: yayındaki oyunu yalnızca kullanıcı oynuyor ve her güncellemede baştan başlıyor.

### 7.8 Yaşayan vadi (M10)

Kullanıcının prototip günlüğüyle karşılaştırma sonrası istekleri (2026-12-06). Mısır ve patates **eklenmeyecek**.

**Aşama 1 — enerji, pazar alışverişi, giysi/alet alımı, domuz**
- **Enerji (0–100):** Dinlenme artık şansa (vardiya sonunda 1/4) değil ihtiyaca bağlı. Çalışırken yavaş, yük taşırken hızlı düşer; kışın giysisizlik, açlık, hastalık ve yaşlılık düşüşü hızlandırır. Evde dinlenirken dolar; iyi ev, dolu kiler, meyhane ve hamam dolumu hızlandırır. Eşiğin (45) altında eve gider, dolunca (90) işe döner; 15'in altında verim düşer (%80). Köylü kartında ve iş takibinde görünür.
- **Pazar alışverişi:** Pazarın kendi stoğu (tezgâh) olur. Pazarcı depodan yiyecek, yakacak, giysi ve alet getirip tezgâhı hedefe kadar doldurur. Yarıçapındaki aileler kilerini pazardan doldurur: yol kısalır, pazar her gıda grubunu getirdiği için çeşitlilik ve mutluluk artar. **Pazar yoksa ya da tezgâh boşsa aile depodan almaya devam eder** (kullanıcı kararı). Pazarın düz +%5 verim etkisi kalkar.
- **Giysi ve alet:** Kendiliğinden stoktan düşmez; eskiyince köylü gidip yenisini **pazardan ya da depodan kendisi alır** (kullanıcı kararı).
- **Domuz:** meranın dördüncü hayvanı; çok et ve post, süt/yün yok. Tavuktan pahalı, inekten hızlı ürer.

**Aşama 2 — harita nesneleri ve emirler**
- **Taş yığınları:** haritada dağınık, sınırlı taşlı yığınlar; madensiz toplanır, biten yığın kaybolur. Taş ocağı sınırsız kaynak olarak kalır.
- **Toplanacak yiyecekler:** böğürtlen çalısı (yaz), mantar (sonbahar, orman), yabani elma ağacı (yaz sonu–sonbahar). Toplayıcı soyut çalışmaz; tek tek bunlara yürüyüp toplar. Toplanan bitki o mevsim boş kalır, ertesi yıl yine verir.
- **Şifalı otlar:** çayır kenarlarında ilkbahar–yaz yabani ot öbekleri; şifacı kendisi toplar (toplayıcının yan ürünü olarak ot gelmesi kalkar).
- **Topla / kes emri:** oyuncu haritada alan çizer; alandaki ağaçlar kesilir (haritadan kalkar), taş yığını, çalı ve mantar toplanır. İşi boştaki işçiler yapar; ürün yığına, oradan depoya gider. Emir iptal edilebilir.

**Aşama 3 — yabani hayvanlar ve balık**
- Ormanda **geyik, tavşan ve yaban domuzu** sürüleri simülasyonda gerçekten vardır (konum, sayı, üreme). Avcı en yakın sürüye yürüyüp avlar: tavşan az et; geyik et + post; yaban domuzu çok et + post. Aşırı av sürüyü yok eder; sürü yer değiştirebilir. Yaban domuzu saldırmaz (çatışma yok).
- Nehirde **balık sürüleri** yüzer ve sıçrar; balıkçı iskelesi yakınındaki sürüyü avlar, sürü azalırsa av düşer.

**Aşama 4 — hareket ve arayüz**
- **Patikalar:** her karonun yürünme izi tutulur; sık yürünen çimen toprak patikaya döner ve **küçük hız kazancı** verir (≈%10–15; yol %30). Kullanılmayan patika birkaç ayda çimene döner. İz kayda girer, seyrek tutulur.
- **El arabası:** baştan herkeste (kullanıcı kararı). Taşıyıcılar ve inşaatçılar el arabasıyla daha çok yük taşır; yükte yavaşlama yolda azdır.
- **İçinden geçmeme:** ağaç, kaya, çalı ve bina karoları yol bulmada engeldir. Kaya ve bina tam engeldir; ağaç ve çalı pahalı karodur: ekrandaki yol onların etrafından dolaşır, yürüme süresinde ise ağaçlar arası yalnızca biraz yavaştır (güçlü engel ormanda çalışanları çok yavaşlatıp köyleri zayıflatıyordu). Köylüler birbirine çarpınca görüntüde yana kayarak kaçar (simülasyonu değiştirmez; kalabalık hesabı telefonda pahalı).
- **Canlı iş takibi:** tüm yetişkinler listesi (ad, meslek, şu an, sıradaki iş, enerji), mesleğe göre süzme, dokununca takip; üstte iş yoğunluğu yüzdesi (çalışan / yolda / dinlenen / boşta).

Her aşamanın sonunda denge koşusu yapılır ve bu bölüm güncellenir.

**Durum (2026-12-08):** dört aşama kodlandı. Uygulama notları:
- Enerji tüketimi ilk denemede büyük köylerde çöküşe yol açtı (işçiler zamanın ~%65'ini yürüyordu); düşüş hızları ~%40 azaltıldı, eşikler 45/90 oldu.
- Yabani bitkiler eski soyut toplayıcı verimini karşılayacak kadar yoğun ve verimli ayarlandı; av sürüleri ve balık sürüleri de av eski düzeye yakın kalacak biçimde.
- Patika izi kapı çiftleri üzerinden tutulur: köylü yola çıkınca çift sayılır, ay başında rotası bulunup karolara iz eklenir (ucuz). İz kayda girer; zayıf izler silinir.
- El arabası: boştaki taşıyıcılar ve inşaatçılar 1,5 kat yük taşır; rotanın yol payında yük yavaşlaması kalkar.
- Denge (makul bot, 8 tohum × 100 yıl): 8/8 köy hayatta, nüfus artışı, gıda stoğu, kademe, mutluluk ve lord istekleri geçiyor. **Geçmeyenler:** giysisiz köylü %28,8 (hedef <%5), açlık + soğuk ölümleri %44,6 (hedef <%5), ömür 49,1 (hedef 55–68; M10'dan önce de 54,3 ile geçmiyordu). Sebep: büyük köyde (~90 kişi üstü) av postu tükeniyor, dokumacı işçi bütçesinin sonunda kaldığı için yün kullanılmadan birikiyor; giysisiz kış soğuk ölümü getiriyor. Post verimi, zanaatkâr ölçeği, dokumacı önceliği ve ek koyun merası denendi; her biri bazı tohumları çökertti (kaotik). Ayrı bir denge işi olarak açık.

---

## 8. Gıda ve beslenme

- 💡 **Tüketim:** Yetişkin ayda **10 gıda birimi** (yılda 120). Çocuk ve yaşlılar Bölüm 5.2'deki çarpanla.
- Köylü acıkınca evine gider. Evde yoksa en yakın pazara ya da ambara gidip hanesine erzak alır. Her hanenin kendi küçük kileri vardır.
- 💡 **Çeşitlilik:** Gıda 4 gruba ayrılır: tahıl/ekmek, sebze/meyve, et/balık, süt/yumurta. Bir hanenin son 3 ayda yediği grup sayısı:
  - 1 grup: Sağlık yavaşça düşer.
  - 2 grup: Nötr.
  - 3 grup: Sağlık ve mutluluk artar.
  - 4 grup: Daha fazla artar.
- 💡 **Verimlilik hedefi:** Normal bir yılda bir çiftçi kendisi dahil yaklaşık **4 kişiyi** besler. Sağlıklı bir köyde gıda üretimi iş gücünün **%35–45'ini** gerektirir. Bu, temel denge hedefidir.
- 💡 **Tarla verimi:**
  - Formül: alan × toprak verimi × hava katsayısı × ürün katsayısı × iş gücü yeterliliği.
  - Ekim veya hasat penceresi kaçarsa kayıp olur. Prototipteki mekanik korunur ama kısmi verimle: hasat yarıda kalırsa yarısı alınır, kalan çürür.
- 💡 **Ürünler:**
  - **Buğday:** Yüksek değer, bozulmaz, ekmeğe dönüşür.
  - **Arpa:** Bira ve hayvan yemi.
  - **Sebze:** Hızlı yetişir ama bozulur.
  - **Keten:** Gıda değil; kumaşa dönüşür.
- ✅ **M6:** Süt/yumurta grubu eklendi (süt, yumurta, peynir). 4 grubun hepsini yiyen hanenin sağlık kazancı 1,5 kat, mutluluk +10. Arpa köy kademesinde açılır (karo başına 15).
- ✅ **Hayvancılık (M6):** Otlak (6×6, 2 çoban) koyun, inek ya da tavuk besler. Sürü otlakta tutulur: kapasite koyun 12 / inek 6 / tavuk 30; Mart–Ağustos arası ürer (aylık %6 / %4 / %10), kapasiteyi aşan hayvan kesilir (koyun 12 et + 1 post, inek 30 et + 2 post, tavuk 2 et). Günlük ürün: koyun 0,025 yün, inek 0,3 süt, tavuk 0,05 yumurta; çoban başına bakılan hayvan 8 / 4 / 20 (az çobanda verim düşer). Kışın hayvan başına aylık yem (önce arpa, sonra buğday): 0,08 / 0,25 / 0,015; yem yetmezse aç kalan payın %20'si ölür. Kurtlar ayda %3 olasılıkla sürünün %30'unu alır.
  - **Değişti (2026-12-11): yaşayan hayvanlar.** Hayvanlar tek tek tutulur (doğum tarihi, cinsiyet). Otlak boş kurulur; ilk hayvanlar tüccardan alınır (her tüccar birkaç hayvan getirir; değer koyun 25, inek 60, tavuk 3, domuz 20). Erişkin bir erkek varsa erişkin dişiler Mart–Ağustos doğurur (yavru: koyun 1–2, inek 1, tavuk 2–4, domuz 2–6); erişkinlik koyun 12, inek 24, tavuk 6, domuz 10 ay; ömür 10 / 15 / 5 / 10 yıl. Kış açlığında önce yavru ve yaşlılar, kurtta rastgele hayvanlar ölür. Otlak dolunca önce genç erkekler kesilir. Tür yalnızca boş otlakta değişir. Ekranda her hayvan ayrı çizilir, yavrular küçüktür.

---

## 9. Isınma ve giyim

- ✅ **Yakacak tüketimi:** Her ev ayda soğuk katsayısı × 12 yakacak harcar (ahşap ev; yılda ~47). Çadır %30 fazla, taş ev %50 daha az harcar. Sonbahar sonu ve ilkbahar başında da az miktarda tüketim olur.
- ✅ **Kütük yakma (M1):** Yakacak bitince köylüler kütüğü doğrudan yakar: 1 kütük = 1 yakacak. Kesme yerinde 1 kütükten 3 yakacak çıktığı için bu israftır, ama ilk kışı donmadan geçirmeyi mümkün kılar.
- Yakacağı olmayan evde oturanlar üşür. Üşüyen köylünün sağlığı her gün düşer; giysi düşüşü yavaşlatır, giysisizlik hızlandırır.
- Çalışan köylü dışarıda üşür ve kısa aralarla eve ısınmaya gider. Böylece kışın verim doğal olarak düşer.
- 💡 **Sert kış** yakacak ihtiyacını ×1,5 yapar ve yaz sonunda önceden duyurulur.

---

## 10. Sağlık ve hastalık

- **Sağlık kişiseldir** (0–100). Düşük sağlık ölüm riskini, verimi ve doğurganlığı etkiler.
- 💡 **Hastalık türleri:**
  - **Kış öksürüğü:** Sık görülür, hafiftir. Yaşlı ve bebek için tehlikeli.
  - **İshal (dizanteri):** Kuyu yoksa ve nüfus yoğunsa çıkar.
  - **Salgın / veba:** Nadir ve ağırdır. Tüccarlar veya göçmenlerle gelir, bulaşıcıdır.
- **Önlemler:**
  - **Kuyu:** İshal riskini azaltır.
  - **Şifacı + şifalı bitki:** İyileşmeyi hızlandırır, ölüm riskini düşürür.
  - **Temizlik / hamam:** İleri teknoloji.
  - **Karantina:** Göçmenleri reddetmek ya da tüccar karakolunu geçici kapatmak.
- Bulaşıcı hastalık aynı ev içinde ve kalabalık iş yerlerinde yayılır.
- ✅ **M5 uygulaması:** Öksürük soğuk aylarda kişi başına (ayın soğukluğuyla), ishal 25+ nüfusta hane başına (kalabalıkla artar, kuyu yarıçapında %85 azalır) kendiliğinden çıkar. Salgın yalnızca tüccar ve göçmenle gelir; köy içinde de yayılır, hastayı yatağa düşürür. Şifacı günde 8 hastaya bakar, hasta başı günde 0,1 şifalı ot harcar; bakılan hasta %35 hasar alır ve 1,6 kat hızlı iyileşir. İyileşen bağışıklık kazanır (öksürük 1, ishal 2, salgın 30 yıl). Şifalı ot toplayıcılardan (az), keşişten ve aktardan gelir.
- ✅ **M9: hasta şifacıya yürür.** Hastalanan köylü (yatağa düşen dahil) en yakın, işçisi olan şifacı kulübesine gider, içeride muayene olur (~1 gün); yürüyebilen hasta sonra işine döner, yatağa düşen evde yatar. Şifacı ancak muayene olmuş hastaya bakar ve ot harcar; kulübe uzaksa bakım geç başlar. Köylü kartında "Şifacıya gidiyor / Şifacıda muayene oluyor" görünür.

---

## 11. Mutluluk

💡 Kişisel mutluluk (0–100) şunlardan oluşur:

| Etken | Etki |
|---|---|
| Gıda çeşitliliği | − / + |
| Ev kalitesi ve kalabalığı | − / + |
| Sıcaklık (kış) | − |
| Sağlık | − / + |
| Yakının ölümü | Büyük − (1 yıl boyunca azalarak) |
| Mezarlık varlığı | Yas cezasını azaltır |
| Şapel / kilise | + (dini ihtiyaç, Bölüm 11.1) |
| Meyhane + bira | + |
| Pazar erişimi | + |
| Bayram / festival (yıllık olay) | Geçici + |
| Aşırı çalışma, uzun yürüme | − |

### 11.1 Din
✅ Orta derinlikte:
- **Şapel → kilise:** Mutluluk verir. Çalışması için bir **rahip** gerekir.
- **Rahip** evlilik törenlerini ve cenazeleri yönetir. Rahip yoksa evlilikler yine olur ama mutluluk bonusu olmaz; cenazesiz ölümde yas uzar.
- **Bayramlar:** Yılda 1–2 kez (örneğin hasat bayramı, kış ortası bayramı). Oyuncu kutlamaya karar verirse belirli miktarda yiyecek (ve bira) harcanır, bütün köyün morali bir süre yükselir. Kutlanmazsa küçük bir moral cezası olur. Bu aynı zamanda bolluk için bir harcama kanalıdır (Sütun 2).
- Derin din sistemi (bağış, ondalık vergi, manastır ekonomisi) yapılmayacak.

**Mutluluğun etkileri:**
- Verim: ±%15
- Doğurganlık
- Köyden ayrılma riski
- Göçmen çekme (itibar)

✅ **M5 uygulaması:** Mutluluk 55 tabandan etkenlerin toplamıyla bir hedefe günde en çok 1,5 puan yaklaşır. Etkenler köylü kartında listelenir. Şapel (rahipli) ve meyhane (birası olan) yarıçaplarındaki evlere hizmet eder; meyhane kişi başı günde 0,03 bira harcar. 40+ nüfusta şapelsiz yetişkinler eksiklik hisseder. Yas ve sevinç bir "anı" olarak tutulur ve söner; mezarlık yası iki kat hızlı söndürür, rahip cenazede yası %30 hafifletir, rahipli düğün çifti sevindirir. Doğurganlık çarpanı 0,6 + 0,5 × mutluluk/100. Ortalaması 20'nin altındaki haneler ayda %8 olasılıkla köyü terk eder.

---

## 12. Binalar

### 12.0 Başlangıç ve zorluk seviyeleri
✅ Oyuncu yeni oyunda zorluk seçer:

| Zorluk | Başlangıç |
|---|---|
| **Kolay** | 4 hazır ahşap ev, stok alanı, bol erzak (yaklaşık 1,5 yıllık), alet ve giysi |
| **Normal** | Çadırlar, stok alanı, yaklaşık 1 yıllık erzak, temel aletler |
| **Zor** | Yalnızca bir el arabası dolusu erzak ve alet; çadırlar bile kurulmalı |

💡 Zorluk ayrıca lord isteklerinin sertliğini ve kriz sıklığını da etkiler.

### 12.1 Kademe 0 — Sürgün kampı (başlangıç)
- Kamp ateşi / köy meydanı
- Çadır (geçici ev: soğuk, kalabalık)
- Açık stok alanı
- Toplayıcı kulübesi, avcı kulübesi, oduncu kulübesi
- Ahşap ev, tarla, inşaatçı barakası (inşaat hızını artırır)

✅ **M6 uygulaması (tasarımdan sapmalar):** Ambar, depo, ormancı, taş ocağı, balıkçı iskelesi, kuyu ve mezarlık kampta (kademe 0) açıktır; maden, izabe ocağı, bira evi, meyhane ve ticaret karakolu köy kademesinde (1) açılır; dokumacı köy kademesinde dokumacılık teknolojisiyle gelir. Taş yol henüz yok. Bina tanımında `tier` ve `tech` alanları (src/data/buildings.ts) geçerlidir.

### 12.2 Kademe 1 — Köy
- Ambar, depo, pazar
- Ormancı kulübesi, taş ocağı
- Balıkçı iskelesi, otlak (inek, koyun, tavuk)
- Kuyu, şifacı kulübesi, mezarlık
- Değirmen, fırın
- Dabbağ, terzi, demirci
- Şapel, okul

### 12.3 Kademe 2 — Kasaba
- Taş ev, bıçkıhane, tuğla fırını
- Maden, kömür ocağı, izabe ocağı, dokumacı
- Bira evi, meyhane, tütsühane, peynirhane
- Tüccar karakolu
- Kilise, manastır (bilgi üretimi)
- Taş yol, hamam

### 12.4 Bina özellikleri
Her binanın veri tanımı şunları içerir:
- Maliyet, inşaat işi, boyut
- İşçi sınırı ve tarifler
- Gereken teknoloji
- Konum şartları: su kenarı, dağ yamacı, orman içi gibi.

---

## 13. Lojistik ve köylü yapay zekâsı

- **Görev sistemi:** Bina ve işler görev üretir (taşı, inşa et, hasat et, üret). Köylüler bunları mesafeye ve önceliğe göre alır.
- **Öncelik sırası:**
  1. Hayatta kalma: yemek, ısınma, hastalıkta dinlenme.
  2. Atanmış iş.
  3. Genel işler: inşaat, taşıma.
  4. Boş zaman: pazar, meyhane, şapel.
- **Yol bulma:** Karo ızgarasında A*, yolları tercih eder. Sık kullanılan rotalar önbelleğe alınır.
- ✅ **Yürüme verimi (M3):** Köylünün günü 600 karo yürüyüşe yeter. Evden işe gidip gelme ve ürünü en yakın depoya taşıma bu süreden düşülür: verim = 1 − (2·ev→iş + 2·sefer·iş→depo) / 600, en az %30. Ulaşılamayan iş yerinde (köprüsüz nehrin öte yakası) çalışılamaz. Şantiyeye malzeme en yakın depodan taşınır.
- ✅ **Yollar ve köprüler (M3):** Toprak yol ücretsiz ve anında açılır, yürüyüşü %30 hızlandırır; üstüne bina kurulamaz. Su üstündeki yol köprüdür: karo başına 6 kütük + 2 taş, en fazla 8 karo, karada bitmeli. Yol kaldırılınca köprü malzemesi geri gelir.
- **Optimizasyon:** Ekranda görünmeyen köylülerin animasyonu durur ama simülasyonu sürer.

---

## 14. İlerleme

- 💡 **Köy kademeleri:** Sürgün kampı → Köy → Kasaba. Kademe atlama şartları nüfus, belirli binalar ve ortalama mutluluktur. Her kademe yeni binalar, yeni ev seviyeleri ve yeni olaylar açar.
- 💡 **Bilgi ve teknoloji:**
  - Bilgi puanı şapel/manastır, okul ve bilge tarafından üretilir. Teknolojiler bu puanla açılır.
  - Prototipteki "Bilgelik Ocağı" fikri burada yaşar.
  - Örnek teknolojiler: Değirmencilik, taş ustalığı, münavebe (toprak verimi), demir işçiliği, ebelik (doğum riski), tütsüleme (bozulma), dokumacılık.
- 💡 **Ev yükseltme (Foundation/Anno tarzı):** Ev, hanenin ihtiyaçları karşılanınca bir üst seviyeye geçebilir. Daha iyi ev daha az yakacak ister, daha mutlu eder ama yükseltme maliyeti vardır.
- ✅ **Uzun vadeli hedef:** Serbest oyun + başarımlar temeldir. Üstüne lord istekleri gelir (Bölüm 14.1). Senaryolar ilk sürümde yok.
- ✅ **M6 uygulaması — kademeler:** Kademe şartları her ay denetlenir, sağlanınca kendiliğinden atlanır. Köy: 15 nüfus, 5 ev, ortalama mutluluk 45, bir tarla. Kasaba: 90 nüfus, 15 ev, mutluluk 55, şapel ya da kilise, okul, pazar, ambar, ticaret karakolu ve lorddan alınan kasaba hakları. Kilitli bina yapı menüsünde gerekçesiyle görünür.
- ✅ **M6 uygulaması — bilgi:** Günlük bilgi işçi emeği başına şapel 0,02, kilise 0,04, okul 0,05, manastır (bilge) 0,15; Bilgi teknolojisi ×1,3. 13 teknoloji (maliyet / kademe): münavebe 25/1, değirmencilik 20/1 (değirmenci, fırıncı ×1,3), taş ustalığı 40/1 (taşçı ×1,3), demir işçiliği 40/1 (izabe, demirci ×1,25; alet 1,5 kat dayanır), ebelik 35/1 (doğum ölümü ×0,5, bebek ölümü ×0,75), şifalı otlar 25/1 (ot ×2, şifacı kapasitesi ×1,5), dokumacılık 30/1, hayvancılık 30/1 (üreme ×1,5, kurt ×0,5), tütsüleme 35/1, tuğlacılık 50/2, peynircilik 40/2 (hayvancılık ister), mimarlık 60/2 (taş ustalığı ister; inşaat ×1,3), bilgi 60/2. Münavebe: aynı ürün yorgunluğu yarıya iner, nöbet ve nadas kazancı iki katına çıkar.
- ✅ **M6 uygulaması — ev yükseltme:** Ahşap ev, kasaba kademesinde ve taş ustalığıyla taş eve yükseltilebilir (18 taş + 10 tuğla + 8 kereste, yeni inşaatın %60'ı kadar iş). Taş ev 6 kişilik, ısı ihtiyacı yarı, mutluluk +6. Aile yükseltme sırasında evde kalır.
- ✅ **M6 uygulaması — hizmetler:** İnşaatçı barakası (kampta açık, 3 inşaatçı; emeği ×1,5 inşaata gider). Pazar (yarıçap 24): kapsadığı hanelerde işçiler %5 verimli, mutluluk +5. Okul (yarıçap 30, 2 öğretmen). Kilise (yarıçap 40; şapel sayılır, mutluluk +4). Manastır (4 bilge). Hamam (yarıçap 24, günde 0,6 yakacak; öksürük ve ishal olasılığı ×0,6, mutluluk +5).
- ✅ **M6 uygulaması — başarımlar:** 17 başarım (ilk kış; 50, 100, 200 nüfus; köy ve kasaba olmak; ilk ve tüm teknolojiler; 5 ve 15 lord isteği; 10 taş ev; dört gıda grubu; 10 eğitimli; 50 hayvan; 10 bayram; 20 takas; yüzüncü yıl) her ay denetlenir; İlerleme panelinde (🏰, kısayol P) listelenir.

### 14.1 Lord istekleri
Sürgün edilen aileler, vadinin bağlı olduğu bir lordun topraklarına yerleşmiştir. Lord askeri değil, ekonomik bir güçtür.
- 💡 **İlk yıllar (sürgün kampı):** Lord hiçbir şey istemez. "Önce ayakta kalın."
- 💡 **Köy kademesinden itibaren:** Lord her ilkbaharda bir **istek** bildirir; teslim tarihi sonbahar sonudur.
  - Örnekler: "120 buğday", "30 alet", "Köyde bir şapel inşa edin", "Kasabama 2 eğitimli işçi gönderin".
  - İstekler köyün mevcut üretim kapasitesine göre ölçeklenir. Hiçbir zaman köyü açlığa itecek kadar büyük olmaz (denge testinde doğrulanır).
  - Oyuncu her yıl iki seçenekten birini seçer; böylece köyün güçlü yanlarına göre oynayabilir.
- 💡 **Ödül:** İyilik puanı. Puanla şunlar alınabilir: yeni tohum veya hayvan türü, tüccar indirimi, yeni bir göçmen kafilesi, kasaba hakları (kademe atlama şartlarından biri), özel binalar.
- 💡 **İhmal:** İyilik puanı düşer. Tüccarlar daha az gelir, bir sonraki istek ağırlaşır veya ek vergi gelir. Hiçbir zaman oyun sonu getirmez.
- 💡 **Kasaba kademesinde** yıllık gümüş vergisi eklenir (Bölüm 15).
- ✅ **M6 uygulaması:** Köy kademesinden itibaren her Mart iki seçenek sunulur (oyun durur, 30 gün içinde seçilmezse ilki geçerli); teslim son günü Aralık başıdır. Teslim isteği nüfusla ölçeklenir (ör. kişi başı 4 buğday, en az 80; 3 kütük; 1,5 taş; 3 yakacak; 0,12 alet ya da giysi; 2 ekmek; 1 bira; 0,25 yün; kasabada peynir, kereste, tuğla) ve yalnızca köyün üretebildiği mallardan seçilir; Kolay ×0,7, Zor ×1,3. Diğer tür "şu binayı kurun"dur. Teslim, oyuncu düğmeye bastıkça stoktan parça parça yapılır. Ödül: teslim +3, bina +4 iyilik. Başarısızlık: −3 iyilik ve ihmal sayacı +1; her ihmal sonraki isteği %25 büyütür (en çok 2 kat). İyilik −10 ile 40 arasıdır; eksiye düşünce tüccar yarı sıklıkta gelir.
- ✅ **İyilik harcamaları:** erzak (15 buğday + 15 kütük) 3, hayvan (otlağa 4 hayvan) 3, tüccar çağırmak 2, 3 yıllık tüccar indirimi (alış ×0,85, satış ×1,1) 4, göçmen kafilesi 5, kasaba hakları 10.

---

## 15. Ticaret

- 💡 **Tüccar karakolu** nehir veya yol kenarına kurulur. Tüccarlar mevsimlik gelir (yılda 2–4 kez). Her tüccar farklı mallar getirir: tohum, hayvan, alet, tuz, şifalı bitki.
- ✅ **Önce takas, sonra gümüş:** Köy kademesine kadar ticaret takasla yapılır; her malın bir değeri vardır. **Kasaba kademesinde gümüş para** gelir ve tüccarlarla alışverişte ve lordun yıllık vergisinde kullanılır.
- 💡 **Doygunluk:** Aynı malı çok satarsan fiyatı düşer ve yavaşça toparlanır. Fazlanın akabileceği bir yer olur ama sınırsız kâr kapısı olmaz.
- Tüccarlar hastalık getirebilir (Bölüm 10).
- ✅ **Gümüş (M6):** Kasaba kademesindeki tüccarlar 60–160 gümüş taşır. Gümüşün değeri sabit 1'dir (doygunluk ve takas kesintisi yok), depoda yer tutmaz. Lord her Aralık nüfus × 0,3 gümüş vergi alır; ödenemezse −2 iyilik.
- Yeni ürün ve hayvan türleri ilk kez tüccar aracılığıyla edinilebilir (Banished tarzı).
- ✅ **M5 uygulaması:** Karakol (bir kenarı suya ya da yola değmeli) varsa Nisan, Temmuz ve Ekim'de %85 olasılıkla bir tüccar gelir ve 30 gün kalır: demir tüccarı, erzak tüccarı, aktar (şifalı ot, giysi, deri) ya da malzeme tüccarı. Köyün sattığı mal değerinin %75'i, aldığı %125'i sayılır; satılan her birim o malın fiyatını düşürür (400 birimde en çok %75 düşüş), doygunluk ayda %15 toparlanır. Tüccarın %6'sı salgın taşır (varışta duyurulur); onunla takas yapılırsa %60 olasılıkla bir köylüye bulaşır.

---

## 16. Olaylar ve krizler

**Kural:** Olumsuz olaylar ya önceden duyurulur ya da oyuncunun önlem alabileceği bir yapısı olur (kuyu, şifacı, yangın kovası…).

| Olay | Sıklık | Önlem |
|---|---|---|
| Sert kış | Yaz sonunda duyurulur | Yakacak, taş ev, giysi |
| Kuraklık | İlkbaharda belirtisi görülür | Ürün çeşitliliği, stok |
| Salgın | Nadir | Kuyu, şifacı, karantina |
| Yangın | Kalabalık ahşap yapılarda | Kuyu, aralıklı yerleşim |
| Kurtlar | Otlak hayvanlarına saldırır | Çit, çoban |
| Bereketli yıl | Olumlu | — |
| Göçmen kafilesi | Olumlu / riskli | Kabul veya ret |
| Gezgin keşiş | Olumlu: bilgi veya şifa | — |

✅ **M5 uygulaması:**
- **Kararlar:** Bayram (Eylül hasat bayramı, Ocak kış ortası şenliği) ve göçmen kafilesi oyuncuya sorulur, oyun durur. 20 gün içinde cevap verilmezse bayram kutlanmamış, kafile reddedilmiş sayılır. Kutlama kişi başı 4 yiyecek ve 1 bira harcar, 60 gün (bira yetmezse daha kısa) +12 mutluluk verir; kutlanmazsa 30 gün −6.
- **Göç:** Ortalama mutluluk 45 ve üstündeyse, son kafileden 2 yıl geçtiyse, Nisan–Ağustos arası ayda %12 olasılıkla 1–3 aile gelir. Pencerede kişiler ve yaşları, %12 olasılıkla salgın belirtisi görünür. "Sağlıklı göçmenleri her zaman kabul et" ayarı var. Kabul edilen kafile kişi başı 20 buğday getirir.
- **Yangın:** Ahşap bina günde 0,0004% olasılıkla tutuşur (kışın 2 kat, 2 karo içindeki her ahşap komşu için +%25). Yanan bina 4 gün sonra çöker; her gün kovayla %25, kuyu yarıçapındaysa ayrıca %50 söndürülür, her ahşap komşuya %6 sıçrar. Yanan depo, kapasite payı kadar stoğu da yakar. Taş ve açık yapılar (kuyu, mezarlık, tarla, meydan, taş ocağı, maden) yanmaz.
- **Bereketli yıl** (%8): ekin ×1,2, yabani yiyecek ×1,15. **Gezgin keşiş:** Mart'ta yılda %8 olasılıkla 15 şifalı ot bırakır ve moral verir.

---

## 17. Denge felsefesi ve test düzeneği

### 17.1 Hedef eğriler
Makul oynayan bir köy için:
- **Gıda stoğu:** 3. yıldan sonra 0,5–1,5 yıllık tüketim düzeyinde dalgalanır. Bozulma sayesinde sınırsız büyümez.
- **Nüfus artışı:** Koşullar iyiyken yılda %2–4. Ev yetersizse yatay seyreder.
- **Doğum ve ölüm dengesi:** Kurucu neslin yaşlanmasıyla 25–40. yıllarda bir "nüfus dalgası" oluşur. Oyuncu bunu önceden görebilmeli (yaş piramidi grafiği).
- **Kıtlık:** Ancak oyuncu kararlarının sonucu olarak çıkar ve **en az bir mevsim önce** uyarı verir.

### 17.2 Otomatik denge testi
- Simülasyon grafiksiz (Node.js) koşar. Aynı tohumla aynı sonucu verir.
- **Bot stratejileriyle** 50–100 yıllık oyunlar oynatılır:
  - **Pasif oyuncu** (hiçbir şey yapmaz): Yavaş çöküş beklenir.
  - **Makul oyuncu** (basit kurallarla genişler): Sağlıklı büyüme beklenir.
  - **Açgözlü genişleyici:** Kriz ve toparlanma beklenir.
  - **Gıda ihmalcisi:** Kıtlık uyarısı ve ardından açlık beklenir.
- Her koşu nüfus, gıda, yakacak, ölüm sebepleri ve yaş piramidi grafikleri üretir. Hedef eğrilerden sapma otomatik olarak işaretlenir.

### 17.3 Oyuncuya görünen tahminler
Mobilde ekonomiyi okumayı kolaylaştırmak için (✅ Ekonomi → Tahminler, M4):
- "Mevcut stokla kışa **X ay** yiyecek ve **Y ay** yakacak var."
- "Aletlerin %Z'si bu yıl eskiyecek."
- "Önümüzdeki 5 yılda N kişi emeklilik yaşına girecek."

---

## 18. Kamera, kontroller ve arayüz

- ✅ **Görünüm:** 3D, **izometrik ortografik kamera**.
- ✅ **Kamera (oyuncu ayarı):** Ayarlar → Kamera'dan üç kip seçilir, tarayıcıda saklanır (`render/camera-config.ts`): **Sabit** (tek açı, döndürme düğmeleri gizlenir), **90° dönüş** (varsayılan; Q/E ve ↺ ↻) ve **Serbest 360°** (iki parmağı çevirerek döndürme, iki parmakla yukarı-aşağı kaydırarak 20°–70° arası eğme; masaüstünde sağ/orta tuşla sürükleme, Q/E basılı tutulunca sürekli dönüş, düğmeler 45° çevirir). Sabit ve 90° kipine geçince kamera izometrik açıya döner. Gök görünmez; mevsim ve havaya göre ışık, sis ve arka plan rengi değişir.
- 💡 **Dokunmatik:**
  - Tek parmak sürükle: kaydır.
  - İki parmak: yakınlaştır ve döndür.
  - Dokun: seç.
  - Uzun bas: bilgi.
- ✅ **Masaüstü:** WASD/oklar, fare tekerleği Q/E ile döndürme (Ayarlar'daki kipe göre). Kısayollar: B inşa, J işler, K köy, G ekonomi, N bildirimler, Y yol, Esc menü/kapat.
- ✅ **İki düzen, tek kod:** Ekran 900 px'ten darsa telefon düzeni (alt sekme çubuğu ekrana yayılır, paneller alttan çekmece olarak açılır, aynı anda tek şey görünür). Genişse masaüstü düzeni (paneller sağa yaslanır, bina kartı solda, köy günlüğü sol altta; harita ile yan yana kullanılır). Yatay telefonda (yükseklik 500 px'ten az) üst çubuk ve kaynak çipleri tek satıra iner, alt çubuk küçülüp ortaya toplanır, paneller sağdan açılır.
- ✅ **Üst çubuk tek düzende (M7):** Kaynak çipleri hiçbir ekranda yana kaydırılmaz; hepsi aynı anda görünür. Masaüstünde çip simge + etiket + değer + ayrıntı satırıyla tek sırada durur. Telefonda (dikey ve yatay) çipler eşit genişlikte tek sıraya dizilir: simge üstte, değer altta; etiket ve ayrıntı satırı gizlenir, dokununca ilgili panel açılır. Tarih ve hız düğmeleri her düzende en üst sırada. Geniş masaüstünde (1400 px ve üstü) çipler tarih ile hız düğmelerinin arasına, aynı satıra çıkar; üst çubuk tek satırdır.
- ✅ **Alt çubuk tek satır:** altı panel düğmesi ve Menü (7 düğme) her ekranda tek satırdadır. İnşaat yerleştirme çubuğu alt çubuğun önünde ve üstünde durur; onay düğmesi hiçbir zaman örtülmez.
- 💡 **Arayüz** prototipin parşömen stilini korur:
  - **Üst çubuk:** Tarih/mevsim, hız, kritik kaynaklar, uyarı zili.
  - ✅ **Alt menü:** İnşa, İşler (meslek başına − / + ile işçi isteği), Köy (özet, yaş piramidi, köylü listesi), Ekonomi (stoklar ve 12 aylık değişim, tahminler, grafikler), Bildirimler, Menü. Teknoloji M6'da eklenecek.
  - ✅ **Kaynak çipleri** dokunulabilir: ilgili paneli açar.
  - **Bina yerleştirme:** Hayalet önizleme, geçersiz konum kırmızı, onayla/iptal düğmeleri (mobilde parmağın altı görünmediği için).
  - **Köylü kartı:** ✅ Kişisel bilgi, iş, ev, sağlık, tokluk, alet/giysi, eş, anne-baba ve çocuklar (dokunarak gezilir), haritada göster. 💡 Yaşam günlüğü ve takip et sonraya.
- ✅ **Bildirim önceliği:**
  - Kritik: açlık, gıdanın 2 aydan az kalması, soğukta yakacağın bitmesi, kışın evsiz aile (salgın ve yangın da kritik). Yeni bir kritik uyarıda oyun kendiliğinden duraklar (varsayılan açık, Bildirimler panelinden kapatılır); haritanın üstünde kırmızı şerit görünür.
  - Uyarı: gıda 6 aydan az, yakacak önümüzdeki kışa yetmiyor, depo dolu, aletsiz çalışan, giysisiz köylü, inşaat için boşta işçi yok.
  - Önemli: doğum, ölüm, evlilik.
  - Bilgi.

### 18.1 Öğretici rehber (M8)

- ✅ **Biçim:** Ayrı bir eğitim haritası yok; yeni oyunda köşede kısa bir **rehber kartı** belirir. Oyun durmaz, oyuncu istediği an kapatır (✕).
- ✅ **Adımlar (13):** Hoş geldin → kamera → kaynak çipleri → ahşap ev kur → inşaatı bekle (boştaki köylü inşaat yapar) → yakacak kesme yeri → tarla → çiftçi ata → ambar → Ekonomi'de tahminler → uyarılar ve kış → Gelişme paneli → bitiş. Eylem adımları durumdan kendiliğinden tamamlanır (ör. haritada bir ev varsa geçer); bilgi adımları "Tamam" ile geçer. Kolay başlangıçta zaten olan şeylerin adımı kendiliğinden atlanır.
- ✅ **Yönlendirme:** Önerilen alt menü düğmesi nabız gibi parlar. Telefonda kart alt çubuğun üstünde, masaüstünde sol altta (günlüğün yerinde), yatay telefonda sol üstte. Yerleştirme sırasında ve telefonda panel ya da bina kartı açıkken gizlenir.
- ✅ **Ayar:** Yeni oyun ekranında "Rehber: açık/kapalı" (varsayılan açık). Oyun menüsünde "Rehberi baştan göster". Rehber oyun durumuna girmez; hangi adımda kalındığı tarayıcıda köy tohumuna göre saklanır. Rehber kaydı olmayan eski kayıtlarda rehber kapalı başlar.

---

## 19. Görsel ve ses yönü

- ✅ Grafikler mekanikler oturduktan sonra (M7) geliştirildi.
- ✅ **Stil:** Sıcak renkli, okunaklı low-poly ortaçağ; düz gölgeli (köşeli) yüzeyler, ortak bir renk paleti (render/materials.ts).
- ✅ **Modeller kodla üretilir (M7 kararı):** İndirilen paket yok. 42 binanın hepsi Three.js ile basit parçalardan (kutu, beşik çatı, koni, silindir) kurulur ve malzemeye göre birleştirilir. Telif sorunu yok, indirme boyutu küçük, renkler tek paletten. Dönen değirmen, alevler gibi hareketli parçalar ayrı kalır.
- ✅ **Ayrıntılı modeller (görsel geliştirme, 2026-12):** Binalar `render/architecture.ts`'teki ayrıntılı parçalardan yeniden kuruluyor: düzensiz taşlı temel, payandalı ahşap iskelet, katmanlı saz çatı (kat sıraları, gölgeli alt kenar, saman püskülleri, sırtta kütük ve çapraz çubuklar), pancurlu pencere, tahta kapı, saz çatılı sundurma, taş baca ve çevre eşyaları (odun yığını, fıçı, kovalı bank). Bir binanın tüm opak parçaları köşe rengiyle **tek ağa** birleşir (bina başına tek çizim çağrısı; kar köşe başına `aSnow` ile); parçalar binanın kimliğine göre hafif açık/koyu boyanır ve bazı ayrıntılar (baca yeri, eşyalar, sıva tonu) binadan binaya değişir. İlk yeniden yapılan: ahşap ev (~5.700 üçgen; görsel paketindeki çizim referans alındı). Ardından kamp kademesinin 15 binası (`render/camp-models.ts`): kanvas çadır ve ocak, örgü-sıva toplayıcı kulübesi, kütük avcı ve ormancı kulübeleri, suya uzanan kazıklı balıkçı iskelesi ve sandal, oduncu sundurması, yakacak atölyesi, basamaklı taş ocağı ve vinç, çitli depolama alanı, taş ayaklı ambar, yan sundurmalı depo, makaralı kuyu, taş duvarlı mezarlık, inşaatçı atölyesi ve taş döşemeli meydan. Yeni parçalar: ahşap pedavra çatı, tahta ve kütük duvar, tek eğimli sundurma çatısı, kaba çit, kuru taş duvar, sandık/çuval/sepet, el arabası (bina başına ~1.500–9.700 üçgen). Mevsimle boyanan malzemeler (çimen, yaprak) birleşik ağa girmez, rengi mevsimle değişmeye devam eder. Geliştirme vitrini: `models.html` (yalnızca geliştirme sunucusunda).
- ✅ **Köy ve kasaba binaları (2026-12):** Köy kademesinin 19 binası (fırın, demirci, tabakhane, terzi, dokumacı, şifacı, birahane, izabe ve kömür ocağı, meyhane, yel değirmeni, demir madeni, şapel, ticaret noktası, okul, kil ocağı, pazar, meyve bahçesi, mera) ve kasaba kademesinin 8 binası (kereste atölyesi, tuğla ocağı, taş ev, tütsühane, peynirhane, kilise, manastır, hamam) aynı parçalarla yeniden modellendi (bina başına ~2.200–10.000 üçgen, çoğunda tek çizim çağrısı). Kamp binalarında kapılar köylü boyuna göre yükseltildi, kapı önleri açıldı. Manastır, avlulu L biçimli yapısı sığsın diye 4×4'ten 6×4'e büyütüldü.
- ✅ **Su ve kıyı (2026-12):** Su derinliğe göre boyanır (kıyıda sığ, açık ve şeffaf; ortada koyu), nehirde akış yönünde kayan açık lekeler, su çizgisinde kırık köpük, kışın kıyıdan içe buz. Kıyı karoları alt bölünür ve kıyı çizgisi karo merdiveni yerine yuvarlak bir eğri olur; su çizgisinin üstünde ıslak kum şeridi. Kıyıda kamış ve çakıl, durgun göllerde nilüfer (kışın yok). Orman kenarında ve kıyıda çalılar. Ağaç, kaya, kütük ve çalı şekilleri çeşitli olacak biçimde ayrı bir dosyada toplandı (yeniden tasarımı Antigravity'nin 3. görevi).
- ✅ **Ağaç ve kaya çeşitleri (2026-12):** Üç iğne yapraklı (sivri ladin, katmanlı köknar, uzun çam) ve üç geniş yapraklı (yuvarlak meşe, uzun huş, geniş ıhlamur) ağaç; katmanlı ya da öbekli taç, köşe rengiyle içten dışa gölge, dallı gövde. İki kütük (düz kesik, kırık; açık kesit halkası), üç kaya (yassı, iri blok, küme), üç çalı (yuvarlak, yayvan, böğürtlenli), beş yapraklı ot tutamı, çanaklı çiçek. Ağaç başına 90–138 üçgen; uzak tepe ağacı 16.
- ✅ **Harita boyutu ve dağlar (2026-12):** Yeni oyunda Normal (128) ya da Büyük (180, kenar 1,4 kat) harita seçilir; seçim tarayıcıda hatırlanır, kayıtta `mapSize` olarak durur (eski kayıtlar 128 sayılır). Vadiyi çevreleyen tepeler iki katmanlı oldu: kenardan ~18 birim ormanlı yumuşak etekler, ~15–60 birim dışarıda sırtlı dağlar; dik yamaçlar ve ağaç sınırının üstü kaya, zirveler kar, yamaçlarda iri kayalar. Nehir dağlar arasındaki bir boğazdan çıkar. Uzak dağlar seyrek ızgarayla çizilir ve sisle kaybolur; kamera dağları kesmesin diye hedeften 300 birim uzağa alındı (sis aynı ölçüde kaydırıldı).
- ✅ **İnşaat ve yangın görseli:** Şantiye ahşap iskele içinde ilerlemeye göre yükselir (yükseltmede de iskele kurulur). Yanan bina kömürleşir, üstünde alev ve yoğun duman olur.
- ✅ **Arazi:** Nehir yatağı çukur, su parıldar ve dalgalanır. Vadiyi seyrek ormanlı tepeler çevreler. Ağaçlar iğne yapraklı ve yapraklı iki türdür, rüzgârda sallanır. Çimende ot tutamı ve çiçek (bahar-yaz), kesilen ormanda kütük.
- ✅ **Mevsim görselleri:** Çimen, yaprak ve gökyüzü renkleri mevsime göre değişir (sonbaharda sarı-kızıl). Kışın çatı, ağaç ve zemin karla örtülür; kar lekeler hâlinde gelip gider, nehir donuk görünür. Işık mevsime göre değişir.
- ✅ **Hava (görsel):** Kışın kar, ıslak yıllarda yağmur, sonbaharda düşen yaprak. Hava üç günlük bloklar hâlinde tohumdan belirlenir. Evlerin (soğukta daha çok), ateşli atölyelerin (işçi varken) ve meydanın bacası tüter.
- ✅ **Görünen iş (M8):** Köylüler ortalıkta dolaşmaz, rollerine göre görev zinciri izler:
  - Oduncu ormanda balta sallar, kütüğü omzunda depoya taşır. Yakacakçı kapıda odun yarar, demeti depoya götürür.
  - Toplayıcı eğilip toplar, sepeti başında ambara götürür. Balıkçı iskelede olta tutar. Avcı ormana gidip çuvalla döner.
  - Çiftçi tarlada çapa vurur; hasat mevsiminde çuvalı ambara taşır. Taş ocağı ve madende kazma sallanır, taş kucakta taşınır.
  - İnşaatçı (ve boştaki işçi) depodan kütük ya da taş alıp şantiyeye taşır, şantiyenin kenarında çekiç sallar.
  - Atölye işçisi içeride çalışır, arada malı depoya götürür ve girdi getirir.
  - Ev halkı ve yaşlılar kuyudan (kuyu yoksa nehirden) kovayla su, depodan erzak, soğuk mevsimde yakacak taşır. Çocuklar evin çevresinde oynar.
  - Gıda en yakın ambara, mal en yakın depoya gider (yoksa stok alanı ya da meydan).
  - Bu yalnızca görseldir: üretim yine simülasyonda hesaplanır, tek tek taşıma yoktur (Bölüm 7.4). Denge değişmez.
- ✅ **Köylü ve hayvan:** Köylüler bacak sallayarak yürür ve yöne döner; kadınlarda etek, saç rengi kişiye göre. Otlakta koyun, inek ve tavuk otlayarak dolaşır (yalnızca görsel; sürü büyüklüğü simülasyondan).
- ✅ **Grafik kalitesi:** Düşük (gölge ve süs yok, piksel oranı 1), orta (telefon varsayılanı), yüksek (masaüstü varsayılanı). Ayarlar penceresinden değişir, tarayıcıda saklanır.
- ✅ **Gece/gündüz yok.** Hep gündüz ışığı; okunaklılık öncelikli. Köylüler uyku döngüsü olmadan çalışır; dinlenme ihtiyacı kısa molalarla karşılanır.
- ✅ **Ses tarayıcıda sentezlenir (M7 kararı):** Ses dosyası yok; Web Audio ile üretilir. Telif sorunu yok, indirme yok. Ses ilk dokunuşta açılır (tarayıcı kuralı), sekme gizlenince durur.
  - **Ortam:** Rüzgâr (kışın sert, esintili), nehir (kamera suya yakınsa; kışın kısık), yağmur, bahar ve yazın kuşlar.
  - **Dünya:** Kameranın baktığı yerdeki işçili atölyelerin sesi (balta, örs, taş, testere) ve şantiyelerde çekiç; otlak hayvanları. Uzaklıkla kısılır, kameraya göre sola-sağa yerleşir. Oyun duraklatılınca iş sesleri susar.
  - **Olaylar:** Doğumda ince çan, ölümde derin çan, biten inşaatta kısa ud ezgisi, kademe/başarım/teknolojide boru ve ezgi, lord habercisinde boru, tüccarda çan, yangında alarm çanı. Hızlı sarmada üst üste binmesin diye aynı anda en fazla birkaç ses.
  - **Arayüz:** Düğme tıkı, bina yerleştirmede tok bir ses.
  - **Müzik:** Üretken ortaçağ müziği: ud arpejleri, kaval ezgisi, dem. Mevsim makamı ve hızı belirler (kış ağır ve hüzünlü). Parçalar arasında 25–60 sn sessizlik bırakılır.
  - **Ayarlar:** Müzik, efekt ve ortam seviyeleri, sesi kapat. Tarayıcıda saklanır.

---

## 20. Kayıt sistemi

- ✅ Kayıt şart. Oyun saatlerce sürer.
- 💡 **Otomatik kayıt:** Her mevsim başında, 3 dönen yuva.
- 💡 **Elle kayıt:** 5 yuva, isim ve küçük önizleme görseliyle.
- 💡 **Dışa ve içe aktarma:** Kayıt dosyası olarak (sıkıştırılmış JSON). Cihaz değiştirmek veya yedeklemek için.
- 💡 **Depolama:** Tarayıcıda IndexedDB.
- ✅ **Mimari kural:** Oyun durumu yalnızca düz veriden oluşur, nesne referansı tutmaz (kimlik numaralarıyla bağlanır). Böylece kayıt basit ve güvenilir olur.
- 💡 **Kayıt sürümü:** Kayıtta sürüm numarası tutulur. Oyun güncellenince eski kayıtlar dönüştürme adımlarıyla yeni sürüme taşınır.

---

## 21. Teknik mimari

- 💡 **Dil ve araçlar:** TypeScript + Vite. Çıktı statik bir site olur (GitHub Pages veya Cloudflare Pages).
- ✅ **3D:** Three.js (güncel sürüm).
- 💡 **Katmanlar:**
  1. **Simülasyon:** Saf TypeScript, tarayıcıya bağımlı değil. Sabit adımlı ve deterministiktir (tohumlu rastgele sayı). İleride Web Worker'a taşınabilir.
  2. **Veri tanımları:** Bina, kaynak, tarif, meslek ve teknoloji tanımları ayrı veri dosyalarında durur. Denge ayarı kod değiştirmeden yapılır.
  3. **Görselleştirme:** Three.js simülasyon durumunu okur ve çizer. Simülasyonu değiştirmez.
  4. **Arayüz:** HTML/CSS katmanı. Tailwind CDN yerine derleme zamanında üretilen CSS.
     - ✅ **Dil:** Oyun şimdilik yalnızca Türkçe. Ama tüm metinler en baştan ayrı bir dil dosyasında tutulur, kodun içine yazılmaz. Böylece İngilizce sonradan kolayca eklenir.
  5. **Kayıt:** Serileştirme, sürüm dönüştürme, IndexedDB.
  6. **Test:** Birim testleri (Vitest), grafiksiz denge koşucusu, grafik raporları.
- 💡 **Performans hedefleri:**
  - Orta segment telefonda 500 köylü ve 30+ FPS.
  - Masaüstünde 60 FPS.
  - Teknikler: InstancedMesh, kalite ayarları (gölge, çizim mesafesi, piksel oranı), görünmeyen nesnelerin güncellenmemesi.
  - ✅ **Kare hızı izleme (M8):** Ayarlar'dan açılan FPS göstergesi. Oyuncu kaliteyi kendisi seçmediyse ve oyun 8 saniye üst üste 24 FPS'in altında akarsa kalite bir kademe düşer ve bildirilir. Arka planda kısılan kareler ölçülmez.
  - ✅ **Paketleme:** Three.js ayrı dosyada (gzip ~136 KB), oyun kodu ayrı (gzip ~95 KB). Oyun güncellenince Three.js yeniden inmez.
- ✅ **PWA (M8):** Telefona uygulama gibi yüklenir (tam ekran, simge), internetsiz açılır. Ek paket yok: derlemede küçük bir Vite eklentisi oyunun dosya listesini service worker'a yazar. Yeni sürüm arka planda iner ve oyun ortasında sayfa yenilenmez; bir sonraki açılışta etkin olur. Yazı tipleri ilk açılışta önbelleğe girer.

---

## 22. Yol haritası

| Aşama | İçerik | Bitti sayılması için |
|---|---|---|
| **M0 — Kurulum** | Git, Vite + TS, klasör yapısı, GDD, CLAUDE.md | Boş proje tarayıcıda açılıyor |
| **M1 — Simülasyon çekirdeği** | Takvim, köylüler, yaşam döngüsü, gıda, yakacak, temel binalar (soyut), denge koşucusu | 100 yıllık grafiksiz koşu, grafiklerde hedef eğriler |
| **M2 — Dünya ve 3D** | Harita üretimi, ortografik kamera, dokunmatik kontroller, bina yerleştirme, köylü hareketi (yer tutucu modeller), kayıt altyapısı | Haritada köy kurup kaydedip geri yüklenebiliyor |
| **M3 — Ekonomi derinliği** | Üretim zincirleri, depolama, bozulma, aşınma, lojistik, tarla alanları, toprak verimi | Denge testleri tüm zincirlerle geçiyor |
| **M4 — Mobil arayüz** | Tüm paneller, tahminler, grafikler, bildirimler | Telefonda baştan sona oynanabilir |
| **M5 — Hayatın dokusu** | Hastalık, mutluluk, şapel/meyhane, göç, olaylar, ticaret | 3 saatlik oyun testi ilginç geçiyor |
| **M6 — İlerleme** | Kademeler, teknoloji ağacı, ev yükseltme, uzun vadeli hedef | 20 saatlik kayıtta hedef kalıyor |
| **M7 — Grafik ve ses** | Kodla üretilen low-poly modeller, mevsim ve hava görselleri, ışık, sentezlenmiş ses ve müzik, ayarlar | Telefonda 30+ FPS, tüm binalar ve mevsimler okunaklı |
| **M8 — Cila ve yayın** | PWA, performans, öğretici rehber, yayın, köylü kartı ve takip | İlk halka açık sürüm |
| **M9 — Yaşayan köylüler** | Köylü konumu ve görevi durumda, yol bulma, elle taşıma, depo envanterleri, malzemeli inşaat, hane stokları (Bölüm 7.7) | Görünen her iş üretimin kendisi; denge denetimleri geçiyor; eski kayıtlar açılıyor |
| **M10 — Yaşayan vadi** | Enerji, pazar alışverişi, domuz, taş yığını ve toplanacak bitkiler, topla/kes emri, yabani hayvan ve balık sürüleri, patikalar, el arabası, çarpışma, canlı iş takibi, sabit kamera (Bölüm 7.8) | Toplayıcı, avcı ve balıkçı haritadaki gerçek nesnelerle çalışıyor; denge denetimleri geçiyor |
| **M11 — Köy düzeni** | Sürdürülebilir doğa, depocular, yerleşim ve mesafe, ticaret itibarı, yaş evreleri ve okul takvimi, aileler, bina kartları, üretim ağacı, rehber (Bölüm 22.1) | Köylünün zamanı 12/6/6 düzenine yaklaşıyor; av ve orman aşırı kullanılmadıkça bitmiyor; denge denetimleri takası da sayarak geçiyor |

### 22.1 M11 planı (2026-12-08, kullanıcıyla birlikte)

Ölçüm (tohum 1000, makul bot, 40. yıl, 95 kişi): meslekli köylünün zamanı %70 yolda, %25 iş başında, %5 dinlenmede. Ortalama yürüyüş ~19 karo, neredeyse bir vardiya kadar. Herkes meslekli olunca genel işçi kalmıyor ve atölye ürünleri taşınmayı bekliyor. Enerji asıl sorun değil; enerji düşüşüne şimdilik dokunulmaz.

**Aşama 1 — Hız, doğa, zaman**
- 8x ve 16x hız (deneme için).
- Avcı kotası: avcı, kapasitesinin yarısının altına inmiş sürüye dokunmaz; dolu sürüleri seçer. Av aşırı kullanılmadıkça bitmez.
- Orman kendiliğinden yenilenir: olgun ağacın yanındaki boş ve kesik karolar 10–15 yılda ağaçlanır (şu an kesik karo 30 yılda, boş karo hiç). Ormancı hızlandırır.
- Yaş evreleri ve okul takvimi (Bölüm 5.2).
- ✅ **Kodlandı (2026-12-08).** Denge (makul bot, 8 tohum × 100 yıl): 8/8 hayatta; giysisiz %28,8 → %11,8; açlık+soğuk ölümleri %44,6 → %32,0; lord istekleri %67 → %71,7 (geçti); ömür 49,1 → 47,7 (geçmiyor). 40 yıllık bir koşu nüfus artışı ve çocuk seferleri yüzünden ~2 kat yavaşladı (yol bulma ağırlıklı); duman testi süresi 120 sn'ye çıkarıldı.

**Aşama 2 — Depocular ve taşıma**
- Stok alanı ve ambara işçi (depocu) atanır. İlk görevi atölyelere girdi malı getirmek, ikincisi çıktıları depoya toplamak.
- Üretici malı yalnızca iki durumda kendisi taşır: atölyede girdi yoksa ve depocu getirmiyorsa; ürün yığını dolup üretimi durdurduysa (en yakın depoya). Öncelik depocudadır.
- Genel işçiler inşaat, topla/kes emirleri ve depocuların yetişemediği taşımayla uğraşır.
- 2×2 küçük tahıl ambarı: yalnızca tahıl, tarla kenarına kurulur.
- Uyarılar: işçi yok, girdi malı yok, depo doldu, taşınmayı bekleyen ürün birikti, genel işçi kalmadı.
- ✅ **Kodlandı (2026-12-08):** depocu mesleği (stok alanı 2, ambar 3, depo 3, meydan 2, küçük ambar 1 işçi; hizmet yarıçapı 24 karo), üretici kuralları (tarla hariç: hasat çürümeden bitsin diye çiftçi yine taşır), küçük tahıl ambarı (2×2, 400, yalnızca buğday ve arpa), uyarılar. Bot: ürün çıkaran/girdi isteyen 6 binaya bir depocu, en çok nüfusun %5'i, gıda 6 aydan azsa hiç. Denge (makul bot, Aşama 1'e göre): 8/8 hayatta; son nüfus medyanı 134,5 → 157,5; lord istekleri %71,7 → %76,8; açlık+soğuk %32 → %29,6; ömür 47,7 → 49,5; giysisiz %11,8 → %15,8. Ölçüm (tohum 1000, 40. yıl): üreticinin yolda geçen zamanı %70,1 → %68,6, iş başında %24,8 → %26,7; yürüyüşün çoğu evden işe yol (Aşama 3, yerleşim).
- ⏸ **Dinlenme denemesi (2026-12-08):** evde enerji dolumu yavaşlatıldı (dinlenme ~%5 → ~%14) ve emek eşikleri %10 düşürüldü; iş başında geçen zaman ~%25 azaldı, 8 köyün 1–2'si yok oldu, açlık+soğuk ölümleri %53–56'ya çıktı. Geri alındı. **Karar:** çalışma ve dinlenme süreleri olduğu gibi kalır; 12/6/6 hedefi uygulanmaz.
- Ardından iş–dinlenme düzeni kademeli değişir: önce dinlenme ~%15, ölçülür; sonra 12/6/6 hedefi (%50 iş = iş başı + işe yürüme + taşıma; %25 ev işleri ve serbest zaman; %25 dinlenme). Emek ölçüsü köylü başına yıllık üretimi koruyacak biçimde ayarlanır; işine yakın oturan tam verimle, uzakta oturan daha düşük verimle çalışır.

**Aşama 3 — Yerleşim**
- Modüler tarla: iki köşeye dokunularak dikdörtgen çizilir, yan yana tarlalar birleşir, sonradan alan eklenip çıkarılır (tarla hep dikdörtgen kalır).
- Taş ocağı ve maden haritadaki kaya ve maden damarlarının üstüne kurulur; kaynağı o yataktan alır, yatak tükendikçe görüntüde küçülür. Maden damarları tepe eteklerinde.
- İş yeri kartında ev–iş yolu düğmesi (çalışanların evlerine yolu çizer) ve her işçinin evine uzaklığı.
- Mesafeye göre atama: işçi atanırken binaya en yakın oturan uygun köylü seçilir.
- Depo kapsama alanı: depo yerleştirirken hizmet edeceği binalar görünür.
- Bot yerleşimi: evleri, depoları ve atölyeleri iş kümelerinin yanına kurar.
- ✅ **Kodlandı (2026-12-08):**
  - Modüler tarla: `sim/fields.ts` (çizim planı), `paintField` komutu; yeni tarla en az 2×2, tarla en çok 144 karo; ekleme kütük ister (16 karoya 1), silme bedava; aynı ürün ve evredeki komşu tarlalar, birleşim dikdörtgense birleşir. Silinen karoyla ekili pay orantılı azalır. (`Building.mask` yalnızca eski kayıtlardaki serbest biçimli tarlalar için.)
  - Taş ocağı ve maden yatağın üstüne kurulur (`onStone`/`onOre`; en az 3 kaya / 2 damar karosu, bir kenarı yürünebilir). Yatak: binanın altı ve 2 karo çevresi; kaya karosu 300 taş, damar karosu 200 cevher (`DEPOSIT`). Çıkarılan miktar `GameState.deposits`. Kaya görüntüsü kazıldıkça küçülür. Bot tükenen ocağı yıkıp yenisini kurar. (Maden damarlarını tepe eteklerine taşımak yapılmadı: oynanan arazi düz, tepeler yalnızca görsel.)
  - Mesafeye göre atama: boş işçilerden binaya en yakın oturan seçilir (verim payı: tam verimden her %10 eksik 4 karo sayılır); ay başında iki işçi işlerini değiştirince toplam yol en az 4 karo kısalıyorsa değişir; aile, yolu en az 10 karo kısaltan küçük olmayan boş eve taşınır; yeni ve büyüyen aileler işe yakın evi seçer (`COMMUTE`).
  - İş yeri kartında işçi uzaklıkları ve "Ev yolları" (harita katmanı `render/overlay-view.ts`); depo yerleştirirken ve seçiliyken hizmet alanı.
  - Bot: evi çalışanları en uzaktan gelen iş yerinin yanına, depoyu depoya en uzak üreticinin yanına kurar.
  - Ölçüm (tohum 1000, 40. yıl, makul bot): ortalama ev–iş mesafesi 56,9 → 15 karo; işçilerin yolda geçen zamanı %74,5 → %60,1. Denge (8 tohum × 100 yıl, makul bot, Aşama 2'ye göre): 8/8 hayatta; açlık+soğuk %29,6 → %2,7 (geçti); giysisiz %15,8 → %8,5; ömür 49,5 → 54,1; lord istekleri %80,2; son nüfus medyanı 143. Hâlâ geçmeyen: giysisiz (%5 altı) ve ömür (55–68).

**Aşama 4 — Ticaret**
- Ticaret itibarı: tüccarla alışveriş hacmi ve depodaki mal zenginliği itibarı artırır; itibar arttıkça tüccar daha sık gelir, daha çok mal getirir, fiyatlar biraz iyileşir.
- Bot bir mala yatırım yapıp onu satar, eksiğini (ör. giysi) alır.
- Denge denetimleri ithalatla karşılanan ihtiyacı da başarı sayar. Köy kendi kendine yetmek zorunda değildir.
- ✅ **Kodlandı (2026-12-08):** itibar 0–100 = alışveriş itibarı (takas değeri × 0,04, en çok 70, ayda %3 söner; `GameState.trade`) + zenginlik (depodaki malın takas değeri / 400, en çok 30). Tam itibarda tüccar 2 kat mal getirir, fiyatlar %12 iyileşir; itibar 20'yi geçince Mayıs, Ağustos ve Kasım'da da gelebilir (`REPUTATION`). Yeni tüccar türü kumaşçı (giysi, kumaş, yün, deri). Bot: kişi başına 1 giysi hedefiyle alır, gıda 6 aydan azsa erzak alır, dokumacısı varsa yün alır; ticaret karakolu olan, 50+ nüfuslu, gıdası 8 ayı geçen köy her 50 kişiye bir (en çok 3) ek taşçıyla taşa yatırım yapar ve fazlayı satar; stok hedefini aşan öteki malları (değerlisi önce) satar, alet/giysi/ot/demir/dokuma zincirini satmaz. Denge: alet-giysi denetimi ithal payını da gösterir, üretim zinciri denetimi kullanılan (üretilen ya da ithal) alet ve giysiyi sayar, yeni "ticaret" denetimi (oyun boyunca en az 20 takas). Denge (8 tohum × 100 yıl, makul bot, Aşama 3'e göre): 8/8 hayatta; giysisiz %8,5 → %6,1 (alet %30, giysi %21 ithal); ömür 54,1 → 55,4 (geçti); açlık+soğuk %1,2; lord istekleri %81,3; medyan 195 takas. Geçmeyen tek denetim: giysisiz (%5 altı).

**Aşama 5 — Köylüler ve aileler**
- Türkçe ad ve soyadı; soyadları meslek ve lakap kökenli (Demirci, Değirmenci, Karaoğlu…). Kadın evlenince eşinin soyadını alır.
- Köylü listesi haneye göre gruplanır (başlıkta soyadı); aileye dokununca bireyleri görünür (başka evdeki anne, baba, çocuklar dahil).
- Yaş piramidi açılıp kapanır.
- Köylü kartında yaşadığı ev ve çalıştığı iş yeri düğmeleri.
- ✅ **Kodlandı (2026-12-08):** 48 erkek, 46 kadın adı; 30 meslek (Demirci, Değirmenci, Çoban…) ve 20 lakap (Uzun, Kara, Topal…) soyadı (`data/names.ts`). Evlenen kadın ve hane kocanın soyadını alır; bebek babanın soyadını taşır (dul annenin önceki çocukları kendi soyadını korur). Köy panelinde liste hanelere göre gruplanır: aile satırı (soyadı, kişi sayısı, ev) dokununca açılır; altında hanedekiler, soluk yazıyla da başka evde oturan anne, baba ve çocuklar. Aramada eşleşen aileler açık gelir. Yaş piramidi başlığa dokununca açılıp kapanır (tercih `surgun.pyramid`, varsayılan kapalı). Köylü kartında "Haritada göster" yerine "🏠 Evi" ve "🔨 İş yeri" düğmeleri: kamera binaya gider, bina kartı açılır. Denge (8 tohum × 100 yıl, makul bot): isim listesi rastgele sırayı kaydırdığı için sonuçlar biraz oynadı; giysisiz %6,1 → %3,8 (geçti), ömür 55,4 → 54,5 (sınırın hemen altında, geçmedi), açlık+soğuk %0,7. Oyun kuralı değişmedi; fark tohum gürültüsü.

**Aşama 6 — Bina kartları, üretim ağacı, rehber**
- İş yeri kartı: işçi eklerken istenirse köylü seçilir (eve yakınlığa göre sıralı); bina deposu (girdi ve çıktı miktarı); verim oranı; son 12 ayın üretimi.
- Üretim ağacı: mal nereden gelir, neye dönüşür; mala dokununca üreten ve kullanan binalar.
- Rehber: binalar, üretim zincirleri, oyun mekanikleri (mevsim, kiler, enerji, giysi, ticaret, nüfus). Öğretici adımlar korunur.
- Ev kartı: evde oturanların tam listesi; kişiye dokununca köylü kartı açılır (kullanıcı isteği, 2026-12-08).
- ✅ **Kodlandı (2026-12-08):** Ev kartında "Oturanlar" listesi (ad, yaş, meslek; dokununca köylü kartı). İş yeri kartında çalışanlar dokunulabilir satırlar (eve uzaklık karo olarak, 📌 = oyuncunun seçtiği; ✕ işten çıkarır ve istenen işçi sayısını bir azaltır). "👤 İşçi seç": eve en yakın 15 aday (meslek, uzaklık); seçilen köylü işe girer (`assignCitizen`); `Citizen.pinned` ile otomatik atama onu fazla işçi olarak en son çıkarır ve ay başı iş takasına sokmaz; bina doluysa seçilmemiş bir işçinin yerine geçer. Kartta işçi verimi (yaş, sağlık, alet, tokluk, mutluluk, eğitim ortalaması), atölye girdisi ve yığını, son 12 ayın üretimi (aylık çubuk ve mal toplamları; `Building.made` ayın üretimi, ay başında `madeLog` dizisine geçer). Rehber paneli (oyun menüsünden, ekonomi panelinden ya da H; bina kartında 📖): üretim ağacı (mal → üreten ve kullanan binalar, tarif, diğer kullanımlar; veri tablolarından türetilir), bina sayfaları (açıklama, maliyet, boyut, kademe/teknoloji, işçi, tarif, girdi/çıktı malları), "Nasıl işler" (13 başlık). Öğretici adımlar değişmedi.

Her aşamadan sonra test, tip kontrolü ve denge koşusu çalıştırılır. Vardiya başına üretim artışı şimdilik yapılmaz; krize sürüklenirse kullanıcı karar verir. Giysi sorununu kullanıcı oyunda deneyerek değerlendirecek.

---

## 23. Karar günlüğü

**2026-12-04 (v0.2):**
1. **Uzun vadeli hedef:** Serbest oyun + başarımlar, üstüne lord istekleri (Bölüm 14.1). Senaryolar yok.
2. **Başlangıç:** 3 zorluk seviyesi: Kolay, Normal, Zor (Bölüm 12.0).
3. **Lojistik:** Banished tarzı "küresel ama yerleşik" envanter (Bölüm 7.4).
4. **Bina bakımı:** Şimdilik yok (Bölüm 7.6).
5. **Gece/gündüz:** Yok; hep gündüz (Bölüm 19).
6. **Din:** Orta derinlik: şapel/kilise, rahip, bayramlar (Bölüm 11.1).
7. **Para:** Önce takas, kasaba kademesinde gümüş (Bölüm 15).
8. **Dil:** Türkçe, çeviriye hazır altyapıyla (Bölüm 21).

**2026-12-04 (M1 sırasında, denge testleriyle):**
- Gebe kalma ihtimali %35 → %60; doğum aralığı kuralı gebeliği içerecek şekilde düzeltildi (Bölüm 5.4).
- Ölüm eğrisi hafifletildi: 16 yaşını görenler ideal koşullarda ortalama ~61 yaşına kadar yaşar (Bölüm 5.5).
- Aileler daha geniş boş evlere taşınır (Bölüm 5.3).
- Yakacak tüketimi ev başına ayda soğuk × 12; yakacak bitince kütük yakılır (Bölüm 9).
- Köylü isimleri klasik ortaçağ Avrupası isimleri (src/data/names.ts); istenirse kolayca değiştirilir.

**2026-12-04 (M2 sırasında):**
- Harita 128×128 karo, tohumdan üretilir ve kayda yazılmaz (aynı tohum aynı harita). Bir nehir haritayı kuzeyden güneye böler; 1–2 göl, 5–8 kayalık yatak, gürültüyle orman. Başlangıç nehrin bir yakasında, açıklıkta; yakınında taş yatağı garanti (Bölüm 4).
- Arazi şimdilik düz; tepeler ve yükseklik görsel aşamada (M7) gelir (Bölüm 4).
- Bina boyutları (karo): çadır 2×2, ev 3×2, kulübeler 2×2, iskele 2×3, taş ocağı ve ambar 3×3, tarla 8×8, meydan 4×4. Binalar 90° döndürülebilir (Bölüm 12.4).
- Konum şartları: iskelenin bir kenarı suya değer; taş ocağı kayalığa en fazla 3 karo; oduncu 6, avcı 8, toplayıcı 10 karo içinde orman ister (Bölüm 12.4).
- Ormana bina kurulabilir; ağaçlar kesilir ama kütük vermez (M3'te verebilir).
- Yıkma: bitmemiş inşaatın malzemesi tamamen geri gelir, biten binadan bir şey dönmez. Evdeki aile boş bir konuta taşınır.
- Köylü yürüyüşü şimdilik yalnızca görseldir; yürüme mesafesinin üretime etkisi lojistikle (M3) gelir. Köprü ve yol M3'te; o zamana kadar nehrin karşı yakası kullanılamaz (Bölüm 13).
- Kâhya: isteğe bağlı otomatik yönetici; açıkken köyü her ay "makul oyuncu" botu yönetir (öğrenme ve test için, varsayılan kapalı).
- Kayıt: IndexedDB; her mevsim başı otomatik kayıt (3 dönen yuva), 5 elle kayıt yuvası (önizleme görseliyle), gzip sıkıştırılmış dosyaya dışa/içe aktarma (Bölüm 20).

**2026-12-04 (M3 sırasında):**
- Zincirler: tam demir zinciri (maden → izabe ocağı + yakacak → demirci + kütük → alet), deri zinciri (avcı postu → tabakhane → terzi → giysi), ekmek zinciri (tarla → değirmen → fırın + yakacak). Tarifler src/data/jobs.ts'te.
- Ekmek 1,4 doyurur; tüketim doyuruculuk birimiyle ölçülür (Bölüm 7.3).
- Depolama kapasiteleri ve "dolunca üretim durur" kuralı (Bölüm 7.4). Normal başlangıca bir stok alanı, Kolay başlangıca bir ambar eklendi.
- Aşınma sayıları (Bölüm 7.6).
- Orman: ağaçlı karo 30 kütük verir; oduncu 10 karo yarıçapta en yakın ağaçları keser. Kesilen orman kendiliğinden 30 yılda, ormancının diktiği fidan 5 yılda olgunlaşır. Ormancı günde 0,25 karo diker, önce kesilmiş karoları doldurur (Bölüm 4).
- Yabani yiyecek: toplayıcının verimi 10 karo içindeki ağaç sayısına bağlı (60 ağaçlı karoda tam). Av ve balık her binada kendi stoğuyla tutulur (kapasite çevredeki orman/suya bağlı, aylık lojistik toparlanma); stok yarının altına inince av zorlaşır.
- Toprak: tarla verimi = haritadaki ortalama verim / 60 (0,6–1,4 arası) × toprak yorgunluğu. Aynı ürün art arda ekilirse yorgunluk −0,1, ürün değişirse +0,05, nadasta +0,15 (en az 0,5).
- Tarla alanını oyuncu iki dokunuşla çizer: kenarlar 2–12 karo (2026-12-10; önce 4–12 idi); her 16 karo için 1 çiftçi ve 1 kütük.
- Yürüme verimi, yollar ve köprüler (Bölüm 13). Köprü sayesinde nehrin öte yakası kullanılabilir.
- Haritada demir yatakları: başlangıç yakasında 20–32 karo uzakta bir yatak garanti. Maden yatağa en fazla 2 karo olmalı.
- Botlar kaynak binalarını ulaşılabilir orman kenarına kurar, depo doldukça stok alanı/ambar/depo yapar, ormancı çalıştırır, zincirleri ihtiyaç kadar işletir ve tarlalarda ürün nöbeti uygular.
- Yeni denge denetimleri: "alet ve giysi" (aletsiz/giysisiz oranı %5 altında) ve "üretim zincirleri çalışır" (30 yılı gören her köyde alet, giysi ve ekmek üretilir).

**2026-12-04 (M4 sırasında):**
- Arayüz hem telefon hem masaüstü tarayıcıya uygun olacak (kullanıcı kararı). Tek kod, 900 px kırılım (Bölüm 18).
- Grafikler için geçmiş kayda yazılır: her ay başı bir örnek (son 10 yıl) ve her yıl başı bir örnek (tüm oyun). Nüfus, gıda, yakacak, kütük, taş, alet, giysi, sağlık, doğum ve ölüm toplamları.
- Tahminler (Bölüm 17.3) ve uyarılar durumdan türetilir, kayda yazılmaz. Yakacak tahmini "önümüzdeki 12 ayın (bir kışın) ihtiyacı"na göre verilir; yakacak uyarısı sonbahar ve kışta ihtiyacın tamamı, yazın yarısı karşılanmıyorsa çıkar.
- Uyarı eşikleri src/data/economy.ts'te (gıda kritik 2 ay, düşük 6 ay, depo %95).
- İşler panelinde işçi isteği meslek başına verilir; artış en boş binaya, azalış en kalabalık binaya dağıtılır (komut: setJobWorkers).
- Grafik renkleri parşömen zeminde renk körlüğü ve kontrast denetiminden geçti (mavi #2f6fb0, kiremit #c0532a).

**2026-12-04 (M5 sırasında):**
- Kullanıcı kararları: ticaret **tam takas** (karakol, yılda 2–4 tüccar, değere dayalı takas ekranı, doygunluk, tüccar hastalık getirebilir); **bira buğdaydan** (bira imalathanesi: 5 buğday + 0,3 yakacak → 5 bira; meyhane ve bayram harcar); **yangın var** (nadir, komşuya sıçrar, kuyu yardım eder, yanan bina ve stok kaybolur); **göçte kabul/ret sorusu** (oyun durur, "her zaman kabul et" seçeneği).
- Yeni binalar: kuyu, şifacı kulübesi, şapel, mezarlık, bira imalathanesi, meyhane, ticaret karakolu ("Hizmetler" sekmesi). Yeni mallar: bira, şifalı ot. Yeni meslekler: biracı, şifacı, rahip, meyhaneci. Yeni ölüm sebebi: salgın (hastalık hasarıyla ölüm).
- Hastalık, mutluluk, ticaret, olay ve yangın sayıları src/data/society.ts ve src/data/trade.ts'te (Bölüm 10, 11, 15, 16).
- Denge sırasında: göçle yeni eşler gelince evlilik tıkanıklığı çözüldü ve nüfus hızlandı; doğurganlığın mutluluk çarpanı 0,6–1,1'e indirildi. Öksürük hasarı günde 0,5, ishal 1,3 sağlık oldu. Toplayıcının şifalı ot verimi günde 0,015.
- Makul bot artık hizmet binalarını kurar (kuyu 20, mezarlık 25, şapel ve şifacı 30, karakol 35, bira ve meyhane 40 nüfusta), bayramı yiyecek bolsa kutlar, salgınsız kafileyi 120 nüfusa kadar kabul eder, tüccarla fazlasını alet/giysi/ota takas eder. Vadinin ormanı sınırlı olduğundan 150 nüfusta yeni ev kurmayı bırakır (evlilik boş ev ister), her oduncu kampının yanına ormancı koyar, yakacağı tahmin modülündeki kış ihtiyacına göre planlar, gıda stoğu eriyince işçi artırır ve zanaatkâr sayısını nüfusla ölçekler.
- Bilinen konu çözüldü: küçük nüfusta evlilik tıkanması göçle aşılıyor (8 tohumun hepsi 100 yılı görüyor).

**2026-12-05 (M6 sırasında):**
- Kullanıcı kararları: M5 oyun testi atlandı, M6'nın sonunda grafik dışında mekanik olarak tam bir oyun denenecek. Kapsam: hayvancılık, gelişmiş yapı malzemesi (kereste, kil, tuğla, taş ev), yeni ürünler ve gıda işleme (arpa, bahçe, tütsü, peynir), pazar/okul/inşaatçı barakası. Teknoloji: **bilgi puanı + ağaç**. Hedef: **lord istekleri + başarımlar**.
- Kademeler, bilgi ve teknolojiler, eğitim, hayvancılık, ev yükseltme, lord istekleri ve iyilik, gümüş ve vergi, başarımlar (Bölüm 6, 7, 8, 12, 14, 14.1, 15). Sayılar src/data/progress.ts, tech.ts, livestock.ts'te.
- Denge sırasında: kademe 1 nüfus şartı 25 → 15 (alet, giysi ve şifacı zinciri köy kademesinde açıldığından küçük kalan köy ölüm sarmalına giriyordu), ev şartı 4 → 5 (Kolay başlangıç hemen köy olmasın). Ambar ve depo kampa alındı (gıda açıkta çürüyordu).
- Makul bot: araştırma sırası, lord isteklerini seçme ve teslim (gıda isteğini ancak teslimden sonra bir yıllık gıda kalıyorsa yapar), iyilikle önce erzak sonra kasaba hakları, inşaatçı barakası (30), okul (35), pazar (50), otlaklar, kasabada kereste/tuğla/kilise/manastır/hamam/peynirhane ve kapasite 165'i aşmayacak şekilde ayda bir ev yükseltme.
- Yeni denge denetimleri: "kademe ilerlemesi" (tohumların %75'inde 15. yılda köy, 50. yılda kasaba) ve "lord istekleri" (en az %70'i yerine getirilir).

**2026-12-05 (M7 sırasında):**
- Kullanıcı kararları: modeller **kodla üretilen low-poly** (paket indirilmez), ses **tarayıcıda sentez** (dosya yok), M6 tarayıcı denemesi atlanıp doğrudan M7'ye geçildi (Bölüm 19).
- Üst çubuk tek düzende: telefonda yana kaydırılan kaynak çipleri kaldırıldı, hepsi tek sırada eşit genişlikte görünür (simge + değer). Masaüstü düzeni aynen kaldı (Bölüm 18).
- Grafik kalitesi üç kademe; telefonda orta, masaüstünde yüksek varsayılan. Ses ve grafik ayarları oyun kaydına değil tarayıcıya yazılır (Bölüm 19).
- Görsel hava ve kar örtüsü durumdan türetilir (tohum + tarih + yıl türü), simülasyonu etkilemez ve kayda girmez.

**2026-12-05 (M8 sırasında):**
- Öğretici ayrı bir eğitim haritası değil, yeni oyunda beliren ve durumdan kendiliğinden ilerleyen 13 adımlık bir rehber kartı; varsayılan açık (Bölüm 18.1).
- PWA ek paket olmadan, kendi service worker'ımızla. Yeni sürüm oyun ortasında devreye girmez (Bölüm 21).
- Kalite otomatik yalnızca aşağı iner ve yalnızca oyuncu kaliteyi kendisi seçmediyse (Bölüm 21).
- Köylüler artık görünür iş yapar (alet sallama, depoya taşıma, şantiyeye malzeme, kuyudan su). Kullanıcı isteği; GDD 7.4'teki "tam lojistik yok" kararı korunarak yalnızca görsel yapıldı (Bölüm 19).
- Köylüye dokununca kart (şu an ne yapıyor, ihtiyaçlar) ve "Takip et" kamerası eklendi (Bölüm 7.7).
- M9 aşama 1: köylülerin görev döngüsü render'dan simülasyona taşındı. Hareket ekonomiyi henüz etkilemez ve `GameState.rng`'yi kullanmaz; yürüme maliyeti kapılar arası A* + kuş uçuşu kalanla hesaplanır (Bölüm 7.7). Kayıt sürümü artmadı: alan isteğe bağlı, eski kayıtta ilk adımda doldurulur.
- **Tam lojistik kararı değişti:** köylüler gerçek ajan olacak; mallar elde taşınacak, depoların ayrı envanteri olacak, inşaat malzeme gelmeden ilerlemeyecek (Bölüm 7.4, 7.7, M9). Kullanıcı isteği: "görünen insanlar gerçekten orada yaşayan kimseler" olmalı.
- M9 aşama 3: emek iş başında geçen zamandan gelir; ürün iş yerindeki yığından depoya taşınır, atölye girdisi depodan getirilir; her deponun kendi envanteri var; şantiye orada çalışanlarla ilerler. Boştaki köylüler yığın taşır. Hasat ve sürü ürünü şimdilik doğrudan depoya girer. A* sezgiseli hız için kuş uçuşuna çevrildi (Bölüm 7.7).
- M9 aşama 4: her hanenin kileri var; aile önce kilerinden yer ve yakar, kiler boşsa eksiği köy deposundan karşılar ve mutsuz olur. Ev halkı depodan eve dolu yükler taşır; işçiler dinlenmeye giderken depoya uğrar, kiler 4 günlüğün altına inerse acil sefere çıkar. Gıda göstergesi kilerleri de sayar (Bölüm 7.7).
- M9 aşama 5: hasat tarla kenarında, sürü ürünü merada birikir; çiftçi ve çoban depoya taşır, yığın dolunca hasat durur. Bahçıvan kendi ürününü taşır; yığınlardaki yiyecek açıkta bozulur (Bölüm 7.7).
- Kömür eklendi: kömür ocağı kütükten kömür yapar, izabe ocağı yalnızca kömürle yanar. Kömür yalnızca sanayide kullanılır; evde yakılmaz. **Mum olmayacak.** **Tarla, bahçe ve hayvan sulaması olmayacak:** bunlar kendiliğinden olur (kullanıcı kararı, gereksiz ayrıntı istenmiyor).
- M9: hasta köylü şifacı kulübesine yürüyüp muayene olur; şifacı ancak muayene olan hastaya bakar (Bölüm 10). Muayeneden sonra evde uzun yatmak (5–8 gün) kışın öksürükte iş gücünü çökertti; yalnızca yatağa düşen yatar.
- İşçisi olmayan binanın yığını azsa da (1 birimden) boştaki köylülerce taşınır; önceden 9 birimin altı sonsuza dek kalıyordu (deri tabakhanede takılıyordu).
- Denge botu: yakacak stoğuna kilerleri ve yoldaki yükü de sayar (yalnızca depoya bakınca kışa doğru herkesi oduna verip giysi zincirini aç bırakıyordu; aşama 4'ten beri artan soğuk ölümlerinin sebebi). Atölye kararında o atölyenin kendi yığınını saymaz; giysi zincirini hedefin iki katına kadar sürekli çalıştırır. Denge: 14 denetimin hepsi geçer, açlık + soğuk ölümleri %0,5, giysisiz %1,8.
- Kayıt dönüştürme yazılmaz: yayındaki oyunu yalnızca kullanıcı oynuyor ve her güncellemeden sonra baştan başlıyor. Kayıt sürümü 1'de kalır.
- Öğretici rehber M9'a göre güncellendi: malzeme taşıma, hasatta ek çiftçi, ambarı tarlalara yakın kurma, "Her şey elde taşınır" adımı, şifacı ve kömür ocağı.
- Denge botu: ekim ve hasat aylarında işi kalan tarlalara kalan güne yetecek kadar çiftçi verir (tarla başına 2 sınırı bu aylarda kalkar). Zayıf vadide yok oluşun sebebi tarlada çürüyen hasattı; gerçek oyuncu bunu iş gücünü kaydırarak çözer (Bölüm 7.7).
- M9 aşama 2: inşaat malzemesi köylülerce taşınır; şantiye gelen malzeme oranında ilerler. Malzeme yerleştirmede ayrılmaya devam eder (ekonomi ve botlar aynı kalır, yıkımda iade doğru olur). İnşaat yaklaşık 3 kat yavaşladı; yürüme biraz hızlandırıldı (Bölüm 7.7).
- Masaüstü: alt çubuk 7 düğmeyle tek satır (Menü ikinci satıra düşüp onay düğmesini örtüyordu), geniş ekranda üst çubuk tek satır (Bölüm 18).
- Yayın yeri: **GitHub Pages** (https://ysfplvc.github.io/surgun/). Depo herkese açık (github.com/ysfplvc/surgun); commit e-postası GitHub'ın gizli noreply adresine çevrildi. main dalına her gönderimde GitHub Actions test eder, derler ve yayınlar.

**2026-12-06 (M10 kararları, prototip günlüğüyle karşılaştırmadan sonra):**
- M10 "Yaşayan vadi" açıldı (Bölüm 7.8): enerji, pazar alışverişi, domuz, taş yığınları, böğürtlen/mantar/yabani elma, şifalı ot öbekleri, topla/kes emri, geyik/tavşan/yaban domuzu ve balık sürüleri (avcı ve balıkçı bunları avlar), patikalar, el arabası, çarpışma, canlı iş takibi.
- **Mısır ve patates eklenmeyecek.**
- Pazar yoksa aileler kilerini depodan doldurmaya devam eder. Giysi ve aleti köylü pazardan ya da depodan kendisi alır.
- El arabası baştan herkeste. Patikalar küçük hız kazancı verir.
- Kamera tek açıda sabit (geri alınabilir ayar); aynı gün yerini oyuncu ayarına bıraktı (aşağıda). Gök görünmez; mevsim ve havaya göre ışık değişimi yeterli.
- Köylüler birbirinin içinden geçmez: çözüm görüntüde (simülasyonu etkilemez); nesneler yol bulmada engeldir.

**2026-12-06 (görsel geliştirme):**
- Görsel paketindeki 2D çizimleri oyuna koyma denemesi geri alındı; **modeller kodla kurulan 3D olarak kalır** ve olabildiğince geliştirilir (kullanıcı kararı). Paket yalnızca referans; git'e girmez.
- Kamera döndürmesi oyuncu ayarı oldu: sabit, 90° (varsayılan) ve serbest 360° + eğme (Bölüm 18). M10'daki "kamera sabit" kararının yerini aldı.
- Bina parçaları köşe rengiyle tek ağa birleşir; ayrıntı artarken çizim çağrısı azalır (Bölüm 19). Adım adım ilerlenir: ilk bina ahşap ev.
- Köy ve kasaba binalarının modelleri Antigravity'ye ayrı dalda (`gorsel-gemini`) yaptırıldı, Claude inceleyip birleştirdi. Manastırın taban izi 6×4 oldu.
- Su görünümü haritadan türetilir (akış yönü, derinlik); oyun kuralı değil, yalnızca görünüş. Doğa modelleri Antigravity'ye, su ve kıyı Claude'a (çakışmasın diye ayrı dosyalar).

**2026-12-08 (M10 aşama 2–4):**
- Ağaç ve çalı yol bulmada tam engel değil, pahalı karo: görüntü etrafından dolaşır, simülasyonda ağaçlar arası %15 yavaş (Bölüm 7.8). Güçlü engel 40 yılda köy nüfusunu belirgin düşürüyordu.
- Patikalar %12 hız kazancı verir (yol %30); birkaç ay kullanılmayan patika çimene döner.
- Canlı iş takibi köy panelinin ikinci sekmesidir (ayrı panel değil).

**2026-12-08 (M11 planı, Bölüm 22.1):**
- Köy kendi kendine yetmek zorunda değildir; zengin olduğu mallarla takas oyunun zorluğunun parçasıdır. Tüccar hacmi ticaret itibarıyla büyür.
- Doğal kaynaklar aşırı kullanılmadıkça bitmez: avcı kotası, ormanın kendiliğinden yenilenmesi (10–15 yıl).
- Depocular: depo binalarına işçi atanır; atölyeye girdi getirmek ve çıktı toplamak onların işidir, üretici yalnızca gerektiğinde taşır.
- İş–dinlenme hedefi 12/6/6 (zaman oranı olarak; 1 gün 20 tick olduğu için saat olarak kurulamaz). Geçiş kademeli, depocular eklendikten sonra ölçülerek. Enerji düşüşü şimdilik değişmez.
- Yaş evreleri: okul 5–9 (yaz yok, bahar ve güz yarım, kış tam), gençlik 10–14 (çalışır, evlenmez), 15+ çalışır ve evlenir.
- Türkçe ad ve soyadı; aileler listede gruplanır.
- Aşama 2 uygulamasında: tarlalar depocu kuralının dışında (hasat zamana bağlı); bot gıda 6 aydan azken depocu atamaz.
- Çalışma ve dinlenme süreleri değiştirilmez (kullanıcı kararı). 12/6/6 hedefi ve dinlenme artışı denemesi rafa kalktı; vardiya başına üretim de aynı kalır.
- Aşama 3 uygulamasında: işçi ve ev seçimi bina merkezleri arası karo uzaklığına bakar (yol bulma değil; hızlı). Taş ve maden yatakları sınırlıdır, tükenen ocak yeni yatağa taşınır. Modüler tarlada genişletme yalnızca tamamlanmış tarlaya yapılır; bitmemiş tarlanın yanına boyanan alan ayrı tarla olur.
- Aşama 4 uygulamasında: ihracat yatırımı taş (ormanı tüketmez, yatak tükenince ocak taşınır). Tüccar türlerine kumaşçı eklendi (giysi ithalatı için).
- Aşama 5 uygulamasında: çocuk babanın soyadını alır; aile grubu haneyi esas alır (aynı soyadlı ayrı haneler ayrı satırdır), akrabalar ayrıca gösterilir.
- Aşama 6 uygulamasında: oyuncunun elle seçtiği işçi kalıcıdır (otomatik takas yok). Rehber ayrı bir paneldir; alt çubukta yer olmadığı için oyun menüsünden ve ekonomi panelinden açılır. Üretim ağacı tablolardan türetilir, ayrıca bakım istemez. Ev kartına oturanlar listesi eklendi (kullanıcı isteği).
**2026-12-10 (deneme sonrası):**
- Tarla yalnızca dikdörtgendir, en az 2×2 karo; L ve serbest biçim yok. İlk dokunuş tek karoyu, ikinci dokunuş dikdörtgeni gösterir. Yan tarlaya ekleme ve silme, tarlayı dikdörtgen bırakmıyorsa yapılmaz (ekleme ayrı tarla olur).
- Telefonda (dikey) bina kartı alt çekmecedir: küçültülebilir, aşağı çekilerek kapatılır.
- Takas paneline tüccar yokken de Ekonomi panelinden ve ticaret karakolu kartından ulaşılır.
- Okul kartında öğrenci listesi vardır.
- Harita dışındaki nehir ve kenar kuşağı vadi içiyle aynı görünümdedir (kıyı, yatak, su, ağaç ve ot modelleri); yalnızca görseldir.
- Yakınlaştırma sınırı artırıldı (en yakın görünüm ekranda ~4 karo yükseklik). Serbest kipte iki parmakla dönüşte sahne parmaklarla aynı yönde döner.

- **2026-12-10 · Okul:** Okul çağı boyunca okula devam edilir. **2026-12-11:** dönem 1 Kasım – 30 Nisan (her gün), Mayıs–Ekim tatil, mezuniyet 720 ders günü (kullanıcı kararı). Yeni okul bir öğretmenle açılır. Yer önce mezun olmayanlara verilir. Okul kartı gitmeyen çocuğun nedenini yazar (evi uzak, öğretmen bekliyor).
- **2026-12-10 · Depocu alanı:** Daire, yarıçap 19 karo (kullanıcı kararı; eski eşkenar dörtgenle yaklaşık aynı alan).
- **2026-12-10 · Yaban hayvanları:** Sürü binalara 2 karodan fazla yaklaşmaz, yanına bina kurulursa köyün dışına çekilir; ekranda binaya, yola ve suya girmez, avcı dışındaki köylüden kaçar. Avcı av sonrası et ve postu kulübeye çuvalla taşır.
- **2026-12-11 · Yürüyüş (ekranda):** Köylü ağaç ve çalıların etrafından dolaşır; üstünden yürünebilen binaların (tarla, mera, mezarlık, stok alanı, pazar, meydan) içinden yalnızca oraya gidiyorsa geçer. Yol bulunana kadar köylü yerinde bekler (düz çizgiyle binaların içinden geçmez). Yalnızca görüntü; yürüme süreleri değişmedi.
- **2026-12-11 · Yaşayan hayvanlar:** Bölüm 8'deki hayvancılık notuna bakınız (ilk hayvanlar tüccardan, tek tek yaşayan hayvanlar).
- **2026-12-11 · Deneme sonrası istekler (kodlandı):** Giysi ve alet ev stoğunda tutulur ve %5 altında yenilenir (açlıkta da sıfır beklenmez); okulda uzaklık sınırı yok; takas ekranı oyunu durdurur; ormancı belirli bir yarıçapta çalışır; ağaçları kalıcı temizleme aracı; orman köyün içine yayılmaz; yıkılan yer ve yabani bitkiler zamanla yenilenir. Ayrıntı: kontrol listesi 86–93.
- **2026-12-11 · Hız ve av:** 8x ve 16x deneme içindir; nihai oyunda 1x, 2x, 4x olacak. Yabani sürüler nadiren açık alanda da görünür (göçte %15 olasılıkla çayıra iner, ertesi ay ormana döner).
- **2026-12-11 · Toplayıcılık mevsimleri (kodlandı):** Meyve ağacı ilkbahar–sonbahar, mantar yaz ve sonbahar, böğürtlen yaz. Toplanan yer bir yıl sonra yeniden verir; üstüne bina kurulduysa ya da temizlendiyse vermez.
- **2026-12-11 · Uygulama ayrıntıları:** Ev yedeği `Household.pantry` içinde (giysi kişi başına, alet çalışan başına), yenileme eşiği `SHOP_RENEW_FRACTION` %5. Orman köy binalarından `TREE_FREE_RADIUS` 2 karo uzak durur (orman kulübeleri ve tarla/mera/bahçe sayılmaz: hepsi sayılınca oduncunun çevresi geri gelmedi, odun bitti, denge koşusunda açlık+soğuk %23,7 oldu). Denge (2026-12-11): giysisiz %1,6, açlık+soğuk %0,3; yalnızca ömür 54,4 (hedef 55) geçmiyor. Temizleme `TreeState.cleared` (kalıcı). Yıkılan yerde bitki `WILD_RETURN_YEARS` 3 yıl. Ormancı dairesi 10 karo (oduncu ile aynı; planda 19 yazıyordu, kesilen yeri yeniden diksin diye 10 kaldı). Okul: öğretmenli bir okul bütün okul çağı çocuklarını alır.
- **2026-12-11 · Ömür:** Denge koşusunda 16 yaşını görenlerin ortalama ömrü ~54 (hedef 55–68). Ölümlerin %53'ü yaşlılık (ort. 65), %44'ü 55 yaş altı doğal ölüm (ort. 42; sağlık düştükçe artar). Kullanıcı kararı: orta çağ için makul, şimdilik değiştirilmiyor; ömür denetiminin geçmemesi bilinen durum.
- **2026-12-12 · Arayüz teması (kodlanmadı):** Menüler, düğmeler ve ikonlar yeniden tasarlanacak; Antigravity ile aşamalı (`docs/gorsel-gorev-7.md`). Kararlar: oyun **yatay** oynanacak (dikey yalnızca bozulmasın); üst çubuk yok, yalnızca nüfus, gıda, yakacak ve mutluluk küçük gösterilir (tarih ve mevsim çarkı da küçük); ferah düzen, köşelerde madalyon düğmeler; paneller iki sayfalı açık kitap, soldaki kırmızı ayraçlar bölümler; emoji ikonlar çizilmiş SVG ikonlara geçer; ana menü arka planı oyunun kendi 3D köyü kalır. Esinlenme mobil bir köy oyunundan alınan hava ve oran; ikon, resim, logo ve düzen birebir kopyalanmaz. Aşama 1: tasarım sistemi + ikon seti + oyun içi köşe düğmeleri ve HUD + ana menü ve kayıt ekranı + İnşa paneli. Aşama 2: Köy, İşler, Ekonomi, Gelişme, bina kartı, karar pencereleri. Aşama 3: Rehber, Takas, kalan ekranlar ve cilalama.
- **2026-12-12 · Arayüz düzeni ve dört kural (`docs/gorsel-gorev-8.md`):** Köy, Ekonomi, Gelişim (eski adı Gelişme) ve Bildirimler panelleri sekmelere bölündü; üretim ağacı ve ticaret Ekonomi'nin sekmesi oldu (tüccar varken ticaret sekmesi açıksa oyun durur). Bina kartı ekran boyunca uzar, aynı türden binalar arasında ◀ ▶ ile geçilir; işçi sayısı "mevcut / en fazla" yazılır.
  - **Balıkçı iskelesi** 3×2 karodur; 3 karoluk uzun kenarı kıyıda olmalı (en az 2 su karosu, `DOCK_SHORE_WATER`). Yerleştirirken kıyı yönüne kendiliğinden döner.
  - **1 karo boşluk:** Tarla dışındaki yapılar arasında (çaprazlar dahil) en az 1 boş karo kalır (`BUILDING_GAP`); tarlalar muaftır, boşluktan yol geçebilir. Eski kayıtlardaki bitişik binalar kalır.
  - **Depodan çıkış (yapılmadı):** Depocuyu içeride ya da kapı önünde bekletmek 100 yıllık denge koşusunda giysisizliği %1,6'dan %5,8'e çıkardı; bekleme yeri eski haliyle (deponun 2 karo yakını) kaldı.
  - **Suya Erişim:** Evi kuyunun yarıçapında olan köylü +5 mutluluk alır (`HAPPINESS.well`). Kuyunun ishal ve yangın etkileri aynen kalır.

## 24. Açık sorular

Şu an açık soru yok. Yeni sorular çıktıkça buraya eklenecek.
