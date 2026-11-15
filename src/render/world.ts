// The coloring-book world: renderer, camera, light, the paper ground (one shader plane
// that follows the camera, with the paint splats and bridges in uniforms) and the pencil
// props along the road. No shadow maps, no post-processing (design §12).

import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DynamicDrawUsage,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REGION_PALETTES, type RegionPalette } from './paint.js';
import type { RegionId } from '../data/levels.js';
import { BRIDGE_HALF, ROAD_HALF } from '../sim/run.js';

export const MAX_SPLATS = 24;
const PAPER = new Color('#fbf8f1');

let toonRamp: DataTexture | null = null;
/** A three-step toon ramp, built in code (no texture file). */
export function toonGradient(): DataTexture {
  if (toonRamp) return toonRamp;
  const data = new Uint8Array([150, 215, 255]);
  toonRamp = new DataTexture(data, 3, 1, RedFormat);
  toonRamp.minFilter = NearestFilter;
  toonRamp.magFilter = NearestFilter;
  toonRamp.needsUpdate = true;
  return toonRamp;
}

export function toon(color: string | Color, extra: Partial<ConstructorParameters<typeof MeshToonMaterial>[0]> = {}): MeshToonMaterial {
  return new MeshToonMaterial({ color, gradientMap: toonGradient(), ...extra });
}

/** Inverted-hull outline material: back faces pushed out along the normal. */
export function outlineMaterial(thickness: number, color = '#3d4258'): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color, side: 1 /* BackSide */ });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n transformed += normalize(normal) * ${thickness.toFixed(3)};`,
    );
  };
  return m;
}

const groundVert = /* glsl */ `
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const groundFrag = /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uGrass;
uniform vec3 uRoad;
uniform vec3 uWater;
uniform vec3 uFog;
uniform vec2 uFogRange;
uniform float uRoadHalf;
uniform float uBridgeHalf;
uniform vec4 uSplats[${MAX_SPLATS}];
uniform vec3 uSplatColors[${MAX_SPLATS}];
uniform vec4 uBridges[3];
uniform vec2 uFork;
varying vec3 vWorld;
varying float vDepth;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  vec2 p = vWorld.xz;
  float ax = abs(p.x);
  float grain = noise(p * 3.0) * 0.04 + noise(p * 0.4) * 0.03;
  vec3 col = uPaper - grain;
  float pencil = 0.0;

  // Bridges: water either side of a narrow deck.
  float onBridge = 0.0;
  for (int i = 0; i < 3; i++) {
    vec4 b = uBridges[i];
    if (b.y > b.x && -p.y >= b.x && -p.y <= b.y) onBridge = 1.0;
  }
  float roadW = mix(uRoadHalf, uBridgeHalf, onBridge);

  bool road = ax < roadW;
  // Paint: within a splat the paper takes color, with a ragged pencil-crayon edge.
  float paint = 0.0;
  vec3 paintCol = uGrass;
  for (int i = 0; i < ${MAX_SPLATS}; i++) {
    vec4 s = uSplats[i];
    if (s.z <= 0.0) continue;
    float d = length(p - s.xy) / s.z;
    float edge = 1.0 - smoothstep(0.75, 1.0, d + (noise(p * 2.2 + s.xy) - 0.5) * 0.35);
    if (edge > paint) { paint = edge; paintCol = uSplatColors[i]; }
  }

  if (onBridge > 0.5 && !road) {
    // Water: blue paper with pencil ripples.
    col = mix(uPaper, uWater, 0.75);
    pencil = smoothstep(0.92, 0.98, sin(p.y * 1.4 + noise(p) * 3.0)) * 0.35;
  } else if (road) {
    vec3 roadCol = onBridge > 0.5 ? vec3(0.86, 0.72, 0.55) : uRoad;
    col = mix(col, roadCol, 0.55 + 0.45 * paint);
    if (onBridge > 0.5) pencil += smoothstep(0.9, 0.97, fract(p.y * 0.8)) * 0.35;
    // Pencil edge lines and a dashed centre while a fork divides the road.
    pencil += smoothstep(0.12, 0.0, abs(ax - roadW + 0.12)) * 0.75;
    if (-p.y > uFork.x && -p.y < uFork.y) pencil += smoothstep(0.1, 0.0, ax) * step(0.5, fract(p.y * 0.35)) * 0.7;
  } else {
    // Grass: blank paper with sketchy hatching until paint arrives.
    float hatch = smoothstep(0.86, 0.96, fract((p.x + p.y) * 1.1 + noise(p * 0.7) * 0.8));
    col = mix(col, uGrass, paint * 0.95);
    pencil += hatch * 0.16 * (1.0 - paint);
  }
  col = mix(col, vec3(0.29, 0.31, 0.39), clamp(pencil, 0.0, 0.9));
  float fog = smoothstep(uFogRange.x, uFogRange.y, vDepth);
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
  #include <colorspace_fragment>
}`;

export interface Splat {
  x: number;
  d: number;
  r: number;
  color: Color;
}

export class World {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(55, 1, 0.5, 220);
  palette: RegionPalette = REGION_PALETTES.meadow;
  private readonly ground: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly splats: Splat[] = [];
  private splatHead = 0;
  private readonly props: InstancedMesh;
  private readonly propOutline: InstancedMesh;
  private readonly propSlots: { x: number; d: number; kind: number; colored: boolean; scale: number }[] = [];
  private readonly propColors: Color[] = [];
  private readonly tmp = new Object3D();
  private readonly hemi: HemisphereLight;
  /** Scales the camera's distance so the road keeps ~90% of a narrow screen (§10). */
  private distanceScale = 1;
  private nudge = 0;
  private smoothTail = 0;
  private bridges: { d0: number; d1: number }[] = [];
  renderScale = 1;
  width = 1;
  height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.scene.background = PAPER.clone();
    this.scene.fog = new Fog(PAPER.clone(), 60, 115);

    this.hemi = new HemisphereLight('#ffffff', '#c9c2b0', 1.6);
    this.scene.add(this.hemi);
    const sun = new DirectionalLight('#ffffff', 1.6);
    sun.position.set(-6, 14, 8);
    this.scene.add(sun);

    const mat = new ShaderMaterial({
      vertexShader: groundVert,
      fragmentShader: groundFrag,
      uniforms: {
        uPaper: { value: PAPER.clone() },
        uGrass: { value: new Color() },
        uRoad: { value: new Color() },
        uWater: { value: new Color() },
        uFog: { value: PAPER.clone() },
        uFogRange: { value: new Vector2(60, 115) },
        uRoadHalf: { value: ROAD_HALF },
        uBridgeHalf: { value: BRIDGE_HALF },
        uSplats: { value: Array.from({ length: MAX_SPLATS }, () => new Vector4(0, 0, 0, 0)) },
        uSplatColors: { value: Array.from({ length: MAX_SPLATS }, () => new Color()) },
        uBridges: { value: Array.from({ length: 3 }, () => new Vector4(0, 0, 0, 0)) },
        uFork: { value: new Vector2(0, 0) },
      },
    });
    this.ground = new Mesh(new PlaneGeometry(220, 260, 1, 1), mat);
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(this.ground);

    // Props: round bushes and pointy trees, white paper with pencil outlines until a splat
    // of paint reaches them.
    const tree = mergeGeometries([
      new CylinderGeometry(0.18, 0.24, 1.2, 6).translate(0, 0.6, 0).toNonIndexed(),
      new ConeGeometry(1, 2.4, 7).translate(0, 2.2, 0).toNonIndexed(),
      new IcosahedronGeometry(0.75, 0).translate(0.9, 0.55, 0.4),
    ]);
    if (!tree) throw new Error('prop geometry');
    const N = 70;
    this.props = new InstancedMesh(tree, toon('#ffffff'), N);
    this.propOutline = new InstancedMesh(tree, outlineMaterial(0.07), N);
    this.props.instanceMatrix.setUsage(DynamicDrawUsage);
    this.propOutline.instanceMatrix = this.props.instanceMatrix;
    this.props.frustumCulled = false;
    this.propOutline.frustumCulled = false;
    for (let i = 0; i < N; i++) {
      this.props.setColorAt(i, new Color('#ffffff'));
      this.propSlots.push({ x: 0, d: -999, kind: 0, colored: false, scale: 1 });
      this.propColors.push(new Color('#ffffff'));
    }
    this.scene.add(this.propOutline, this.props);
  }

  setRegion(region: RegionId): void {
    this.palette = REGION_PALETTES[region];
    const u = this.ground.material.uniforms;
    (u.uGrass!.value as Color).set(this.palette.grass);
    (u.uRoad!.value as Color).set(this.palette.road);
    (u.uWater!.value as Color).set(this.palette.water);
    const sky = new Color(this.palette.sky).lerp(PAPER, 0.35);
    (this.scene.background as Color).copy(sky);
    (this.scene.fog as Fog).color.copy(sky);
    (u.uFog!.value as Color).copy(sky);
  }

  reset(): void {
    this.splats.length = 0;
    this.splatHead = 0;
    for (const v of this.ground.material.uniforms.uSplats!.value as Vector4[]) v.set(0, 0, 0, 0);
    for (const v of this.ground.material.uniforms.uBridges!.value as Vector4[]) v.set(0, 0, 0, 0);
    this.setFork(0, 0);
    for (const s of this.propSlots) s.d = -999;
    this.bridges = [];
  }

  setBridges(list: { d0: number; d1: number }[]): void {
    const arr = this.ground.material.uniforms.uBridges!.value as Vector4[];
    let changed = false;
    arr.forEach((v, i) => {
      const b = list[i];
      const x = b ? b.d0 : 0;
      const y = b ? b.d1 : 0;
      if (v.x !== x || v.y !== y) changed = true;
      v.set(x, y, 0, 0);
    });
    this.bridges = list.map((b) => ({ ...b }));
    // No trees standing in the river.
    if (changed) {
      this.propSlots.forEach((p, i) => {
        if (this.inWater(p.d)) this.placeProp(i);
      });
      this.props.instanceMatrix.needsUpdate = true;
    }
  }

  private inWater(d: number): boolean {
    return this.bridges.some((b) => d >= b.d0 - 2 && d <= b.d1 + 2);
  }

  setFork(d0: number, d1: number): void {
    (this.ground.material.uniforms.uFork!.value as Vector2).set(d0, d1);
  }

  /** Paint lands on the paper: the grass around a burst block takes color (§3). */
  addSplat(x: number, d: number, r: number, color: string): void {
    const c = new Color(color);
    const slot = this.splatHead % MAX_SPLATS;
    this.splatHead++;
    const u = this.ground.material.uniforms;
    (u.uSplats!.value as Vector4[])[slot]!.set(x, -d, r, 1);
    (u.uSplatColors!.value as Color[])[slot]!.copy(c);
    this.splats[slot] = { x, d, r, color: c };
    // Props inside the splat take the paint too.
    this.propSlots.forEach((p, i) => {
      if (!p.colored && Math.hypot(p.x - x, p.d - d) < r + 2.5) {
        p.colored = true;
        this.propColors[i]!.set(this.palette.paints[i % this.palette.paints.length]!);
        this.props.setColorAt(i, this.propColors[i]!);
        if (this.props.instanceColor) this.props.instanceColor.needsUpdate = true;
      }
    });
  }

  resize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.applyPixelRatio();
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 62 : 52;
    this.camera.updateProjectionMatrix();
    // Keep ~13.5 road units across the narrow axis at the squad's distance.
    const halfTan = Math.tan((this.camera.fov * Math.PI) / 360) * aspect;
    const needed = 7.2 / halfTan;
    this.distanceScale = Math.max(1, needed / 14);
  }

  applyPixelRatio(): void {
    const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    this.renderer.setPixelRatio(Math.min(dpr, 1.5) * this.renderScale);
  }

  /** A camera nudge as a banner tears (never a shake; dropped with reduced motion). */
  bump(amount: number): void {
    this.nudge = Math.max(this.nudge, amount);
  }

  /**
   * Follow the squad. `focusD` is where the leader is; `lift` raises the camera a little
   * during the approach so the pair reads; `finale` frames the picture instead.
   */
  updateCamera(leaderX: number, d: number, lift: number, squadLen: number, finale: { d: number; k: number } | null, dt: number): void {
    const s = this.distanceScale;
    this.nudge = Math.max(0, this.nudge - dt * 2.5);
    // High and behind, so the whole crowd and a rising pair both fit; a long squad (a big
    // crowd, or a column on a bridge) pulls the camera back to keep its tail in view.
    const tail = Math.min(10, squadLen) * 0.55;
    this.smoothTail += (tail - this.smoothTail) * Math.min(1, dt * 1.5);
    const pos = new Vector3(leaderX * 0.3, (9.6 + lift + this.smoothTail * 0.7) * s, -d + (10 + this.smoothTail) * s + this.nudge * 0.6);
    const look = new Vector3(leaderX * 0.45, 0, -d - 8);
    if (finale) {
      // Frame the whole 14-wide picture whatever the screen's shape, picture in the upper
      // part so the waving squad and the results card fit below it.
      const halfW = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
      const dist = Math.max(16, 8.6 / halfW);
      const fp = new Vector3(0, 6.2, -finale.d + dist);
      const fl = new Vector3(0, this.camera.aspect < 1 ? 3.2 : 4.4, -finale.d);
      pos.lerp(fp, finale.k);
      look.lerp(fl, finale.k);
    }
    this.camera.position.lerp(pos, Math.min(1, dt * 6));
    this.camera.lookAt(look);
    this.ground.position.set(0, 0, this.camera.position.z - 95);
    this.recycleProps(d);
  }

  /** Place the pencil props in slots along both sides, recycled as the road scrolls. */
  private recycleProps(d: number): void {
    const SPAN = 140;
    const N = this.propSlots.length;
    const spacing = (SPAN * 2) / N;
    let dirty = false;
    for (let i = 0; i < N; i++) {
      const slot = this.propSlots[i]!;
      if (slot.d < d - 18 || slot.d === -999) {
        // Next free spot ahead, alternating sides.
        const base = slot.d === -999 ? d - 18 + i * spacing * 0.5 : slot.d + SPAN;
        const side = i % 2 ? 1 : -1;
        const h = hash(i * 13.7 + base);
        slot.d = base;
        slot.x = side * (ROAD_HALF + 2.5 + h * 9);
        slot.scale = 0.7 + hash(base * 0.37 + i) * 0.7;
        slot.colored = false;
        this.propColors[i]!.set('#ffffff');
        // Paint already on the ground colors a prop that arrives inside it.
        for (const s of this.splats) {
          if (s && Math.hypot(slot.x - s.x, slot.d - s.d) < s.r + 2.5) {
            slot.colored = true;
            this.propColors[i]!.set(this.palette.paints[i % this.palette.paints.length]!);
          }
        }
        this.props.setColorAt(i, this.propColors[i]!);
        this.placeProp(i);
        dirty = true;
      }
    }
    if (dirty) {
      this.props.instanceMatrix.needsUpdate = true;
      if (this.props.instanceColor) this.props.instanceColor.needsUpdate = true;
    }
  }

  private placeProp(i: number): void {
    const slot = this.propSlots[i]!;
    this.tmp.position.set(slot.x, 0, -slot.d);
    this.tmp.scale.setScalar(this.inWater(slot.d) ? 0 : slot.scale);
    this.tmp.rotation.set(0, hash(i * 3.1 + slot.d) * 6, 0);
    this.tmp.updateMatrix();
    this.props.setMatrixAt(i, this.tmp.matrix);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}

function hash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
