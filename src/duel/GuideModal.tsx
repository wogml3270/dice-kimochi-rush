import { useEffect } from 'react';

/**
 * 단일 [ 가이드 ] 모달.
 * 평소 로비·전투 화면에 흩어져 있던 규칙·단축키·상점·황금갑옷·영구 강화 설명을
 * 전부 이 안에 모았다. ESC 또는 닫기 버튼, 바깥 클릭으로 닫는다.
 */
export default function GuideModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        // 같은 ESC 로 아래 화면(일시정지 토글)까지 닫히지 않게 전파를 끊는다
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div className="du-modal" role="dialog" aria-modal="true" aria-labelledby="du-guide-title" onClick={onClose}>
      <div className="du-modal__box du-guide" onClick={e => e.stopPropagation()}>
        <header className="du-modal__head">
          <div>
            <p className="du-kicker">GRAN TESORO VIP ROOM · GUIDE</p>
            <h2 id="du-guide-title">가이드</h2>
          </div>
          <button type="button" className="du-modal__close" onClick={onClose} aria-label="가이드 닫기">
            ✕
          </button>
        </header>

        <div className="du-modal__scroll">
          <section className="du-guide__sec">
            <h3>🎮 게임 규칙</h3>
            <ul>
              <li>
                <b className="t-pink">맨몸으로 처맞을수록</b> 기모찌가 크게 차오른다. HP가 낮을수록 배수가 오른다.
              </li>
              <li>
                <b className="t-blue">무장색 패기</b>는 생존기 — 맞는 순간 <b>0.2초</b> 안에 누르면 저스트 패기(피해 0), 미리 누르면 피해 25%만 받는다. 대신 기모찌는 거의 차지 않는다.
              </li>
              <li>
                <b className="t-gold">도발</b>은 적의 강공격을 즉시 끌어낸다. 그 강공격을 맨몸으로 맞으면 기모찌 <b>2배</b>.
              </li>
              <li>
                <b className="t-gold">기모찌 100%</b>에서 필살기 발동 — 무대 중앙 버튼 또는 <kbd>E</kbd>.
                <br />· <b>무기 미보유</b>: <b>아이언 피스트 러시</b> — 주먹 연타 + <b>주사위 박치기</b> 피니시.
                <br />· <b>첫 상점 VIP 탭에서 황금도끼 구매 · 20G</b>: <b>황금도끼 러시</b> 해금 — 4.4초 황금도끼 연타 + 마무리 일격.
              </li>
              <li>외해 원정은 신규 선장 6명과 대결하며 완주 보상은 일반 모드와 같다. 황금도끼는 구매 즉시 장착되며 이번 도전 동안 러시 피해가 25% 증가한다.</li>
              <li>일반 모드: 프랑키 → 상디 → 조로 → 루피. 4인을 모두 격파하면 <b>무한 모드</b>가 열리고 <b>🎁 테소로 황금갑옷 뽑기</b>를 한 번 돌릴 수 있다.</li>
            </ul>
          </section>

          <section className="du-guide__sec">
            <h3>⌨️ 조작 · 단축키</h3>
            <table className="du-guide__keys">
              <tbody>
                <tr>
                  <th>패기 (방어)</th>
                  <td>
                    <kbd>SPACE</kbd> <kbd>K</kbd> <kbd>J</kbd> — 누르는 동안 유지
                  </td>
                </tr>
                <tr>
                  <th>도발</th>
                  <td>
                    <kbd>T</kbd> — 강공격 유도 · 쿨다운 3.2초
                  </td>
                </tr>
                <tr>
                  <th>필살기 (기모찌 100%)</th>
                  <td>
                    <kbd>E</kbd> 또는 무대 중앙 버튼
                  </td>
                </tr>
                <tr>
                  <th>러시 연타</th>
                  <td>
                    <kbd>E</kbd> · <kbd>SPACE</kbd> 또는 버튼 연타
                  </td>
                </tr>
                <tr>
                  <th>일시정지</th>
                  <td>
                    <kbd>ESC</kbd>
                  </td>
                </tr>
                <tr>
                  <th>상점 구매 · 리롤</th>
                  <td>
                    <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 구매 · <kbd>R</kbd> 리롤 (VIP 상점 탭)
                  </td>
                </tr>
                <tr>
                  <th>상점 다음 스테이지</th>
                  <td>
                    <kbd>ENTER</kbd>
                  </td>
                </tr>
                <tr>
                  <th>모바일</th>
                  <td>화면 아래 패기·도발 버튼, 무대 중앙 필살기 버튼</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="du-guide__sec">
            <h3>🏪 상점 · 황금갑옷 4부위</h3>
            <ul>
              <li>
                스테이지 클리어마다 <b>그란 테소로 상점</b>이 열린다. 골드(G)는 맨몸 피격·저스트 패기·도발·격파·클리어로 얻는다.
              </li>
              <li>
                <b className="t-gold">👑 황금갑옷 4부위</b>는 일반·외해 클리어 <b>뽑기</b>로 한 부위씩 해금된다. 미보유 부위가 우선이며,
                4부위를 다 모으면 중복 대신 골드 보상을 받는다.
                <br />· 황금 견갑(어깨): 받는 피해 −10% · 도발 쿨타임 −10%
                <br />· 황금 흉갑(몸통): 받는 피해 −15% · 최대 체력 +25
                <br />· 황금 건틀릿(팔): 기모찌 획득 +15% · 러시 피해 +20%
                <br />· 황금 각반(다리): 패기 소모 −15% · 맨몸 피격 골드 +2G
              </li>
              <li>
                해금한 부위는 로비 <b>인벤토리</b>에서 장착·해제한다. 상점에서도 <b className="t-gold">골드로 착용 연동·강화</b>(Lv.1~3, 이번 런 한정)가 가능하다.
              </li>
              <li>
                <b className="t-pink">🎰 VIP 상점</b>: 황금도끼 · 변태 패시브 · 원작 간부 아이템 15종 중 3종이 진열된다. 첫 상점에는 황금도끼가 확정 등장한다. 리롤은 4G부터 2G씩 오른다.
              </li>
              <li>상점 문이 열린 직후 0.9초는 연타 스킵을 막기 위해 입력이 잠긴다.</li>
            </ul>
          </section>

          <section className="du-guide__sec">
            <h3>🏛️ 영구 강화 · 골드(GOLD)</h3>
            <ul>
              <li>
                <b className="t-gold">골드(G)</b>는 런 중 상점 골드와 같은 단위다. 적 격파(+4G) · 스테이지 클리어(+2G) · 런 종료(패배 시 1 + (도달 스테이지 − 1) × 2, 완전 클리어 +10G)마다 쌓인다.
                <br />(예: 1스테이지 패배 1G · 2스테이지 3G · 3스테이지 5G · 4스테이지 7G)
              </li>
              <li>
                <b>영구 강화 6종</b>(각 최대 5레벨): 맷집 단련(시작 최대 체력 +15) · 변태 기질(기모찌 +10%) · 무장색 숙련(패기 회복 +12%) · VIP 시드머니(시작 골드 +8G) · 황금도끼 연마(러시 피해 +10%) · 도박사의 촉(골드 +15%).
              </li>
              <li>
                <b>무료 초기화</b>를 누르면 쓴 골드를 <b>전액 환불</b>하고 모든 강화를 0으로 되돌린다.
              </li>
              <li>상단 헤더의 <b>📖 도감</b>에서 만난·격파한 해적과 모은 아이템, 황금갑옷 4부위를 확인할 수 있다.</li>
            </ul>
          </section>
        </div>

        <footer className="du-modal__foot">
          <button type="button" className="du-primary" onClick={onClose}>
            닫기
          </button>
        </footer>
      </div>
    </div>
  );
}
