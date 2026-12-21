# Görsel geliştirme görevi 5: köylüler (Antigravity için)

Dördüncü görev (köprü) incelendi ve yayına alındı; teşekkürler. Genel kurallar `docs/gorsel-gorev.md`'deki gibi: Türkçe yorum ve commit, yalnızca `gorsel-gemini` dalı, **push yok, `main`'e birleştirme yok**, her commit'ten önce `npm run typecheck` ve `npm test`.

Köylüler şu an birkaç kutu ve küreden oluşan basit gövdeler. Bu görevde köylülerin **şekillerini** yeniden tasarlıyorsun. İş bölümü şöyle:

- **Sen:** gövde, giysi, baş ve saç, meslek aletleri, taşınan yükler, el arabası. Kadın, erkek, çocuk ve yaşlı birbirinden ayırt edilmeli.
- **Claude:** hareket (yürüme, taşıma, çalışma). Hareket kodu `src/render/citizen-rig.ts` içinde. Bu dosyaya dokunma.

## Dosya düzeni

- `src/render/citizen-models.ts`: **senin dosyan.** Bütün şekiller burada. Önce dosyanın başındaki açıklamayı ve `CitizenModels` arayüzündeki yorumları dikkatle oku: her parçanın orijini (eklem noktası) ve yönü orada yazıyor.
- `src/render/citizen-rig.ts`: hareket. Okuyabilirsin, değiştirme.
- `src/render/citizens-view.ts`: oyunda köylüleri çizer. Değiştirme.

Köylü, ayrı parçalardan oluşan bir kukla gibi çizilir. Her parça kendi ekleminden döner:

| Parça | Orijin (eklem) | Ne yapılır |
|---|---|---|
| `torso.male`, `torso.female` | yer (y = 0 ayak tabanı) | Kolsuz gövde: erkekte tunik ve kemer; kadında elbise üstü, önlük, kemer. Kalçadan (`RIG.hip`) öne eğilir |
| `skirt` | yer | Kadın görünümlerinin eteği (dizden aşağı). Eğilmez |
| `head.<görünüm>` | **boyun** (`RIG.neck`) | 6 ayrı baş: `man`, `woman`, `boy`, `girl`, `oldMan`, `oldWoman`. Yüz, saç, başörtüsü, şapka, sakal |
| `arm` | **omuz** | Kol aşağı (-y) sarkar, el `RIG.arm` uzaklıkta. Sağ ve sol kol aynı geometri |
| `leg` | **kalça** | Bacak, çorap ya da şalvar ve ayakkabı; y = -`RIG.hip`'te yere değer |
| `tools.<iş>` | **elin kavradığı nokta** | `chop` balta, `hammer` çekiç, `dig` kürek ya da çapa, `mine` kazma, `fish` olta, `gather` orak (tarlada hasat, toplayıcılık) |
| `carries.<yük>` | yer (gövdeyle eğilir) | `log` omuzda kütük, `bundle` omuzda çalı demeti, `sack` sırtta çuval, `stone` kucakta taş, `bucket` sağ elde kova, `basket` başta sepet |
| `barrow`, `barrowLoad` | yer | Önde itilen el arabası; saplar ellerin hizasında (y ≈ 0,2) |

Köylü **+x yönüne bakar**, sağ yanı +z. 1 birim = 1 karo. Yetişkin boyu ~0,66 birim. Bu boy korunmalı: binalar ve kapılar buna göre yapıldı. Oranları değiştirirsen (omuz yüksekliği, kol boyu gibi) dosyanın başındaki `RIG` sabitlerini de yeni şekle uydur. Hareket kodu bu değerleri okur; yanlış kalırsa kollar havada ya da gövdenin içinde kalır.

Çocuklar yetişkin parçalarının 0,68 katı küçültülmüş hâliyle çizilir. Yalnızca başları (`boy`, `girl`) ayrıdır: çocuk başını küçük gövdeye göre biraz iri yap ki çocuk gibi görünsün. 10–14 yaş gençler yetişkin görünümünün 0,86 katıdır. Yaşlılarda gövde biraz öne eğik durur; bunu hareket kodu yapar.

## Renk kuralı (önemli)

Parçaları dosyadaki `tinted([...])` ile kur (`kit.ts`'teki `coloredMerge` gibi, ama her parçada bir de `tint` değeri var):

- `tint: 1`: o parça köylüye özgü renkle **çarpılır**. Bu parçaları **beyaza yakın** yap, ayrıntı için en çok hafif gri tonlar kullan.
  - Gövde, etek ve kol yeni: giysi rengi (`CLOTH_COLORS`).
  - Baştaki saç (ya da başörtüsü), yaşlı erkekte sakal: saç rengi (`HAIR_COLORS`; yaşlılarda `GREY_HAIR`).
- `tint: 0` (varsayılan): kendi renginde kalır. Örnek: ten, el, kemer, ayakkabı, önlük, alet, yük.

Böylece aynı model yüzlerce köylüde farklı renklerde görünür. Renk listelerini değiştirebilirsin; soluk, toprak tonlu bir ortaçağ köylü paleti iyi olur.

## Bütçe ve teknik kurallar

1. **Üçgen bütçesi:** köylüler yüzlerce kez çizilir, telefonda da akıcı kalmalı.

   | Parça | Bütçe |
   |---|---|
   | Bir köylünün tamamı (gövde + etek + baş + 2 kol + 2 bacak) | ≤ 500 üçgen (şu an ~270) |
   | Alet | ≤ 60 |
   | Yük | ≤ 80 |
   | El arabası | ≤ 200 |

   Az yüzlü temel şekilleri kullan (`GEO.box`, `GEO.cyl6`, `GEO.ico`, `GEO.cone4`, `GEO.dome`…). Vitrin, üçgen sayılarını sol üstte gösterir.
2. **Uzaktan okunurluk:** oyun kamerası köylüleri küçük gösterir. Ayrıntıdan çok **siluet** önemli: başörtüsü, şapka, etek, sakal, önlük ve iri aletler uzaktan seçilmeli. Aletleri gerçek boyundan biraz iri yap.
3. **Yalnızca `src/render/citizen-models.ts` değişir.** `CitizenModels` arayüzündeki alan adlarını ve `RIG`, `LOOKS`, `tinted`, `citizenMaterial` dışa aktarımlarını koru: hareket kodu ve oyun bunları kullanıyor. Yeni bir görünüm ya da alan gerekiyorsa ekleme; bunu bittiğinde özette öner.
4. Vitrin `src/dev/model-viewer.ts` içindeki `showCitizens` gerekirse değişebilir; başka dosyaya dokunma. Özellikle `src/sim`, `src/data`, `src/ui`, `src/save`, `citizen-rig.ts`, `citizens-view.ts`, `kit.ts`, `materials.ts`. Claude aynı anda hareket kodu üzerinde çalışıyor olabilir, çakışma olur.
5. `Math.random()` kullanma; bütün köylüler aynı geometriyi paylaşır.

## Deneme

- Bu dalda bir kez `npm install`, sonra `npm run dev -- --port 5181`.
- **Köylü vitrini:** `http://localhost:5181/models.html?b=citizens` (alt çubukta 🧑‍🌾 köylüler). Arkadan öne sıralar:
  1. Duran altı görünüm: erkek, kadın, oğlan, kız, yaşlı erkek, yaşlı kadın.
  2. Aynı görünümler yürürken.
  3. Altı iş başında: balta, çekiç, kürek, kazma, olta, orak.
  4. Yükler: kütük, demet, çuval, taş, kova, sepet, el arabası.

  Hareketler oyundakiyle aynı koddan gelir.
- Konsol: `viewer.set(40, 28, 4)` yakın bakış, `viewer.set(45, 35.26, 12)` oyun kamerası uzaklığı (asıl ölçüt bu: uzaktan da ayırt edilebiliyor mu?). `viewer.bar(false)` düğmeleri gizler.
- Oyunda: `http://localhost:5181/` → Yeni oyun → Kolay. Köylüleri yakınlaştırıp izle.

## Bittiğinde

Kısa bir özet yaz:
- yapılan parçalar ve üçgen sayıları;
- `RIG` değerlerini değiştirdiysen yeni değerler;
- hareket için önerilerin (ör. "kova sol elde daha iyi durur", "sepet için kol yukarıda olmalı");
- bilinen eksikler.

Ekran görüntüsü varsa iyi olur.
