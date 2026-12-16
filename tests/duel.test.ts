import { describe, expect, it } from 'vitest';
import { DuelModel, HOME, RULES, type Sound } from '../src/duel/model';

function until(m: DuelModel, time: number) {
  while (m.phase === 'fight' && m.time < time - 1e-9) m.step(Math.min(1 / 240, time - m.time));
}
function start() {
  const sounds: Sound[] = [];
  const m = new DuelModel(cue => sounds.push(cue));
  m.start();
  return { m, sounds };
}
function land(m: DuelModel, contact: number) {
  until(m, contact - RULES.swing);
  m.swing();
  until(m, contact + 0.005);
}

describe('Franky duel', () => {
  it('charges only when the committed punch actually hits, with a real HP cost', () => {
    const { m } = start();
    until(m, 3.499);
    expect(m.charge).toBe(0);
    expect(m.hp).toBe(100);
    until(m, 3.51);
    expect(m.charge).toBe(40);
    expect(m.hp).toBe(78);
    expect(m.bossHp).toBe(90);
    expect(m.winded).toBe(true);
  });
  it('lets the locked punch miss without silently rewarding the player', () => {
    const { m } = start();
    until(m, 3.145);
    expect(m.locked).toBe(true);
    m.move.x = 1;
    until(m, 3.52);
    expect(m.last?.cue).toBe('dodge');
    expect(m.charge).toBe(0);
    expect(m.hp).toBe(100);
  });
  it('consumes charge on a real counter, with a separate on-beat bonus', () => {
    const { m, sounds } = start();
    until(m, 3.51);
    land(m, 4);
    expect(m.bossHp).toBe(52);
    expect(m.charge).toBe(0);
    expect(sounds.filter(s => s === 'beat-strike')).toHaveLength(1);
    land(m, 4.65);
    expect(m.bossHp).toBe(45);
    expect(m.last?.cue).toBe('strike');
  });
  it('keeps the charge on a whiff, does no damage, and never emits the landed cue', () => {
    const { m, sounds } = start();
    until(m, 3.51);
    m.player.x = 430;
    land(m, 4);
    expect(m.bossHp).toBe(90);
    expect(m.charge).toBe(40);
    expect(m.last?.cue).toBe('whiff');
    expect(sounds).not.toContain('charged');
    expect(sounds).not.toContain('strike');
  });
  it('guards outside the opening even in range', () => {
    const { m } = start();
    m.charge = 40;
    m.player.y = HOME.y + 75;
    land(m, 1);
    expect(m.last?.cue).toBe('blocked');
    expect(m.bossHp).toBe(90);
    expect(m.charge).toBe(40);
  });
  it('wins off-beat by landing three powered swings, not by waiting', () => {
    const { m } = start();
    for (const time of [4.25, 8.25, 12.25]) land(m, time);
    expect(m.phase).toBe('win');
    expect(m.hp).toBe(34);
    expect(m.poweredHits).toBe(3);
    expect(m.onBeatHits).toBe(0);
  });
  it('does not award a clear after 32 seconds of survival', () => {
    const { m } = start();
    m.player.x = 443; m.player.y = 430;
    until(m, 38);
    expect(m.phase).toBe('fight');
    expect(m.bossHp).toBe(90);
    expect(m.hp).toBe(100);
  });
  it('loses to repeated ignored hits and resets the run', () => {
    const { m } = start();
    for (const time of [3.52, 7.52, 11.52, 15.52, 19.52]) {
      m.player.x = 240; m.player.y = 302;
      until(m, time);
    }
    expect(m.phase).toBe('lose');
    m.start();
    expect(m.hp).toBe(100);
    expect(m.punchesTaken).toBe(0);
    expect(m.last).toBe(null);
  });
  it('freezes combat and the beat while paused', () => {
    const { m } = start();
    until(m, 2.75);
    m.pause();
    m.step(0.05);
    m.swing();
    expect(m.time).toBeCloseTo(2.75);
    expect(m.swinging).toBe(false);
    m.resume();
    until(m, 3.52);
    expect(m.hp).toBe(78);
  });
});
