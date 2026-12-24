/**
 * Constants, defaults and hardware profiles extracted from DSH-Theme-Engine:
 *   client/src/01-bootstrap.js  DPR_CAP / PRESETS / SAFE_FPS / DEFAULT_SETTINGS
 *   client/src/03-settings.js   normalize()
 */

/** One DPR cap for every renderer: above 1.5x the blurred glass cannot show the extra pixels. */
export const DPR_CAP = 1.5;

/** Dynamic-resolution ladder: slow frames walk right, sustained fast frames walk back. */
export const SCALES = [1, 0.8, 0.65, 0.5];

/** Post-process modes accepted by createUpscaler() / renderer.setUpscale(). */
export const UPSCALE_MODES = ["off", "bilinear", "bicubic", "lanczos", "fsr1", "taau", "checker", "neural"];

/** SSAA factors (stored under the legacy `msaa` key): 1x, 2x2, 4x4 box-resolved. */
export const SSAA_LEVELS = [1, 2, 4];

export const FPS_OPTIONS = [24, 30, 40, 48, 60, 90, 120, 144];

/** Wallpaper Engine alignment ids, in the order the shader branches on. */
export const FIT_IDS = ["cover", "contain", "stretch", "pixel"];

export const MODE_IDS = ["auto", "light", "dark", "custom", "intelligent"];
export const MODE_KEYS = ["tint", "veil", "dim", "ink", "customColor", "autoInvert"];
export const MODE_DEFAULTS = Object.freeze({
	tint: 0.55,
	veil: 0.34,
	dim: 0.08,
	ink: "auto",
	customColor: "#8ab4ff",
	autoInvert: true
});

export const DEFAULT_SETTINGS = Object.freeze({
	enabled: true,
	blur: 10,
	saturation: 1.4,
	tint: 0.55,
	veil: 0.34,
	dim: 0.08,
	flow: 0.9,
	fps: 30,
	autoScale: true,
	colorMode: "auto",
	customColor: "#8ab4ff",
	autoInvert: true,
	ink: "auto",
	renderMode: "webgl",
	upscale: "off",
	upscaleScale: 0.65,
	msaa: 1,
	fit: "cover",
	panX: 50,
	panY: 50,
	flipX: false,
	flipY: false,
	preset: "auto"
});

/**
 * Hardware profiles. A preset only writes the knobs that keep the machine
 * alive (engine, frame cap, dynamic resolution) — never the look.
 */
export const PRESETS = Object.freeze({
	// Integrated GPU / unknown: 30 fps, DRS on.
	igpu: Object.freeze({ renderMode: "webgl", fps: 30, autoScale: true }),
	// Entry discrete card: 60 fps, DRS on.
	balanced: Object.freeze({ renderMode: "webgl", fps: 60, autoScale: true }),
	// High-end discrete card: WebGPU, uncapped-ish frame rate, no DRS.
	beast: Object.freeze({ renderMode: "webgpu", fps: 144, autoScale: false })
});

export const SAFE_FPS = Object.freeze({ igpu: 30, unknown: 30, balanced: 60, beast: 144 });
export const PRESET_OF_TIER = Object.freeze({ igpu: "igpu", unknown: "igpu", balanced: "balanced", beast: "beast" });
export const PRESET_IDS = Object.freeze(["auto", "igpu", "balanced", "beast"]);

export function effectivePreset(preset, tier) {
	if (preset && preset !== "auto" && PRESET_IDS.includes(preset)) return preset;
	return PRESET_OF_TIER[tier] || "igpu";
}

/** Power hint for the renderer: high-end presets ask for the dGPU. */
export function preferredPower(preset, tier) {
	return preset === "beast" || tier === "beast" ? "high-performance" : "low-power";
}

/** Cached across calls, matching the plugin's one-shot probe. */
const HW = (globalThis.__lgHardware ??= { probed: false, renderer: "", vendor: "", tier: "unknown", webgpu: false });

export function classifyGpu(raw) {
	const text = String(raw || "");
	// Apple silicon is an integrated GPU sharing the CPU's package and power
	// budget: treat it as the protective profile, never the beast one.
	if (/apple\s*m\d|apple\s*gpu/i.test(text)) return "igpu";
	if (/rtx\s*(40|50)\d{2}|rtx\s*a\d{4}|rx\s*9\d{3}|arc\s*b\d{3}/i.test(text)) return "beast";
	if (/\brtx\b|\bgtx\b|rx\s*[5-7]\d{2}|radeon\s*rx|arc\s*a\d{3}/i.test(text)) return "balanced";
	if (/intel|iris|uhd|\bhd\s*graphics|radeon\s*(graphics|vega)|vega\s*\d|mali|adreno|powervr|swiftshader|llvmpipe|basic\s*render|microsoft\s*basic/i.test(text)) {
		return "igpu";
	}
	return "unknown";
}

/** Reads the GPU renderer string once and classifies it locally. Never uploads anything. */
export function probeHardware() {
	if (HW.probed) return HW;
	HW.probed = true;
	try {
		if (typeof document === "undefined") throw new Error("no document");
		const canvas = document.createElement("canvas");
		canvas.width = 1;
		canvas.height = 1;
		const gl = canvas.getContext("webgl2");
		if (gl) {
			const debug = gl.getExtension("WEBGL_debug_renderer_info");
			HW.renderer = String((debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || "").trim();
			HW.vendor = String((debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)) || "").trim();
			// Free the probe context immediately: leaving it alive costs a GPU context for the session.
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		}
	} catch {
		// A blocked probe only means we stay on the protective profile.
	}
	try {
		HW.webgpu = typeof navigator !== "undefined" && Boolean(navigator.gpu);
	} catch {
		HW.webgpu = false;
	}
	HW.tier = classifyGpu(`${HW.vendor} ${HW.renderer}`);
	return HW;
}

/**
 * Clamp a persisted settings object to the ranges the renderer accepts.
 * Upscaling and SSAA are mutually exclusive: an explicit upscaler choice wins.
 */
export function normalizeSettings(raw) {
	const source = raw && typeof raw === "object" ? raw : {};
	const num = (value, fallback, min, max) => {
		const parsed = typeof value === "number" ? value : Number.parseFloat(value);
		return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
	};
	const pickColor = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
	const upscale = UPSCALE_MODES.includes(source.upscale) ? source.upscale : "off";
	let msaa = SSAA_LEVELS.includes(Number(source.msaa)) ? Number(source.msaa) : 1;
	if (upscale !== "off" && msaa > 1) msaa = 1;
	return {
		enabled: source.enabled !== false,
		blur: Math.round(num(source.blur, DEFAULT_SETTINGS.blur, 0, 48)),
		saturation: num(source.saturation, DEFAULT_SETTINGS.saturation, 1, 2.4),
		tint: num(source.tint, DEFAULT_SETTINGS.tint, 0, 1),
		veil: num(source.veil, DEFAULT_SETTINGS.veil, 0, 1),
		dim: num(source.dim, DEFAULT_SETTINGS.dim, 0, 0.6),
		flow: num(source.flow, DEFAULT_SETTINGS.flow, 0, 1.5),
		fps: Math.round(num(source.fps, DEFAULT_SETTINGS.fps, 0, 240)),
		autoScale: source.autoScale !== false,
		colorMode: ["light", "dark", "custom", "intelligent"].includes(source.colorMode) ? source.colorMode : "auto",
		customColor: pickColor(source.customColor, DEFAULT_SETTINGS.customColor),
		autoInvert: source.autoInvert !== false,
		ink: source.ink === "dark" || source.ink === "light" ? source.ink : "auto",
		renderMode: source.renderMode === "webgpu" ? "webgpu" : "webgl",
		upscale,
		upscaleScale: Math.round(num(source.upscaleScale, DEFAULT_SETTINGS.upscaleScale, 0.25, 1) * 100) / 100,
		msaa,
		fit: FIT_IDS.includes(source.fit) ? source.fit : "cover",
		panX: Math.round(num(source.panX, 50, 0, 100)),
		panY: Math.round(num(source.panY, 50, 0, 100)),
		flipX: source.flipX === true,
		flipY: source.flipY === true,
		preset: PRESET_IDS.includes(source.preset) ? source.preset : "auto"
	};
}
