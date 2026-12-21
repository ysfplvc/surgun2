import * as THREE from 'three';

// Dört sütun, iki satır. Aynı UV ile renk, yükseklik ve metal/pürüz atlası okunur.
export const FIBRE = { wool: 0, linen: 1, leather: 2, skin: 3, hair: 4, wood: 5, iron: 6, stone: 7 };
const N = 128;

function maps() {
  const canvas = document.createElement('canvas');
  canvas.width = N * 4;
  canvas.height = N * 2;
  const ctx = canvas.getContext('2d')!;
  const albedo = ctx.createImageData(canvas.width, canvas.height);
  const relief = ctx.createImageData(canvas.width, canvas.height);
  let seed = 218;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  }
  for (let k = 0; k < 8; k++) {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = (x + (k % 4) * N + (y + (k >> 2) * N) * canvas.width) * 4;
        const u = x / N,
          v = y / N,
          n = noise();
        const cloud = Math.sin(19 * u + Math.sin(v * 31)) * Math.cos(15 * v + u * 4);
        const edge = Math.min(u, 1 - u, v, 1 - v);
        let tone = 244,
          h = 128,
          rough = 210,
          warm = 0;
        if (k < 2) {
          const f = k ? 126 : 96;
          const thread = Math.sin(f * u) * Math.cos(f * v) + 0.35 * Math.sin(2 * f * u);
          const hem = Math.max(0, (v - 0.84) * 6);
          const seam = Math.abs(edge - 0.058) < 0.01;
          tone += thread * 13 + n * 21 + cloud * 8 - hem * (35 + n * 45) - (seam ? 42 : 0);
          h += thread * 39 + n * 25 + (seam ? 52 : 0);
          rough = 224 + n * 34;
        } else if (k === FIBRE.leather) {
          const wear = Math.max(0, 1 - edge * 9);
          tone = 222 + n * 32 + cloud * 21 + wear * 35;
          rough = 164 + n * 60 + cloud * 42 - wear * 40;
          h += n * 51 + cloud * 9;
        } else if (k === FIBRE.skin) {
          warm = 9 + cloud * 8;
          tone = 251 + n * 8;
          h += n * 6;
          rough = 188 + n * 9;
        } else if (k === FIBRE.wood || k === FIBRE.hair) {
          const grain = Math.cos(u * (k === FIBRE.hair ? 294 : 135) + Math.sin(v * 9 + u * 9) * 4);
          tone = 232 + grain * 19 + n * 19;
          h += grain * 27;
          rough = 189 + n * 30;
        } else {
          h += n * 52;
          tone = 235 + cloud * 13 + n * 28;
          rough = k === FIBRE.iron ? 112 + n * 58 : 212;
        }
        albedo.data.set([tone, tone - warm, tone - 1.6 * warm, 255], i);
        relief.data.set([h, rough, k === FIBRE.iron ? 215 : 0, 255], i);
      }
  }
  function texture(pixels: ImageData) {
    const c = canvas.cloneNode() as HTMLCanvasElement;
    c.getContext('2d')!.putImageData(pixels, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.flipY = false;
    return t;
  }
  const color = texture(albedo);
  color.colorSpace = THREE.SRGBColorSpace;
  return { color, detail: texture(relief) };
}

/** Örnek rengi yalnız kumaşa/saça uygulanır. Atlas iki kalite arasında paylaşılır. */
export function citizenMaterial(detail = true, source?: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.89 });
  if (typeof document !== 'undefined') {
    const atlas = source ? { color: source.map, detail: source.roughnessMap } : maps();
    mat.map = atlas.color;
    mat.roughnessMap = mat.metalnessMap = atlas.detail;
    mat.metalness = 0.72;
    if (detail) {
      mat.bumpMap = atlas.detail;
      mat.bumpScale = 0.00065;
    }
  }
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float aTint;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        THREE.ShaderChunk.color_vertex.replace(
          'vColor.rgb *= instanceColor.rgb;',
          'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);',
        ),
      );
  };
  mat.customProgramCacheKey = () => 'villager-loom';
  return mat;
}

export function footShadow(): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color: 0x261e19, transparent: true, depthWrite: false, opacity: 0.48 });
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.46, '#ffffff76');
    gradient.addColorStop(1, '#ffffff00');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    mat.map = new THREE.CanvasTexture(canvas);
  }
  return mat;
}
