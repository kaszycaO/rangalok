/** Sounds the code plays; the build checks that the asset manifest has them all. */
export const SOUND_KEYS = [
  'jump', 'stomp', 'breath', 'brush', 'garlic', 'onion', 'hurt', 'bite', 'fall',
  'checkpoint', 'portal', 'finish', 'gameOver', 'bat', 'spawn', 'button', 'slam', 'crunch', 'shutter', 'bloom', 'page', 'laugh', 'dash', 'crack', 'splash', 'light',
] as const;

export type SoundKey = (typeof SOUND_KEYS)[number];

/** Loudness of an effect as a part of its file's, for those that stood out too much. */
export const SOUND_VOLUME: Partial<Record<SoundKey, number>> = {
  // Heard at every jump: half as loud (about −6 dB).
  jump: 0.5,
};
