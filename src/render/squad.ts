// The Dabs: one InstancedMesh for the bodies (eyes in the shader) plus one for the
// outlines, sharing a single instance-matrix buffer — two draw calls for ~300 visible
// Dabs (design §12). Past that, the count carries the truth.
//
// The squad's Dabs follow their formation slots on springs, swaying like a school of fish.
// Dabs that leave (a ÷ split, a clipped block) become spectators: they hop to the roadside
// rail or onto the block they finished, and stay there, waving.

import {
  Color,
  ConeGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Mesh,
  Object3D,
  SphereGeometry,
  type MeshToonMaterial,
  type Scene,
} from 'three';
import { formation, MAX_VISIBLE, visibleCount } from '../sim/formation.js';
import { outlineMaterial, toon } from './world.js';

const SPECTATORS = 140;
const CAPACITY = MAX_VISIBLE + SPECTATORS;
const DAB_COLORS = ['#ff6b6b', '#ffb347', '#ffd23f', '#7ccf5a', '#3fd0c0', '#5ec8f2', '#7f8cff', '#b98cff', '#ff8fc7', '#ff9f6b'];

interface Dab {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** 0..1 scale-in for a newly popped Dab. */
  grow: number;
  phase: number;
}

interface Spectator {
  active: boolean;
  x: number;
  y: number;
  z: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  t: number;
  color: number;
  phase: number;
}

/** A paint drop: a sphere with its top drawn up into a drip-point (§9). */
function dropGeometry(): SphereGeometry {
  const g = new SphereGeometry(0.34, 14, 10);
  const pos = g.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0) {
      const k = y / 0.34;
      const pinch = 1 - k * k * 0.75;
      pos.setX(i, pos.getX(i) * pinch);
      pos.setZ(i, pos.getZ(i) * pinch);
      pos.setY(i, y * (1 + k * k * 0.9));
    } else {
      pos.setY(i, y * 0.88);
    }
  }
  g.computeVertexNormals();
  g.translate(0, 0.3, 0);
  return g;
}

function withEyes(m: MeshToonMaterial): MeshToonMaterial {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        // Two dot eyes on the +z face (the side that faces the camera when a Dab turns round).
        vec2 e1 = vec2(-0.11, 0.36); vec2 e2 = vec2(0.11, 0.36);
        float front = step(0.15, vObj.z);
        float eye = max(1.0 - smoothstep(0.035, 0.05, distance(vObj.xy, e1)), 1.0 - smoothstep(0.035, 0.05, distance(vObj.xy, e2)));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.16, 0.17, 0.24), eye * front);`,
      );
  };
  return m;
}

export class Squad {
  readonly mesh: InstancedMesh;
  readonly outline: InstancedMesh;
  readonly hat: Mesh;
  private readonly dabs: Dab[] = [];
  private readonly spectators: Spectator[] = [];
  private readonly tmp = new Object3D();
  private visible = 0;
  private specHead = 0;
  private lastLeaderX = 0;
  private lastLeaderZ = 0;
  t = 0;
  /** Reduced motion: no sway, a smaller hop (§D). */
  calm = false;

  constructor(scene: Scene) {
    const geo = dropGeometry();
    this.mesh = new InstancedMesh(geo, withEyes(toon('#ffffff')), CAPACITY);
    this.outline = new InstancedMesh(geo, outlineMaterial(0.045), CAPACITY);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.outline.instanceMatrix = this.mesh.instanceMatrix;
    this.mesh.frustumCulled = false;
    this.outline.frustumCulled = false;
    const c = new Color();
    for (let i = 0; i < CAPACITY; i++) {
      this.mesh.setColorAt(i, c.set(DAB_COLORS[i % DAB_COLORS.length]!));
    }
    for (let i = 0; i < MAX_VISIBLE; i++) {
      this.dabs.push({ x: 0, y: 0, z: 0, vx: 0, vz: 0, grow: 1, phase: (i * 2.399) % (Math.PI * 2) });
    }
    for (let i = 0; i < SPECTATORS; i++) {
      this.spectators.push({ active: false, x: 0, y: 0, z: 0, fromX: 0, fromY: 0, fromZ: 0, toX: 0, toY: 0, toZ: 0, t: 1, color: 0, phase: i });
    }
    // The leader's folded paper hat.
    this.hat = new Mesh(new ConeGeometry(0.26, 0.5, 4), toon('#ffffff'));
    const hatOutline = new Mesh(this.hat.geometry, outlineMaterial(0.03));
    this.hat.add(hatOutline);
    scene.add(this.outline, this.mesh, this.hat);
  }

  /** Start a level: n Dabs at the leader's feet, spectators cleared. */
  reset(n: number, leaderX: number, d: number): void {
    this.visible = visibleCount(n);
    const offs = formation(this.visible, 3.2);
    for (let i = 0; i < MAX_VISIBLE; i++) {
      const o = offs[i] ?? { x: 0, back: 0 };
      const dab = this.dabs[i]!;
      dab.x = leaderX + o.x;
      dab.z = -d + o.back;
      dab.vx = 0;
      dab.vz = 0;
      dab.grow = 1;
    }
    for (const s of this.spectators) s.active = false;
    this.lastLeaderX = leaderX;
    this.lastLeaderZ = -d;
  }

  get count(): number {
    return this.visible;
  }

  /** The world position of a squad Dab, for pellets. */
  dabPos(i: number): { x: number; y: number; z: number } {
    const d = this.dabs[Math.min(i, this.visible - 1)] ?? this.dabs[0]!;
    return { x: d.x, y: 0.55, z: d.z };
  }

  /**
   * The squad changed size. Growth pops new Dabs out of existing ones (×3: every Dab gains
   * two twins); shrinkage sends the outermost Dabs off as spectators to `leaveTo`.
   */
  resize(n: number, leaveTo: (i: number) => { x: number; y: number; z: number }): void {
    const next = visibleCount(n);
    if (next > this.visible) {
      for (let i = this.visible; i < next; i++) {
        const parent = this.dabs[i % Math.max(1, this.visible)]!;
        const dab = this.dabs[i]!;
        dab.x = parent.x;
        dab.z = parent.z;
        dab.vx = (Math.sin(i * 7.1) * 0.5 + 0.5) * 2 - 1;
        dab.vz = 1;
        dab.grow = 0;
      }
    } else if (next < this.visible) {
      for (let i = next; i < this.visible; i++) {
        const dab = this.dabs[i]!;
        const to = leaveTo(i - next);
        this.addSpectator(dab.x, dab.z, to, i);
      }
    }
    this.visible = next;
  }

  private addSpectator(x: number, z: number, to: { x: number; y: number; z: number }, color: number): void {
    const s = this.spectators[this.specHead % SPECTATORS]!;
    this.specHead++;
    s.active = true;
    s.fromX = s.x = x;
    s.fromY = s.y = 0;
    s.fromZ = s.z = z;
    s.toX = to.x;
    s.toY = to.y;
    s.toZ = to.z;
    s.t = 0;
    s.color = color;
  }

  /** Spectators within `range` of z are moved along with something that moves (a skidding block). */
  update(dt: number, leaderX: number, d: number, halfWidth: number, mode: 'run' | 'intro' | 'finale', finaleZ: number): void {
    this.t += dt;
    const offs = formation(this.visible, halfWidth);
    const tmp = this.tmp;
    const k = this.calm ? 30 : 9;
    const hopAmp = this.calm ? 0.06 : 0.22;
    // How far the leader moved this frame: followers move with it, then spring.
    const leadDx = leaderX - this.lastLeaderX;
    const leadDz = -d - this.lastLeaderZ;
    this.lastLeaderX = leaderX;
    this.lastLeaderZ = -d;
    for (let i = 0; i < this.visible; i++) {
      const dab = this.dabs[i]!;
      const o = offs[i] ?? { x: 0, back: 0 };
      let tx = leaderX + o.x;
      let tz = -d + o.back;
      let face = Math.PI; // running away from the camera
      if (mode === 'finale') {
        // Line up along the scaffold, facing the camera, waving.
        const row = Math.floor(i / 40);
        const col = i % 40;
        const per = Math.min(40, this.visible - row * 40);
        tx = (col - (per - 1) / 2) * 0.42;
        tz = finaleZ + 2.6 + row * 0.6;
        face = 0;
      } else if (mode === 'intro') {
        face = 0;
      }
      // Springs, in the leader's frame: running forward costs no lag, but a sideways
      // swerve leaves the followers trailing and swinging back like a school of fish.
      const sway = this.calm || mode !== 'run' ? 0 : Math.sin(this.t * 2.2 + dab.phase) * 0.06;
      if (i === 0 || mode !== 'run') {
        if (i === 0) {
          dab.x = tx;
          dab.z = tz;
        } else {
          dab.x += (tx - dab.x) * Math.min(1, dt * 4);
          dab.z += (tz - dab.z) * Math.min(1, dt * 4);
        }
      } else {
        dab.x -= leadDx * Math.min(1, 0.35 + o.back * 0.06);
        dab.z += leadDz;
        const ax = (tx + sway - dab.x) * k;
        const az = (tz - dab.z) * k;
        dab.vx += (ax - dab.vx * 2 * Math.sqrt(k)) * dt;
        dab.vz += (az - dab.vz * 2 * Math.sqrt(k)) * dt;
        dab.x += dab.vx * dt + leadDx;
        dab.z += dab.vz * dt;
      }
      dab.grow = Math.min(1, dab.grow + dt * 3);
      const hopT = this.t * (mode === 'run' ? 9 : 5) + dab.phase;
      const hop = Math.abs(Math.sin(hopT));
      dab.y = hop * hopAmp;
      const squash = 1 - (1 - hop) * (this.calm ? 0.04 : 0.16);
      const s = easeOutBack(dab.grow);
      tmp.position.set(dab.x, dab.y, dab.z);
      tmp.rotation.set(0, face, 0);
      tmp.scale.set(s / Math.sqrt(squash), s * squash, s / Math.sqrt(squash));
      tmp.updateMatrix();
      this.mesh.setMatrixAt(i, tmp.matrix);
      if (i === 0) {
        this.hat.position.set(dab.x, dab.y + 0.98 * s, dab.z);
        this.hat.rotation.set(0.1, Math.PI / 4, 0.12);
      }
    }
    // Hide unused squad slots.
    tmp.scale.setScalar(0);
    tmp.position.set(0, -50, 0);
    tmp.updateMatrix();
    for (let i = this.visible; i < MAX_VISIBLE; i++) this.mesh.setMatrixAt(i, tmp.matrix);

    // Spectators: hop to their spot, then wave.
    for (let j = 0; j < SPECTATORS; j++) {
      const s = this.spectators[j]!;
      const idx = MAX_VISIBLE + j;
      if (!s.active || s.toZ > -d + 30) {
        s.active = false;
        tmp.scale.setScalar(0);
        tmp.position.set(0, -50, 0);
        tmp.updateMatrix();
        this.mesh.setMatrixAt(idx, tmp.matrix);
        continue;
      }
      s.t = Math.min(1, s.t + dt * 1.6);
      const e = s.t;
      s.x = s.fromX + (s.toX - s.fromX) * e;
      s.z = s.fromZ + (s.toZ - s.fromZ) * e;
      s.y = s.fromY + (s.toY - s.fromY) * e + Math.sin(e * Math.PI) * 1.6;
      const wave = s.t >= 1 ? Math.abs(Math.sin(this.t * 6 + s.phase)) * 0.15 : 0;
      tmp.position.set(s.x, s.y + wave, s.z);
      // Face the road (and so, partly, the camera).
      tmp.rotation.set(0, s.toX > 0 ? -Math.PI / 2.4 : Math.PI / 2.4, 0);
      tmp.scale.setScalar(0.9);
      tmp.updateMatrix();
      this.mesh.setMatrixAt(idx, tmp.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
