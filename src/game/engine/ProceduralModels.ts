import * as THREE from 'three';
import type {
  EnemyKind,
  HatStyle,
  ResourceKind,
  StructureType,
} from '../../shared/types.ts';
import { getTerrainHeight, LAGOON_CENTER, LAGOON_RADIUS } from '../../shared/worldMath.ts';
import {
  createNameplateSprite,
  drawNameplate,
  type TextureLibrary,
} from './ProceduralTextures.ts';

export interface CharacterRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  heldToolSlot: THREE.Group;
  torchLight: THREE.PointLight;
  nameSprite: THREE.Sprite;
  currentEquipped: string;
  currentName: string;
  currentHpBucket: number;
}

export function createCharacterRig(
  name: string,
  outfitColor: string,
  hatStyle: HatStyle,
  isHost: boolean,
  isLocal: boolean,
  textures: TextureLibrary,
): CharacterRig {
  const group = new THREE.Group();

  // Contact shadow disc grounded at y = 0.03
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdba57e,
    roughness: 0.72,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(outfitColor || '#d97706'),
    roughness: 0.78,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d38,
    roughness: 0.85,
    metalness: 0.05,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x2b1d14,
    roughness: 0.55,
    metalness: 0.12,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x5c3820,
    roughness: 0.5,
    metalness: 0.14,
  });

  // Legs
  const makeLeg = (xOffset: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOffset, 0.72, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.24), pantsMat);
    thigh.position.y = -0.28;
    thigh.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.32), bootMat);
    boot.position.set(0, -0.62, 0.03);
    boot.castShadow = true;
    leg.add(thigh, boot);
    return leg;
  };

  const leftLeg = makeLeg(-0.16);
  const rightLeg = makeLeg(0.16);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso + belt
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.7, 0.34), shirtMat);
  torso.position.y = 1.07;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.11, 0.37), leatherMat);
  belt.position.y = 0.77;
  bodyPivot.add(belt);

  // Survival Backpack + Rolled Bedroll
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.22), leatherMat);
  pack.position.set(0, 1.12, -0.26);
  pack.castShadow = true;
  bodyPivot.add(pack);

  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.48, 10),
    new THREE.MeshStandardMaterial({ color: 0xc2b280, roughness: 0.88 }),
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.41, -0.26);
  bodyPivot.add(bedroll);

  // Head + eyes
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
  head.position.y = 1.65;
  head.castShadow = true;
  bodyPivot.add(head);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), eyeMat);
  leftEye.position.set(-0.09, 1.68, 0.21);
  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), eyeMat);
  rightEye.position.set(0.09, 1.68, 0.21);
  bodyPivot.add(leftEye, rightEye);

  // Hair / Hat Customization
  if (hatStyle === 'straw_hat') {
    const strawMat = new THREE.MeshStandardMaterial({
      color: 0xd9b36c,
      roughness: 0.9,
    });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 0.05, 16), strawMat);
    brim.position.y = 1.85;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.18, 14), strawMat);
    crown.position.y = 1.94;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.245, 0.255, 0.05, 14),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.6 }),
    );
    band.position.y = 1.88;
    bodyPivot.add(brim, crown, band);
  } else if (hatStyle === 'explorer') {
    const expMat = new THREE.MeshStandardMaterial({ color: 0x574838, roughness: 0.78 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.04, 14), expMat);
    brim.position.y = 1.85;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), expMat);
    dome.position.y = 1.85;
    bodyPivot.add(brim, dome);
  } else if (hatStyle === 'bandana') {
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.16, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 0.85 }),
    );
    hair.position.y = 1.86;
    const bandana = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.09, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 }),
    );
    bandana.position.y = 1.77;
    bodyPivot.add(hair, bandana);
  } else {
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.17, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 0.85 }),
    );
    hair.position.y = 1.84;
    bodyPivot.add(hair);
  }

  // Arms
  const makeArm = (xOffset: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 1.36, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.2), shirtMat);
    sleeve.position.y = -0.17;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.3, 0.17), skinMat);
    forearm.position.y = -0.45;
    arm.add(sleeve, forearm);
    return arm;
  };

  const leftArm = makeArm(-0.4);
  const rightArm = makeArm(0.4);
  bodyPivot.add(leftArm, rightArm);

  // Held Tool Slot on Right Hand
  const heldToolSlot = new THREE.Group();
  heldToolSlot.position.set(0, -0.56, 0.18);
  rightArm.add(heldToolSlot);

  // Torch PointLight (toggled when torch equipped)
  const torchLight = new THREE.PointLight(0xff943b, 0, 14, 1.8);
  torchLight.position.set(0.35, 1.35, 0.55);
  group.add(torchLight);

  // Floating Nameplate (hidden for local player)
  const nameSprite = createNameplateSprite(name, 1, isHost);
  nameSprite.position.set(0, 2.55, 0);
  nameSprite.visible = !isLocal;
  group.add(nameSprite);

  return {
    group,
    bodyPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    heldToolSlot,
    torchLight,
    nameSprite,
    currentEquipped: '',
    currentName: name,
    currentHpBucket: 20,
  };
}

export function updateRigEquippedMesh(rig: CharacterRig, itemId: string) {
  if (rig.currentEquipped === itemId) return;
  rig.currentEquipped = itemId;

  while (rig.heldToolSlot.children.length > 0) {
    rig.heldToolSlot.remove(rig.heldToolSlot.children[0]);
  }
  rig.torchLight.intensity = 0;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d25, roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x878d92, roughness: 0.55, metalness: 0.25 });

  if (itemId === 'torch') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.55, 8), woodMat);
    handle.rotation.x = Math.PI / 3;
    handle.position.set(0, 0.1, 0.16);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.22, 8),
      new THREE.MeshBasicMaterial({ color: 0xffa62b }),
    );
    flame.position.set(0, 0.26, 0.36);
    rig.heldToolSlot.add(handle, flame);
    rig.torchLight.intensity = 3.2;
  } else if (itemId === 'stone_axe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 8), woodMat);
    shaft.rotation.x = Math.PI / 2.6;
    shaft.position.set(0, 0.12, 0.2);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.28), stoneMat);
    blade.position.set(0, 0.22, 0.42);
    rig.heldToolSlot.add(shaft, blade);
  } else if (itemId === 'stone_pickaxe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), woodMat);
    shaft.rotation.x = Math.PI / 2.6;
    shaft.position.set(0, 0.12, 0.2);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.08), stoneMat);
    head.position.set(0, 0.24, 0.42);
    rig.heldToolSlot.add(shaft, head);
  } else if (itemId === 'wooden_spear') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 1.55, 8), woodMat);
    pole.rotation.x = Math.PI / 2.1;
    pole.position.set(0, 0.08, 0.45);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), stoneMat);
    tip.rotation.x = Math.PI / 2.1;
    tip.position.set(0, 0.16, 1.24);
    rig.heldToolSlot.add(pole, tip);
  } else if (itemId === 'basic_knife') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), woodMat);
    grip.rotation.x = Math.PI / 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.07, 0.28), stoneMat);
    blade.position.set(0, 0, 0.2);
    rig.heldToolSlot.add(grip, blade);
  } else if (itemId === 'fishing_rod') {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.026, 1.4, 6), woodMat);
    rod.rotation.x = Math.PI / 3;
    rod.position.set(0, 0.3, 0.48);
    rig.heldToolSlot.add(rod);
  }
}

export function refreshRigNameplate(
  rig: CharacterRig,
  name: string,
  hp: number,
  isHost: boolean,
) {
  const bucket = Math.round(hp / 5);
  if (rig.currentName === name && rig.currentHpBucket === bucket) return;
  rig.currentName = name;
  rig.currentHpBucket = bucket;
  const canvas = rig.nameSprite.userData.canvas as HTMLCanvasElement;
  const texture = rig.nameSprite.userData.texture as THREE.CanvasTexture;
  if (canvas && texture) {
    drawNameplate(canvas, name, hp / 100, isHost);
    texture.needsUpdate = true;
  }
}

/**
 * Multi-part procedural resource node models grounded at y = 0.
 */
export function createResourceNodeMesh(
  kind: ResourceKind,
  textures: TextureLibrary,
): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'palm_tree') {
    const trunkMat = new THREE.MeshStandardMaterial({
      map: textures.bark,
      color: 0x9b7956,
      roughness: 0.9,
    });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x2f8f46,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const coconutMat = new THREE.MeshStandardMaterial({
      color: 0x5c361a,
      roughness: 0.85,
    });

    // Curved 3-segment palm trunk
    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.0, 8), trunkMat);
    seg1.position.set(0, 1.0, 0);
    seg1.rotation.z = 0.08;
    seg1.castShadow = true;

    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.1, 8), trunkMat);
    seg2.position.set(-0.22, 2.95, 0);
    seg2.rotation.z = 0.14;
    seg2.castShadow = true;

    const seg3 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.8, 8), trunkMat);
    seg3.position.set(-0.48, 4.75, 0);
    seg3.rotation.z = 0.18;
    seg3.castShadow = true;
    group.add(seg1, seg2, seg3);

    const crown = new THREE.Group();
    crown.position.set(-0.64, 5.55, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const frondPivot = new THREE.Group();
      frondPivot.rotation.y = a;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.65, 4), frondMat);
      frond.scale.set(1.1, 1, 0.18);
      frond.rotation.x = Math.PI * 0.42;
      frond.position.set(0, 0.05, 1.25);
      frond.castShadow = true;
      frondPivot.add(frond);
      crown.add(frondPivot);
    }
    for (let c = 0; c < 3; c++) {
      const a = (c / 3) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), coconutMat);
      nut.position.set(Math.cos(a) * 0.24, -0.22, Math.sin(a) * 0.24);
      crown.add(nut);
    }
    group.add(crown);
  } else if (kind === 'jungle_tree') {
    const trunkMat = new THREE.MeshStandardMaterial({
      map: textures.bark,
      color: 0x5c422c,
      roughness: 0.92,
    });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x1f6e3c, roughness: 0.78 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x2d8a4e, roughness: 0.74 });

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 4.4, 8), trunkMat);
    trunk.position.y = 2.2;
    trunk.castShadow = true;
    group.add(trunk);

    const canopy1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.15, 1), leafMat1);
    canopy1.scale.set(1.25, 0.72, 1.2);
    canopy1.position.set(0, 4.7, 0);
    canopy1.castShadow = true;

    const canopy2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), leafMat2);
    canopy2.scale.set(1.15, 0.7, 1.15);
    canopy2.position.set(0.85, 5.5, 0.45);
    canopy2.castShadow = true;

    const canopy3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), leafMat2);
    canopy3.scale.set(1.1, 0.65, 1.1);
    canopy3.position.set(-0.9, 5.15, -0.35);
    group.add(canopy1, canopy2, canopy3);
  } else if (kind === 'stone_rock') {
    const rockMat = new THREE.MeshStandardMaterial({
      map: textures.stone,
      color: 0x858a88,
      roughness: 0.88,
      metalness: 0.08,
    });
    const main = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), rockMat);
    main.scale.set(1.15, 0.78, 1.0);
    main.position.y = 0.62;
    main.castShadow = true;
    main.receiveShadow = true;

    const side = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), rockMat);
    side.position.set(0.72, 0.4, 0.35);
    side.castShadow = true;

    const moss = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color: 0x4b7438, roughness: 0.92 }),
    );
    moss.scale.set(1.4, 0.35, 1.2);
    moss.position.set(-0.2, 1.25, 0.1);
    group.add(main, side, moss);
  } else if (kind === 'fiber_bush') {
    const fernMat = new THREE.MeshStandardMaterial({
      color: 0x4d8c36,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.15, 4), fernMat);
      blade.scale.set(1, 1, 0.22);
      blade.rotation.set(0.55, a, 0);
      blade.position.set(Math.sin(a) * 0.32, 0.42, Math.cos(a) * 0.32);
      group.add(blade);
    }
  } else if (kind === 'berry_bush') {
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x2d6a36, roughness: 0.85 });
    const berryMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      roughness: 0.32,
      emissive: 0x4c0519,
      emissiveIntensity: 0.35,
    });
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 1), bushMat);
    base.scale.set(1.15, 0.82, 1.1);
    base.position.y = 0.48;
    base.castShadow = true;
    group.add(base);

    const offsets = [
      [0.45, 0.72, 0.32],
      [-0.42, 0.65, 0.38],
      [0.12, 0.86, -0.4],
      [-0.25, 0.78, -0.35],
      [0.5, 0.52, -0.18],
    ];
    for (const [bx, by, bz] of offsets) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), berryMat);
      berry.position.set(bx, by, bz);
      group.add(berry);
    }
  } else if (kind === 'crystal_vein') {
    const rockBase = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.9 }),
    );
    rockBase.scale.set(1.2, 0.65, 1.1);
    rockBase.position.y = 0.42;
    group.add(rockBase);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.85,
      roughness: 0.16,
      metalness: 0.35,
    });
    const spires = [
      { x: 0, z: 0, h: 1.5, r: 0.24, tilt: 0.08 },
      { x: 0.36, z: 0.18, h: 1.05, r: 0.18, tilt: -0.28 },
      { x: -0.32, z: -0.15, h: 1.15, r: 0.2, tilt: 0.24 },
    ];
    for (const sp of spires) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(sp.r, sp.h, 6), crystalMat);
      shard.position.set(sp.x, 0.45 + sp.h * 0.45, sp.z);
      shard.rotation.z = sp.tilt;
      group.add(shard);
    }
  } else if (kind === 'supply_crate') {
    const crateMat = new THREE.MeshStandardMaterial({
      map: textures.woodPlank,
      color: 0xb07c45,
      roughness: 0.82,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x3f4750,
      roughness: 0.42,
      metalness: 0.72,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.86, 1.1), crateMat);
    box.position.y = 0.43;
    box.castShadow = true;
    const band1 = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.12, 1.14), bandMat);
    band1.position.y = 0.2;
    const band2 = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.12, 1.14), bandMat);
    band2.position.y = 0.68;
    const latch = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.16, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.6, roughness: 0.3 }),
    );
    latch.position.set(0, 0.56, 0.56);
    group.add(box, band1, band2, latch);
  }

  return group;
}

/**
 * Buildable structure composite 3D models (used for both live structures and ghost previews).
 */
export function createStructureMesh(
  type: StructureType,
  textures: TextureLibrary,
  isGhost = false,
): THREE.Group {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    map: isGhost ? null : textures.woodPlank,
    color: 0x9c6838,
    roughness: 0.82,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: isGhost ? null : textures.bark,
    color: 0x624024,
    roughness: 0.9,
  });
  const thatchMat = new THREE.MeshStandardMaterial({
    map: isGhost ? null : textures.thatch,
    color: 0xc9a048,
    roughness: 0.92,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: isGhost ? null : textures.stone,
    color: 0x767b7a,
    roughness: 0.88,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x52606d,
    roughness: 0.35,
    metalness: 0.8,
  });

  switch (type) {
    case 'wood_foundation': {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.26, 3.6), woodMat);
      deck.position.y = 0.56;
      deck.castShadow = !isGhost;
      deck.receiveShadow = !isGhost;
      group.add(deck);
      for (const [px, pz] of [
        [-1.55, -1.55],
        [1.55, -1.55],
        [-1.55, 1.55],
        [1.55, 1.55],
      ]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.9, 8), darkWoodMat);
        post.position.set(px, 0.25, pz);
        group.add(post);
      }
      break;
    }
    case 'wood_floor': {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.16, 3.5), woodMat);
      deck.position.y = 0.1;
      deck.receiveShadow = !isGhost;
      group.add(deck);
      break;
    }
    case 'wood_wall': {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.75, 0.26), woodMat);
      wall.position.y = 1.38;
      wall.castShadow = !isGhost;
      wall.receiveShadow = !isGhost;
      group.add(wall);
      for (const px of [-1.62, 0, 1.62]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.85, 0.32), darkWoodMat);
        pillar.position.set(px, 1.42, 0);
        group.add(pillar);
      }
      break;
    }
    case 'wood_door': {
      const leftSide = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.75, 0.26), woodMat);
      leftSide.position.set(-1.17, 1.38, 0);
      const rightSide = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.75, 0.26), woodMat);
      rightSide.position.set(1.17, 1.38, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 0.3), darkWoodMat);
      lintel.position.set(0, 2.43, 0);
      const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.08, 2.02, 0.12), darkWoodMat);
      doorLeaf.position.set(-0.32, 1.02, 0.42);
      doorLeaf.rotation.y = -0.62; // Welcoming half-open door
      group.add(leftSide, rightSide, lintel, doorLeaf);
      break;
    }
    case 'wood_roof': {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.85, 1.35, 4), thatchMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 3.15;
      roof.castShadow = !isGhost;
      group.add(roof);
      for (const [px, pz] of [
        [-1.55, -1.55],
        [1.55, -1.55],
        [-1.55, 1.55],
        [1.55, 1.55],
      ]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.65, 8), darkWoodMat);
        post.position.set(px, 1.32, pz);
        group.add(post);
      }
      break;
    }
    case 'campfire': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneMat);
        st.position.set(Math.cos(a) * 0.72, 0.15, Math.sin(a) * 0.72);
        group.add(st);
      }
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.0, 7), darkWoodMat);
        log.rotation.z = Math.PI / 2 - 0.35;
        log.rotation.y = (i / 4) * Math.PI;
        log.position.y = 0.24;
        group.add(log);
      }
      const flameOuter = new THREE.Mesh(
        new THREE.ConeGeometry(0.36, 0.95, 7),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 }),
      );
      flameOuter.position.y = 0.62;
      flameOuter.name = 'campfireFlame';
      const flameInner = new THREE.Mesh(
        new THREE.ConeGeometry(0.2, 0.62, 7),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      flameInner.position.y = 0.52;
      flameInner.name = 'campfireFlameInner';
      group.add(flameOuter, flameInner);

      if (!isGhost) {
        const light = new THREE.PointLight(0xff8c2b, 5.5, 22, 1.7);
        light.position.set(0, 1.25, 0);
        light.name = 'campfireLight';
        group.add(light);
      }
      break;
    }
    case 'storage_chest': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.78, 0.88), woodMat);
      body.position.y = 0.39;
      body.castShadow = !isGhost;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.22, 0.92), darkWoodMat);
      lid.position.y = 0.86;
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.1), metalMat);
      clasp.position.set(0, 0.72, 0.45);
      group.add(body, lid, clasp);
      break;
    }
    case 'workbench': {
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.16, 1.05), woodMat);
      top.position.y = 1.02;
      top.castShadow = !isGhost;
      group.add(top);
      for (const [lx, lz] of [
        [-0.86, -0.4],
        [0.86, -0.4],
        [-0.86, 0.4],
        [0.86, 0.4],
      ]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), darkWoodMat);
        leg.position.set(lx, 0.5, lz);
        group.add(leg);
      }
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.82), darkWoodMat);
      shelf.position.y = 0.34;
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.28), metalMat);
      anvil.position.set(0.48, 1.21, 0);
      group.add(shelf, anvil);
      break;
    }
    case 'wood_palisade': {
      for (let i = -3; i <= 3; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 2.35, 7), darkWoodMat);
        log.position.set(i * 0.42, 1.18, 0);
        log.castShadow = !isGhost;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 7), woodMat);
        spike.position.set(i * 0.42, 2.56, 0);
        group.add(log, spike);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.2, 0.22), woodMat);
      rail.position.set(0, 1.5, 0.12);
      group.add(rail);
      break;
    }
    case 'signal_beacon': {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.45, 8), stoneMat);
      plinth.position.y = 0.22;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.58, 5.2, 8), metalMat);
      tower.position.y = 2.9;
      tower.castShadow = !isGhost;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.75, 0.09, 10, 24),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.28 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 5.2;
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      core.position.y = 5.75;
      core.name = 'beaconCore';
      group.add(plinth, tower, ring, core);

      if (!isGhost) {
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.55, 85, 12, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.28,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        beam.position.y = 48;
        const light = new THREE.PointLight(0x38bdf8, 8, 36, 1.4);
        light.position.set(0, 6, 0);
        group.add(beam, light);
      }
      break;
    }
  }

  return group;
}

/**
 * Multi-part Wildlife & Night Creature 3D Models
 */
export function createEnemyMesh(
  kind: EnemyKind,
  textures: TextureLibrary,
): THREE.Group {
  const group = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  group.add(shadow);

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'enemyBody';
  group.add(bodyGroup);

  if (kind === 'wild_boar') {
    const furMat = new THREE.MeshStandardMaterial({ color: 0x4f3524, roughness: 0.9 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0x8f6250, roughness: 0.78 });
    const tuskMat = new THREE.MeshStandardMaterial({ color: 0xf5f0df, roughness: 0.35 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 1.28), furMat);
    body.position.set(0, 0.65, 0);
    body.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.52), furMat);
    head.position.set(0, 0.68, 0.78);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.24), snoutMat);
    snout.position.set(0, 0.58, 1.08);

    const tuskL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 6), tuskMat);
    tuskL.rotation.x = Math.PI / 3;
    tuskL.position.set(-0.18, 0.62, 1.06);
    const tuskR = tuskL.clone();
    tuskR.position.x = 0.18;

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.16, 1.05),
      new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.95 }),
    );
    ridge.position.set(0, 1.02, 0.05);
    bodyGroup.add(body, head, snout, tuskL, tuskR, ridge);

    for (const [lx, lz] of [
      [-0.26, 0.42],
      [0.26, 0.42],
      [-0.26, -0.42],
      [0.26, -0.42],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.16), furMat);
      leg.position.set(lx, 0.21, lz);
      bodyGroup.add(leg);
    }
  } else {
    // Night Stalker
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1a1523,
      roughness: 0.65,
      metalness: 0.22,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.35, 6), darkMat);
    torso.position.set(0, 1.15, 0);
    torso.castShadow = true;

    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), darkMat);
    head.position.set(0, 1.9, 0.18);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), eyeMat);
    eyeL.position.set(-0.11, 1.94, 0.42);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.11;

    const clawL = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.85, 5), darkMat);
    clawL.rotation.x = Math.PI / 3;
    clawL.position.set(-0.48, 1.18, 0.35);
    const clawR = clawL.clone();
    clawR.position.x = 0.48;

    bodyGroup.add(torso, head, eyeL, eyeR, clawL, clawR);
  }

  // Windup telegraph ring around feet
  const telegraph = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.25, 20),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    }),
  );
  telegraph.rotation.x = -Math.PI / 2;
  telegraph.position.y = 0.08;
  telegraph.name = 'windupRing';
  group.add(telegraph);

  return group;
}

/**
 * Hand-crafted Island Points of Interest (Shipwreck, Lagoon, Ruins, Cavern, Outpost, Summit).
 */
export function buildIslandLandmarks(textures: TextureLibrary): THREE.Group {
  const root = new THREE.Group();

  const shipWood = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0x6f4a2e,
    roughness: 0.88,
  });
  const darkTimber = new THREE.MeshStandardMaterial({
    map: textures.bark,
    color: 0x452d1d,
    roughness: 0.92,
  });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc8,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const ruinStone = new THREE.MeshStandardMaterial({
    map: textures.stone,
    color: 0x707870,
    roughness: 0.9,
  });
  const cliffStone = new THREE.MeshStandardMaterial({
    map: textures.stone,
    color: 0x43484c,
    roughness: 0.92,
  });
  const rustMetal = new THREE.MeshStandardMaterial({
    color: 0x6b5041,
    roughness: 0.62,
    metalness: 0.65,
  });

  // 1. SHIPWRECK COVE (S.S. Meridian) around (0, 65)
  const ship = new THREE.Group();
  const shipY = getTerrainHeight(0, 65.5);
  ship.position.set(0, shipY - 0.15, 65.5);
  ship.rotation.y = 0.32;
  ship.rotation.z = -0.18;

  const hullMain = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.8, 4.4), shipWood);
  hullMain.position.set(0, 1.3, 0);
  hullMain.castShadow = true;
  hullMain.receiveShadow = true;

  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.7, 5.2, 4), shipWood);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.x = Math.PI / 4;
  bow.position.set(7.4, 1.5, 0);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 9.2, 8), darkTimber);
  mast.position.set(1.2, 5.2, 0);
  mast.rotation.z = -0.14;
  mast.castShadow = true;

  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5.4, 8), darkTimber);
  yard.rotation.x = Math.PI / 2;
  yard.position.set(1.6, 7.6, 0);

  const sail = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.8), sailMat);
  sail.position.set(1.9, 5.9, 0.35);
  sail.rotation.y = Math.PI / 2 + 0.15;

  ship.add(hullMain, bow, mast, yard, sail);
  root.add(ship);

  // 2. EMERALD LAGOON Freshwater Basin at (-28, 6)
  const lagoonSurface = new THREE.Mesh(
    new THREE.CircleGeometry(LAGOON_RADIUS + 2.5, 32),
    new THREE.MeshStandardMaterial({
      color: 0x16b5b0,
      roughness: 0.18,
      metalness: 0.1,
      transparent: true,
      opacity: 0.84,
    }),
  );
  lagoonSurface.rotation.x = -Math.PI / 2;
  lagoonSurface.position.set(LAGOON_CENTER.x, 0.12, LAGOON_CENTER.z);
  root.add(lagoonSurface);

  // Lagoon shore reeds & smooth rocks
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.85 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rx = LAGOON_CENTER.x + Math.cos(a) * (LAGOON_RADIUS + 0.8);
    const rz = LAGOON_CENTER.z + Math.sin(a) * (LAGOON_RADIUS + 0.8);
    const ry = getTerrainHeight(rx, rz);
    if (i % 2 === 0) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), ruinStone);
      rock.scale.set(1.3, 0.6, 1.1);
      rock.position.set(rx, ry + 0.2, rz);
      root.add(rock);
    } else {
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.5, 5), reedMat);
      reed.position.set(rx, ry + 0.65, rz);
      root.add(reed);
    }
  }

  // 3. ANCIENT JUNGLE RUINS at (6, -16)
  const ruins = new THREE.Group();
  const ruinsY = getTerrainHeight(6, -16);
  ruins.position.set(6, ruinsY, -16);

  const dais = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.65, 11.5), ruinStone);
  dais.position.y = 0.25;
  dais.receiveShadow = true;
  ruins.add(dais);

  const pillarCoords = [
    [-4.8, -4.5, 5.4],
    [4.8, -4.5, 5.4],
    [-4.8, 4.5, 4.1],
    [4.8, 4.5, 5.4],
  ];
  for (const [px, pz, ph] of pillarCoords) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, ph, 8), ruinStone);
    col.position.set(px, ph / 2 + 0.3, pz);
    col.castShadow = true;
    ruins.add(col);
  }
  const archLintel = new THREE.Mesh(new THREE.BoxGeometry(11.2, 1.0, 1.5), ruinStone);
  archLintel.position.set(0, 5.9, -4.5);
  archLintel.castShadow = true;
  const altar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 2.2), ruinStone);
  altar.position.set(0, 1.0, 0);
  const relic = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.1,
      roughness: 0.15,
    }),
  );
  relic.position.set(0, 2.35, 0);
  relic.name = 'ruinsRelic';
  ruins.add(archLintel, altar, relic);
  root.add(ruins);

  // 4. WHISPERING CAVERN at (-46, -34)
  const cavern = new THREE.Group();
  const cavY = getTerrainHeight(-46, -34);
  cavern.position.set(-46, cavY, -34);

  const leftCliff = new THREE.Mesh(new THREE.DodecahedronGeometry(4.8, 1), cliffStone);
  leftCliff.scale.set(1.0, 1.45, 1.25);
  leftCliff.position.set(-5.6, 4.2, 0);
  leftCliff.castShadow = true;

  const rightCliff = new THREE.Mesh(new THREE.DodecahedronGeometry(4.6, 1), cliffStone);
  rightCliff.scale.set(1.05, 1.4, 1.2);
  rightCliff.position.set(5.4, 4.0, 0);
  rightCliff.castShadow = true;

  const backWall = new THREE.Mesh(new THREE.DodecahedronGeometry(5.8, 1), cliffStone);
  backWall.scale.set(1.4, 1.35, 0.9);
  backWall.position.set(0, 4.6, -5.8);
  backWall.castShadow = true;

  const roofArch = new THREE.Mesh(new THREE.DodecahedronGeometry(5.5, 1), cliffStone);
  roofArch.scale.set(1.6, 0.65, 1.3);
  roofArch.position.set(0, 8.2, -1.8);

  const grottoGlow = new THREE.PointLight(0x22d3ee, 4.5, 18, 1.6);
  grottoGlow.position.set(0, 2.5, -1.5);

  cavern.add(leftCliff, rightCliff, backWall, roofArch, grottoGlow);
  root.add(cavern);

  // 5. ABANDONED RESEARCH OUTPOST (Station Echo-7) at (46, -6)
  const outpost = new THREE.Group();
  const outY = getTerrainHeight(46, -6);
  outpost.position.set(46, outY, -6);

  const pad = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.4, 7.6), ruinStone);
  pad.position.set(2.4, 0.15, -2.5);
  const shack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 4.4), rustMetal);
  shack.position.set(2.5, 1.85, -2.5);
  shack.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.24, 5.0), darkTimber);
  roof.position.set(2.5, 3.55, -2.5);
  roof.rotation.z = 0.08;

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 7.2, 8), rustMetal);
  tower.position.set(4.6, 4.2, -4.1);
  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(1.3, 0.65, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide }),
  );
  dish.position.set(4.6, 7.5, -4.1);
  dish.rotation.set(0.7, 0.4, 0.3);

  const beaconTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 }),
  );
  beaconTip.position.set(4.6, 8.2, -4.1);

  outpost.add(pad, shack, roof, tower, dish, beaconTip);
  root.add(outpost);

  // 6. VOLCANIC RIDGE SUMMIT CAIRN at (4, -56)
  const summit = new THREE.Group();
  const sumY = getTerrainHeight(4, -56);
  summit.position.set(4, sumY, -56);
  const cairnBase = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), cliffStone);
  cairnBase.scale.set(1.2, 0.65, 1.2);
  cairnBase.position.y = 0.5;
  const cairnTop = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), cliffStone);
  cairnTop.position.y = 1.45;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6), darkTimber);
  pole.position.set(0.3, 2.4, 0);
  const pennant = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, roughness: 0.75 }),
  );
  pennant.position.set(1.1, 4.0, 0);
  summit.add(cairnBase, cairnTop, pole, pennant);
  root.add(summit);

  return root;
}
