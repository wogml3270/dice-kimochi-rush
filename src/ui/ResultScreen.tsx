import type { HudSnapshot } from '../game/engine';

interface Props {
  snap: HudSnapshot;
  bestScore: number;
  onRestart: () => void;
  onTitle: () => void;
}

export function ResultScreen({ snap, bestScore, onRestart, onTitle }: Props) {
  const win = snap.resultWin;
  return (
    <div className="overlay">
      <div className="panel">
        <div className="panel__kicker">{win ? 'VIP ROOM CLEARED' : 'K.O.'}</div>
        <h1 className="panel__title">{win ? '접대 완료' : '황홀한 KO'}</h1>
        <p className="panel__tagline">
          {win ? '밀짚모자 일당을 전부 데려갔다.' : '“아파… 이건 좀 아프네”'}
        </p>

        <div className="result__stats">
          <div className="stat">
            <div className="stat__label">SCORE</div>
            <div className="stat__value">{snap.score.toLocaleString('ko-KR')}</div>
          </div>
          <div className="stat">
            <div className="stat__label">MAX COMBO</div>
            <div className="stat__value">×{snap.maxCombo}</div>
          </div>
          <div className="stat">
            <div className="stat__label">WAVE</div>
            <div className="stat__value">
              {win ? snap.waveTotal : snap.wave} / {snap.waveTotal}
            </div>
          </div>
        </div>

        <p className="result__quote">
          최고 점수 {Math.max(bestScore, snap.score).toLocaleString('ko-KR')}점
          {snap.score >= bestScore && snap.score > 0 ? ' · 신기록!' : ''}
        </p>

        <button className="cta" type="button" onClick={onRestart}>
          한 판 더
        </button>
        <button className="ghost" type="button" onClick={onTitle}>
          타이틀로
        </button>
      </div>
    </div>
  );
}
