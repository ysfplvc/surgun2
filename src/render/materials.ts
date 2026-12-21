import * as THREE from 'three';
import { tileHash } from './coords';

// Hücre numarası birleştirmede köşeye yazılır. 0 düz renkli küçük aksesuarlar için.
export const SURFACE = { plain: 0, wood: 1, stone: 2, plaster: 3, tile: 4, shingle: 5, thatch: 6, canvas: 7, field: 8 };
type Pattern = 'fur'|'fleece'|'feather'|keyof typeof SURFACE | 'earth' | 'snow' | 'rock' | 'bark' | 'foliage';
interface Maps { albedo: THREE.CanvasTexture; relief: THREE.CanvasTexture }
const cache = new Map<Pattern | 'atlas', Maps>();
const TAU = Math.PI * 2;

// Dikişsiz değer gürültüsü. Her iki eksende tam birim aralıkla tekrarlar.
function noise(u: number, v: number, nx: number, ny = nx): number {
  const x = (u - Math.floor(u)) * nx, y = (v - Math.floor(v)) * ny;
  const i = Math.floor(x), j = Math.floor(y);
  const a = (i + 1) % nx, b = (j + 1) % ny;
  const fx = x - i, fy = y - j;
  const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(tileHash(i, j, nx), tileHash(a, j, nx), tx),
    THREE.MathUtils.lerp(tileHash(i, b, nx), tileHash(a, b, nx), tx), ty,
  ) - 0.5;
}

/** Yükseklik 0 etrafında. Geniş lekeler, orta ölçekli lifler ve ince tane ayrı frekanslarda. */
function pattern(kind: Pattern, u: number, v: number, grain: number): number {
  const cloud = noise(u, v, 5);
  const grit = noise(u, v, 28) * 0.32 + grain * 0.22;
  switch (kind) {
    case 'wood':
    case 'bark': {
      if (kind === 'bark') [u, v] = [v, u];
      const bend = v + 0.065 * noise(u, v, 3, 6) + 0.008 * Math.sin(u * TAU * 2);
      const rings = Math.sin(TAU * (bend * 16 + noise(u, bend, 2, 12)));
      return noise(u, bend, 4, 42) * 0.55 + rings * 0.105 + grain * 0.12 + cloud * 0.18;
    }
    case 'fur': return cloud*.23+noise(u+cloud*.034,v,62,7)*.94+grain*.18;
    case 'fleece': return .52*cloud+.46*noise(u,v,14)+.32*Math.sin(TAU*(noise(u,v,24)+.22*cloud))+grain*.12;
    case 'feather': return .21*cloud+noise(u,v,7,36)*.45+.17*Math.sin(TAU*(v*21+Math.abs(u-.5)*10+cloud*.4));
    case 'earth': return cloud * 0.46 + grit + noise(u, v, 12) * 0.37 + grain * 0.10;
    case 'rock':
    case 'stone': {
      const vein = Math.abs(noise(u + cloud * 0.1, v, 6, 10));
      return cloud * 0.49 + grit + noise(u, v, 12) * 0.28 - 0.18 * Math.max(0, 1 - vein * 17);
    }
    case 'plaster': return cloud * 0.32 + grit * 0.8 + noise(u, v, 11) * 0.19;
    case 'tile':
    case 'shingle': {
      const row = v * 5 + noise(u, v, 12) * 0.08;
      const col = u * 7 + Math.floor(row) * 0.4 + cloud * 0.11;
      const lap = row - Math.floor(row);
      const joint = Math.min(lap, (1 - lap) * 2, Math.abs(col - Math.round(col)) * 1.6);
      const face = kind === 'tile' ? Math.cos(TAU * col) * -0.13 : noise(u, v, 50, 7) * 0.29;
      return face + lap * 0.24 - 0.12 - 0.42 * Math.max(0, 1 - joint * 10) + grit * 0.48;
    }
    case 'thatch': return noise(u + cloud * 0.032, v, 60, 5) * 0.8 + grit * 0.55 + cloud * 0.24;
    case 'canvas': return (Math.sin(TAU * 44 * u) + Math.sin(TAU * 44 * v)) * 0.075
      + noise(u, v, 9, 2) * 0.4 + grit * 0.45;
    case 'field': return -0.17 * Math.cos(TAU * (v * 4 + 0.135 * cloud)) + grit * 1.05 + cloud * 0.39;
    case 'snow': {
      const drift = v + cloud * 0.047 + noise(u, v, 2) * 0.11;
      return 0.13 * Math.sin(TAU * (drift * 7 + u * 2)) + noise(u, drift, 5, 36) * 0.3
        + cloud * 0.4 + noise(u, v, 78) * 0.2 + grain * 0.13;
    }
    case 'foliage': return cloud * 0.37 + noise(u, v, 13) * 0.53 + grit * 0.84;
    default: return 0;
  }
}

/** Paylaşılan sRGB renk + doğrusal yükseklik (R) ve pürüzlülük (G). Yalnız kurulumda üretilir. */
export function surfaceMaps(kind: Pattern | 'atlas'): Maps {
  const cached = cache.get(kind);
  if (cached) return cached;
  const atlas = kind === 'atlas';
  const size = atlas ? 3 * 160 : kind === 'snow' ? 256 : 128;
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return canvas.getContext('2d')!;
  };
  const color = make(), data = make();
  const rgb = color.createImageData(size, size), rg = data.createImageData(size, size);
  for (const name of atlas ? Object.keys(SURFACE) as (keyof typeof SURFACE)[] : [kind]) {
    const cell = atlas ? SURFACE[name as keyof typeof SURFACE] : 0;
    const span = atlas ? 128 : size;
    // 16 piksellik taşma payı: mip seviyelerinde komşu malzemenin rengi sızmaz.
    const pad = atlas ? 16 : 0;
    const x0 = (cell % 3) * 160 + pad, y0 = Math.floor(cell / 3) * 160 + pad;
    for (let y = -pad; y < span + pad; y++) for (let x = -pad; x < span + pad; x++) {
      const grain = tileHash((x + span) % span, (y + span) % span, 83) - 0.5;
      const h = pattern(name, x / span, y / span, grain);
      const p = ((y0 + y) * size + x0 + x) * 4;
      const value = 224 + h * (name === 'snow' ? 58 : name === 'foliage' ? 105 : 85);
      rgb.data[p] = value + h * 5;
      rgb.data[p + 1] = value;
      rgb.data[p + 2] = value - h * 7;
      rgb.data[p + 3] = rg.data[p + 3] = 255;
      rg.data[p] = 128 + h * 213;
      rg.data[p + 1] = (name === 'tile' ? 163 : name === 'snow' ? 206 : 221) - h * 58 - grain * 14;
    }
  }
  color.putImageData(rgb, 0, 0);
  data.putImageData(rg, 0, 0);
  const maps = { albedo: new THREE.CanvasTexture(color.canvas), relief: new THREE.CanvasTexture(data.canvas) };
  maps.albedo.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [maps.albedo, maps.relief]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.flipY = false;
  }
  cache.set(kind, maps);
  return maps;
}

/** Tüm malzemelerin ortak zamanlı değerleri. Renderer her karede günceller. */
export const shared = {
  time: { value: 0 },
  /** 0 = kar yok, 1 = tam kar örtüsü. */
  snow: { value: 0 },
  /** Rüzgâr şiddeti (0..1,5). */
  wind: { value: 1 },
  relief: { value: true },
  waterDetail: { value: true },
};

export const SNOW_COLOR = new THREE.Color(0xeef2f7);

export interface MaterialOptions {
  blade?:boolean;
  snow?: boolean;
  /** Rüzgârda sallanma: genlik (yükseklik başına) ve kökün yüksekliği. */
  wind?: { amp: number; base: number; speed?: number };
  vertexColors?: boolean;
  transparent?: boolean;
  opacity?: number;
  emissive?: number;
  /** Kar yalnızca `aSnow` köşe değeri 1 olan parçalara yağar (birleştirilmiş bina modeli). */
  snowMask?: boolean;
  /** Kar miktarı zemindeki lekeli karın ortalamasını izler (harita dışı tepeler). */
  groundSnow?: boolean;
  /** Dalların sarkan uçlarında kar örtüsü seyrelir. */
  canopy?: boolean;
}

const patched = new WeakSet<THREE.Material>();

/** Ortak malzemelere kar ve rüzgâr eklentilerini ekler. */
export function patchMaterial(mat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial, opts: MaterialOptions): void {
  if (!opts.snow && !opts.wind) return;
  const mask = !!opts.snowMask;
  if (patched.has(mat)) return;
  patched.add(mat);
  const wind = opts.wind;
  const snowTex = opts.snow && typeof document !== 'undefined' ? surfaceMaps('snow').relief : null;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.time;
    shader.uniforms.uSnow = shared.snow;
    shader.uniforms.uWind = shared.wind;
    shader.uniforms.uRelief = shared.relief;
    shader.uniforms.uSnowGrain = { value: snowTex };
    const varyings = 'varying vec3 vSnowPos; varying float vSnowUp; ' + (mask ? 'varying float vSurface;' : '');
    let vs = 'uniform float uTime; uniform float uWind; ' + varyings +
      (mask ? 'attribute float aSnow; attribute float aSurface;' : '') + '\n' + shader.vertexShader;
    if (opts.snow) {
      vs = vs.replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        // Three instancing ve eşit olmayan ölçekleri transformedNormal içinde düzeltir.
        vSnowUp = normalize(transformedNormal * mat3(viewMatrix)).y ${mask ? '* aSnow; vSurface = aSurface' : ''};
        vec4 rest = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          rest = instanceMatrix * rest;
        #endif
        vSnowPos = (modelMatrix * rest).xyz;`);
    }
    if (wind) {
      vs = vs.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 windPos = instanceMatrix[3].xz;
        #else
          vec2 windPos = modelMatrix[3].xz;
        #endif
        float windH = max(transformed.y - ${wind.base.toFixed(3)}, 0.0);
        float windPh = uTime * ${(wind.speed ?? 1.4).toFixed(3)} + windPos.x * 0.37 + windPos.y * 0.23;
        transformed.x += (sin(windPh) + 0.4 * sin(windPh * 2.3)) * windH * ${wind.amp.toFixed(4)} * uWind;
        transformed.z += cos(windPh * 0.8) * windH * ${(wind.amp * 0.6).toFixed(4)} * uWind;`,
      );
    }
    shader.vertexShader = vs;
    let fs = 'uniform float uSnow; uniform bool uRelief; uniform sampler2D uSnowGrain; ' + varyings + '\n' + shader.fragmentShader;
    if (mask) {
      // UV'yi hücre içinde tekrarla. Türevler fract öncesinden gelir, dikişte mip sıçramaz.
      fs = fs.replace('#include <map_fragment>', `
        float materialId = vSurface > 8.5 ? 0.0 : floor(vSurface + 0.5);
        vec2 cell = vec2(mod(materialId, 3.0), floor(materialId / 3.0));
        vec2 tc = (cell * 160.0 + 16.0 + fract(vMapUv) * 128.0) / 480.0;
        vec2 dx = dFdx(vMapUv) * (128.0 / 480.0), dy = dFdy(vMapUv) * (128.0 / 480.0);
        diffuseColor.rgb *= textureGrad(map, tc, dx, dy).rgb * 1.34;
        if (vSurface > 8.5) {
          totalEmissiveRadiance = vSurface > 9.5 ? vec3(3.4, 0.40, 0.02) : vec3(1.35, 0.51, 0.07);
        }
        bool field = abs(vSurface - ${SURFACE.field}.0) < 0.5;
      `).replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = 0.9;
        vec2 detail = vec2(0.5);
        if (uRelief) {
          detail = textureGrad(roughnessMap, tc, dx, dy).rg;
          roughnessFactor = mix(detail.g, 0.89, snowK);
        }`).replace('#include <normal_fragment_maps>', `
        if (uRelief) {
          float height = detail.r;
          height = mix(height, snowGrain, snowK * (field ? 0.25 : 0.84));
          normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(height), dFdy(height)) * (field ? 1.3 : 0.64), faceDirection);
        }`);
    }
    if(opts.blade){
      // İnce yaprakların iki yüzüne de gökyüzünden süzülen ışık düşer.
      fs=fs.replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
        normal=normalize(.47*normal+.86*mat3(viewMatrix)*vec3(0.,1.,0.));`);
    }
    if (!mask && mat instanceof THREE.MeshStandardMaterial && mat.bumpMap) {
      fs = fs.replace('#include <normal_fragment_maps>', `
        if (uRelief) {
          #include <normal_fragment_maps>
        }`);
    }
    if (opts.snow) {
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
        float snowGrain = 0.5;
        if (uSnow > 0.0) snowGrain = texture2D(uSnowGrain, (vSnowPos.xz + vSnowPos.y * vec2(0.41, 0.57)) * 0.42).r;
        float snowK = smoothstep(0.21, 0.84, vSnowUp + (snowGrain - 0.5) * 0.65) *
          ${opts.groundSnow ? 'clamp(uSnow * 1.6 - 0.3, 0.0, 1.0)' : 'uSnow'};
        ${opts.canopy ? `
          float exposed = vMapUv.y + 0.43 * (snowGrain - 0.5) + 0.32 * (sampledDiffuseColor.g - 0.74);
          snowK *= smoothstep(0.03, 0.38, exposed) * 0.96;
        ` : ''}
        vec3 cover = vec3(0.84, 0.89, 0.96) * (0.82 + 0.30 * snowGrain);
        ${mask ? `
          if (field) {
            float ridge = cos(12.56637 * vSnowPos.z + 0.36 * (snowGrain - 0.5));
            cover *= 0.91 - 0.082 * ridge;
            snowK *= 0.86 - 0.08 * ridge;
          }` : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, cover, snowK);
        ${mask ? 'diffuseColor.rgb *= mix(0.73, 1.0, field ? 1.0 : smoothstep(0.0, 0.22, vSnowPos.y));' : ''}`);
    }
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `kit|${opts.blade?1:0}|${opts.canopy ? 1 : 0}|${opts.snow ? 1 : 0}|${opts.groundSnow ? 1 : 0}|${mask ? 1 : 0}|${wind ? `${wind.amp}|${wind.base}|${wind.speed ?? 1.4}` : 0}`;
}

export function lambert(color: number, opts: MaterialOptions = {}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color,
    vertexColors: opts.vertexColors ?? false,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
  });
  patchMaterial(mat, opts);
  mat.userData.snow = !!opts.snow;
  mat.userData.wind = !!opts.wind;
  return mat;
}

// Bina parçaları yalnızca renk ve yüzey türünü taşır. Atlas tüm binalar için tek malzemedir.
export function buildingMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  if (typeof document !== 'undefined') {
    const maps = surfaceMaps('atlas');
    mat.map = maps.albedo;
    mat.roughnessMap = mat.bumpMap = maps.relief;
  }
  patchMaterial(mat, { snow: true, snowMask: true });
  return mat;
}
export const VERTEX_COLOR_MATERIAL = buildingMaterial();

function part(kind: keyof typeof SURFACE, color: number, snow = true): THREE.MeshLambertMaterial {
  const mat = lambert(color, { snow });
  mat.userData.surface = SURFACE[kind];
  return mat;
}

export function naturalMaterial(kind: 'rock' | 'bark' | 'foliage' | 'blade', color: number, opts: MaterialOptions) {
  const mat = kind === 'foliage' ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial();
  if(kind==='blade')mat.side=THREE.DoubleSide;
  mat.vertexColors = opts.vertexColors ?? true;
  mat.color.setHex(color);
  if (typeof document !== 'undefined') {
    const maps = surfaceMaps(kind==='blade'?'foliage':kind);
    mat.map = maps.albedo;
    if (mat instanceof THREE.MeshStandardMaterial) {
      mat.roughnessMap = mat.bumpMap = maps.relief;
      mat.bumpScale = kind==='blade'?.002:kind==='bark'?.013:.12;
    }
  }
  patchMaterial(mat, { ...opts, blade:kind==='blade', canopy: kind === 'foliage' });
  return mat;
}

function luminous(window: boolean) {
  // Atlasın ardından gelen iki kimlik renkli cam ve köz için ayrılmıştır.
  const mat = lambert(window ? 0x6e4021 : 0xcc4010);
  mat.userData.surface = window ? 9 : 10;
  mat.userData.light = window ? 'window' : 'hearth';
  return mat;
}

/**
 * Ortak renk paleti (GDD 19: sıcak renkli, okunaklı low-poly ortaçağ).
 * Malzemeler paylaşılır; mevsimle değişenler (yaprak, çimen) arazi görünümünce boyanır.
 */

/** Duman ve ışık geçişleri için yumuşak kenar, alev için sıcak çekirdekli dil. */
export function particleTexture(kind: 'smoke' | 'halo' | 'flame'): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    const r = 2 * Math.hypot(u - 0.5, v - 0.5);
    const p = (y * size + x) * 4;
    const n = noise(u, v, 5) * 0.72 + noise(u, v, 13) * 0.28;
    let alpha = Math.max(0, 1 - r * r) ** 3;
    if (kind === 'smoke') alpha *= 0.78 + n * 0.72;
    img.data[p] = img.data[p + 1] = img.data[p + 2] = 255;
    if (kind === 'flame') {
      const center = 0.5 + Math.sin(v * 9) * 0.09 * (1 - v) + n * 0.11;
      const d = Math.abs(u - center) / (0.03 + v * 0.41) + 0.21 * n;
      const core = Math.max(0, v - d * 0.62);
      alpha = (1 - THREE.MathUtils.smoothstep(d, 0.45, 1.0)) * THREE.MathUtils.smoothstep(v, 0, 0.28)
        * (1 - THREE.MathUtils.smoothstep(v, 0.76, 1));
      img.data[p + 1] = 58 + 255 * core;
      img.data[p + 2] = 7 + core ** 3 * 235;
    }
    img.data[p + 3] = 255 * alpha;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Mevsimle rengi değişen malzemeler. TerrainView her karede günceller. */
export const SEASONAL = {
  /** Yapraklı ağaç tacı (bahçe, meyve ağaçları). */
  leaves: lambert(0x5d9a3e, { snow: true, wind: { amp: 0.035, base: 0.5 } }),
  /** İğne yapraklı ağaç. */
  needles: lambert(0x3f6f3a, { snow: true, wind: { amp: 0.025, base: 0.4 } }),
  /** Bina içindeki çimen zemin (otlak, mezarlık, bahçe). */
  grass: lambert(0x76a34c, { snow: true }),
  /** Ot tutamları ve çalılar. */
  tuft: lambert(0x6a9a40, { snow: true, wind: { amp: 0.25, base: 0.0, speed: 2.2 } }),
};
for (const m of Object.values(SEASONAL)) m.userData.seasonal = true;

export const M = {
  plaster: part('plaster', 0xe6d6b0, false),
  plasterWarm: part('plaster', 0xdcc193, false),
  whitewash: part('plaster', 0xf1ebd9, false),
  timber: part('wood', 0x5a3c24, false),
  wood: part('wood', 0x8a6038),
  woodDark: part('wood', 0x5e4128),
  plank: part('wood', 0xa87d4b),
  roofTile: part('tile', 0xa65232),
  roofTileDark: part('tile', 0x84402a),
  thatch: part('thatch', 0xc9a45c),
  thatchDark: part('thatch', 0xa98747),
  slate: part('tile', 0x5a6470),
  stone: part('stone', 0xaba79d),
  stoneDark: part('stone', 0x8a867d),
  cobble: part('stone', 0xbcae92, false), // meydan çiğnenir, kar tutmaz
  canvas: part('canvas', 0xece0bd),
  canvasRed: part('canvas', 0xb5523b),
  canvasBlue: part('canvas', 0x55739a),
  door: part('wood', 0x5b3a22, false),
  window: luminous(true),
  windowFrame: part('wood', 0xe9dfc4, false),
  soil: lambert(0x6e4f33, { snow: true }),
  plowed: part('field', 0x805838),
  soilFallow: part('field', 0x957250),
  wheatGreen: lambert(0x8fb850, { snow: true, wind: { amp: 0.12, base: 0.02, speed: 2 } }),
  wheatRipe: lambert(0xdcb84c, { snow: true, wind: { amp: 0.12, base: 0.02, speed: 2 } }),
  barleyGreen: lambert(0xa9b964, { snow: true, wind: { amp: 0.12, base: 0.02, speed: 2 } }),
  barleyRipe: lambert(0xc9a95a, { snow: true, wind: { amp: 0.12, base: 0.02, speed: 2 } }),
  vegGreen: lambert(0x58a04a, { snow: true }),
  vegRipe: lambert(0x3d7f35, { snow: true }),
  iron: lambert(0x55585c),
  leather: lambert(0x8b5a33),
  cloth: part('canvas', 0x7d8fb0, false),
  wool: lambert(0xf1ece0, { snow: true }),
  crate: part('wood', 0xa07a4c),
  barrel: part('wood', 0x7a5230),
  hay: part('thatch', 0xd8b860),
  water: lambert(0x4a86b0),
  grave: part('stone', 0x8d8a82),
  brick: part('stone', 0xa4553a),
  lumber: part('wood', 0xd0a870),
  clay: lambert(0x9a6b4a, { snow: true }),
  cheese: lambert(0xe0b850),
  apple: lambert(0xc0392b),
  blossom: lambert(0xf3d3dc),
  gold: lambert(0xd8a93a),
  charred: lambert(0x2e2620),
  scaffold: part('wood', 0xc9a26e, false),
  foundation: part('stone', 0x9b7b55),
  bed: lambert(0x7a6a50),
  // Ayrıntılı modeller (görsel geliştirme)
  shingle: part('shingle', 0x8f7656),
  shingleDark: part('shingle', 0x7d664b),
  moss: lambert(0x7f7f50, { snow: true }),
  rope: lambert(0xb89c68),
  burlap: part('canvas', 0xc4ab7c),
  wicker: part('wood', 0xb48a52),
  berry: lambert(0x6b2348),
  mushroom: lambert(0xc9a77a),
  herb: lambert(0x6f8a3c),
  fish: lambert(0xa7b2b8),
  hide: lambert(0xb48858),
  gravel: part('stone', 0x9c9384),
  rock: part('stone', 0x9a958a),
  rockDark: part('stone', 0x7b776e),
  brickDark: part('stone', 0x82412c),
  copper: lambert(0xc47342, { snow: true }),
  bread: lambert(0xc8843e),
  breadDark: lambert(0xa6652c),
  glow: luminous(false),
  fire: new THREE.SpriteMaterial({
    map: typeof document === 'undefined' ? null : particleTexture('flame'),
    transparent: true, depthWrite: false, toneMapped: false,
  }),
  selection: new THREE.LineBasicMaterial({ color: 0xfbbf24 }),
};
