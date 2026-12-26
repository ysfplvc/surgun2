import * as THREE from 'three';
import type { GameState, FestivalKind, FeastSize } from '../sim/state';
import type { Quality } from './quality';
import { tileToWorldX, tileToWorldZ } from './coords';

// Birleşik, tepe renkli iki yüzey. Kâğıt fenerler ve ateş ışığı ikinci yüzeyde.
class Parts {
  private points: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();

  add(g: THREE.BufferGeometry, tint: number, x: number, y: number, z: number,
      w: number, h: number, d: number, rx=0, ry=0, rz=0) {
    const m = this.matrix.makeRotationFromEuler(new THREE.Euler(rx,ry,rz));
    const color = new THREE.Color(tint);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i=0; i<(g.index?.count ?? p.count); i++) {
      const k = g.index ? g.index.getX(i) : i;
      const v = this.v.set(p.getX(k)*w,p.getY(k)*h,p.getZ(k)*d).applyMatrix4(m);
      this.points.push(x+v.x,y+v.y,z+v.z);
      v.set(n.getX(k)/w,n.getY(k)/h,n.getZ(k)/d).transformDirection(m);
      this.normals.push(v.x,v.y,v.z);
      this.colors.push(color.r,color.g,color.b);
    }
  }

  bake() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.computeBoundingSphere();
    return g;
  }
}

function decorations(kind: FestivalKind, size: FeastSize, quality: Quality) {
  const low = quality === 'low', high = quality === 'high';
  const winter = kind === 'midwinter';
  const wood = 0x774524, gold = 0xe4a03b, linen = 0xffe7ba, pine = 0x275238;
  const colors = winter ? [pine,linen,0xb94329] : [0xbd472a,gold,0x407472];
  const box = new THREE.BoxGeometry(), ball = new THREE.IcosahedronGeometry(0.5,0);
  const cone = new THREE.ConeGeometry(0.5,1,low?5:7), tub = new THREE.CylinderGeometry(0.5,0.45,1,7);
  const solid = new Parts(), glow = new Parts();
  const long = size === 'grand';
  const sides = size === 'small' ? [-1] : [-1,1];
  for (const side of sides) {
    const z = side*1.81;
    const span = side<0 ? 1.83 : long ? 2.84 : 2.13;
    // Dokuma örtü, çapraz ayaklar, somunlar, çanaklar.
    solid.add(box,wood,0,0.302,z,span,0.063,0.36);
    solid.add(box,linen,0,0.34,z,span-0.04,0.022,0.32);
    for (const sign of [-1,1]) {
      for (const slope of [-1,1]) solid.add(box,wood,sign*span*0.36,0.16,z,0.056,0.37,0.046,slope*0.66);
      solid.add(box,colors[0]!,sign*span*0.3,0.35,z,0.19,0.02,0.38);
      solid.add(box,colors[0]!,sign*span*0.3,0.28,z+0.187,0.19,0.15,0.02);
    }
    const count = low ? 4 : Math.floor(span*4);
    for (let i=0;i<count;i++) {
      const x = span*((i+0.5)/count-0.5);
      solid.add(tub,i%2 ? wood : 0xb96835,x,0.393,z,0.165,0.08,0.165);
      solid.add(ball,i%2 ? 0xf0b551 : 0xb83221,x,0.446,z,0.149,0.1,0.139);
      if (high) solid.add(tub,0xae883c,x+0.082,0.415,z+0.086,0.066,0.116,0.066);
    }
  }
  // Direkler, asılı kandiller ve arka kenardaki sarkık bayrak dizisi.
  for (const x of [-1.83,1.83]) {
    for (const z of [-1.8,1.8]) {
      const height = z<0 ? 1.95 : 1.12;
      solid.add(tub,wood,x,height/2,z,0.07,height,0.07);
      solid.add(tub,0x453026,x,height,z,0.165,0.106,0.165);
      glow.add(tub,0xffc04f,x,height+0.138,z,0.143,0.18,0.143);
      solid.add(cone,0x674628,x,height+0.28,z,0.211,0.119,0.211);
    }
    if (winter) {
      for (let j=0;j<3;j++) {
        solid.add(cone,pine,x,0.36+0.29*j,-1.05,0.66-j*0.12,0.79,0.66-j*0.12);
        solid.add(cone,0xe6ece5,x,0.51+0.29*j,-1.05,0.48-j*0.09,0.53,0.48-j*0.09);
      }
    } else {
      // Yatay saman demetlerinin uçları ve iki ip bağı.
      for (let j=0;j<3;j++) {
        const bx=x+(j===2?0:(j-0.5)*0.18), by=j===2?0.263:0.105;
        solid.add(tub,j===1?0xc38b3b:0xe2ae52,bx,by,1.15,0.218,0.65-j*0.025,0.218,Math.PI/2);
        if (!low) for (const offset of [-0.17,0.17])
          solid.add(tub,0x80552d,bx,by,1.15+offset,0.226,0.034,0.226,Math.PI/2);
      }
      if (!low) for(let i=0;i<7;i++) {
        const dx = Math.sin(i*2.4)*0.11;
        solid.add(tub,gold,x+dx,0.64,1.1+i*0.026,0.028,0.63,0.028,0,0,-dx);
        solid.add(ball,0xfbc75a,x+1.3*dx,0.96,1.1+i*0.026,0.09,0.22,0.077,0,0,-dx);
      }
    }
  }
  const flags = long ? 15 : 11;
  const y = (x:number) => 1.51+0.12*x*x;
  for(let i=0;i<flags;i++) {
    const width = 3.66/flags, x = -1.83+width*(i+0.5);
    solid.add(box,wood,x,y(x),-1.8,width*1.11,0.025,0.022,0,0,Math.atan(0.24*x));
    solid.add(cone,colors[i%3]!,x,y(x)-0.15,-1.8,width*0.88,0.32,0.034,0,0,Math.PI);
    if (!low && i%2===0) glow.add(ball,0xffdd74,x,y(x),-1.8,0.095,0.095,0.095);
  }
  for(let i=0;i<(low?3:8);i++) {
    const a = 2.4*i;
    glow.add(cone,i%2 ? 0xff7418 : 0xffc343,0.16*Math.cos(a),0.26,0.16*Math.sin(a),0.18,0.24+(i%3)*0.074,0.18,Math.cos(a)*0.24,0,Math.sin(a)*0.35);
  }
  for(const g of [box,ball,cone,tub]) g.dispose();
  return [solid.bake(),glow.bake()] as const;
}

export class FeastView {
  readonly group = new THREE.Group();
  private readonly solid = new THREE.MeshLambertMaterial({vertexColors:true});
  private readonly glow = new THREE.MeshBasicMaterial({vertexColors:true});
  private meshes: THREE.Mesh[] = [];
  private current?: GameState['events']['feast'];
  private quality?: Quality;
  private time = 0;

  update(state: GameState, quality: Quality, zoom: number, dt: number) {
    const f = state.events.feast;
    if (this.current && (this.current !== f || state.tick >= this.current.until)) this.clear();
    this.group.visible = !!f && state.tick < f.until && zoom < (quality==='low'?44:84);
    if (!this.group.visible || !f) return;
    if (this.current !== f || this.quality !== quality) {
      const b = state.buildings.find(b=>b.type==='town_square');
      if (!b) { this.group.visible = false; return; }
      this.clear();
      this.current=f;
      this.quality=quality;
      this.group.position.set(tileToWorldX(b.x+2),0.027,tileToWorldZ(b.y+2));
      const [solid,glow]=decorations(f.kind,f.size,quality);
      this.meshes=[new THREE.Mesh(solid,this.solid),new THREE.Mesh(glow,this.glow)];
      this.group.add(...this.meshes);
    }
    this.time+=dt;
    const flicker = 1.2 + 0.18*Math.sin(this.time*11) + 0.13*Math.sin(this.time*7);
    this.glow.color.setScalar(flicker);
  }

  private clear() {
    this.current=undefined;
    for(const m of this.meshes) m.geometry.dispose();
    this.group.clear();
    this.meshes=[];
  }

  dispose() {
    this.clear();
    this.solid.dispose();
    this.glow.dispose();
  }
}
