/** Small sounds made on the spot, so there is nothing to download: wind, water, birds and work. */
export class Sound {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private nextBird = 2;
  private rain: GainNode | null = null;
  private raining = false;

  constructor(public muted: boolean) {}

  /** Browsers only allow sound after the player has touched the page. */
  start(): void {
    if (this.context) return void this.context.resume();
    if (!('AudioContext' in window)) return;
    const context = (this.context = new AudioContext());
    this.out = new GainNode(context, { gain: this.muted ? 0 : 0.7 });
    this.out.connect(context.destination);
    this.noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const data = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = last * 0.96 + (Math.random() * 2 - 1) * 0.28;
      // Fade the ends into each other, so the loop has no click.
      data[i] = last * Math.min(1, i / 4000, (data.length - i) / 4000);
    }
    this.bed(480, 0.05, 0.13);
    this.bed(1500, 0.016, 0.31);
    this.rain = this.bed(5200, 0, 0.17);
    this.setRain(this.raining);
  }

  setRain(on: boolean): void {
    this.raining = on;
    if (this.context) this.rain?.gain.setTargetAtTime(on ? 0.16 : 0, this.context.currentTime, 0.4);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context) this.out.gain.setTargetAtTime(muted ? 0 : 0.7, this.context.currentTime, 0.05);
  }

  /** Stops the sound while the page is hidden. */
  sleep(hidden: boolean): void {
    if (hidden) void this.context?.suspend();
    else void this.context?.resume();
  }

  private bed(frequency: number, volume: number, sway: number): GainNode {
    const context = this.context!;
    const source = new AudioBufferSourceNode(context, { buffer: this.noise, loop: true, playbackRate: 0.8 + sway });
    const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency });
    const gain = new GainNode(context, { gain: volume });
    const wave = new OscillatorNode(context, { frequency: sway });
    const depth = new GainNode(context, { gain: volume * 0.5 });
    wave.connect(depth).connect(gain.gain);
    source.connect(filter).connect(gain).connect(this.out);
    source.start();
    wave.start();
    return gain;
  }

  private burst(type: BiquadFilterType, frequency: number, volume: number, seconds: number, delay = 0): void {
    if (!this.context) return;
    const at = this.context.currentTime + delay;
    const source = new AudioBufferSourceNode(this.context, { buffer: this.noise, playbackRate: 1.5 });
    const filter = new BiquadFilterNode(this.context, { type, frequency, Q: 0.8 });
    const gain = new GainNode(this.context, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(gain).connect(this.out);
    source.start(at, Math.random() * 2, seconds + 0.05);
  }

  private tone(from: number, to: number, volume: number, seconds: number, delay = 0, type: OscillatorType = 'sine'): void {
    if (!this.context) return;
    const at = this.context.currentTime + delay;
    const wave = new OscillatorNode(this.context, { type });
    wave.frequency.setValueAtTime(from, at);
    wave.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const gain = new GainNode(this.context, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + Math.min(0.02, seconds / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    wave.connect(gain).connect(this.out);
    wave.start(at);
    wave.stop(at + seconds + 0.02);
  }

  update(delta: number): void {
    if (!this.context || this.muted || this.raining || (this.nextBird -= delta) > 0) return;
    this.nextBird = 2.5 + Math.random() * 6;
    const pitch = 1900 + Math.random() * 1500;
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < notes; i++) this.tone(pitch * (1 + Math.random() * 0.15), pitch * 0.82, 0.018, 0.09, i * 0.13);
  }

  feed(): void { this.plant(); }
  catch(): void { this.burst('bandpass', 900, 0.25, 0.08); this.tone(300, 220, 0.06, 0.1, 0.05); }
  cure(): void { for (let i = 0; i < 3; i++) this.burst('highpass', 3200, 0.22, 0.2, i * 0.24); }
  eat(): void { for (let i = 0; i < 3; i++) this.burst('bandpass', 1100, 0.2, 0.07, i * 0.16); }
  thunder(delay: number): void { this.burst('lowpass', 130, 2.2, 1.8, delay); this.burst('lowpass', 70, 2.4, 2, delay + 0.35); }
  step(): void { this.burst('bandpass', 420 + Math.random() * 180, 0.1, 0.09); }
  till(): void { this.burst('lowpass', 320, 0.9, 0.22); this.burst('bandpass', 1400, 0.2, 0.12); }
  plant(): void { this.burst('bandpass', 1800, 0.16, 0.12); this.burst('bandpass', 1500, 0.14, 0.1, 0.14); }
  water(): void { for (let i = 0; i < 9; i++) this.burst('bandpass', 1500 + Math.random() * 1600, 0.2, 0.12, i * 0.06); }
  harvest(): void { this.burst('highpass', 2200, 0.3, 0.16); this.tone(520, 780, 0.07, 0.16, 0.12); }
  coin(): void { this.tone(990, 990, 0.06, 0.12, 0, 'triangle'); this.tone(1320, 1320, 0.07, 0.3, 0.09, 'triangle'); }
  tap(): void { this.tone(430, 380, 0.05, 0.06, 0, 'triangle'); }
  no(): void { this.tone(210, 170, 0.07, 0.16, 0, 'triangle'); }
  morning(): void { [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.05, 0.7, i * 0.17, 'triangle')); }
}
