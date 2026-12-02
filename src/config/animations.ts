/** Animations the code plays; the build checks that the asset manifest has them all. */
export const REQUIRED_ANIMATIONS: Record<string, readonly string[]> = {
  heroine: ['idle', 'run', 'jump', 'fall', 'stomp', 'breath', 'bitten'],
  'heroine-modern': ['idle', 'run', 'breath', 'bitten'],
  vampling: ['walk'],
  vampire: ['idle', 'walk', 'warning', 'bat'],
  vampireMother: ['idle'],
  checkpoint: ['idle', 'reached'],
  breath: ['loop'],
  mark: ['loop'],
  bite: ['snap'],
};
