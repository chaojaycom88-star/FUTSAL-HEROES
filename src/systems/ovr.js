// 포지션별 OVR 가중치(%) — 기획서 5장
export const WEIGHTS = {
  PIVO: { SHO: 30, PAS: 12, DRI: 20, DEF: 8, PHY: 25, AGI: 5 },
  ALA: { SHO: 20, PAS: 20, DRI: 28, DEF: 8, PHY: 10, AGI: 14 },
  FIXO: { SHO: 8, PAS: 25, DRI: 12, DEF: 30, PHY: 20, AGI: 5 },
  GK: { SHO: 4, PAS: 20, DRI: 6, DEF: 14, PHY: 18, AGI: 38 },
};

// 등급별 기본 OVR 범위 — 기획서 6장
export const OVR_RANGE = {
  UR: [88, 94], SSR: [80, 87], SR: [72, 79], R: [62, 71], N: [50, 61],
};

export const STAT_CAP = 99;

// 정수 연산 후 소수점 첫째 자리 반올림 (부동소수 오차 방지)
export function calcOvr(position, stats) {
  const w = WEIGHTS[position];
  let sum = 0;
  for (const k in w) sum += stats[k] * w[k];
  return Math.round(sum / 100);
}
