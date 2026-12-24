/**
 * Adaptive ink + glass token maths extracted from DSH-Theme-Engine:
 *   client/src/05-ink.js      decideInk / WCAG luminance
 *   client/src/06-guard.js    isBlackSwap black-frame guard
 *   client/src/03-settings.js glassTokens / rgba helpers
 */

// Shared darkness thresholds. 06-guard rejects a frame that drops below
// BLACK_LUM after a bright one; anything above RECOVER_LUM counts as a
// real bright frame. Kept here so the guard and the ink sampler cannot
// drift apart again (they used to disagree about what "black" means).
export const BLACK_LUM = 0.05;
export const RECOVER_LUM = 0.12;

/** sRGB channel → linear light, per WCAG 2.1 relative luminance. */
export function linearize(channel) {
	const c = Math.min(1, Math.max(0, channel));
	return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a raw `r,g,b` triple in 0…255. */
export function relativeLum(r, g, b) {
	return 0.2126 * linearize(r / 255) + 0.7152 * linearize(g / 255) + 0.0722 * linearize(b / 255);
}

/** Inverse of `linearize`, so a required luminance can become an alpha. */
export function encodeLum(lum) {
	const value = Math.min(1, Math.max(0, lum));
	return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

/**
 * Decides the ink colour *and* how dense the frost has to be.
 *
 * Picking black or white by WCAG contrast is not enough on a busy desktop:
 * 5:1 white-on-grey still reads as a smudge when icons sit behind the text.
 * So the column targets 7:1 — if the current frost cannot reach it, the
 * frost is thickened just enough for the chosen ink. The slider keeps the
 * user's own look as a floor; the auto value can only add density.
 */
export function decideInk(contentLum, tint, veil, darkTheme) {
	const blackInk = relativeLum(12, 14, 20);
	const whiteInk = relativeLum(246, 248, 252);
	// Surface colour of the frost itself: white in light mode, near-black
	// in dark mode (matches --dsw-alias-bg-base for each theme).
	const surfaceEnc = darkTheme ? 0.1 : 1;
	const target = 7;
	const alphaFor = (inkLum, wantDarkInk) => {
		// Contrast against the black ink needs a bright backdrop; against the
		// white ink it needs a dark one.
		const needLum = wantDarkInk ? target * (inkLum + 0.05) - 0.05 : (inkLum + 0.05) / target - 0.05;
		const needEnc = encodeLum(needLum);
		if (!Number.isFinite(needEnc)) return 1;
		// Legibility is one-sided: dark ink only improves as the backdrop
		// brightens, light ink only as it darkens. Once the wallpaper already
		// sits on the good side of the requirement no frost is needed — the
		// old interpolation kept thickening in that direction and then clamped
		// to 0.9, which is how a black wallpaper asked for 100% fog.
		if (wantDarkInk ? contentLum >= needEnc : contentLum <= needEnc) return 0;
		const span = surfaceEnc - contentLum;
		if (Math.abs(span) < 0.02) return 0.85;
		// The frost can only push the backdrop towards the surface colour,
		// so an option is feasible only when that surface already lies past
		// the luminance the ink needs. Checking the *sign* of the span was
		// not enough: on a near-black wallpaper in the dark theme the span
		// is positive (0.10 - 0.06), yet black ink needs an encoded 0.62
		// backdrop that the frost can never reach — and the old test let it
		// win with alpha 0.9, i.e. dark text on dark glass.
		if (wantDarkInk ? surfaceEnc < needEnc : surfaceEnc > needEnc) return 1;
		return Math.min(0.9, Math.max(0, (needEnc - contentLum) / span));
	};
	const darkAlpha = alphaFor(blackInk, true);
	const lightAlpha = alphaFor(whiteInk, false);
	const useDark = darkAlpha <= lightAlpha;
	const ink = useDark ? "dark" : "light";
	const alpha = useDark ? darkAlpha : lightAlpha;
	// The tokens derive the column alpha as `(0.02 + 0.45 * veil) *
	// (0.9 + 0.2 * tint)`; invert that so the decision can name a veil.
	const tintLift = 0.9 + 0.2 * tint;
	const floor = darkTheme ? 0.05 : 0.02;
	const neededVeil = Math.min(1, Math.max(0, (alpha / tintLift - floor) / 0.45));
	return { ink, veil: Math.max(veil, neededVeil) };
}

/** Stateful black-frame guard with its own counters. */
export function createBlackWatch() {
	const blackWatch = { accepted: -1, last: -1, skips: 0 };
	function isBlackSwap(sample) {
		const lum = Number(sample?.lum);
		if (!Number.isFinite(lum)) return false;
		blackWatch.last = lum;
		const previous = blackWatch.accepted;
		if (lum < BLACK_LUM && previous > RECOVER_LUM && blackWatch.skips < 2) {
			blackWatch.skips += 1;
			return true;
		}
		blackWatch.skips = 0;
		blackWatch.accepted = lum;
		return false;
	}
	return {
		isBlackSwap,
		reset() {
			blackWatch.accepted = -1;
			blackWatch.last = -1;
			blackWatch.skips = 0;
		}
	};
}

const defaultWatch = createBlackWatch();

/** Process-wide guard used by the renderer. */
export function isBlackSwap(sample) {
	return defaultWatch.isBlackSwap(sample);
}

export function clampAlpha(value) {
	return Math.min(1, Math.max(0, Number(value.toFixed(3))));
}

/**
 * Per-token glass values. `veil` is the frost density (0 = bare glass,
 * 1 = heavy frosting) and is the only knob that raises surface opacity, so
 * the tint slider can never reintroduce the milky fog. 0.13 keeps the 0.11
 * contract (veil drives the frost) but maps the curve so veil = 1 lands on
 * exactly the surface the 0.8 formula produced at tint 1 (0.47 * 1.1 ≈
 * 0.52): the restored slider cannot repaint a look the user just approved.
 *
 * `ink` is the adaptive text colour: "dark" ink on a bright backdrop,
 * "light" ink on a dark one. Both theme modes receive the same colour, so
 * the switch happens live no matter which DSH theme the user picked.
 */
export function hexRgb(hex) {
	const match = /^#([0-9a-f]{6})$/i.exec(String(hex || ""));
	if (!match) return null;
	const value = parseInt(match[1], 16);
	return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function mixRgb(from, to, amount) {
	const t = Math.min(1, Math.max(0, amount));
	return [
		Math.round(from[0] + (to[0] - from[0]) * t),
		Math.round(from[1] + (to[1] - from[1]) * t),
		Math.round(from[2] + (to[2] - from[2]) * t)
	];
}

export function rgbHex(rgb) {
	return "#" + rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("");
}

export function rgba(rgb, alpha) {
	return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${clampAlpha(alpha)})`;
}

/**
 * Per-token glass values. `veil` is the frost density (0 = bare glass,
 * 1 = heavy frosting) and is the only knob that raises surface opacity, so
 * the tint slider can never reintroduce the milky fog. 0.13 keeps the 0.11
 * contract (veil drives the frost) but maps the curve so veil = 1 lands on
 * exactly the surface the 0.8 formula produced at tint 1 (0.47 * 1.1 ≈
 * 0.52): the restored slider cannot repaint a look the user just approved.
 *
 * `ink` is the adaptive text colour: "dark" ink on a bright backdrop,
 * "light" ink on a dark one. Both theme modes receive the same colour, so
 * the switch happens live no matter which DSH theme the user picked.
 *
 * `options.force` pins both theme slots to the palette of one mode (the WE
 * light/dark switch of tasks 12-13). `options.base` tints the glass from a
 * custom colour or the wallpaper's dominant colour (tasks 14-15); the alpha
 * curve is unchanged so the frost slider keeps its meaning.
 */
export function glassTokens(tint, veil, ink, options = {}) {
	const t = Math.min(1, Math.max(0, tint));
	const v = Math.min(1, Math.max(0, veil == null ? DEFAULT_SETTINGS.veil : veil));
	const base = 0.02 + 0.45 * v;
	const lift = 0.02 + 0.05 * v;
	const tintLift = 0.9 + 0.2 * t;
	const force = options.force === "light" || options.force === "dark" ? options.force : "";
	// The frost curve tops out near 0.52 alpha, which is glass enough on a
	// dark picture but washes out on a bright one: white text then sits on a
	// mid-grey pane (~2:1). `density` is a floor on every glass and plate
	// alpha — same dark glass, just enough of it to stay readable — and the
	// caller derives it from the composite that will actually be painted.
	const dens = Math.min(0.85, Math.max(0, Number(options.density) || 0));
	const denser = (value, cap = 0.96) => Math.max(value, Math.min(cap, dens));
	const accent = hexRgb(options.base);
	const lightRgb = accent ? mixRgb(accent, [255, 255, 255], 0.68) : [255, 255, 255];
	const lightLayerRgb = accent ? mixRgb(accent, [252, 253, 255], 0.56) : [252, 253, 255];
	const lightOverlayRgb = accent ? mixRgb(accent, [251, 252, 255], 0.72) : [251, 252, 255];
	const darkRgb = accent ? mixRgb(accent, [9, 11, 16], 0.62) : [9, 11, 16];
	const darkLayerRgb = accent ? mixRgb(accent, [20, 25, 35], 0.55) : [20, 25, 35];
	const darkOverlayRgb = accent ? mixRgb(accent, [18, 22, 31], 0.6) : [18, 22, 31];
	const light = {
		"--dsw-alias-bg-base": rgba(lightRgb, denser(base * tintLift)),
		"--dsw-alias-bg-layer-1": rgba(lightRgb, denser((base + lift) * tintLift)),
		"--dsw-alias-bg-layer-2": rgba(lightLayerRgb, denser((base + lift * 2.4) * tintLift)),
		// The composer, menus and popovers paint with bg-overlay. It used to be
		// pinned at 0.5 white regardless of veil, so at "bare glass" the input
		// box stayed a solid white slab while every other surface dropped to
		// 0.02 — that white slab is what swallowed white placeholder text.
		// Overlay now rides the same frost curve (0.06 → 0.92) so it can only be
		// as dense as the rest of the glass.
		"--dsw-alias-bg-overlay": rgba(lightOverlayRgb, denser(0.06 + 0.86 * v, 0.97)),
		// The shell also paints --dsw-specific-sidebar-fill: in Windows
		// titlebar mode the app frame and its drag strip both use it, so a
		// milky value there washes the entire window — a fog over the
		// wallpaper. Keep the shell token at bare-glass level and give the
		// real sidebar pane its own milky floor (--lg-sidebar-fill). That frost
		// is gone now; the token is kept only for the diagnostic snapshot.
		"--dsw-specific-sidebar-fill": rgba(lightRgb, denser((0.02 + 0.38 * v) * tintLift, 0.9)),
		"--lg-sidebar-fill": rgba(lightRgb, denser((0.12 + 0.5 * v) * tintLift, 0.94)),
		"--dsw-alias-border-l1": "rgba(20,24,32,0.1)",
		"--dsw-alias-border-l2": "rgba(20,24,32,0.16)"
	};
	const dark = {
		"--dsw-alias-bg-base": rgba(darkRgb, denser((base + 0.03) * tintLift)),
		"--dsw-alias-bg-layer-1": rgba(darkRgb, denser((base + lift + 0.03) * tintLift)),
		"--dsw-alias-bg-layer-2": rgba(darkLayerRgb, denser((base + lift * 2.4 + 0.03) * tintLift)),
		"--dsw-alias-bg-overlay": rgba(darkOverlayRgb, denser(0.1 + 0.85 * v, 0.97)),
		"--dsw-specific-sidebar-fill": rgba(darkRgb, denser((0.02 + 0.38 * v + 0.03) * tintLift, 0.9)),
		"--lg-sidebar-fill": rgba(darkRgb, denser((0.16 + 0.5 * v) * tintLift, 0.94)),
		"--dsw-alias-border-l1": "rgba(255,255,255,0.1)",
		"--dsw-alias-border-l2": "rgba(255,255,255,0.16)"
	};
	const out = {};
	const lightMode = force === "dark" ? dark : light;
	const darkMode = force === "light" ? light : dark;
	for (const token of Object.keys(light)) out[token] = { light: lightMode[token], dark: darkMode[token] };
	if (ink === "dark" || ink === "light") {
		const primary = ink === "dark" ? "rgba(12,14,20,0.95)" : "rgba(246,248,252,0.96)";
		const secondary = ink === "dark" ? "rgba(12,14,20,0.68)" : "rgba(246,248,252,0.72)";
		const both = (value) => ({ light: value, dark: value });
		// The app keeps a whole family of text tokens. Overriding only primary
		// and secondary left tertiary/quaternary/caption/dimmed at the app's own
		// theme values — dark grey on the dark glass, i.e. an unreadable queued
		// message, a dashed "pending" line, chips and captions nobody can read.
		// The family moves as one unit, so a new component cannot bring a stray
		// text token back to the wrong polarity.
		const family = ink === "dark"
			? { primary, secondary, tertiary: "rgba(12,14,20,0.62)", quaternary: "rgba(12,14,20,0.48)", caption: "rgba(12,14,20,0.6)", dimmed: "rgba(12,14,20,0.32)", primaryDimmed: "rgba(12,14,20,0.55)", menuIcon: "rgba(12,14,20,0.72)" }
			: { primary, secondary, tertiary: "rgba(246,248,252,0.64)", quaternary: "rgba(246,248,252,0.5)", caption: "rgba(246,248,252,0.6)", dimmed: "rgba(246,248,252,0.34)", primaryDimmed: "rgba(246,248,252,0.52)", menuIcon: "rgba(246,248,252,0.74)" };
		out["--dsw-alias-label-primary"] = both(family.primary);
		out["--dsw-alias-label-secondary"] = both(family.secondary);
		out["--dsw-alias-label-tertiary"] = both(family.tertiary);
		out["--dsw-alias-label-quaternary"] = both(family.quaternary);
		out["--dsw-alias-label-caption"] = both(family.caption);
		out["--dsw-alias-label-dimmed"] = both(family.dimmed);
		out["--dsw-alias-label-primary-dimmed"] = both(family.primaryDimmed);
		out["--dsw-alias-menu-icon"] = both(family.menuIcon);
		// "Inverted" is the text colour for a contrast-filled plate, and those
		// plates follow the ink too (dark plate under light ink), so inverted
		// tracks the primary text instead of staying the app's white.
		out["--dsw-alias-label-primary-inverted"] = both(family.primary);
		out["--dsw-alias-label-primary-foreground"] = both(family.primary);
		// The settings dialog marks its current page with this pill, and it is
		// painted from the app's own light token (#ebeef2) while our text went
		// white — white on near-white. Give the pill the ink's polarity.
		const navActive = ink === "dark" ? "rgba(12,14,20,0.07)" : "rgba(255,255,255,0.16)";
		const navAccent = ink === "dark" ? "rgba(12,14,20,0.06)" : "rgba(255,255,255,0.1)";
		out["--dsw-specific-sidebar-nav-item-active"] = both(navActive);
		out["--dsw-specific-sidebar-nav-item-active-accent"] = both(navAccent);
		// Small chips and tags paint --dsw-alias-fill-tsp-*: light plates in the
		// app's light theme, which vanish or glare against the dark glass.
		const chip = ink === "dark" ? "rgba(12,14,20,0.06)" : "rgba(255,255,255,0.1)";
		out["--dsw-alias-fill-tsp-primary"] = both(chip);
		out["--dsw-alias-fill-tsp-secondary"] = both(chip);
		out["--dsw-alias-fill-tsp-tertiary"] = both(chip);
		// Code blocks and inline code carry their own opaque surface, so they
		// cannot ride the glass: with light ink they need a dark plate. The text
		// on that plate is a fixed grey in 07-styles.js, not label-primary.
		const codePlate = ink === "dark" ? "rgba(12,14,20,0.055)" : "rgba(12,14,20,0.78)";
		const codeBanner = ink === "dark" ? "rgba(12,14,20,0.09)" : "rgba(12,14,20,0.88)";
		const inlinePlate = ink === "dark" ? "rgba(12,14,20,0.07)" : "rgba(12,14,20,0.7)";
		out["--dsw-alias-markdown-code-block"] = { light: codePlate, dark: codePlate };
		out["--dsw-alias-markdown-code-block-banner"] = { light: codeBanner, dark: codeBanner };
		out["--dsw-alias-markdown-inline-code"] = { light: inlinePlate, dark: inlinePlate };
		// Cards, popovers and menus carry their own plate; they are not part
		// of the frost. Pair the plate with the ink so a light plate never
		// wears white text, whichever scheme the app itself is in. Without
		// this, forcing dark glass over a light app left white text on the
		// app's own light cards (user message bubbles, menus, tool cards).
		// A plate over a bright picture needs the same floor as the glass.
		const plateA = (value, cap = 0.95) => Number(denser(value, cap).toFixed(3));
		const plates = ink === "dark"
			? { layer3: `rgba(255,255,255,${plateA(0.72)})`, card: `rgba(255,255,255,${plateA(0.62)})`, hover: `rgba(255,255,255,${plateA(0.74)})`, tile: "rgba(255,255,255,0.5)", menu: `rgba(248,249,250,${plateA(0.94)})`, bar1: "rgba(229,229,229,0.9)", bar2: "rgb(229,229,229)" }
			: { layer3: `rgba(53,54,56,${plateA(0.72)})`, card: `rgba(33,33,35,${plateA(0.62)})`, hover: `rgba(41,41,41,${plateA(0.74)})`, tile: "rgba(255,255,255,0.05)", menu: `rgba(48,49,54,${plateA(0.94)})`, bar1: "rgba(60,60,61,0.9)", bar2: "rgb(84,85,87)" };
		out["--dsw-alias-bg-layer-3"] = { light: plates.layer3, dark: plates.layer3 };
		out["--dsw-alias-card-fill"] = { light: plates.card, dark: plates.card };
		out["--dsw-alias-card-fill-hover"] = { light: plates.hover, dark: plates.hover };
		out["--dsw-alias-card-tile-fill"] = { light: plates.tile, dark: plates.tile };
		out["--dsw-alias-menu-group-header-fill"] = { light: plates.menu, dark: plates.menu };
		out["--dsw-alias-scrollbar-bg-l1"] = { light: plates.bar1, dark: plates.bar1 };
		out["--dsw-alias-scrollbar-bg-l2"] = { light: plates.bar2, dark: plates.bar2 };
		// Menus, the user message bubble and the composer plate are painted
		// from --dsw-specific-* which the app re-declares on body, so they
		// ignored the frost and stayed light while the glass went dark. Same
		// rule as above: the plate follows the ink, not the app theme.
		const surfaces = ink === "dark"
			// Dialogs, popovers and menus carry real prose, so their plate is near opaque:
			// a 0.7 alpha over a busy wallpaper reads as noise whatever the text colour.
			// The frost still shows through the border, the shadow and the blur behind it.
			? { menu: "rgba(252,253,254,0.90)", bubble: "rgba(237,243,254,0.90)", input: "rgba(255,255,255,0.86)", platform: "rgba(245,246,247,0.82)", hover: "rgba(38,49,72,0.06)", tip: "rgba(44,44,46,0.96)", skeleton: "rgba(0,0,0,0.04)" }
			: { menu: "rgba(48,49,54,0.88)", bubble: "rgba(44,44,46,0.88)", input: "rgba(44,44,46,0.86)", platform: "rgba(53,54,56,0.82)", hover: "rgba(255,255,255,0.08)", tip: "rgba(67,69,74,0.96)", skeleton: "rgba(255,255,255,0.08)" };
		out["--dsw-menu-surface-fill"] = { light: surfaces.menu, dark: surfaces.menu };
		out["--dsw-specific-menu"] = { light: surfaces.menu, dark: surfaces.menu };
		out["--dsw-specific-bubble"] = { light: surfaces.bubble, dark: surfaces.bubble };
		out["--dsw-specific-input-major"] = { light: surfaces.input, dark: surfaces.input };
		out["--dsw-alias-bg-module-platform"] = { light: surfaces.platform, dark: surfaces.platform };
		out["--dsw-alias-interactive-bg-hover"] = { light: surfaces.hover, dark: surfaces.hover };
		out["--dsw-alias-tooltip-bg"] = { light: surfaces.tip, dark: surfaces.tip };
		out["--dsw-alias-toast-bg"] = { light: surfaces.tip, dark: surfaces.tip };
		out["--dsw-alias-bg-skeleton"] = { light: surfaces.skeleton, dark: surfaces.skeleton };
		// The app only defines this token inside one decorative stylesheet, so elsewhere
		// `backdrop-filter: var(--dsw-menu-backdrop-filter)` resolved to nothing and the
		// wallpaper stayed razor sharp behind dialog prose. Declared here, every menu
		// and modal frosts instead.
		out["--dsw-menu-backdrop-filter"] = { light: "blur(40px) saturate(1.5)", dark: "blur(40px) saturate(1.5)" };
		out["--dsw-mask-blur"] = { light: "blur(14px)", dark: "blur(14px)" };
﻿// Every remaining plate that the app paints under label-primary text
// and that stayed white while the ink went light: buttons, tags,
// placeholders, document previews, platform modules. One rule, two
// variants, so a new component cannot arrive with a white plate and
// light text on it again.
const flat = ink === "dark"
? { module: "rgba(245,246,247,0.62)", multi: "rgba(245,246,247,0.62)", placeholder: "rgba(12,14,20,0.05)", hoverSolid: "rgba(12,14,20,0.06)", floatHover: "rgba(12,14,20,0.06)", tag: "rgba(12,14,20,0.06)", illus: "rgba(237,240,244,0.7)", preview: "rgba(235,238,242,0.7)", ghost: "rgba(12,14,20,0.08)", dimmed: "rgba(77,107,254,0.35)", elevated: "rgba(255,255,255,0.66)", contrast: "rgba(255,255,255,0.92)", settings: "rgba(255,255,255,0.62)" }
: { module: "rgba(53,54,56,0.62)", multi: "rgba(60,61,63,0.5)", placeholder: "rgba(255,255,255,0.07)", hoverSolid: "rgba(255,255,255,0.10)", floatHover: "rgba(255,255,255,0.10)", tag: "rgba(255,255,255,0.08)", illus: "rgba(46,47,50,0.6)", preview: "rgba(40,41,44,0.7)", ghost: "rgba(255,255,255,0.12)", dimmed: "rgba(77,107,254,0.35)", elevated: "rgba(255,255,255,0.10)", contrast: "rgba(12,14,20,0.7)", settings: "rgba(255,255,255,0.05)" };
const flatList = [
["--dsw-alias-bg-module-platform", flat.module],
["--dsw-alias-bg-multi-select", flat.multi],
["--dsw-alias-markdown-placeholder", flat.placeholder],
["--dsw-alias-interactive-bg-hover-solid", flat.hoverSolid],
["--dsw-alias-button-floating-hover", flat.floatHover],
["--dsw-alias-markdown-tag", flat.tag],
["--dsw-alias-illustration-surface", flat.illus],
["--dsw-alias-bg-document-preview", flat.preview],
["--dsw-alias-button-ghost-active-fill", flat.ghost],
["--dsw-alias-button-primary-dimmed", flat.dimmed],
["--dsw-alias-button-elevated-fill", flat.elevated],
["--dsw-alias-button-contrast-fill", flat.contrast],
["--dsw-alias-settings-card-fill", flat.settings]
];
for (const [name, value] of flatList) out[name] = { light: value, dark: value };
	}
	return out;
}

/** Contrast ratio (WCAG 2.1) between two sRGB 0…255 triples. */
export function contrastRatio(a, b) {
	const la = relativeLum(a[0], a[1], a[2]);
	const lb = relativeLum(b[0], b[1], b[2]);
	const hi = Math.max(la, lb);
	const lo = Math.min(la, lb);
	return (hi + 0.05) / (lo + 0.05);
}

/** Collapse { light, dark } token pairs into the map for one theme. */
export function flattenGlassTokens(tokens, mode = "dark") {
	const out = {};
	for (const [name, pair] of Object.entries(tokens || {})) {
		out[name] = pair && typeof pair === "object" ? (mode === "dark" ? pair.dark : pair.light) : String(pair ?? "");
	}
	return out;
}

/** Write flattened glass tokens onto an element's inline style. */
export function applyGlassTokens(target, tokens, mode = "dark") {
	if (!target || !tokens) return {};
	const flat = flattenGlassTokens(tokens, mode);
	const style = target.style || target;
	for (const [name, value] of Object.entries(flat)) style.setProperty(name, value);
	return flat;
}
