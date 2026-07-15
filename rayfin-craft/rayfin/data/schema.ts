import { BlockEvent } from './BlockEvent.js';
import { Player } from './Player.js';
import { World } from './World.js';

export type CraftAppSchema = {
  World: World;
  Player: Player;
  BlockEvent: BlockEvent;
};

export const schema = [World, Player, BlockEvent];
