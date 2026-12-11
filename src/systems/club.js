// 구단 진행 규칙 (초안): 영입, 훈련, 편성, 리그 경기와 보상. 수치는 data/economy.json
// save는 JSON으로 저장할 수 있는 평범한 객체이고, 아래 함수들이 직접 바꾼다.
// 무작위 동작마다 save.seed를 1씩 올려 쓰므로 같은 저장 상태에서는 같은 결과가 나온다
// data = { players, byId, training, skills, regions, bonds, economy }
import { calcOvr, STAT_CAP, WEIGHTS } from './ovr.js';
import { applyCard, currentStats } from './training.js';
import { synergyBonus, bondBonus } from './skills.js';
import { simulate, rng } from './match.js';

export const SLOTS = ['GK', 'FIXO', 'ALA', 'ALA', 'PIVO']; // 편성 칸 순서 (1-2-1 다이아몬드)
const KEYS = Object.keys(WEIGHTS.PIVO);
const nextRand = (save) => rng(save.seed++);
const pick = (rand, a) => a[Math.floor(rand() * a.length)];
const pickRate = (rand, rates) => {
  let x = rand() * Object.values(rates).reduce((s, v) => s + v, 0);
  return Object.keys(rates).find((k) => (x -= rates[k]) < 0) ?? Object.keys(rates).at(-1);
};

// 첫 선수단: 시작 등급에서 칸마다 1명
export function newSave(data, seed = Date.now()) {
  const { start } = data.economy;
  const save = { seed, tickets: start.tickets, gold: start.gold, stage: 1, owned: {}, lineup: [], cards: {}, record: { win: 0, draw: 0, loss: 0 } };
  const rand = nextRand(save);
  for (const pos of SLOTS) {
    const p = pick(rand, data.players.filter((x) => x.rarity === start.rarity && x.position === pos && !save.owned[x.id]));
    save.owned[p.id] = { growth: {} };
    save.lineup.push(p.id);
  }
  return save;
}

// 아직 영입하지 않은 선수가 남은 등급끼리 확률을 나눠 가진다
export function recruitRates(save, data) {
  const left = new Set(data.players.filter((p) => !save.owned[p.id]).map((p) => p.rarity));
  const rates = Object.fromEntries(Object.entries(data.economy.recruit.rates).filter(([r]) => left.has(r)));
  const total = Object.values(rates).reduce((s, v) => s + v, 0);
  return Object.fromEntries(Object.entries(rates).map(([r, v]) => [r, v / total]));
}

// 영입권 1장 = 아직 없는 선수 1명. 같은 선수는 두 번 나오지 않는다
export function recruit(save, data) {
  if (save.tickets < 1) throw new Error('영입권이 없습니다');
  const rates = recruitRates(save, data);
  if (!Object.keys(rates).length) throw new Error('모든 선수를 영입했습니다');
  const rand = nextRand(save);
  const rarity = pickRate(rand, rates);
  const p = pick(rand, data.players.filter((x) => x.rarity === rarity && !save.owned[x.id]));
  save.tickets--;
  save.owned[p.id] = { growth: {} };
  return p;
}

// 훈련카드 1장 뽑기 → "카드ID:등급ID"
export function drawCard(training, rand) {
  const grade = pickRate(rand, Object.fromEntries(training.grades.map((g) => [g.id, g.dropRate])));
  const card = pickRate(rand, Object.fromEntries(training.cards.map((c) => [c.id, c.dropRate])));
  return `${card}:${grade}`;
}

export function train(save, data, playerId, cardKey, chosenStat) {
  if (!save.cards[cardKey]) throw new Error('카드가 없습니다');
  const [cardId, gradeId] = cardKey.split(':');
  const r = applyCard(data.training, data.byId[playerId], save.owned[playerId].growth, cardId, gradeId, chosenStat);
  if (save.gold < r.gold) throw new Error(`골드가 부족합니다 (${r.gold} 필요)`);
  save.gold -= r.gold;
  save.owned[playerId].growth = r.growth;
  if (--save.cards[cardKey] === 0) delete save.cards[cardKey];
  return r;
}

export function setLineup(save, data, slot, playerId) {
  if (!save.owned[playerId]) throw new Error('영입하지 않은 선수입니다');
  if (data.byId[playerId].position !== SLOTS[slot]) throw new Error(`${SLOTS[slot]} 칸에는 ${SLOTS[slot]} 선수만 설 수 있습니다`);
  const other = save.lineup.indexOf(playerId);
  if (other !== -1) save.lineup[other] = save.lineup[slot]; // 같은 포지션 두 칸(ALA)끼리는 자리를 바꾼다
  save.lineup[slot] = playerId;
}

// 훈련까지 반영한 선수 → OVR
export const playerOvr = (save, data, id) => calcOvr(data.byId[id].position, currentStats(data.byId[id], save.owned[id].growth));

// 편성 5명 → 경기용 팀 (훈련 + 권역·인연 시너지)
export function myTeam(save, data) {
  const players = save.lineup.map((id) => ({ ...data.byId[id], stats: currentStats(data.byId[id], save.owned[id].growth) }));
  const bonus = [synergyBonus(data.regions, players), bondBonus(data.bonds, players)];
  for (const p of players) for (const b of bonus) for (const k in b[p.id]) p.stats[k] += b[p.id][k];
  return { name: '우리 팀', players };
}

// 리그 상대: 단계마다 목표 OVR의 무작위 선수 5명 (스킬 없음)
export function opponent(data, stage) {
  const { ovrStart, ovrStep, clubs } = data.economy.league;
  const s = Math.min(stage, clubs.length);
  const target = Math.round(ovrStart + (s - 1) * ovrStep);
  const rand = rng(s * 7919);
  const players = SLOTS.map((position, i) => {
    const stats = Object.fromEntries(KEYS.map((k) => [k, target + Math.floor(rand() * 9) - 4]));
    const shift = target - calcOvr(position, stats); // 모든 능력치 +X → OVR +X
    for (const k of KEYS) stats[k] = Math.min(STAT_CAP, stats[k] + shift);
    return { id: `OPP-${i}`, name: `${clubs[s - 1]} ${i + 1}번`, position, stats };
  });
  return { name: clubs[s - 1], stage: s, ovr: target, players };
}

// 리그 경기 1번: 이기면 다음 단계. 마지막 단계는 계속 다시 도전한다
export function playMatch(save, data) {
  const opp = opponent(data, save.stage);
  const result = simulate(data.skills, myTeam(save, data), opp, save.seed++);
  const [us, them] = result.score;
  const outcome = us > them ? 'win' : us === them ? 'draw' : 'loss';
  const rw = data.economy.rewards[outcome];
  const rand = nextRand(save);
  const reward = { gold: rw.gold + rw.goldPerStage * (opp.stage - 1), tickets: rw.tickets, cards: Array.from({ length: rw.cards }, () => drawCard(data.training, rand)) };
  save.gold += reward.gold;
  save.tickets += reward.tickets;
  for (const c of reward.cards) save.cards[c] = (save.cards[c] || 0) + 1;
  save.record[outcome]++;
  if (outcome === 'win' && save.stage < data.economy.league.clubs.length) save.stage++;
  return { opponent: opp, result, outcome, reward };
}
