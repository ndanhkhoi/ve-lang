import type { WeatherId } from '../rules/weather';

/** Everything heard: recordings made with earshot, three pieces of background music, and a few notes made on the spot. */

/** Takes of the same sound, so nothing repeats exactly. */
const TAKES = {
  grass: ['step-grass1', 'step-grass2', 'step-grass3', 'step-grass4'], wood: ['step-wood1', 'step-wood2', 'step-wood3'], mud: ['step-mud1', 'step-mud2', 'step-mud3', 'step-mud4'],
  wade: ['wade1', 'wade2', 'wade3'], leaves: ['leaves1', 'leaves2', 'leaves3'], thump: ['thump1', 'thump2', 'thump3'], earth: ['gravel1', 'gravel2', 'gravel3'],
  cut: ['cut1', 'cut2'], coin: ['coin1', 'coin2'], water: ['water'], spray: ['spray'], tap: ['tap'], no: ['no'], eat: ['eat'], plunge: ['plunge'], splash: ['bigsplash'],
  cast: ['cast'], reel: ['reel'], pop: ['pop'], good: ['good'], win: ['win'], rooster: ['rooster'], crack: ['thunder1'], rumble: ['thunder2'], duck: ['duck'], frog: ['frog'],
  bark: ['bark1', 'bark2'], cluck: ['cluck1', 'cluck2'], page: ['page'],
  lane: ['step-lane1', 'step-lane2', 'step-lane3'], creak: ['creak1', 'creak2'], moo: ['moo'], bell: ['bell'], laugh: ['laugh'], plate: ['plate1', 'plate2'], chop: ['chop1', 'chop2'], broom: ['broom'],
} as const;
type Take = keyof typeof TAKES;
const BEDS = ['bed-boat', 'bed-day', 'bed-wind', 'bed-night', 'bed-rain', 'bed-roof', 'bed-lap', 'bed-pond', 'bed-market'] as const;
type Bed = (typeof BEDS)[number];
/** The part of a bed that repeats sits this far from the ends of its file. */
const LEAD = 0.3;
const LOUD = 1.5;
/** How loud the music is under everything else. */
const SOFT = 0.34;
type Track = 'garden' | 'fields' | 'rain';

export type Ground = 'grass' | 'wood' | 'mud' | 'water' | 'lane';

/** Opus is a third smaller. Safari plays it but does not always decode it for mixing, so it gets the MP3 files. */
export const OPUS = new Audio().canPlayType('audio/webm; codecs="opus"') !== '' && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
const address = (name: string) => (OPUS ? `sound-opus/${name}.webm` : `sound/${name}.mp3`);

export class Sound {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private clips = new Map<string, Promise<AudioBuffer | null>>();
  private last = new Map<Take, string>();
  private beds = new Map<Bed, GainNode>();
  private player: HTMLAudioElement | null = null;
  private tune: Track = 'rain';
  private quiet = 0.1;
  private nextCall = 9;
  /** Late afternoon, or the tide coming in: when the coucal calls. */
  evening = false;
  private weather: WeatherId = 'nang';
  private night = 0;
  private roof = false;
  private motor = 0;
  /** How near the water and the market are, from 0 to 1. */
  private shore = 0;
  private market = 0;
  private nextTrade = 2;
  private wide!: AudioNode;

  private band!: GainNode;

  constructor(public muted: boolean, public music: boolean) {}

  /** Browsers only allow sound after the player has touched the page. */
  start(): void {
    if (this.context) return void this.context.resume();
    if (!('AudioContext' in window)) return;
    const context = (this.context = new AudioContext());
    // A soft ceiling: several sounds at once never crackle on a phone speaker.
    const limit = new DynamicsCompressorNode(context, { threshold: -10, ratio: 8, attack: 0.004, release: 0.2 });
    this.out = new GainNode(context, { gain: this.muted ? 0 : LOUD });
    this.out.connect(limit).connect(context.destination);
    // What lies all around reaches the right ear a moment after the left, so it does not sit in the middle of the head.
    const ears = new ChannelMergerNode(context, { numberOfInputs: 2 });
    this.wide = new GainNode(context);
    this.wide.connect(ears, 0, 0);
    this.wide.connect(new DelayNode(context, { delayTime: 0.014 })).connect(ears, 0, 1);
    ears.connect(this.out);
    for (const bed of BEDS) void this.startBed(bed);
    for (const name of Object.values(TAKES).flat()) void this.clip(name);
    this.player = new Audio();
    this.player.addEventListener('ended', () => { this.quiet = 70 + Math.random() * 90; });
    context.createMediaElementSource(this.player).connect((this.band = new GainNode(context, { gain: this.music ? SOFT : 0 }))).connect(this.out);
  }

  /** A sound that can't be fetched or read stays silent; the game goes on. */
  private clip(name: string): Promise<AudioBuffer | null> {
    let clip = this.clips.get(name);
    if (!clip) {
      clip = fetch(address(name)).then((answer) => answer.arrayBuffer()).then((data) => this.context!.decodeAudioData(data)).catch(() => null);
      this.clips.set(name, clip);
    }
    return clip;
  }

  private async startBed(bed: Bed): Promise<void> {
    const gain = new GainNode(this.context!, { gain: 0 });
    this.beds.set(bed, gain);
    const buffer = await this.clip(bed);
    if (!buffer) return;
    const seconds = bed === 'bed-rain' || bed === 'bed-lap' || bed === 'bed-pond' ? 12 : bed === 'bed-boat' ? 6.194 : 20;
    const source = new AudioBufferSourceNode(this.context!, { buffer, loop: true, loopStart: LEAD / 2, loopEnd: LEAD / 2 + seconds });
    source.connect(gain).connect(this.wide);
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
      'bed-day': wet ? 0 : 0.62 * (1 - this.night), 'bed-night': (wet ? 0.15 : 0.75) * this.night, 'bed-wind': 0.14 + 0.4 * wet,
      'bed-rain': wet * (this.roof ? 0.35 : 0.9), 'bed-roof': this.roof ? wet * 0.5 : 0, 'bed-boat': 0,
      'bed-lap': (wet ? 0.1 : 0.34) * this.shore, 'bed-pond': wet * 0.6 * this.shore, 'bed-market': 0.14 * this.market,
    };
    for (const [bed, gain] of this.beds) if (bed !== 'bed-boat') gain.gain.setTargetAtTime(volume[bed], this.context.currentTime, 0.8);
  }

  /** Where the player is: beside the water, among the stalls while they trade. */
  place(shore: number, market: number): void {
    if (Math.abs(shore - this.shore) < 0.06 && Math.abs(market - this.market) < 0.06 && (market > 0) === (this.market > 0)) return;
    Object.assign(this, { shore, market });
    this.mix();
  }

  /** The put-put of a boat going by: `near` from 0 to 1. */
  engine(near: number): void {
    const level = near * near * 0.3;
    if (!this.context || Math.abs(level - this.motor) < 0.01) return;
    this.motor = level;
    this.beds.get('bed-boat')?.gain.setTargetAtTime(level, this.context.currentTime, 0.4);
  }

  setMusic(music: boolean): void {
    this.music = music;
    if (this.context) this.band.gain.setTargetAtTime(music ? SOFT : 0, this.context.currentTime, 0.2);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context) this.out.gain.setTargetAtTime(muted ? 0 : LOUD, this.context.currentTime, 0.05);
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
      this.nextCall = 14 + Math.random() * 26;
      const pan = Math.random() * 1.6 - 0.8;
      if (this.night > 0.5 || this.weather !== 'nang') this.play('frog', 0.12, { pan, rate: 0.9 });
      else if (this.evening) this.coucal(pan);
      else if (Math.random() < 0.3) this.play('rooster', 0.07, { pan });
      else this.dove(pan);
    }
    if (this.market > 0.05 && (this.nextTrade -= delta) < 0) {
      // Trade goes on all around: plates, a chopping board, a bicycle bell, people laughing.
      this.nextTrade = 0.5 + Math.random() * 1.9;
      const pan = Math.random() * 1.6 - 0.8;
      const [take, volume] = ([['plate', 0.34], ['chop', 0.36], ['chop', 0.36], ['plate', 0.28], ['bell', 0.11], ['laugh', 0.16], ['cluck', 0.2], ['coin', 0.12], ['laugh', 0.12]] as const)[Math.floor(Math.random() * 9)];
      this.play(take, volume * this.market, { pan });
      if (take === 'chop') for (const k of [1, 2, 3]) this.play('chop', volume * this.market * 0.9, { pan, delay: k * 0.24 });
    }
    if (!this.player || this.quiet < 0 || (this.quiet -= delta) > 0) return;
    this.quiet = -1;
    this.tune = this.weather === 'mua' || this.weather === 'dong' || this.night > 0.5 ? 'rain' : this.tune === 'garden' ? 'fields' : 'garden';
    void this.playTune(this.tune);
  }

  private async playTune(track: Track): Promise<void> {
    try {
      // Read whole: a service worker answers Safari's requests for parts of a file badly.
      const music = await (await fetch(address(`music-${track}`))).blob();
      if (this.player!.src) URL.revokeObjectURL(this.player!.src);
      this.player!.src = URL.createObjectURL(music);
      await this.player!.play();
    } catch {
      this.quiet = 60;
    }
  }

  step(ground: Ground): void {
    if (ground === 'water') this.play('wade', 0.24);
    else this.play(ground, { grass: 0.24, wood: 0.24, mud: 0.2, lane: 0.16 }[ground]);
  }
  /** A soft hoot from the trees: `notes` are [start, length, pitch, strength]. */
  private hoot(notes: [number, number, number, number][], volume: number, pan: number): void {
    const { context } = this;
    if (!context || this.muted) return;
    const far = new BiquadFilterNode(context, { type: 'lowpass', frequency: 1400 });
    far.connect(new StereoPannerNode(context, { pan })).connect(this.out);
    for (const [start, length, pitch, strength] of notes) {
      const from = context.currentTime + 0.05 + start;
      const gain = new GainNode(context, { gain: 0 });
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(volume * strength, from + length * 0.3);
      gain.gain.linearRampToValueAtTime(0, from + length);
      const tone = new OscillatorNode(context, { type: 'sine', frequency: pitch });
      tone.frequency.setValueAtTime(pitch * 0.95, from);
      tone.frequency.linearRampToValueAtTime(pitch * 1.03, from + length * 0.35);
      tone.frequency.linearRampToValueAtTime(pitch * 0.94, from + length);
      tone.connect(gain).connect(far);
      tone.start(from);
      tone.stop(from + length + 0.02);
    }
  }
  /** Cu gáy: cúc cu, cu cu. */
  private dove(pan: number): void {
    const call = (at: number): [number, number, number, number][] => [[at, 0.2, 560, 0.7], [at + 0.27, 0.42, 620, 1], [at + 0.8, 0.3, 540, 0.8], [at + 1.16, 0.26, 520, 0.6]];
    this.hoot([...call(0), ...call(1.9), ...call(3.8)], 0.05, pan);
  }
  /** Bìm bịp: a run of deep notes that sinks and quickens, then rises a little. */
  private coucal(pan: number): void {
    this.hoot(Array.from({ length: 13 }, (_, i) => [i * 0.25 - i * i * 0.004, 0.15, 400 - 92 * Math.sin((Math.PI * Math.min(i, 11)) / 14), 0.6 + 0.4 * Math.sin((Math.PI * i) / 12)]), 0.085, pan);
  }
  /** The log bridge gives under every step. */
  creak(): void { this.play('creak', 0.34, { rate: 1.15 }); }
  moo(pan: number): void { this.play('moo', 0.34, { rate: 0.74, pan }); }
  /** A tap for every few letters somebody says, each person in their own voice. */
  say(pitch: number): void {
    const { context } = this;
    if (!context || this.muted) return;
    const now = context.currentTime;
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.linearRampToValueAtTime(0.1, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
    const tone = new OscillatorNode(context, { type: 'triangle', frequency: pitch * (0.92 + Math.random() * 0.2) });
    tone.frequency.exponentialRampToValueAtTime(pitch * (0.84 + Math.random() * 0.14), now + 0.1);
    tone.connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: 1500 })).connect(gain).connect(this.out);
    tone.start(now);
    tone.stop(now + 0.13);
  }
  rustle(): void { this.play('leaves', 0.26, { rate: 1.1 }); }
  feed(): void { this.play('earth', 0.3); this.play('earth', 0.25, { delay: 0.18 }); }
  catch(): void { this.play('pop', 0.3); }
  /** The trap is put down, and its door clicks into place. */
  trap(): void { this.play('thump', 0.18, { rate: 1.3 }); this.play('tap', 0.3, { delay: 0.25, rate: 1.4 }); }
  cure(): void { this.play('spray', 0.35); }
  eat(): void { this.play('eat', 0.4); this.play('eat', 0.3, { delay: 0.45 }); }
  thunder(delay: number): void { this.play(delay < 1.2 ? 'crack' : 'rumble', 0.9, { delay }); }
  till(): void { this.play('thump', 0.45, { rate: 0.8 }); this.play('mud', 0.26, { rate: 0.85 }); this.play('earth', 0.2, { delay: 0.05, rate: 0.8 }); }
  plant(): void { this.play('earth', 0.25, { rate: 1.1 }); this.play('leaves', 0.12, { delay: 0.12 }); }
  water(): void { this.play('water', 0.3, { rate: 1.5 }); }
  harvest(): void { this.play('cut', 0.35); this.play('leaves', 0.25, { delay: 0.08 }); this.play('pop', 0.22, { delay: 0.3 }); }
  coin(): void { this.play('coin', 0.26); this.play('coin', 0.2, { delay: 0.11 }); }
  tap(): void { this.play('tap', 0.14); }
  no(): void { this.play('no', 0.3); }
  /** The dog has seen somebody he likes. */
  bark(): void { const pan = Math.random() - 0.5; this.play('bark', 0.09, { rate: 1.05, pan }); this.play('bark', 0.07, { delay: 0.42, rate: 1.05, pan }); }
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
  splash(): void { this.play('splash', 0.2); }
  duck(pan: number, volume: number): void { this.play('duck', 0.34 * volume, { pan }); }
}
