import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Mimari kuralların otomatik bekçisi (CLAUDE.md'deki kurallar).
 */

function listTs(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return listTs(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

const simFiles = [...listTs('src/sim'), ...listTs('src/data'), ...listTs('src/ai')];

/** Yorumları çıkarır; kurallar yalnızca çalışan kodda aranır. */
function code(file: string): string {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

describe('mimari kurallar', () => {
  it.each(simFiles)('%s tarayıcıya / Three.js\'e / arayüze bağımlı değil', (file) => {
    const src = code(file);
    expect(src).not.toMatch(/from ['"]three['"]/);
    expect(src).not.toMatch(/from ['"]\.\.\/(render|ui)\//);
    expect(src).not.toMatch(/\b(document|window|localStorage|requestAnimationFrame)\./);
  });

  it.each(simFiles)('%s Math.random kullanmıyor (deterministik rastgelelik)', (file) => {
    expect(code(file)).not.toMatch(/Math\.random\s*\(/);
  });
});
