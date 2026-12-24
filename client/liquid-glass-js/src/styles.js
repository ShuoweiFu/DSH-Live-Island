/**
 * CSS layers for the glass pane, extracted from DSH-Theme-Engine client/src/07-styles.js
 * and made framework-neutral. Import the `GLASS_CSS` string into a <style> tag (or your
 * stylesheet) and give your markup these classes / data attributes:
 *
 *   <html data-lg-enabled="on" data-lg-webgl="on" data-lg-mode="light|dark">
 *     <div class="lg-scrim"></div>   flat themed base / static fallback (z -2)
 *     <div class="lg-sheen"></div>   soft moving sheen + depth (z -1)
 *     <div class="lg-bevel"></div>   pointer highlight + inner lens ring (z top)
 *   </html>
 *
 * The renderer's canvas already carries data-liquid-glass="canvas" (or "gpu").
 */
export const GLASS_CSS = String.raw`
:root {
	--lg-dim: 0.08;
	--lg-mx: 50%;
	--lg-my: 30%;
	--lg-fallback: #0b0e14;
	--lg-caret: #4d6bfe;
}

html[data-lg-enabled="on"],
html[data-lg-enabled="on"] body {
	background: transparent !important;
}

/* Startup scrim / fifth-layer static fallback: never a black pane. */
.lg-scrim {
	position: fixed;
	inset: 0;
	z-index: -2;
	pointer-events: none;
	background-color: var(--lg-fallback);
	opacity: calc(1 - var(--lg-dim));
	transition: opacity 240ms ease;
}

html[data-lg-enabled="on"][data-lg-webgl="static"] .lg-scrim {
	opacity: 0.62;
}

/* Soft moving sheen + depth over the wallpaper. */
.lg-sheen {
	position: fixed;
	inset: 0;
	z-index: -1;
	pointer-events: none;
	background:
		radial-gradient(140% 90% at 78% -20%, rgba(255, 255, 255, 0.16), transparent 58%),
		radial-gradient(120% 70% at 12% 110%, rgba(255, 255, 255, 0.07), transparent 55%),
		linear-gradient(160deg, rgba(255, 255, 255, 0.05), transparent 42%, rgba(0, 0, 0, 0.12));
}

html[data-lg-mode="light"] .lg-sheen {
	background:
		radial-gradient(140% 90% at 78% -20%, rgba(255, 255, 255, 0.3), transparent 60%),
		radial-gradient(120% 70% at 12% 110%, rgba(255, 255, 255, 0.18), transparent 55%),
		linear-gradient(160deg, rgba(255, 255, 255, 0.12), transparent 45%, rgba(12, 16, 24, 0.04));
}

/* Edge bevel: reads as a thick pane with an inner lens ring. */
.lg-bevel {
	position: fixed;
	inset: 0;
	z-index: 2147483000;
	pointer-events: none;
	border-radius: 16px;
	background:
		radial-gradient(520px 420px at var(--lg-mx) var(--lg-my), rgba(255, 255, 255, 0.12), transparent 62%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.1), transparent 12%, transparent 88%, rgba(0, 0, 0, 0.08));
	box-shadow:
		inset 0 0 0 1px rgba(255, 255, 255, 0.18),
		inset 0 1px 0 rgba(255, 255, 255, 0.5),
		inset 0 -1px 0 rgba(0, 0, 0, 0.22),
		inset 0 32px 48px -40px rgba(255, 255, 255, 0.28),
		inset 0 -48px 72px -56px rgba(0, 0, 0, 0.28);
}

/* Gate: something opaque sits behind the window, hide every glass layer. */
html[data-lg-suppressed="on"] .lg-scrim,
html[data-lg-suppressed="on"] .lg-sheen,
html[data-lg-suppressed="on"] .lg-bevel,
html[data-lg-suppressed="on"] canvas[data-liquid-glass] {
	display: none !important;
}
`;
