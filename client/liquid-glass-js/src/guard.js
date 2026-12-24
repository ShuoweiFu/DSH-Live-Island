/**
 * Lifecycle and budget guards extracted from DSH-Theme-Engine client/src/12-apply.js
 * and client/src/06-guard.js.
 *
 * The renderer itself already implements all five protection layers:
 *   L1 lifecycle pause   setPaused("window", hidden)
 *   L2 frame-rate cap    setTargetFps(fps)
 *   L3 dynamic resolution autoScale + SCALES ladder inside the renderer
 *   L4 render on demand   armIdle() when flow <= 0.02, wake() on input
 *   L5 escape hatch       onFault("lost") -> caller swaps to a static scrim
 * attachWindowGuard() wires the DOM events for L1/L4; createBudgetGuard() adds
 * the evidence-based rollback (5 consecutive over-budget seconds -> safe preset).
 */

/**
 * Pause the renderer while the page is hidden or blurred and resume after a
 * 300 ms debounce. Polled as well as event-driven because programmatic window
 * raises do not always emit focus events.
 */
export function attachWindowGuard(renderer, options = {}) {
	if (!renderer) return () => {};
	const onResume = typeof options.onResume === "function" ? options.onResume : null;
	const onVisibility = typeof options.onVisibility === "function" ? options.onVisibility : null;
	let resumeTimer = 0;
	const sync = () => {
		const hidden = document.visibilityState === "hidden" || !document.hasFocus();
		renderer.setPaused?.("window", hidden);
		onVisibility?.(hidden);
		if (!hidden) {
			clearTimeout(resumeTimer);
			resumeTimer = setTimeout(() => onResume?.(), 300);
		}
	};
	document.addEventListener("visibilitychange", sync);
	window.addEventListener("blur", sync);
	window.addEventListener("focus", sync);
	const timer = setInterval(sync, 700);
	// Layer 4: any pointer activity wakes an idle renderer (flow <= 0.02).
	const wake = () => renderer.wake?.();
	window.addEventListener("pointerdown", wake, { passive: true });
	window.addEventListener("wheel", wake, { passive: true });
	window.addEventListener("pointermove", wake, { passive: true });
	sync();
	return () => {
		clearTimeout(resumeTimer);
		clearInterval(timer);
		document.removeEventListener("visibilitychange", sync);
		window.removeEventListener("blur", sync);
		window.removeEventListener("focus", sync);
		window.removeEventListener("pointerdown", wake);
		window.removeEventListener("wheel", wake);
		window.removeEventListener("pointermove", wake);
	};
}

/**
 * Evidence-based rollback: if the user forced a frame rate above the safe
 * ceiling for the detected tier and the measured frame gap stays above the
 * budget (max(30 ms, 1000 / fps * 1.4)) for 5 consecutive seconds, ask the
 * caller to fall back to the safe preset.
 */
export function createBudgetGuard(options = {}) {
	const getRenderer = () => (typeof options.getRenderer === "function" ? options.getRenderer() : options.renderer);
	const getFps = () => (typeof options.getFps === "function" ? options.getFps() : options.fps ?? 30);
	const getTier = () => (typeof options.getTier === "function" ? options.getTier() : options.tier ?? "unknown");
	const safeFps = options.safeFps ?? { igpu: 30, unknown: 30, balanced: 60, beast: 144 };
	const onRollback = typeof options.onRollback === "function" ? options.onRollback : () => {};
	const onNotice = typeof options.onNotice === "function" ? options.onNotice : () => {};
	const intervalMs = Math.max(250, Number(options.intervalMs) || 1000);
	let overBudget = 0;
	const timer = setInterval(() => {
		try {
			const stats = getRenderer()?.stats?.();
			if (!stats || stats.mode !== "running") {
				overBudget = 0;
				return;
			}
			const fps = getFps();
			const tier = getTier();
			const ceiling = safeFps[tier] ?? 30;
			const forced = fps === 0 || fps > ceiling;
			const budget = fps === 0 ? 26 : 1000 / Math.max(1, fps);
			const observed = stats.frameGap || stats.ms || 0;
			if (forced && observed > Math.max(30, budget * 1.4)) overBudget += 1;
			else overBudget = Math.max(0, overBudget - 1);
			if (overBudget >= 5) {
				overBudget = 0;
				const rollback = {
					fps,
					tier,
					observed,
					ceiling,
					preset: options.safePresetForTier ? options.safePresetForTier(tier) : tier === "beast" ? "beast" : tier === "balanced" ? "balanced" : "igpu"
				};
				onRollback(rollback);
				onNotice(rollback);
			}
		} catch {
			/* the guard never throws into the render loop */
		}
	}, intervalMs);
	return () => clearInterval(timer);
}

/**
 * Layer 5 bookkeeping: a lost context swaps to the static scrim; a second loss
 * inside `windowMs` (default 10 minutes) asks the caller to disable the effect.
 * The renderer reports faults through options.onFault("lost" | "restored").
 */
export function createContextGuard(options = {}) {
	const windowMs = Number(options.windowMs) || 10 * 60 * 1000;
	const record = { count: 0, at: 0 };
	return {
		handle(kind) {
			if (kind === "restored") return null;
			const now = Date.now();
			record.count = now - record.at < windowMs ? record.count + 1 : 1;
			record.at = now;
			if (record.count >= 2) {
				options.onDisable?.({ kind, count: record.count });
				return "off";
			}
			options.onStatic?.({ kind, count: record.count });
			return "static";
		},
		reset() {
			record.count = 0;
			record.at = 0;
		},
		get count() {
			return record.count;
		}
	};
}
