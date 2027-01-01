import type { WeatherId } from './farm-state';

/** Everything heard: recordings made with earshot, three pieces of background music, and a few notes made on the spot. */

/** Takes of the same sound, so nothing repeats exactly. */
const TAKES = {
  grass: ['step-grass1', 'step-grass2', 'step-grass3', 'step-grass4'], wood: ['step-wood1', 'step-wood2', 'step-wood3'], mud: ['step-mud1', 'step-mud2', 'step-mud3', 'step-mud4'],
  wade: ['wade1', 'wade2', 'wade3'], leaves: ['leaves1', 'leaves2', 'leaves3'], thump: ['thump1', 'thump2', 'thump3'], earth: ['gravel1', 'gravel2', 'gravel3'],
  cut: ['cut1', 'cut2'], coin: ['coin1', 'coin2'], water: ['water'], spray: ['spray'], tap: ['tap'], no: ['no'], eat: ['eat'], plunge: ['plunge'], splash: ['bigsplash'],
  cast: ['cast'], reel: ['reel'], pop: ['pop'], good: ['good'], win: ['win'], rooster: ['rooster'], crack: ['thunder1'], rumble: ['thunder2'], duck: ['duck'], frog: ['frog'],
  bark: ['bark1', 'bark2'], cluck: ['cluck1', 'cluck2'], page: ['page'],
} as const;
type Take = keyof typeof TAKES;
const BEDS = ['bed-boat', 'bed-day', 'bed-wind', 'bed-night', 'bed-rain', 'bed-roof'] as const;
type Bed = (typeof BEDS)[number];
/** The part of a bed that repeats sits this far from the ends of its file. */
const LEAD = 0.3;
type Track = 'garden' | 'fields' | 'rain';

export type Ground = 'grass' | 'wood' | 'mud' | 'water';

export class Sound {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private clips = new Map<string, Promise<AudioBuffer | null>>();
  private last = new Map<Take, string>();
  private beds = new Map<Bed, GainNode>();
  private player: HTMLAudioElement | null = null;
  private tune: Track = 'rain';
  private quiet = 2;
  private nextCall = 20;
  private weather: WeatherId = 'nang';
  private night = 0;
  private roof = false;
  private motor = 0;

  constructor(public muted: boolean) {}

  /** Browsers only allow sound after the player has touched the page. */
  start(): void {
    if (this.context) return void this.context.resume();
    if (!('AudioContext' in window)) return;
    const context = (this.context = new AudioContext());
    // A soft ceiling: several sounds at once never crackle on a phone speaker.
    const limit = new DynamicsCompressorNode(context, { threshold: -10, ratio: 8, attack: 0.004, release: 0.2 });
    this.out = new GainNode(context, { gain: this.muted ? 0 : 0.8 });
    this.out.connect(limit).connect(context.destination);
    for (const bed of BEDS) void this.startBed(bed);
    for (const name of Object.values(TAKES).flat()) void this.clip(name);
    this.player = new Audio();
    this.player.addEventListener('ended', () => { this.quiet = 70 + Math.random() * 90; });
    context.createMediaElementSource(this.player).connect(new GainNode(context, { gain: 0.34 })).connect(this.out);
  }

  /** A sound that can't be fetched or read stays silent; the game goes on. */
  private clip(name: string): Promise<AudioBuffer | null> {
    let clip = this.clips.get(name);
    if (!clip) {
      clip = fetch(`sound/${name}.mp3`).then((answer) => answer.arrayBuffer()).then((data) => this.context!.decodeAudioData(data)).catch(() => null);
      this.clips.set(name, clip);
    }
    return clip;
  }

  private async startBed(bed: Bed): Promise<void> {
    const gain = new GainNode(this.context!, { gain: 0 });
    this.beds.set(bed, gain);
    const buffer = await this.clip(bed);
    if (!buffer) return;
    const seconds = bed === 'bed-rain' ? 12 : bed === 'bed-boat' ? 6.194 : 20;
    const source = new AudioBufferSourceNode(this.context!, { buffer, loop: true, loopStart: LEAD / 2, loopEnd: LEAD / 2 + seconds });
    source.connect(gain).connect(this.out);
    source.start(0, LEAD / 2 + Math.random() * seconds);
    this.mix();
  }

  /** What the place sounds like now: `night` from 0 to 1, `roof` under the thatch. */
  around(weather: WeatherId, night: number, roof: boolean): void {
    if (weather === this.weather && roof === this.roof && Math.abs(night - this.night) < 0.02) return;
    Object.assign(this, { weather, night, roof });
    this.mix();
  }

  private mix(): void {
    if (!this.context) return;
    const wet = this.weather === 'mua' ? 0.75 : this.weather === 'dong' ? 1 : 0;
    const volume: Record<Bed, number> = {
      'bed-day': wet ? 0 : 0.5 * (1 - this.night), 'bed-night': (wet ? 0.1 : 0.42) * this.night, 'bed-wind': 0.14 + 0.4 * wet,
      'bed-rain': wet * (this.roof ? 0.35 : 0.9), 'bed-roof': this.roof ? wet * 0.5 : 0, 'bed-boat': 0,
    };
    for (const [bed, gain] of this.beds) if (bed !== 'bed-boat') gain.gain.setTargetAtTime(volume[bed], this.context.currentTime, 0.8);
  }

  /** The put-put of a boat going by: `near` from 0 to 1. */
  engine(near: number): void {
    const level = near * near * 0.3;
    if (!this.context || Math.abs(level - this.motor) < 0.01) return;
    this.motor = level;
    this.beds.get('bed-boat')?.gain.setTargetAtTime(level, this.context.currentTime, 0.4);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context) this.out.gain.setTargetAtTime(muted ? 0 : 0.8, this.context.currentTime, 0.05);
  }

  /** Stops the sound while the page is hidden. */
  sleep(hidden: boolean): void {
    if (hidden) { void this.context?.suspend(); this.player?.pause(); return; }
    void this.context?.resume();
    if (this.player?.src && !this.player.ended) void this.player.play().catch(() => undefined);
  }

  private play(take: Take, volume: number, { delay = 0, rate = 1, pan = 0 } = {}): void {
    const { context } = this;
    if (!context || this.muted) return;
    const names = TAKES[take] as readonly string[];
    const fresh = names.filter((name) => names.length === 1 || name !== this.last.get(take));
    const name = fresh[Math.floor(Math.random() * fresh.length)];
    this.last.set(take, name);
    const at = context.currentTime + delay;
    void this.clip(name).then((buffer) => {
      if (!buffer) return;
      const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate * (0.94 + Math.random() * 0.12) });
      source.connect(new GainNode(context, { gain: volume * (0.85 + Math.random() * 0.3) })).connect(new StereoPannerNode(context, { pan })).connect(this.out);
      source.start(Math.max(at, context.currentTime));
    });
  }

  /** Music comes and goes: a piece, then a few minutes of the garden alone. */
  update(delta: number): void {
    if (!this.context || this.muted) return;
    this.nextCall -= delta;
    if (this.nextCall < 0) {
      this.nextCall = 25 + Math.random() * 50;
      const pan = Math.random() * 1.6 - 0.8;
      if (this.night > 0.5 || this.weather !== 'nang') this.play('frog', 0.12, { pan, rate: 0.9 });
      else if (Math.random() < 0.3) this.play('rooster', 0.07, { pan });
    }
    if (!this.player || this.quiet < 0 || (this.quiet -= delta) > 0) return;
    this.quiet = -1;
    this.tune = this.weather === 'mua' || this.weather === 'dong' || this.night > 0.5 ? 'rain' : this.tune === 'garden' ? 'fields' : 'garden';
    void this.playTune(this.tune);
  }

  private async playTune(track: Track): Promise<void> {
    try {
      // Read whole: a service worker answers Safari's requests for parts of a file badly.
      const music = await (await fetch(`sound/music-${track}.mp3`)).blob();
      if (this.player!.src) URL.revokeObjectURL(this.player!.src);
      this.player!.src = URL.createObjectURL(music);
      await this.player!.play();
    } catch {
      this.quiet = 60;
    }
  }

  step(ground: Ground): void {
    if (ground === 'water') this.play('wade', 0.3);
    else this.play(ground, { grass: 0.3, wood: 0.34, mud: 0.22 }[ground]);
  }
  rustle(): void { this.play('leaves', 0.26, { rate: 1.1 }); }
  feed(): void { this.play('earth', 0.3); this.play('earth', 0.25, { delay: 0.18 }); }
  catch(): void { this.play('pop', 0.3); }
  cure(): void { this.play('spray', 0.35); }
  eat(): void { this.play('eat', 0.4); this.play('eat', 0.3, { delay: 0.45 }); }
  thunder(delay: number): void { this.play(delay < 1.2 ? 'crack' : 'rumble', 0.9, { delay }); }
  till(): void { this.play('thump', 0.9, { rate: 0.8 }); this.play('mud', 0.35, { rate: 0.85 }); this.play('earth', 0.3, { delay: 0.05, rate: 0.8 }); }
  plant(): void { this.play('earth', 0.25, { rate: 1.1 }); this.play('leaves', 0.12, { delay: 0.12 }); }
  water(): void { this.play('water', 0.3, { rate: 1.5 }); }
  harvest(): void { this.play('cut', 0.35); this.play('leaves', 0.25, { delay: 0.08 }); this.play('pop', 0.22, { delay: 0.3 }); }
  coin(): void { this.play('coin', 0.4); this.play('coin', 0.3, { delay: 0.11 }); }
  tap(): void { this.play('tap', 0.4); }
  no(): void { this.play('no', 0.3); }
  /** The dog has seen somebody he likes. */
  bark(): void { this.play('bark', 0.3, { rate: 1.05 }); this.play('bark', 0.24, { delay: 0.42, rate: 1.05 }); }
  cluck(pan: number): void { this.play('cluck', 0.2, { pan }); }
  page(): void { this.play('page', 0.35); }
  morning(): void { this.play('rooster', 0.28); }
  good(): void { this.play('good', 0.3); }
  win(): void { this.play('win', 0.4); }
  cast(): void { this.play('cast', 0.3, { delay: 0.45 }); }
  plunge(): void { this.play('plunge', 0.35); }
  nibble(): void { this.play('pop', 0.16, { rate: 0.7 }); }
  bite(): void { this.play('plunge', 0.5, { rate: 0.85 }); this.play('reel', 0.3); }
  reel(): void { this.play('reel', 0.3); }
  splash(): void { this.play('splash', 0.35); }
  duck(pan: number, volume: number): void { this.play('duck', 0.22 * volume, { pan }); }
}
