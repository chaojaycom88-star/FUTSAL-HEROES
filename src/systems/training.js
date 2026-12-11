// 훈련카드 규칙 — 기획서 9장. 수치(config)는 data/training_cards.json
// growth: 훈련으로 오른 능력치 {SHO: 2, ...}. 현재 능력치 = 영입 시점 stats + growth
import { calcOvr, STAT_CAP, WEIGHTS } from './ovr.js';

const KEYS = Object.keys(WEIGHTS.PIVO);

export function currentStats(player, growth = {}) {
  return Object.fromEntries(KEYS.map((k) => [k, player.stats[k] + (growth[k] || 0)]));
}

// 지정한 능력치(기본: 전부)를 성장 한계까지 올렸을 때의 OVR. 능력치 99 상한 적용
export function maxOvr(config, player, stats = KEYS) {
  const cap = config.growth[player.rarity].statCap;
  const g = Object.fromEntries(stats.map((k) => [k, Math.min(cap, STAT_CAP - player.stats[k])]));
  return calcOvr(player.position, currentStats(player, g));
}

// 카드 1장 사용. 한계를 넘는 부분은 버려지고, 실제로 오른 만큼만 골드를 낸다. 입력 growth는 바꾸지 않는다
export function applyCard(config, player, growth, cardId, gradeId, chosenStat) {
  const card = config.cards.find((c) => c.id === cardId);
  const grade = config.grades.find((g) => g.id === gradeId);
  if (!card || !grade) throw new Error(`알 수 없는 카드 ${cardId}/${gradeId}`);
  if (card.position && card.position !== player.position) throw new Error(`${card.name}은 ${card.position} 전용`);
  const stat = card.stat || chosenStat;
  if (!KEYS.includes(stat)) throw new Error('공통 훈련카드는 올릴 능력치를 골라야 함');
  const { statCap, goldPerPoint } = config.growth[player.rarity];
  const now = growth[stat] || 0;
  const applied = Math.min(grade.value, statCap - now, STAT_CAP - player.stats[stat] - now);
  if (applied <= 0) throw new Error(`${stat}은 이미 성장 한계`);
  const next = { ...growth, [stat]: now + applied };
  const stats = currentStats(player, next);
  return { growth: next, applied, gold: applied * goldPerPoint, stats, ovr: calcOvr(player.position, stats) };
}
