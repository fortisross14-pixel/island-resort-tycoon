import * as THREE from 'three';
import type { Sky } from '../sim/weather';
import type { Stage } from './stage';
import { groundUniforms } from './textures';

/** Cloud cover per sky, and how hard it rains (0–1). */
const CLOUD: Record<Sky, number> = { sun: 0, heat: 0, cloud: 0.42, rain: 0.72, storm: 1 };
const RAIN: Record<Sky, number> = { sun: 0, heat: 0, cloud: 0, rain: 0.6, storm: 1 };

/**
 * The weather you see (Pass 9): the light greys over, rain falls around the part of the island
 * you're looking at, the ground darkens while it is wet, and storms flash softly now and then.
 */
export class WeatherView {
  private sky: Sky = 'sun';
  private cloud = 0;
  private rain = 0;
  private wet = 0;
  private flash = 0;
  private nextFlash = 6;
  private drops: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Reduced motion: no falling drops and no lightning, only the light and wet ground. */
  still = false;
  /** Lightning has struck (for the sound). */
  onThunder: (() => void) | null = null;

  constructor(
    private stage: Stage,
    lite: boolean,
  ) {
    const n = lite ? 700 : 1500;
    const pos = new Float32Array(n * 6);
    const end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const p = [Math.random(), Math.random(), Math.random()];
      pos.set([...p, ...p], i * 6);
      end[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uSize: { value: 30 }, uAmount: { value: 0 } },
      vertexShader: `
        attribute float aEnd;
        uniform float uTime, uSize, uAmount;
        uniform vec3 uCenter;
        varying float vA;
        void main() {
          // Drops belong to the world, not to the camera: panning moves past them.
          vec3 p = position;
          float speed = 1.5 + position.x * 0.6;
          p.y = fract(p.y - uTime * speed);
          p.x += p.y * 0.12;
          p.xz = fract(p.xz - uCenter.xz / uSize) - 0.5;
          vec3 w = vec3(uCenter.x + p.x * uSize, uCenter.y + p.y * uSize * 0.6, uCenter.z + p.z * uSize);
          w += vec3(0.12, 1.0, 0.0) * aEnd * uSize * 0.028;
          vA = (1.0 - aEnd * 0.9) * step(fract(position.z * 7.13), uAmount);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `
        varying float vA;
        void main() {
          if (vA < 0.02) discard;
          gl_FragColor = vec4(0.86, 0.94, 1.0, vA * 0.5);
        }`,
    });
    this.drops = new THREE.LineSegments(geo, material);
    this.drops.frustumCulled = false;
    this.drops.visible = false;
    this.drops.renderOrder = 5;
    stage.scene.add(this.drops);
  }

  setSky(sky: Sky, now = false): void {
    this.sky = sky;
    if (now) {
      this.cloud = CLOUD[sky];
      this.rain = RAIN[sky];
      this.wet = RAIN[sky] ? 1 : 0;
      this.apply();
    }
  }

  get raining(): boolean {
    return this.rain > 0.15;
  }

  /** Returns true while something moves. */
  update(dt: number): boolean {
    const c = CLOUD[this.sky];
    const r = RAIN[this.sky];
    const step = Math.min(1, dt * 1.2);
    const settled = Math.abs(c - this.cloud) < 0.004 && Math.abs(r - this.rain) < 0.004 && Math.abs((r ? 1 : 0) - this.wet) < 0.01;
    this.cloud = settled ? c : this.cloud + (c - this.cloud) * step;
    this.rain = settled ? r : this.rain + (r - this.rain) * step;
    // The ground dries slowly.
    this.wet = settled ? (r ? 1 : 0) : this.wet + ((r ? 1 : 0) - this.wet) * Math.min(1, dt * (r ? 1 : 0.25));
    if (this.sky === 'storm' && !this.still && dt > 0) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = 1;
        this.nextFlash = 9 + Math.random() * 9;
        this.onThunder?.();
      }
    }
    this.flash = Math.max(0, this.flash - dt * 1.6);
    const u = this.drops.material.uniforms;
    if (!this.still) u.uTime.value += dt;
    this.drops.visible = this.rain > 0.02 && !this.still;
    if (this.drops.visible) {
      u.uAmount.value = this.rain;
      u.uCenter.value.copy(this.stage.target);
      u.uSize.value = Math.max(16, this.stage.viewSpan * 1.9);
    }
    this.apply();
    return !settled || this.flash > 0 || this.drops.visible;
  }

  private apply(): void {
    this.stage.setOvercast(Math.max(0, this.cloud - this.flash * 0.55));
    groundUniforms.uWet.value = this.wet;
  }
}
