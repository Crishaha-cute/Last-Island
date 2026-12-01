import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ITEMS, STRUCTURES } from '../../shared/gameData.ts';
import type {
  EnemyKind,
  PlayerAnimState,
  ResourceKind,
  StructureType,
} from '../../shared/types.ts';
import {
  getBiomeAt,
  getInitialResourceNodes,
  getStaticColliders,
  getTerrainHeight,
  ISLAND_RADIUS,
  isFreshwaterAt,
  WATER_LEVEL,
} from '../../shared/worldMath.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { multiplayer, type WorldEffectEvent } from '../multiplayer/ColyseusClient.ts';
import { audioEngine } from './AudioEngine.ts';
import {
  buildIslandLandmarks,
  type CharacterRig,
  createCharacterRig,
  createEnemyMesh,
  createResourceNodeMesh,
  createStructureMesh,
  refreshRigNameplate,
  updateRigEquippedMesh,
} from './ProceduralModels.ts';
import { createProceduralTextures, type TextureLibrary } from './ProceduralTextures.ts';

// Module-scope reusable math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorC = new THREE.Color();
const _dummyObj = new THREE.Object3D();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

export interface MobileInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class IslandEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureLibrary;

  // Lighting & Sky
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private starsPoints: THREE.Points;
  private oceanUniforms = { uTime: { value: 0 } };
  private rainMesh: THREE.InstancedMesh;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = [];

  // Dynamic Scene Registries
  private playerRigs = new Map<string, CharacterRig>();
  private resourceMeshes = new Map<string, THREE.Group>();
  private structureMeshes = new Map<string, THREE.Group>();
  private enemyMeshes = new Map<string, THREE.Group>();
  private landmarksGroup: THREE.Group;

  // Building Ghost Preview
  private ghostGroup: THREE.Group | null = null;
  private ghostType: StructureType | null = null;
  private ghostValid = false;
  private ghostPos = new THREE.Vector3();

  // Pooled Particle Burst System
  private particlePool: ParticleSlot[] = [];
  private particleMesh: THREE.InstancedMesh;

  // Local Player Simulation & Camera State
  private localPos = new THREE.Vector3(0, getTerrainHeight(0, 56), 56);
  private localVelY = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private localRotY = Math.PI;
  private camYaw = 0;
  private camPitch = 0.28;
  private currentCamPos = new THREE.Vector3(0, 12, 74);
  private currentCamLook = new THREE.Vector3(0, 3, 56);
  private localSwingTimer = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private footstepTimer = 0;
  private walkCycle = 0;
  private menuOrbitAngle = 0.45;
  private initializedLocalSpawn = false;
  private lastRoomId: string | null = null;

  // Input State
  private heldKeys = new Set<string>();
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  public mobileInput: MobileInputState = { moveX: 0, moveY: 0, sprint: false };

  // Lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private unsubEffects: () => void;
  private staticColliders = getStaticColliders();
  private lastPromptCheck = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6eb9d9);
    this.scene.fog = new THREE.FogExp2(0x7cc1db, 0.0046);

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      520,
    );

    // Mandatory studio environment reflection map for PBR materials
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.textures = createProceduralTextures(
      this.renderer.capabilities.getMaxAnisotropy(),
    );

    // Warm sun + cool sky hemisphere rig
    this.hemiLight = new THREE.HemisphereLight(0x9bd7f5, 0x3b4d32, 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sunLight.position.set(60, 85, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Sun & Moon Sky Bodies + Starfield
    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(8.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe4a1, fog: false }),
    );
    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe, fog: false }),
    );
    this.scene.add(this.sunDisc, this.moonDisc);

    this.starsPoints = this.createStarfield();
    this.scene.add(this.starsPoints);

    // Build Tropical Island Terrain, Ocean, Landmarks, Rain, Particles
    this.scene.add(this.createTerrainMesh());
    this.scene.add(this.createOceanMesh());
    this.landmarksGroup = buildIslandLandmarks(this.textures);
    this.scene.add(this.landmarksGroup);
    this.rainMesh = this.createRainSystem();
    this.scene.add(this.rainMesh);
    this.particleMesh = this.createParticleSystem();
    this.scene.add(this.particleMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.unsubEffects = multiplayer.onWorldEffect((eff) => this.handleWorldEffect(eff));

    this.lastTime = performance.now();
    this.tick();
  }

  private createStarfield(): THREE.Points {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 270;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 1.8,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private createTerrainMesh(): THREE.Mesh {
    const size = 250;
    const segments = 124;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cOceanBed = new THREE.Color(0x285f6b);
    const cWetSand = new THREE.Color(0xc2a878);
    const cDrySand = new THREE.Color(0xe6d2a2);
    const cGrass = new THREE.Color(0x4b8038);
    const cJungle = new THREE.Color(0x2d612d);
    const cRock = new THREE.Color(0x636663);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const biome = getBiomeAt(x, z);
      if (y < -0.3) {
        _colorA.copy(cOceanBed);
      } else if (y < 0.75) {
        _colorA.copy(cWetSand).lerp(cDrySand, (y + 0.3) / 1.05);
      } else if (y < 2.25) {
        _colorA.copy(cDrySand).lerp(cGrass, (y - 0.75) / 1.5);
      } else if (biome === 'highland' || y > 8.6) {
        _colorA.copy(cJungle).lerp(cRock, Math.min(1, (y - 7.5) / 4.2));
      } else {
        const t = Math.min(1, (y - 2.25) / 4.8);
        _colorA.copy(cGrass).lerp(cJungle, t);
      }

      colors[i * 3] = _colorA.r;
      colors[i * 3 + 1] = _colorA.g;
      colors[i * 3 + 2] = _colorA.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.textures.terrainDetail,
      roughness: 0.92,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private createOceanMesh(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(720, 720, 72, 72);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x0d7490,
      roughness: 0.22,
      metalness: 0.14,
      transparent: true,
      opacity: 0.9,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.oceanUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float w1 = sin(position.x * 0.09 + uTime * 1.45) * 0.22;
           float w2 = cos(position.z * 0.11 - uTime * 1.15) * 0.18;
           transformed.y += w1 + w2;`,
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER_LEVEL;
    mesh.receiveShadow = true;
    return mesh;
  }

  private createRainSystem(): THREE.InstancedMesh {
    const count = 240;
    const geo = new THREE.BoxGeometry(0.03, 0.85, 0.03);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xcbe9f6,
      transparent: true,
      opacity: 0.42,
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.frustumCulled = false;
    inst.visible = false;
    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 44,
        y: Math.random() * 24,
        z: (Math.random() - 0.5) * 44,
        speed: 19 + Math.random() * 7,
      });
    }
    return inst;
  }

  private createParticleSystem(): THREE.InstancedMesh {
    const count = 140;
    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      this.particlePool.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _dummyObj.position.set(0, -100, 0);
      _dummyObj.scale.setScalar(0.001);
      _dummyObj.updateMatrix();
      inst.setMatrixAt(i, _dummyObj.matrix);
      inst.setColorAt(i, _colorA.setHex(0xffffff));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    hex: number,
    count: number,
    speed = 4.2,
  ) {
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < count; i++) {
      const p = this.particlePool[i];
      if (p.active) continue;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.5;
      p.y = y + (Math.random() - 0.5) * 0.4;
      p.z = z + (Math.random() - 0.5) * 0.5;
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.8);
      p.vx = Math.cos(a) * spd;
      p.vy = 1.8 + Math.random() * 3.4;
      p.vz = Math.sin(a) * spd;
      p.maxLife = 0.45 + Math.random() * 0.4;
      p.life = p.maxLife;
      p.size = 0.7 + Math.random() * 0.7;
      p.color.setHex(hex);
      spawned++;
    }
  }

  private handleWorldEffect(effect: WorldEffectEvent) {
    if (effect.kind === 'gather') {
      const color =
        effect.resourceKind === 'crystal_vein'
          ? 0x22d3ee
          : effect.resourceKind === 'stone_rock'
            ? 0x9ca3af
            : effect.resourceKind === 'berry_bush'
              ? 0xe11d48
              : 0xb47b44;
      this.spawnParticles(effect.x, effect.y, effect.z, color, 10, 4.0);
      if (effect.resourceKind === 'stone_rock' || effect.resourceKind === 'crystal_vein') {
        audioEngine.playMine();
      } else if (effect.resourceKind === 'palm_tree' || effect.resourceKind === 'jungle_tree') {
        audioEngine.playChop();
      } else {
        audioEngine.playForage();
      }
      this.shakeIntensity = Math.min(0.22, this.shakeIntensity + 0.08);
    } else if (effect.kind === 'build') {
      this.spawnParticles(effect.x, effect.y, effect.z, 0xe2b675, 16, 4.8);
      this.shakeIntensity = Math.min(0.25, this.shakeIntensity + 0.1);
    } else if (effect.kind === 'hit') {
      this.spawnParticles(effect.x, effect.y, effect.z, 0xf43f5e, 14, 5.2);
      this.shakeIntensity = Math.min(0.32, this.shakeIntensity + 0.16);
      this.hitstopTimer = 0.045; // Crisp 45ms combat impact hitstop
    }
  }

  public triggerJump() {
    if (this.grounded || this.coyoteTimer > 0) {
      this.localVelY = 7.4;
      this.grounded = false;
      this.coyoteTimer = 0;
    }
  }

  public triggerInteract() {
    const store = useGameStore.getState();
    if (store.screen !== 'playing' || store.modal !== 'none') return;
    audioEngine.unlock();

    if (store.buildModeStructure) {
      this.confirmBuildPlacement();
      return;
    }

    const prompt = store.interactionPrompt;
    if (!prompt) return;
    this.localSwingTimer = 0.34;
    if (prompt.action === 'gather' && prompt.targetId) {
      multiplayer.sendGather(prompt.targetId);
    } else if (prompt.action === 'drink' || prompt.action === 'fish') {
      multiplayer.sendDrinkFreshwater();
    }
  }

  public triggerPrimaryAction() {
    const store = useGameStore.getState();
    if (store.screen !== 'playing' || store.modal !== 'none') return;
    audioEngine.unlock();

    if (store.buildModeStructure) {
      this.confirmBuildPlacement();
      return;
    }

    // If holding a gather tool and facing a nearby resource, gather it; otherwise melee attack
    const prompt = store.interactionPrompt;
    if (prompt && prompt.action === 'gather' && prompt.targetId) {
      this.localSwingTimer = 0.34;
      multiplayer.sendGather(prompt.targetId);
      return;
    }

    this.localSwingTimer = 0.36;
    multiplayer.sendAttack();
  }

  public rotateCameraByDelta(dx: number, dy: number) {
    const sens = useGameStore.getState().settings.mouseSensitivity;
    this.camYaw -= dx * 0.0042 * sens;
    this.camPitch = THREE.MathUtils.clamp(
      this.camPitch + dy * 0.0034 * sens,
      -0.28,
      1.12,
    );
  }

  public confirmBuildPlacement() {
    const store = useGameStore.getState();
    if (!store.buildModeStructure) return;
    if (!this.ghostValid) {
      store.pushToast('Invalid build location — move to dry clear ground.', 'error');
      return;
    }
    multiplayer.sendBuild(
      store.buildModeStructure,
      this.ghostPos.x,
      this.ghostPos.z,
      store.buildRotation,
    );
    store.setBuildMode(null);
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onWindowBlur = () => {
    this.heldKeys.clear();
    this.draggingLook = false;
  };

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    useGameStore.getState().setPointerLocked(locked);
  };

  private onCanvasPointerDown = (e: PointerEvent) => {
    audioEngine.unlock();
    const store = useGameStore.getState();
    if (store.screen !== 'playing' || store.modal !== 'none') return;

    if (e.button === 2) {
      if (store.buildModeStructure) {
        store.setBuildMode(null);
      }
      return;
    }

    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement === this.renderer.domElement) {
        this.triggerPrimaryAction();
      } else {
        // Allow drag-to-look seamlessly AND click-to-action
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        if (store.buildModeStructure) {
          this.confirmBuildPlacement();
        } else {
          this.renderer.domElement.requestPointerLock?.();
        }
      }
    }
  };

  private onWindowPointerMove = (e: PointerEvent) => {
    const store = useGameStore.getState();
    if (store.screen !== 'playing' || store.modal !== 'none') return;

    if (document.pointerLockElement === this.renderer.domElement) {
      this.rotateCameraByDelta(e.movementX, e.movementY);
    } else if (this.draggingLook && e.pointerType === 'mouse') {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.rotateCameraByDelta(dx, dy);
    }
  };

  private onWindowPointerUp = () => {
    this.draggingLook = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    // Ignore shortcuts while typing in inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    audioEngine.unlock();
    const code = e.code;
    this.heldKeys.add(code);

    const store = useGameStore.getState();
    if (store.screen !== 'playing') return;

    if (code === 'Escape') {
      if (store.buildModeStructure) {
        store.setBuildMode(null);
      } else if (store.modal !== 'none') {
        store.setModal('none');
      } else {
        document.exitPointerLock?.();
        store.setModal('pause');
      }
      return;
    }

    if (code === 'KeyI' || code === 'Tab') {
      e.preventDefault();
      document.exitPointerLock?.();
      store.toggleModal('inventory');
      return;
    }
    if (code === 'KeyC') {
      document.exitPointerLock?.();
      store.toggleModal('crafting');
      return;
    }
    if (code === 'KeyB') {
      document.exitPointerLock?.();
      store.toggleModal('building');
      return;
    }
    if (code === 'KeyM') {
      document.exitPointerLock?.();
      store.toggleModal('map');
      return;
    }
    if (code === 'KeyP') {
      document.exitPointerLock?.();
      store.toggleModal('players');
      return;
    }

    if (store.modal !== 'none') return;

    if (code === 'Space') {
      e.preventDefault();
      this.triggerJump();
    } else if (code === 'KeyE') {
      this.triggerInteract();
    } else if (code === 'KeyF') {
      this.triggerPrimaryAction();
    } else if (code === 'KeyR' && store.buildModeStructure) {
      store.rotateBuildMode();
    } else if (code === 'KeyV') {
      store.setSettings({
        cameraMode:
          store.settings.cameraMode === 'third_person'
            ? 'first_person'
            : 'third_person',
      });
    } else if (code.startsWith('Digit')) {
      const n = Number(code.replace('Digit', ''));
      if (n >= 1 && n <= 8) {
        store.setSelectedHotbarIndex(n - 1);
        const me = store.localSessionId ? store.players[store.localSessionId] : null;
        const slot = me?.inventory[n - 1];
        if (slot) {
          const def = ITEMS[slot.itemId];
          if (def?.structureType) {
            store.setBuildMode(def.structureType);
          } else if (def?.equippable) {
            store.setBuildMode(null);
            multiplayer.sendEquip(slot.itemId);
          } else if (def?.heal || def?.hungerRestore || def?.thirstRestore) {
            multiplayer.sendUseItem(slot.itemId);
          }
        }
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private syncWorldEntities(dt: number, nowSec: number) {
    const store = useGameStore.getState();

    // Reset local spawn when joining a new room
    if (store.roomId !== this.lastRoomId) {
      this.lastRoomId = store.roomId;
      this.initializedLocalSpawn = false;
    }

    // 1. Sync Resource Nodes (show full island foliage in Main Menu too!)
    const activeResourceIds = new Set<string>();
    const resourceSource = store.roomId
      ? Object.values(store.resources)
      : getInitialResourceNodes();
    for (const node of resourceSource) {
      const id = node.id;
      activeResourceIds.add(id);
      let mesh = this.resourceMeshes.get(id);
      if (!mesh) {
        mesh = createResourceNodeMesh(node.kind as ResourceKind, this.textures);
        mesh.position.set(node.x, node.y, node.z);
        mesh.rotation.y = node.rotationY;
        mesh.scale.setScalar(node.scale);
        this.scene.add(mesh);
        this.resourceMeshes.set(id, mesh);
      }
      mesh.visible = !node.depleted;
    }
    for (const [id, mesh] of this.resourceMeshes.entries()) {
      if (!activeResourceIds.has(id)) {
        this.scene.remove(mesh);
        this.resourceMeshes.delete(id);
      }
    }

    // 2. Sync Built Structures
    const activeStructIds = new Set<string>();
    for (const id in store.structures) {
      const s = store.structures[id];
      activeStructIds.add(id);
      let mesh = this.structureMeshes.get(id);
      if (!mesh) {
        mesh = createStructureMesh(s.type, this.textures, false);
        mesh.position.set(s.x, s.y, s.z);
        mesh.rotation.y = s.rotationY;
        this.scene.add(mesh);
        this.structureMeshes.set(id, mesh);
      }
      // Animate campfire flame & beacon crystal
      if (s.type === 'campfire') {
        const flame = mesh.getObjectByName('campfireFlame');
        const light = mesh.getObjectByName('campfireLight') as THREE.PointLight | undefined;
        const flicker = 0.88 + Math.sin(nowSec * 14 + s.x) * 0.14;
        if (flame) flame.scale.set(flicker, 0.9 + Math.cos(nowSec * 18) * 0.18, flicker);
        if (light) light.intensity = 4.6 + Math.sin(nowSec * 12 + s.z) * 1.1;
      } else if (s.type === 'signal_beacon') {
        const core = mesh.getObjectByName('beaconCore');
        if (core) {
          core.rotation.y = nowSec * 1.8;
          core.position.y = 5.75 + Math.sin(nowSec * 3) * 0.18;
        }
      }
    }
    for (const [id, mesh] of this.structureMeshes.entries()) {
      if (!activeStructIds.has(id)) {
        this.scene.remove(mesh);
        this.structureMeshes.delete(id);
      }
    }

    // 3. Sync Players (local + multiplayer teammates)
    const activePlayerIds = new Set<string>();
    for (const sid in store.players) {
      const p = store.players[sid];
      activePlayerIds.add(sid);
      const isLocal = sid === store.localSessionId;

      if (isLocal && !this.initializedLocalSpawn) {
        this.localPos.set(p.x, p.y, p.z);
        this.localRotY = p.rotationY;
        this.initializedLocalSpawn = true;
      }

      let rig = this.playerRigs.get(sid);
      if (!rig) {
        rig = createCharacterRig(
          p.name,
          p.outfitColor,
          p.hatStyle,
          p.isHost,
          isLocal,
          this.textures,
        );
        rig.group.position.set(p.x, p.y, p.z);
        this.scene.add(rig.group);
        this.playerRigs.set(sid, rig);
      }

      rig.group.visible =
        p.alive && !(isLocal && store.settings.cameraMode === 'first_person');
      updateRigEquippedMesh(rig, p.equippedItemId);
      if (!isLocal) {
        refreshRigNameplate(rig, p.name, p.health, p.isHost);
        // Smooth exponential interpolation for remote players
        const alpha = 1 - Math.exp(-12 * dt);
        rig.group.position.x = THREE.MathUtils.lerp(rig.group.position.x, p.x, alpha);
        rig.group.position.y = THREE.MathUtils.lerp(rig.group.position.y, p.y, alpha);
        rig.group.position.z = THREE.MathUtils.lerp(rig.group.position.z, p.z, alpha);

        // Shortest-angle yaw interpolation
        let diff = p.rotationY - rig.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rig.group.rotation.y += diff * alpha;

        this.animateRigLimbs(rig, p.animState, nowSec * 8, 0);
      } else {
        rig.group.position.copy(this.localPos);
        rig.group.rotation.y = this.localRotY;
        this.animateRigLimbs(rig, p.animState, this.walkCycle, this.localSwingTimer);
      }
    }
    for (const [sid, rig] of this.playerRigs.entries()) {
      if (!activePlayerIds.has(sid)) {
        this.scene.remove(rig.group);
        this.playerRigs.delete(sid);
      }
    }

    // 4. Sync Enemies (Wild Boars & Night Stalkers)
    const activeEnemyIds = new Set<string>();
    for (const id in store.enemies) {
      const e = store.enemies[id];
      activeEnemyIds.add(id);
      let mesh = this.enemyMeshes.get(id);
      if (!mesh) {
        mesh = createEnemyMesh(e.kind as EnemyKind, this.textures);
        mesh.position.set(e.x, e.y, e.z);
        this.scene.add(mesh);
        this.enemyMeshes.set(id, mesh);
      }
      mesh.visible = e.state !== 'dead';
      if (mesh.visible) {
        const a = 1 - Math.exp(-10 * dt);
        mesh.position.x = THREE.MathUtils.lerp(mesh.position.x, e.x, a);
        mesh.position.y = THREE.MathUtils.lerp(mesh.position.y, e.y, a);
        mesh.position.z = THREE.MathUtils.lerp(mesh.position.z, e.z, a);
        mesh.rotation.y = e.rotationY;

        const body = mesh.getObjectByName('enemyBody');
        if (body) {
          const hop =
            e.state === 'chase'
              ? Math.abs(Math.sin(nowSec * 11)) * 0.22
              : e.state === 'patrol'
                ? Math.abs(Math.sin(nowSec * 4.5)) * 0.08
                : 0;
          body.position.y = hop;
          const stretch = e.attackFlash > 0.1 ? 1.14 : 1.0;
          body.scale.set(stretch, 1 / stretch, stretch);
        }

        const ring = mesh.getObjectByName('windupRing') as THREE.Mesh | undefined;
        if (ring) {
          const mat = ring.material as THREE.MeshBasicMaterial;
          mat.opacity = e.state === 'windup' ? 0.65 + Math.sin(nowSec * 24) * 0.25 : 0;
        }
      }
    }
    for (const [id, mesh] of this.enemyMeshes.entries()) {
      if (!activeEnemyIds.has(id)) {
        this.scene.remove(mesh);
        this.enemyMeshes.delete(id);
      }
    }

    // Floating ruins relic rotation
    const relic = this.landmarksGroup.getObjectByName('ruinsRelic');
    if (relic) {
      relic.rotation.y = nowSec * 1.1;
      relic.position.y = 2.35 + Math.sin(nowSec * 2.2) * 0.16;
    }
  }

  private animateRigLimbs(
    rig: CharacterRig,
    animState: PlayerAnimState,
    cycle: number,
    swingTimer: number,
  ) {
    const moving =
      animState === 'walk' || animState === 'run' || animState === 'sprint';
    const amp = animState === 'sprint' ? 0.85 : moving ? 0.56 : 0.04;
    const stride = Math.sin(cycle) * amp;

    rig.leftLeg.rotation.x = stride;
    rig.rightLeg.rotation.x = -stride;
    rig.leftArm.rotation.x = -stride * 0.85;

    if (swingTimer > 0) {
      const t = 1 - swingTimer / 0.36;
      rig.rightArm.rotation.x = -Math.sin(t * Math.PI) * 1.85 - 0.35;
    } else if (animState === 'gather' || animState === 'attack') {
      rig.rightArm.rotation.x = -1.25 + Math.sin(cycle * 2.5) * 0.6;
    } else {
      rig.rightArm.rotation.x = stride * 0.85;
    }
  }

  private updateLocalPlayer(dt: number) {
    const store = useGameStore.getState();
    const me = store.localSessionId ? store.players[store.localSessionId] : null;
    if (!me || !me.alive) return;

    // Resync position on respawn
    if (Math.hypot(me.x - this.localPos.x, me.z - this.localPos.z) > 12) {
      this.localPos.set(me.x, me.y, me.z);
    }

    if (this.localSwingTimer > 0) {
      this.localSwingTimer = Math.max(0, this.localSwingTimer - dt);
    }

    // Gather movement input (Desktop WASD/Arrows + Mobile Virtual Joystick)
    let inputForward = 0;
    let inputRight = 0;

    if (store.modal === 'none') {
      if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) inputForward += 1;
      if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) inputForward -= 1;
      if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) inputRight += 1;
      if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) inputRight -= 1;

      if (Math.abs(this.mobileInput.moveX) > 0.08 || Math.abs(this.mobileInput.moveY) > 0.08) {
        inputRight += this.mobileInput.moveX;
        inputForward += this.mobileInput.moveY;
      }
    }

    const inputLen = Math.hypot(inputForward, inputRight);
    const wantsSprint =
      (this.heldKeys.has('ShiftLeft') ||
        this.heldKeys.has('ShiftRight') ||
        this.mobileInput.sprint) &&
      me.stamina > 8 &&
      inputLen > 0.1;

    let animState: PlayerAnimState = 'idle';

    if (inputLen > 0.05) {
      const nf = inputForward / Math.max(1, inputLen);
      const nr = inputRight / Math.max(1, inputLen);

      // Forward direction relative to camera yaw
      const sinY = Math.sin(this.camYaw);
      const cosY = Math.cos(this.camYaw);
      const moveX = -sinY * nf + cosY * nr;
      const moveZ = -cosY * nf - sinY * nr;

      const speed = wantsSprint ? 9.6 : 5.9;
      let nextX = this.localPos.x + moveX * speed * dt;
      let nextZ = this.localPos.z + moveZ * speed * dt;

      // Keep on walkable island (disallow swimming off into abyss)
      const nextGround = getTerrainHeight(nextX, nextZ);
      const rad = Math.hypot(nextX, nextZ);
      if (nextGround < -0.55 || rad > ISLAND_RADIUS + 4) {
        nextX = this.localPos.x;
        nextZ = this.localPos.z;
      }

      // Push out from static landmark colliders
      for (const c of this.staticColliders) {
        const dx = nextX - c.x;
        const dz = nextZ - c.z;
        const dist = Math.hypot(dx, dz);
        const minR = c.radius + 0.55;
        if (dist < minR && dist > 0.001) {
          nextX = c.x + (dx / dist) * minR;
          nextZ = c.z + (dz / dist) * minR;
        }
      }

      // Push out from solid structures (walls, palisades, chests, workbenches)
      for (const id in store.structures) {
        const s = store.structures[id];
        if (
          s.type === 'wood_foundation' ||
          s.type === 'wood_floor' ||
          s.type === 'wood_roof' ||
          s.type === 'wood_door'
        ) {
          continue;
        }
        const def = STRUCTURES[s.type];
        const minR = (def?.radius ?? 1.0) * 0.72 + 0.45;
        const dx = nextX - s.x;
        const dz = nextZ - s.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minR && dist > 0.001) {
          nextX = s.x + (dx / dist) * minR;
          nextZ = s.z + (dz / dist) * minR;
        }
      }

      this.localPos.x = nextX;
      this.localPos.z = nextZ;

      const targetYaw = Math.atan2(moveX, moveZ);
      let diff = targetYaw - this.localRotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.localRotY += diff * (1 - Math.exp(-14 * dt));

      this.walkCycle += dt * (wantsSprint ? 13.5 : 8.8);
      animState = wantsSprint ? 'sprint' : 'run';

      this.footstepTimer -= dt;
      if (this.grounded && this.footstepTimer <= 0) {
        this.footstepTimer = wantsSprint ? 0.28 : 0.42;
        const biome = getBiomeAt(this.localPos.x, this.localPos.z);
        audioEngine.playFootstep(biome === 'beach');
      }
    }

    // Vertical gravity & ground detection with coyote time
    const groundY = Math.max(-0.35, getTerrainHeight(this.localPos.x, this.localPos.z));
    if (this.grounded) {
      this.coyoteTimer = 0.12;
      this.localPos.y = groundY;
      this.localVelY = 0;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      this.localVelY -= 19.5 * dt;
      this.localPos.y += this.localVelY * dt;
      if (this.localPos.y <= groundY) {
        this.localPos.y = groundY;
        this.localVelY = 0;
        this.grounded = true;
      } else {
        animState = 'jump';
      }
    }

    if (this.localSwingTimer > 0.12) {
      animState = 'gather';
    }

    // Send authoritative movement update at 20Hz
    multiplayer.sendMove({
      x: this.localPos.x,
      y: this.localPos.y,
      z: this.localPos.z,
      rotationY: this.localRotY,
      animState,
      sprinting: wantsSprint,
    });

    // Update Build Ghost Preview
    this.updateBuildGhost(store.buildModeStructure, store.buildRotation);

    // Check nearby interactables & crafting stations (throttled ~10Hz)
    const now = performance.now();
    if (now - this.lastPromptCheck > 100) {
      this.lastPromptCheck = now;
      this.updateNearbyPrompts();
    }
  }

  private updateBuildGhost(type: StructureType | null, rotationY: number) {
    if (!type) {
      if (this.ghostGroup) {
        this.scene.remove(this.ghostGroup);
        this.ghostGroup = null;
        this.ghostType = null;
      }
      return;
    }

    if (this.ghostType !== type) {
      if (this.ghostGroup) this.scene.remove(this.ghostGroup);
      this.ghostGroup = createStructureMesh(type, this.textures, true);
      this.ghostGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.material = new THREE.MeshBasicMaterial({
            color: 0x22c55e,
            transparent: true,
            opacity: 0.48,
            wireframe: false,
            depthWrite: false,
          });
        }
      });
      this.scene.add(this.ghostGroup);
      this.ghostType = type;
    }

    if (!this.ghostGroup) return;
    const forwardDist = 4.2;
    const gx = this.localPos.x - Math.sin(this.camYaw) * forwardDist;
    const gz = this.localPos.z - Math.cos(this.camYaw) * forwardDist;
    const gy = getTerrainHeight(gx, gz);
    this.ghostPos.set(gx, gy, gz);
    this.ghostGroup.position.copy(this.ghostPos);
    this.ghostGroup.rotation.y = rotationY;

    // Validate placement
    let valid = gy >= 0.25 && Math.hypot(gx, gz) < ISLAND_RADIUS;
    const structures = useGameStore.getState().structures;
    if (valid) {
      for (const id in structures) {
        const s = structures[id];
        if (Math.hypot(s.x - gx, s.z - gz) < 1.1) {
          valid = false;
          break;
        }
      }
    }
    this.ghostValid = valid;
    const ghostColor = valid ? 0x22c55e : 0xef4444;
    this.ghostGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(
          ghostColor,
        );
      }
    });
  }

  private updateNearbyPrompts() {
    const store = useGameStore.getState();
    const me = store.localSessionId ? store.players[store.localSessionId] : null;
    if (!me) return;

    let nearCampfire = false;
    let nearWorkbench = false;
    for (const id in store.structures) {
      const s = store.structures[id];
      const d = Math.hypot(s.x - this.localPos.x, s.z - this.localPos.z);
      if (s.type === 'campfire' && d <= 7.5) nearCampfire = true;
      if (s.type === 'workbench' && d <= 7.5) nearWorkbench = true;
    }
    const nearFreshwater = isFreshwaterAt(this.localPos.x, this.localPos.z);

    if (
      store.nearCampfire !== nearCampfire ||
      store.nearWorkbench !== nearWorkbench ||
      store.nearFreshwater !== nearFreshwater
    ) {
      store.setNearbyStations({ nearCampfire, nearWorkbench, nearFreshwater });
    }

    // Find closest non-depleted resource node within 5.5m
    let bestId: string | null = null;
    let bestKind: ResourceKind | null = null;
    let bestDist = 5.4;
    for (const id in store.resources) {
      const r = store.resources[id];
      if (r.depleted) continue;
      const d = Math.hypot(r.x - this.localPos.x, r.z - this.localPos.z);
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
        bestKind = r.kind as ResourceKind;
      }
    }

    if (bestId && bestKind) {
      const verbMap: Record<ResourceKind, string> = {
        palm_tree: 'Chop Palm Tree',
        jungle_tree: 'Chop Jungle Tree',
        stone_rock: 'Mine Stone Boulder',
        fiber_bush: 'Gather Plant Fiber',
        berry_bush: 'Pick Wild Berries',
        crystal_vein: 'Mine Resonant Crystal',
        supply_crate: 'Loot Salvage Crate',
      };
      const nextLabel = verbMap[bestKind];
      if (store.interactionPrompt?.targetId !== bestId) {
        store.setInteractionPrompt({
          label: nextLabel,
          action: 'gather',
          targetId: bestId,
        });
      }
      return;
    }

    if (nearFreshwater) {
      const isFishing = me.equippedItemId === 'fishing_rod';
      const label = isFishing
        ? 'Fish & Drink at Emerald Lagoon'
        : 'Drink Fresh Lagoon Water';
      if (store.interactionPrompt?.label !== label) {
        store.setInteractionPrompt({
          label,
          action: isFishing ? 'fish' : 'drink',
        });
      }
      return;
    }

    if (store.interactionPrompt !== null) {
      store.setInteractionPrompt(null);
    }
  }

  private updateDayNightAndWeather(dt: number, worldTime: number, weather: string) {
    // 0.25 = sunrise, 0.5 = noon, 0.75 = sunset, 0.0 = midnight
    const sunAngle = (worldTime - 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle); // -1..1
    const sunOrbitR = 175;
    const sunX = Math.cos(sunAngle) * sunOrbitR;
    const sunY = sunHeight * sunOrbitR;
    const sunZ = 42;

    this.sunDisc.position.set(sunX, sunY, sunZ);
    this.moonDisc.position.set(-sunX, -sunY, -sunZ);
    this.sunDisc.visible = sunY > -15;
    this.moonDisc.visible = -sunY > -15;

    // Smooth day / sunset / night color palettes
    const dayFactor = THREE.MathUtils.clamp((sunHeight + 0.14) / 0.52, 0, 1);
    const sunsetFactor =
      THREE.MathUtils.clamp(1 - Math.abs(sunHeight - 0.05) / 0.26, 0, 1) *
      (weather === 'tropical_rain' ? 0.3 : 1);

    _colorA.setHex(0x091322); // Night sky
    _colorB.setHex(weather === 'tropical_rain' ? 0x4b6472 : 0x5fb6da); // Tropical noon sky
    _colorC.setHex(0xd97343); // Golden sunset horizon

    _colorA.lerp(_colorB, dayFactor).lerp(_colorC, sunsetFactor * 0.58);
    (this.scene.background as THREE.Color).copy(_colorA);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(_colorA);
      this.scene.fog.density =
        weather === 'tropical_rain' ? 0.0085 : 0.0044 + (1 - dayFactor) * 0.0022;
    }

    // Directional Sun/Moon light
    if (sunHeight >= -0.05) {
      this.sunLight.position.set(sunX * 0.45, Math.max(14, sunY * 0.65), sunZ);
      this.sunLight.color.setHex(0xfff1d2).lerp(_colorC, sunsetFactor * 0.5);
      this.sunLight.intensity =
        (0.35 + dayFactor * 1.95) * (weather === 'tropical_rain' ? 0.65 : 1);
    } else {
      this.sunLight.position.set(-sunX * 0.4, Math.max(20, -sunY * 0.6), -sunZ);
      this.sunLight.color.setHex(0x88b0e8);
      this.sunLight.intensity = 0.42;
    }

    this.hemiLight.intensity = 0.26 + dayFactor * 0.72;
    (this.starsPoints.material as THREE.PointsMaterial).opacity =
      THREE.MathUtils.clamp((0.2 - sunHeight) * 2.2, 0, 0.9);

    // Rain particle update
    const raining = weather === 'tropical_rain';
    this.rainMesh.visible = raining;
    if (raining) {
      for (let i = 0; i < this.rainDrops.length; i++) {
        const drop = this.rainDrops[i];
        drop.y -= drop.speed * dt;
        if (drop.y < 0) {
          drop.y = 22 + Math.random() * 5;
          drop.x = this.localPos.x + (Math.random() - 0.5) * 44;
          drop.z = this.localPos.z + (Math.random() - 0.5) * 44;
        }
        _dummyObj.position.set(drop.x, drop.y, drop.z);
        _dummyObj.rotation.set(0, 0, 0.08);
        _dummyObj.scale.set(1, 1, 1);
        _dummyObj.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummyObj.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateParticles(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummyObj.position.set(0, -100, 0);
        _dummyObj.scale.setScalar(0.001);
        _dummyObj.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummyObj.matrix);
      } else {
        p.vy -= 12 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const s = (p.life / p.maxLife) * p.size;
        _dummyObj.position.set(p.x, p.y, p.z);
        _dummyObj.rotation.set(p.life * 6, p.life * 4, 0);
        _dummyObj.scale.setScalar(Math.max(0.01, s));
        _dummyObj.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummyObj.matrix);
        this.particleMesh.setColorAt(i, p.color);
      }
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateCamera(dt: number) {
    const store = useGameStore.getState();

    if (store.screen !== 'playing') {
      // Atmospheric live-world title screen & lobby camera pan over Shipwreck Cove & Tropical Island
      this.menuOrbitAngle += dt * 0.075;
      const r = 74;
      const cx = Math.sin(this.menuOrbitAngle) * r * 0.68;
      const cz = 46 + Math.cos(this.menuOrbitAngle) * 34;
      const cy = 19 + Math.sin(this.menuOrbitAngle * 1.6) * 3.2;

      _vec3A.set(cx, cy, cz);
      _vec3B.set(0, 4.5, 16);
      const damp = 1 - Math.exp(-3.5 * dt);
      this.currentCamPos.lerp(_vec3A, damp);
      this.currentCamLook.lerp(_vec3B, damp);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
      return;
    }

    const isFirstPerson = store.settings.cameraMode === 'first_person';
    const damp = 1 - Math.exp(-14 * dt);

    if (isFirstPerson) {
      _vec3A.set(this.localPos.x, this.localPos.y + 1.72, this.localPos.z);
      this.currentCamPos.lerp(_vec3A, 1 - Math.exp(-26 * dt));
      const lookDist = 10;
      _vec3B.set(
        this.currentCamPos.x - Math.sin(this.camYaw) * Math.cos(this.camPitch) * lookDist,
        this.currentCamPos.y - Math.sin(this.camPitch) * lookDist,
        this.currentCamPos.z - Math.cos(this.camYaw) * Math.cos(this.camPitch) * lookDist,
      );
      this.currentCamLook.copy(_vec3B);
    } else {
      const dist = 7.4;
      const horiz = Math.cos(this.camPitch) * dist;
      const vert = Math.sin(this.camPitch) * dist + 2.35;
      let targetX = this.localPos.x + Math.sin(this.camYaw) * horiz;
      let targetZ = this.localPos.z + Math.cos(this.camYaw) * horiz;
      let targetY = this.localPos.y + vert;

      // Prevent camera from dipping underground
      const groundAtCam = getTerrainHeight(targetX, targetZ);
      targetY = Math.max(targetY, groundAtCam + 0.9);

      _vec3A.set(targetX, targetY, targetZ);
      _vec3B.set(this.localPos.x, this.localPos.y + 1.55, this.localPos.z);

      this.currentCamPos.lerp(_vec3A, damp);
      this.currentCamLook.lerp(_vec3B, damp);
    }

    // Apply decaying camera shake
    this.camera.position.copy(this.currentCamPos);
    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-12 * dt);
    }
    this.camera.lookAt(this.currentCamLook);

    // Keep shadow frustum centered near player
    this.sunLight.target.position.set(this.localPos.x, 0, this.localPos.z);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    const nowSec = now / 1000;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    } else {
      this.oceanUniforms.uTime.value = nowSec;
      const store = useGameStore.getState();

      if (store.screen === 'playing') {
        this.updateLocalPlayer(dt);
      }
      this.syncWorldEntities(dt, nowSec);
      this.updateDayNightAndWeather(dt, store.worldTime, store.weather);
      this.updateParticles(dt);
      this.updateCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unsubEffects();

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }

    this.textures.dispose();
    this.renderer.dispose();
  }
}
