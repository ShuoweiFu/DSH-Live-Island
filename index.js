/**
 * DSH Live Island — host half.
 *
 * Extracted from DSH Theme Engine: mounts the Dynamic Island control plane
 * (host/island.js) which folds Session/Agent/Subagent events into a serialisable
 * state document, serves it over HTTP routes under /liquid-glass/island/*, runs
 * the LibreHardwareMonitor sampler, the desktop WebView2 island shell, the
 * canvas drawing window and the /mind /see /use slash commands + desktop tools.
 */
import { mountIsland } from './host/island.js';

export const name = 'live-island';
export const inject = ['webServer'];

export function apply(ctx) {
  const disposers = [];
  disposers.push(mountIsland(ctx));
  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        /* teardown is best-effort */
      }
    }
  });
}
