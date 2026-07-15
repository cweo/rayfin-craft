import { BlockEvent } from './BlockEvent.js';
import { Player } from './Player.js';
import { PlayerWorldState } from './PlayerWorldState.js';
import { QuestProgress } from './QuestProgress.js';
import { World } from './World.js';

export type CraftAppSchema = {
  World: World;
  Player: Player;
  PlayerWorldState: PlayerWorldState;
  QuestProgress: QuestProgress;
  BlockEvent: BlockEvent;
};

export const schema = [
  World,
  Player,
  PlayerWorldState,
  QuestProgress,
  BlockEvent,
];
