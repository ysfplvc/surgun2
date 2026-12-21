import type { RunResult, Sample } from './run';

/**
 * GDD 17.1 hedef eğrilerinin otomatik denetimi.
 * Her denetim tüm tohumların sonuçlarına bakar ve geçti/kaldı döndürür.
 */

export interface CheckResult {
  name: string;
  target: string;
  actual: string;
  pass: boolean;
}

export function median(xs: number[]): number {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function at(samples: Sample[], year: number): Sample | undefined {
  return samples.find((s) => s.year >= year - 1e-6);
}

function totalDeaths(s: Sample): number {
  return Object.values(s.deaths).reduce((a, b) => a + b, 0);
}

const pct = (x: number) => `%${(x * 100).toFixed(1)}`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export function runChecks(byBot: Record<string, RunResult[]>, years: number): CheckResult[] {
  const results: CheckResult[] = [];
  const reasonable = byBot.reasonable ?? [];

  if (reasonable.length) {
    const extinct = reasonable.filter((r) => r.extinctAtYear !== null).length;
    results.push({
      name: 'Makul oyuncu: köy hayatta kalır',
      target: `${years} yılda hiçbir tohumda yok olmaz`,
      actual: `${reasonable.length - extinct}/${reasonable.length} tohumda hayatta`,
      pass: extinct === 0,
    });

    const growth = reasonable.map((r) => {
      const a = at(r.samples, 10);
      const b = at(r.samples, Math.min(60, years));
      if (!a || !b || a.population <= 0 || b.population <= 0) return NaN;
      return Math.pow(b.population / a.population, 1 / (b.year - a.year)) - 1;
    });
    const g = median(growth);
    // M3: alet ve giysi zincirleri ihtiyacı karşılıyor mu?
    const late = (r: RunResult) => r.samples.filter((s) => s.year >= 3 && s.population > 0);
    const noTools = median(reasonable.map((r) => avg(late(r).map((s) => s.noTools))));
    const noClothes = median(reasonable.map((r) => avg(late(r).map((s) => s.noClothes))));
    // M11 aşama 4: ihtiyaç ithalatla da karşılanabilir; kullanılanın ne kadarı ithal (bilgi için).
    const share = (res: 'tools' | 'clothes', used: (r: RunResult) => number) =>
      median(reasonable.map((r) => (used(r) > 0 ? (r.final.trade?.imported[res] ?? 0) / used(r) : NaN)));
    const toolsImported = share('tools', (r) => r.final.stats.toolsUsed);
    const clothesImported = share('clothes', (r) => r.final.stats.clothesUsed);
    results.push({
      name: 'Makul oyuncu: alet ve giysi (3. yıldan sonra)',
      target: 'aletsiz çalışan ve giysisiz köylü %5 altında (ithal edilen de sayılır)',
      actual: `aletsiz ${pct(noTools)}, giysisiz ${pct(noClothes)} · ithal payı: alet ${pct(toolsImported)}, giysi ${pct(clothesImported)}`,
      pass: noTools < 0.05 && noClothes < 0.05,
    });
    const alive30 = reasonable.filter((r) => (at(r.samples, 30)?.population ?? 0) > 0);
    // Alet ve giysi köyde üretilmiş ya da ithal edilmiş olabilir: kullanılmış olması yeter.
    const chains = alive30.filter((r) => {
      const st = r.final.stats;
      return st.toolsUsed > 12 && st.clothesUsed > 12 && r.samples.some((s) => s.bread > 0);
    }).length;
    results.push({
      name: 'Makul oyuncu: üretim zincirleri çalışır',
      target: '30 yılı gören her köyde alet ve giysi kullanılır (üretilen ya da ithal), ekmek üretilir',
      actual: `${chains}/${alive30.length} köyde`,
      pass: alive30.length > 0 && chains === alive30.length,
    });

    results.push({
      name: 'Makul oyuncu: nüfus artışı (10.–60. yıl)',
      target: 'yıllık %1–4',
      actual: `medyan ${pct(g)}`,
      pass: g >= 0.01 && g <= 0.04,
    });

    const foodMonths = median(
      reasonable.flatMap((r) => r.samples.filter((s) => s.year >= 3).map((s) => s.foodMonths)),
    );
    results.push({
      name: 'Makul oyuncu: gıda stoğu (3. yıldan sonra)',
      target: '6–18 aylık tüketim (0,5–1,5 yıl)',
      actual: `medyan ${foodMonths.toFixed(1)} ay`,
      pass: foodMonths >= 6 && foodMonths <= 18,
    });

    const life = median(reasonable.map((r) => r.adultLifeExpectancy));
    results.push({
      name: 'Makul oyuncu: 16 yaşını görenlerin ortalama ömrü',
      target: '55–68 yıl',
      actual: `medyan ${life.toFixed(1)} yıl`,
      pass: life >= 55 && life <= 68,
    });

    const starvShare = median(
      reasonable.map((r) => {
        const last = r.samples[r.samples.length - 1]!;
        const total = totalDeaths(last);
        return total > 0 ? (last.deaths.starvation + last.deaths.cold) / total : 0;
      }),
    );
    results.push({
      name: 'Makul oyuncu: açlık + soğuk ölümleri',
      target: 'tüm ölümlerin %5\'inden az',
      actual: `medyan ${pct(starvShare)}`,
      pass: starvShare < 0.05,
    });

    const infant = median(
      reasonable.map((r) => {
        const last = r.samples[r.samples.length - 1]!;
        return last.births > 0 ? (last.deaths.infant + last.deaths.childbirth) / last.births : 0;
      }),
    );
    results.push({
      name: 'Makul oyuncu: bebek ve doğum ölümleri / doğum',
      target: '%10–25 (tarihe yakın ama acımasız değil)',
      actual: `medyan ${pct(infant)}`,
      pass: infant >= 0.1 && infant <= 0.25,
    });

    // M5: mutluluk sistemi oyunda bir şey ifade etmeli ama makul oyunda köyü dağıtmamalı.
    const mood = median(reasonable.flatMap((r) => r.samples.filter((s) => s.year >= 5 && s.population > 0).map((s) => s.happiness)));
    results.push({
      name: 'Makul oyuncu: mutluluk (5. yıldan sonra)',
      target: 'medyan %50–85',
      actual: `medyan %${mood.toFixed(1)}`,
      pass: mood >= 50 && mood <= 85,
    });

    const diseaseShare = median(
      reasonable.map((r) => {
        const last = r.samples[r.samples.length - 1]!;
        const total = totalDeaths(last);
        return total > 0 ? last.deaths.disease / total : 0;
      }),
    );
    // M6: ilerleme. 20 saatlik bir oyunda hedef kalmalı: köy erken, kasaba orta oyunda.
    if (years >= 50) {
      const onTime = reasonable.filter((r) => (at(r.samples, 15)?.tier ?? 0) >= 1 && (at(r.samples, 50)?.tier ?? 0) >= 2).length;
      results.push({
        name: 'Makul oyuncu: kademe ilerlemesi',
        target: '15. yılda köy, 50. yılda kasaba (tohumların çoğunda)',
        actual: `${onTime}/${reasonable.length} tohumda`,
        pass: onTime >= Math.ceil(reasonable.length * 0.75),
      });
    }
    const lordShare = median(
      reasonable.map((r) => {
        const last = r.samples[r.samples.length - 1]!;
        const total = last.requestsDone + last.requestsFailed;
        return total > 0 ? last.requestsDone / total : 1;
      }),
    );
    results.push({
      name: 'Makul oyuncu: lord istekleri',
      target: "en az %70'i yerine getirilir",
      actual: `medyan ${pct(lordShare)}`,
      pass: lordShare >= 0.7,
    });

    // M11 aşama 4: ticaret (köy kendine yetmek zorunda değil; takas oyunun parçası).
    const trades = median(reasonable.map((r) => r.final.stats.trades));
    const volume = median(reasonable.map((r) => r.final.trade?.volume ?? 0));
    results.push({
      name: 'Makul oyuncu: ticaret',
      target: 'köy tüccarla düzenli takas yapar (oyun boyunca en az 20 takas)',
      actual: `medyan ${trades} takas, toplam değer ${Math.round(volume)}`,
      pass: trades >= 20,
    });

    results.push({
      name: 'Makul oyuncu: salgın ölümleri',
      target: "tüm ölümlerin %10'undan az",
      actual: `medyan ${pct(diseaseShare)}`,
      pass: diseaseShare < 0.1,
    });
  }

  const passive = byBot.passive ?? [];
  if (passive.length) {
    const declined = passive.filter((r) => {
      const s = at(r.samples, 30);
      return !s || s.population < r.samples[0]!.population;
    }).length;
    results.push({
      name: 'Pasif oyuncu: köy geriler',
      target: '30. yılda nüfus başlangıcın altında',
      actual: `${declined}/${passive.length} tohumda geriledi`,
      pass: declined === passive.length,
    });
  }

  const neglect = byBot.foodNeglect ?? [];
  if (neglect.length) {
    const starved = neglect.filter((r) => r.samples[r.samples.length - 1]!.deaths.starvation > 0).length;
    results.push({
      name: 'Gıda ihmalcisi: açlık yaşanır',
      target: 'tohumların çoğunda açlıktan ölüm görülür',
      actual: `${starved}/${neglect.length} tohumda`,
      pass: starved >= Math.ceil(neglect.length / 2),
    });
  }

  return results;
}
