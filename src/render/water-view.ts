import * as THREE from 'three';
import { TERRAIN } from '../data/map';
import { mapSize } from '../sim/map';
import { tileIndex, type WorldMap } from '../sim/map';
import { tileCount, tileHash, tileToWorldX, tileToWorldZ, valueNoise } from './coords';
import { CulledInstances, type CellView } from './culled';
import { surfaceMaps, naturalMaterial } from './materials';
import { coloredMerge, GEO, lambert, shared } from './kit';

/**
 * Su görünümü: derinliğe göre renk, akış çizgileri, kıyı köpüğü, kışın kıyı buzu;
 * kıyıda kamış, çakıl ve göllerde nilüfer.
 *
 * Her şey haritadan türetilir (harita tohumdan üretilir, oyun boyunca değişmez):
 * - `depth`: su karosunun karaya uzaklığı (karo), kıyı 1.
 * - `flow`: akış yönü × gücü. Nehir haritanın üst kenarından alt kenarına akar; kenara
 *   değmeyen göller durgun, nehre bağlı geniş göllerde akış zayıflar.
 */

export interface WaterField {
  /** Su karosunun en yakın karaya uzaklığı (1 = kıyı); karada 0. */
  depth: Uint8Array;
  /** Karo başına akış (dünya x, z); uzunluğu akış gücü (0..1). */
  flowX: Float32Array;
  flowZ: Float32Array;
}

/** Su yüzeyi ve yatağın yüksekliği (zemin 0). */
export const WATER_Y = -0.14;
export const BED_Y = -0.55;

/** Derinlik bu karo sayısında tam koyuya ulaşır. */
const DEEP_TILES = 3;

export function waterField(map: WorldMap): WaterField {
  const water = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < mapSize() && y < mapSize() && map.terrain[tileIndex(x, y)] === TERRAIN.water;
  const depth = new Uint8Array(tileCount());
  // Karaya uzaklık: kıyı karolarından içe doğru genişleyen arama.
  let front: number[] = [];
  for (let i = 0; i < tileCount(); i++) {
    if (map.terrain[i] !== TERRAIN.water) continue;
    const x = i % mapSize();
    const y = (i - x) / mapSize();
    if (!water(x - 1, y) || !water(x + 1, y) || !water(x, y - 1) || !water(x, y + 1)) {
      depth[i] = 1;
      front.push(i);
    }
  }
  for (let d = 2; front.length > 0 && d < 250; d++) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % mapSize();
      const y = (i - x) / mapSize();
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (!water(nx, ny)) continue;
        const j = tileIndex(nx, ny);
        if (depth[j] === 0) {
          depth[j] = d;
          next.push(j);
        }
      }
    }
    front = next;
  }

  // Akış: üst kenardaki sudan başlayan yol uzaklığının artış yönü.
  const along = new Int32Array(tileCount()).fill(-1);
  front = [];
  for (let x = 0; x < mapSize(); x++) {
    if (water(x, 0)) {
      along[tileIndex(x, 0)] = 0;
      front.push(tileIndex(x, 0));
    }
  }
  for (let d = 1; front.length > 0; d++) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % mapSize();
      const y = (i - x) / mapSize();
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (!water(nx, ny)) continue;
        const j = tileIndex(nx, ny);
        if (along[j]! < 0) {
          along[j] = d;
          next.push(j);
        }
      }
    }
    front = next;
  }
  const flowX = new Float32Array(tileCount());
  const flowZ = new Float32Array(tileCount());
  const rawX = new Float32Array(tileCount());
  const rawZ = new Float32Array(tileCount());
  const at = (x: number, y: number, fallback: number) => (water(x, y) && along[tileIndex(x, y)]! >= 0 ? along[tileIndex(x, y)]! : fallback);
  for (let i = 0; i < tileCount(); i++) {
    if (along[i]! < 0) continue;
    const x = i % mapSize();
    const y = (i - x) / mapSize();
    const a = along[i]!;
    let gx = at(x + 1, y, a) - at(x - 1, y, a);
    let gz = at(x, y + 1, a) - at(x, y - 1, a);
    if (gx === 0 && gz === 0) gz = 1;
    const len = Math.hypot(gx, gz);
    gx /= len;
    gz /= len;
    // Satırdaki kesintisiz su genişliği: nehir dar (~5), göl geniş; geniş yerde akış yavaşlar.
    let w = 1;
    for (let k = x - 1; water(k, y); k--) w++;
    for (let k = x + 1; water(k, y); k++) w++;
    const strength = THREE.MathUtils.clamp(9 / w, 0.15, 1);
    rawX[i] = gx * strength;
    rawZ[i] = gz * strength;
  }
  // Yumuşatma: karo karo kırık yön değişimi olmasın.
  for (let i = 0; i < tileCount(); i++) {
    if (map.terrain[i] !== TERRAIN.water) continue;
    const x = i % mapSize();
    const y = (i - x) / mapSize();
    let sx = 0;
    let sz = 0;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!water(x + dx, y + dy)) continue;
        const j = tileIndex(x + dx, y + dy);
        sx += rawX[j]!;
        sz += rawZ[j]!;
        n++;
      }
    }
    flowX[i] = sx / n;
    flowZ[i] = sz / n;
  }
  return { depth, flowX, flowZ };
}

/** Kıyı karosunun su derinliği 0..1 (gölgelendirici ve yatak rengi için). */
export function depth01(field: WaterField, i: number): number {
  return Math.min(1, Math.max(0, (field.depth[i]! - 1) / DEEP_TILES));
}

/**
 * Su malzemesi. Köşe öznitelikleri: `aDepth` (0 kıyı .. 1 derin), `aFlow` (akış).
 * Malzeme rengi derin suyun rengidir (mevsimle değişir); sığ su ondan açık ve şeffaftır.
 */
export function waterMaterial(color: number, contacts: THREE.Texture): THREE.MeshLambertMaterial {
  const wave = surfaceMaps('snow').relief;
  const mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 1 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.time;
    shader.uniforms.uSnow = shared.snow;
    shader.uniforms.uRelief = shared.waterDetail;
    shader.uniforms.uWave = { value: wave };
    shader.uniforms.uContact = { value: contacts };
    shader.vertexShader =
      'uniform float uTime;\nattribute float aDepth;\nattribute vec2 aFlow;\nvarying vec3 vWPos;\nvarying float vDepth;\nvarying vec2 vFlow;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
        transformed.y += (sin(wp0.x * 0.9 + uTime * 1.1) * 0.015 + cos(wp0.z * 0.7 - uTime * 0.8) * 0.015) * aDepth;
        vWPos = wp0;
        vDepth = aDepth;
        vFlow = aFlow;`,
      );
    shader.fragmentShader =
      `uniform float uTime;
uniform float uSnow;
uniform bool uRelief;
uniform sampler2D uWave;
uniform sampler2D uContact;
varying vec3 vWPos;
varying float vDepth;
varying vec2 vFlow;
` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 p = vWPos.xz;
        vec2 uv = p / ${mapSize()}.0 + 0.5;
        float contact = texture2D(uContact, uv).r * float(all(equal(uv, clamp(uv, 0.0, 1.0))));
        float frost = texture2D(uWave, p * 0.23).r;
        float depth = clamp(vDepth + (frost - 0.5) * 0.10, 0.0, 1.0);
        float water = smoothstep(0.05, 0.87, depth);
        vec3 shallows = mix(vec3(0.13, 0.44, 0.37), vec3(0.34, 0.57, 0.63), uSnow);
        diffuseColor.rgb = mix(shallows, diffuseColor.rgb, water);
        // İki kayan örnek sırayla söner. Akış alanı dönüşlerde dokuyu sonsuza dek çekmez.
        float t = uTime * (0.29 - 0.12 * uSnow);
        vec2 drift = vFlow * 0.19 + vec2(0.034, -0.019);
        vec2 waves = p * vec2(0.18, 0.29) + .025*vec2(sin(p.y*1.67+p.x*.72),cos(p.x*1.9));
        float wave = frost;
        if (uRelief) {
          wave = texture2D(uWave, waves - drift * fract(t)).r;
        wave = mix(wave, texture2D(uWave, waves - drift * fract(t + 0.5)).r, abs(fract(t) * 2.0 - 1.0));
        }
        float crest = wave;
        float waveSun=0.0;
        if (uRelief) {
          float crossWave = texture2D(uWave, vec2(-p.y, p.x) * vec2(0.24, 0.39) + t * vec2(0.04, -0.09)).r;
          crest = 0.64 * wave + 0.36 * crossWave;
          vec3 ripple=normalize(vec3((crossWave-.5)*.48,1.0,(wave-.5)*.58));
          vec3 halfDir=normalize(normalize(cameraPosition-vWPos)+normalize(vec3(-.54,1.,-.49)));
          waveSun=pow(max(0.0,dot(ripple,halfDir)),110.0)*smoothstep(.54,.88,crest);
        }
        float light = smoothstep(0.66, 0.88, crest);
        float phase = p.y * 17.0 + p.x * 8.0 - uTime * 1.4;
        float glint = sin(phase + 3.0 * crest + 1.3 * sin(p.x * 3.0 + t));
        float aa = 1.0 - smoothstep(0.65, 2.5, fwidth(phase));
        light += smoothstep(0.75, 1.0, glint) * smoothstep(0.58, 0.81, wave) * 0.43 * aa;
        diffuseColor.rgb *= 0.81 + 0.38 * wave;
        diffuseColor.rgb += vec3(0.16, 0.225, 0.24) * light * (1.0 - uSnow * 0.48);
        // Akıntının direk ve taşlarla kesişiminde koyu su ve kesik köpük.
        float rim = 1.0 - smoothstep(0.02, 0.16, depth);
        float wake = smoothstep(0.12, 0.42, contact) * (1.0 - smoothstep(0.42, 0.86, contact));
        float eddy=uRelief?smoothstep(.5,.98,sin(contact*24.0+uTime*2.3+crest*3.0)):0.0;
        float foam = smoothstep(0.34, 0.76, wave) * (rim * 0.64 + wake * (.23+.57*eddy));
        diffuseColor.rgb+=vec3(.16,.19,.15)*waveSun*(1.0-uSnow)*aa;
        diffuseColor.rgb *= 1.0 - 0.45 * contact;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.88, 0.87), foam);
        // Kıyıda ince kırık buz, kara tarafında daha opak kar şeridi.
        float iceEdge = depth - (frost - 0.5) * 0.31 - contact * 0.12;
        float ice = uSnow * (1.0 - smoothstep(0.11 * uSnow, 0.42 * uSnow + 0.04, iceEdge));
        vec3 frozen = mix(vec3(0.38, 0.61, 0.71), vec3(0.86, 0.91, 0.96), rim);
        diffuseColor.rgb = mix(diffuseColor.rgb, frozen * (0.82 + 0.29 * frost), ice);
        diffuseColor.a = mix(0.39, 0.855, water);
        diffuseColor.a = max(diffuseColor.a, max(ice, foam));`,
      );
  };
  mat.customProgramCacheKey = () => 'river-' + mapSize();
  return mat;
}

/** Kıyı şeridindeki karoların alt bölünmesi (kenar başına). */
export const SHORE_SUB = 4;

/**
 * Yumuşak kıyı yüzeyi. Su/kara karo merkezlerinde 1/0 değer taşır; aradaki noktalarda çift
 * doğrusal karışım `w` kıyı çizgisini (w = 0,5) karo merdiveni yerine yuvarlak bir eğri yapar.
 * Kıyı şeridi (8 komşusunda hem su hem kara olan karolar) `SHORE_SUB`×`SHORE_SUB` bölünür; şerit
 * dışında w sabit (hep su ya da hep kara) olduğundan kaba ve ince ağ arasında çatlak oluşmaz.
 * Koordinatlar karo biriminde: (px, py) = (x, y) karo köşesi.
 */
export class ShoreSurface {
  readonly band = new Uint8Array(tileCount());

  constructor(
    private readonly map: WorldMap,
    private readonly field: WaterField,
  ) {
    for (let y = 0; y < mapSize(); y++) {
      for (let x = 0; x < mapSize(); x++) {
        let wet = 0;
        let dry = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) this.isWater(x + dx, y + dy) ? wet++ : dry++;
        if (wet > 0 && dry > 0) this.band[tileIndex(x, y)] = 1;
      }
    }
  }

  /** Harita dışı en yakın kenar karosu sayılır (nehir dışarı akmaya devam eder). */
  isWater(x: number, y: number): boolean {
    const cx = Math.min(mapSize() - 1, Math.max(0, x));
    const cy = Math.min(mapSize() - 1, Math.max(0, y));
    return this.map.terrain[tileIndex(cx, cy)] === TERRAIN.water;
  }

  /** Dört komşu karo merkezi ve çift doğrusal ağırlıkları. */
  private corners(px: number, py: number): [number, number, number][] {
    const cx = px - 0.5;
    const cy = py - 0.5;
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const fx = cx - x0;
    const fy = cy - y0;
    return [
      [x0, y0, (1 - fx) * (1 - fy)],
      [x0 + 1, y0, fx * (1 - fy)],
      [x0, y0 + 1, (1 - fx) * fy],
      [x0 + 1, y0 + 1, fx * fy],
    ];
  }

  // Yalnız harita kurulurken örneklenir. Komşu ıslaklık değerlerini yumuşatıp
  // örnek konumunu iki ölçekte kaydırarak düz kenar ve dik açıları kır.
  private wet(x:number, y:number) {
    const a = Math.floor(x-.5), b = Math.floor(y-.5);
    const fx = x-.5-a, fy = y-.5-b;
    return (1-fy)*((1-fx)*Number(this.isWater(a,b)) + fx*Number(this.isWater(a+1,b)))
      + fy*((1-fx)*Number(this.isWater(a,b+1)) + fx*Number(this.isWater(a+1,b+1)));
  }

  w(px: number, py: number): number {
    const edge = Math.min(px,py,mapSize()-px,mapSize()-py);
    if (edge <= 0) return this.wet(px,py);
    const blend = Math.min(1,edge*2);
    const x = px + blend*((valueNoise(px*.57,py*.57,109)-.5)*.53 + (valueNoise(px*1.6,py*1.6,112)-.5)*.13);
    const y = py + blend*((valueNoise(px*.57,py*.57,110)-.5)*.53 + (valueNoise(px*1.6,py*1.6,113)-.5)*.13);
    const h = .63*blend;
    const v = .32*this.wet(x,y) + .17*(this.wet(x+h,y)+this.wet(x-h,y)+this.wet(x,y+h)+this.wet(x,y-h));
    return THREE.MathUtils.smoothstep(v,.105,.895);
  }

  /** Zemin yüksekliği: karada 0, kıyı çizgisinden yatağa doğru iner. */
  height(px: number, py: number, bedY: number): number {
    return bedY * THREE.MathUtils.smoothstep(this.w(px, py), 0.25, 1);
  }

  /** Su köşe öznitelikleri: derinlik 0..1 ve akış. */
  waterAttrs(px: number, py: number): { depth: number; fx: number; fz: number } {
    let d = 0;
    let fx = 0;
    let fz = 0;
    let wsum = 0;
    for (const [x, y, k] of this.corners(px, py)) {
      if (!this.isWater(x, y)) continue;
      const i = tileIndex(Math.min(mapSize() - 1, Math.max(0, x)), Math.min(mapSize() - 1, Math.max(0, y)));
      d += k * depth01(this.field, i);
      fx += k * this.field.flowX[i]!;
      fz += k * this.field.flowZ[i]!;
      wsum += k;
    }
    const w = this.w(px, py);
    const edge = THREE.MathUtils.clamp((w - 0.5) * 2, 0, 1);
    return { depth: Math.min(1, edge * 0.39 + d * 0.75), fx: wsum > 0 ? fx / wsum : 0, fz: wsum > 0 ? fz / wsum : 0 };
  }

  /**
   * Ortak köşeli ızgara kurar: `include` karoları dahil, kıyı şeridindekiler alt bölünür.
   * `vertex(px, py)` köşeyi ekleyip sırasını döndürür; sonuç üçgen dizinleridir.
   */
  grid(include: (x: number, y: number) => boolean, vertex: (px: number, py: number) => number): number[] {
    const S = SHORE_SUB;
    const L = mapSize() * S + 1;
    const ids = new Int32Array(L * L).fill(-1);
    const at = (lx: number, ly: number) => {
      const k = ly * L + lx;
      if (ids[k]! < 0) ids[k] = vertex(lx / S, ly / S);
      return ids[k]!;
    };
    const index: number[] = [];
    for (let y = 0; y < mapSize(); y++) {
      for (let x = 0; x < mapSize(); x++) {
        if (!include(x, y)) continue;
        const n = this.band[tileIndex(x, y)] ? S : 1;
        const step = S / n;
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const lx = x * S + i * step;
            const ly = y * S + j * step;
            const a = at(lx, ly);
            const b = at(lx + step, ly);
            const c = at(lx, ly + step);
            const d = at(lx + step, ly + step);
            index.push(a, c, b, b, c, d);
          }
        }
      }
    }
    return index;
  }
}

/**
 * Su yüzeyi ağı: su karoları ve kıyı şeridi (kıyıda alt bölünmüş). Kenarı kıyının altında kalır;
 * görünen su çizgisi zeminle kesiştiği yuvarlak eğridir. Derinlik ve akış köşelerde.
 */
export function buildWaterMesh(surface: ShoreSurface, mat: THREE.Material, y: number): THREE.Mesh {
  const pos: number[] = [];
  const dep: number[] = [];
  const flow: number[] = [];
  const index = surface.grid(
    (x, ty) => surface.isWater(x, ty) || surface.band[tileIndex(x, ty)] === 1,
    (px, py) => {
      const a = surface.waterAttrs(px, py);
      pos.push(tileToWorldX(px), 0, tileToWorldZ(py));
      dep.push(a.depth);
      flow.push(a.fx, a.fz);
      return dep.length - 1;
    },
  );
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/** Zemin ağı: kıyı şeridi alt bölünmüş, yükseklik yumuşak kıyı yüzeyinden. */
export function buildGroundGeometry(surface: ShoreSurface, bedY: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index = surface.grid(
    () => true,
    (px, py) => {
      pos.push(tileToWorldX(px), surface.height(px, py, bedY), tileToWorldZ(py));
      // DataTexture'ın 0. satırı +z kenarıdır.
      uv.push(px / mapSize(), 1 - py / mapSize());
      return uv.length / 2 - 1;
    },
  );
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Karo haritası rengi ve aşınmayı, tekrar eden ayrıntı dokuları fiziksel yüzeyi verir. */
export function groundMaterial(
  map: THREE.Texture,
  waterY: number,
  contacts: THREE.Texture,
  wearMap: THREE.Texture,
  fields: { texture: THREE.Texture; wet: { value: number } },
): THREE.MeshStandardMaterial {
  const ground = surfaceMaps('earth'),
    snow = surfaceMaps('snow');
  const mat = new THREE.MeshStandardMaterial({ map, bumpMap: snow.relief, roughnessMap: snow.relief });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = shared.snow;
    shader.uniforms.uRelief = shared.relief;
    shader.uniforms.uField = { value: fields.texture };
    shader.uniforms.uFieldWet = fields.wet;
    shader.uniforms.uTracks = { value: wearMap };
    shader.uniforms.uEarth = { value: ground.albedo };
    shader.uniforms.uSnowTint = { value: snow.albedo };
    shader.uniforms.uContact = { value: contacts };
    shader.vertexShader =
      'varying vec3 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = transformed;');
    shader.fragmentShader =
      `uniform float uSnow, uFieldWet;
      uniform bool uRelief;
      uniform sampler2D uEarth, uSnowTint, uContact, uTracks, uField;
      varying vec3 vGround;
      ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 p = vGround.xz;
        vec2 uv = p * 0.18;
        vec3 dirt = texture2D(uEarth, p * 0.36).rgb;
        vec3 drift = texture2D(uSnowTint, uv).rgb;
        vec2 warp = vec2(dirt.r - 0.745, drift.r - 0.745);
        vec4 base = texture2D(map, vMapUv + warp * (0.86 / ${mapSize()}.0));
        vec2 tracks = texture2D(uTracks, vec2(vMapUv.x,1.0-vMapUv.y) + warp * (0.41 / ${mapSize()}.0)).rg;
        float wear = smoothstep(0.04,0.97,tracks.r);
        float rut = tracks.g * wear * smoothstep(0.53,0.91,drift.r);
        float snow = uSnow * (1.0 - wear * 0.70);
        float contact = texture2D(uContact, vec2(vMapUv.x, 1.0 - vMapUv.y)).r;
        diffuseColor.rgb *= base.rgb * mix(dirt, drift, snow) * 1.32;
        vec3 earth = vec3(0.427,0.262,0.143)*dirt*1.38;
        earth *= 1.0 - .30*rut + .22*warp.y;
        vec3 grass = mix(vec3(.84,.92,.69),vec3(1.18,1.09,.96),smoothstep(.57,.92,drift.r));
        diffuseColor.rgb *= mix(grass,vec3(1.0),snow);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(earth,vec3(.79,.84,.9),snow), wear);
        // Tarla: kenarı çimene dağılan toprak. Ekilmemiş yer otlu ve düz, ekili yer koyu ve karıklıdır.
        vec3 crop = texture2D(uField, vec2(vMapUv.x, 1.0 - vMapUv.y) + warp * (0.75 / ${mapSize()}.0)).rgb;
        float ridge = 0.0, soil = 0.0;
        if (crop.r > 0.004) {
          float fine = texture2D(uEarth, p * 0.93 + 0.31).r - 0.745;
          float worked = smoothstep(0.12, 0.8, crop.g + fine * 0.9);
          soil = smoothstep(0.3, 0.62, crop.r + warp.x * 0.8 + fine * 0.7);
          // Nadasta çimen ve ot yer yer toprağın üstünü kaplar.
          soil *= mix(0.42 + 0.5 * smoothstep(-0.07, 0.1, warp.y + fine * 0.7), 1.0, worked);
          ridge = (0.5 + 0.5 * cos(12.56637 * (p.y - 0.25 + warp.x * 0.16 + warp.y * 0.1))) * worked * soil;
          vec3 ground = mix(earth * vec3(1.02, 1.05, 1.02), earth * vec3(0.62, 0.56, 0.52), worked);
          ground *= (0.86 + 0.34 * ridge) * (1.0 + 0.8 * fine);
          ground = mix(ground, vec3(0.52, 0.37, 0.17) * dirt * 1.2, crop.b * (0.16 + 0.18 * smoothstep(-0.1, 0.16, fine + warp.y * 0.5)));
          ground *= 1.0 - 0.2 * uFieldWet;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(ground, vec3(.79,.84,.9) * (0.9 + 0.1 * ridge), snow * 0.94), soil);
        }
        float gravel = 0.0;
        if(uRelief){
          vec2 cell=floor(p*7.0);
          float hash=fract(52.982*fract(dot(cell,vec2(.06711,.005837))));
          vec2 dp=fract(p*7.0)-.5+vec2(warp.y,warp.x)*.37;
          gravel=(1.0-smoothstep(.09,.23,length(dp*vec2(.78,1.35))))*step(.93,hash)
            * (1.0-smoothstep(.035,.105,fwidth(p.x))) * (1.0-snow);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.43,.36,.29)*(.81+warp.y),gravel*max(wear,.16));
        }
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.38, 0.44, 0.54), contact);
        float wet = 1.0 - smoothstep(${waterY.toFixed(3)}, -0.01, vGround.y + warp.y * 0.073);
        float bank = (1.0-smoothstep(-.155,.001,vGround.y-.04*warp.x)) * (1.0-uSnow);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.51,.395,.244)*dirt,bank*.68);
        diffuseColor.rgb *= 1.0 - 0.29 * wet * (1.0 - 0.78 * uSnow);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        float roughnessFactor = 0.92;
        if (uRelief) roughnessFactor = clamp(texture2D(roughnessMap, uv).g - wet * 0.28 - wear * 0.16, 0.42, 1.0);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        if (uRelief) {
          float h = mix(dirt.r + gravel*.19 - rut*.12 + warp.y*.27 + ridge*.3, texture2D(bumpMap, uv).r, snow);
          normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * 0.68, faceDirection);
        }
      `,
        );
  };
  mat.customProgramCacheKey = () => 'ground-' + mapSize();
  return mat;
}

// ---------- Kıyı süsleri ----------

/** Kamış: birkaç ince, uca doğru daralan sap; bazılarında kahverengi püskül. */
export function reedGeometry(): THREE.BufferGeometry {
  const parts: Parameters<typeof coloredMerge>[0] = [];
  const stems = [
    [0, 0, 0.62, 0.05],
    [0.07, 0.04, 0.5, -0.12],
    [-0.06, 0.05, 0.56, 0.14],
    [0.03, -0.07, 0.44, 0.2],
    [-0.04, -0.05, 0.38, -0.2],
  ] as const;
  stems.forEach(([x, z, h, lean], k) => {
    parts.push({ geo: GEO.cone4, color: 0xd2dc91, s: [0.047, h * 0.73, 0.014], p: [x, 0, z], rotZ: -0.41 + lean, rotY: k * 2.4 });
    parts.push({ geo: GEO.cone4, color: k % 2 ? 0xd0d0d0 : 0xffffff, s: [0.035, h, 0.035], p: [x, 0, z], rotZ: lean, rotX: lean * 0.6 });
  });
  // Püsküller gerçek renkli olmalı ama malzeme mevsim rengiyle çarpar: koyu kahve en yakın sonuç.
  parts.push({ geo: GEO.cyl6, color: 0x3a2a1a, s: [0.035, 0.1, 0.035], p: [0.0, 0.5, 0.03], rotZ: 0.05 });
  parts.push({ geo: GEO.cyl6, color: 0x3a2a1a, s: [0.032, 0.09, 0.032], p: [-0.09, 0.43, 0.08], rotZ: 0.14 });
  return coloredMerge(parts);
}

/** Nilüfer yaprağı: suya yatık yassı, çentikli disk; bazen çiçekli. */
function lilyGeometry(flower: boolean): THREE.BufferGeometry {
  const parts: Parameters<typeof coloredMerge>[0] = [
    { geo: GEO.cyl, color: 0x55803a, s: [0.34, 0.012, 0.34], p: [0, 0, 0] },
    { geo: GEO.cyl, color: 0x4a7232, s: [0.22, 0.012, 0.22], p: [0.22, 0.004, 0.12] },
  ];
  if (flower) parts.push({ geo: GEO.ico, color: 0xf2d2de, s: [0.11, 0.07, 0.11], p: [0.02, 0.01, 0.02] });
  return coloredMerge(parts);
}

/** Kıyı süsleri: kamış (karada, suya yakın), çakıl (kıyı karosunda), nilüfer (durgun suda). */
export class ShoreDecor {
  readonly group = new THREE.Group();
  /** Kamış mevsim rengiyle boyanır (TerrainView ayarlar); nilüfer gerçek renkli. */
  readonly reedMat = naturalMaterial('blade', 0x7c8f45, { snow: true, vertexColors: true, wind: { amp: 0.12, base: 0.05, speed: 1.8 } });
  readonly stoneMat = naturalMaterial('rock', 0x818265, { snow: true, vertexColors: false });
  readonly bankRocks: { tile: number; mt: THREE.Matrix4 }[] = [];
  readonly lilyMat = lambert(0xffffff, { vertexColors: true });
  private readonly lilies: THREE.Group[] = [];
  /** Aday yerler (karo + matris); dolu ya da yol olan karolarda gösterilmez. */
  private readonly sets: { mesh: CulledInstances; items: { tile: number; mt: THREE.Matrix4 }[] }[] = [];

  constructor(map: WorldMap, field: WaterField, waterY: number) {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const isWater = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < mapSize() && y < mapSize() && map.terrain[tileIndex(x, y)] === TERRAIN.water;

    // Kamış ve çakıl: karada, suya komşu karolarda; suya bakan kenara yaslanır.
    const reeds: { tile: number; mt: THREE.Matrix4 }[] = [];
    const pebbles: { tile: number; mt: THREE.Matrix4 }[] = [];
    for (let y = 0; y < mapSize(); y++) {
      for (let x = 0; x < mapSize(); x++) {
        const i = tileIndex(x, y);
        if (map.terrain[i] !== TERRAIN.grass) continue;
        let wx = 0;
        let wz = 0;
        let calm = 0;
        for (const [dx, dy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ] as const) {
          if (!isWater(x + dx, y + dy)) continue;
          wx += dx;
          wz += dy;
          const j = tileIndex(x + dx, y + dy);
          calm = Math.max(calm, 1 - Math.hypot(field.flowX[j]!, field.flowZ[j]!));
        }
        if (wx === 0 && wz === 0) continue;
        const len = Math.hypot(wx, wz);
        wx /= len;
        wz /= len;
        // Durgun kıyıda (göl) kamış daha sık.
        const nReed = tileHash(x, y, 71) < 0.18 + calm * 0.4 ? 1 + Math.floor(tileHash(x, y, 72) * 3) : 0;
        for (let k = 0; k < nReed; k++) {
          const along = (tileHash(x, y, 73 + k) - 0.5) * 0.8;
          const sz = 0.8 + tileHash(x, y, 76 + k) * 0.6;
          p.set(tileToWorldX(x + 0.5) + wx * 0.42 - wz * along, -0.02, tileToWorldZ(y + 0.5) + wz * 0.42 + wx * along);
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 79 + k) * 6.28);
          reeds.push({ tile: i, mt: new THREE.Matrix4().compose(p, q, s.set(sz, sz * (0.85 + tileHash(x, y, 82 + k) * 0.4), sz)) });
        }
        if (tileHash(x, y, 109) < 0.14) {
          const k = 0.23 + tileHash(x, y, 110) * 0.37;
          const tile = tileIndex(x + Math.round(wx), y + Math.round(wz));
          if (map.terrain[tile] === TERRAIN.water) {
            p.set(tileToWorldX(x + 0.5) + wx * 0.83, waterY - k * 0.34, tileToWorldZ(y + 0.5) + wz * 0.83);
            q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 111) * 6.28);
            this.bankRocks.push({ tile, mt: new THREE.Matrix4().compose(p, q, s.set(k * 1.24, k * 0.76, k)) });
          }
        }
        if (tileHash(x, y, 85) < 0.39) {
          for (let k = 0; k < 3; k++) {
            const along = (tileHash(x, y, 86 + k) - 0.5) * 0.9;
            const sz = 0.06 + tileHash(x, y, 89 + k) * 0.08;
            p.set(tileToWorldX(x + 0.5) + wx * 0.3 - wz * along, -0.01, tileToWorldZ(y + 0.5) + wz * 0.3 + wx * along);
            q.setFromEuler(new THREE.Euler(tileHash(x, y, 92 + k), tileHash(x, y, 95 + k) * 6, 0));
            pebbles.push({ tile: i, mt: new THREE.Matrix4().compose(p, q, s.set(sz * 1.3, sz * 0.7, sz)) });
          }
        }
      }
    }
    const reedMesh = new CulledInstances(reedGeometry(), this.reedMat, true, Math.max(1, reeds.length));
    const boulders = new CulledInstances(GEO.dodeca, this.stoneMat, false, Math.max(1, this.bankRocks.length));
    const pebbleMesh = new CulledInstances(GEO.dodeca, this.stoneMat, false, Math.max(1, pebbles.length));
    this.sets.push({ mesh: boulders, items: this.bankRocks }, { mesh: reedMesh, items: reeds }, { mesh: pebbleMesh, items: pebbles });
    this.group.add(reedMesh.group, boulders.group, pebbleMesh.group);

    // Nilüfer: durgun suyun kıyıya yakın (ama kıyıda olmayan) karolarında.
    const pads: { tile: number; mt: THREE.Matrix4; flower: boolean }[] = [];
    for (let i = 0; i < tileCount(); i++) {
      if (map.terrain[i] !== TERRAIN.water) continue;
      const d = field.depth[i]!;
      if (d < 2 || d > 4) continue;
      if (Math.hypot(field.flowX[i]!, field.flowZ[i]!) > 0.45) continue;
      const x = i % mapSize();
      const y = (i - x) / mapSize();
      if (tileHash(x, y, 101) > 0.3) continue;
      const n = 1 + Math.floor(tileHash(x, y, 102) * 3);
      for (let k = 0; k < n; k++) {
        const sz = 0.7 + tileHash(x, y, 103 + k) * 0.6;
        p.set(
          tileToWorldX(x + 0.15 + tileHash(x, y, 106 + k) * 0.7),
          waterY + 0.01,
          tileToWorldZ(y + 0.15 + tileHash(x, y, 109 + k) * 0.7),
        );
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 112 + k) * 6.28);
        pads.push({ tile: i, mt: new THREE.Matrix4().compose(p, q, s.set(sz, 1, sz)), flower: tileHash(x, y, 115 + k) < 0.25 });
      }
    }
    for (const flower of [false, true]) {
      const list = pads.filter((pd) => pd.flower === flower);
      const mesh = new CulledInstances(lilyGeometry(flower), this.lilyMat, false, Math.max(1, list.length));
      this.sets.push({ mesh, items: list });
      this.lilies.push(mesh.group);
      this.group.add(mesh.group);
    }
  }

  /** Yerleşim değişince: bina ya da yol olan karolardaki süsleri gizler. */
  update(occupancy: Int32Array, road: Uint8Array): void {
    for (const { mesh, items } of this.sets) {
      mesh.reset();
      for (const it of items)
        if (!occupancy[it.tile] && !road[it.tile]) mesh.add(it.tile % mapSize(), Math.floor(it.tile / mapSize()), it.mt);
      mesh.finish();
    }
  }

  /** Nilüferler kışın görünmez; kamış rengi mevsimin ot renginden türetilir. */
  cull(view: CellView, changed: boolean) {
    for (const set of this.sets) set.mesh.apply(view, changed);
  }

  setSeason(winter: boolean, leaves: THREE.Color, tuft: THREE.Color): void {
    for (const l of this.lilies) l.visible = !winter;
    this.reedMat.color.copy(tuft).lerp(leaves, 0.25);
  }

  /** Kalite düşükken süsler gizlenebilir. */
  setVisible(on: boolean): void {
    this.group.visible = on;
  }
}
