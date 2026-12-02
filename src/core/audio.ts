import type { SoundKey } from '../config/sounds';
import type { AssetManifest } from './assets';
import type { Settings } from './settings';

/** Percent to gain. Squared, because loudness is not heard linearly. */
export const toGain = (percent: number): number => (percent / 100) ** 2;

type Volumes = Pick<Settings, 'music' | 'effects'>;

/** Plays effects and one looping music track. Without Web Audio the game is simply silent. */
export class AudioPlayer {
  private readonly context: AudioContext | null;
  private readonly effects: GainNode | null = null;
  private readonly music: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private hidden = false;

  constructor() {
    this.context = typeof AudioContext === 'function' ? new AudioContext() : null;
    if (!this.context) return;
    this.effects = this.addChannel(this.context);
    this.music = this.addChannel(this.context);
  }

  /** Browsers keep sound off until the first touch; iOS may also stop it after a call or an app switch. */
  listen(target: Window): void {
    const wake = (): void => {
      if (!this.hidden && this.context && this.context.state !== 'running') void this.context.resume().catch(() => undefined);
    };
    for (const type of ['pointerdown', 'touchend', 'keydown', 'click']) {
      target.addEventListener(type, wake, { capture: true, passive: true });
    }
    target.document.addEventListener('visibilitychange', () => {
      this.hidden = target.document.hidden;
      if (this.hidden) void this.context?.suspend().catch(() => undefined);
      else wake();
    });
  }

  setVolumes({ music, effects }: Volumes): void {
    if (this.music) this.music.gain.value = toGain(music);
    if (this.effects) this.effects.gain.value = toGain(effects);
  }

  /** Runs beside the game: a missing file costs only its sound. */
  async load({ sounds, music }: AssetManifest, base: string): Promise<void> {
    const { context } = this;
    if (!context) return;
    await Promise.all(
      Object.entries(sounds).map(async ([key, { file }]) => {
        const buffer = await this.fetchBuffer(context, base + file);
        if (buffer) this.buffers.set(key, buffer);
      }),
    );
    const track = await this.fetchBuffer(context, base + music.file);
    if (!track || !this.music) return;
    const source = context.createBufferSource();
    source.buffer = track;
    source.loop = true;
    source.connect(this.music);
    source.start();
  }

  play(key: SoundKey): void {
    const buffer = this.buffers.get(key);
    // While the context sleeps, effects would pile up and burst out on waking.
    if (!buffer || !this.effects || this.context?.state !== 'running') return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.effects);
    source.start();
  }

  private addChannel(context: AudioContext): GainNode {
    const channel = context.createGain();
    channel.connect(context.destination);
    return channel;
  }

  private async fetchBuffer(context: AudioContext, url: string): Promise<AudioBuffer | null> {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      return await context.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn(`Sound not loaded: ${url}`, error);
      return null;
    }
  }
}
