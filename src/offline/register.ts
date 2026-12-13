/** Keeps the files of the game in the browser, so it also starts without a connection: see sw.js. Without support nothing changes. */
export async function keepForOffline(): Promise<void> {
  try {
    if (!('serviceWorker' in navigator)) return;
    await navigator.serviceWorker.register('sw.js');
    const { active } = await navigator.serviceWorker.ready;
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (!connection?.saveData) active?.postMessage('keep-music');
  } catch {
    // Refused, e.g. in a private window: the game needs a connection to start, as before.
  }
}
