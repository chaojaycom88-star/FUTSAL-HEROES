// 선수 데이터 검산: node tools/check-players.js
// OVR 공식 일치, 등급 범위, 능력치 상한, ID 누락·중복, 등급별 포지션 인원(기획서 3장),
// 주력 능력치 2~3개(주력 최저값 > 나머지 최고값), 같은 등급·포지션 내 동일 스탯 금지,
// 설명(description)·배경 스토리(backstory) 필수, 모티브가 있으면 원전 해설(lore) 필수
import { readFileSync, existsSync } from 'node:fs';
import { calcOvr, OVR_RANGE, STAT_CAP, WEIGHTS } from '../src/systems/ovr.js';

const QUOTA = {
  UR: { PIVO: 3, ALA: 2, FIXO: 3, GK: 2 },
  SSR: { PIVO: 6, ALA: 8, FIXO: 8, GK: 8 },
  SR: { PIVO: 13, ALA: 15, FIXO: 12, GK: 10 },
  R: { PIVO: 15, ALA: 18, FIXO: 15, GK: 12 },
  N: { PIVO: 13, ALA: 17, FIXO: 12, GK: 8 },
};
const KEYS = ['SHO', 'PAS', 'DRI', 'DEF', 'PHY', 'AGI'];

const errors = [];
for (const rarity in QUOTA) {
  const file = new URL(`../data/players/${rarity}.json`, import.meta.url);
  if (!existsSync(file)) { console.log(`${rarity}: 미작성`); continue; }
  const players = JSON.parse(readFileSync(file, 'utf8'));
  const count = { PIVO: 0, ALA: 0, FIXO: 0, GK: 0 };
  const total = Object.values(QUOTA[rarity]).reduce((a, b) => a + b, 0);
  const [lo, hi] = OVR_RANGE[rarity];
  const ids = new Set();
  const shapes = new Set();
  const dist = {};
  for (const p of players) {
    const tag = `${p.id} ${p.name}`;
    if (ids.has(p.id)) errors.push(`${tag}: ID 중복`);
    ids.add(p.id);
    if (p.rarity !== rarity) errors.push(`${tag}: 등급 불일치`);
    if (!WEIGHTS[p.position]) { errors.push(`${tag}: 알 수 없는 포지션 ${p.position}`); continue; }
    count[p.position]++;
    for (const k of KEYS) {
      const v = p.stats[k];
      if (!Number.isInteger(v) || v < 1 || v > STAT_CAP) errors.push(`${tag}: ${k}=${v} 범위 밖`);
    }
    const ovr = calcOvr(p.position, p.stats);
    if (ovr !== p.ovr) errors.push(`${tag}: OVR ${p.ovr} ≠ 계산값 ${ovr}`);
    if (ovr < lo || ovr > hi) errors.push(`${tag}: OVR ${ovr} 등급 범위(${lo}~${hi}) 밖`);
    dist[ovr] = (dist[ovr] || 0) + 1;

    const key = p.keyStats || [];
    const rest = KEYS.filter((k) => !key.includes(k));
    if (key.length < 2 || key.length > 3 || key.some((k) => !KEYS.includes(k))) errors.push(`${tag}: 주력 능력치 ${key}`);
    else if (Math.min(...key.map((k) => p.stats[k])) <= Math.max(...rest.map((k) => p.stats[k])))
      errors.push(`${tag}: 주력 ${key}가 나머지 능력치보다 높지 않음`);

    for (const f of ['description', 'backstory'])
      if (typeof p[f] !== 'string' || !p[f].trim()) errors.push(`${tag}: ${f} 없음`);
    if (p.motif && !p.lore) errors.push(`${tag}: 모티브가 있는데 원전 해설(lore) 없음`);

    const shape = p.position + KEYS.map((k) => p.stats[k]).join(',');
    if (shapes.has(shape)) errors.push(`${tag}: 같은 포지션에 동일 스탯 선수 존재`);
    shapes.add(shape);
  }
  for (let i = 1; i <= total; i++) {
    const id = `${rarity}-${String(i).padStart(2, '0')}`;
    if (!ids.has(id)) errors.push(`${id}: 누락`);
  }
  for (const pos in count) {
    if (count[pos] !== QUOTA[rarity][pos]) errors.push(`${rarity} ${pos}: ${count[pos]}명 (기준 ${QUOTA[rarity][pos]}명)`);
  }
  console.log(`${rarity}: ${players.length}명 | OVR 분포 ${Object.entries(dist).map(([o, n]) => `${o}×${n}`).join(' ')}`);
}

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('OK');
