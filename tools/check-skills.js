// 스킬·권역·인연 검증과 리포트: node tools/check-skills.js
// 참조 무결성(조건·대상·능력치·ID), 등급별 배정 규칙, 스킬 위력 범위, 같은 등급·포지션 안 패시브 쏠림,
// 권역별 인원, 인연(함께 뛸 수 있는지, 배경 스토리에 근거가 있는지), skills.js 규칙 자체 점검
//
// 위력 = Σ|증감| × 가중치 × 적용 시간(분) — "OVR 몇 점이 몇 분 동안 오르는가"에 해당하는 추정치.
// 조건별 발생 비율(UPTIME)은 경기 엔진이 생기면 실측값으로 바꾼다
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { WEIGHTS } from '../src/systems/ovr.js';
import { passiveEffects, synergyBonus, bondBonus } from '../src/systems/skills.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const skills = read('skills.json');
const regions = read('regions.json');
const RARITIES = ['UR', 'SSR', 'SR', 'R', 'N'];
const players = RARITIES.flatMap((r) => read(`players/${r}.json`));
const KEYS = Object.keys(WEIGHTS.PIVO);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const errors = [];

const MATCH_MINUTES = 40;
const UPTIME = { always: 1, opening: 0.125, late: 0.125, ahead: 0.3, behind: 0.3, level: 0.4,
  after_goal: 0.15, after_concede: 0.15, counter: 0.2, one_on_one: 0.15, set_piece: 0.15 };
const LINEUP = ['GK', 'FIXO', 'ALA', 'ALA', 'PIVO'];
const PASSIVE_TARGET = { UR: 28, SSR: 24, SR: 20, R: 16, N: 12 };
const ULT_TARGET = { UR: 45, SSR: 32 };
const PASSIVE_TOL = 0.35;
const ULT_TOL = 0.25;

const weight = (target, pos, k) =>
  target === 'self' ? WEIGHTS[pos][k] : target === 'opponent_gk' ? WEIGHTS.GK[k] : sum(LINEUP.map((p) => WEIGHTS[p][k]));
const power = (effects, pos, minutes) =>
  sum(effects.flatMap((e) => Object.entries(e.stats).map(([k, v]) => Math.abs(v) * weight(e.target, pos, k) / 100))) * minutes;

// 1) 참조 무결성
for (const c in UPTIME) if (!skills.conditions[c]) errors.push(`조건 ${c}: skills.json에 없음`);
const checkEffects = (tag, effs) => {
  for (const e of effs) {
    if (!skills.targets[e.target]) errors.push(`${tag}: 알 수 없는 대상 ${e.target}`);
    for (const [k, v] of Object.entries(e.stats)) if (!KEYS.includes(k) || !Number.isInteger(v) || v === 0) errors.push(`${tag}: ${k}${v}`);
  }
};
const passiveIds = new Set();
for (const p of skills.passives) {
  if (passiveIds.has(p.id)) errors.push(`${p.id}: 중복`);
  passiveIds.add(p.id);
  if (!UPTIME[p.condition]) errors.push(`${p.id}: 알 수 없는 조건 ${p.condition}`);
  checkEffects(p.id, p.effects);
}
const ultByOwner = new Map();
for (const u of skills.ultimates) {
  if (ultByOwner.has(u.owner)) errors.push(`${u.owner}: 전용 스킬 2개`);
  ultByOwner.set(u.owner, u);
  if (!UPTIME[u.trigger] || u.trigger === 'always') errors.push(`${u.id}: 발동 조건 ${u.trigger} 불가`);
  if (!(u.duration > 0)) errors.push(`${u.id}: 지속 시간 ${u.duration}`);
  checkEffects(u.id, u.effects);
}
const regionIds = new Set(regions.regions.map((r) => r.id));
for (const r of regions.regions) if (r.stats.length !== 2 || r.stats.some((k) => !KEYS.includes(k))) errors.push(`권역 ${r.id}: 능력치 2개 아님`);

// 2) 선수별 배정과 위력
const report = Object.fromEntries(RARITIES.map((r) => [r, { passive: [], ult: [] }]));
const groups = {};
for (const p of players) {
  const tag = `${p.id} ${p.name}`;
  const spirit = ['UR', 'SSR', 'SR'].includes(p.rarity);
  if (!Array.isArray(p.regions) || p.regions.some((r) => !regionIds.has(r))) errors.push(`${tag}: 권역 ${p.regions}`);
  else if (spirit !== p.regions.length > 0) errors.push(`${tag}: ${spirit ? '혼을 지닌 선수는 권역 필수' : 'R·N은 권역 없음'}`);
  if (!passiveIds.has(p.passive)) { errors.push(`${tag}: 패시브 ${p.passive} 없음`); continue; }
  const pw = power(passiveEffects(skills, p), p.position, MATCH_MINUTES * UPTIME[skills.passives.find((x) => x.id === p.passive).condition]);
  report[p.rarity].passive.push(pw);
  if (Math.abs(pw / PASSIVE_TARGET[p.rarity] - 1) > PASSIVE_TOL) errors.push(`${tag}: 패시브 ${p.passive} 위력 ${pw.toFixed(1)} (기준 ${PASSIVE_TARGET[p.rarity]}±${PASSIVE_TOL * 100}%)`);
  (groups[`${p.rarity} ${p.position}`] ||= []).push(p.passive);

  const u = ultByOwner.get(p.id);
  if (ULT_TARGET[p.rarity]) {
    if (!u || p.ultimate !== u.id) { errors.push(`${tag}: 전용 스킬 연결 오류`); continue; }
    const uw = power(u.effects, p.position, u.duration);
    report[p.rarity].ult.push(uw);
    if (Math.abs(uw / ULT_TARGET[p.rarity] - 1) > ULT_TOL) errors.push(`${tag}: 전용 스킬 위력 ${uw.toFixed(1)} (기준 ${ULT_TARGET[p.rarity]}±${ULT_TOL * 100}%)`);
  } else if (p.ultimate !== null || u) errors.push(`${tag}: ${p.rarity}는 전용 스킬 없음`);
}
for (const owner of ultByOwner.keys()) if (!players.some((p) => p.id === owner)) errors.push(`${owner}: 없는 선수의 전용 스킬`);

// 같은 등급·포지션(5명 이상)에서 한 패시브가 40%를 넘으면 쏠림
for (const [g, list] of Object.entries(groups)) {
  if (list.length < 5) continue;
  const top = Object.entries(list.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0];
  if (top[1] / list.length > 0.4) errors.push(`${g}: ${top[0]} ${top[1]}/${list.length}명 쏠림`);
}
const unused = [...passiveIds].filter((id) => !players.some((p) => p.passive === id));
if (unused.length) errors.push(`쓰이지 않는 패시브: ${unused}`);

const range = (a) => (a.length ? `${Math.min(...a).toFixed(1)}~${Math.max(...a).toFixed(1)} (평균 ${(sum(a) / a.length).toFixed(1)})` : '-');
console.table(RARITIES.map((r) => ({ 등급: r, 패시브위력: range(report[r].passive), 전용스킬위력: range(report[r].ult) })));
console.table(regions.regions.map((r) => {
  const ps = players.filter((p) => p.regions.includes(r.id));
  return { 권역: r.name, 인원: ps.length, ...Object.fromEntries(Object.keys(WEIGHTS).map((pos) => [pos, ps.filter((p) => p.position === pos).length])) };
}));

// 인연: 멤버 2~4명, 골키퍼 최대 1명(함께 코트에 설 수 있어야 함), 능력치 2개,
// 멤버마다 다른 멤버와 배경 스토리로 이어져 있어야 함(한쪽 스토리에 다른 쪽 이름이 등장)
const bonds = read('bonds.json');
const byId = new Map(players.map((p) => [p.id, p]));
const GENERIC = new Set(['GK', '수문장', '수비수', '기습수', '돌격수', '각성자', '계승자', '방패병', '감시자', '세이버', '킥커', '패서', '라인리더', '탈춤꾼', '기백수', '선비', '검객', '윙']);
const nameKeys = (p) => [p.name, ...p.name.split(' ').filter((w) => w.length >= 2 && !GENERIC.has(w))];
const mentions = (a, b) => nameKeys(b).some((n) => a.backstory.includes(n));
const bondIds = new Set();
for (const b of bonds.bonds) {
  if (bondIds.has(b.id)) errors.push(`${b.id}: 중복`);
  bondIds.add(b.id);
  const ms = b.members.map((id) => byId.get(id));
  if (ms.some((m) => !m)) { errors.push(`${b.id}: 없는 선수 ${b.members}`); continue; }
  if (ms.length < 2 || ms.length > 4 || new Set(b.members).size !== ms.length) errors.push(`${b.id}: 멤버 수 ${ms.length}`);
  if (ms.filter((m) => m.position === 'GK').length > 1) errors.push(`${b.id}: 골키퍼 2명 이상 — 함께 뛸 수 없음`);
  if (b.stats.length !== 2 || b.stats.some((k) => !KEYS.includes(k))) errors.push(`${b.id}: 능력치 ${b.stats}`);
  for (const m of ms) if (!ms.some((o) => o !== m && (mentions(m, o) || mentions(o, m)))) errors.push(`${b.id}: ${m.id} ${m.name}의 인연이 배경 스토리에 없음`);
}
const bonded = new Set(bonds.bonds.flatMap((b) => b.members));
console.log(`인연 ${bonds.bonds.length}개 | 인연이 있는 선수: ` + RARITIES.map((r) => {
  const ps = players.filter((p) => p.rarity === r);
  return `${r} ${ps.filter((p) => bonded.has(p.id)).length}/${ps.length}`;
}).join(', '));

// 3) skills.js 규칙 자체 점검
const fake = (id, rarity, regs) => ({ id, rarity, regions: regs, passive: 'P_POWER' });
assert.deepEqual(passiveEffects(skills, fake('a', 'N', [])), [{ target: 'self', stats: { PHY: 1.2 } }]); // 2×0.6
assert.deepEqual(passiveEffects(skills, fake('a', 'R', [])), [{ target: 'self', stats: { PHY: 1.6 } }]); // 2×0.8
assert.deepEqual(passiveEffects(skills, { rarity: 'N', passive: 'P_PRESS' })[0].stats, { PAS: -2.4 }); // 음수 유지
const step = (n) => regions.synergy.filter((s) => n >= s.count).at(-1)?.bonus || 0;
const lineup = [fake('k1', 'SR', ['KOREA']), fake('k2', 'SR', ['KOREA']), fake('dual', 'UR', ['KOREA', 'NORSE']), fake('n1', 'SSR', ['NORSE']), fake('r', 'R', [])];
const syn = synergyBonus(regions, lineup);
assert.deepEqual(syn.k1, { PHY: step(3), PAS: step(3) }); // 한국 3명
assert.deepEqual(syn.dual, { PHY: step(3) + step(2), PAS: step(3), DEF: step(2) }); // 한국 3명 + 북유럽 2명 중복 적용
assert.deepEqual(syn.r, {});
const testBonds = { steps: regions.synergy, bonds: [{ id: 'X', stats: ['SHO', 'PAS'], members: ['k1', 'r'] }] };
assert.deepEqual(bondBonus(testBonds, lineup).r, { SHO: step(2), PAS: step(2) }); // 권역 없는 R도 인연은 받는다
assert.deepEqual(bondBonus(testBonds, lineup).n1, {});

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('OK');
