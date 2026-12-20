import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioPlayer } from '../src/core/audio';
import type { AssetManifest } from '../src/core/assets';

/** Just enough of Web Audio for the player to run. */
class FakeContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  createGain() {
    return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }, connect: (node: unknown) => node };
  }
  createBufferSource() {
    return { buffer: null, loop: false, connect: (node: unknown) => node, start() {}, stop() {} };
  }
  async decodeAudioData(bytes: ArrayBuffer) {
    return { length: bytes.byteLength };
  }
  async resume() {}
  async suspend() {}
}

afterEach(() => vi.unstubAllGlobals());

describe('AudioPlayer', () => {
  it('keeps decoded only the playing track and the menu one', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response(new ArrayBuffer(8));
    });
    const track = (file: string) => ({ file });
    const manifest = { sounds: {}, music: { main: track('main.wav'), menu: track('menu.wav'), galeria: track('galeria.wav'), przenosiny: track('przenosiny.wav') } } as unknown as AssetManifest;
    const audio = new AudioPlayer();
    await audio.load(manifest, '');
    expect(audio.keptTracks).toEqual(['menu']);
    audio.playMusic('galeria');
    await vi.waitFor(() => expect(audio.keptTracks).toEqual(['menu', 'galeria']));
    audio.playMusic('przenosiny');
    await vi.waitFor(() => expect(audio.keptTracks).toEqual(['menu', 'przenosiny']));
    audio.playMusic('menu');
    await vi.waitFor(() => expect(audio.keptTracks).toEqual(['menu']));
    // The menu's comes from memory; a level's is fetched again.
    audio.playMusic('galeria');
    await vi.waitFor(() => expect(audio.keptTracks).toEqual(['menu', 'galeria']));
    expect(fetched).toEqual(['menu.wav', 'galeria.wav', 'przenosiny.wav', 'galeria.wav']);
  });
});
