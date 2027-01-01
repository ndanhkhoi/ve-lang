import { registerSW } from 'virtual:pwa-register';

const CHECK_EVERY = 15 * 60 * 1000;

/**
 * New versions are not optional: the game looks for one every 15 minutes, when it comes back to the front and
 * when the network returns. From the moment one starts downloading a sheet covers the game, then the page reloads.
 * Nothing is lost, because the farm is saved after every change; `isBusy` only waits for the work in hand.
 */
export function keepUpdated(isBusy: () => boolean): void {
  const sheet = document.querySelector<HTMLElement>('#update')!;
  const show = (on: boolean) => { sheet.hidden = !on; };
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      const apply = () => {
        if (isBusy()) return void setTimeout(apply, 300);
        show(true);
        setTimeout(() => void update(true), 600);
      };
      apply();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const watch = (worker: ServiceWorker | null) => {
        if (!worker || !navigator.serviceWorker.controller) return;
        show(true);
        // Offline or out of space: let the player carry on with this version.
        worker.addEventListener('statechange', () => worker.state === 'redundant' && show(false));
      };
      watch(registration.installing);
      registration.addEventListener('updatefound', () => watch(registration.installing));
      const check = () => { if (navigator.onLine) registration.update().catch(() => undefined); };
      setInterval(check, CHECK_EVERY);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      addEventListener('online', check);
    },
  });
}
