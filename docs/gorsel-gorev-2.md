# Görsel geliştirme görevi 2 (Antigravity için)

İlk görev (`docs/gorsel-gorev.md`, köy kademesinin 19 binası) bitti ve incelendi: tip denetimi ve testler geçiyor, üçgen bütçeleri tutuyor, kullanıcı görünümü beğendi. **O görevdeki bütün kurallar bu görev için de geçerli**; önce onu, sonra bunu oku. Aynı dalda (`gorsel-gemini`) ve aynı yöntemle devam et.

## Görev

**2. kademe binalarını** (kasaba) aynı üslupta yeniden modelle. Bunlar şu an `src/render/buildings-view.ts` → `modelFor` içinde basit `cottage(...)` kutularıyla duruyor.

Binalar (tip · taban izi, karo · ne olduğu):

| Tip | İz | Bina | Mevcut `case`'te korunacaklar |
|---|---|---|---|
| `sawmill` | 3×2 | Kereste atölyesi: testere tezgâhı, kütük ve kereste yığınları | — |
| `brick_kiln` | 3×2 | Tuğla ocağı: kubbeli ocak, yüksek baca, tuğla istifleri | `addSmoke`, ocak ağzında `M.glow` |
| `stone_house` | 3×2 | Taş ev: ahşap evin (`woodenHouse`) yükseltilmiş hali, iki katlı hissi | baca dumanı |
| `smokehouse` | 2×2 | Tütsühane: kapalı ahşap yapı, asılı et/balık | `addSmoke` |
| `cheesery` | 2×2 | Peynirhane: badanalı ev, peynir tekerlekleri, süt güğümleri | — |
| `church` | 4×4 | Kilise: taş nef, çan kulesi, kemerli pencereler | — |
| `monastery` | 4×4 | Manastır: L biçimli taş binalar, avlu, bostan, kuyu | avludaki bostan |
| `bathhouse` | 3×3 | Hamam: taş kaide, kubbe, buhar | `addSmoke` (buhar) |

Yeni fonksiyonları **yeni bir dosyaya** yaz: `src/render/town-models.ts` (`village-models.ts` ile aynı biçimde). `village-models.ts`'teki yardımcıları (`brickChimney`, `flourSack`…) kullanmak istersen onları dışa aç (`export`), kopyalama.

Sıra önerisi: `sawmill` → `brick_kiln` → `smokehouse` → `cheesery` → `stone_house` → `bathhouse` → `church` → `monastery`. Önce bir bina yap, vitrinde bak, commit et.

## Bu kademeye özel notlar

- **Taş ve tuğla ağırlıklı kademe.** Köy binalarından daha sağlam, daha düzgün görünmeli: kesme taş duvar, kiremit ya da arduvaz (`M.slate`) çatı, kemerli pencere ve kapılar. Bunlar için yeni ortak parçalar gerekirse (`ashlarWalls`, `tileRoof`, `archWindow`, `bellTower`…) `architecture.ts`'e **yeni fonksiyon olarak** ekle; mevcut parçaların davranışını değiştirme.
- **`stone_house`** ahşap evle aynı ölçekte ve aynı yönde olmalı (`house` case'indeki gibi: model 3×2 için tasarlanır, `d > w` ise `b.rotateAll(Math.PI / 2)`). Ahşap evin "büyümüş" hali gibi dursun: taş alt kat + ahşap/sıvalı üst kat iyi bir seçenek. `woodenHouse` fonksiyonunu değiştirme.
- **3×2 binalar** (`sawmill`, `brick_kiln`, `stone_house`): döndürülmüş yerleşimde yön `rotateAll` ile çözülsün (ilk görevde `tavern` ve `market` için yaptığın gibi).
- **Kilise ve manastır 4×4** ve köyün en büyük yapıları; bütçe ≤ ~10.000 üçgen. Kilise kulesi yüksek olabilir ama tabandan taşmasın.
- Hamamın buharı için ayrıca `addSmoke` yeter; yeni canlandırma ekleme.

## İlk görevden öğrenilenler (bunları sürdür)

- Canlandırılan parçalar (değirmen kanadı gibi) `buildings-view.ts`'te ayrı `THREE.Mesh` olarak kalır; model fonksiyonu yalnızca birleşik ağı kurar.
- Ateş ışığı için `M.glow` küçük kutuları, duman için `addSmoke` iyi çalıştı.
- Her binanın üçgen sayısını vitrinden okuyup commit mesajına ya da özete yaz.

## Kapsam dışı

- `field` (tarla) ve henüz modeli yapılmamış başka şeyler bu görevde yok.
- Köylüler, ağaçlar, arazi, nehir ve dağlar bu görevde yok; onlara dokunma (`citizens-view.ts`, `terrain-view.ts`, `animals-view.ts`, `effects.ts`).

## Deneme ve Git

İlk görevle aynı: `npm run dev -- --port 5181` (5180'de eski bir sunucu kalmış olabilir), vitrin `http://localhost:5181/models.html?b=sawmill`. Her commit'ten önce `npm run typecheck` ve `npm test`. Yalnızca `gorsel-gemini` dalına commit; **push yok, `main`'e birleştirme yok.** İş bitince kısa özet: yapılan binalar, üçgen sayıları, yeni ortak parçalar, bilinen eksikler.
