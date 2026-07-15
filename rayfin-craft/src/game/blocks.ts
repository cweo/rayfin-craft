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
  /** False for blocks the player can walk through (e.g. water). */
  solid?: boolean;
  /** True for quest-structure blocks that must not be dug in learning worlds. */
  protected?: boolean;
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
  WATER: 10,
  OBELISK: 11,
  CRATE: 12,
  PIPE: 13,
  FORGE: 14,
  GOLD: 15,
  LINK: 16,
  MARBLE: 17,
  BRONZE: 18,
  SILVER: 19,
} as const;

export const TILE_COUNT = 20;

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
  {
    id: 9,
    name: 'water',
    label: 'Water',
    tiles: [TILE.WATER, TILE.WATER, TILE.WATER],
    color: '#3f76c9',
    solid: false,
    protected: true,
  },
  {
    id: 10,
    name: 'obelisk',
    label: 'Obelisk',
    tiles: [TILE.OBELISK, TILE.OBELISK, TILE.OBELISK],
    color: '#2d2a3a',
    protected: true,
  },
  {
    id: 11,
    name: 'crate',
    label: 'Crate',
    tiles: [TILE.CRATE, TILE.CRATE, TILE.CRATE],
    color: '#a8743c',
    protected: true,
  },
  {
    id: 12,
    name: 'pipe',
    label: 'Pipe',
    tiles: [TILE.PIPE, TILE.PIPE, TILE.PIPE],
    color: '#5f7d8c',
  },
  {
    id: 13,
    name: 'forge',
    label: 'Forge',
    tiles: [TILE.FORGE, TILE.FORGE, TILE.FORGE],
    color: '#4a3f3a',
    protected: true,
  },
  {
    id: 14,
    name: 'gold',
    label: 'Gold',
    tiles: [TILE.GOLD, TILE.GOLD, TILE.GOLD],
    color: '#e0b53c',
  },
  {
    id: 15,
    name: 'link',
    label: 'Link',
    tiles: [TILE.LINK, TILE.LINK, TILE.LINK],
    color: '#8b5cd6',
  },
  {
    id: 16,
    name: 'marble',
    label: 'Marble',
    tiles: [TILE.MARBLE, TILE.MARBLE, TILE.MARBLE],
    color: '#e8e6e0',
    protected: true,
  },
  {
    id: 17,
    name: 'bronze',
    label: 'Bronze',
    tiles: [TILE.BRONZE, TILE.BRONZE, TILE.BRONZE],
    color: '#b3702d',
  },
  {
    id: 18,
    name: 'silver',
    label: 'Silver',
    tiles: [TILE.SILVER, TILE.SILVER, TILE.SILVER],
    color: '#c7ccd4',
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

/** Whether a block id blocks movement (air and water don't). */
export function isSolidBlock(id: number): boolean {
  if (id === AIR) return false;
  return byId.get(id)?.solid !== false;
}

/** Whether a block id is quest infrastructure that must not be dug. */
export function isProtectedBlock(id: number): boolean {
  return byId.get(id)?.protected === true;
}

/** Sandbox hotbar: the classic building set. */
export const HOTBAR_BLOCKS = BLOCKS.filter((b) => b.id <= 8).map((b) => b.id);

/** Learning-world hotbar: quest materials first. */
export const LEARNING_HOTBAR_BLOCKS = [
  blockIdOf('pipe'),
  blockIdOf('bronze'),
  blockIdOf('silver'),
  blockIdOf('gold'),
  blockIdOf('link'),
  blockIdOf('plank'),
];
