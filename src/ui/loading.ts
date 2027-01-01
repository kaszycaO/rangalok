/** The name of the game and a bar over the page until its first screen: #loading in index.html. */
export function loadingScreen(root: HTMLElement, screen: HTMLElement): { progress(part: number): void; done(): void } {
  const text = root.querySelector('p')!;
  let most = 0;
  const done = (): void => {
    watch.disconnect();
    root.remove();
  };
  // Signing in or the menu, whichever comes first.
  const watch = new MutationObserver(() => {
    if (!screen.hidden) done();
  });
  watch.observe(screen, { attributes: true, attributeFilter: ['hidden'] });
  return {
    progress(part) {
      // Never back, also when more is added to load.
      most = Math.max(most, part);
      root.style.setProperty('--part', String(Math.max(0.04, most)));
      if (most >= 1) text.textContent = 'Jeszcze chwila…';
    },
    done,
  };
}
