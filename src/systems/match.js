// 경기 엔진 (초안) — 40분 경기, 분마다 공격 2번. 같은 seed면 같은 결과가 나온다
// 팀: { name, players: [{ id, name, position, rarity, stats, passive?, ultimate? }] }
//   players는 GK·FIXO·ALA·ALA·PIVO 5명. stats는 훈련과 시너지까지 더한 값(경기 중 보너스는 99를 넘을 수 있음)
// 상황(역습·1:1·세트피스)은 그 공격 동안 양 팀 모두에게 참이다. 공격 쪽 능력치는 공격에, 수비 쪽 능력치는 수비에 쓰인다
import { passiveEffects } from './skills.js';

export const MINUTES = 40;
const ATTACKS_PER_MIN = 2;
// ponytail: 상황 비율과 아래 계수는 감으로 잡은 값. tools/check-game.js 결과로 맞춘다
const SITUATIONS = [['counter', 0.2], ['one_on_one', 0.15], ['set_piece', 0.15], ['normal', 0.5]];
const BASE_CHANCE = { normal: 0.35, counter: 0.5, one_on_one: 0.55, set_piece: 0.3 };
const BASE_GOAL = 0.2;
const SCALE = 30; // 능력치 차이 30이면 확률이 약 1.46배. 작을수록 강한 팀이 더 확실하게 이긴다

// 공격 쪽 / 수비 쪽 능력치 비중
const CREATE = {
  normal: { PAS: 0.4, DRI: 0.4, AGI: 0.2 },
  counter: { AGI: 0.4, DRI: 0.3, PAS: 0.3 },
  one_on_one: { DRI: 0.6, AGI: 0.4 },
  set_piece: { PAS: 0.5, PHY: 0.3, SHO: 0.2 },
};
const RESIST = {
  normal: { DEF: 0.5, PHY: 0.25, AGI: 0.25 },
  counter: { AGI: 0.4, DEF: 0.4, PHY: 0.2 },
  one_on_one: { DEF: 0.6, AGI: 0.4 },
  set_piece: { DEF: 0.6, PHY: 0.4 },
};
const CONTROL = { PAS: 0.35, DRI: 0.25, AGI: 0.2, PHY: 0.2 };
const SAVE = { AGI: 0.6, DEF: 0.2, PHY: 0.2 };
const SAVE_SET_PIECE = { AGI: 0.4, PHY: 0.35, DEF: 0.25 };
const SHOOTER = { PIVO: 3, ALA: 2, FIXO: 1, GK: 0 };

// mulberry32
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const logistic = (d) => 1 / (1 + Math.exp(-d / SCALE));
const score = (s, w) => Object.entries(w).reduce((x, [k, v]) => x + s[k] * v, 0);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const pickWeighted = (rand, items, weight) => {
  let x = rand() * items.reduce((s, i) => s + weight(i), 0);
  return items.find((i) => (x -= weight(i)) < 0) ?? items.at(-1);
};

export function simulate(skills, home, away, seed) {
  const rand = rng(seed);
  const min = (c) => skills.conditions[c].minutes;
  const teams = [home, away].map((t) => ({
    t, score: 0, lastFor: -99, lastAgainst: -99,
    passives: t.players.filter((p) => p.passive).map((p) => ({
      p, condition: skills.passives.find((x) => x.id === p.passive).condition, effects: passiveEffects(skills, p),
    })),
    ultimates: t.players.filter((p) => p.ultimate).map((p) => ({
      p, u: skills.ultimates.find((x) => x.id === p.ultimate), until: null,
    })),
  }));
  const events = [];
  const uptime = Object.fromEntries(Object.keys(skills.conditions).map((c) => [c, 0]));
  let attacks = 0;

  for (let m = 0; m < MINUTES; m++) {
    for (let a = 0; a < ATTACKS_PER_MIN; a++) {
      const sit = pickWeighted(rand, SITUATIONS, (s) => s[1])[0];

      // 이번 공격의 조건 → 발동 중인 효과 → 실제 능력치
      const stats = teams.map((T) => T.t.players.map((p) => ({ ...p.stats })));
      teams.forEach((T, i) => {
        const O = teams[1 - i];
        const cond = {
          always: true, opening: m < min('opening'), late: m >= MINUTES - min('late'),
          ahead: T.score > O.score, behind: T.score < O.score, level: T.score === O.score,
          after_goal: m - T.lastFor < min('after_goal'), after_concede: m - T.lastAgainst < min('after_concede'),
          counter: sit === 'counter', one_on_one: sit === 'one_on_one', set_piece: sit === 'set_piece',
        };
        for (const c in uptime) uptime[c] += cond[c] ? 1 : 0;
        const active = T.passives.filter((x) => cond[x.condition]).map((x) => [x.p, x.effects]);
        for (const x of T.ultimates) {
          if (x.until === null && cond[x.u.trigger]) {
            x.until = m + x.u.duration;
            events.push({ minute: m, team: i, type: 'ultimate', player: x.p.name, skill: x.u.name });
          }
          if (x.until !== null && m < x.until) active.push([x.p, x.u.effects]);
        }
        for (const [owner, effects] of active) {
          for (const { target, stats: bonus } of effects) {
            const who = target === 'self' ? [[i, T.t.players.indexOf(owner)]]
              : target === 'team' ? [0, 1, 2, 3, 4].map((j) => [i, j])
              : target === 'opponents' ? [0, 1, 2, 3, 4].map((j) => [1 - i, j])
              : [[1 - i, O.t.players.findIndex((p) => p.position === 'GK')]];
            for (const [ti, pj] of who) for (const k in bonus) stats[ti][pj][k] += bonus[k];
          }
        }
      });
      attacks++;

      // 공을 가진 팀 → 기회 → 슈팅
      const field = (i) => teams[i].t.players.map((p, j) => [p, stats[i][j]]).filter(([p]) => p.position !== 'GK');
      const ctrl = [0, 1].map((i) => mean(field(i).map(([, s]) => score(s, CONTROL))));
      const att = rand() < logistic(ctrl[0] - ctrl[1]) ? 0 : 1;
      const def = 1 - att;
      let shooter, create, resist;
      if (sit === 'one_on_one') {
        const [carrier, cs] = pickWeighted(rand, field(att), ([, s]) => s.DRI);
        const [, ds] = pickWeighted(rand, field(def), ([, s]) => s.DEF);
        [shooter, create, resist] = [[carrier, cs], score(cs, CREATE[sit]), score(ds, RESIST[sit])];
      } else {
        create = mean(field(att).map(([, s]) => score(s, CREATE[sit])));
        resist = mean(field(def).map(([, s]) => score(s, RESIST[sit])));
        shooter = pickWeighted(rand, field(att), ([p, s]) => SHOOTER[p.position] * s.SHO);
      }
      if (rand() >= Math.min(0.95, BASE_CHANCE[sit] * 2 * logistic(create - resist))) continue;
      const gk = stats[def][teams[def].t.players.findIndex((p) => p.position === 'GK')];
      const save = score(gk, sit === 'set_piece' ? SAVE_SET_PIECE : SAVE);
      if (rand() >= BASE_GOAL * 2 * logistic(shooter[1].SHO - save)) continue;

      teams[att].score++;
      teams[att].lastFor = m;
      teams[def].lastAgainst = m;
      events.push({ minute: m, team: att, type: 'goal', player: shooter[0].name, situation: sit });
    }
  }
  for (const c in uptime) uptime[c] /= attacks * 2;
  return { score: teams.map((T) => T.score), events, uptime };
}
