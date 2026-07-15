/**
 * Block registry for the voxel world. Numeric ids are used in the in-memory
 * chunk storage; string names travel over the wire (BlockEvent.blockType).
 *
 * Clean-room design inspired by minetest_game's default node set (grass,
 * dirt, stone, sand, tree, leaves, wood planks, bricks) — no LGPL code or
 * CC BY-SA media is reused; textures are generated procedurally at runtime.
 */

export const AIR = 0;

export interface BlockDef {
  id: number;
  name: string;
  label: string;
  /** Atlas tile index per face: [top, bottom, side]. */
  tiles: [number, number, number];
  /** Base color used for the procedurally generated tile + UI swatches. */
  color: string;
}

/** Atlas tile indices (column in the generated texture atlas). */
export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WOOD_SIDE: 5,
  WOOD_TOP: 6,
  LEAVES: 7,
  PLANK: 8,
  BRICKS: 9,
} as const;

export const TILE_COUNT = 10;

export const BLOCKS: BlockDef[] = [
  {
    id: 1,
    name: 'grass',
    label: 'Grass',
    tiles: [TILE.GRASS_TOP, TILE.DIRT, TILE.GRASS_SIDE],
    color: '#5fa33c',
  },
  {
    id: 2,
    name: 'dirt',
    label: 'Dirt',
    tiles: [TILE.DIRT, TILE.DIRT, TILE.DIRT],
    color: '#8a5a2b',
  },
  {
    id: 3,
    name: 'stone',
    label: 'Stone',
    tiles: [TILE.STONE, TILE.STONE, TILE.STONE],
    color: '#8d8d8d',
  },
  {
    id: 4,
    name: 'sand',
    label: 'Sand',
    tiles: [TILE.SAND, TILE.SAND, TILE.SAND],
    color: '#d9cf8e',
  },
  {
    id: 5,
    name: 'wood',
    label: 'Wood',
    tiles: [TILE.WOOD_TOP, TILE.WOOD_TOP, TILE.WOOD_SIDE],
    color: '#6b4a2a',
  },
  {
    id: 6,
    name: 'leaves',
    label: 'Leaves',
    tiles: [TILE.LEAVES, TILE.LEAVES, TILE.LEAVES],
    color: '#3e7a2c',
  },
  {
    id: 7,
    name: 'plank',
    label: 'Planks',
    tiles: [TILE.PLANK, TILE.PLANK, TILE.PLANK],
    color: '#b08b4f',
  },
  {
    id: 8,
    name: 'bricks',
    label: 'Bricks',
    tiles: [TILE.BRICKS, TILE.BRICKS, TILE.BRICKS],
    color: '#9c4a38',
  },
];

const byId = new Map<number, BlockDef>(BLOCKS.map((b) => [b.id, b]));
const byName = new Map<string, BlockDef>(BLOCKS.map((b) => [b.name, b]));

export function blockById(id: number): BlockDef | undefined {
  return byId.get(id);
}

export function blockByName(name: string): BlockDef | undefined {
  return byName.get(name);
}

export function blockNameOf(id: number): string {
  return byId.get(id)?.name ?? 'air';
}

export function blockIdOf(name: string): number {
  return byName.get(name)?.id ?? AIR;
}

/** Block types the player can select in the hotbar. */
export const HOTBAR_BLOCKS = BLOCKS.map((b) => b.id);
