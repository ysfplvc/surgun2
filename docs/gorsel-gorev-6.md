# Görsel geliştirme görevi 6: hayvanlar ve harita nesneleri (Antigravity için)

Beşinci görev (köylüler ve yüzleri) incelendi ve ana dala alındı; teşekkürler. Kod yorumları Türkçe. Proje klasörüne erişimin yoksa sorun değil: sonunda **yalnızca `src/render/animal-models.ts` dosyasının tamamını** tek parça hâlinde ver; kullanıcı onu yerine koyar, Claude derleyip vitrinde dener. Erişimin varsa yalnızca `gorsel-gemini` dalında çalış: **push yok, `main`'e birleştirme yok**; commit'ten önce `npm run typecheck` ve `npm test` çalıştır.

Bu görevde şu modelleri yeniden tasarlıyorsun:
- otlaktaki evcil hayvanlar,
- vadideki yabani hayvanlar ve sıçrayan balık,
- toplanabilir harita nesneleri: böğürtlen, elma, mantar, şifalı ot.

Şu an hepsi birkaç kutudan oluşuyor. Köylülerdeki iş bölümü burada da geçerli:

- **Sen:** şekiller. Gövde, baş, boynuz, yün, kuyruk, bacak; meyve, mantar, ot.
- **Claude:** hareket. Yürürken bacak sallanması, tavşanın sıçraması, balığın kavisi, otlama. Hareket kodu `src/render/animals-view.ts` içinde (`poseAnimal`, `stridePhase`). **Bu dosyayı değiştirme.** Hareket için önerin varsa kodunu yazma, bittiğinde özette yaz.

## Dosya düzeni

- `src/render/animal-models.ts`: **senin dosyan.** Bütün şekiller burada. Önce dosyanın başındaki açıklamayı ve `AnimalModel`, `WildModels` arayüzlerindeki yorumları oku.
- `src/render/animals-view.ts`: hayvanları oyunda çizer ve yürütür. Değiştirme.
- `src/render/wild-view.ts`: harita nesnelerini yerleştirir. Değiştirme.

### Hayvanlar

Her hayvan iki parçadan oluşur:

| Parça | Orijin | Ne yapılır |
|---|---|---|
| `body` | yer (y = 0 ayak tabanı) | Bacaksız gövde: baş, boyun, kulak, boynuz, yün, yele, kuyruk, meme, ibik… |
| `leg` | **kalça** | Tek bacak; -y yönünde yere iner, toynak ya da pençe dahil. Oyun bu bacağı `hips` listesindeki her noktaya bir kez koyar ve oradan ileri-geri sallar |
| `hips` | gövde koordinatı | Kalça noktaları. Sıra: ön sol, ön sağ, arka sol, arka sağ (tavuk: sol, sağ). Bacak boyu kalça yüksekliğine eşit olmalı ki ayak yere değsin |

Hayvan **+x yönüne bakar**, sağ yanı +z. 1 birim = 1 karo. Ölçek için yetişkin köylü ~0,66 birim boyunda. Şu anki boylar ölçek için iyi bir başlangıç; istersen biraz değiştirebilirsin.

| Hayvan | Nerede | Not |
|---|---|---|
| `sheep` koyun | otlak | Kabarık yün, koyu yüz ve bacaklar |
| `cow` inek | otlak | Alacalı post, boynuz, meme; en iri evcil hayvan |
| `pig` domuz | otlak | Pembe, tıknaz, yassı burun, kıvrık kuyruk |
| `chicken` tavuk | otlak | Küçük; ibik, gaga, kuyruk tüyleri. 2 bacak |
| `deer` geyik | orman kenarı | İnce uzun bacaklı; dallı boynuz, beyaz kuyruk altı |
| `boar` yaban domuzu | orman | Koyu, kıllı sırt yelesi, dişler |
| `rabbit` tavşan | çayır | Çok küçük; uzun kulaklar, beyaz kuyruk. Yürümez, sıçrar: bacakları kısa tut |
| `fish` balık | nehir | Sudan sıçrarken görünür; orijin gövde ortası, +x baş. Tek parça |

### Harita nesneleri

Çalı ve elma ağacının kendisi `nature-models.ts`'teki doğa modellerinden gelir (onlara dokunma). Senin işin üstlerine oturan kısımlar:

| Nesne | Ne yapılır |
|---|---|
| `berries` | Böğürtlen öbekleri. `bushModels()[2]` çalısının dış yüzeyine serpilir (çalı ~0,5 birim yüksek). Çalının içinde kalmasın, dışından görünsün |
| `apples` | Kırmızı elmalar. `broadleafModels()[0]` ağacının tacına (0,75 ölçekle; taç y ≈ 1,0–1,6) yayılır |
| `mushrooms` | Orman zemininde mantar öbeği, karonun ortasında |
| `herbs` | Çayırda mor çiçekli şifalı ot öbeği |

Yalnızca olgun mevsimde görünürler. Uzaktan, çalı ya da otun arasından seçilebilmeleri gerekiyor.

## Bütçe ve teknik kurallar

1. **Üçgen bütçesi.** Hayvan sayısı, gövdeyle bacakların toplamı üzerinden. Harita nesneleri yüzlerce, bazıları binlerce kez çizilir; bütçeleri bu yüzden dar.

   | Parça | Bütçe (üçgen) | Şu an |
   |---|---|---|
   | Koyun, domuz, tavuk, tavşan, yaban domuzu | ≤ 250 | 80–132 |
   | İnek, geyik | ≤ 300 | 120 |
   | Balık | ≤ 60 | 28 |
   | `berries` (1.500 kez çizilir) | ≤ 80 | 40 |
   | `apples` | ≤ 150 | 120 |
   | `mushrooms` (2.500 kez çizilir) | ≤ 150 | 240, **küçültülmeli** |
   | `herbs` | ≤ 120 | 100 |

2. Geometrileri `coloredMerge` (kit.ts) ile, gerçek köşe rengiyle kur. Örnek rengi yok, tek malzeme. Az yüzlü temel şekilleri kullan: `GEO.box`, `GEO.ico`, `GEO.cone4`, `GEO.pyramid`, `GEO.dome`, `GEO.cyl6`… Doğal, soluk, toprak tonlu renkler.
3. **Yalnızca `src/render/animal-models.ts` değişir.** `AnimalModel`, `AnimalModels`, `WildModels` arayüzlerini ve `animalModels`, `wildModels`, `ANIMAL_KINDS` dışa aktarımlarını koru. Vitrin `src/dev/model-viewer.ts` içindeki `showAnimals` gerekirse değişebilir; başka dosyaya dokunma.
4. `Math.random()` kullanma; aynı türün bütün hayvanları aynı geometriyi paylaşır.

## Deneme

- Bu dalda bir kez `npm install`, sonra `npm run dev -- --port 5181`.
- **Hayvan vitrini:** `http://localhost:5181/models.html?b=animals` (alt çubukta 🐑 hayvanlar). Sol üstte her hayvanın ve nesnenin üçgen sayısı yazar. Görünenler:
  - evcil hayvanlar durarak ve yürürken;
  - yabani hayvanlar durarak ve yürürken;
  - sıçrayan balığın üç anı;
  - böğürtlen çalısı, elma ağacı, mantar, şifalı ot ve taş.
- Konsol: `viewer.set(30, 30, 4)` yakın bakış, `viewer.set(45, 35.26, 12)` oyun kamerası uzaklığı (asıl ölçüt: uzaktan ayırt ediliyor mu?), `viewer.bar(false)` düğmeleri gizler. Alt çubuktaki mevsim düğmeleri çalı ve ağacın rengini değiştirir.
- Oyunda: `http://localhost:5181/` → Yeni oyun → Kolay. Vadide geyik, yaban domuzu ve tavşan sürüleri dolaşır. Otlak için Gelişme panelinden kademe ilerletmek gerekir; asıl deneme aracı vitrindir.

## Bittiğinde

Kısa bir özet yaz:
- her hayvanın ve nesnenin üçgen sayısı;
- `hips` noktalarını ya da bacak boyunu değiştirdiysen hangi hayvanlarda;
- hareket için önerilerin (yalnızca yazıyla; ör. "inek daha yavaş adım atmalı", "tavuk başını sallamalı");
- bilinen eksikler.

Ekran görüntüsü varsa iyi olur. Kodu parça parça ("şu fonksiyonu şununla değiştir") verme: **`animal-models.ts` dosyasının tamamını** ver. Böylece yapıştırırken hata olmaz.
