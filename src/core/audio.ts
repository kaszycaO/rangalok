import { SOUND_VOLUME, type SoundKey } from '../config/sounds';
import type { AssetManifest } from './assets';
import type { Settings } from './settings';

/** Percent to gain. Squared, because loudness is not heard linearly. */
export const toGain = (percent: number): number => (percent / 100) ** 2;

/** Seconds. */
const CROSSFADE = 1;
/** Kept decoded besides the one playing: the menu comes back after every level. */
const KEPT_TRACK = 'menu';

type Volumes = Pick<Settings, 'music' | 'effects'>;

/** Plays effects and one looping music track at a time. Without Web Audio the game is simply silent. */
export class AudioPlayer {
  private readonly context: AudioContext | null;
  private readonly effects: GainNode | null = null;
  private readonly music: GainNode | null = null;
  /** Under the volume of the settings: how loud the game wants the music now, e.g. quieter to the end of a Przerwa. */
  private readonly level: GainNode | null = null;
  private wantedLevel = 1;
  private readonly buffers = new Map<string, AudioBuffer>();
  private hidden = false;
  private muteHidden = true;
  private tracks: AssetManifest['music'] | null = null;
  private base = '';
  /** The first of these the manifest has plays. The menu's track first, so the main one does not start before it. */
  private wanted: readonly string[] = ['menu'];
  private playing: { key: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor() {
    this.context = typeof AudioContext === 'function' ? new AudioContext() : null;
    if (!this.context) return;
    this.effects = this.addChannel(this.context);
    this.level = this.addChannel(this.context);
    this.music = this.context.createGain();
    this.music.connect(this.level);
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
      if (!this.hidden) wake();
      else if (this.muteHidden) void this.context?.suspend().catch(() => undefined);
    });
  }

  /** Wycisz w tle: without it the music goes on in another tab, e.g. while she waits in a Poczekalnia. */
  setMuteHidden(mute: boolean): void {
    this.muteHidden = mute;
  }

  setVolumes({ music, effects }: Volumes): void {
    if (this.music) this.music.gain.value = toGain(music);
    if (this.effects) this.effects.gain.value = toGain(effects);
  }

  /** Runs beside the game: a missing file costs only its sound. */
  async load({ sounds, music }: AssetManifest, base: string): Promise<void> {
    const { context } = this;
    if (!context) return;
    this.tracks = music;
    this.base = base;
    await Promise.all(
      Object.entries(sounds).map(async ([key, { file }]) => {
        const buffer = await this.fetchBuffer(context, base + file);
        if (buffer) this.buffers.set(key, buffer);
      }),
    );
    await this.changeTrack();
  }

  /** 0 to 1, reached in `seconds`; the track goes on underneath, silent at 0. */
  setMusicLevel(level: number, seconds = 0.3): void {
    const { context, level: node } = this;
    if (!context || !node || Math.abs(level - this.wantedLevel) < 0.01) return;
    this.wantedLevel = level;
    const now = context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(level, now + seconds);
  }

  /** The first of `keys` that has a track, e.g. a level's own and then its theme's; without any, the main one. */
  playMusic(...keys: (string | undefined)[]): void {
    this.wanted = keys.filter((key) => key !== undefined);
    void this.changeTrack();
  }

  private wantedKey(tracks: AssetManifest['music']): string {
    return this.wanted.find((key) => tracks[key]) ?? 'main';
  }

  private async changeTrack(): Promise<void> {
    const { context, tracks, music } = this;
    if (!context || !tracks || !music) return;
    const key = this.wantedKey(tracks);
    if (this.playing?.key === key) return;
    const name = `music:${key}`;
    const buffer = this.buffers.get(name) ?? (await this.fetchBuffer(context, this.base + tracks[key]!.file));
    if (!buffer) return;
    this.buffers.set(name, buffer);
    // Something else may be wanted by now, or the same started meanwhile.
    if (key !== this.wantedKey(tracks) || this.playing?.key === key) return;
    const now = context.currentTime;
    if (this.playing) {
      const { source, gain } = this.playing;
      gain.gain.setValueAtTime(1, now);
      gain.gain.linearRampToValueAtTime(0, now + CROSSFADE);
      source.stop(now + CROSSFADE);
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(this.playing ? 0 : 1, now);
    gain.gain.linearRampToValueAtTime(1, now + CROSSFADE);
    gain.connect(music);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    this.playing = { key, source, gain };
    // Decoded, a minute of music takes about 11 MB: kept all, the tracks of a whole game could get the tab closed on a phone.
    // The fading one goes once its source stops.
    for (const name of this.buffers.keys()) {
      if (name.startsWith('music:') && name !== `music:${key}` && name !== `music:${KEPT_TRACK}`) this.buffers.delete(name);
    }
  }

  /** The tracks kept decoded, for tests. */
  get keptTracks(): string[] {
    return [...this.buffers.keys()].filter((name) => name.startsWith('music:')).map((name) => name.slice('music:'.length));
  }

  play(key: SoundKey): void {
    const buffer = this.buffers.get(key);
    // While the context sleeps, effects would pile up and burst out on waking.
    if (!buffer || !this.effects || this.context?.state !== 'running') return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const volume = SOUND_VOLUME[key];
    if (volume === undefined) source.connect(this.effects);
    else {
      const gain = this.context.createGain();
      gain.gain.value = volume;
      source.connect(gain).connect(this.effects);
    }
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
