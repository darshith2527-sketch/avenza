/**
 * The 3D arena: builds the venue, owns the camera, and reports hover / click
 * events. React (ArenaExperience) owns all on-screen text and buttons; this
 * class owns only what is drawn in WebGL.
 *
 * Views, in the order the reference video moves through them:
 *   overview  → top-down arena; hovering a section outlines it
 *   section   → camera flies to face the clicked section
 *   seat      → a chosen seat turns yellow, camera closes in on it
 *   seatview  → camera sits in the seat, looking at the court
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AISLE_FRACTION,
  COURTSIDE_PRICE,
  SEAT_SPACING,
  TIERS,
  atLength,
  rowRadii,
  sampleSquircle,
  sectionIndexAt,
  sectionMidAngle,
  sectionName,
  sectionPrice,
  sectorWidth,
  squircle,
  type TierSpec,
} from './arenaGeometry';
import { apronTexture, courtTexture, ribbonTexture, rimLabelTexture, scoreboardTexture } from './textures';

export type ArenaView = 'overview' | 'section' | 'seat' | 'seatview';

export interface SectionInfo {
  id: string;
  name: string;
  price: number;
  tier: string;
}

export interface SeatInfo {
  index: number;
  sectionId: string;
  sectionName: string;
  row: number;
  seat: number;
  price: number;
}

export interface ArenaCallbacks {
  /** Section under the pointer in overview, with a screen position for its tooltip. */
  onHoverSection: (s: (SectionInfo & { x: number; y: number }) | null) => void;
  onViewChange: (view: ArenaView, section: SectionInfo | null, seat: SeatInfo | null) => void;
}

interface Section extends SectionInfo {
  seatIndexes: number[];
  outline: THREE.LineLoop;
  /** Point the tooltip hangs from, and the point the section camera faces. */
  labelPoint: THREE.Vector3;
  center: THREE.Vector3;
}

interface Seat {
  meshKey: MeshKey;
  instance: number;
  sectionId: string;
  row: number;
  seat: number;
  position: THREE.Vector3;
}

type MeshKey = 'blue' | 'suite' | 'courtside';

const COLORS = {
  blue: new THREE.Color('#1f3f96'),
  blueHot: new THREE.Color('#7d9df0'),
  suite: new THREE.Color('#c9734a'),
  suiteHot: new THREE.Color('#f0a57c'),
  courtside: new THREE.Color('#2a2c33'),
  courtsideHot: new THREE.Color('#6b7080'),
  selected: new THREE.Color('#f2b544'),
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class ArenaScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private target = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDirty = false;
  private pointerInside = false;
  private frame = 0;
  private disposed = false;

  private meshes = {} as Record<MeshKey, THREE.InstancedMesh>;
  private seats: Seat[] = [];
  private instanceToSeat = {} as Record<MeshKey, number[]>;
  private sections = new Map<string, Section>();
  /** Invisible solid surfaces over each tier. Seats have gaps between them; these don't. */
  private pickSurfaces: THREE.Mesh[] = [];
  /** Hidden from above (it would cover the court), shown once the camera is down in the bowl. */
  private scoreboard = new THREE.Group();
  /** Lights the chosen seat so its yellow reads as yellow, not brown. */
  private seatLight = new THREE.PointLight('#fff1cc', 0, 6, 1.5);

  private view: ArenaView = 'overview';
  private hoveredSection: string | null = null;
  private focusedSection: string | null = null;
  private hoveredSeat: number | null = null;
  private selectedSeat: number | null = null;

  private flight: {
    fromPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPos: THREE.Vector3;
    toTarget: THREE.Vector3;
    start: number;
    duration: number;
  } | null = null;

  constructor(private container: HTMLElement, private cb: ArenaCallbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
    this.scene.background = new THREE.Color('#05060b');
    // Far enough that the phone overview (the most distant camera) stays clear.
    this.scene.fog = new THREE.Fog('#05060b', 220, 520);

    this.buildLights();
    this.buildFloor();
    this.buildBowls();
    this.buildBoards();
    this.buildScoreboard();
    this.scene.add(this.seatLight);

    const o = this.overviewPose();
    this.camera.position.copy(o.pos);
    this.target.copy(o.target);
    this.camera.lookAt(this.target);

    this.resize();
    window.addEventListener('resize', this.resize);
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('click', this.onClick);
    this.loop();
    // Dev-only handle for debugging in the browser console.
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __arena?: ArenaScene }).__arena = this;
  }

  // ---------------------------------------------------------------- building

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight('#9fb4ff', '#120c08', 0.42));
    const key = new THREE.DirectionalLight('#ffffff', 1.25);
    key.position.set(10, 80, 20);
    this.scene.add(key);
    // court lights: warm pool on the floor, like the reference
    for (const x of [-9, 0, 9]) {
      const spot = new THREE.SpotLight('#ffe9cc', 900, 90, 0.55, 0.6, 1.6);
      spot.position.set(x, 40, 0);
      spot.target.position.set(x, 0, 0);
      this.scene.add(spot, spot.target);
    }
  }

  private buildFloor() {
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 30),
      new THREE.MeshStandardMaterial({ map: apronTexture(), roughness: 0.7 }),
    );
    apron.rotation.x = -Math.PI / 2;
    this.scene.add(apron);

    const court = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 15),
      new THREE.MeshStandardMaterial({ map: courtTexture(), roughness: 0.45, metalness: 0.05 }),
    );
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.02;
    this.scene.add(court);

    // hoops: stanchion, arm, backboard
    const dark = new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.6 });
    const glass = new THREE.MeshStandardMaterial({ color: '#dfe6f2', transparent: true, opacity: 0.55 });
    for (const side of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), dark);
      base.position.set(side * 15.6, 0.6, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.2), dark);
      arm.position.set(side * 14.8, 3.2, 0);
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 0.2), dark);
      pole.position.set(side * 15.6, 2.4, 0);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.05, 1.8), glass);
      board.position.set(side * 14, 3.4, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 24), new THREE.MeshStandardMaterial({ color: '#e0662f' }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(side * 13.6, 3.05, 0);
      this.scene.add(base, arm, pole, board, rim);
    }

    // scorer's table on the near sideline
    const table = new THREE.Mesh(new THREE.BoxGeometry(7, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: '#c1582f' }));
    table.position.set(0, 0.4, -8.6);
    this.scene.add(table);
  }

  /** One merged seat shape: pan + back + arms, facing +z. */
  private seatGeometry(width = 0.5) {
    const pan = new THREE.BoxGeometry(width, 0.1, 0.46);
    pan.translate(0, 0.42, 0.02);
    const back = new THREE.BoxGeometry(width, 0.56, 0.09);
    back.translate(0, 0.72, -0.2);
    const armL = new THREE.BoxGeometry(0.05, 0.08, 0.38);
    armL.translate(-width / 2 - 0.02, 0.6, 0);
    const armR = armL.clone();
    armR.translate(width + 0.04, 0, 0);
    return mergeGeometries([pan, back, armL, armR])!;
  }

  private buildBowls() {
    const positions: Record<MeshKey, THREE.Matrix4[]> = { blue: [], suite: [], courtside: [] };
    const dummy = new THREE.Object3D();
    const addSeat = (key: MeshKey, pos: THREE.Vector3, lookAt: THREE.Vector3, sectionId: string, row: number, num: number) => {
      dummy.position.copy(pos);
      dummy.lookAt(lookAt);
      dummy.updateMatrix();
      positions[key].push(dummy.matrix.clone());
      const index = this.seats.length;
      this.seats.push({ meshKey: key, instance: positions[key].length - 1, sectionId, row, seat: num, position: pos.clone() });
      this.sections.get(sectionId)!.seatIndexes.push(index);
    };

    const outlineMat = new THREE.LineBasicMaterial({ color: '#efe6cc', transparent: true, opacity: 0.95 });
    const treadMat = new THREE.MeshStandardMaterial({ color: '#3a3b40', roughness: 0.9, side: THREE.DoubleSide });
    const riserMat = new THREE.MeshStandardMaterial({ color: '#202126', roughness: 0.95, side: THREE.DoubleSide });

    for (const tier of TIERS) {
      // sections first, so seats can attach to them
      for (let i = 0; i < tier.sections; i++) {
        const id = `${tier.id}-${i}`;
        const outline = this.sectionOutline(tier, i, outlineMat);
        outline.visible = false;
        this.scene.add(outline);
        const mid = sectionMidAngle(tier, i);
        const top = rowRadii(tier, tier.rows - 1);
        const midRow = rowRadii(tier, Math.floor(tier.rows / 2));
        const [lx, lz] = squircle(mid, top.a + 1.5, top.b + 1.5);
        const [cx, cz] = squircle(mid, midRow.a, midRow.b);
        this.sections.set(id, {
          id,
          name: sectionName(tier, i),
          price: sectionPrice(tier, i),
          tier: tier.id,
          seatIndexes: [],
          outline,
          labelPoint: new THREE.Vector3(lx, top.y + 1, lz),
          center: new THREE.Vector3(cx, midRow.y, cz),
        });
      }

      const key: MeshKey = tier.id === 'suites' ? 'suite' : 'blue';
      for (let r = 0; r < tier.rows; r++) {
        const { a, b, y } = rowRadii(tier, r);
        const samples = sampleSquircle(a, b);
        const length = samples[samples.length - 1].s;
        const count = Math.floor(length / (tier.id === 'suites' ? SEAT_SPACING * 1.25 : SEAT_SPACING));
        const perSection = new Map<number, number>();
        for (let k = 0; k < count; k++) {
          const p = atLength(samples, (k + 0.5) * (length / count));
          const { index, frac } = sectionIndexAt(tier, p.theta);
          if (frac < AISLE_FRACTION || frac > 1 - AISLE_FRACTION) continue; // aisle
          // suites: seats in boxes of 6 with a dividing wall gap
          if (tier.id === 'suites' && k % 8 >= 6) continue;
          const n = (perSection.get(index) ?? 0) + 1;
          perSection.set(index, n);
          addSeat(key, new THREE.Vector3(p.x, y, p.z), new THREE.Vector3(0, y, 0), `${tier.id}-${index}`, r + 1, n);
        }
        // concrete tread + riser for this row
        this.scene.add(this.ringBand(a - 0.45, b - 0.45, a + 0.45, b + 0.45, y, y, treadMat));
        this.scene.add(this.ringBand(a + 0.45, b + 0.45, a + 0.45, b + 0.45, y, y + tier.rise, riserMat));
      }
    }

    // courtside: two rows along each sideline
    for (const side of [-1, 1]) {
      const id = `courtside-${side < 0 ? 0 : 1}`;
      const outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-12.5, 0.6, side * 9),
          new THREE.Vector3(12.5, 0.6, side * 9),
          new THREE.Vector3(12.5, 0.6, side * 11),
          new THREE.Vector3(-12.5, 0.6, side * 11),
        ]),
        outlineMat,
      );
      outline.visible = false;
      this.scene.add(outline);
      this.sections.set(id, {
        id,
        name: `Courtside ${side < 0 ? 'North' : 'South'}`,
        price: COURTSIDE_PRICE,
        tier: 'courtside',
        seatIndexes: [],
        outline,
        labelPoint: new THREE.Vector3(10, 1.5, side * 11),
        center: new THREE.Vector3(0, 0.3, side * 10),
      });
      for (let r = 0; r < 2; r++) {
        let n = 0;
        for (let x = -12; x <= 12.01; x += 0.7) {
          if (Math.abs(x) < 3.8 && side < 0) continue; // scorer's table
          n++;
          const z = side * (9.4 + r * 0.9);
          addSeat('courtside', new THREE.Vector3(x, r * 0.25, z), new THREE.Vector3(x, r * 0.25, 0), id, r + 1, n);
        }
      }
    }

    // pick surfaces: one sloped band per tier, plus a strip per courtside block
    const pickMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    for (const tier of TIERS) {
      const first = rowRadii(tier, 0);
      const last = rowRadii(tier, tier.rows - 1);
      const band = this.ringBand(first.a - 0.5, first.b - 0.5, last.a + 0.5, last.b + 0.5, first.y + 0.6, last.y + 0.6, pickMat);
      band.userData.tier = tier.id;
      this.pickSurfaces.push(band);
      this.scene.add(band);
    }
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(25, 2.4), pickMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.5, side * 9.85);
      strip.userData.section = `courtside-${side < 0 ? 0 : 1}`;
      this.pickSurfaces.push(strip);
      this.scene.add(strip);
    }

    const mats: Record<MeshKey, THREE.MeshStandardMaterial> = {
      blue: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
      suite: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      courtside: new THREE.MeshStandardMaterial({ roughness: 0.5 }),
    };
    (Object.keys(positions) as MeshKey[]).forEach((key) => {
      const geo = this.seatGeometry(key === 'suite' ? 0.62 : 0.5);
      const mesh = new THREE.InstancedMesh(geo, mats[key], positions[key].length);
      positions[key].forEach((m, i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, COLORS[key]);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.meshes[key] = mesh;
      this.instanceToSeat[key] = [];
      this.scene.add(mesh);
    });
    this.seats.forEach((s, i) => (this.instanceToSeat[s.meshKey][s.instance] = i));
  }

  /** A flat or vertical band between two squircles at heights y1 → y2. */
  private ringBand(a1: number, b1: number, a2: number, b2: number, y1: number, y2: number, mat: THREE.Material, uvRepeat?: number) {
    const N = 256;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const inner = sampleSquircle(a1, b1, N);
    const outer = sampleSquircle(a2, b2, N);
    const total = inner[N].s;
    // A whole number of text repeats round the ring, so the lettering meets
    // itself cleanly at the seam instead of cutting a word in half.
    const repeats = uvRepeat ? Math.max(1, Math.round(total / uvRepeat)) : 1;
    for (let i = 0; i <= N; i++) {
      pos.push(inner[i].x, y1, inner[i].z, outer[i].x, y2, outer[i].z);
      const u = uvRepeat ? (inner[i].s / total) * repeats : i / N;
      uv.push(u, 0, u, 1);
      if (i < N) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }

  private sectionOutline(tier: TierSpec, index: number, mat: THREE.LineBasicMaterial) {
    const w = sectorWidth(tier);
    const mid = sectionMidAngle(tier, index);
    const from = mid - w / 2 + w * AISLE_FRACTION * 0.5;
    const to = mid + w / 2 - w * AISLE_FRACTION * 0.5;
    const first = rowRadii(tier, 0);
    const last = rowRadii(tier, tier.rows - 1);
    const pts: THREE.Vector3[] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const t = from + ((to - from) * i) / steps;
      const [x, z] = squircle(t, first.a - 0.5, first.b - 0.5);
      pts.push(new THREE.Vector3(x, first.y + 0.95, z));
    }
    for (let i = steps; i >= 0; i--) {
      const t = from + ((to - from) * i) / steps;
      const [x, z] = squircle(t, last.a + 0.5, last.b + 0.5);
      pts.push(new THREE.Vector3(x, last.y + 0.95, z));
    }
    return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat);
  }

  private textBand(
    segments: Array<[string, string?]>,
    a: number,
    b: number,
    y1: number,
    y2: number,
    opts: { bg?: string; fg?: string } = {},
  ) {
    const { texture, aspect } = ribbonTexture(segments, opts);
    const height = y2 - y1;
    const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.35 });
    return this.ringBand(a, b, a, b, y1, y2, mat, height * aspect);
  }

  private buildBoards() {
    const lower = TIERS[0];
    const suites = TIERS[1];
    const upper = TIERS[2];

    // courtside wall in front of the lower bowl
    this.scene.add(
      this.textBand(
        [['COURTSIDE', `FROM $${COURTSIDE_PRICE.toLocaleString('en-US')}`], ['HALDEN', 'RAVENS']],
        lower.a0 - 0.7, lower.b0 - 0.7, 0, 1.1, { bg: '#17181d' },
      ),
    );

    // fascia under the suites: "LOWER BOWL FROM $240"
    const topLower = rowRadii(lower, lower.rows - 1);
    this.scene.add(
      this.textBand(
        [['LOWER BOWL', 'FROM $240'], ['HALDEN', 'RAVENS']],
        topLower.a + 1.1, topLower.b + 1.1, topLower.y + 0.6, suites.y0 - 0.2, { bg: '#2f3035' },
      ),
    );
    // floor of the suite level
    this.scene.add(this.ringBand(topLower.a + 1.1, topLower.b + 1.1, suites.a0 + 3.2, suites.b0 + 3.2, suites.y0 - 0.2, suites.y0 - 0.2,
      new THREE.MeshStandardMaterial({ color: '#4a4440', roughness: 0.9, side: THREE.DoubleSide })));

    // suite back wall: warm wood panels with a light strip
    const wall = this.ringBand(suites.a0 + 3.2, suites.b0 + 3.2, suites.a0 + 3.2, suites.b0 + 3.2, suites.y0 - 0.2, suites.y0 + 2.8,
      new THREE.MeshStandardMaterial({ color: '#8d4a2c', roughness: 0.7, side: THREE.DoubleSide, emissive: '#3a1a0c', emissiveIntensity: 0.4 }));
    this.scene.add(wall);
    const strip = this.ringBand(suites.a0 + 3.15, suites.b0 + 3.15, suites.a0 + 3.15, suites.b0 + 3.15, suites.y0 + 2.55, suites.y0 + 2.7,
      new THREE.MeshBasicMaterial({ color: '#ffd9a8', side: THREE.DoubleSide }));
    this.scene.add(strip);

    // fascia above the suites: "HALDEN RAVENS · PREMIER SUITES FROM $480"
    this.scene.add(
      this.textBand(
        [['HALDEN', 'RAVENS'], ['PREMIER SUITES', 'FROM $480']],
        upper.a0 - 0.8, upper.b0 - 0.8, suites.y0 + 2.8, upper.y0 - 0.1, { bg: '#2f3035' },
      ),
    );

    // faint lettering ring around the outer rim (visible in the overview)
    const top = rowRadii(upper, upper.rows - 1);
    const { texture, aspect } = rimLabelTexture('UPPER LEVEL   FROM $112');
    const rimMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    this.scene.add(this.ringBand(top.a + 1.2, top.b + 1.2, top.a + 3.2, top.b + 3.2, top.y + 0.6, top.y + 0.6, rimMat, 2 * aspect));
    // outer wall, so the bowl reads as a solid shape against the dark
    this.scene.add(this.ringBand(top.a + 0.5, top.b + 0.5, top.a + 0.5, top.b + 0.5, upper.y0 - 2, top.y + 0.6,
      new THREE.MeshStandardMaterial({ color: '#111216', side: THREE.DoubleSide })));
  }

  private buildScoreboard() {
    const tex = scoreboardTexture();
    const face = new THREE.MeshBasicMaterial({ map: tex });
    const body = new THREE.MeshStandardMaterial({ color: '#121418' });
    const board = new THREE.Mesh(new THREE.BoxGeometry(8, 4.5, 8), [face, face, body, body, face, face]);
    board.position.set(0, 27, 0);
    this.scoreboard.add(board);
    this.scene.add(this.scoreboard);
    this.scoreboard.visible = false;
    const cableMat = new THREE.MeshBasicMaterial({ color: '#2a2c33' });
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 20), cableMat);
      cable.position.set(x, 39, z);
      this.scoreboard.add(cable);
    }
  }

  // ---------------------------------------------------------------- camera poses

  private overviewPose() {
    const portrait = this.container.clientHeight > this.container.clientWidth;
    return portrait
      ? { pos: new THREE.Vector3(0, 240, 84), target: new THREE.Vector3(0, 0, 4) }
      : { pos: new THREE.Vector3(0, 128, 56), target: new THREE.Vector3(0, 0, 5) };
  }

  private sectionPose(section: Section) {
    const c = section.center;
    const dir = new THREE.Vector3(c.x, 0, c.z).normalize();
    const upper = section.tier === 'upper';
    const back = section.tier === 'courtside' ? 11 : upper ? 26 : 24;
    const pos = c.clone().sub(dir.clone().multiplyScalar(back));
    pos.y = c.y + (section.tier === 'courtside' ? 5 : upper ? 7 : 4.5);
    // Lower bowl: aim a little above the section, so the suites and boards behind
    // it are in frame. Upper bowl: aim slightly below, so the frame is seats, not roof.
    const lift = section.tier === 'courtside' ? 1 : upper ? -1.5 : 3.2;
    return { pos, target: c.clone().add(new THREE.Vector3(0, lift, 0)) };
  }

  private seatPose(seat: Seat) {
    const p = seat.position;
    const dir = new THREE.Vector3(p.x, 0, p.z).normalize();
    const pos = p.clone().sub(dir.clone().multiplyScalar(6.5));
    pos.y = p.y + 3.4;
    return { pos, target: p.clone().add(new THREE.Vector3(0, 0.6, 0)) };
  }

  private seatViewPose(seat: Seat) {
    const p = seat.position;
    const dir = new THREE.Vector3(p.x, 0, p.z).normalize();
    const pos = p.clone().add(dir.multiplyScalar(0.15));
    pos.y = p.y + 1.25;
    return { pos, target: new THREE.Vector3(0, 0.5, 0) };
  }

  private flyTo(pose: { pos: THREE.Vector3; target: THREE.Vector3 }, duration = 1500) {
    // Leaving the overview: show the scoreboard. Returning: hide it when the flight lands.
    if (pose.pos.y < 60) this.scoreboard.visible = true;
    this.flight = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.target.clone(),
      toPos: pose.pos,
      toTarget: pose.target,
      start: performance.now(),
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : duration,
    };
  }

  // ---------------------------------------------------------------- public API

  info(section: Section | undefined): SectionInfo | null {
    return section ? { id: section.id, name: section.name, price: section.price, tier: section.tier } : null;
  }

  seatInfo(index: number | null): SeatInfo | null {
    if (index === null) return null;
    const s = this.seats[index];
    const section = this.sections.get(s.sectionId)!;
    return { index, sectionId: s.sectionId, sectionName: section.name, row: s.row, seat: s.seat, price: section.price };
  }

  focusSection(id: string) {
    const section = this.sections.get(id);
    if (!section) return;
    this.setHoveredSection(null);
    this.focusedSection = id;
    this.setSelectedSeat(null);
    this.view = 'section';
    this.flyTo(this.sectionPose(section));
    this.emitView();
  }

  selectSeat(index: number) {
    const seat = this.seats[index];
    if (!seat) return;
    this.focusedSection = seat.sectionId;
    this.setSelectedSeat(index);
    this.view = 'seat';
    this.flyTo(this.seatPose(seat), 1200);
    this.emitView();
  }

  viewFromSeat() {
    if (this.selectedSeat === null) return;
    this.view = 'seatview';
    this.flyTo(this.seatViewPose(this.seats[this.selectedSeat]), 1700);
    this.emitView();
  }

  /** One level up: seatview → seat → section → overview. */
  back() {
    if (this.view === 'seatview' && this.selectedSeat !== null) {
      this.view = 'seat';
      this.flyTo(this.seatPose(this.seats[this.selectedSeat]), 1300);
    } else if (this.view === 'seat' && this.focusedSection) {
      this.setSelectedSeat(null);
      this.view = 'section';
      this.flyTo(this.sectionPose(this.sections.get(this.focusedSection)!));
    } else {
      this.setSelectedSeat(null);
      this.focusedSection = null;
      this.view = 'overview';
      this.flyTo(this.overviewPose());
    }
    this.emitView();
  }

  overview() {
    this.setSelectedSeat(null);
    this.focusedSection = null;
    this.view = 'overview';
    this.flyTo(this.overviewPose());
    this.emitView();
  }

  private emitView() {
    this.cb.onViewChange(
      this.view,
      this.info(this.focusedSection ? this.sections.get(this.focusedSection) : undefined),
      this.seatInfo(this.selectedSeat),
    );
  }

  // ---------------------------------------------------------------- highlighting

  private paintSeat(index: number, color: THREE.Color) {
    const s = this.seats[index];
    this.meshes[s.meshKey].setColorAt(s.instance, color);
    this.meshes[s.meshKey].instanceColor!.needsUpdate = true;
  }

  private baseColor(index: number, hot: boolean) {
    const key = this.seats[index].meshKey;
    return hot ? COLORS[`${key}Hot` as const] : COLORS[key];
  }

  private setHoveredSection(id: string | null) {
    if (id === this.hoveredSection) return;
    if (this.hoveredSection) {
      const old = this.sections.get(this.hoveredSection)!;
      old.outline.visible = false;
      for (const i of old.seatIndexes) if (i !== this.selectedSeat) this.paintSeat(i, this.baseColor(i, false));
    }
    this.hoveredSection = id;
    if (id) {
      const s = this.sections.get(id)!;
      s.outline.visible = true;
      for (const i of s.seatIndexes) if (i !== this.selectedSeat) this.paintSeat(i, this.baseColor(i, true));
    }
  }

  private setHoveredSeat(index: number | null) {
    if (index === this.hoveredSeat) return;
    if (this.hoveredSeat !== null && this.hoveredSeat !== this.selectedSeat) {
      this.paintSeat(this.hoveredSeat, this.baseColor(this.hoveredSeat, false));
    }
    this.hoveredSeat = index;
    if (index !== null && index !== this.selectedSeat) this.paintSeat(index, this.baseColor(index, true));
  }

  private setSelectedSeat(index: number | null) {
    if (this.selectedSeat !== null) this.paintSeat(this.selectedSeat, this.baseColor(this.selectedSeat, false));
    this.selectedSeat = index;
    if (index !== null) {
      this.paintSeat(index, COLORS.selected);
      const p = this.seats[index].position;
      const dir = new THREE.Vector3(p.x, 0, p.z).normalize();
      this.seatLight.position.copy(p).add(new THREE.Vector3(0, 1.6, 0)).sub(dir.multiplyScalar(1.2));
      this.seatLight.intensity = 14;
    } else {
      this.seatLight.intensity = 0;
    }
  }

  // ---------------------------------------------------------------- input

  private onPointerMove = (e: PointerEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.pointerDirty = true;
    this.pointerInside = true;
  };

  private onPointerLeave = () => {
    this.pointerInside = false;
    this.setHoveredSection(null);
    this.setHoveredSeat(null);
    this.cb.onHoverSection(null);
    this.renderer.domElement.style.cursor = '';
  };

  /** The section under the pointer, from where the ray meets a tier's surface. */
  private pickSection(): { id: string; point: THREE.Vector3 } | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.pickSurfaces, false)[0];
    if (!hit) return null;
    if (hit.object.userData.section) return { id: hit.object.userData.section, point: hit.point };
    const tier = TIERS.find((t) => t.id === hit.object.userData.tier)!;
    // Row the hit falls on, from its height; then invert the squircle at that
    // row's size to recover the parametric angle, and from it the section.
    const row = Math.max(0, Math.min(tier.rows - 1, Math.round((hit.point.y - 0.6 - tier.y0) / tier.rise)));
    const { a, b } = rowRadii(tier, row);
    const u = hit.point.x / a;
    const v = hit.point.z / b;
    const theta = (Math.atan2(Math.sign(v) * v * v, Math.sign(u) * u * u) + Math.PI * 2) % (Math.PI * 2);
    return { id: `${tier.id}-${sectionIndexAt(tier, theta).index}`, point: hit.point };
  }

  /** The seat under the pointer; if the ray falls in a gap, the nearest seat in that section. */
  private pickSeat(): number | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(Object.values(this.meshes), false);
    for (const hit of hits) {
      if (hit.instanceId === undefined) continue;
      const key = (Object.keys(this.meshes) as MeshKey[]).find((k) => this.meshes[k] === hit.object)!;
      return this.instanceToSeat[key][hit.instanceId];
    }
    const section = this.pickSection();
    if (!section) return null;
    let best: number | null = null;
    let bestD = 1.3; // metres: a click further than this from any seat is a miss
    for (const i of this.sections.get(section.id)?.seatIndexes ?? []) {
      const d = this.seats[i].position.distanceTo(section.point);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  private onClick = (e: MouseEvent) => {
    this.onPointerMove(e as PointerEvent);
    if (this.flight) return;
    if (this.view === 'overview') {
      const section = this.pickSection();
      if (section) this.focusSection(section.id);
      return;
    }
    const seatIndex = this.pickSeat();
    if (seatIndex === null) return;
    if (this.view === 'section' || this.view === 'seat') {
      this.setHoveredSeat(null);
      this.selectSeat(seatIndex);
    }
  };

  private updateHover() {
    if (!this.pointerDirty || !this.pointerInside || this.flight) return;
    this.pointerDirty = false;
    const el = this.renderer.domElement;

    if (this.view === 'overview') {
      const id = this.pickSection()?.id ?? null;
      this.setHoveredSection(id);
      el.style.cursor = id ? 'pointer' : '';
      this.emitHover();
    } else if (this.view === 'section' || this.view === 'seat') {
      const seatIndex = this.pickSeat();
      this.setHoveredSeat(seatIndex);
      el.style.cursor = seatIndex !== null ? 'pointer' : '';
    } else {
      el.style.cursor = '';
    }
  }

  private emitHover() {
    if (!this.hoveredSection) return this.cb.onHoverSection(null);
    const s = this.sections.get(this.hoveredSection)!;
    const p = s.labelPoint.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    this.cb.onHoverSection({
      ...this.info(s)!,
      x: ((p.x + 1) / 2) * r.width,
      y: ((1 - p.y) / 2) * r.height,
    });
  }

  // ---------------------------------------------------------------- loop

  private resize = () => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 58 : 38;
    this.camera.updateProjectionMatrix();
    if (this.view === 'overview' && !this.flight) {
      const o = this.overviewPose();
      this.camera.position.copy(o.pos);
      this.target.copy(o.target);
    }
  };

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now();
    if (this.flight) {
      const t = Math.min(1, (now - this.flight.start) / this.flight.duration);
      const k = easeInOut(t);
      this.camera.position.lerpVectors(this.flight.fromPos, this.flight.toPos, k);
      // arc the path upwards a little so long flights clear the bowl
      this.camera.position.y += Math.sin(Math.PI * k) * Math.min(18, this.flight.fromPos.distanceTo(this.flight.toPos) * 0.15);
      this.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, k);
      if (t >= 1) {
        if (this.view === 'overview') this.scoreboard.visible = false;
        this.flight = null;
        this.pointerDirty = true;
      }
    } else if (this.view === 'overview') {
      // a slow drift, like the slight handheld motion in the reference
      const o = this.overviewPose();
      this.camera.position.x = o.pos.x + Math.sin(now / 5200) * 3;
    }
    this.camera.lookAt(this.target);
    this.updateHover();
    if (this.view === 'overview' && this.hoveredSection) this.emitHover();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('click', this.onClick);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
    });
    this.renderer.dispose();
    el.remove();
  }
}
