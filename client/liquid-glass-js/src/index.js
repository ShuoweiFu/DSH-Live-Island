/**
 * liquid-glass-js
 *
 * Standalone liquid-glass background library extracted from DSH-Theme-Engine.
 *
 *   import { createLiquidCanvas, glassTokens } from "liquid-glass-js";
 *   const glass = createLiquidCanvas({ container });
 *   await glass.setWallpaper(url);
 *   glass.setParams({ blur: 10, flow: 0.9, saturation: 1.4, dim: 0.08 });
 *   glass.setUpscale({ mode: "fsr1", scale: 0.65, msaa: 1 });
 *   glass.start();
 */
export { createLiquidCanvas } from "./webgl.js";
export { createWebGpuCanvas } from "./webgpu.js";
export { createRenderer } from "./renderer.js";
export { createUpscaler } from "./upscale.js";
export { VERTEX_SHADER, FRAGMENT_SHADER, BLUR_FRAGMENT_SHADER, compileShader } from "./shaders.js";
export {
	measureInk,
	frameFromVideo,
	createLiveWallpaper,
	liveWallpaperFrame,
	setLivePrefs,
	livePrefs
} from "./capture.js";
export {
	BLACK_LUM,
	RECOVER_LUM,
	linearize,
	relativeLum,
	encodeLum,
	decideInk,
	createBlackWatch,
	isBlackSwap,
	clampAlpha,
	hexRgb,
	mixRgb,
	rgbHex,
	rgba,
	glassTokens,
	contrastRatio,
	flattenGlassTokens,
	applyGlassTokens
} from "./ink.js";
export {
	DPR_CAP,
	SCALES,
	UPSCALE_MODES,
	SSAA_LEVELS,
	FPS_OPTIONS,
	FIT_IDS,
	MODE_IDS,
	MODE_KEYS,
	MODE_DEFAULTS,
	DEFAULT_SETTINGS,
	PRESETS,
	SAFE_FPS,
	PRESET_OF_TIER,
	PRESET_IDS,
	effectivePreset,
	preferredPower,
	classifyGpu,
	probeHardware,
	normalizeSettings
} from "./config.js";
export { attachWindowGuard, createBudgetGuard, createContextGuard } from "./guard.js";
export { GLASS_CSS } from "./styles.js";
