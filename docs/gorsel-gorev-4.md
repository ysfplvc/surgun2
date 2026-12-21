# Görsel geliştirme görevi 4: köprü (Antigravity için)

Üçüncü görev (ağaç, kaya, kütük, çalı) incelendi ve yayına alındı; teşekkürler. Genel kurallar `docs/gorsel-gorev.md`'deki gibi (Türkçe yorum ve commit, yalnızca bu dal, **push yok, `main`'e birleştirme yok**, her commit'ten önce `npm run typecheck` ve `npm test`).

Oyuncu nehrin üstünden yol çizince su karolarına köprü kurulur (en çok 8 karo; maliyet tomruk + taş). Şu an köprü düz tahta kutulardan ibaret. Köprü parçaları ayrı bir dosyaya alındı: `src/render/bridge-models.ts`. Parçaların hangi karoya hangi yönde konacağını dosyanın alt kısmındaki `bridgePieces` zaten hesaplıyor; senin işin yalnızca **parça şekilleri**.

## Görev

`bridgeModels()` fonksiyonundaki dört parçayı yeniden tasarla. Dosyanın başındaki açıklamayı ve `BridgeModels` arayüzündeki yön tanımlarını dikkatle oku.

| Parça | Yerel yön | İstenen | Bütçe |
|---|---|---|---|
| `deck` (düz döşeme) | merkez (0,0); yol yerel **x** boyunca, karo x -0,5…0,5 | Enine kalaslar (aralarında hafif ton farkı), altta iki boyuna kiriş, iki yanda direkli korkuluk (üst tırabzan). Bitişik karolar yan yana gelince kesintisiz bir köprü gibi görünmeli | ≤ 160 |
| `corner` (dönüş) | merkez (0,0); yolu yerel **-x** kenarından **+z** kenarına bağlar | Kalaslar ve dış köşede (+x ve -z kenarı) korkuluk; iç köşe açık | ≤ 200 |
| `end` (köprü başı) | orijin karonun **kenarında**; yerel **-x kara**, +x köprü | Kıyıya oturan taş ya da kütük ayak, karaya inen kısa rampa (kara üstünde ~0,5 birim), korkuluğun başında kalın direkler | ≤ 160 |
| `pier` (ayak) | merkez (0,0); döşemenin altında, yerel **z** boyunca | Nehir yatağından (y -0,55) döşeme altına çıkan 2 kazık ve aralarında çapraz bağ ya da kiriş başlığı. Her 2 karoda bir konur | ≤ 80 |

Yükseklikler: kara y = 0, su yüzü y = -0,14, nehir yatağı y = -0,55. Döşemenin üstü y ≈ 0,08–0,12'de kalmalı (köylüler köprüde y = 0 civarında yürür); korkuluk üstü ~0,3–0,4. Köprü genişliği ~0,8 birim (karonun içinde kalsın).

Renkler gerçek renk (köşe rengi), ahşap tonları. `src/render/materials.ts`'teki `M.wood` (0x8a6038), `M.woodDark` (0x5e4128), `M.plank` (0xa87d4b) değerlerine yakın kal; köprü başı taşı için `M.stone` (0xaba79d) / `M.stoneDark` (0x8a867d). İstersen eski ve yıpranmış görünüm için kalaslarda küçük ton farkları kullan.

## Teknik kurallar

1. **Yalnızca `src/render/bridge-models.ts` içindeki `bridgeModels()` fonksiyonu** (ve dosyanın üstündeki renk sabitleri) değişir. Dosyanın alt kısmındaki **yerleştirme bölümüne** (`bridgePieces`, `rotFor`…) ve `BridgeModels` arayüzüne dokunma. Gerekirse `src/dev/model-viewer.ts` içindeki köprü vitrini (`showBridge`) değişebilir.
2. `terrain-view.ts`, `water-view.ts`, `materials.ts`, `kit.ts`, `nature-models.ts` ve başka dosyalara **dokunma**: aynı anda Claude arazi dosyalarında tepeler üzerinde çalışıyor, çakışma olur.
3. Geometrileri `coloredMerge` (kit.ts) ile kur; `GEO.box`, `GEO.cyl6`, `GEO.cone4`, `GEO.pyramid` gibi az yüzlü temel şekilleri kullan. Tek malzeme `BRIDGE_MATERIAL` (köşe renkli, kar tutar).
4. Parçalar binlerce kez değil, köprü başına birkaç kez çizilir; bütçe bu yüzden ağaçlardan geniş. Yine de gereksiz ayrıntıdan kaçın.
5. Oyun kuralları, simülasyon, veri dosyaları: dokunulmaz (`src/sim`, `src/data`, `src/ui`, `src/save`).

## Deneme

- Bu dalda bir kez `npm install`, sonra `npm run dev -- --port 5181`.
- **Köprü vitrini:** `http://localhost:5181/models.html?b=bridge`. 5 karo genişliğinde bir nehir; solda düz köprü, sağda iki dönüşlü köprü. Sol üstte her parçanın üçgen sayısı yazar. Kış görünümü için alt çubuktaki **kış** düğmesi (kar). Konsolda `viewer.set(35, 40, 8)` yakın bakış.
- Oyunda: `http://localhost:5181/` → Yeni oyun → Normal. İnşa → yol, nehrin bir yakasından öbür yakasına çiz (köprü en çok 8 su karosu). Yakından ve uzaktan bak; köylülerin köprüden geçişini izle.

## Bittiğinde

Kısa bir özet yaz: parçalar ve üçgen sayıları, bilinen eksikler. Ekran görüntüsü varsa iyi olur.
