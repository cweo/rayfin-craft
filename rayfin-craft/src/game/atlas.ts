import * as THREE from 'three';

import { TILE, TILE_COUNT } from './blocks';
import { mulberry32 } from './noise';

const PX = 16;

interface TileSpec {
  base: [number, number, number];
  variance: number;
  paint?: (
    ctx: CanvasRenderingContext2D,
    ox: number,
    rand: () => number
  ) => void;
}

function rgb(r: number, g: number, b: number): string {
  return `rgb(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(g)))},${Math.max(0, Math.min(255, Math.round(b)))})`;
}

function fillNoise(
  ctx: CanvasRenderingContext2D,
  ox: number,
  base: [number, number, number],
  variance: number,
  rand: () => number
): void {
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const v = (rand() - 0.5) * 2 * variance;
      ctx.fillStyle = rgb(base[0] + v, base[1] + v, base[2] + v);
      ctx.fillRect(ox + x, y, 1, 1);
    }
  }
}

const SPECS: Record<number, TileSpec> = {
  [TILE.GRASS_TOP]: { base: [95, 163, 60], variance: 18 },
  [TILE.GRASS_SIDE]: {
    base: [138, 90, 43],
    variance: 14,
    paint: (ctx, ox, rand) => {
      // Grass fringe on top of a dirt side.
      for (let x = 0; x < PX; x++) {
        const depth = 2 + Math.floor(rand() * 3);
        for (let y = 0; y < depth; y++) {
          const v = (rand() - 0.5) * 30;
          ctx.fillStyle = rgb(95 + v, 163 + v, 60 + v);
          ctx.fillRect(ox + x, y, 1, 1);
        }
      }
    },
  },
  [TILE.DIRT]: { base: [138, 90, 43], variance: 16 },
  [TILE.STONE]: {
    base: [141, 141, 141],
    variance: 12,
    paint: (ctx, ox, rand) => {
      for (let i = 0; i < 5; i++) {
        const x = Math.floor(rand() * PX);
        const y = Math.floor(rand() * PX);
        ctx.fillStyle = rgb(110, 110, 110);
        ctx.fillRect(ox + x, y, 2, 1);
      }
    },
  },
  [TILE.SAND]: { base: [217, 207, 142], variance: 12 },
  [TILE.WOOD_SIDE]: {
    base: [107, 74, 42],
    variance: 8,
    paint: (ctx, ox, rand) => {
      for (let x = 0; x < PX; x += 4) {
        ctx.fillStyle = rgb(88 + rand() * 10, 60, 34);
        ctx.fillRect(ox + x, 0, 1, PX);
      }
    },
  },
  [TILE.WOOD_TOP]: {
    base: [153, 118, 74],
    variance: 8,
    paint: (ctx, ox) => {
      ctx.strokeStyle = rgb(120, 90, 55);
      for (let r = 2; r < PX / 2; r += 3) {
        ctx.strokeRect(ox + PX / 2 - r, PX / 2 - r, r * 2, r * 2);
      }
    },
  },
  [TILE.LEAVES]: {
    base: [62, 122, 44],
    variance: 26,
    paint: (ctx, ox, rand) => {
      for (let i = 0; i < 12; i++) {
        const x = Math.floor(rand() * PX);
        const y = Math.floor(rand() * PX);
        ctx.fillStyle = rgb(40, 90, 30);
        ctx.fillRect(ox + x, y, 1, 1);
      }
    },
  },
  [TILE.PLANK]: {
    base: [176, 139, 79],
    variance: 8,
    paint: (ctx, ox) => {
      ctx.fillStyle = rgb(140, 108, 58);
      for (let y = 3; y < PX; y += 4) {
        ctx.fillRect(ox, y, PX, 1);
      }
    },
  },
  [TILE.BRICKS]: {
    base: [156, 74, 56],
    variance: 10,
    paint: (ctx, ox) => {
      ctx.fillStyle = rgb(200, 195, 190);
      for (let y = 0; y < PX; y += 4) {
        ctx.fillRect(ox, y, PX, 1);
        const offset = (y / 4) % 2 === 0 ? 4 : 0;
        for (let x = offset; x < PX; x += 8) {
          ctx.fillRect(ox + x, y, 1, 4);
        }
      }
    },
  },
};

/**
 * Build the block texture atlas at runtime — a horizontal strip of
 * procedurally generated 16×16 pixel-art tiles. No binary assets shipped,
 * no third-party media licensing to worry about.
 */
export function buildAtlasTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = PX * TILE_COUNT;
  canvas.height = PX;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(20260715);

  for (let tile = 0; tile < TILE_COUNT; tile++) {
    const spec = SPECS[tile];
    const ox = tile * PX;
    fillNoise(ctx, ox, spec.base, spec.variance, rand);
    spec.paint?.(ctx, ox, rand);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  return texture;
}
