# PR#4 선별 이식 · 외해 원정 선장 6인 픽셀 스프라이트 · 라이브 검증 (2026-12-18)

- **기준 커밋**: [`a083469`](https://github.com/wogml3270/dice-kimochi-rush/commit/a0834695333b264754456f99c3b3f04ba2ccb92e) (직전 `0f06c79`)
- **사용자 지시**: "잘한것만 적용시키고 진짜 픽셀 에셋으로 갈아끼우자"
- **참고 PR**: Draft PR #4 (`origin/codex/axe-and-rivals`) — **건드리지 않음** (닫기·정리 여부는 사용자 판단)

## 1. PR#4에서 선별 이식한 것

| 항목 | 내용 | 주요 코드 |
| --- | --- | --- |
| 황금도끼 독립 무기화 | VIP 상점 아이템 `golden-axe`(20G, 첫 상점 확정 등장, unique) 추가. 구매 즉시 장착되어 이번 런 동안 아이언 피스트 → 황금도끼 러시(피해 +25%). 황금갑옷 착용 여부와 분리 | `src/duel/model.ts` `ITEMS`, `hasGoldenAxe`, `rollOffers`, `rushDamageMult` |
| 황금도끼 과부하 선행 조건 | `axe-overload`에 `requires: 'golden-axe'` 연결. 설명("타격마다 하트가 터진다")은 유지 | `src/duel/model.ts` |
| 적 돌진 연출 | 적 공격 타격 시각에 맞춰 다이스 쪽으로 `travel`(최대 166px) 파고들며 `strike` 보간·스쿼시, 공격 중 셀 경계 클리핑 | `src/duel/render.ts` `drawEnemy` |
| 러시 입력 버퍼링 | `bufferedSwing`·`lastPressAt` 도입 — 75ms 쿨다운 직전 입력 1회 보관 후 도래 시각에 발동, 같은 시각 중복 입력 차단. 쿨다운은 기존 `clock` 기준(DKR-05) 유지 | `src/duel/model.ts` `mash`, `flushBufferedSwing`, `performSwing`, `step` |
| 프레임 보정 히트스톱 | 러시 중 히트스톱(45ms)은 그대로 유지하되, 남은 프레임 시간을 이어 써서 30/60/120fps에서 타격 수가 일치하고 속도 역전이 없도록 함 | `src/duel/model.ts` `step` |
| 외해 원정 6전 | `DuelMode = 'normal' \| 'endless' \| 'raid'`, `RAID`(리프·버클·핀·녹스·시로코·브라인), `BESTIARY`(10인), 완주 시 일반과 동일한 황금갑옷 뽑기·무한 모드 해금. 로비 모드 3버튼 | `src/duel/model.ts`, `Lobby.tsx`, `Duel.tsx` |
| 문구 정리 | 갑옷(방어구)과 도끼(VIP 무기) 구분 — 인벤토리·상점·HUD·가이드·DEV 노트 | `Lobby.tsx`, `Duel.tsx`, `GuideModal.tsx`, `DevPanel.tsx` |

### PR#4에서 버린 것 (넣지 않음)

- `loadDuelArt()`의 `dice-.*-(rush|taunt)`·`dice-armor-cuirass-idle` 로드 스킵 조치 — 넣지 않음. 기존 24시트 오버레이·베이스 6시트를 그대로 로드.
- `breastplate()`, `drawCombatArm()`, `drawGrip()`, `drawAxeDrop()` 등 픽셀 시트 위에 덧그리는 벡터 갑옷·팔 코드 — 없음. 다이스는 기존 `drawDiceFrame()`(베이스 + 부위별 투명 오버레이)과 기존 도끼 이펙트로 렌더링.
- 다이스 원작 변태 콘셉트 대사("테소로 님, 잘 처맞겠습니다!", "테소로 님의 갑옷이 빛난다!")와 하트 버스트(도발·피격·러시 시작·과부하 타격·피니시) — **그대로 유지** (`tests/axe-raid.test.ts`로 고정).
- 러시 중 히트스톱 — 유지(게임 시간만 45ms 정지, 입력 쿨다운 clock은 계속 진행).
- `src/duel/raiders.ts`(벡터 다각형 선장 6명) — **완전 제외**. 도감·전투 모두 `stage.sprite` 픽셀 시트 사용.

## 2. 외해 선장 6인 픽셀 스프라이트

| 번호 | 선장 | 칭호 | 픽셀 시트 접두사 | 무기·모티프 |
| --- | --- | --- | --- | --- |
| `raider-0` | 리프 | 산호검사 | `raider-0` | 산호 빨간 코트, 산호 검 |
| `raider-1` | 버클 | 갑판장 | `raider-1` | 흰 두건·수염, 거대 닻 |
| `raider-2` | 핀 | 파도 사냥꾼 | `raider-2` | 청록 코트·상어지느러미, 삼지창 |
| `raider-3` | 녹스 | 밤의 파수꾼 | `raider-3` | 보라 후드·철갑, 가시 철퇴 |
| `raider-4` | 시로코 | 모래폭풍 | `raider-4` | 사막 터번·주황 코트, 쌍곡도 |
| `raider-5` | 브라인 | 심해 제독 | `raider-5` | 남색 제독 코트·바이콘, 대해검 |

- **18장** = 6명 × `idle` · `attack` · `hurt`. 규격은 기존 적 시트와 동일: **1024×1024 RGBA · 4×4 그리드 · 16프레임 · 셀 256px · 발 기준선 y=250 · 전원 왼쪽(다이스 방향)을 봄**.
- 생성: `images` CLI로 4×4 시트 생성 → 같은 캐릭터의 `idle` 원본을 `--edit`해 `attack`(예비동작 1~5 → 참격 6~11 → 회복 12~16)과 `hurt`(피격 후 물러서다 주저앉음) 시트 제작.
- 정렬: `tools/make_sheet.py` — 배경 플러드필 키잉, **밀폐된 팔·무기 틈새 흰 배경 구멍 제거**(`remove_enclosed_background`, 어두운 외곽선에 둘러싸인 대형 순백 영역만 키잉, 흰 복식·이펙트는 보존), 셀 분리, 프레임별 발·하체 중심 앵커, 시트 단일 배율.
- 원본 생성 이미지·정렬 JSON은 `art-src/raiders/`(깃 제외)에 보관.
- 검증: `tests/raider-sprites.test.ts` — 18장 등록·1024×1024 RGBA·16프레임 비어 있지 않음·투명 배경·발 기준선 y≈250·밀폐 흰 구멍 제거·동작별 시트 차이.

## 3. 검증

- `npm test`: **191개 통과** (14개 파일, 기존 177 + 신규 14: `axe-raid.test.ts` 11, `raider-sprites.test.ts` 3)
- `npm run build`: `tsc --noEmit && vite build` 통과
- GitHub Actions `Deploy to GitHub Pages` run `50240016604` **success** (`a083469`)
- 라이브 페이지(<https://wogml3270.github.io/dice-kimochi-rush/>) 브라우저 검증:

| 확인 내용 | 스크린샷 |
| --- | --- |
| 로비 모드 3종(일반·무한·외해 원정) 선택, 게임 시작 버튼 "외해 원정 · 리프" | `docs/images/qa-20261218-axe-raid-lobby-modes.png` |
| 외해 1/6 리프 전투 — 픽셀 스프라이트 생성·돌진 공격·완전 황금갑옷 24시트 오버레이 | `docs/images/qa-20261218-axe-raid-battle-raider0.png` |
| 외해 4/6 녹스 전투 — 4부위 갑옷 장착 상태에서도 황금도끼 미보유 시 아이언 피스트(갑옷과 무기 분리) | `docs/images/qa-20261218-axe-raid-battle-nox-fist.png` |
| 외해 6/6 브라인 전투 — VIP 황금도끼 보유 시 HUD `🪓 황금도끼`·러시 버튼·갑옷 오버레이 | `docs/images/qa-20261218-axe-raid-battle-brine-axe-armor.png` |
| 도감 — 해적 도감 10인(해적단 4 + 외해 선장 6) 전원 픽셀 스프라이트, VIP 아이템 15/15 | `docs/images/qa-20261218-axe-raid-codex.png` |
| 첫 상점 VIP 탭 — 황금도끼 20G 첫 칸 확정 등장·구매(60G→40G, 구매 후 `🪓 황금도끼`) | `docs/images/qa-20261218-axe-raid-shop-golden-axe.png` |
| 외해 6/6 완주 — ALL CLEAR 6/6 "외해 원정 완료!" 승리 카드·황금갑옷 뽑기 | `docs/images/qa-20261218-axe-raid-clear.png` |

- 추가 확인: `?debug=1&mode=raid&stage=2` 버클, `stage=3` 핀, `stage=5` 시로코 진입 정상(각 2/6·3/6·5/6 헤더와 체력 표시).
- 미확인: 실물 모바일 기기 터치 조작, 30fps 실제 기기에서의 체감 프레임(단위 테스트 30/60/120fps 시뮬레이션은 통과).
