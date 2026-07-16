import * as THREE from 'three';

import { buildAtlasTexture } from './atlas';
import {
  AIR,
  blockIdOf,
  blockNameOf,
  HOTBAR_BLOCKS,
  isProtectedBlock,
} from './blocks';
import { EYE_HEIGHT, stepPlayer, type PlayerState } from './physics';
import { raycastVoxel } from './raycast';
import {
  WORLD_HEIGHT,
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
} from './terrain';
import type { WorldDefinition } from './worldDefs';
import { chunkKey, CHUNKS_X, CHUNKS_Z, VoxelWorld } from './world';
import { meshChunk } from './mesher';

export interface BlockAction {
  action: 'place' | 'dig';
  x: number;
  y: number;
  z: number;
  /** Block placed, or the block that was dug. */
  blockType: string;
}

export interface RemotePlayerSnapshot {
  userId: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface EngineCallbacks {
  /** Local player dug/placed a block (already applied locally). */
  onBlockAction(action: BlockAction): void;
  /** Fired every frame with the local player pose (throttle before pushing). */
  onMove(
    pos: { x: number; y: number; z: number },
    yaw: number,
    pitch: number
  ): void;
  /** Hotbar slot changed via keyboard/wheel. */
  onSlotChange(slot: number): void;
  onPointerLockChange(locked: boolean): void;
  /** Camera mode changed (V key). */
  onViewChange(view: 'first' | 'third'): void;
  /** E pressed while looking at a block (quest interactions). */
  onInteract?(block: { x: number; y: number; z: number }): void;
}

export interface EngineOptions {
  /** Restore the character to a previously saved pose. */
  restore?: {
    pos: { x: number; y: number; z: number };
    yaw: number;
    pitch: number;
  };
  /** Initial camera mode. Default: 'third'. */
  initialView?: 'first' | 'third';
  /** Hotbar block ids. Default: the sandbox set. */
  hotbar?: number[];
}

/** Axis-aligned quest barrier (translucent wall, blocks movement). */
export interface BarrierBox {
  id: string;
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

/** Ghost stack (ingestion/data visual — never real blocks). */
export interface GhostStack {
  id: string;
  x: number;
  y: number;
  z: number;
  height: number;
  /**
   * 'instant' (shortcut): solid metadata cap over translucent data.
   * 'progressive' (mirror): fills layer by layer and becomes solid.
   * 'stream' (eventstream): black column with rising green events.
   * 'documents' (Cosmos DB): loose translucent JSON documents floating.
   */
  mode: 'instant' | 'progressive' | 'stream' | 'documents';
}

export interface FloatingLabel {
  x: number;
  y: number;
  z: number;
  text: string;
  scale?: number;
}

/**
 * A persistent animated data flow along a path of waypoints.
 * 'batch' launches a big cluster of blocks every few seconds (pipelines);
 * 'stream' trickles small packets continuously (eventstreams).
 */
export interface DataFlow {
  id: string;
  path: Array<{ x: number; y: number; z: number }>;
  kind: 'batch' | 'stream';
}

interface RemoteAvatar {
  group: THREE.Group;
  target: { x: number; y: number; z: number; yaw: number };
  label: string;
}

function makeNameSprite(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, 256, 64);
  ctx.font = 'bold 30px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name.slice(0, 16), 128, 32);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false })
  );
  sprite.scale.set(1.6, 0.4, 1);
  sprite.position.y = 2.25;
  return sprite;
}

/** Purple governance pill — sensitivity labels that travel with the data. */
function makeGovernanceSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(76, 29, 149, 0.85)'; // deep purple pill
  ctx.beginPath();
  ctx.roundRect(2, 6, 252, 52, 26);
  ctx.fill();
  ctx.strokeStyle = '#c4b5fd';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = 'bold 26px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ede9fe';
  ctx.fillText(text.slice(0, 18), 128, 32);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false })
  );
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}

/**
 * Paint a bold, simplified Fabric ribbon-"F" (procedural, no assets) over
 * the given background color — the print on the back of the shirt.
 */
function makeFabricIconTexture(bg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  // The shirt face samples the texture upside down — paint mirrored
  // vertically so the ribbon-F reads correctly in-game.
  ctx.translate(0, 128);
  ctx.scale(1, -1);

  const ribbon = (
    pts: Array<[number, number]>,
    from: string,
    to: string
  ) => {
    const grad = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1]);
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
  };

  // White badge behind the mark so it pops on any shirt color.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const r = 14;
  ctx.beginPath();
  ctx.moveTo(12 + r, 12);
  ctx.arcTo(116, 12, 116, 116, r);
  ctx.arcTo(116, 116, 12, 116, r);
  ctx.arcTo(12, 116, 12, 12, r);
  ctx.arcTo(12, 12, 116, 12, r);
  ctx.closePath();
  ctx.fill();

  // Top ribbon sweeping up-right.
  ribbon(
    [
      [28, 46],
      [104, 20],
      [104, 44],
      [28, 70],
    ],
    '#14b8a6',
    '#4ade80'
  );
  // Middle fold.
  ribbon(
    [
      [28, 70],
      [82, 51],
      [82, 75],
      [28, 94],
    ],
    '#0d9488',
    '#34d399'
  );
  // Bottom curl.
  ribbon(
    [
      [28, 94],
      [48, 87],
      [48, 107],
      [30, 112],
    ],
    '#115e59',
    '#0f766e'
  );
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

const fabricIconTextures = new Map<string, THREE.CanvasTexture>();

interface AvatarLimbs {
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  phase: number;
  lastPos: THREE.Vector3 | null;
}

/**
 * Minecraft-style character: head + torso + swinging arms and legs, a plain
 * cap, and the Fabric ribbon-"F" printed big on the back of the shirt.
 */
function makeAvatar(name: string, colorSeed: string): THREE.Group {
  const group = new THREE.Group();
  let hue = 0;
  for (let i = 0; i < colorSeed.length; i++) {
    hue = (hue * 31 + colorSeed.charCodeAt(i)) % 360;
  }
  const bodyColor = new THREE.Color(`hsl(${hue}, 60%, 50%)`);
  const limbColor = new THREE.Color(`hsl(${hue}, 55%, 40%)`);
  const skin = new THREE.MeshLambertMaterial({ color: '#e8c39e' });
  const shirt = new THREE.MeshLambertMaterial({ color: bodyColor });
  const pants = new THREE.MeshLambertMaterial({ color: limbColor });
  const capMat = new THREE.MeshLambertMaterial({ color: '#20242c' });

  // Torso — Fabric icon printed on the back of the shirt. The local avatar
  // renders with rotation.y = yaw + π, so the face the third-person camera
  // sees from behind is local -z; remote avatars use plain yaw where the
  // back is +z. Print both z-faces (mirrored so the "F" reads correctly).
  const shirtBg = `hsl(${hue}, 60%, 50%)`;
  let icon = fabricIconTextures.get(shirtBg);
  if (!icon) {
    icon = makeFabricIconTexture(shirtBg);
    fabricIconTextures.set(shirtBg, icon);
  }
  const iconMirrored = icon.clone();
  iconMirrored.wrapS = THREE.RepeatWrapping;
  iconMirrored.repeat.x = -1;
  iconMirrored.needsUpdate = true;
  const shirtBackPlusZ = new THREE.MeshLambertMaterial({
    map: icon,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: icon,
    emissiveIntensity: 0.35,
  });
  const shirtBackMinusZ = new THREE.MeshLambertMaterial({
    map: iconMirrored,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: iconMirrored,
    emissiveIntensity: 0.35,
  });
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z.
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.3), [
    shirt,
    shirt,
    shirt,
    shirt,
    shirtBackPlusZ,
    shirtBackMinusZ,
  ]);
  body.position.y = 0.96;

  // Head + plain cap (crown slightly wider than the head, brim forward).
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skin);
  head.position.y = 1.5;
  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.5), capMat);
  crown.position.y = 1.79;
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.22), capMat);
  brim.position.set(0, 1.73, -0.33);

  // Limbs pivot at shoulder/hip so they can swing while walking.
  const limb = (
    w: number,
    h: number,
    material: THREE.Material,
    x: number,
    pivotY: number
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, pivotY, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), material);
    mesh.position.y = -h / 2;
    pivot.add(mesh);
    return pivot;
  };
  const leftArm = limb(0.14, 0.58, skin, -0.33, 1.24);
  const rightArm = limb(0.14, 0.58, skin, 0.33, 1.24);
  const leftLeg = limb(0.17, 0.66, pants, -0.13, 0.66);
  const rightLeg = limb(0.17, 0.66, pants, 0.13, 0.66);

  group.add(
    body,
    head,
    crown,
    brim,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    makeNameSprite(name)
  );
  group.userData.limbs = {
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    phase: 0,
    lastPos: null,
  } satisfies AvatarLimbs;
  return group;
}

/** Swing an avatar's limbs based on how fast it is moving. */
function animateAvatar(group: THREE.Group, dt: number): void {
  const limbs = group.userData.limbs as AvatarLimbs | undefined;
  if (!limbs) return;
  const pos = group.position;
  const last = limbs.lastPos;
  let speed = 0;
  if (last && dt > 0) {
    speed = Math.hypot(pos.x - last.x, pos.z - last.z) / dt;
  }
  limbs.lastPos = (last ?? new THREE.Vector3()).copy(pos);
  const target = Math.min(speed / 4.5, 1); // 0..1 walk intensity
  if (target > 0.05) {
    limbs.phase += dt * 9 * target;
    const swing = Math.sin(limbs.phase) * 0.7 * target;
    limbs.leftArm.rotation.x = swing;
    limbs.rightArm.rotation.x = -swing;
    limbs.leftLeg.rotation.x = -swing;
    limbs.rightLeg.rotation.x = swing;
  } else {
    // Ease limbs back to rest.
    for (const l of [limbs.leftArm, limbs.rightArm, limbs.leftLeg, limbs.rightLeg]) {
      l.rotation.x *= Math.max(0, 1 - dt * 10);
    }
  }
}

/**
 * The voxel game engine: rendering, input, physics, and local world edits.
 * Networking is *not* here — the engine emits callbacks and exposes
 * `applyRemoteEvents` / `setRemotePlayers`, keeping the sync layer swappable
 * (Fabric GraphQL polling in production, BroadcastChannel locally).
 */
export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly world: VoxelWorld;
  private readonly chunkMeshes = new Map<string, THREE.Mesh>();
  private readonly material: THREE.Material;
  private readonly highlight: THREE.LineSegments;
  private readonly avatars = new Map<string, RemoteAvatar>();
  private readonly keys = new Set<string>();
  private readonly player: PlayerState;
  private readonly localAvatar: THREE.Group;
  private readonly hotbar: number[];
  private readonly barrierMeshes = new Map<string, THREE.Mesh>();
  private readonly ghostMeshes = new Map<
    string,
    {
      group: THREE.Group;
      stack: GhostStack;
      progress: number;
      age: number;
      layers: THREE.Mesh[];
      dots: THREE.Mesh[];
    }
  >();
  private readonly beams: Array<{ line: THREE.Line; ttl: number }> = [];
  private readonly labelSprites: THREE.Sprite[] = [];
  private readonly governanceSprites: THREE.Sprite[] = [];
  private readonly liveScreens = new Map<
    string,
    { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }
  >();
  private readonly questMarkers: Array<{
    group: THREE.Group;
    fill: THREE.Mesh;
  }> = [];
  private markerPulse = 0;
  private flows = new Map<
    string,
    { flow: DataFlow; sinceSpawn: number; length: number }
  >();
  private readonly flowParticles: Array<{
    mesh: THREE.Mesh;
    flowId: string;
    t: number; // distance travelled along the path
    speed: number;
  }> = [];
  private barriers: BarrierBox[] = [];
  private viewMode: 'first' | 'third' = 'third';
  private yaw = Math.PI;
  private pitch = -0.2;
  private selectedSlot = 0;
  private animationFrame = 0;
  private lastTime = 0;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    definition: WorldDefinition,
    private readonly callbacks: EngineCallbacks,
    options: EngineOptions = {}
  ) {
    this.world = new VoxelWorld(definition.generator);
    this.hotbar = options.hotbar ?? HOTBAR_BLOCKS;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 300);
    this.scene.background = new THREE.Color('#87b5e5');
    this.scene.fog = new THREE.Fog('#87b5e5', 60, 160);

    const sun = new THREE.DirectionalLight('#ffffff', 2.2);
    sun.position.set(0.6, 1, 0.35);
    this.scene.add(sun, new THREE.AmbientLight('#cfe3ff', 1.1));

    this.material = new THREE.MeshLambertMaterial({
      map: buildAtlasTexture(),
    });

    const box = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(box),
      new THREE.LineBasicMaterial({ color: '#111111' })
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    const spawn = definition.spawn;
    this.player = {
      pos: { ...spawn },
      vel: { x: 0, y: 0, z: 0 },
      onGround: false,
    };
    this.viewMode = options.initialView ?? 'third';
    if (options.restore) {
      this.player.pos = { ...options.restore.pos };
      this.yaw = options.restore.yaw;
      this.pitch = Math.max(-1.55, Math.min(1.55, options.restore.pitch));
      this.unstickPlayer();
    }

    // Own avatar — rendered in third-person view only.
    this.localAvatar = makeAvatar('you', 'local-self');
    this.localAvatar.visible = false;
    this.scene.add(this.localAvatar);

    this.world.markAllDirty();
    this.remeshDirty();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.bindInput();
  }

  // ----- public API -------------------------------------------------------

  start(): void {
    this.lastTime = performance.now();
    const loop = (now: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.tick(dt);
      this.renderer.render(this.scene, this.camera);
      this.animationFrame = requestAnimationFrame(loop);
    };
    this.animationFrame = requestAnimationFrame(loop);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    this.unbindInput();
    this.resizeObserver.disconnect();
    for (const mesh of this.chunkMeshes.values()) {
      mesh.geometry.dispose();
    }
    for (const mesh of this.barrierMeshes.values()) {
      mesh.geometry.dispose();
    }
    for (const beam of this.beams) {
      beam.line.geometry.dispose();
    }
    this.renderer.dispose();
  }

  /** Apply block events coming from the sync layer (idempotent). */
  applyRemoteEvents(
    events: Array<{
      x: number;
      y: number;
      z: number;
      blockType: string;
      action: 'place' | 'dig';
    }>
  ): void {
    for (const e of events) {
      const id = e.action === 'dig' ? AIR : blockIdOf(e.blockType);
      this.world.setBlock(e.x, e.y, e.z, id);
    }
    this.remeshDirty();
  }

  /** Upsert remote avatars; missing users are removed. */
  setRemotePlayers(players: RemotePlayerSnapshot[]): void {
    const seen = new Set<string>();
    for (const p of players) {
      seen.add(p.userId);
      let avatar = this.avatars.get(p.userId);
      if (!avatar) {
        const group = makeAvatar(p.name, p.userId);
        group.position.set(p.x, p.y, p.z);
        this.scene.add(group);
        avatar = { group, target: { ...p }, label: p.name };
        this.avatars.set(p.userId, avatar);
      }
      avatar.target = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
    }
    for (const [userId, avatar] of this.avatars) {
      if (!seen.has(userId)) {
        this.scene.remove(avatar.group);
        this.avatars.delete(userId);
      }
    }
  }

  setSelectedSlot(slot: number): void {
    this.selectedSlot = Math.max(0, Math.min(this.hotbar.length - 1, slot));
  }

  getSelectedBlockName(): string {
    return blockNameOf(this.hotbar[this.selectedSlot]);
  }

  getPose(): { pos: { x: number; y: number; z: number }; yaw: number } {
    return { pos: { ...this.player.pos }, yaw: this.yaw };
  }

  toggleView(): void {
    this.viewMode = this.viewMode === 'first' ? 'third' : 'first';
    this.callbacks.onViewChange(this.viewMode);
  }

  /** Replace the set of quest barrier walls (translucent, block movement). */
  setBarriers(barriers: BarrierBox[]): void {
    this.barriers = barriers;
    const seen = new Set<string>();
    for (const b of barriers) {
      seen.add(b.id);
      if (this.barrierMeshes.has(b.id)) continue;
      const size = new THREE.Vector3(
        b.max.x - b.min.x,
        b.max.y - b.min.y,
        b.max.z - b.min.z
      );
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(size.x, size.y, size.z),
        new THREE.MeshBasicMaterial({
          color: '#7cc7ff',
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        })
      );
      mesh.position.set(
        (b.min.x + b.max.x) / 2,
        (b.min.y + b.max.y) / 2,
        (b.min.z + b.max.z) / 2
      );
      this.scene.add(mesh);
      this.barrierMeshes.set(b.id, mesh);
    }
    for (const [id, mesh] of this.barrierMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        this.barrierMeshes.delete(id);
      }
    }
  }

  /**
   * Show/refresh ghost stacks — each ingestion mode reads differently:
   * - 'instant' (shortcut): one SOLID metadata block on top, translucent
   *   data blocks below — only the pointer crossed the water.
   * - 'progressive' (mirror): layers fill one by one and become SOLID —
   *   a real replica lands in OneLake and stays in sync.
   * - 'stream' (eventstream): a black column with green dots rising
   *   matrix-style — a continuous flow of events.
   */
  setGhostStacks(stacks: GhostStack[]): void {
    const seen = new Set<string>();
    for (const stack of stacks) {
      seen.add(stack.id);
      this.buildGhostStack(stack);
    }
    for (const [id, ghost] of this.ghostMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(ghost.group);
        this.ghostMeshes.delete(id);
      }
    }
  }

  /** Add ghost stacks without removing the ones already shown. */
  addGhostStacks(stacks: GhostStack[]): void {
    for (const stack of stacks) this.buildGhostStack(stack);
  }

  private buildGhostStack(stack: GhostStack): void {
    if (this.ghostMeshes.has(stack.id)) return;
    const group = new THREE.Group();
    const layers: THREE.Mesh[] = [];
    const dots: THREE.Mesh[] = [];

    if (stack.mode === 'documents') {
      // Loose JSON documents: varied sizes/rotations, no rigid grid.
      const sizes: Array<[number, number, number]> = [
        [0.7, 0.45, 0.6],
        [0.5, 0.6, 0.45],
        [0.62, 0.38, 0.7],
      ];
      sizes.slice(0, Math.max(2, stack.height)).forEach((s, i) => {
        const doc = new THREE.Mesh(
          new THREE.BoxGeometry(...s),
          new THREE.MeshLambertMaterial({
            color: '#8b5cd6',
            transparent: true,
            opacity: 0.7,
          })
        );
        doc.position.set((i % 2 === 0 ? -1 : 1) * 0.18, i * 0.7 + 0.4, 0);
        doc.rotation.y = (i + 1) * 0.5;
        group.add(doc);
        layers.push(doc);
      });
    } else {
      for (let i = 0; i < stack.height; i++) {
        let material: THREE.Material;
        if (stack.mode === 'instant') {
          const isMetadata = i === stack.height - 1;
          material = isMetadata
            ? new THREE.MeshLambertMaterial({ color: '#e8fbff' }) // solid metadata cap
            : new THREE.MeshBasicMaterial({
                color: '#7ce7ff',
                transparent: true,
                opacity: 0.22,
                depthWrite: false,
              });
        } else if (stack.mode === 'progressive') {
          material = new THREE.MeshLambertMaterial({
            color: '#9fb6c9',
            transparent: true,
            opacity: 0, // fills to fully SOLID layer by layer
          });
        } else {
          material = new THREE.MeshLambertMaterial({ color: '#0a0f0a' });
        }
        const cube = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.9, 0.9),
          material
        );
        cube.position.set(0, i + 0.5, 0);
        group.add(cube);
        layers.push(cube);
      }
    }

    if (stack.mode === 'stream') {
      // Matrix rain, inverted: green events climbing the black column.
      for (let d = 0; d < 7; d++) {
        const dot = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.18, 0.12),
          new THREE.MeshBasicMaterial({ color: '#39ff14' })
        );
        dot.position.set(
          (Math.random() - 0.5) * 0.75,
          Math.random() * stack.height,
          0.46 * (d % 2 === 0 ? 1 : -1) // ride the front/back faces
        );
        group.add(dot);
        dots.push(dot);
      }
    }

    group.position.set(stack.x + 0.5, stack.y, stack.z + 0.5);
    this.scene.add(group);
    this.ghostMeshes.set(stack.id, {
      group,
      stack,
      progress: stack.mode === 'progressive' ? 0 : 1,
      age: 0,
      layers,
      dots,
    });
  }

  /** Fire a light beam between two points (metadata link visual). */
  triggerBeam(
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
    color = '#7ce7ff',
    durationMs = 2500
  ): void {
    const mid = new THREE.Vector3(
      (from.x + to.x) / 2,
      Math.max(from.y, to.y) + 4,
      (from.z + to.z) / 2
    );
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(from.x, from.y + 1, from.z),
      mid,
      new THREE.Vector3(to.x, to.y + 1, to.z)
    );
    const geometry = new THREE.BufferGeometry().setFromPoints(
      curve.getPoints(24)
    );
    const line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 })
    );
    this.scene.add(line);
    this.beams.push({ line, ttl: durationMs / 1000 });
  }

  /** Floating world labels (island names, totem nameplates, forge engines). */
  setLabels(labels: FloatingLabel[]): void {
    for (const sprite of this.labelSprites) this.scene.remove(sprite);
    this.labelSprites.length = 0;
    for (const label of labels) {
      const sprite = makeNameSprite(label.text);
      sprite.position.set(label.x + 0.5, label.y, label.z + 0.5);
      const s = label.scale ?? 2.4;
      sprite.scale.set(s, s / 4, 1);
      this.scene.add(sprite);
      this.labelSprites.push(sprite);
    }
  }

  /**
   * Replace the floating governance tags — purple sensitivity-label pills
   * that appear over data as the label inherits downstream.
   */
  /**
   * In-world live screen: a canvas-textured panel mounted at a station.
   * `draw` paints the screen content; call updateLiveScreen to repaint
   * with new data (e.g. fresh query results).
   */
  setLiveScreen(
    id: string,
    at: { x: number; y: number; z: number },
    facing: 'north' | 'south' | 'east' | 'west',
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
  ): void {
    let screen = this.liveScreens.get(id);
    const yawByFacing = {
      south: 0,
      east: Math.PI / 2,
      north: Math.PI,
      west: -Math.PI / 2,
    } as const;
    if (!screen) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 320;
      const texture = new THREE.CanvasTexture(canvas);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 2.1),
        new THREE.MeshBasicMaterial({ map: texture, transparent: false })
      );
      this.scene.add(mesh);
      screen = { mesh, canvas, texture };
      this.liveScreens.set(id, screen);
    }
    // Screens can move between stages (e.g. the medallion panel climbs the
    // terraces layer by layer).
    screen.mesh.position.set(at.x + 0.5, at.y + 0.5, at.z + 0.5);
    screen.mesh.rotation.y = yawByFacing[facing];
    const ctx = screen.canvas.getContext('2d')!;
    draw(ctx, screen.canvas.width, screen.canvas.height);
    screen.texture.needsUpdate = true;
  }

  /** Remove an in-world live screen (e.g. when its stage is over). */
  removeLiveScreen(id: string): void {
    const screen = this.liveScreens.get(id);
    if (!screen) return;
    this.scene.remove(screen.mesh);
    screen.texture.dispose();
    this.liveScreens.delete(id);
  }

  setGovernanceTags(
    tags: Array<{ x: number; y: number; z: number; text: string }>
  ): void {
    for (const sprite of this.governanceSprites) this.scene.remove(sprite);
    this.governanceSprites.length = 0;
    for (const tag of tags) {
      const sprite = makeGovernanceSprite(tag.text);
      sprite.position.set(tag.x + 0.5, tag.y, tag.z + 0.5);
      this.scene.add(sprite);
      this.governanceSprites.push(sprite);
    }
  }

  /**
   * Highlight the exact cells a place-block objective needs: pulsing amber
   * boxes so there is never any doubt about where the blocks go.
   */
  setQuestMarkers(cells: Array<{ x: number; y: number; z: number }>): void {
    for (const marker of this.questMarkers) {
      this.scene.remove(marker.group);
      marker.fill.geometry.dispose();
    }
    this.questMarkers.length = 0;
    for (const cell of cells) {
      const group = new THREE.Group();
      const fill = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 0.96, 0.96),
        new THREE.MeshBasicMaterial({
          color: '#ffc23c',
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        })
      );
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1.0, 1.0, 1.0)),
        new THREE.LineBasicMaterial({ color: '#ffc23c' })
      );
      group.add(fill, edges);
      group.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
      this.scene.add(group);
      this.questMarkers.push({ group, fill });
    }
  }

  /**
   * Replace the set of persistent data flows. Batch flows launch a heavy
   * cluster every few seconds; stream flows trickle small packets
   * continuously — the hot/cold contrast at a glance.
   */
  setFlows(flows: DataFlow[]): void {
    const seen = new Set(flows.map((f) => f.id));
    for (const flow of flows) {
      if (!this.flows.has(flow.id)) {
        let length = 0;
        for (let i = 1; i < flow.path.length; i++) {
          length += Math.hypot(
            flow.path[i].x - flow.path[i - 1].x,
            flow.path[i].y - flow.path[i - 1].y,
            flow.path[i].z - flow.path[i - 1].z
          );
        }
        this.flows.set(flow.id, { flow, sinceSpawn: 999, length });
      }
    }
    for (const id of [...this.flows.keys()]) {
      if (!seen.has(id)) this.flows.delete(id);
    }
    for (let i = this.flowParticles.length - 1; i >= 0; i--) {
      if (!seen.has(this.flowParticles[i].flowId)) {
        this.scene.remove(this.flowParticles[i].mesh);
        this.flowParticles.splice(i, 1);
      }
    }
  }

  private pointAlongPath(
    path: Array<{ x: number; y: number; z: number }>,
    distance: number
  ): THREE.Vector3 {
    let remaining = distance;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const segment = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (remaining <= segment) {
        const t = segment === 0 ? 0 : remaining / segment;
        return new THREE.Vector3(
          a.x + (b.x - a.x) * t + 0.5,
          a.y + (b.y - a.y) * t,
          a.z + (b.z - a.z) * t + 0.5
        );
      }
      remaining -= segment;
    }
    const last = path[path.length - 1];
    return new THREE.Vector3(last.x + 0.5, last.y, last.z + 0.5);
  }

  private animateFlows(dt: number): void {
    // Spawn new particles.
    for (const entry of this.flows.values()) {
      entry.sinceSpawn += dt;
      if (entry.flow.kind === 'batch' && entry.sinceSpawn >= 4) {
        entry.sinceSpawn = 0;
        // One heavy batch: a cluster of bronze crates.
        for (let i = 0; i < 3; i++) {
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, 0.42, 0.42),
            new THREE.MeshLambertMaterial({ color: '#b3702d' })
          );
          this.scene.add(mesh);
          this.flowParticles.push({
            mesh,
            flowId: entry.flow.id,
            t: -i * 0.55, // trailing cluster
            speed: 3.2,
          });
        }
      } else if (entry.flow.kind === 'stream' && entry.sinceSpawn >= 0.35) {
        entry.sinceSpawn = 0;
        // One tiny event packet, continuously.
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.16, 0.16),
          new THREE.MeshBasicMaterial({ color: '#39ff14' })
        );
        this.scene.add(mesh);
        this.flowParticles.push({
          mesh,
          flowId: entry.flow.id,
          t: 0,
          speed: 9,
        });
      }
    }

    // Advance and retire particles.
    for (let i = this.flowParticles.length - 1; i >= 0; i--) {
      const particle = this.flowParticles[i];
      const entry = this.flows.get(particle.flowId);
      if (!entry) continue;
      particle.t += particle.speed * dt;
      if (particle.t >= entry.length) {
        this.scene.remove(particle.mesh);
        this.flowParticles.splice(i, 1);
        continue;
      }
      if (particle.t >= 0) {
        particle.mesh.visible = true;
        particle.mesh.position.copy(
          this.pointAlongPath(entry.flow.path, particle.t)
        );
        particle.mesh.rotation.y += dt * 2;
      } else {
        particle.mesh.visible = false;
      }
    }
  }

  requestPointerLock(): void {
    // Pointer lock is optional (mouse-look). It's blocked in some embedded
    // contexts such as the Fabric portal iframe — ignore failures silently.
    try {
      const result = this.canvas.requestPointerLock() as unknown;
      if (result instanceof Promise) result.catch(() => {});
    } catch {
      // Keyboard controls remain fully functional.
    }
  }

  // ----- internals --------------------------------------------------------

  private resize(): void {
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth ?? window.innerWidth;
    const height = parent?.clientHeight ?? window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private remeshDirty(): void {
    for (const key of this.world.drainDirty()) {
      const [cx, cz] = key.split(',').map(Number);
      if (cx < 0 || cz < 0 || cx >= CHUNKS_X || cz >= CHUNKS_Z) continue;
      const data = meshChunk(this.world, cx, cz);
      let mesh = this.chunkMeshes.get(key);
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
        mesh.frustumCulled = true;
        this.scene.add(mesh);
        this.chunkMeshes.set(chunkKey(cx, cz), mesh);
      }
      const geometry = mesh.geometry;
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(data.positions, 3)
      );
      geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
      geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
      geometry.computeBoundingSphere();
    }
  }

  private lookDirection(): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1);
    dir.applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    return dir;
  }

  private eyePosition(): { x: number; y: number; z: number } {
    return {
      x: this.player.pos.x,
      y: this.player.pos.y + EYE_HEIGHT,
      z: this.player.pos.z,
    };
  }

  /**
   * If a restored position ended up inside terrain (world changed since the
   * pose was saved, or an all-zero row), lift the player to the first free
   * spot in the column.
   */
  private unstickPlayer(): void {
    const p = this.player.pos;
    const blocked = (y: number) =>
      this.world.isSolid(p.x, y + 0.1, p.z) ||
      this.world.isSolid(p.x, y + 1.5, p.z);
    if (!blocked(p.y)) return;
    for (let y = Math.max(1, Math.floor(p.y)); y < WORLD_HEIGHT; y++) {
      if (!blocked(y)) {
        p.y = y + 0.01;
        return;
      }
    }
    p.y = WORLD_HEIGHT + 2; // fall back in from the sky
  }

  private tick(dt: number): void {
    // Keyboard look (arrow keys) — works everywhere, no pointer lock needed.
    const LOOK_SPEED = 2.1;
    if (this.keys.has('ArrowLeft')) this.yaw += LOOK_SPEED * dt;
    if (this.keys.has('ArrowRight')) this.yaw -= LOOK_SPEED * dt;
    if (this.keys.has('ArrowUp'))
      this.pitch = Math.min(1.55, this.pitch + LOOK_SPEED * dt);
    if (this.keys.has('ArrowDown'))
      this.pitch = Math.max(-1.55, this.pitch - LOOK_SPEED * dt);

    const forward =
      (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const strafe =
      (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    stepPlayer(
      this.world,
      this.player,
      {
        forward,
        strafe,
        jump: this.keys.has('Space'),
        yaw: this.yaw,
      },
      dt,
      (minX, minY, minZ, maxX, maxY, maxZ) =>
        this.barriers.some(
          (b) =>
            minX < b.max.x &&
            maxX > b.min.x &&
            minY < b.max.y &&
            maxY > b.min.y &&
            minZ < b.max.z &&
            maxZ > b.min.z
        )
    );

    const eye = this.eyePosition();
    const look = this.lookDirection();
    if (this.viewMode === 'first') {
      this.camera.position.set(eye.x, eye.y, eye.z);
      this.localAvatar.visible = false;
    } else {
      // Third person: camera trails behind and slightly above the player.
      const dist = 5;
      this.camera.position.set(
        eye.x - look.x * dist,
        Math.max(eye.y - look.y * dist + 0.8, 1),
        eye.z - look.z * dist
      );
      this.localAvatar.visible = true;
      this.localAvatar.position.set(
        this.player.pos.x,
        this.player.pos.y,
        this.player.pos.z
      );
      this.localAvatar.rotation.y = this.yaw + Math.PI;
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // Block highlight (always raycast from the eye, not the camera).
    const hit = raycastVoxel(this.world, eye, look, 6);
    if (hit) {
      this.highlight.visible = true;
      this.highlight.position.set(
        hit.block.x + 0.5,
        hit.block.y + 0.5,
        hit.block.z + 0.5
      );
    } else {
      this.highlight.visible = false;
    }

    // Interpolate remote avatars toward their latest snapshot.
    const alpha = Math.min(1, dt * 6);
    for (const avatar of this.avatars.values()) {
      avatar.group.position.lerp(
        new THREE.Vector3(avatar.target.x, avatar.target.y, avatar.target.z),
        alpha
      );
      avatar.group.rotation.y +=
        (avatar.target.yaw - avatar.group.rotation.y) * alpha;
      animateAvatar(avatar.group, dt);
    }
    animateAvatar(this.localAvatar, dt);

    // Animate ghost stacks per ingestion mode.
    for (const ghost of this.ghostMeshes.values()) {
      ghost.age += dt;
      const { stack, layers, dots } = ghost;
      if (stack.mode === 'instant') {
        // Shortcut: data layers shimmer (never solid); metadata cap stays.
        const pulse = 0.16 + 0.1 * Math.sin(ghost.age * 3);
        layers.forEach((layer, i) => {
          if (i < stack.height - 1) {
            (layer.material as THREE.MeshBasicMaterial).opacity = pulse + 0.1;
          }
        });
      } else if (stack.mode === 'progressive') {
        // Mirror: layers fill and become SOLID — the replica is real data.
        ghost.progress = Math.min(1, ghost.progress + dt / 4);
        const filled = ghost.progress * stack.height;
        layers.forEach((layer, i) => {
          (layer.material as THREE.MeshLambertMaterial).opacity = Math.max(
            0,
            Math.min(1, filled - i)
          );
        });
      } else if (stack.mode === 'stream') {
        // Eventstream: green events climb the black column, matrix-style.
        for (const dot of dots) {
          dot.position.y += dt * 1.7;
          if (dot.position.y > stack.height) {
            dot.position.y = 0;
            dot.position.x = (Math.random() - 0.5) * 0.75;
          }
        }
      } else if (stack.mode === 'documents') {
        // Cosmos documents bob and slowly spin — schema-flexible and alive.
        layers.forEach((doc, i) => {
          doc.position.y = i * 0.7 + 0.4 + Math.sin(ghost.age * 1.4 + i) * 0.08;
          doc.rotation.y += dt * 0.4;
        });
      }
    }

    // Pulse the quest target markers.
    this.markerPulse += dt;
    const markerOpacity = 0.25 + 0.2 * Math.sin(this.markerPulse * 4);
    for (const marker of this.questMarkers) {
      (marker.fill.material as THREE.MeshBasicMaterial).opacity =
        markerOpacity;
    }

    // Animate the persistent data flows (batch vs stream).
    this.animateFlows(dt);

    // Fade out beams.
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const beam = this.beams[i];
      beam.ttl -= dt;
      (beam.line.material as THREE.LineBasicMaterial).opacity = Math.max(
        0,
        beam.ttl
      );
      if (beam.ttl <= 0) {
        this.scene.remove(beam.line);
        beam.line.geometry.dispose();
        this.beams.splice(i, 1);
      }
    }

    this.callbacks.onMove(this.getPose().pos, this.yaw, this.pitch);
  }

  private interact(button: number): void {
    const hit = raycastVoxel(
      this.world,
      this.eyePosition(),
      this.lookDirection(),
      6
    );
    if (!hit) return;

    if (button === 0) {
      // Dig
      const dugId = this.world.getBlock(hit.block.x, hit.block.y, hit.block.z);
      if (dugId === AIR || hit.block.y === 0) return; // keep bedrock layer
      if (isProtectedBlock(dugId)) return; // quest infrastructure
      this.world.setBlock(hit.block.x, hit.block.y, hit.block.z, AIR);
      this.remeshDirty();
      this.callbacks.onBlockAction({
        action: 'dig',
        ...hit.block,
        blockType: blockNameOf(dugId),
      });
    } else if (button === 2) {
      // Place
      const { x, y, z } = hit.adjacent;
      if (this.world.getBlock(x, y, z) !== AIR) return;
      // Don't place inside the player.
      const p = this.player.pos;
      const overlapsPlayer =
        Math.abs(x + 0.5 - p.x) < 0.8 &&
        y + 1 > p.y &&
        y < p.y + 1.9 &&
        Math.abs(z + 0.5 - p.z) < 0.8;
      if (overlapsPlayer) return;
      const id = this.hotbar[this.selectedSlot];
      this.world.setBlock(x, y, z, id);
      this.remeshDirty();
      this.callbacks.onBlockAction({
        action: 'place',
        x,
        y,
        z,
        blockType: blockNameOf(id),
      });
    }
  }

  // ----- input ------------------------------------------------------------

  private readonly onKeyDown = (e: KeyboardEvent) => {
    // Don't fight the UI: ignore game keys while typing in an input.
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    // Stop the browser/iframe from scrolling or stealing game keys.
    if (
      e.code.startsWith('Arrow') ||
      e.code === 'Space' ||
      e.code === 'KeyF' ||
      e.code === 'KeyG' ||
      e.code === 'KeyV' ||
      e.code === 'KeyE'
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);
    if (e.code === 'KeyF' && !e.repeat) this.interact(0); // dig
    if (e.code === 'KeyG' && !e.repeat) this.interact(2); // place
    if (e.code === 'KeyV' && !e.repeat) this.toggleView();
    if (e.code === 'KeyE' && !e.repeat) this.use(); // quest interaction
    if (e.code.startsWith('Digit')) {
      const digit = Number(e.code.slice(5));
      if (digit >= 1 && digit <= this.hotbar.length) {
        this.setSelectedSlot(digit - 1);
        this.callbacks.onSlotChange(digit - 1);
      }
    }
  };

  /** E: interact with the block the player is looking at (quests). */
  private use(): void {
    if (!this.callbacks.onInteract) return;
    const hit = raycastVoxel(
      this.world,
      this.eyePosition(),
      this.lookDirection(),
      6
    );
    if (hit) {
      this.callbacks.onInteract(hit.block);
      return;
    }
    // No block under the crosshair (looking at sky/water/a screen panel):
    // fall back to where the player stands so nearby stations still react.
    const p = this.player.pos;
    this.callbacks.onInteract({
      x: Math.floor(p.x),
      y: Math.floor(p.y),
      z: Math.floor(p.z),
    });
  }

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) return;
    this.yaw -= e.movementX * 0.0024;
    this.pitch = Math.max(
      -1.55,
      Math.min(1.55, this.pitch - e.movementY * 0.0024)
    );
  };

  private readonly onMouseDown = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) {
      // Optional mouse-look. Pointer lock is unavailable in some embedded
      // contexts (e.g. the Fabric portal iframe) — keyboard controls are
      // the primary input, so a failure here is fine.
      this.requestPointerLock();
      return;
    }
    this.interact(e.button);
  };

  private readonly onWheel = (e: WheelEvent) => {
    const dir = e.deltaY > 0 ? 1 : -1;
    const next =
      (this.selectedSlot + dir + this.hotbar.length) % this.hotbar.length;
    this.setSelectedSlot(next);
    this.callbacks.onSlotChange(next);
  };

  private readonly onContextMenu = (e: Event) => e.preventDefault();

  private readonly onLockChange = () => {
    const locked = document.pointerLockElement === this.canvas;
    if (!locked) this.keys.clear();
    this.callbacks.onPointerLockChange(locked);
  };

  private bindInput(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onLockChange);
  }

  private unbindInput(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onLockChange);
  }
}

export { WORLD_SIZE_X, WORLD_SIZE_Z };
