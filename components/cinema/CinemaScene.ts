/**
 * 3D cinema hall: stepped rows of red seats facing a glowing screen.
 * Two camera poses, as in the reference video: a view over the whole hall, and
 * the view from one seat. React owns all text and buttons; this draws the room.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SeatRow } from '@/types';
import { MOVIE } from './cinemaLayout';

const RED = new THREE.Color('#c41e2f');
const TAKEN = new THREE.Color('#3b1015');
const PICKED = new THREE.Color('#27d3a2');
const SCREEN_W = 17;
const SCREEN_H = 7.2;
const SCREEN_Z = -15;
const SCREEN_Y = 5.2;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CinemaScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  private target = new THREE.Vector3();
  private seats!: THREE.InstancedMesh;
  private index = new Map<string, number>();
  private positions: THREE.Vector3[] = [];
  private screenCtx: CanvasRenderingContext2D;
  private screenTex: THREE.CanvasTexture;
  private screenLight = new THREE.PointLight('#8fb7ff', 40, 40, 1.4);
  private frame = 0;
  private flight: { from: THREE.Vector3; fromT: THREE.Vector3; to: THREE.Vector3; toT: THREE.Vector3; start: number; dur: number } | null = null;

  constructor(private container: HTMLElement, rows: SeatRow[]) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.scene.background = new THREE.Color('#05060a');

    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 434;
    this.screenCtx = c.getContext('2d')!;
    this.screenTex = new THREE.CanvasTexture(c);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;

    this.buildRoom();
    this.buildSeats(rows);
    const o = this.overviewPose();
    this.camera.position.copy(o.pos);
    this.target.copy(o.target);
    this.resize();
    addEventListener('resize', this.resize);
    this.loop();
  }

  private buildRoom() {
    this.scene.add(new THREE.AmbientLight('#ffffff', 0.12));
    // soft fill from above so the red seats read as red, not black
    this.scene.add(new THREE.HemisphereLight('#ffd6d6', '#120608', 0.55));
    this.screenLight.position.set(0, SCREEN_Y, SCREEN_Z + 3);
    this.scene.add(this.screenLight);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), new THREE.MeshBasicMaterial({ map: this.screenTex }));
    screen.position.set(0, SCREEN_Y, SCREEN_Z);
    this.scene.add(screen);

    const dark = new THREE.MeshStandardMaterial({ color: '#0d0f16', roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 34), dark);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.01, -1);
    this.scene.add(floor);
    for (const x of [-12, 12]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(34, 14), dark);
      wall.position.set(x, 6, -1);
      wall.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(wall);
      // the dim blue step lights along the side walls in the reference
      for (let z = -10; z <= 10; z += 2.5) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.5), new THREE.MeshBasicMaterial({ color: '#3d6cff' }));
        lamp.position.set(x * 0.98, 0.4 + Math.max(0, z + 4) * 0.12, z);
        this.scene.add(lamp);
      }
    }
  }

  private seatGeometry() {
    const pan = new THREE.BoxGeometry(0.58, 0.16, 0.55);
    pan.translate(0, 0.42, 0.04);
    const back = new THREE.BoxGeometry(0.62, 0.78, 0.16);
    back.translate(0, 0.82, 0.3);
    const armL = new THREE.BoxGeometry(0.08, 0.32, 0.58);
    armL.translate(-0.34, 0.5, 0.06);
    const armR = armL.clone();
    armR.translate(0.68, 0, 0);
    return mergeGeometries([pan, back, armL, armR])!;
  }

  private seatPosition(row: number, seatIndex: number, aisleCountBefore: number, perRow: number) {
    const spacing = 0.78;
    const gap = 0.9;
    const width = (perRow - 1) * spacing + 2 * gap;
    const x = -width / 2 + seatIndex * spacing + aisleCountBefore * gap;
    return new THREE.Vector3(x, row * 0.38, -6 + row * 1.5);
  }

  private buildSeats(rows: SeatRow[]) {
    const count = rows.reduce((n, r) => n + r.seats.length, 0);
    this.seats = new THREE.InstancedMesh(this.seatGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.6 }), count);
    const m = new THREE.Matrix4();
    let i = 0;
    for (const row of rows) {
      let aisles = 0;
      row.seats.forEach((seat, s) => {
        const p = this.seatPosition(row.rowIndex, s, aisles, row.seats.length);
        if (seat.aisleAfter) aisles++;
        // Seats face the screen (-z); the model's back sits at +z.
        m.makeTranslation(p.x, p.y, p.z);
        this.seats.setMatrixAt(i, m);
        this.index.set(seat.id, i);
        this.positions[i] = p;
        i++;
      });
      // riser for the row
      const step = new THREE.Mesh(new THREE.BoxGeometry(14, 0.38 * (row.rowIndex + 1), 1.5), new THREE.MeshStandardMaterial({ color: '#14161f' }));
      step.position.set(0, (0.38 * (row.rowIndex + 1)) / 2 - 0.38, -6 + row.rowIndex * 1.5);
      if (row.rowIndex > 0) this.scene.add(step);
    }
    this.scene.add(this.seats);
    this.setStates(rows, new Set());
  }

  /** Recolours every seat: taken, free, or picked. */
  setStates(rows: SeatRow[], selected: ReadonlySet<string>) {
    for (const row of rows) {
      for (const seat of row.seats) {
        const i = this.index.get(seat.id)!;
        this.seats.setColorAt(i, selected.has(seat.id) ? PICKED : seat.status === 'available' ? RED : TAKEN);
      }
    }
    this.seats.instanceColor!.needsUpdate = true;
  }

  private overviewPose() {
    const portrait = this.container.clientHeight > this.container.clientWidth;
    return {
      pos: new THREE.Vector3(0, portrait ? 13 : 9.5, portrait ? 22 : 15),
      target: new THREE.Vector3(0, 1.5, -2),
    };
  }

  private seatPose(id: string) {
    const p = this.positions[this.index.get(id)!];
    // Eye height, a little behind the seat, aimed low enough that the rows in
    // front frame the bottom of the view, as in the reference.
    return { pos: p.clone().add(new THREE.Vector3(0, 1.75, 1.1)), target: new THREE.Vector3(p.x * 0.35, SCREEN_Y - 2.2, SCREEN_Z) };
  }

  private fly(pose: { pos: THREE.Vector3; target: THREE.Vector3 }, dur: number) {
    this.flight = {
      from: this.camera.position.clone(),
      fromT: this.target.clone(),
      to: pose.pos,
      toT: pose.target,
      start: performance.now(),
      dur: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : dur,
    };
  }

  /** Fly into a seat: first settle over the hall, then glide down into the seat. */
  flyToSeat(id: string) {
    this.fly(this.seatPose(id), 2200);
  }

  toOverview() {
    this.fly(this.overviewPose(), 1600);
  }

  /** The "film": an animated sky with drifting light, drawn every frame. */
  private drawScreen(t: number) {
    const ctx = this.screenCtx;
    const { width: w, height: h } = ctx.canvas;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const hue = 205 + Math.sin(t / 4000) * 25;
    g.addColorStop(0, `hsl(${hue}, 55%, 22%)`);
    g.addColorStop(0.6, `hsl(${hue + 25}, 60%, 40%)`);
    g.addColorStop(1, `hsl(${hue + 150}, 55%, 38%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = ((t / (40 + i * 25) + i * 300) % (w + 400)) - 200;
      const r = ctx.createRadialGradient(x, h * (0.3 + i * 0.12), 0, x, h * (0.3 + i * 0.12), 160 + i * 40);
      r.addColorStop(0, 'rgba(255,236,210,0.55)');
      r.addColorStop(1, 'rgba(255,236,210,0)');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = 'rgba(10,10,16,0.9)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 32) ctx.lineTo(x, h * 0.78 - Math.sin(x / 90 + 1.3) * 26 - Math.sin(x / 31) * 8);
    ctx.lineTo(w, h);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 22px "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = '8px';
    ctx.fillText(MOVIE.title.toUpperCase(), 40, h - 30);
    this.screenTex.needsUpdate = true;
    this.screenLight.color.setHSL((hue + 25) / 360, 0.5, 0.6);
  }

  private resize = () => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 68 : 50;
    this.camera.updateProjectionMatrix();
  };

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now();
    if (this.flight) {
      const t = Math.min(1, (now - this.flight.start) / this.flight.dur);
      const k = ease(t);
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, k);
      this.camera.position.y += Math.sin(Math.PI * k) * 1.5;
      this.target.lerpVectors(this.flight.fromT, this.flight.toT, k);
      if (t >= 1) this.flight = null;
    }
    this.camera.lookAt(this.target);
    if (this.frame % 2 === 0) this.drawScreen(now);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    removeEventListener('resize', this.resize);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
    });
    this.screenTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
