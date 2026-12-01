import * as THREE from 'three';

export interface TextureLibrary {
  woodPlank: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  thatch: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  terrainDetail: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): TextureLibrary {
  // 1. Weathered Wood Planks
  const [plankCanvas, pCtx] = makeCanvas(256, 256);
  pCtx.fillStyle = '#8b5a2b';
  pCtx.fillRect(0, 0, 256, 256);
  const plankCount = 6;
  const plankH = 256 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = 122 + ((i * 23) % 34);
    pCtx.fillStyle = `rgb(${shade + 22}, ${Math.floor(shade * 0.72)}, ${Math.floor(shade * 0.42)})`;
    pCtx.fillRect(0, i * plankH + 2, 256, plankH - 3);
    pCtx.fillStyle = 'rgba(25, 14, 6, 0.42)';
    pCtx.fillRect(0, i * plankH, 256, 2);
    // Wood grain streaks
    for (let g = 0; g < 18; g++) {
      pCtx.fillStyle =
        g % 2 === 0 ? 'rgba(40, 22, 8, 0.14)' : 'rgba(235, 195, 140, 0.09)';
      const gy = i * plankH + 4 + ((g * 11) % (plankH - 8));
      pCtx.fillRect(0, gy, 256, 1.5);
    }
  }
  const woodPlank = finalizeTexture(plankCanvas, maxAnisotropy, 1, 1);

  // 2. Palm / Tree Bark
  const [barkCanvas, bCtx] = makeCanvas(128, 256);
  bCtx.fillStyle = '#6b4f35';
  bCtx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 14) {
    bCtx.fillStyle = y % 28 === 0 ? 'rgba(38, 24, 14, 0.38)' : 'rgba(155, 125, 86, 0.18)';
    bCtx.fillRect(0, y, 128, 5);
  }
  const bark = finalizeTexture(barkCanvas, maxAnisotropy, 1, 2);

  // 3. Palm Thatch Roof
  const [thatchCanvas, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = '#b48c3e';
  tCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 47) % 256;
    const y = (i * 89) % 256;
    tCtx.fillStyle = i % 3 === 0 ? '#916e2b' : i % 3 === 1 ? '#cfa852' : '#7a5c22';
    tCtx.fillRect(x, y, 3, 28);
  }
  const thatch = finalizeTexture(thatchCanvas, maxAnisotropy, 2, 2);

  // 4. Volcanic / Mossy Stone
  const [stoneCanvas, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = '#6f7370';
  sCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % 256;
    const y = (i * 131) % 256;
    const sz = 4 + (i % 14);
    const v = 86 + (i % 48);
    sCtx.fillStyle = `rgba(${v}, ${v + 3}, ${v - 2}, 0.28)`;
    sCtx.fillRect(x, y, sz, sz * 0.7);
  }
  const stone = finalizeTexture(stoneCanvas, maxAnisotropy, 2, 2);

  // 5. Subtle Organic Terrain Micro-Grain
  const [terrCanvas, terrCtx] = makeCanvas(256, 256);
  terrCtx.fillStyle = '#ffffff';
  terrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    const tone = 224 + (i % 32);
    terrCtx.fillStyle = `rgb(${tone}, ${tone}, ${tone})`;
    terrCtx.fillRect(x, y, 3, 3);
  }
  const terrainDetail = finalizeTexture(terrCanvas, maxAnisotropy, 28, 28);

  // 6. Soft Radial Contact Shadow
  const [shCanvas, shCtx] = makeCanvas(128, 128);
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6, 12, 14, 0.58)');
  grad.addColorStop(0.55, 'rgba(6, 12, 14, 0.24)');
  grad.addColorStop(1, 'rgba(6, 12, 14, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.needsUpdate = true;

  return {
    woodPlank,
    bark,
    thatch,
    stone,
    terrainDetail,
    contactShadow,
    dispose: () => {
      woodPlank.dispose();
      bark.dispose();
      thatch.dispose();
      stone.dispose();
      terrainDetail.dispose();
      contactShadow.dispose();
    },
  };
}

export function createNameplateSprite(
  name: string,
  hpRatio: number,
  isHost: boolean,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  drawNameplate(canvas, name, hpRatio, isHost);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.68, 1);
  sprite.userData.canvas = canvas;
  sprite.userData.texture = tex;
  return sprite;
}

export function drawNameplate(
  canvas: HTMLCanvasElement,
  name: string,
  hpRatio: number,
  isHost: boolean,
) {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Dark backing pill
  ctx.fillStyle = 'rgba(9, 18, 20, 0.78)';
  ctx.beginPath();
  ctx.roundRect(14, 8, 228, 52, 12);
  ctx.fill();

  ctx.strokeStyle = isHost ? 'rgba(245, 158, 11, 0.7)' : 'rgba(243, 239, 230, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Name text
  ctx.fillStyle = '#f3efe6';
  ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = isHost ? `★ ${name}` : name;
  ctx.fillText(label.slice(0, 18), 128, 27);

  // HP bar
  const barX = 36;
  const barY = 44;
  const barW = 184;
  const barH = 8;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 4);
  ctx.fill();

  const clamped = Math.max(0, Math.min(1, hpRatio));
  ctx.fillStyle = clamped > 0.45 ? '#22c55e' : clamped > 0.2 ? '#f59e0b' : '#ef4444';
  ctx.beginPath();
  ctx.roundRect(barX, barY, Math.max(4, barW * clamped), barH, 4);
  ctx.fill();
}
