# Görsel geliştirme görevi 7: arayüz teması, aşama 1 (Antigravity için)

Önceki görevlerde binaları, köylüleri ve hayvanları yaptın; hepsi incelendi ve ana dala alındı, teşekkürler. Bu görevde oyunun **arayüzünü** (menüler, düğmeler, paneller, ikonlar) baştan giydiriyorsun. Kod yorumları ve oyun metinleri Türkçe.

Bu büyük bir iş olduğu için **aşamalı** gidiyoruz. Bu belge yalnızca **Aşama 1**'i tarif eder (sonunda "Sonraki aşamalar" başlığında kısa bir özet var). Aşama 1'i bitirince dur, özet yaz; kullanıcı telefonda deneyip beğenirse sonraki aşama gelecek.

## Dalda çalışma

Bu görev çok dosyalı olduğu için proje klasörüne erişimin olması gerekiyor. Yalnızca `gorsel-gemini` dalında çalış:

1. `git checkout gorsel-gemini`, sonra `git merge main` (dal ana dalın gerisinde kalmış olabilir).
2. **Push yok, `main`'e birleştirme yok.** Commit'ten önce `npm run typecheck` ve `npm test` geçmeli.
3. Erişimin yoksa görevi yapma, kullanıcıya söyle.

## Oyun ve oyuncu

**Sürgün**, askersiz, ekonomi yönetimi tabanlı, 3D izometrik bir ortaçağ köy kurma oyunu. Tarayıcıda ve **telefonda yatay (landscape) ekranda** oynanır. Oyuncu dokunmatik ekranla tek elle oynar; her şeyin parmakla rahat basılması şart. Oyunun asıl yıldızı ekrandaki 3D köydür: arayüz haritayı mümkün olduğunca **açık** bırakmalı, ferah olmalı.

Mevcut arayüz zaten madalyon düğmeler ve açık kitap panelleri kullanıyor, ama:
- ikonların hepsi emoji (🪵 🪨 🏠…), bu yüzden tutarsız ve "oyun içi" görünmüyor;
- paneller telefonda yatay ekranda (yaklaşık 915×412 piksel) çok yer kaplıyor ve sıkışık duruyor;
- genel his düz ve kalabalık; daha sıcak, dokulu, "elle yapılmış" bir his istiyoruz.

## İstenen tarz (kendi sözlerimizle)

Ekte örnek ekran görüntüleri var (ana menü, kayıt yükleme, oyun içi görünüm, kitap paneller, bina pencereleri, görev listesi, yönetim sayfaları). Bunlar **yalnızca havayı ve oranı anlatmak için**. **Hiçbirini birebir kopyalama:** ikonlarını, çizimlerini, logolarını, yazılarını, düğme şekillerini ya da renk değerlerini aynen alma. Hiçbir dosyada, yorumda ya da metinde o oyunun adı geçmesin. Sürgün'ün kendi görünümü olacak. Tarif:

- **Sıcak ve ferah.** Haritanın üstünde az şey: köşelerde küçük, yuvarlak, altın kenarlı madalyonlar. Geniş boşluk bırak.
- **Açık kitap.** Paneller ortada açılan iki sayfalı bir parşömen kitap. Soldaki kenardan **kırmızı kumaş ayraçlar** (sekmeler) taşar, sağ kenarda kapatma kurdelesi durur. Sayfa altında sayfa numarası (`1/3`) ve sayfa çevirme okları olabilir.
- **Kurdele başlıklı pencereler.** Küçük pencerelerin (karar, bilgi, onay) üstünde dalgalı, kırmızı, uçları çentikli bir kurdele başlık; sağ üstte altın kapatma düğmesi.
- **Malzeme dili.** Koyu kırmızı kumaş, altın kenar çizgisi, krem/parşömen kâğıt, koyu kahve mürekkep yazı, derin kahverengi deri cilt. Çok parlak ya da neon renk yok.
- **Göstergeler.** İkonlu, yuvarlak uçlu, altın çerçeveli, kırmızı dolgulu yatay çubuklar; üstünde yüzde yazısı. Ayar çubuğunda (kaydırıcıda) iki yanda − ve + düğmeleri.
- **Yazı.** Başlıklar mevcut `Cinzel` (serif, ortaçağ havalı), metinler `Inter` ya da daha sıcak bir serif. Yeni bir yazı tipi eklersen dosyayı projede **yerel** tut (oyun çevrimdışı çalışan bir PWA); şu an Google Fonts'tan geliyor, bunu yerel dosyaya taşıyabilirsin.
- **Bol dokunma alanı.** Düğmeler parmakla rahat basılır, birbirine yapışmaz.

## Ekran düzeni ilkeleri (yatay ekran)

- **Tasarım hedefi yatay.** Dik ekranda bozulmasın, o kadar; orada ekstra emek harcama. Mevcut kod 900 piksel genişlik kırılımını kullanıyor ama telefonlar yatayda tam o civarda (800–960 piksel). Bu yüzden düzeni **yüksekliğe göre** karar ver: `@media (max-height: 520px)` telefon yatay (öncelikli), daha yükseği masaüstü.
- Test boyutları: **915×412** (asıl hedef), 740×360 (küçük telefon), 1280×720 (masaüstü). Kenar çentiklerini (`env(safe-area-inset-*)`) hesaba kat.
- **Haritanın ortası boş kalsın.** Arayüz yalnızca iki kenar şeridinde ve köşelerde durur. Önerim: sol kenarda dikey bir madalyon sütunu (oyun hızı, menü, bildirim, kamera), sağ kenarda dikey bir madalyon sütunu (İnşa büyük ve en altta, üstünde İşler, Köy, Ekonomi, Gelişme). Daha iyi bir düzenin varsa uygula, özette nedenini yaz. Sağ başparmak sağ sütuna, sol başparmak sol sütuna rahat erişmeli.
- Madalyon düğmeler en az **44×44 piksel** (mevcut kural 36'ydı; yeni tasarımda 44'e çıkıyoruz). İkon düğmenin içinde en fazla %60'ı kaplasın.
- Panel (kitap) yatayda ekran yüksekliğinin en çok **%88**'ini kaplasın; sol ve sağdaki madalyon sütunlarına taşmasın, sütunlar kitabın dışında kalsın ya da kitap açılınca soluklaşsın.

## Aşama 1 kapsamı

### A. Tasarım sistemi (`src/ui/styles.css`)

Ortak yapı taşlarını CSS değişkenleri ve sınıflarla kur. Var olan değişken adlarını (`--parchment-*`, `--gold-*`, `--crimson-*`, `--ink`…) koru; değerlerini iyileştirebilirsin. Yeni sınıflara `kit-` öneki ver (eski ekranlarla çakışmasın). Bileşenler:

- **Madalyon düğme** (yuvarlak, altın kenarlı; normal, basılı, etkin, devre dışı, "ipucu parlıyor" durumları; büyük `primary` boyu).
- **Düz düğmeler** (birincil kırmızı, ikincil parşömen, tehlike) ve büyük menü düğmesi.
- **Parşömen yüzey** ve **açık kitap** kabuğu (cilt gölgesi, iki sayfa, sayfa kenar kırışığı), **kumaş ayraç** (sekme; etkin ve pasif), **kapatma kurdelesi**.
- **Kurdele başlıklı pencere** (küçük diyalog) ve kapatma düğmesi.
- **Gösterge çubuğu** (ikon + çubuk + yüzde) ve **ayar çubuğu** (− ve +).
- **Küçük rozet** (bildirim sayısı), **ipucu balonu**, **bildirim kutusu** (toast), **sayfa çevirme okları ve sayacı**, **ikon + sayı satırı** (maliyet ve envanter için).
- **Kart** (bina kartı: ikon yuvası + ad + maliyet satırı; seçili ve devre dışı durumları).

### B. İkon seti (`src/ui/icon-set.ts`, yeni dosya)

Emojilerin yerine **çizilmiş SVG ikonlar**. Aşağıdaki "İkon şartnamesi"ne uy. Kapsam:

| Grup | Sayı | Kimlikler |
|---|---|---|
| Gıda | 10 | `wheat bread vegetable fruit meat fish smoked milk eggs cheese` (`src/data/resources.ts` `FoodId`) |
| Malzeme | 20 | `logs firewood stone flour iron_ore coal iron hide leather tools clothes beer herbs barley wool cloth lumber clay bricks silver` (`MaterialId`; `silver` altın değil gümüş sikke) |
| HUD | 4 | `pop food firewood mood` (nüfus, gıda, yakacak, mutluluk) |
| İnşa kategorileri | 7 | `housing food materials crafts storage services roads` |
| Emirler | 3 | `gather` (balta), `clear` (süpürge/tırpan), `remove` (çarpı) |
| Binalar | 45 | `src/data/buildings.ts` `BuildingType` ile aynı kimlikler (`town_square tent house gatherer_hut hunter_cabin fishing_dock field woodcutter_camp firewood_splitter quarry granary small_granary mill bakery forester_lodge iron_mine smelter charcoal_kiln blacksmith tannery tailor stockpile storehouse well healer_hut chapel cemetery brewery tavern trading_post builder_hut market school pasture orchard clay_pit sawmill brick_kiln stone_house weaver smokehouse cheesery church monastery bathhouse`; hepsini dosyadan kontrol et, eksik kalmasın) |

Mevcut `src/ui/icons.ts` içindeki tek renkli arayüz ikonlarını (`pop`, `play`, `rotL`, `close`, `plus`…) aynı dosyada, aynı kimliklerle **yeniden çiz**: `currentColor` kullanan, kalın ve yuvarlak uçlu, madalyonların içinde güzel duran bir set olsun (kalem, çekiç, ev, grafik, taç, çan, menü, terazi, kitap…). `icons.ts`'teki `svgIcon()` imzasını bozma.

`icon-set.ts` şunları dışa aktarsın:

```ts
export function resourceIcon(id: ResourceId, className?: string): HTMLElement;
export function buildingIcon(type: BuildingType, className?: string): HTMLElement;
export function categoryIcon(id: BuildCategory | 'roads', className?: string): HTMLElement;
export function orderIcon(id: 'gather' | 'clear' | 'remove', className?: string): HTMLElement;
export function hudIcon(id: 'pop' | 'food' | 'firewood' | 'mood', className?: string): HTMLElement;
/** Maliyet ya da envanter satırı: [ikon sayı] [ikon sayı]… */
export function costRow(items: Partial<Record<MaterialId, number>>): HTMLElement;
```

### C. Oyun içi arayüz (HUD ve köşe düğmeleri)

Dosyalar: `src/ui/hud.ts`, `src/ui/nav-bar.ts`, `src/ui/follow-pill.ts`, ilgili CSS. **Üst çubuk yok.** Kaynak şeridi yerine, yalnızca şu dört bilgi **küçük ve sade** gösterilsin:

1. **Nüfus** 2. **Gıda** 3. **Yakacak** 4. **Mutluluk**

Bunlar tek küçük köşe levhasında (ya da dört küçük rozette; sen seç) durur; en fazla ~30 piksel yüksekliğinde, ikon 18–20 piksel, yazı 13–14 piksel. Gıda 1,5 aydan az kalınca, yakacak 15'in altına inince, mutluluk %40'ın altına düşünce değer **uyarı rengine** döner (mevcut `warn` mantığı çalışmaya devam eder). Dokununca ilgili panel açılır (şu anki davranış).

Mevsim çarkı ve tarih daha da küçülsün (köşede, küçük bir yuvarlak çark; tarih çarkın altında ya da basılınca görünür). Tüccar işareti, kritik uyarı şeridi ve günlük kutusu duruyor, yalnızca küçülüp yeni temaya geçsin. Hız ve kamera düğmeleri (`speedBtn`, döndür, yakınlaştır, sıfırla) madalyon olarak sade bir kümede kalsın.

**Davranışlar aynı kalır.** `HudActions` ve `NavActions` arayüzlerine, kısayol tuşlarına (`PANEL_SHORTCUTS`), öğreticinin `setHint` mantığına, rozet sayısına dokunma.

### D. Ana menü, kayıt ekranı, ayarlar

Dosya: `src/ui/menus.ts` (`MainMenu`, `GameMenu`, `SettingsPanel`, `SavePanel`) + CSS.

- **Ana menü:** arka plan oyunun kendi 3D köy görüntüsü (şu an olduğu gibi, değiştirme). Üstüne, ekranın **sağ kenarında**, dikey, kırmızı kumaş bir pano gibi inen menü: tepesinde **Sürgün başlığı** (kabartma altın harfler, istersen küçük bir amblem; "sürgün" temasına uygun, ör. ufukta küçük bir köye bakan yolcu; kendi tasarımın olsun), altında büyük altın kenarlı menü düğmeleri: Devam et, Yeni oyun, Kayıt yükle, Dosyadan kayıt yükle, Ayarlar. Panonun alt kenarı dişli/çentikli bitsin. Sol taraf boş kalıp 3D köy görünsün.
- **Yeni oyun** adımı (zorluk ve harita boyutu seçimi) aynı panoda, aynı havada.
- **Kayıt yükleme:** açık kitap; her kayıt bir **kart**: solda küçük resim (`save-thumb`; `meta.thumbnail`), ortada ad, tarih ve özet (`saveLine`), sağda yükle ve sil düğmeleri. Kitap yatayda 2 sayfa × 3 kart sığdırsın, fazlası için sayfa çevirme.
- **Oyun menüsü ve ayarlar** aynı kitap/pano dilinde. Ayar çubukları yeni ayar çubuğu bileşeniyle.

### E. İnşa paneli

Dosyalar: `src/ui/build-menu.ts`, `src/ui/panel.ts` (kitap kabuğu), CSS. İnşa menüsü yeni açık kitap olur:

- Soldaki **kırmızı kumaş ayraçlar = kategoriler** (Konut, Gıda, Malzeme, Zanaat, Depo, Hizmet, Yol, Emirler), her birinde kategori ikonu. (Şu an ayraçlar paneller arası geçiş için kullanılıyor; yeni tasarımda paneller arası geçiş yalnızca madalyon düğmelerle olacak. `Panel` tabanındaki `BOOK_TABS` mantığını bu doğrultuda sadeleştir; diğer paneller bu aşamada ayraçsız kalabilir.)
- Seçili kategorinin binaları **kart ızgarası** olarak iki sayfada: kartta bina ikonu (büyükçe), ad, altında maliyet satırı (`costRow`, çizilmiş ikonlar). Yetersiz kaynakta maliyet kırmızı, kilitli binada kilit simgesi ve neden. Mevcut dokunma davranışı (karta dokununca yerleştirme moduna geçer) **aynen kalır**.
- Sayfa çevirme: yatay kaydırma (`scroll-snap`) ya da okla; sayfa sayacı `1/3`. Sade tut.
- **Emirler** sekmesi (topla, temizle, kaldır) kart olarak, `orderIcon` ile.
- Mevcut `BUILDING_ICONS`, `MATERIAL_ICONS`, `TAB_ICONS`, `ORDER_ICONS` emoji tablolarını **silme**: Aşama 1'de dokunmadığın ekranlar (Köy, İşler, Ekonomi, Gelişme, Rehber, Takas, bina kartı) hâlâ onları kullanıyor. Yalnızca İnşa panelinde yeni ikonlara geç.

## İkon şartnamesi

- `viewBox="0 0 48 48"`. 20 piksele küçülünce de, 48'e büyüyünce de net okunmalı; benzer ikonlar (ör. kütük ve yakacak, un ve buğday) silüetle ayırt edilsin.
- Koyu kahve dış çizgi (~`#3b2414`, 2 birim, yuvarlak uç ve köşe), içinde **2–3 ton düz dolgu** (ana, gölge, vurgu). Işık sol üstten: vurgu sol üstte, gölge sağ altta.
- Renkler oyunun 3D dünyasına uysun: ahşap sıcak kahve, taş soğuk gri, saman sarı, demir mavimsi gri, kumaş kırmızı/mavi; doygun neon yok.
- **Gradyan, filtre, maske, `<style>`, `id` yok** (kırk karta aynı anda çizilecek ve `id`ler çakışır; filtreler telefonu yavaşlatır). Yalnızca `path`, `rect`, `circle`, `ellipse`, `polygon`. **İkon başına en çok ~1,5 KB.**
- İçinde **yazı ya da rakam yok.** Her ikon tek bir `<svg>` dizgesi.
- Tek renkli arayüz ikonları (`icons.ts`) hariç, ikonlar kendi renklerini taşır (`currentColor` kullanmaz).
- Bina ikonları, o binanın oyundaki 3D modelinin kısaltılmış, tanınır bir portresi olsun (çatı rengi, baca, yel değirmeni kanatları gibi ayırt edici parçalar). Modellere bakmak için vitrin: `models.html?b=house` (diğer bina adları `src/dev/model-viewer.ts`'te).

## Teknik kurallar

1. **Mantığa dokunma.** Bu görev yalnızca görünüm. `src/sim`, `src/data`, `src/ai`, `src/render`, `src/save` klasörlerine dokunma (ikon dosyası `src/ui`'da). Panel ve menülerin içindeki davranış, olay ve veri akışı aynı kalsın; yalnızca DOM yapısını ve sınıflarını yeni tasarıma uydurabilirsin.
2. **Görünür her metin `t('anahtar')` ile**, yeni metin önce `src/i18n/tr.ts`'e. Metni koda gömme. Yeni metinler Türkçe.
3. **Mobil öncelikli:** dokunma hedefi en az 44×44; her şey tek elle birkaç dokunuşla kullanılmalı.
4. **Performans:** orta segment telefonda 30+ FPS hedefi var ve arayüz WebGL sahnenin üstünde duruyor. `backdrop-filter`, büyük bulanık gölgeler, sürekli çalışan animasyonlar yok. Doku için önce CSS gradyanı ve küçük SVG deseni (data URI) kullan; resim dosyası gerekirse toplam **~30 KB**, `public/ui/` altında. Durum değişimlerinde (`hover`, `active`) kısa geçişler (≤150 ms) yeter.
5. **Aşama 1'de dokunmadığın ekranlar bozulmasın** (Köy, İşler, Ekonomi, Gelişme, Rehber, Takas, bina kartı, karar pencereleri). Ortak CSS değişkenleri değişince renkleri kendiliğinden yenilenir, bu iyi; ama onların düzenini bu aşamada yeniden yazma.
6. `Math.random()` kullanma (süs için bile gerek yok). `tests/architecture.test.ts` ve diğer testler geçmeli.

## Deneme

- Bu dalda bir kez `npm install`, sonra `npm run dev -- --port 5181`.
- **Arayüz vitrini (senden istiyorum):** `ui-kit.html` + `src/dev/ui-kit.ts` yaz (`models.html` gibi yalnızca geliştirme için; Vite üretime yalnızca `index.html`'i aldığı için ayrı bir HTML dosyası yayına girmez, `models.html` de böyle). Sayfada: tüm ikonlar kimlikleriyle ızgarada (20 ve 48 piksel), her düğme durumu, kurdele başlıklı pencere, gösterge ve ayar çubukları, kart durumları, açık kitap kabuğu (içi örnek). Böylece hem sen hem Claude tasarımı bir bakışta görür.
- Oyunda: `http://localhost:5181/` → Dosyadan kayıt yükle → `reports/deneme-koyu-100.surgun` (100 kişilik hazır köy), ya da Yeni oyun → Kolay.
- Tarayıcıda pencereyi **915×412**'ye daralt (geliştirici araçlarında cihaz boyutu) ve yatay ekranı dene. 740×360 ve 1280×720'de de bak.

## Bittiğinde

Kısa bir özet yaz:
- hangi ekran ve bileşenleri yeniden yaptığın, hangi dosyalara dokunduğun;
- verdiğin düzen kararları (özellikle köşe düğmelerinin yerleşimi) ve nedeni;
- ikon sayısı ve ikon başına ortalama boyut;
- `typecheck` ve test sonucu;
- 915×412'de ekran görüntüleri (ana menü, kayıt yükleme, oyun içi HUD, İnşa paneli açık) ve `ui-kit.html` ekran görüntüsü;
- bilinen eksikler ve Claude'dan ya da kullanıcıdan beklediğin kararlar.

## Sonraki aşamalar (bilgi için, şimdi yapma)

- **Aşama 2:** Köy, İşler, Ekonomi, Gelişme panelleri; bina kartı; karar pencereleri (kurdele başlıklı diyalog bileşeniyle). Bu panellerdeki emojiler de çizilmiş ikonlara geçer.
- **Aşama 3:** Rehber, Takas, Ayar ayrıntıları, öğretici, bildirim paneli; kalan emoji metinleri (ör. maliyet metinleri) ve cilalama.
- Olası ek: İnşa kartlarındaki bina resimlerini 3D modellerden üretilmiş küçük resimlerle değiştirmek (Claude yapar).
