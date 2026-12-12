import { createApp } from 'vue';
import SmokeApp from './SmokeApp.vue';
import './smoke.css';

// Some iOS WebViews ignore the viewport scale limits.
document.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });
document.addEventListener('dblclick', event => {
  if (!event.target.closest('input, textarea, select')) event.preventDefault();
});

createApp(SmokeApp).mount('#smoke-app');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const prepareOffline = async () => {
    await navigator.serviceWorker.register('/smoke/sw.js', { scope: '/smoke/' });
    const registration = await navigator.serviceWorker.ready;
    const assets = [...document.querySelectorAll('script[src],link[href]')].map(element => element.src || element.href);
    assets.push(...performance.getEntriesByType('resource').map(entry => entry.name));
    registration.active?.postMessage({ type: 'smoke-shell', assets });
  };
  if (document.readyState === 'complete') prepareOffline().catch(() => {});
  else addEventListener('load', () => prepareOffline().catch(() => {}), { once: true });
}
