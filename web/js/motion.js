// Motion helpers. Motion reports state (a card changing lane, a number moving,
// a poll finishing); with reduced motion everything snaps into place.

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
export const prefersReducedMotion = () => reduced.matches;

export const canViewTransition = () =>
  typeof document.startViewTransition === "function" && !prefersReducedMotion() && !document.hidden;

/** Transitions run one after another, never interrupting one in flight. */
let chain = Promise.resolve();

/**
 * Apply a DOM change as a view transition, so elements carrying a
 * view-transition-name glide to their new place. `kind` names the transition
 * on <html> (data-vt) so CSS can time page swaps and board moves differently.
 * Without View Transitions, `flip` elements are animated FLIP-style instead.
 * Calls queue behind any transition still running, so `update` should read
 * the latest state when it runs rather than capture it when queued.
 */
export function withTransition(kind, update, options = {}) {
  chain = chain.then(() => run(kind, update, options)).catch(() => {});
  return chain;
}

async function run(kind, update, { flip = () => [] }) {
  if (prefersReducedMotion() || document.hidden) {
    update();
    return;
  }
  if (canViewTransition()) {
    const root = document.documentElement;
    root.dataset.vt = kind;
    try {
      const transition = document.startViewTransition(update);
      // A skipped transition rejects these; the update still ran.
      transition.ready.catch(() => {});
      await transition.finished;
    } catch {
      // A skipped transition still applied the update.
    } finally {
      if (root.dataset.vt === kind) delete root.dataset.vt;
    }
    return;
  }
  const before = new Map(flip().map((el) => [el, el.getBoundingClientRect()]));
  update();
  for (const [el, rect] of before) {
    if (!el.isConnected) continue;
    const now = el.getBoundingClientRect();
    const dx = rect.left - now.left;
    const dy = rect.top - now.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
      duration: 460,
      easing: "cubic-bezier(0.22, 1.2, 0.36, 1)",
    });
  }
}

const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

/**
 * Count a number element from its current value to `to`. The element keeps
 * its target in data-value so a refresh mid-count starts from where it is.
 */
export function tween(el, to, format, duration = 600) {
  const target = Number(to) || 0;
  const from = Number(el.dataset.value ?? NaN);
  el.dataset.value = String(target);
  cancelAnimationFrame(Number(el.dataset.raf ?? 0));
  if (!Number.isFinite(from) || from === target || prefersReducedMotion() || document.hidden) {
    el.textContent = format(target);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min((now - start) / duration, 1);
    el.textContent = format(from + (target - from) * easeOutExpo(t));
    if (t < 1) el.dataset.raf = String(requestAnimationFrame(step));
  };
  el.dataset.raf = String(requestAnimationFrame(step));
}

/** Restart a one-shot CSS animation class on an element. */
export function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
