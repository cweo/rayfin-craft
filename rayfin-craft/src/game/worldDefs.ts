import { fabricIsleGenerator, isleSpawn } from './fabricIsle';
import { sandboxGenerator, spawnPoint } from './terrain';
import type { BlockGenerator } from './world';

export type WorldKind = 'sandbox' | 'learning';

export interface WorldDefinition {
  kind: WorldKind;
  seed: number;
  generator: BlockGenerator;
  spawn: { x: number; y: number; z: number };
}

/** Resolve the deterministic world definition for a World row. */
export function defineWorld(
  kind: WorldKind | null | undefined,
  seed: number
): WorldDefinition {
  if (kind === 'learning') {
    return {
      kind: 'learning',
      seed,
      generator: fabricIsleGenerator(seed),
      spawn: isleSpawn(),
    };
  }
  return {
    kind: 'sandbox',
    seed,
    generator: sandboxGenerator(seed),
    spawn: spawnPoint(seed),
  };
}
