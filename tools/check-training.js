// 훈련 밸런스 검증·리포트: node tools/check-training.js
// 설정 구조(확률 합, 포지션별 전용 카드 3종, 공통 카드가 전용 카드보다 희귀),
// 설계 기준(완전 육성 평균 OVR ≈ 한 등급 위 기본 OVR 최상단 ±1.5), training.js 규칙 자체 점검
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { WEIGHTS, OVR_RANGE } from '../src/systems/ovr.js';
import { applyCard, maxOvr } from '../src/systems/training.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const config = read('training_cards.json');
const RARITIES = ['N', 'R', 'SR', 'SSR', 'UR'];
const players = RARITIES.flatMap((r) => read(`players/${r}.json`));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const avg = (a) => sum(a) / a.length;
const errors = [];

// 1) 설정 구조
for (const [name, list] of [['카드 등급', config.grades], ['카드 종류', config.cards]])
  if (Math.abs(sum(list.map((x) => x.dropRate)) - 1) > 1e-9) errors.push(`${name} 확률 합 ≠ 1`);
const cardsOf = (pos) => config.cards.filter((c) => c.position === pos);
for (const pos in WEIGHTS) {
  const s = cardsOf(pos).map((c) => c.stat);
  if (s.length !== 3 || new Set(s).size !== 3) errors.push(`${pos} 전용 카드가 서로 다른 능력치 3종이 아님`);
}
const common = config.cards.filter((c) => !c.position);
const minDedicated = Math.min(...config.cards.filter((c) => c.position).map((c) => c.dropRate));
if (common.length !== 1 || common[0].stat !== null) errors.push('공통 훈련카드는 능력치 선택형 1종이어야 함');
if (common.some((c) => c.dropRate >= minDedicated)) errors.push('공통 훈련카드가 전용 카드보다 희귀하지 않음');

// 2) 등급별 리포트. 예상 드롭 수는 초과분 낭비를 무시한 하한값
const avgValue = sum(config.grades.map((g) => g.value * g.dropRate));
const room = (p, k) => Math.min(config.growth[p.rarity].statCap, 99 - p.stats[k]);
const rows = [];
for (const r of RARITIES) {
  const ps = players.filter((p) => p.rarity === r);
  const own = (p) => cardsOf(p.position).map((c) => c.stat);
  const other = (p) => Object.keys(WEIGHTS.PIVO).filter((k) => !own(p).includes(k));
  const full = ps.map((p) => maxOvr(config, p));
  const row = {
    등급: r,
    한계: `+${config.growth[r].statCap}`,
    기본OVR: `${Math.min(...ps.map((p) => p.ovr))}~${Math.max(...ps.map((p) => p.ovr))}`,
    전용만: avg(ps.map((p) => maxOvr(config, p, own(p)))).toFixed(1),
    완전육성: `${Math.min(...full)}~${Math.max(...full)} (평균 ${avg(full).toFixed(1)})`,
    골드: Math.round(avg(ps.map((p) => sum(Object.keys(p.stats).map((k) => room(p, k))) * config.growth[r].goldPerPoint))),
    전용드롭: Math.round(avg(ps.map((p) => sum(own(p).map((k) => room(p, k))) / (avgValue * sum(cardsOf(p.position).map((c) => c.dropRate)))))),
    공통드롭: Math.round(avg(ps.map((p) => sum(other(p).map((k) => room(p, k))) / (avgValue * common[0].dropRate)))),
    평균: avg(full),
  };
  rows.push(row);
}
console.table(rows.map(({ 평균, ...rest }) => rest));
for (let i = 0; i < rows.length - 1; i++) {
  const target = OVR_RANGE[RARITIES[i + 1]][1];
  if (Math.abs(rows[i].평균 - target) > 1.5) errors.push(`${RARITIES[i]} 완전 육성 평균 ${rows[i].평균.toFixed(1)} — 기준 ${target}±1.5 밖`);
  if (rows[i].평균 >= rows[i + 1].평균) errors.push(`${RARITIES[i]} 완전 육성 평균이 상위 등급 이상`);
}

// 포지션별: 전용 카드만으로 얻는 OVR이 성장 한계의 몇 %인지 (카드 3종의 가중치 합)
console.log('전용 카드만으로 얻는 OVR 비율:', Object.keys(WEIGHTS)
  .map((pos) => `${pos} ${sum(cardsOf(pos).map((c) => WEIGHTS[pos][c.stat]))}%`).join(', '));

// 3) training.js 규칙 자체 점검
const n = players.find((p) => p.id === 'N-01');
assert.throws(() => applyCard(config, n, {}, n.position === 'GK' ? 'PIVO_STRIKER' : 'GK_REFLEX', 'NORMAL'), /전용/);
assert.throws(() => applyCard(config, n, {}, 'COMMON', 'NORMAL'), /골라야/);
const ownCard = cardsOf(n.position)[0];
const r1 = applyCard(config, n, { [ownCard.stat]: 10 }, ownCard.id, 'LEGEND'); // 한계 15 → 5만 적용
assert.equal(r1.applied, 5);
assert.equal(r1.gold, 5 * config.growth.N.goldPerPoint);
assert.equal(r1.stats[ownCard.stat], n.stats[ownCard.stat] + 15);
assert.throws(() => applyCard(config, n, r1.growth, ownCard.id, 'NORMAL'), /한계/);
const r2 = applyCard(config, n, {}, 'COMMON', 'HERO', 'DEF');
assert.equal(r2.stats.DEF, n.stats.DEF + 5);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('OK');
