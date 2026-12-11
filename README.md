# 풋살 히어로즈: 코트의 전설들 (FUTSAL HEROES)

신화와 역사 속 영웅의 혼이 깃든 선수 200명을 영입하고 육성해 최강의 풋살 팀을 만드는 모바일 수집·육성·전술 시뮬레이션 게임입니다. 우선 플랫폼은 Android입니다.

> 이 저장소는 공식 개발 작업 공간입니다. 기존 웹 프로토타입([fc-blitz](https://chaojaycom88-star.github.io/fc-blitz/))은 별도의 데모로 유지하며, 이 저장소와 코드를 공유하지 않습니다.

## 현재 상태

**그림 없이 글과 버튼으로 돌아가는 뼈대 버전입니다.** 풋살 가이드 → 영입 → 편성 → 리그 경기 → 보상 → 훈련의 흐름을 직접 해 볼 수 있습니다. 영입 확률, 보상, 리그 난이도는 임시값입니다.

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 200명 명단·포지션 확정 | 완료 |
| 2 | 200명 스탯 마스터 테이블 | 완료 (OVR 공식 검산 통과) |
| 3 | 훈련카드 성장 한계·비용 밸런스 | 확정. 골드 금액과 획득처는 경기 보상 설계 때 정함 |
| 4 | 캐릭터 스토리·고유 스킬 | 스토리 완료. 스킬·권역·인연 시너지는 초안이며, 수치는 경기 엔진을 만든 뒤 다시 맞춤 |
| 5 | 캐릭터 일러스트 | 시작 안 함 |
| 6 | 스킬 애니메이션·컷인 | 시작 안 함 |
| 7 | 데이터 JSON 변환 | 완료 (선수·훈련카드·스킬·권역·인연) |
| 8 | GitHub 문서·데이터 정리 | 첫 업로드 완료, 계속 갱신 |
| 9 | 게임 시스템 구현 | 뼈대 진행 중: 경기 엔진, 영입·편성·훈련·리그, 튜토리얼. 그림 없음, 수치 임시 |
| 10 | Android 앱 | 시작 안 함 |

5·6단계(그림)는 9단계 뼈대를 먼저 만든 뒤 진행하기로 순서를 바꿨습니다.

## 실행하기

Node.js 22.12 이상이 필요합니다. 아래 명령을 실행한 뒤 브라우저에서 http://localhost:8080 을 엽니다. 진행 상황은 그 브라우저에 저장됩니다.

```
node tools/serve.js
```

## 폴더 구조

```
index.html                       게임 화면 (뼈대)
data/
  players/{UR,SSR,SR,R,N}.json   선수 200명 (능력치, OVR, 스킬, 권역, 설명, 원전 해설, 배경 스토리)
  training_cards.json            훈련카드 13종, 등급별 확률, 등급별 성장 한계와 골드
  skills.json                    공용 패시브 27종, UR·SSR 전용 스킬 40개
  regions.json                   신화 권역 7개와 권역 시너지 단계
  bonds.json                     인연 시너지 51개
  economy.json                   영입 확률, 경기 보상, 리그 상대 (임시값)
  tutorial.json                  풋살 가이드 문구
src/systems/
  ovr.js                         포지션별 OVR 계산
  training.js                    훈련카드 사용 규칙
  skills.js                      패시브 수치, 권역·인연 시너지 계산
  match.js                       경기 엔진
  club.js                        영입, 훈련, 편성, 리그 경기와 보상
src/ui/app.js                    화면
tools/                           검산 스크립트, 개발용 서버(serve.js)
docs/                            기획 문서
```

## 데이터 검산

데이터나 규칙을 고친 뒤에는 네 검사를 모두 실행해 `OK`가 나오는지 확인합니다.

```
node tools/check-players.js    # 명단·능력치·OVR·주력 능력치·설명 항목
node tools/check-training.js   # 훈련 밸런스 기준과 시뮬레이션 표
node tools/check-skills.js     # 스킬 위력 범위, 권역, 인연의 스토리 근거
node tools/check-game.js       # 경기 결과 분포, 영입(중복 없음)·훈련·편성·보상 규칙
```

## 문서

- [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md): 게임 기획 요약과 작업 원칙
- [docs/WORLD_SETTING.md](docs/WORLD_SETTING.md): 세계관, 혼과 등급, 신화 권역, 표현 주의 사항
- [docs/PLAYER_SYSTEM.md](docs/PLAYER_SYSTEM.md): 스킬, 권역 시너지, 인연 시너지
- [docs/TRAINING_SYSTEM.md](docs/TRAINING_SYSTEM.md): 훈련카드 육성 시스템
- [docs/CORE_LOOP.md](docs/CORE_LOOP.md): 게임 뼈대, 경기 엔진, 영입 규칙, 임시 수치
