// 스킬·권역 시너지 규칙 — 수치는 data/skills.json, data/regions.json
// 효과 = 조건(condition/trigger)이 맞는 동안 대상(target)의 능력치 증감. 경기 엔진은 이 증감을 능력치에 더해 판정한다

// 패시브는 등급 배율(rarityScale)을 곱해 소수점 첫째 자리로 반올림한다.
// 정수 반올림은 +2 같은 작은 수치에서 R(1.6→2)과 SR(2)을 구분하지 못한다
export function passiveEffects(skills, player) {
  const t = skills.passives.find((p) => p.id === player.passive);
  const scale = skills.rarityScale[player.rarity];
  return t.effects.map(({ target, stats }) => ({
    target,
    stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.round(v * scale * 10) / 10])),
  }));
}

// 묶음(권역·인연)마다 코트 위 소속 인원수로 도달한 가장 높은 단계 하나를 소속 선수에게 적용 → {선수ID: {능력치: 보너스}}
// 여러 묶음에 속한 선수는 각 묶음의 보너스를 모두 받는다
function groupBonus(groups, steps, lineup, isMember) {
  const out = Object.fromEntries(lineup.map((p) => [p.id, {}]));
  for (const g of groups) {
    const on = lineup.filter((p) => isMember(p, g));
    const step = steps.filter((s) => on.length >= s.count).at(-1);
    if (!step) continue;
    for (const p of on) for (const k of g.stats) out[p.id][k] = (out[p.id][k] || 0) + step.bonus;
  }
  return out;
}

// 신화 권역 시너지 (data/regions.json)
export const synergyBonus = (regions, lineup) =>
  groupBonus(regions.regions, regions.synergy, lineup, (p, g) => p.regions.includes(g.id));

// 인연 시너지 (data/bonds.json)
export const bondBonus = (bonds, lineup) =>
  groupBonus(bonds.bonds, bonds.steps, lineup, (p, g) => g.members.includes(p.id));
