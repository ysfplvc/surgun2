import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** public/ altındaki tüm dosyalar (göreli yol, / ayraçlı). */
function publicFiles(dir = 'public'): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...publicFiles(full));
    else out.push(relative('public', full).split('\\').join('/'));
  }
  return out;
}

/**
 * Çevrimdışı oyun için service worker (M8). Ek paket kullanmadan: derlenen dosyaların
 * listesi ve içerik özetinden bir sürüm, pwa/sw.js şablonuna yazılıp dist/sw.js olur.
 */
function serviceWorker(): Plugin {
  return {
    name: 'surgun-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files = ['./', ...publicFiles()];
      for (const [name, chunk] of Object.entries(bundle)) {
        if (name.endsWith('.map')) continue;
        files.push(name);
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : typeof chunk.source === 'string' ? chunk.source : Buffer.from(chunk.source));
      }
      for (const f of publicFiles()) hash.update(readFileSync(join('public', f)));
      const template = readFileSync('pwa/sw.js', 'utf8');
      hash.update(template);
      const source = template
        .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('= __FILES__;', `= ${JSON.stringify(files)};`);
      if (source.includes('__')) this.error('sw.js şablonunda doldurulmamış yer tutucu kaldı.');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Göreli yollar: oyun GitHub Pages gibi bir alt klasörde de çalışsın.
  base: './',
  plugins: [serviceWorker()],
  build: {
    // Three.js ayrı parçada (~550 KB, gzip ~140 KB): oyun kodu değişince tarayıcı onu yeniden indirmez.
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true, // Aynı ağdaki telefondan test edebilmek için.
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Simülasyon testleri yavaş makinede (GitHub Actions) 5 sn varsayılanını aşabiliyor.
    testTimeout: 60_000,
    environment: 'node',
  },
});
