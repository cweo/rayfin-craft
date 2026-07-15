import {
  entity,
  role,
  text,
  int,
  date,
  uuid,
  set,
} from '@microsoft/rayfin-core';

/**
 * Per-user quest progress in a learning world. Quest definitions themselves
 * live in code (the quest manifest) — only progress is persisted.
 * `key` is the synthetic unique 'user_id:world_id:quest_id'.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', ['create', 'update'], {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class QuestProgress {
  @uuid() id!: string;
  @text({ unique: true, max: 255 }) key!: string;
  @text({ max: 255 }) user_id!: string;
  @text({ max: 64 }) world_id!: string;
  @text({ max: 64 }) quest_id!: string;
  @set('active', 'done') status!: 'active' | 'done';
  @date({ optional: true }) completedAt?: Date;
  @int() xpAwarded!: number;
}
