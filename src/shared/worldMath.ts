import type { ResourceKind, ResourceNodeData } from './types.ts';

export const ISLAND_RADIUS = 96;
export const WATER_LEVEL = 0.0;
export const LAGOON_CENTER = { x: -28, z: 6 };
export const LAGOON_RADIUS = 13.5;

export interface StaticCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
}

// Smooth deterministic hash noise for shared client/server heightfield
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.02;
    amp *= 0.48;
  }
  return value;
}

/**
 * Deterministic tropical island heightfield shared identically by client 3D terrain
 * and server-authoritative movement/spawning.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Slightly organic coastline contour
  const angle = Math.atan2(z, x);
  const coastWarp =
    Math.sin(angle * 3 + 0.6) * 6.5 +
    Math.cos(angle * 5 - 0.9) * 3.8 +
    Math.sin(angle * 2 - 1.2) * 5.0;
  const effectiveRadius = ISLAND_RADIUS + coastWarp;
  const dist = Math.hypot(x, z);
  const normDist = dist / effectiveRadius;

  if (normDist >= 1.32) {
    return -7.5;
  }

  // Smooth beach-to-inland radial profile
  let base = 0;
  if (normDist < 0.72) {
    const t = 1 - normDist / 0.72;
    base = 1.6 + Math.pow(t, 1.35) * 6.2;
  } else if (normDist < 1.0) {
    const t = (normDist - 0.72) / 0.28;
    const smooth = t * t * (3 - 2 * t);
    base = 1.6 * (1 - smooth) - 0.8 * smooth;
  } else {
    const t = (normDist - 1.0) / 0.32;
    base = -0.8 - t * 6.7;
  }

  // Undulating jungle hills
  const interiorMask = Math.max(0, Math.min(1, 1 - Math.max(0, normDist - 0.58) / 0.35));
  const detail = fbm(x * 0.028 + 11.4, z * 0.028 - 4.2) * 3.8 * interiorMask;
  let h = base + detail;

  // Shipwreck Cove gentle flat landing beach around (0, 56)
  const distShip = Math.hypot(x - 0, z - 56);
  if (distShip < 18) {
    const t = 1 - distShip / 18;
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s * 0.65) + 1.15 * (s * 0.65);
  }

  // Emerald Lagoon freshwater basin at (-28, 6)
  const distLagoon = Math.hypot(x - LAGOON_CENTER.x, z - LAGOON_CENTER.z);
  if (distLagoon < LAGOON_RADIUS + 8) {
    const t = Math.max(0, 1 - distLagoon / (LAGOON_RADIUS + 8));
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s) + -0.75 * s;
  }

  // Ancient Jungle Ruins plateau at (6, -16)
  const distRuins = Math.hypot(x - 6, z - -16);
  if (distRuins < 15) {
    const t = 1 - distRuins / 15;
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s * 0.75) + 5.6 * (s * 0.75);
  }

  // Abandoned Research Outpost bluff at (46, -6)
  const distOutpost = Math.hypot(x - 46, z - -6);
  if (distOutpost < 16) {
    const t = 1 - distOutpost / 16;
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s * 0.75) + 4.8 * (s * 0.75);
  }

  // Volcanic Ridge Summit peak at (4, -56)
  const distSummit = Math.hypot(x - 4, z - -56);
  if (distSummit < 24) {
    const t = 1 - distSummit / 24;
    const s = t * t * (3 - 2 * t);
    h += s * 8.6;
  }

  // Whispering Cavern rocky rise at (-46, -34)
  const distCavern = Math.hypot(x - -46, z - -34);
  if (distCavern < 18) {
    const t = 1 - distCavern / 18;
    const s = t * t * (3 - 2 * t);
    h = h * (1 - s * 0.55) + 3.4 * (s * 0.55);
  }

  return h;
}

export function isFreshwaterAt(x: number, z: number): boolean {
  return Math.hypot(x - LAGOON_CENTER.x, z - LAGOON_CENTER.z) <= LAGOON_RADIUS + 3.5;
}

export function getBiomeAt(
  x: number,
  z: number,
): 'ocean' | 'beach' | 'lagoon' | 'jungle' | 'highland' | 'ruins' {
  const distLagoon = Math.hypot(x - LAGOON_CENTER.x, z - LAGOON_CENTER.z);
  if (distLagoon < LAGOON_RADIUS + 1.5) return 'lagoon';
  const distRuins = Math.hypot(x - 6, z - -16);
  if (distRuins < 12) return 'ruins';
  const h = getTerrainHeight(x, z);
  if (h < -0.15) return 'ocean';
  if (h < 2.05) return 'beach';
  if (h > 8.2) return 'highland';
  return 'jungle';
}

export function getStaticColliders(): StaticCollider[] {
  return [
    // Shipwreck hull segments at (0, 62)
    { id: 'ship_hull_1', x: -3.5, z: 65, radius: 3.4 },
    { id: 'ship_hull_2', x: 2.8, z: 66.5, radius: 3.2 },
    // Ruins corner monoliths
    { id: 'ruins_p1', x: 1.2, z: -11.5, radius: 1.1 },
    { id: 'ruins_p2', x: 10.8, z: -11.5, radius: 1.1 },
    { id: 'ruins_p3', x: 1.2, z: -20.5, radius: 1.1 },
    { id: 'ruins_p4', x: 10.8, z: -20.5, radius: 1.1 },
    // Cavern flanking cliff boulders
    { id: 'cavern_left', x: -51.5, z: -34, radius: 3.6 },
    { id: 'cavern_right', x: -40.5, z: -34, radius: 3.6 },
    { id: 'cavern_back', x: -46, z: -40.5, radius: 4.0 },
    // Research Outpost building core
    { id: 'outpost_shack', x: 48.5, z: -8.5, radius: 3.2 },
  ];
}

// Seeded PRNG for identical resource node generation on client and server
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedNodes: ResourceNodeData[] | null = null;

export function getInitialResourceNodes(): ResourceNodeData[] {
  if (cachedNodes) {
    return cachedNodes.map((n) => ({ ...n }));
  }

  const rng = mulberry32(20261201);
  const nodes: ResourceNodeData[] = [];
  const colliders = getStaticColliders();

  const isClear = (x: number, z: number, minGap: number): boolean => {
    // Keep spawn beach center clear
    if (Math.hypot(x - 0, z - 56) < 6.5) return false;
    // Keep lagoon water clear
    if (Math.hypot(x - LAGOON_CENTER.x, z - LAGOON_CENTER.z) < LAGOON_RADIUS + 1.5) return false;
    for (const c of colliders) {
      if (Math.hypot(x - c.x, z - c.z) < c.radius + 2.4) return false;
    }
    for (const n of nodes) {
      if (Math.hypot(x - n.x, z - n.z) < minGap) return false;
    }
    return true;
  };

  const addNode = (kind: ResourceKind, x: number, z: number, scale = 1) => {
    const y = getTerrainHeight(x, z);
    const maxHpMap: Record<ResourceKind, number> = {
      palm_tree: 3,
      jungle_tree: 4,
      stone_rock: 3,
      fiber_bush: 1,
      berry_bush: 1,
      crystal_vein: 3,
      supply_crate: 1,
    };
    nodes.push({
      id: `res_${nodes.length + 1}`,
      kind,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
      scale: Number(scale.toFixed(2)),
      rotationY: Number((rng() * Math.PI * 2).toFixed(2)),
      hp: maxHpMap[kind],
      maxHp: maxHpMap[kind],
      depleted: false,
    });
  };

  // Curated starter resources right around Shipwreck Cove so first 60s gameplay flows instantly
  addNode('palm_tree', -9.5, 52, 1.05);
  addNode('palm_tree', 10.5, 50.5, 1.1);
  addNode('palm_tree', -14, 45, 0.95);
  addNode('stone_rock', 7.5, 55, 1.0);
  addNode('stone_rock', -8, 59, 0.9);
  addNode('fiber_bush', 4.5, 49.5, 1.0);
  addNode('fiber_bush', -6.5, 48, 1.05);
  addNode('berry_bush', 12, 46, 1.0);
  addNode('supply_crate', -4.2, 60.2, 1.0);
  addNode('supply_crate', 5.8, 61.5, 1.0);

  // Curated rare Crystal Veins in Whispering Cavern & Ancient Ruins
  addNode('crystal_vein', -45.5, -35.5, 1.15);
  addNode('crystal_vein', -47.8, -32.2, 1.0);
  addNode('crystal_vein', -43.2, -31.8, 0.95);
  addNode('crystal_vein', 6.2, -16.2, 1.1);
  addNode('crystal_vein', 2.4, -54.5, 1.05);

  // Curated Salvage Crates at Abandoned Research Outpost & Ruins
  addNode('supply_crate', 44.5, -5.5, 1.0);
  addNode('supply_crate', 46.2, -2.5, 1.0);
  addNode('supply_crate', 50.8, -4.2, 1.0);
  addNode('supply_crate', 8.5, -14.2, 1.0);
  addNode('supply_crate', -39.5, -28.5, 1.0);

  // Procedural island-wide palms, jungle trees, boulders, fiber & berry bushes
  const targets: Array<{ kind: ResourceKind; count: number; minH: number; maxH: number; gap: number }> = [
    { kind: 'palm_tree', count: 32, minH: 0.7, maxH: 3.1, gap: 6.2 },
    { kind: 'jungle_tree', count: 36, minH: 2.6, maxH: 10.5, gap: 6.8 },
    { kind: 'stone_rock', count: 22, minH: 0.9, maxH: 13.5, gap: 6.0 },
    { kind: 'fiber_bush', count: 22, minH: 1.2, maxH: 8.5, gap: 4.5 },
    { kind: 'berry_bush', count: 18, minH: 1.6, maxH: 8.0, gap: 5.0 },
  ];

  for (const cfg of targets) {
    let placed = 0;
    let attempts = 0;
    while (placed < cfg.count && attempts < cfg.count * 25) {
      attempts++;
      const r = 10 + Math.sqrt(rng()) * (ISLAND_RADIUS - 14);
      const theta = rng() * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const h = getTerrainHeight(x, z);
      if (h < cfg.minH || h > cfg.maxH) continue;
      if (!isClear(x, z, cfg.gap)) continue;
      const scale = 0.85 + rng() * 0.32;
      addNode(cfg.kind, x, z, scale);
      placed++;
    }
  }

  cachedNodes = nodes;
  return nodes.map((n) => ({ ...n }));
}
