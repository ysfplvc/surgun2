/**
 * Yaşayan köylü sayıları (M9, GDD 7.7). Süreler tick cinsindendir (1 gün = 20 tick,
 * 1x hızda 1 tick = 0,1 gerçek saniye).
 *
 * Köylünün nereye gittiği, ne taşıdığı ve orada ne kadar kaldığı simülasyondadır. Aşama 3'ten
 * beri iş başında geçen zaman emektir: bu sayılar hem hareketin temposunu hem üretimi belirler.
 */

/** Düz arazide yürüme hızı (karo / tick). Yol karolarında ROAD_SPEED katı. */
export const WALK_TILES_PER_TICK = 0.18;
/** Yük taşırken yürüme hızı (karo / tick). */
export const CARRY_TILES_PER_TICK = 0.15;

/** Bir kalış süresi: taban + [0, rastgele) tick. */
export interface StayRange {
  base: number;
  random: number;
}

export const STAY = {
  /** İş başında bir vardiya (ağaç kesme, tarla, atölye). */
  work: { base: 80, random: 60 },
  /** Avda bekleme (işten uzun). */
  hunt: { base: 80, random: 60 },
  /** Balık tutma. */
  fish: { base: 80, random: 60 },
  /** Depoda yük boşaltma / alma. */
  store: { base: 11, random: 3 },
  /** Kuyuda ya da nehirde su doldurma. */
  water: { base: 15, random: 0 },
  /** Şantiyede çalışma. */
  site: { base: 60, random: 60 },
  /** İş arasında evde dinlenme. */
  rest: { base: 40, random: 40 },
  /** Ev işinden sonra evde. */
  homeAfterChore: { base: 30, random: 30 },
  /** Yaşlı ve hastaların evde uzun kalışı. */
  homeLong: { base: 100, random: 60 },
  /** Meydanda sohbet. */
  square: { base: 20, random: 30 },
  /** Çocuk oyunu. */
  play: { base: 10, random: 30 },
  /** Kapı önünde oyalanma. */
  idle: { base: 30, random: 30 },
  /** Okulda bir ders günü (M11). */
  school: { base: 120, random: 40 },
  /** Hastanın şifacı kulübesinde muayenesi. */
  healer: { base: 15, random: 10 },
  /** İş binasına uğrama (alet bırakma). */
  drop: { base: 5, random: 0 },
} as const satisfies Record<string, StayRange>;

/** Hedefe yol yoksa köylü en çok bu kadar bekleyip yeni iş seçer (tick). */
export const UNREACHABLE_STAY = 15;

/** Boştaki işçi, biriken yığın varken de kaç turdan birinde ev işine gider (hep taşımasın). */
export const LABORER_REST_EVERY = 8;
/** Ev işlerinde suya gitme / erzak alma olasılık eşikleri (kalanı meydan ya da yakacak). */
export const CHORE_WATER = 0.4;
export const CHORE_FOOD = 0.75;
/** Kuyu yoksa nehre en fazla bu kadar karo uzaklıktaysa nehirden su taşınır. */
export const RIVER_WATER_RANGE = 14;
/** Her iş binası için önceden seçilen çalışma noktası sayısı (yol maliyeti önbelleği için az ve sabit). */
export const WORK_SPOTS = 6;

// ---------- Aşama 2: şantiyeye malzeme taşıma ----------

/** Bir seferde taşınan şantiye malzemesi (birim). Bir "yük" soyut bir miktardır. */
export const CARRY_LOAD = 20;
/** Şantiyede yükü bırakma süresi (daha malzeme gerekiyorsa hemen yeni sefere çıkar). */
export const UNLOAD_STAY = { base: 8, random: 4 } as const satisfies StayRange;
/** Taşıyıcıların aynı anda malzeme götürdüğü en fazla şantiye (en eskiler önce). */
export const SITES_IN_PARALLEL = 3;

// ---------- Aşama 3: üretim, depo envanterleri, şantiyede bulunma ----------

/**
 * İş yerinde bulunma oranı → emek. Bir işçi zamanının bu kadarını iş başında geçirirse
 * tam verimle (1 işçi-günü) çalışmış sayılır. Eski yürüme formülünün ortalamasına göre
 * ayarlandı: yolu kısa, deposu yakın işçi daha çok iş başında kalır, daha çok üretir.
 */
export const PRESENCE_FULL = 0.3;
/**
 * Ürün taşımayan işçiler (hizmet, tarla, mera, ormancı) için aynı eşik. Yolları kısa olduğu için
 * daha çok iş başındadırlar; emek yine tam verimle sınırlıdır, düşük eşik yalnızca vardiya
 * arası boşlukların ortalamayı aşağı çekmesini önler.
 */
export const STEADY_PRESENCE_FULL = 0.22;
/**
 * Binanın emeği günlük bulunmanın kayan ortalamasıdır (vardiyalar birkaç gün sürer;
 * hizmetler gün gün açılıp kapanmasın). 0,1 ≈ son 10 günün ağırlığı: emek tam verimle
 * sınırlı olduğu için ortalama yavaş olmalı ki vardiya içindeki sıçramalar boşa kesilmesin.
 */
export const DUTY_SMOOTHING = 0.1;
/** Şantiyede bulunma oranı → inşaat emeği (taşıyıcıların yürüyüşü de işin parçası). */
export const SITE_PRESENCE_FULL = 0.35;
/** Üretilen ürün bir seferde: gıda (çuval, sepet) ve mal (kütük, taş, el işi). */
export const CARRY_LOAD_FOOD = 80;
export const CARRY_LOAD_GOODS = 30;
/** İş yerindeki ürün yığını en fazla bu kadar yük olur; dolunca üretim durur. */
export const PILE_LOADS = 2;
/** Yığın bu kadar yükü aşınca işçi vardiyadan önce de taşır (en fazla bu kadar sefer). */
export const MAX_CARRY_TRIPS = 3;
/** Atölye, girdisi bu kadar günlük ihtiyacın altına inince depodan girdi getirir. */
export const INPUT_DAYS = 10;
/** İşçi ürünü ancak yük bu kadar dolacaksa depoya götürür... */
export const HAUL_FILL = 0.75;
/** ...ya da bu kadar vardiyanın ürünü birikmişse (az üreten atölye). */
export const HAUL_SHIFTS = 3;
/** Boştaki köylü, şantiye yoksa en az bu kadar yük biriken yığınları depoya taşır. */
export const LABORER_PILE_LOAD = 0.3;

// ---------- Aşama 4: hane kilerleri ve acil ihtiyaçlar ----------

/** Ev halkı kileri bu kadar günlük yiyecek ve yakacakla doldurur (en az bir dolu yük). */
export const PANTRY_DAYS = 30;
/** Olağan kiler seferi ancak eksik bir yükün bu kadarını bulunca çıkar (az ve dolu sefer). */
export const PANTRY_TRIP_FILL = 0.6;
/** Acil sefer için köyde en az bu kadar yük bulunmalı (yoksa kiler boş kalır, aile depodan yer). */
export const PANTRY_MIN_TRIP = 0.25;
/**
 * Kiler bu kadar günlüğün altına inerse aileden biri işini bırakıp depoya koşar (acil görev).
 * Olağan doldurma ev işi yapanlarla ve dinlenmeye giderken depoya uğrayan işçilerle olur.
 */
export const PANTRY_URGENT_DAYS = 4;
/**
 * Kiler boşsa aile eksiği köy deposundan aceleyle karşılar: bu kadarını (1 = tamamı). Bedeli
 * "Kiler boş" mutsuzluğudur. 0,8 denendi: depo doluyken bile açlık ölümleri çıktı (denetim %6,5).
 */
export const PANTRY_FALLBACK = 1;

// ---------- Aşama 5: hasat ve sürü ürünü taşınır ----------

/** Küçük tarlalar için asgari depolama. Büyük tarlalarda en az bir tam hasat sığar. */
export const FIELD_PILE_LOADS = 4;

// ---------- M10 aşama 1: enerji (GDD 7.8) ----------

/**
 * Enerji 0–100. Dinlenme ihtiyaca bağlıdır: çalışırken, yürürken ve yük taşırken düşer,
 * evde dinlenirken dolar. Sayılar eski "dört turdan birinde dinlen" kuralının ortalama
 * dinlenme payına göre ayarlandı (vardiya ~110, tur ~150 tick; dinlenme ~60 tick).
 */
export const ENERGY = {
  max: 100,
  /** Bunun altına inen köylü elindeki iş zincirini bitirince eve dinlenmeye gider (zincir 30–40 harcar). */
  restBelow: 45,
  /** Bunun altında elinde yük yoksa iş zincirinin kalanını bırakıp eve gider. */
  exhausted: 10,
  /** Evde bu kadar dolunca işe döner. */
  wakeAt: 90,
  /** Tick başına düşüş: iş başında, yük taşırken, boş yürürken, beklerken. */
  work: 0.06,
  carry: 0.09,
  walk: 0.045,
  idle: 0.03,
  /**
   * Evde tick başına dolum (ahşap evde, kiler dolu, hizmetsiz). M11'de 0,35 denendi (dinlenme
   * ~%5 → ~%14) ama iş başında geçen zaman ~%25 düşüp köyler çöktü; kullanıcı kararına kadar 1,1.
   */
  regen: 1.1,
  /** Bu enerjinin altında verim düşer: 0'da bu kadarına iner. */
  tiredBelow: 15,
  tiredEfficiency: 0.8,
} as const;

/** Düşüşü hızlandıranlar (çarpan). */
export const ENERGY_DRAIN = {
  /** Kışın giysisi olmayan. */
  coldNoClothes: 1.25,
  /** Aç (beslenme açlık eşiğinin altında). */
  hungry: 1.2,
  /** Hasta. */
  ill: 1.2,
  /** Yaşlı (AGE_ELDER ve üstü). */
  elder: 1.1,
} as const;

/** Dinlenmeyi hızlandıranlar (çarpan). Evsiz (kamp) dinlenmesi `homeless`. */
export const ENERGY_REST = {
  home: { tent: 0.8, house: 1, stone_house: 1.2 } as Partial<Record<string, number>>,
  homeless: 0.6,
  /** Kiler dün yetmediyse (depodan karşılandıysa). */
  emptyPantry: 0.85,
  /** Meyhane ve hamam yarıçapındaki evler. */
  tavern: 1.15,
  bathhouse: 1.15,
} as const;

// ---------- M10 aşama 1: pazar tezgâhı ve alışveriş (GDD 7.8) ----------

/**
 * Pazar tezgâhının hedef stoğu. Pazarcı depodan getirip tezgâhı bu kadar doldurur;
 * yarıçapındaki aileler kilerini ve eşyalarını önce tezgâhtan alır, tezgâh boşsa depodan.
 * Gıda hedefi her gıda grubu için ayrıdır (pazar çeşit getirir).
 */
export const MARKET_STALL = { foodPerGroup: 14, firewood: 18, clothes: 5, tools: 5 } as const;
/** Pazarcı bir vardiyada en fazla kaç tezgâh seferi yapar. */
export const MARKET_TRIPS = 2;
/** Eşya alışverişinde bir seferde alınan en çok parça (hanenin eksiği kadar). */
export const SHOP_MAX_ITEMS = 6;
/**
 * İhtiyaçlar sıfırı beklemez (kullanıcı kararı, 2026-12-11): giysi ya da aletin ömrünün bu
 * kadarı kalınca yenilenir; önce evdeki yedekten, yoksa pazardan ya da depodan.
 */
export const SHOP_RENEW_FRACTION = 0.05;
/**
 * Ev yedeği: hane evinde kişi başına bir giysi, çalışan başına bir alet tutar (evde eskimez).
 * Eksik en az bu kadar parça olunca (ya da hedef daha küçükse hepsi) eve getirilir; bu sefer
 * dinlenmeye giderken ya da boşta yapılır.
 */
export const HOME_ITEM_TRIP_MIN = 2;

// ---------- M10 aşama 4: patikalar, engeller, el arabası ----------

/**
 * Patika (GDD 7.8): sık yürünen çimen toprak patikaya döner. İz aylık hesaplanır:
 * iz = iz·decay + o ay karodan geçen yürüyüş sayısı. İz `on`u aşınca patika olur,
 * `off`un altına inince çimene döner (birkaç ay kullanılmayan patika kaybolur).
 * `min` altındaki izler kayıttan silinir (seyrek tutulur).
 */
export const PATH_WEAR = { on: 100, off: 30, decay: 0.6, min: 3 } as const;
/** Patikada yürüme hızı katı (iki karo da patika ya da yol olmalı). Yol ROAD_SPEED (1,3). */
export const PATH_SPEED = 1.12;
/** Bu kadar karodan kısa yürüyüşler iz bırakmaz (kapı önü, ev içi). */
export const PATH_MIN_TRIP = 3;

/**
 * Yol bulmada engeller: ağaç ve çalı karosuna girmenin maliyet katı. Bina karoları ve
 * kayalık zaten yürünmez.
 *  - `view`: ekrandaki yol; köylü açık yer varsa ağaç ve çalıların arasından değil
 *    etrafından dolaşır (görüntü yolu simülasyonun verdiği süreye sığdırır).
 *  - `sim`: yürüme süresi; ağaçlar arasında biraz yavaş. Güçlü engel ormanda çalışan
 *    oduncu, avcı ve toplayıcıyı çok yavaşlatıp köyü zayıflatıyordu (2026-12 denge koşusu).
 * Tam engel değildir: ormanın içi ulaşılabilir kalır.
 */
export const OBSTACLE_COST = {
  // Ekranda köylü ağaç ve çalının arasından değil etrafından dolaşır; üstünden yürünebilen
  // binaların (tarla, mera, mezarlık, stok alanı, pazar…) içinden yalnızca oraya gidiyorsa geçer.
  // cluster: ormanın içinde ağaç maliyeti komşu ağaç sayısıyla artar (8 komşuda × (1 + cluster)).
  view: { tree: 6, bush: 4, building: 25, cluster: 2.5 },
  sim: { tree: 1.15, bush: 1.1, building: 1, cluster: 0 },
} as const;

/**
 * El arabası (kullanıcı kararı: baştan herkeste). Taşıyıcılar (boştaki işçiler) ve
 * inşaatçılar bir seferde `load` kat yük taşır. Yolda yük yavaşlaması `roadRelief`
 * oranında kalkar (1 = yolda yüklü de yüksüz kadar hızlı).
 */
export const WHEELBARROW = { load: 1.5, roadRelief: 1 } as const;

// ---------- M11 aşama 2: depocular ----------

/**
 * Depocu (depo binalarının işçisi). İlk görevi yarıçapındaki atölyelere girdi getirmek,
 * ikincisi ürün yığınlarını depoya taşımaktır. Yakınında depocusu olan üretici malı yalnızca
 * girdisi bitmek üzereyken (`producerInputDays` günden az) ya da yığını dolmak üzereyken
 * (`producerPileShare` doluluk) kendisi taşır.
 */
export const HAULER = {
  /** Depocunun hizmet yarıçapı (depo merkezinden karo; daire). Eski eşkenar dörtgenle (24) aynı alan. */
  radius: 19,
  /** Depocunun alacağı en küçük yığın (yük oranı); işçisi olmayan binada her miktar. */
  minPile: 0.5,
  /** Yapacak iş yoksa depoda bekleme (tick). */
  wait: { base: 20, random: 20 },
  /** Depocusu olan üretici girdiyi ancak bu kadar günlük girdisi kalmışsa kendisi getirir. */
  producerInputDays: 1,
  /** Depocusu olan üretici yığını ancak kapasitesinin bu oranı dolunca kendisi taşır. */
  producerPileShare: 0.75,
} as const;

// ---------- M11 aşama 3: yerleşim ----------

/**
 * Ev–iş mesafesi (GDD 22.1). Atama ve taşınma bina merkezleri arası Manhattan karo uzaklığına bakar.
 * Ay başında iki işçi işlerini değiştirince toplam yol en az `swapMin` karo kısalıyorsa değişirler.
 * Bir hane, oturduğu evden küçük olmayan boş bir eve taşınınca çalışanlarının toplam yolu
 * en az `moveMin` karo kısalıyorsa taşınır. Boş işçi seçilirken verim de sayılır: tam verimden
 * her %10 eksik `efficiencyWeight`/10 karo uzaklık gibi tartılır (genç ya da aletsiz işçi uzaktaki
 * usta işçiden ancak bu kadar yakınsa önce gelir).
 */
export const COMMUTE = { swapMin: 4, moveMin: 10, efficiencyWeight: 40 } as const;
