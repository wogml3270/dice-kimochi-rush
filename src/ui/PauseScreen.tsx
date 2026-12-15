interface Props {
  onResume: () => void;
  onRestart: () => void;
}

export function PauseScreen({ onResume, onRestart }: Props) {
  return (
    <div className="overlay">
      <div className="panel" style={{ maxWidth: 420 }}>
        <div className="panel__kicker">PAUSED</div>
        <h1 className="panel__title">잠시 접대 중단</h1>
        <p className="panel__tagline">숨을 고르고 다시 들어오세요.</p>
        <button className="cta" type="button" onClick={onResume}>
          계속하기
        </button>
        <button className="ghost" type="button" onClick={onRestart}>
          처음부터
        </button>
      </div>
    </div>
  );
}
