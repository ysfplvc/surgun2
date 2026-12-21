# Görsel geliştirme görevi (Antigravity için)

Bu klasör, **Sürgün** oyununun `gorsel-gemini` dalıdır. Senin işin bina modellerini ayrıntılı 3D modellere çevirmek. Çalışmanı daha sonra başka bir ajan (Claude) inceleyip ana dala birleştirecek.

Önce şunları oku: `CLAUDE.md` (proje kuralları; özellikle "Görsel geliştirme (2026-12)" paragrafı), `src/render/architecture.ts`, `src/render/camp-models.ts`, `src/render/kit.ts`.

## Görev

**Köy kademesinin (1. kademe) binalarını** kamp binalarıyla aynı üslupta ve aynı yöntemle yeniden modelle. Şu an bu binalar `src/render/buildings-view.ts` içindeki `modelFor` fonksiyonunda basit `cottage(...)` kutularıyla duruyor.

Binalar (tip · taban izi, karo): `bakery` 2×2, `blacksmith` 2×2, `tannery` 2×2, `tailor` 2×2, `weaver` 2×2, `healer_hut` 2×2, `brewery` 2×2, `smelter` 2×2, `charcoal_kiln` 2×2, `tavern` 3×2, `mill` 3×3, `iron_mine` 3×3, `chapel` 3×3, `trading_post` 3×3, `school` 3×3, `clay_pit` 3×3, `market` 4×3, `orchard` 5×5, `pasture` 6×6.

Görsel referans: `C:\Users\plvc\Desktop\surgun-claude\surgun-gorsel-paketi\binalar\*.png`. **Dikkat:** paketteki dosya adları binalarla birebir eşleşmiyor (ör. `well.png` aslında depo çiziyor); çizime bakarak hangi binaya uyduğuna karar ver. Paket git'e girmez, bu klasöre kopyalama.

Sıra önerisi: önce bir bina (ör. `bakery`) yap, vitrinde bak, commit et; sonra diğerlerine geç. Her bina ya da birkaç bina bir commit olsun.

## Nasıl yapılır

- Yeni modelleri `src/render/village-models.ts` dosyasına yaz (kamp binaları `camp-models.ts`'te nasıl yazıldıysa öyle): her bina için `export function bakery(b: ModelBuilder, seed: number): void` gibi bir fonksiyon. `modelFor` içindeki ilgili `case` yalnızca bu fonksiyonu çağırsın.
- Ortak parçaları `src/render/architecture.ts`'ten kullan: `stoneBase`, `timberWalls`, `boardWalls`, `logWalls`, `wattleWalls`, `thatchRoof`, `shingleRoof` (`oneSide` ile sundurma çatısı), `windowUnit`, `doorUnit`, `stoneChimney`, `porch`, `stick`, `crateProp`, `sackProp`, `basketProp`, `barrelProp`, `wheelbarrow`, `railFence`, `stoneWall`, `woodStack`… Yeni ortak parça gerekiyorsa `architecture.ts`'e ekle; mevcut parçaların davranışını **değiştirme** (kamp binaları bozulur).
- Yeni renk gerekiyorsa `src/render/materials.ts`'teki `M` nesnesine ekle.
- Koordinatlar: x sağ, z ön, y yukarı; 1 birim = 1 karo; modelin merkezi (0, 0). Kameraya bakan yüzler **+x ve +z**: kapılar ve ilginç ayrıntılar bu yüzlere. Model taban izinin dışına taşmasın (en fazla ~0,1).
- Dikdörtgen taban izinde (ör. 3×2 meyhane) model yönünü `house` örneğindeki gibi `b.rotateAll(...)` ile çöz.
- Binaya özgü değişkenlik için `rnd(seed, k)` kullan (`Math.random()` render'da serbest ama aynı bina her çizimde aynı görünmeli, o yüzden `rnd`).

## Uyulması gereken teknik kurallar

1. **Tek çizim çağrısı:** opak parçalar `ModelBuilder` içinde tek ağa birleşir; bunu bozma. Ayrı `THREE.Mesh` yalnızca canlandırılan parçalar için (ör. değirmen kanadı `userData.anim = 'spin'`, alev `'flame'`); mevcut örneklere bak.
2. **Üçgen bütçesi:** 2×2 bina ≤ ~5.000, 3×3 ≤ ~8.000, daha büyükler ≤ ~10.000 üçgen. Vitrin sol üstte çizim ve üçgen sayısını gösterir.
3. **Mevsimlik malzemeler** (`SEASONAL.grass`, `SEASONAL.leaves`, `SEASONAL.needles`) birleşik ağa girmez, ayrı çizilir; bunları az kullan.
4. Canlı/değişen durumlar korunmalı: `orchard` ağaçları `bd.stock` ile büyür ve meyve verir, `pasture` çitli otlak (hayvanları başka dosya çizer), duman çıkan binalarda `b.addSmoke(x, y, z)` (veya `stoneChimney`) kalmalı. Mevcut `case` kodunda ne varsa yeni modelde de olmalı.
5. Dokunma yasağı: `src/sim/`, `src/data/`, `src/ui/`, `src/save/`, oyun kuralları ve denge sayıları. Bu görev yalnızca `src/render/` (ve gerekirse `src/dev/model-viewer.ts`) içindir. Kamp binalarını (`camp-models.ts`) ve ahşap evi değiştirme.
6. Kod yorumları ve commit mesajları **Türkçe**.

## Deneme

- Bu klasörde bir kez `npm install`, sonra `npm run dev -- --port 5180` (ana klasörde 5173 başka sunucuda çalışıyor olabilir).
- Model vitrini: `http://localhost:5180/models.html?b=bakery`. Tarayıcı konsolunda oyun açısı: `viewer.set(45, 35.26, 3.2)`; düğmeleri gizlemek: `viewer.bar(false)`; bina değiştirmek: `viewer.show('mill')`.
- Oyunda görmek için ana sayfa `http://localhost:5180/` → Yeni oyun (köy kademesi binaları ilerleyince açılır; vitrin asıl deneme aracıdır).
- Her commit'ten önce: `npm run typecheck` ve `npm test` geçmeli.

## Git

- Yalnızca `gorsel-gemini` dalında commit et. **Push yapma** ve `main`'e birleştirme: push oyunu hemen yayına alır; birleştirmeyi kullanıcı onayıyla Claude yapacak.
- Commit e-postası depoda ayarlı (GitHub noreply); değiştirme.
- İş bitince kısa bir özet yaz: hangi binalar yapıldı, yeni ortak parçalar, bilinen eksikler.
