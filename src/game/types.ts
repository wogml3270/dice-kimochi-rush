/** Shared vocabulary for the game model. */

export type Phase = 'title' | 'playing' | 'paused' | 'waveClear' | 'result';

/** How an incoming attack is meant to be answered. */
export type AttackGrade = 'jab' | 'heavy' | 'death';

export type Expression = 'calm' | 'smile' | 'joy' | 'fever' | 'ko';

export type EnemyKey = 'usopp' | 'franky' | 'zoro';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
