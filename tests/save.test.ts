import { describe, expect, it } from 'vitest';
import { deserialize, serialize } from '../src/save/serialize';
import { SAVE_VERSION } from '../src/save/version';
import { nextFloat } from '../src/sim/rng';
import { createInitialState, runTicks } from '../src/sim/simulation';

describe('kayıt sistemi', () => {
  it('kaydedilip yüklenen durum aynı şekilde devam eder', () => {
    const original = createInitialState(2024);
    runTicks(original, 12_345);
    const loaded = deserialize(serialize(original));
    expect(loaded).toEqual(original);

    runTicks(original, 1000);
    runTicks(loaded, 1000);
    expect(loaded).toEqual(original);
    expect(nextFloat(loaded.rng)).toBe(nextFloat(original.rng));
  });

  it('Sürgün kaydı olmayan dosyayı reddeder', () => {
    expect(() => deserialize('{"merhaba":1}')).toThrow('Sürgün kaydı değil');
  });

  it('daha yeni sürümün kaydını reddeder', () => {
    const json = JSON.stringify({
      format: 'surgun-save',
      saveVersion: SAVE_VERSION + 1,
      savedAt: '',
      state: {},
    });
    expect(() => deserialize(json)).toThrow('daha yeni');
  });
});
