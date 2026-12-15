/** 고정 타임스텝(60Hz) 게임 루프 + 렌더 분리. */
export class GameLoop {
  private raf = 0;
  private last = 0;
  private acc = 0;
  private running = false;
  private readonly stepSize = 1 / 60;

  constructor(
    private readonly step: (dt: number) => void,
    private readonly frame: () => void,
    private readonly maxFrames = 5,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.acc = 0;
    const tick = (now: number) => {
      if (!this.running) return;
      const elapsed = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      this.acc += elapsed;
      let frames = 0;
      while (this.acc >= this.stepSize && frames < this.maxFrames) {
        this.step(this.stepSize);
        this.acc -= this.stepSize;
        frames += 1;
      }
      if (frames === this.maxFrames) this.acc = 0;
      this.frame();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
