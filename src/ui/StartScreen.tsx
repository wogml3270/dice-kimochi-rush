import { QUOTES } from '../game/data/quotes';

interface Props {
  isTouch: boolean;
  bestScore: number;
  onStart: () => void;
}

export function StartScreen({ isTouch, bestScore, onStart }: Props) {
  return (
    <div className="overlay">
      <div className="panel">
        <div className="panel__kicker">GRAND TESORO · VIP ROOM</div>
        <h1 className="panel__title">🎲 DICE: 기모찌 러시</h1>
        <p className="panel__tagline">“피하지 마라. 골라서 맞아라.”</p>

        <div className="rules">
          <div className="rule rule--take">
            <span className="rule__tag">맞아라</span>
            <h3>강타는 몸으로</h3>
            <p>금색 예고선의 강타를 맞으면 HP는 깎이지만 기모찌 게이지가 +18% 찬다.</p>
          </div>
          <div className="rule rule--dodge">
            <span className="rule__tag">흘려라</span>
            <h3>짤짤이는 피해라</h3>
            <p>회색 짤짤이에 맞으면 “간지럽잖아!” 와 함께 게이지가 5% 깎인다.</p>
          </div>
          <div className="rule rule--parry">
            <span className="rule__tag">튕겨라</span>
            <h3>붉은 선만 패링</h3>
            <p>즉사 참격은 무장색 패기로만 막는다. 맞으면 HP -40.</p>
          </div>
        </div>

        <div className="keys">
          {isTouch ? (
            <>
              <span>좌측 조이스틱 이동</span>
              <span>패기 · 박치기 · 피버 버튼</span>
            </>
          ) : (
            <>
              <span>
                <kbd>WASD</kbd> 이동
              </span>
              <span>
                <kbd>SPACE</kbd> 무장색 패기
              </span>
              <span>
                <kbd>SHIFT</kbd> 박치기
              </span>
              <span>
                <kbd>E</kbd> 피버
              </span>
            </>
          )}
        </div>

        <p className="result__quote">기모찌 100% → 황금 도끼 피버 · 3웨이브 생존</p>
        {bestScore > 0 ? (
          <p className="result__quote">최고 점수 {bestScore.toLocaleString('ko-KR')}점</p>
        ) : null}

        <button className="cta" onClick={onStart} type="button">
          접대 시작
        </button>
        <p className="result__quote" style={{ opacity: 0.6 }}>
          {QUOTES.fever[0]}
        </p>
      </div>
    </div>
  );
}
