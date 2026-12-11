// 경기 엔진·구단 규칙 검증과 리포트: node tools/check-game.js
// 경기 결과 분포(득점, OVR 차이별 승률), 등급별 팀이 이기는 리그 단계, 스킬 효과, 조건 발생 비율(실측),
// 전용 스킬 발동률, 영입(중복 없음·전원 수집)·훈련·편성·보상 규칙 자체 점검
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { calcOvr } from '../src/systems/ovr.js';
import { simulate } from '../src/systems/match.js';
import { SLOTS, newSave, recruit, recruitRates, train, setLineup, myTeam, opponent, playMatch, playerOvr } from '../src/systems/club.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const RARITIES = ['UR', 'SSR', 'SR', 'R', 'N'];
const players = RARITIES.flatMap((r) => read(`players/${r}.json`));
const data = {
  players, byId: Object.fromEntries(players.map((p) => [p.id, p])),
  training: read('training_cards.json'), skills: read('skills.json'), regions: read('regions.json'),
  bonds: read('bonds.json'), economy: read('economy.json'),
};
const N = 2000;
const pct = (x) => `${(x * 100).toFixed(0)}%`.padStart(4);
const shift = (team, d) => ({ ...team, players: team.players.map((p) => ({ ...p, stats: Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, v + d])) })) });

function series(home, away, n = N) {
  const r = { win: 0, draw: 0, loss: 0, goals: 0, uptime: {}, ult: {} };
  for (let i = 0; i < n; i++) {
    const m = simulate(data.skills, home, away, i + 1);
    r[m.score[0] > m.score[1] ? 'win' : m.score[0] === m.score[1] ? 'draw' : 'loss']++;
    r.goals += m.score[0] + m.score[1];
    for (const c in m.uptime) r.uptime[c] = (r.uptime[c] || 0) + m.uptime[c] / n;
    for (const e of m.events) if (e.type === 'ultimate') r.ult[e.player] = (r.ult[e.player] || 0) + 1 / n;
  }
  for (const k of ['win', 'draw', 'loss', 'goals']) r[k] /= n;
  return r;
}

// 1) 재현성
const a = opponent(data, 5), b = opponent(data, 6);
assert.deepEqual(simulate(data.skills, a, b, 42), simulate(data.skills, a, b, 42));

// 2) OVR 차이별 결과 (스킬 없는 리그 상대끼리)
console.log('OVR 차이 | 승  무  패 | 경기당 총 득점');
const base = opponent(data, 8);
const byGap = [0, 2, 5, 10].map((d) => {
  const r = series(shift(base, d), base);
  console.log(`${String(`+${d}`).padStart(8)} | ${pct(r.win)}${pct(r.draw)}${pct(r.loss)} | ${r.goals.toFixed(1)}`);
  return r;
});
assert.ok(Math.abs(byGap[0].win - byGap[0].loss) < 0.05, '같은 전력인데 승패가 한쪽으로 쏠림');
assert.ok(byGap[0].goals > 4 && byGap[0].goals < 8, '경기당 득점이 풋살 범위(4~8)를 벗어남');
for (let i = 1; i < byGap.length; i++) assert.ok(byGap[i].win > byGap[i - 1].win, 'OVR이 높은데 승률이 오르지 않음');

// 3) 등급별 팀(OVR 상위 5명, 훈련 없음, 시너지·스킬 포함)이 승률 50% 이상인 마지막 리그 단계
const top = (rarity) => SLOTS.map((pos, i) => players.filter((p) => p.rarity === rarity && p.position === pos)
  .sort((x, y) => y.ovr - x.ovr)[pos === 'ALA' && i === 3 ? 1 : 0].id);
console.log('\n등급별 팀 | 평균 OVR | 50% 이상 이기는 마지막 단계(상대 OVR)');
const stages = data.economy.league.clubs.length;
for (const r of RARITIES) {
  const save = { owned: Object.fromEntries(players.map((p) => [p.id, { growth: {} }])), lineup: top(r) };
  const team = myTeam(save, data);
  const ovr = save.lineup.reduce((s, id) => s + playerOvr(save, data, id), 0) / 5;
  let last = 0;
  for (let s = 1; s <= stages; s++) if (series(team, opponent(data, s), 400).win >= 0.5) last = s;
  console.log(`${r.padStart(8)} | ${ovr.toFixed(1).padStart(8)} | ${last ? `${last}단계 (${opponent(data, last).ovr})` : '없음'}`);
}

// 4) 스킬 효과와 조건 실측: SSR 팀 (스킬 있음 vs 같은 능력치에 스킬 없음)
const ssr = myTeam({ owned: Object.fromEntries(players.map((p) => [p.id, { growth: {} }])), lineup: top('SSR') }, data);
const bare = { ...ssr, players: ssr.players.map(({ passive, ultimate, ...p }) => p) };
const opp = opponent(data, 16);
const withS = series(ssr, opp), without = series(bare, opp);
console.log(`\n스킬 효과 (SSR 팀 vs ${opp.ovr} 상대): 스킬 있음 승률 ${pct(withS.win)}, 없음 ${pct(without.win)}`);
assert.ok(withS.win > without.win, '스킬이 승률을 올리지 않음');
console.log('조건 발생 비율(실측, 공격 기준): ' + Object.entries(withS.uptime).map(([c, v]) => `${c} ${v.toFixed(2)}`).join(', '));
console.log('전용 스킬 발동률: ' + Object.entries(withS.ult).map(([p, v]) => `${p} ${pct(v).trim()}`).join(', '));

// 5) 리그 상대 OVR
for (let s = 1; s <= stages; s++) {
  const o = opponent(data, s);
  for (const p of o.players) assert.ok(Math.abs(calcOvr(p.position, p.stats) - o.ovr) <= 1, `${s}단계 상대 OVR`);
}
assert.equal(opponent(data, stages + 5).stage, stages);

// 6) 구단 규칙
const save = newSave(data, 7);
assert.deepEqual(save.lineup.map((id) => data.byId[id].position), SLOTS);
assert.ok(save.lineup.every((id) => data.byId[id].rarity === data.economy.start.rarity));
const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
assert.ok(Math.abs(sum(recruitRates(save, data)) - 1) < 1e-9);
save.tickets = 1000;
const got = new Set(save.lineup);
for (let i = 0; i < players.length - 5; i++) {
  const p = recruit(save, data);
  assert.ok(!got.has(p.id), `중복 영입 ${p.id}`);
  got.add(p.id);
}
assert.equal(got.size, players.length);
assert.throws(() => recruit(save, data), /모든 선수/);
assert.throws(() => recruit({ ...newSave(data, 1), tickets: 0 }, data), /영입권/);
// 영입 순서: 낮은 등급이 먼저 많이 나온다
const early = newSave(data, 3); early.tickets = 20;
const first20 = Array.from({ length: 20 }, () => recruit(early, data).rarity);
console.log(`\n첫 20회 영입 등급: ` + RARITIES.map((r) => `${r} ${first20.filter((x) => x === r).length}`).join(', '));

const s2 = newSave(data, 11);
const gk = s2.lineup[0];
s2.cards = { 'GK_REFLEX:LEGEND': 1, 'COMMON:NORMAL': 1 };
const before = s2.gold;
const t = train(s2, data, gk, 'GK_REFLEX:LEGEND');
assert.equal(t.applied, 7);
assert.equal(s2.gold, before - 7 * data.training.growth.N.goldPerPoint);
assert.equal(s2.cards['GK_REFLEX:LEGEND'], undefined);
assert.throws(() => train(s2, data, gk, 'GK_REFLEX:LEGEND'), /카드가 없습니다/);
s2.gold = 0;
assert.throws(() => train(s2, data, gk, 'COMMON:NORMAL', 'PAS'), /골드/);
assert.equal(s2.cards['COMMON:NORMAL'], 1);
assert.throws(() => setLineup(s2, data, 0, s2.lineup[1]), /GK 칸/);
const [ala1, ala2] = [s2.lineup[2], s2.lineup[3]];
setLineup(s2, data, 2, ala2);
assert.deepEqual([s2.lineup[2], s2.lineup[3]], [ala2, ala1]);

const s3 = newSave(data, 5);
const r = playMatch(s3, data);
const rw = data.economy.rewards[r.outcome];
assert.equal(s3.tickets, data.economy.start.tickets + rw.tickets);
assert.equal(sum(s3.cards), rw.cards);
assert.equal(s3.stage, r.outcome === 'win' ? 2 : 1);
console.log('OK');
