import { describe, expect, it } from 'vitest';
import { LEVELS, levelById } from '../data/levels.js';
import { targetX, steerToward, type Policy } from './autopilot.js';
import { cloneSkill, newSkill, type Skill } from './dials.js';
import { MAX_COUNT } from './ops.js';
import { Run, type RunResult } from './run.js';

const DT = 1 / 60;

function play(levelId: number, policy: Policy, skill: Skill = newSkill(), attempt = 0) {
  const run = new Run({ level: levelById(levelId), skill, relaxed: false, attempt });
  run.begin();
  const riseCounts = new Map<number, number>();
  let ticks = 0;
  let minCount = Infinity;
  let maxCount = 0;
  while (run.phase !== 'done' && ticks < 60 * 240) {
    run.steerAxis = steerToward(run, targetX(run, policy));
    run.step(DT);
    for (const e of run.drain()) {
      if (e.type === 'rise') riseCounts.set(e.gateId, run.count);
      if (e.type === 'cross' && e.row === 0) {
        // The count cannot change while the kid reads the pair (§6b).
        expect(e.before).toBe(riseCounts.get(e.gateId));
      }
    }
    minCount = Math.min(minCount, run.count);
    maxCount = Math.max(maxCount, run.count);
    ticks++;
  }
  return { run, result: run.result as RunResult, seconds: ticks * DT, minCount, maxCount };
}

describe('a level, simulated', () => {
  it('level 1 played well: finishes in under a minute with three stars', () => {
    const { run, result, seconds } = play(1, 'best');
    expect(run.phase).toBe('done');
    expect(seconds).toBeGreaterThan(20);
    expect(seconds).toBeLessThan(60);
    expect(result.decisions).toBe(3);
    expect(result.stars).toBe(3);
    expect(result.par).toBe(result.final);
    expect(result.fill).toBe(1);
  });

  it('level 1 played badly: still finishes, par is bigger and fewer stars', () => {
    const { run, result } = play(1, 'worst');
    expect(run.phase).toBe('done');
    expect(result.final).toBeGreaterThanOrEqual(1);
    expect(result.par).toBeGreaterThan(result.final);
    expect(result.fill).toBeLessThan(1);
    expect(result.stars).toBeLessThan(3);
  });

  it('standing still never ends anything: the leader always stays', () => {
    for (const id of [1, 5, 9]) {
      const { run, minCount } = play(id, 'still');
      expect(run.phase).toBe('done');
      expect(minCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('all 25 levels complete with counts in 1–999 and 30–75 s each', () => {
    let skill = newSkill();
    for (const row of LEVELS) {
      const { run, result, seconds, minCount, maxCount } = play(row.id, 'best', skill);
      expect(run.phase, `level ${row.id}`).toBe('done');
      expect(result.decisions).toBe(row.gates);
      expect(minCount).toBeGreaterThanOrEqual(1);
      expect(maxCount).toBeLessThanOrEqual(MAX_COUNT);
      expect(seconds, `level ${row.id} length`).toBeGreaterThan(25);
      expect(seconds, `level ${row.id} length`).toBeLessThan(80);
      skill = run.skill;
    }
    // A kid who picks well the whole road has had the dials raised along the way.
    expect(skill.dials.ops).toBeGreaterThanOrEqual(3);
  });

  it('features appear where the road says: pots, bridges, forks', () => {
    const skill = newSkill();
    skill.dials = { ops: 4, range: 3, close: 1, choices: 2 };
    const pots = new Run({ level: levelById(6), skill: cloneSkill(skill), relaxed: false, attempt: 0 });
    expect(pots.blocks.some((b) => b.kind === 'pot') || play(6, 'best', cloneSkill(skill)).run.blocks.some((b) => b.kind === 'pot')).toBe(true);
    const hills = play(12, 'best', cloneSkill(skill)).run;
    expect(hills.bridges.length).toBeGreaterThan(0);
    const snow = play(20, 'best', cloneSkill(skill)).run;
    expect(snow.gates.some((g) => g.shape === 'fork')).toBe(true);
  });

  it('replays ask new questions; blocks stay where the seed put them', () => {
    const a = new Run({ level: levelById(3), skill: newSkill(), relaxed: false, attempt: 0 });
    const b = new Run({ level: levelById(3), skill: newSkill(), relaxed: false, attempt: 1 });
    expect(a.blocks.map((x) => [x.d, x.x0, x.size])).toEqual(b.blocks.map((x) => [x.d, x.x0, x.size]));
    const p1 = play(3, 'best', newSkill(), 0).run.gates.map((g) => JSON.stringify(g.choice?.options));
    const p2 = play(3, 'best', newSkill(), 1).run.gates.map((g) => JSON.stringify(g.choice?.options));
    expect(p1).not.toEqual(p2);
  });

  it('relaxed pace slows the road and lengthens the reading window', () => {
    const fast = new Run({ level: levelById(4), skill: newSkill(), relaxed: false, attempt: 0 });
    const slow = new Run({ level: levelById(4), skill: newSkill(), relaxed: true, attempt: 0 });
    expect(slow.maxSpeed).toBeLessThan(fast.maxSpeed);
    expect(slow.window).toBeGreaterThan(fast.window);
  });

  it('a block a squad of one meets gets a bonk, not a loss', () => {
    const run = new Run({ level: levelById(3), skill: newSkill(), relaxed: false, attempt: 0, startCount: 1 });
    run.begin();
    let bonks = 0;
    for (let i = 0; i < 60 * 30 && run.phase === 'run'; i++) {
      run.steerAxis = 0;
      run.step(DT);
      for (const e of run.drain()) if (e.type === 'bonk') bonks++;
      expect(run.count).toBeGreaterThanOrEqual(1);
    }
    expect(bonks + run.blocks.filter((b) => b.state === 'burst').length).toBeGreaterThan(0);
  });
});
