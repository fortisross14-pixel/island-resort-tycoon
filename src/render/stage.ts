import * as THREE from 'three';
import { seaUniforms } from './textures';

const FOV = 30;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const MIN_PITCH = THREE.MathUtils.degToRad(24);
const MAX_PITCH = THREE.MathUtils.degToRad(82);
const START_PITCH = THREE.MathUtils.degToRad(46);

/**
 * Renderer, camera and render-on-demand loop. Pass 9: a long-lens perspective camera that orbits
 * freely round the point it looks at (any angle, any tilt), eased zoom, tone mapping, and a sun
 * whose shadow map follows the view so shadows stay crisp on a big island.
 */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  /** World point the camera looks at. */
  readonly target = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private needsRender = true;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private sunOffset = new THREE.Vector3(-8, 20, 12);
  private lightKey = '';
  private minutes = 12 * 60;
  /** 0 by day, 1 at full night: windows glow and the HUD tint deepens. */
  night = 0;
  /** 0 clear sky … 1 heavy cloud (set by the weather). */
  private overcast = 0;
  private frameHooks: Array<(dt: number) => boolean> = [];
  private lastFrame = 0;
  /** Tiles across that the default zoom should fit (see setFit). */
  private fit = 10;
  /** World units visible vertically at the target, now and where a wheel zoom is heading. */
  private span = 15;
  private spanGoal = 15;
  private zoomPoint: { x: number; y: number } | null = null;
  private yaw = Math.PI / 4;
  private yawGoal = Math.PI / 4;
  private pitch = START_PITCH;
  private glide: { x: number; z: number } | null = null;
  private bounds = { minX: -4, maxX: 14, minZ: -4, maxZ: 14 };
  private islandSize = 20;
  /** Height of the ground at a point, for picking on hills. */
  groundHeight: ((x: number, z: number) => number) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Phones: 1.5× is sharp enough and a third fewer pixels than 2× (Pass 3 audit).
    const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, touch ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral keeps the palette's own colours and only rolls off the brightest highlights.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene.background = new THREE.Color('#7fd3e0');
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 600);
    this.scene.fog = new THREE.Fog('#7fd3e0', 120, 260);

    this.hemi = new THREE.HemisphereLight('#fff6e0', '#4a8a9a', 1.6);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(touch ? 1536 : 2560, touch ? 1536 : 2560);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2.5;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 220;
    this.scene.add(sun, sun.target);
    this.sun = sun;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    const loop = (now: number) => {
      const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.25) : 0;
      this.lastFrame = now;
      if (this.moveCamera(dt)) this.needsRender = true;
      for (const hook of this.frameHooks) if (hook(dt)) this.needsRender = true;
      if (this.needsRender) {
        this.needsRender = false;
        this.renderer.render(this.scene, this.camera);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Run every animation frame with the real seconds elapsed; return true to draw this frame. */
  onFrame(hook: (dt: number) => boolean): void {
    this.frameHooks.push(hook);
  }

  // ---------- light ----------

  /** Light for a time of day (game minutes): warm dawn, bright noon, golden evening, blue night. */
  setTimeOfDay(minutes: number): void {
    this.minutes = minutes;
    this.relight();
  }

  /** Cloud cover, 0–1: softer, greyer light. */
  setOvercast(v: number): void {
    this.overcast = v;
    this.relight();
  }

  private relight(): void {
    const key = `${Math.floor(this.minutes / 5)}|${this.overcast.toFixed(2)}`;
    if (key === this.lightKey) return;
    this.lightKey = key;
    const h = this.minutes / 60;
    const a = lerpKeys(LIGHT_KEYS, h);
    const o = this.overcast;
    const grey = new THREE.Color('#aebfc8');
    this.sun.color.set(a.sun).lerp(grey, o * 0.6);
    this.sun.intensity = a.sunI * (1 - o * 0.72);
    this.hemi.color.set(a.sky).lerp(grey, o * 0.5);
    this.hemi.groundColor.set(a.ground);
    this.hemi.intensity = a.hemiI * (1 - o * 0.12);
    const bg = (this.scene.background as THREE.Color).set(a.bg).lerp(grey, o * 0.55 * (1 - a.night * 0.7));
    (this.scene.fog as THREE.Fog).color.copy(bg);
    this.night = a.night;
    // The sun swings from east to west across the day, lower at both ends.
    const swing = THREE.MathUtils.clamp((h - 15) / 8, -1, 1);
    const ang = swing * 0.9;
    this.sunOffset.set(-9 * Math.cos(ang) - 13 * Math.sin(ang), 20 - Math.abs(swing) * 7, 13 * Math.cos(ang) - 9 * Math.sin(ang));
    seaUniforms.uSunDir.value.copy(this.sunOffset).normalize();
    seaUniforms.uSunColor.value.copy(this.sun.color).multiplyScalar(Math.min(1, this.sun.intensity / 2));
    this.placeSun();
    this.requestRender();
  }

  /** Keep the shadow map over what's on screen, moved in whole texels so edges don't crawl. */
  private placeSun(): void {
    const cam = this.sun.shadow.camera;
    const aspect = Math.max(1, this.camera.aspect);
    const half = Math.min(this.islandSize * 0.72 + 4, Math.max(9, this.span * (0.62 + aspect * 0.32)));
    if (Math.abs(cam.right - half) > half * 0.02) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.updateProjectionMatrix();
    }
    const texel = (half * 2) / this.sun.shadow.mapSize.x;
    // Look a little past the target: there's more ground behind it than in front.
    const ahead = this.span * 0.12;
    const x = Math.round((this.target.x - Math.sin(this.yaw) * ahead) / texel) * texel;
    const z = Math.round((this.target.z - Math.cos(this.yaw) * ahead) / texel) * texel;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.copy(this.sunOffset).normalize().multiplyScalar(100).add(this.sun.target.position);
    this.sun.target.updateMatrixWorld();
  }

  // ---------- camera ----------

  /** Turn and tilt by hand (radians). */
  orbit(dYaw: number, dPitch: number): void {
    this.yaw += dYaw;
    this.yawGoal = this.yaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, MIN_PITCH, MAX_PITCH);
    this.place();
  }

  /** Turn the view an eighth round the point it looks at (+1 clockwise, -1 the other way). */
  turn(dir: 1 | -1, animate = true): void {
    this.yawGoal += (dir * Math.PI) / 4;
    if (!animate) this.yaw = this.yawGoal;
    this.place();
  }

  /** Which way the camera looks from, in radians. */
  /** World units visible from top to bottom at the point looked at. */
  get viewSpan(): number {
    return this.span;
  }

  get heading(): number {
    return this.yaw;
  }

  private moveCamera(dt: number): boolean {
    let moved = false;
    const ease = 1 - Math.exp(-dt * 11);
    if (Math.abs(this.yawGoal - this.yaw) > 1e-3) {
      this.yaw += (this.yawGoal - this.yaw) * ease;
      moved = true;
    }
    if (Math.abs(this.spanGoal - this.span) > this.span * 1e-3) {
      const p = this.zoomPoint;
      const before = p && this.groundAt(p.x, p.y);
      this.span += (this.spanGoal - this.span) * ease;
      this.place();
      const after = p && this.groundAt(p.x, p.y);
      if (before && after) this.lookAt(this.target.x + before.x - after.x, this.target.z + before.z - after.z);
      moved = true;
    }
    if (this.glide) {
      const dx = this.glide.x - this.target.x;
      const dz = this.glide.z - this.target.z;
      const k = 1 - Math.exp(-dt * 6);
      const g = this.glide;
      this.lookAt(this.target.x + dx * k, this.target.z + dz * k);
      this.glide = Math.hypot(dx, dz) < 0.03 ? null : g;
      moved = true;
    }
    if (moved) this.place();
    return moved;
  }

  /** Put the camera where yaw, tilt, zoom and target say. */
  private place(): void {
    const dist = this.span / (2 * TAN);
    const flat = Math.cos(this.pitch) * dist;
    this.camera.position.set(this.target.x + Math.sin(this.yaw) * flat, this.target.y + Math.sin(this.pitch) * dist, this.target.z + Math.cos(this.yaw) * flat);
    this.camera.near = Math.max(0.5, dist * 0.15);
    this.camera.far = dist * 3 + 500;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    // Haze starts behind the island, however far out you are.
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist + this.islandSize * 0.9 + 10;
    fog.far = fog.near + 130 + this.islandSize;
    this.placeSun();
    this.requestRender();
  }

  /** A step of `d` tiles towards the camera on the ground (to nudge framing). */
  towardCamera(d: number): { x: number; z: number } {
    return { x: Math.sin(this.yaw) * d, z: Math.cos(this.yaw) * d };
  }

  /** Haze and shadows for an island this size. */
  setHorizon(size: number): void {
    this.islandSize = size;
    this.place();
  }

  /** World units per screen pixel at the point the camera looks at (for labels that keep their size). */
  unitsPerPixel(): number {
    return this.span / (this.canvas.clientHeight || window.innerHeight);
  }

  /** Make the default zoom fit an island `tiles` across. */
  setFit(tiles: number): void {
    this.fit = tiles;
    const aspect = this.camera.aspect;
    // On narrow (portrait) screens show more height so the whole island fits across.
    this.span = this.spanGoal = aspect < 1 ? (tiles * 1.5) / aspect : tiles * 1.25;
    this.place();
  }

  setBounds(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  lookAt(x: number, z: number): void {
    this.glide = null;
    this.target.set(
      THREE.MathUtils.clamp(x, this.bounds.minX, this.bounds.maxX),
      0,
      THREE.MathUtils.clamp(z, this.bounds.minZ, this.bounds.maxZ),
    );
    this.place();
  }

  /** Slide over to a point. */
  glideTo(x: number, z: number): void {
    this.glide = {
      x: THREE.MathUtils.clamp(x, this.bounds.minX, this.bounds.maxX),
      z: THREE.MathUtils.clamp(z, this.bounds.minZ, this.bounds.maxZ),
    };
  }

  requestRender(): void {
    this.needsRender = true;
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.place();
  }

  private aim(clientX: number, clientY: number): THREE.Ray {
    const rect = this.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    return this.raycaster.ray;
  }

  /** The line of sight through a screen point. */
  rayAt(clientX: number, clientY: number): THREE.Ray {
    return this.aim(clientX, clientY).clone();
  }

  /** Point under a screen position on the horizontal plane at height `y` (sea level by default). */
  groundAt(clientX: number, clientY: number, y = 0): THREE.Vector3 | null {
    return this.aim(clientX, clientY).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }

  /** Point under a screen position on the island itself, hills included. */
  terrainAt(clientX: number, clientY: number): THREE.Vector3 | null {
    const ray = this.aim(clientX, clientY).clone();
    const top = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.2), new THREE.Vector3());
    const h = this.groundHeight;
    if (!top || !h) return this.groundAt(clientX, clientY);
    // March down the ray from above the highest hill until it goes under the ground.
    const step = Math.max(0.05, 0.12 / Math.max(0.2, -ray.direction.y));
    const p = top.clone();
    for (let i = 0; i < 400; i++) {
      const y = Math.max(-0.4, h(p.x, p.z));
      if (p.y <= y) return p.setY(y);
      p.addScaledVector(ray.direction, Math.min(step, Math.max(0.02, (p.y - y) * 0.5)));
    }
    return p;
  }

  /** Pan so the ground point under (x0,y0) ends up under (x1,y1). */
  panScreen(x0: number, y0: number, x1: number, y1: number): void {
    const a = this.groundAt(x0, y0);
    const b = this.groundAt(x1, y1);
    if (!a || !b) return;
    this.lookAt(this.target.x + (a.x - b.x), this.target.z + (a.z - b.z));
  }

  /** Zoom by a factor, keeping the ground point under (cx,cy) fixed. `smooth` eases it (mouse wheel). */
  zoomAt(factor: number, cx: number, cy: number, smooth = false): void {
    const wide = Math.max(this.bounds.maxX - this.bounds.minX, this.bounds.maxZ - this.bounds.minZ);
    const max = Math.max(this.fit * 1.4, (wide * 1.15) / Math.min(1, this.camera.aspect));
    this.spanGoal = THREE.MathUtils.clamp(this.spanGoal / factor, 4.5, max);
    this.zoomPoint = { x: cx, y: cy };
    if (smooth) return this.requestRender();
    const before = this.groundAt(cx, cy);
    this.span = this.spanGoal;
    this.place();
    const after = this.groundAt(cx, cy);
    if (before && after) this.lookAt(this.target.x + (before.x - after.x), this.target.z + (before.z - after.z));
  }
}

interface LightKey {
  h: number;
  sun: string;
  sunI: number;
  sky: string;
  ground: string;
  hemiI: number;
  bg: string;
  night: number;
}

/** Keyframes by hour. Noon matches the original fixed lighting. */
const LIGHT_KEYS: LightKey[] = [
  { h: 7, sun: '#ffd0a8', sunI: 2.3, sky: '#ffe8d6', ground: '#4a7f96', hemiI: 1.45, bg: '#86cbdc', night: 0 },
  { h: 9, sun: '#ffeacc', sunI: 2.8, sky: '#fff3de', ground: '#4a8a9a', hemiI: 1.55, bg: '#7fd3e0', night: 0 },
  { h: 11, sun: '#fff1d6', sunI: 3.0, sky: '#fff6e0', ground: '#4a8a9a', hemiI: 1.5, bg: '#7fd3e0', night: 0 },
  { h: 16, sun: '#fff1d6', sunI: 3.0, sky: '#fff6e0', ground: '#4a8a9a', hemiI: 1.5, bg: '#7fd3e0', night: 0 },
  { h: 18.5, sun: '#ffc27a', sunI: 2.5, sky: '#ffe0b8', ground: '#5a7f96', hemiI: 1.4, bg: '#8cc9d6', night: 0.1 },
  { h: 20, sun: '#ff8a6a', sunI: 1.1, sky: '#d8b4d8', ground: '#3d5a80', hemiI: 1.1, bg: '#6a8fb8', night: 0.5 },
  { h: 21.5, sun: '#8fa8ff', sunI: 0.55, sky: '#8a9ad8', ground: '#253a66', hemiI: 0.85, bg: '#3a5684', night: 0.9 },
  { h: 24, sun: '#8fa8ff', sunI: 0.5, sky: '#8090d0', ground: '#22355e', hemiI: 0.8, bg: '#334c7a', night: 1 },
];

function lerpKeys(keys: LightKey[], h: number): LightKey {
  if (h <= keys[0].h) return keys[0];
  const last = keys[keys.length - 1];
  if (h >= last.h) return last;
  let i = 0;
  while (keys[i + 1].h < h) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const t = (h - a.h) / (b.h - a.h);
  const col = (x: string, y: string) => '#' + new THREE.Color(x).lerp(new THREE.Color(y), t).getHexString();
  const num = (x: number, y: number) => x + (y - x) * t;
  return {
    h,
    sun: col(a.sun, b.sun),
    sunI: num(a.sunI, b.sunI),
    sky: col(a.sky, b.sky),
    ground: col(a.ground, b.ground),
    hemiI: num(a.hemiI, b.hemiI),
    bg: col(a.bg, b.bg),
    night: num(a.night, b.night),
  };
}
