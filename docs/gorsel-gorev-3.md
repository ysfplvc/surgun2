# Görsel geliştirme görevi 3: ağaçlar, kayalar, çevre (Antigravity için)

İlk iki görev (27 bina) bitti, incelendi ve yayına alındı; teşekkürler. Genel kurallar `docs/gorsel-gorev.md`'deki gibi (Türkçe yorum ve commit, yalnızca bu dal, **push yok, `main`'e birleştirme yok**, her commit'ten önce `npm run typecheck` ve `npm test`).

Bu görev binalardan farklı: bu modeller haritada **yüzlerce ve binlerce kez** çizilir (`THREE.InstancedMesh`). Ağaç başına fazladan 30 üçgen, 5.000 ağaçta 150.000 üçgen demektir. Bu yüzden asıl ölçüt **az üçgenle güzel siluet**.

## Görev

`src/render/nature-models.ts` dosyasındaki şekilleri yeniden tasarla. Şu an hepsi tek parça basit koni/küre. Dosyanın başındaki açıklamayı dikkatle oku: köşe rengi, taban, ölçek ve üçgen bütçesi kuralları orada.

Yapılacaklar (fonksiyon · ne istiyoruz):

| Fonksiyon | İstenen | Bütçe (örnek başına) |
|---|---|---|
| `coniferModels()` | 3 çeşit iğne yapraklı: sivri ladin, katmanlı köknar, seyrek/uzun çam. Katmanlı taç, gövde altta biraz görünsün | gövde + taç ≤ 150 |
| `broadleafModels()` | 3 çeşit geniş yapraklı: yuvarlak meşe, uzun kavak/huş, geniş ıhlamur. Taç 2–4 öbekten, gövdede 1–2 dal | gövde + taç ≤ 150 |
| `stumpModels()` | 2 çeşit kütük: düz kesik, kırık/çentikli; üstte açık renk kesit halkası | ≤ 40 |
| `rockModels()` | 3 çeşit kaya: yassı kaya, iri köşeli blok, 2–3 taşlık küme | ≤ 60 |
| `bushModels()` | 2–3 çeşit çalı: yuvarlak çalı, yayvan çalı, böğürtlenli (koyu meyve noktaları köşe rengiyle) | ≤ 80 |
| `hillConiferGeometry()` | Uzak tepelerdeki ağaç; çok uzaktan görülür, sade kalsın | ≤ 16 |
| `tuftGeometry()`, `flowerGeometry()` | İsteğe bağlı küçük iyileştirme | ≤ 12 / ≤ 20 |

Köşe rengi ile gölge ver: taçların alt ve iç öbekleri koyu gri (ör. 0x9a9a9a), üst ve dış öbekleri beyaz. Bu, mevsim rengiyle çarpılınca hacim hissi verir. Gövde, kütük ve kaya gerçek renkte.

## Teknik kurallar

1. **Yalnızca `src/render/nature-models.ts`** (ve gerekirse `src/dev/model-viewer.ts`) değişir. Fonksiyon adları ve dönüş tipleri aynı kalsın; `terrain-view.ts` bunları çağırıyor ve çeşit sayısını kendisi okuyor. `terrain-view.ts`, `materials.ts`, `kit.ts` ve başka dosyalara **dokunma**: aynı anda Claude o dosyalarda su ve dere üzerinde çalışıyor, çakışma olur.
2. Geometrileri `coloredMerge` (kit.ts) ile kur; `GEO.cone`, `GEO.cone4`, `GEO.ico`, `GEO.dodeca`, `GEO.cyl6` gibi az yüzlü temel şekilleri kullan. Kendi ağırlıklı şeklini yazarsan `BufferGeometry` + `color` özniteliği ekle (ör. `tuftGeometry`).
3. Taban y = 0, merkez (0, 0), tam boy ölçeğinde. Ağaçlar yaklaşık 1,6–2,4 birim boyunda, taç genişliği ~1–1,4 birim (bir karo). Fidan aynı modelin 0,3 katı ölçeğidir; küçükken de ağaç gibi dursun.
4. Rüzgâr salınımı taçta y > ~0,4 üstüne uygulanır: taç alt kenarı bu yüksekliğin altına çok inmesin, gövde sabit kalsın.
5. Kışın geniş yapraklıların taç rengi kahverengiye döner; ayrı bir "çıplak dal" modeli bu görevde yok.
6. Oyun kuralları, simülasyon, veri dosyaları: dokunulmaz (`src/sim`, `src/data`, `src/ui`, `src/save`).

## Deneme

- Dalı aldıktan sonra bir kez `npm install`, sonra `npm run dev -- --port 5181`.
- **Doğa vitrini:** `http://localhost:5181/models.html?b=nature`. Bütün çeşitler fidan / genç / tam boy olarak yan yana durur; sol üstte her çeşidin üçgen sayısı yazar. Alt çubuktaki **ilkbahar / yaz / sonbahar / kış** düğmeleri oyundaki mevsim renklerini ve karı uygular. Konsolda `viewer.season('autumn')`, `viewer.set(45, 35, 13)`.
- Oyunda: `http://localhost:5181/` → Yeni oyun → Normal. Ormanlar, kayalık ve kıyıdaki çalılar yeni şekillerle görünür. Uzaktan (en uzak yakınlaştırma) ve yakından bak.

## Bittiğinde

Kısa bir özet yaz: çeşitler ve üçgen sayıları, bilinen eksikler. Ekran görüntüsü varsa iyi olur.
