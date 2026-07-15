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
  [TILE.WATER]: {
    base: [63, 118, 201],
    variance: 14,
    paint: (ctx, ox, rand) => {
      ctx.fillStyle = rgb(120, 170, 230);
      for (let i = 0; i < 6; i++) {
        const y = Math.floor(rand() * PX);
        ctx.fillRect(ox + Math.floor(rand() * (PX - 5)), y, 5, 1);
      }
    },
  },
  [TILE.OBELISK]: {
    base: [45, 42, 58],
    variance: 6,
    paint: (ctx, ox) => {
      // Glowing runes.
      ctx.fillStyle = rgb(120, 220, 255);
      for (let y = 2; y < PX; y += 5) {
        ctx.fillRect(ox + 6, y, 4, 1);
        ctx.fillRect(ox + 7, y + 2, 2, 1);
      }
    },
  },
  [TILE.CRATE]: {
    base: [168, 116, 60],
    variance: 8,
    paint: (ctx, ox) => {
      ctx.fillStyle = rgb(120, 82, 40);
      ctx.fillRect(ox, 0, PX, 2);
      ctx.fillRect(ox, PX - 2, PX, 2);
      ctx.fillRect(ox, 0, 2, PX);
      ctx.fillRect(ox + PX - 2, 0, 2, PX);
      // Diagonal brace.
      for (let i = 2; i < PX - 2; i++) ctx.fillRect(ox + i, i, 1, 1);
    },
  },
  [TILE.PIPE]: {
    base: [95, 125, 140],
    variance: 6,
    paint: (ctx, ox) => {
      ctx.fillStyle = rgb(70, 95, 110);
      ctx.fillRect(ox, 2, PX, 2);
      ctx.fillRect(ox, PX - 4, PX, 2);
      ctx.fillStyle = rgb(140, 175, 190);
      ctx.fillRect(ox, 6, PX, 3);
    },
  },
  [TILE.FORGE]: {
    base: [74, 63, 58],
    variance: 8,
    paint: (ctx, ox, rand) => {
      // Ember glow at the core.
      for (let i = 0; i < 14; i++) {
        const x = 4 + Math.floor(rand() * 8);
        const y = 6 + Math.floor(rand() * 8);
        ctx.fillStyle = rand() > 0.5 ? rgb(240, 130, 30) : rgb(255, 200, 60);
        ctx.fillRect(ox + x, y, 1, 1);
      }
      ctx.fillStyle = rgb(40, 34, 30);
      ctx.fillRect(ox, 0, PX, 3);
    },
  },
  [TILE.GOLD]: {
    base: [224, 181, 60],
    variance: 14,
    paint: (ctx, ox, rand) => {
      ctx.fillStyle = rgb(255, 235, 150);
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(
          ox + Math.floor(rand() * PX),
          Math.floor(rand() * PX),
          2,
          1
        );
      }
    },
  },
  [TILE.LINK]: {
    base: [139, 92, 214],
    variance: 12,
    paint: (ctx, ox) => {
      // Network node motif.
      ctx.fillStyle = rgb(220, 200, 255);
      ctx.fillRect(ox + 3, 3, 2, 2);
      ctx.fillRect(ox + 11, 4, 2, 2);
      ctx.fillRect(ox + 7, 11, 2, 2);
      ctx.fillRect(ox + 5, 5, 6, 1);
      ctx.fillRect(ox + 8, 6, 1, 5);
    },
  },
  [TILE.MARBLE]: {
    base: [232, 230, 224],
    variance: 6,
    paint: (ctx, ox, rand) => {
      ctx.fillStyle = rgb(200, 198, 194);
      let y = Math.floor(rand() * PX);
      for (let x = 0; x < PX; x++) {
        y += rand() > 0.5 ? 1 : -1;
        y = Math.max(0, Math.min(PX - 1, y));
        ctx.fillRect(ox + x, y, 1, 1);
      }
    },
  },
  [TILE.BRONZE]: {
    base: [179, 112, 45],
    variance: 16,
    paint: (ctx, ox, rand) => {
      // Rough raw ingots.
      ctx.fillStyle = rgb(140, 84, 30);
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(
          ox + Math.floor(rand() * (PX - 4)),
          Math.floor(rand() * (PX - 2)),
          4,
          2
        );
      }
    },
  },
  [TILE.SILVER]: {
    base: [199, 204, 212],
    variance: 10,
    paint: (ctx, ox, rand) => {
      ctx.fillStyle = rgb(240, 244, 250);
      for (let i = 0; i < 4; i++) {
        const x = Math.floor(rand() * (PX - 3));
        const y = Math.floor(rand() * PX);
        ctx.fillRect(ox + x, y, 3, 1);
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
