# Güncelleme planı — deneme sonrası (2026-12-11)

Durum: **kodlandı (2026-12-11)**, kullanıcının oyunda denemesi bekleniyor. Madde numaraları [kontrol-listesi.md](kontrol-listesi.md) ile aynıdır.

## 1. Köylü ihtiyaçları ve arayüz

- **86 — İhtiyaçlar**
  - Giysi ve alet ev stoğunda da durur: evde yaşayan kişi kadar, evdeyken eskimez.
  - Giysi, alet ya da tokluk %5'in altına inince yenilenir; sıfır beklenmez (önce evden, yoksa depo ya da pazardan).
  - Boş vakitte ve eve gidince ihtiyaçlar öncelik sırasıyla karşılanır.
  - Gözlem: depoda ve pazarda 206 giysi varken (239 nüfus) 6 köylü "giysisi yok" görünüyor.
- **87 — Okul:** uzaklık sınırı yok; bir köyde bir okul, bütün okul çağı çocukları gider.
- **88 — Takas ekranı:** açıkken oyun durur; + / − basınca liste yukarı kaymaz.

## 2. Toplayıcı ve yabani bitkiler

- **22 — Toplayıcı**
  - Çam ağaçlarına gitmez; meyve ağacına, mantara ve böğürtlene gider.
  - Meyve ağacı: ilkbahar, yaz, sonbahar. Mantar: yaz, sonbahar. Böğürtlen: yaz.
  - Mantarlar ağaç altında da görünür olur.
- **93 — Yenilenme:** toplanan bitki biter, bir yıl sonra aynı bölgede yeniden oluşur (bina kurulmadıysa, temizlenmediyse). Yabani bitkiler orman büyürken yeni yerlerde de çıkar.
- **92 — Yıkılan bina yeri:** orman gibi zamanla yenilenir; çalı bir anda ortaya çıkmaz.

## 3. Orman

- **89 — Ormancı:** depocu gibi belirli bir daire içinde çalışır.
- **90 — Ağaç temizleme:** seçilen alandaki ağaçlar kesilip toplanır ve bir daha büyümez.
- **91 — Köy içi ağaçlanma:** orman binaların dibine ve köyün içine yayılmaz.
- **28 — Yürüyüş:** birkaç ağacın arasından geçmek tamam; büyük ağaç kümesinin içinden değil, etrafından yürünür.

## 4. Hayvanlar

- **94 — Açık alan:** yabani sürüler çoğunlukla ormanda, nadiren açık alanda da görünür.

## Claude'un varsayımları (kullanıcı henüz onaylamadı)

- Ormancı dairesinin yarıçapı 19 karo (depocu ile aynı).
- Öğretmeni olan okul, çocuk sayısı sınırı olmadan hepsini alır (bugün en çok 30).
- Binaların çevresindeki 2 karoda yeni ağaç çıkmaz.
- Kışın toplanacak bir şey olmadığı için toplayıcı kulübesinde bekler.
- "Bir yıl sonra" = ertesi yıl, mevsiminde.

## Sonraya

- **95:** 8x ve 16x deneme için duruyor; nihai oyunda 1x, 2x, 4x kalacak.
- Üst çubuk ve menü düğmeleri yeniden tasarlanacak; çizimi kullanıcı verecek.
- Denge: giysisiz köylü %5,6 (hedef %5 altı), ortalama ömür 54,4 yıl (hedef 55–68). 86'dan sonra yeniden ölçülür.

## Kodlama sonrası

`npm run typecheck`, `npm test`, `npm run sim`; mevsim değişikliği yiyecek miktarını etkileyebileceği için denge sonucu kullanıcıya söylenir. Yayın yalnızca kullanıcı isteyince.
