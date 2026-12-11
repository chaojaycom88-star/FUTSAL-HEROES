// 화면 (뼈대): 그림 없이 글과 버튼으로 핵심 흐름(안내 → 영입 → 편성 → 훈련 → 경기 → 보상)을 돌린다
// 규칙은 모두 src/systems/에 있고, 여기서는 보여 주고 버튼을 연결만 한다. 진행은 브라우저 localStorage에 저장
import { SLOTS, newSave, recruit, recruitRates, train, setLineup, opponent, playMatch, playerOvr } from '../systems/club.js';
import { passiveEffects } from '../systems/skills.js';
import { STAT_CAP } from '../systems/ovr.js';

const RARITIES = ['UR', 'SSR', 'SR', 'R', 'N'];
const STAT = { SHO: '슈팅', PAS: '패스', DRI: '드리블', DEF: '수비', PHY: '피지컬', AGI: '민첩' };
const POS = { GK: '골레이로', FIXO: '픽소', ALA: '알라', PIVO: '피보' };
const SIT = { normal: '연계 플레이', counter: '역습', one_on_one: '1:1', set_piece: '세트피스' };
const RESULT = { win: '승리', draw: '무승부', loss: '패배' };
const SAVE_KEY = 'futsal-heroes-save-v1';

const load = (f) => fetch(`data/${f}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${f} ${r.status}`))));
const [ur, ssr, sr, r, n, training, skills, regions, bonds, economy, tutorial] = await Promise.all(
  ['players/UR.json', 'players/SSR.json', 'players/SR.json', 'players/R.json', 'players/N.json', 'training_cards.json',
    'skills.json', 'regions.json', 'bonds.json', 'economy.json', 'tutorial.json'].map(load));
const players = [...ur, ...ssr, ...sr, ...r, ...n];
const data = { players, byId: Object.fromEntries(players.map((p) => [p.id, p])), training, skills, regions, bonds, economy };

let save = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
let ui = { tab: 'home', guide: save ? null : 0, filter: '', modal: null, slot: null, recruited: null, match: null, toast: '' };
const persist = () => localStorage.setItem(SAVE_KEY, JSON.stringify(save));

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (v) => (v > 0 ? `+${v}` : `${v}`);
const badge = (p) => `<span class="rar ${p.rarity}">${p.rarity}</span>`;
const step = (steps, count) => steps.filter((s) => count >= s.count).at(-1)?.bonus;
const ovr = (id) => playerOvr(save, data, id);
const teamOvr = () => (save.lineup.reduce((s, id) => s + ovr(id), 0) / 5).toFixed(1);
const statsText = (stats) => {
  const e = Object.entries(stats);
  return e.length === 6 && e.every(([, v]) => v === e[0][1]) ? `모든 능력치 ${fmt(e[0][1])}` : e.map(([k, v]) => `${k} ${fmt(v)}`).join(', ');
};
const effectText = (effects) => effects.map(({ target, stats }) => `${target === 'self' ? '' : `${skills.targets[target]} `}${statsText(stats)}`).join(' / ');
const cardOf = (key) => {
  const [c, g] = key.split(':');
  return { card: training.cards.find((x) => x.id === c), grade: training.grades.find((x) => x.id === g) };
};
const cardName = (key) => { const { card, grade } = cardOf(key); return `${card.name} · ${grade.name} +${grade.value}`; };

// 코트 위 1-2-1 자리 (가로 %, 세로 %): GK, FIXO, ALA, ALA, PIVO
const SPOTS = [[50, 88], [50, 64], [18, 40], [82, 40], [50, 15]];
const court = (labels) => `<div class="court"><i class="half"></i><i class="circle"></i><i class="box top"></i><i class="box bottom"></i>${
  SPOTS.map(([x, y], i) => `<div class="spot" style="left:${x}%;top:${y}%">${labels[i]}</div>`).join('')}</div>`;

// ── 안내(튜토리얼) ──
function guideView() {
  const page = tutorial.pages[ui.guide];
  const last = ui.guide === tutorial.pages.length - 1;
  const paras = (a = []) => a.map((t) => `<p>${esc(t)}</p>`).join('');
  return `<section class="guide">
    <p class="pager">풋살 가이드 ${ui.guide + 1} / ${tutorial.pages.length}</p>
    <h2>${esc(page.title)}</h2>
    ${paras(page.text)}
    ${page.diagram ? court(SLOTS.map((p) => `<span class="lbl"><b>${POS[p]}</b><small>${p}</small></span>`)) : ''}
    ${page.list ? `<ul>${page.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${paras(page.after)}
    <div class="nav">
      ${ui.guide > 0 ? '<button class="ghost" data-act="guide-prev">이전</button>' : '<span></span>'}
      ${last ? `<button data-act="guide-done">${save ? '닫기' : '시작하기'}</button>` : '<button data-act="guide-next">다음</button>'}
    </div>
    ${last ? '' : `<button class="link skip" data-act="guide-done">${save ? '닫기' : '건너뛰고 시작하기'}</button>`}
  </section>`;
}

// ── 홈 ──
function homeView() {
  const owned = Object.keys(save.owned).length;
  const { win, draw, loss } = save.record;
  const opp = opponent(data, save.stage);
  const steps = [
    ['영입권으로 선수 영입하기', owned > 5, 'recruit'],
    ['리그 첫 경기 치르기', win + draw + loss > 0, 'match'],
    ['훈련카드로 선수 훈련하기', Object.values(save.owned).some((o) => Object.keys(o.growth).length), 'squad'],
  ];
  return `<section class="card"><h2>우리 구단</h2>
      <p>선수 ${owned} / ${players.length}명 · 팀 OVR ${teamOvr()} · ${win}승 ${draw}무 ${loss}패</p>
      <p>다음 상대: 리그 ${opp.stage}단계 <b>${esc(opp.name)}</b> (OVR ${opp.ovr})</p>
      <button data-act="tab" data-arg="match">경기하러 가기</button></section>
    ${steps.every((s) => s[1]) ? '' : `<section class="card"><h2>첫 걸음</h2><ul class="steps">${steps.map(([t, done, tab]) =>
      `<li><button class="link ${done ? 'done' : ''}" data-act="tab" data-arg="${tab}">${done ? '✓' : '○'} ${t}</button></li>`).join('')}</ul></section>`}
    <section class="card"><h2>메뉴</h2>
      <button class="ghost" data-act="guide">풋살 가이드 다시 보기</button>
      <button class="ghost" data-act="reset">처음부터 다시 하기</button>
      <p class="note">그림 없는 뼈대 버전입니다. 영입 확률, 경기 보상, 리그 상대의 수치는 임시값입니다.</p></section>`;
}

// ── 선수단 ──
function squadView() {
  const ownedBy = (rarity) => players.filter((p) => p.rarity === rarity && save.owned[p.id]).length;
  const list = Object.keys(save.owned).map((id) => data.byId[id])
    .filter((p) => !ui.filter || p.position === ui.filter)
    .sort((a, b) => ovr(b.id) - ovr(a.id) || a.id.localeCompare(b.id));
  return `<section class="card"><h2>선수단 ${Object.keys(save.owned).length} / ${players.length}</h2>
      <p class="small">${RARITIES.map((x) => `<span class="nowrap">${badge({ rarity: x })} ${ownedBy(x)}/${players.filter((p) => p.rarity === x).length}</span>`).join('')}</p>
      <div class="chips">${[['', '전체'], ...Object.entries(POS)].map(([k, v]) =>
        `<button class="chip ${ui.filter === k ? 'on' : ''}" data-act="filter" data-arg="${k}">${v}</button>`).join('')}</div>
      ${list.map(rowOf).join('') || '<p class="note">이 포지션 선수가 아직 없습니다.</p>'}</section>`;
}
const rowOf = (p) => {
  const now = ovr(p.id);
  return `<button class="row" data-act="player" data-id="${p.id}">${badge(p)}<b>${esc(p.name)}</b>
    <span class="pos">${p.position}</span>${save.lineup.includes(p.id) ? '<span class="tag">출전</span>' : ''}
    <span class="ovr">${now}${now > p.ovr ? `<small> (${p.ovr}${fmt(now - p.ovr)})</small>` : ''}</span></button>`;
};

// ── 선수 상세 + 훈련 ──
function playerModal(id) {
  const p = data.byId[id], growth = save.owned[id].growth;
  const { statCap, goldPerPoint } = training.growth[p.rarity];
  const room = (k) => Math.min(statCap - (growth[k] || 0), STAT_CAP - p.stats[k] - (growth[k] || 0));
  const statRows = Object.keys(STAT).map((k) => {
    const now = p.stats[k] + (growth[k] || 0);
    return `<tr class="${p.keyStats.includes(k) ? 'key' : ''}"><th>${k}<small>${STAT[k]}</small></th><td>${now}</td>
      <td class="barcell"><div class="bar"><i style="width:${now}%"></i></div></td>
      <td class="grow">${growth[k] ? fmt(growth[k]) : '0'}<small>/${statCap}</small></td></tr>`;
  }).join('');
  const pas = skills.passives.find((x) => x.id === p.passive);
  const ult = p.ultimate && skills.ultimates.find((x) => x.id === p.ultimate);
  const myBonds = bonds.bonds.filter((b) => b.members.includes(id));
  const cards = Object.entries(save.cards).filter(([key]) => [null, p.position].includes(cardOf(key).card.position));
  const cardRows = cards.map(([key, count]) => {
    const { card, grade } = cardOf(key);
    if (card.stat) {
      const add = Math.min(grade.value, room(card.stat));
      return `<li><span>${esc(cardName(key))} ×${count}<small>${card.stat} ${add > 0 ? `+${add} · ${add * goldPerPoint}골드` : '성장 한계'}</small></span>
        <button data-act="train" data-id="${id}" data-key="${key}" ${add > 0 ? '' : 'disabled'}>사용</button></li>`;
    }
    return `<li><span>${esc(cardName(key))} ×${count}<small>올릴 능력치 선택 · 1당 ${goldPerPoint}골드</small></span>
      <select id="stat-${key}">${Object.keys(STAT).map((k) => `<option value="${k}" ${room(k) > 0 ? '' : 'disabled'}>${k} ${room(k) > 0 ? `+${Math.min(grade.value, room(k))}` : '한계'}</option>`).join('')}</select>
      <button data-act="train" data-id="${id}" data-key="${key}">사용</button></li>`;
  }).join('');
  return `<div class="sheet">
    <button class="close" data-act="close" aria-label="닫기">✕</button>
    <h2>${badge(p)} ${esc(p.name)}</h2>
    <p>${POS[p.position]}(${p.position}) · OVR <b>${ovr(id)}</b>${ovr(id) > p.ovr ? ` (영입 시 ${p.ovr})` : ''}${p.motif ? ` · ${esc(p.motif)}` : ''}</p>
    <p class="small">${esc(p.style)}${p.regions.length ? ` · 권역: ${p.regions.map((x) => regions.regions.find((g) => g.id === x).name).join(', ')}` : ''}</p>
    <table class="stats">${statRows}</table>
    <h3>패시브 · ${esc(pas.name)}</h3>
    <p><span class="cond">${skills.conditions[pas.condition].name}</span> ${effectText(passiveEffects(skills, p))}</p>
    <p class="small">${esc(pas.description)}</p>
    ${ult ? `<h3>전용 스킬 · ${esc(ult.name)}</h3>
      <p><span class="cond">${skills.conditions[ult.trigger].name} · ${ult.duration}분</span> ${effectText(ult.effects)}</p>
      <p class="small">${esc(ult.description)}</p>` : ''}
    ${myBonds.length ? `<h3>인연</h3>${myBonds.map((b) => `<p><b>${esc(b.name)}</b> (${b.stats.join('·')}) ${b.members.filter((m) => m !== id).map((m) =>
      `${esc(data.byId[m].name)}${save.owned[m] ? '' : '<small>(미영입)</small>'}`).join(', ')}</p>`).join('')}` : ''}
    <h3>훈련</h3>
    ${cardRows ? `<ul class="cards">${cardRows}</ul>` : '<p class="note">이 선수에게 쓸 수 있는 훈련카드가 없습니다. 경기 보상으로 받을 수 있습니다.</p>'}
    <p class="small">보유 골드 ${save.gold.toLocaleString()}</p>
    <h3>이야기</h3>
    <p>${esc(p.description)}</p>
    ${p.lore ? `<details><summary>원전 해설</summary><p>${esc(p.lore)}</p></details>` : ''}
    <details><summary>배경 스토리</summary><p>${esc(p.backstory)}</p></details>
  </div>`;
}

// ── 편성 ──
function lineupView() {
  const ps = save.lineup.map((id) => data.byId[id]);
  const regionOn = regions.regions.map((g) => [g, ps.filter((p) => p.regions.includes(g.id)).length]).filter(([, c]) => c >= 2)
    .map(([g, c]) => `<li>권역 · ${g.name} ${c}명: ${g.stats.join('·')} +${step(regions.synergy, c)}</li>`);
  const bondOn = bonds.bonds.map((b) => [b, b.members.filter((m) => save.lineup.includes(m)).length]).filter(([, c]) => c >= 2)
    .map(([b, c]) => `<li>인연 · ${b.name} ${c}명: ${b.stats.join('·')} +${step(bonds.steps, c)}</li>`);
  const labels = SLOTS.map((pos, i) => `<button class="slot ${ui.slot === i ? 'sel' : ''}" data-act="slot" data-arg="${i}">
    <small>${pos}</small><b>${esc(ps[i].name)}</b><span>${ovr(ps[i].id)}</span></button>`);
  const cands = ui.slot === null ? '' : Object.keys(save.owned).map((id) => data.byId[id]).filter((p) => p.position === SLOTS[ui.slot])
    .sort((a, b) => ovr(b.id) - ovr(a.id)).map((p) => `<button class="row" data-act="pick" data-id="${p.id}">${badge(p)}<b>${esc(p.name)}</b>
      ${save.lineup[ui.slot] === p.id ? '<span class="tag">지금 이 자리</span>' : save.lineup.includes(p.id) ? '<span class="tag">출전</span>' : ''}
      <span class="ovr">${ovr(p.id)}</span></button>`).join('');
  return `<section class="card"><h2>편성 · 팀 OVR ${teamOvr()}</h2>
      <p class="small">바꿀 자리를 누르세요. 각 자리에는 그 포지션 선수만 설 수 있습니다.</p>
      ${court(labels)}
      ${ui.slot === null ? '' : `<h3>${POS[SLOTS[ui.slot]]} 선수</h3>${cands}`}
      <h3>시너지</h3>${regionOn.length + bondOn.length ? `<ul>${[...regionOn, ...bondOn].join('')}</ul>` : '<p class="note">발동 중인 시너지가 없습니다. 같은 권역이나 인연으로 이어진 선수를 함께 세워 보세요.</p>'}</section>`;
}

// ── 영입 ──
function recruitView() {
  const rates = recruitRates(save, data);
  const left = (x) => players.filter((p) => p.rarity === x && !save.owned[p.id]).length;
  const many = Math.min(10, save.tickets);
  return `<section class="card"><h2>영입 · 영입권 ${save.tickets}장</h2>
      <p class="small">한 번 영입한 선수는 다시 나오지 않습니다. 영입권을 모으면 200명 모두 모을 수 있습니다.</p>
      <div class="btns"><button data-act="recruit" data-arg="1" ${save.tickets ? '' : 'disabled'}>1명 영입</button>
      ${many > 1 ? `<button data-act="recruit" data-arg="${many}">${many}명 영입</button>` : ''}</div>
      <table class="rates"><tr><th>등급</th><th>남은 선수</th><th>확률</th></tr>${RARITIES.map((x) =>
        `<tr><td>${badge({ rarity: x })}</td><td>${left(x)}</td><td>${rates[x] ? `${(rates[x] * 100).toFixed(1)}%` : '모두 영입'}</td></tr>`).join('')}</table>
      <p class="note">한 등급의 선수를 모두 영입하면, 그 등급의 확률은 남은 등급들이 나눠 갖습니다.</p></section>
    ${ui.recruited ? `<section class="card"><h2>새로 합류한 선수</h2>${ui.recruited.map((p) => rowOf(p)).join('')}</section>` : ''}`;
}

// ── 실시간 경기 화면(임시 5대5) ──
function matchView() {
  const opp = opponent(data, save.stage);
  const last = economy.league.clubs.length;
  const m = ui.match;
  const homePlayers = save.lineup.map((id) => data.byId[id]);
  const awayPlayers = opp.players;
  const homeSpots = [[7,50],[27,50],[34,24],[34,76],[45,50]];
  const awaySpots = [[93,50],[73,50],[66,24],[66,76],[55,50]];
  const avatar = (p, i, side, spot) => {
    const [x,y] = spot;
    return \`<div class="arena-player \${side}" style="left:\${x}%;top:\${y}%;--delay:\${i * .13}s">
      <div class="arena-avatar"><svg viewBox="0 0 48 64" aria-hidden="true">
        <ellipse cx="24" cy="61" rx="13" ry="2.5" fill="#07111f88"/>
        <path class="hair" d="M14 13 Q13 2 24 2 Q36 2 35 14 L32 19 L16 19Z"/>
        <ellipse class="skin" cx="24" cy="16" rx="9" ry="11"/>
        <path class="hair" d="M15 12 Q17 3 25 5 Q32 4 34 12 Q27 9 22 10 Q18 13 15 12Z"/>
        <path class="jersey" d="M16 27 L8 31 L3 43 L9 46 L14 38 L14 51 L34 51 L34 38 L39 46 L45 43 L40 31 L32 27 L28 25 L20 25Z"/>
        <path class="trim" d="M18 26 L24 31 L30 26 L28 23 L20 23Z"/>
        <path class="shorts" d="M14 49 L34 49 L32 58 L26 58 L24 53 L21 58 L15 58Z"/>
        <path class="sock" d="M15 57 L21 57 L20 62 L14 62Z M27 57 L33 57 L34 62 L28 62Z"/>
        <path d="M12 62 L21 62 L21 64 L10 64Z M28 62 L37 62 L38 64 L27 64Z" fill="#171c25"/>
      </svg><span class="arena-number">\${i+1}</span></div>
      <span class="arena-name">\${esc(p.name)}</span><span class="arena-pos">\${p.position}</span></div>\`;
  };
  const home = homePlayers.map((p,i)=>avatar(p,i,"home",homeSpots[i])).join("");
  const away = awayPlayers.map((p,i)=>avatar(p,i,"away",awaySpots[i])).join("");
  const result = m && \`<div class="arena-panel"><h3>\${RESULT[m.outcome]} · 경기 결과</h3>
      <p>우리 팀 <b>\${m.result.score[0]} : \${m.result.score[1]}</b> \${esc(m.opponent.name)}</p>
      <p>보상: 골드 +\${m.reward.gold} · 영입권 +\${m.reward.tickets}</p>
      <ol class="timeline">\${m.result.events.map((e) => \`<li class="\${e.team ? 'them' : 'us'}"><span class="min">\${e.minute + 1}'</span>\${e.type === 'goal'
        ? \`골 · \${esc(e.player)} <small>\${SIT[e.situation]}</small>\` : \`전용 스킬 「\${esc(e.skill)}」 · \${esc(e.player)}\`}</li>\`).join("") || "<li>골이 없었습니다.</li>"}</ol></div>\`;
  return \`<section class="arena-page">
    <div class="arena-scoreboard">
      <div class="arena-team">BLUE LEGENDS<small>우리 팀 · OVR \${teamOvr()}</small></div>
      <div><div class="arena-score">\${m ? m.result.score[0] + " : " + m.result.score[1] : "0 : 0"}</div>
        <div class="arena-clock">\${m ? "FULL TIME" : "MATCH READY"} · 40:00</div></div>
      <div class="arena-team">\${esc(opp.name.toUpperCase())}<small>상대 팀 · OVR \${opp.ovr}</small></div>
    </div>
    <div class="arena-court">
      <i class="line midline"></i><i class="line center-ring"></i><i class="line box-left"></i><i class="line box-right"></i>
      <i class="goal left"></i><i class="goal right"></i><i class="spot"></i><div class="arena-lights"></div>
      \${home}\${away}<div class="arena-ball"></div>
    </div>
    <div class="arena-caption"><span>◀ 우리 팀 공격 방향</span><span>상대 팀 공격 방향 ▶</span></div>
    <div class="arena-controls">
      <button class="primary" data-act="play">\${m ? "다음 경기 진행" : "경기 시작"}</button>
      <button data-act="tab" data-arg="lineup">선수 / 전술 편성</button>
    </div>
    <div class="arena-panel"><h3>경기 지휘</h3>
      <p>우리 팀 5명과 상대 팀 5명이 경기장에 배치되어 있어. 현재는 같은 임시 선수 아바타를 사용하며, 선수별 이름·포지션·좌표는 각각 독립적으로 표시돼.</p>
      <p>다음 단계에서 패스·드리블·슈팅·수비 행동에 따라 공과 선수의 위치가 바뀌는 실시간 경기 엔진으로 확장할 수 있어.</p>
    </div>
    \${result || ""}
  </section>\`;
}

const VIEWS = { home: homeView, squad: squadView, lineup: lineupView, recruit: recruitView, match: matchView };
const TABS = [['home', '홈'], ['squad', '선수단'], ['lineup', '편성'], ['recruit', '영입'], ['match', '경기']];

function render() {
  $('toast').textContent = ui.toast;
  $('toast').hidden = !ui.toast;
  if (ui.guide !== null) {
    $('bar').innerHTML = '';
    $('tabs').innerHTML = '';
    $('modal').hidden = true;
    $('view').innerHTML = guideView();
    return;
  }
  $('bar').innerHTML = `<b>FUTSAL HEROES</b><span>영입권 ${save.tickets} · 골드 ${save.gold.toLocaleString()} · ${save.stage}단계</span>`;
  $('tabs').innerHTML = TABS.map(([k, v]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-arg="${k}">${v}</button>`).join('');
  $('view').innerHTML = VIEWS[ui.tab]();
  $('modal').hidden = !ui.modal;
  if (ui.modal) $('modal').innerHTML = playerModal(ui.modal);
}

const ACTIONS = {
  tab: ({ arg }) => { ui.tab = arg; ui.slot = null; window.scrollTo(0, 0); },
  guide: () => { ui.guide = 0; },
  'guide-next': () => { ui.guide++; },
  'guide-prev': () => { ui.guide--; },
  'guide-done': () => {
    ui.guide = null;
    if (save) return;
    save = newSave(data);
    persist();
    ui.tab = 'squad';
    ui.toast = '첫 선수 5명이 구단에 합류했습니다. 눌러서 살펴보세요.';
  },
  filter: ({ arg }) => { ui.filter = arg; },
  player: ({ id }) => { ui.modal = id; },
  close: () => { ui.modal = null; },
  train: ({ id, key }) => {
    const stat = cardOf(key).card.stat || $(`stat-${key}`).value;
    const res = train(save, data, id, key, stat);
    persist();
    ui.toast = `훈련 완료: ${stat} +${res.applied} (골드 -${res.gold}) · OVR ${res.ovr}`;
  },
  slot: ({ arg }) => { ui.slot = ui.slot === +arg ? null : +arg; },
  pick: ({ id }) => { setLineup(save, data, ui.slot, id); ui.slot = null; persist(); },
  recruit: ({ arg }) => {
    ui.recruited = [];
    for (let i = 0; i < +arg; i++) ui.recruited.push(recruit(save, data));
    persist();
  },
  play: () => { ui.match = playMatch(save, data); persist(); window.scrollTo(0, 0); },
  reset: () => {
    if (!confirm('저장된 진행을 모두 지우고 처음부터 시작할까요?')) return;
    localStorage.removeItem(SAVE_KEY);
    save = null;
    ui = { ...ui, tab: 'home', guide: 0, modal: null, slot: null, recruited: null, match: null };
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  ui.toast = '';
  try {
    ACTIONS[el.dataset.act](el.dataset);
  } catch (err) {
    ui.toast = err.message;
  }
  render();
});
$('modal').addEventListener('click', (e) => { if (e.target === $('modal')) { ui.modal = null; render(); } });
render();
