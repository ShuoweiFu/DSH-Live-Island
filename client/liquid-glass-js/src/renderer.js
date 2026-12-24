import { createLiquidCanvas } from "./webgl.js";
import { createWebGpuCanvas } from "./webgpu.js";

/**
 * Pick a backend and return a ready renderer.
 *
 * mode "webgl"  (default) -> createLiquidCanvas()
 * mode "webgpu"            -> createWebGpuCanvas(); falls back to WebGL when
 *                             navigator.gpu / adapter / device init fails (the
 *                             same automatic fallback the DSH plugin performs).
 *
 * Both backends expose the same contract: canvas, start, stop, dispose,
 * setParams, setTargetFps, setAutoScale, setUpscale (WebGL only), setPaused,
 * wake, setWallpaper, setWallpaperCanvas, hasTexture, benchmark, stats.
 */
export async function createRenderer(options = {}) {
	const mode = options.mode === "webgpu" ? "webgpu" : "webgl";
	if (mode === "webgpu") {
		const gpu = createWebGpuCanvas(options);
		if (gpu) {
			const ready = gpu.ready ? await gpu.ready : true;
			if (ready && !options.signal?.aborted) return gpu;
			gpu.dispose();
			if (!options.fallbackToWebGL) return null;
			options.onLog?.("webgpu unavailable; fell back to WebGL");
		}
	}
	return createLiquidCanvas(options);
}
