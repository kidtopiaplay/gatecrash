// Pooled props of a level: paper blocks and paint pots, run-through banners, pellets,
// confetti, the fork divider and the picture on its scaffold.

import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  type Scene,
} from 'three';
import type { Picture } from '../data/pictures.js';
import type { Op, OpSigns } from '../sim/ops.js';
import { drawBanner, drawBlockFace, drawPicture, makeCanvas } from './paint.js';
import { outlineMaterial, toon } from './world.js';

// ---- blocks and pots -------------------------------------------------------------------

export class BlockView {
  readonly group = new Group();
  readonly canvas = makeCanvas(128, 128);
  readonly texture: CanvasTexture;
  private readonly mesh: Mesh;
  private readonly outline: Mesh;
  private readonly pot: Mesh;
  private readonly potOutline: Mesh;
  blockId = -1;
  lastHp = -2;
  lastPainted = -1;
  /** Burst animation, 0..1, or -1 when not bursting. */
  burstT = -1;
  /** Skid aside after a clip. */
  skid = 0;
  skidDir = 1;
  paint = '#ffd23f';

  constructor(scene: Scene) {
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    const mat = new MeshToonMaterial({ map: this.texture, color: '#ffffff' });
    const box = new BoxGeometry(1, 1.5, 1.5);
    box.translate(0, 0.75, 0);
    this.mesh = new Mesh(box, mat);
    this.outline = new Mesh(box, outlineMaterial(0.05));
    const potGeo = new CylinderGeometry(0.62, 0.5, 1.3, 16);
    potGeo.translate(0, 0.65, 0);
    this.pot = new Mesh(potGeo, mat);
    this.potOutline = new Mesh(potGeo, outlineMaterial(0.05));
    this.group.add(this.outline, this.mesh, this.potOutline, this.pot);
    this.group.visible = false;
    scene.add(this.group);
  }

  show(id: number, kind: 'block' | 'pot', w: number, paint: string): void {
    this.blockId = id;
    this.lastHp = -2;
    this.lastPainted = -1;
    this.burstT = -1;
    this.skid = 0;
    this.paint = paint;
    this.group.visible = true;
    this.group.scale.set(1, 1, 1);
    this.group.rotation.set(0, 0, 0);
    const isPot = kind === 'pot';
    this.mesh.visible = this.outline.visible = !isPot;
    this.pot.visible = this.potOutline.visible = isPot;
    if (isPot) {
      this.pot.scale.set(w / 1.24, 1, w / 1.24);
      this.potOutline.scale.copy(this.pot.scale);
    } else {
      this.mesh.scale.set(w, 1, 1);
      this.outline.scale.copy(this.mesh.scale);
    }
  }

  redraw(hp: number | null, painted: number): void {
    const key = hp ?? -1;
    const p = Math.round(painted * 8);
    if (key === this.lastHp && p === this.lastPainted) return;
    this.lastHp = key;
    this.lastPainted = p;
    drawBlockFace(this.canvas, hp, painted, this.paint);
    this.texture.needsUpdate = true;
  }

  hide(): void {
    this.group.visible = false;
    this.blockId = -1;
  }
}

// ---- banners ---------------------------------------------------------------------------

export class BannerView {
  readonly group = new Group();
  readonly canvas = makeCanvas(320, 200);
  readonly texture: CanvasTexture;
  private readonly sheet: Mesh;
  private readonly halo: Mesh;
  private readonly poles: Mesh[] = [];
  gateId = -1;
  option = -1;
  row = 0;
  rise = 0;
  /** -1 standing; 0..1 tearing (chosen) or folding (not chosen). */
  fall = -1;
  torn = false;
  width = 5;

  constructor(scene: Scene) {
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.sheet = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: this.texture, transparent: true, side: DoubleSide, alphaTest: 0.05 }));
    this.halo = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0, depthWrite: false }));
    this.halo.position.z = -0.05;
    const poleGeo = new CylinderGeometry(0.09, 0.11, 4.2, 6);
    poleGeo.translate(0, 2.1, 0);
    const poleMat = toon('#f5efe2');
    for (let i = 0; i < 2; i++) {
      const p = new Mesh(poleGeo, poleMat);
      p.add(new Mesh(poleGeo, outlineMaterial(0.04)));
      this.poles.push(p);
      this.group.add(p);
    }
    this.group.add(this.halo, this.sheet);
    this.group.visible = false;
    scene.add(this.group);
  }

  show(gateId: number, option: number, row: number, ops: readonly Op[], signs: OpSigns, tint: string, x: number, z: number, width: number): void {
    this.gateId = gateId;
    this.option = option;
    this.row = row;
    this.rise = 0;
    this.fall = -1;
    this.torn = false;
    this.width = width;
    drawBanner(this.canvas, ops, signs, tint);
    this.texture.needsUpdate = true;
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, 0, 0);
    this.group.visible = true;
    const h = width * (200 / 320);
    this.sheet.scale.set(width, h, 1);
    this.sheet.position.set(0, 1.6 + h / 2, 0);
    this.halo.scale.set(width * 1.12, h * 1.18, 1);
    this.halo.position.set(0, 1.6 + h / 2, -0.05);
    this.poles[0]!.position.set(-width / 2 + 0.1, 0, 0);
    this.poles[1]!.position.set(width / 2 - 0.1, 0, 0);
    for (const p of this.poles) p.scale.set(1, (1.6 + h + 0.2) / 4.2, 1);
    this.sheet.visible = true;
  }

  /** Animate: rise from the ground, glow when the paper hat is lined up, tear or fold. */
  update(dt: number, glow: boolean, calm: boolean): void {
    this.rise = Math.min(1, this.rise + dt * (calm ? 4 : 2.2));
    const r = calm ? this.rise : easeOutBack(this.rise);
    let sy = r;
    if (this.fall >= 0) {
      this.fall = Math.min(1, this.fall + dt * 2.5);
      if (this.torn) {
        this.sheet.visible = false;
      } else {
        // Fold down flat onto the road.
        this.group.rotation.x = -this.fall * (Math.PI / 2) * 0.9;
      }
      if (this.fall >= 1 && this.torn) sy = Math.max(0, 1 - (this.fall - 1));
    }
    this.group.scale.set(1, Math.max(0.001, sy), 1);
    const haloMat = this.halo.material as MeshBasicMaterial;
    const target = glow && this.fall < 0 ? 0.85 : 0;
    haloMat.opacity += (target - haloMat.opacity) * Math.min(1, dt * 10);
    this.halo.visible = haloMat.opacity > 0.02;
  }

  hide(): void {
    this.group.visible = false;
    this.gateId = -1;
  }
}

// ---- pellets and confetti --------------------------------------------------------------

interface Particle {
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  rot: number;
  /** Pellets fly to a target instead of falling. */
  tx: number;
  ty: number;
  tz: number;
  pellet: boolean;
}

export class Particles {
  private readonly pellets: InstancedMesh;
  private readonly confetti: InstancedMesh;
  private readonly p: Particle[] = [];
  private readonly c: Particle[] = [];
  private pHead = 0;
  private cHead = 0;
  private readonly tmp = new Object3D();
  private readonly color = new Color();

  constructor(scene: Scene) {
    this.pellets = new InstancedMesh(new SphereGeometry(0.12, 6, 4), new MeshBasicMaterial({ color: '#ffffff' }), 160);
    this.confetti = new InstancedMesh(new PlaneGeometry(0.22, 0.12), new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide }), 360);
    for (const m of [this.pellets, this.confetti]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      scene.add(m);
    }
    for (let i = 0; i < 160; i++) {
      this.p.push(blank());
      this.pellets.setColorAt(i, this.color.set('#ffffff'));
    }
    for (let i = 0; i < 360; i++) {
      this.c.push(blank());
      this.confetti.setColorAt(i, this.color.set('#ffffff'));
    }
  }

  pellet(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, color: string): void {
    const i = this.pHead++ % this.p.length;
    const q = this.p[i]!;
    Object.assign(q, { life: 1, x: from.x, y: from.y, z: from.z, tx: to.x, ty: to.y, tz: to.z, pellet: true });
    this.pellets.setColorAt(i, this.color.set(color));
    if (this.pellets.instanceColor) this.pellets.instanceColor.needsUpdate = true;
  }

  burst(x: number, y: number, z: number, colors: readonly string[], n: number): void {
    for (let k = 0; k < n; k++) {
      const i = this.cHead++ % this.c.length;
      const q = this.c[i]!;
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 5;
      Object.assign(q, {
        life: 1,
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: 4 + Math.random() * 6,
        vz: Math.sin(a) * s,
        spin: (Math.random() - 0.5) * 18,
        rot: Math.random() * 6,
        pellet: false,
      });
      this.confetti.setColorAt(i, this.color.set(colors[k % colors.length]!));
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    const tmp = this.tmp;
    this.p.forEach((q, i) => {
      if (q.life <= 0) {
        hideAt(this.pellets, i, tmp);
        return;
      }
      q.life -= dt * 4.5;
      const k = 1 - Math.max(0, q.life);
      tmp.position.set(q.x + (q.tx - q.x) * k, q.y + (q.ty - q.y) * k + Math.sin(k * Math.PI) * 0.6, q.z + (q.tz - q.z) * k);
      tmp.scale.setScalar(q.life > 0 ? 1 : 0);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      this.pellets.setMatrixAt(i, tmp.matrix);
    });
    this.c.forEach((q, i) => {
      if (q.life <= 0) {
        hideAt(this.confetti, i, tmp);
        return;
      }
      q.life -= dt * 0.8;
      q.vy -= 14 * dt;
      q.vx *= 0.98;
      q.vz *= 0.98;
      q.x += q.vx * dt;
      q.y = Math.max(0.05, q.y + q.vy * dt);
      q.z += q.vz * dt;
      q.rot += q.spin * dt;
      tmp.position.set(q.x, q.y, q.z);
      tmp.rotation.set(q.rot, q.rot * 0.7, 0);
      tmp.scale.setScalar(q.life > 0 ? 1 : 0);
      tmp.updateMatrix();
      this.confetti.setMatrixAt(i, tmp.matrix);
    });
    this.pellets.instanceMatrix.needsUpdate = true;
    this.confetti.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const q of this.p) q.life = 0;
    for (const q of this.c) q.life = 0;
  }
}

function blank(): Particle {
  return { life: 0, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, rot: 0, tx: 0, ty: 0, tz: 0, pellet: false };
}

function hideAt(m: InstancedMesh, i: number, tmp: Object3D): void {
  tmp.position.set(0, -50, 0);
  tmp.scale.setScalar(0);
  tmp.updateMatrix();
  m.setMatrixAt(i, tmp.matrix);
}

// ---- fork divider ----------------------------------------------------------------------

export class Divider {
  readonly mesh: Mesh;
  constructor(scene: Scene) {
    const geo = new BoxGeometry(0.35, 0.9, 1);
    geo.translate(0, 0.45, 0);
    this.mesh = new Mesh(geo, toon('#f5efe2'));
    this.mesh.add(new Mesh(geo, outlineMaterial(0.04)));
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  show(d0: number, d1: number): void {
    this.mesh.visible = true;
    this.mesh.scale.set(1, 1, d1 - d0);
    this.mesh.position.set(0, 0, -(d0 + d1) / 2);
  }
  hide(): void {
    this.mesh.visible = false;
  }
}

// ---- the picture on its scaffold -------------------------------------------------------

export class PictureView {
  readonly group = new Group();
  readonly canvas = makeCanvas(512, 384);
  readonly texture: CanvasTexture;
  private pic: Picture | null = null;
  private lastShare = -1;

  constructor(scene: Scene) {
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    const W = 14;
    const H = 10.5;
    const sheet = new Mesh(new PlaneGeometry(W, H), new MeshBasicMaterial({ map: this.texture }));
    sheet.position.set(0, 1.6 + H / 2, 0);
    const wood = toon('#e8c79a');
    const post = new BoxGeometry(0.4, H + 2.2, 0.4);
    post.translate(0, (H + 2.2) / 2, 0);
    for (const x of [-W / 2 - 0.3, W / 2 + 0.3]) {
      const p = new Mesh(post, wood);
      p.position.set(x, 0, -0.1);
      p.add(new Mesh(post, outlineMaterial(0.05)));
      this.group.add(p);
    }
    const plankGeo = new BoxGeometry(W + 1.4, 0.35, 0.9);
    for (const y of [0.9, 1.4]) {
      const plank = new Mesh(plankGeo, wood);
      plank.position.set(0, y, 0.6);
      plank.add(new Mesh(plankGeo, outlineMaterial(0.05)));
      this.group.add(plank);
    }
    this.group.add(sheet);
    this.group.visible = false;
    scene.add(this.group);
  }

  show(pic: Picture, z: number): void {
    this.pic = pic;
    this.lastShare = -1;
    this.group.position.set(0, 0, z);
    this.group.visible = true;
    this.draw(0);
  }

  draw(share: number): void {
    if (!this.pic) return;
    const q = Math.round(share * 200);
    if (q === this.lastShare) return;
    this.lastShare = q;
    drawPicture(this.canvas, this.pic, share, { grid: true });
    this.texture.needsUpdate = true;
  }

  hide(): void {
    this.group.visible = false;
  }
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
