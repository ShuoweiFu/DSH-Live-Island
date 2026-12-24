		const React = require("react");
		const { createElement: h, Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } = React;

		// Host routes keep the /liquid-glass prefix so the extracted island talks to
		// the same endpoints the original bundled island used (see host/island.js).
		const API = "/liquid-glass";
		/** Bumped by scripts/build-client.mjs with the wall clock. */
		const CLIENT_BUILD = "v.0.0.0";
		/** Shared with Theme Engine so an existing island configuration keeps working. */
		const STORAGE_KEY = "dsh-liquid-glass.settings.v3";
		/** Selected locale tag; kept in sync by apply() so uiT() has a copy. */
		let activeLang = "zh-CN";

		const ISLAND_SETTINGS_DEFAULTS = Object.freeze({
			module: "glass",
			island: true,
			islandTheme: "auto",
			islandPlugins: {
				perf: false,
				pomodoro: false,
				audio: false,
				checkin: false,
				mindmap: false,
				notify: false,
				ai: false,
				download: false,
				canvas: false,
				upload: false,
				elevate: false,
				fun: false,
				see: false,
				use: false
			},
			islandFocus: { enabled: true, idleMinutes: 15, autoRepeatMinutes: 2, strict: false },
			islandWeatherCity: "杭州",
			islandMaterial: {
				mode: "auto",
				opacity: 0.66,
				blur: 30,
				saturation: 1.34,
				brightness: 1.02,
				highlight: 0.5,
				grain: 0.18,
				customColor: "#4c6fff",
				// 自定义壁纸: 图片本体存在宿主 ~/.dsh/island-background.json,
				// 这里只保存版本与等比裁切几何 (与 Python 版 background_rects 一致).
				background: { present: false, rev: "", name: "", width: 0, height: 0, kind: "image", fit: "cover", dim: 45, zoom: 1, anchorX: 0.5, anchorY: 0.5 }
			},
			islandLayout: { position: "center", size: 1, animation: "full" }
		});

		/**
		 * Normalise the island-owned keys of the shared settings object, keeping
		 * every other key from Theme Engine untouched so both plugins can share
		 * the same storage entry without clobbering each other.
		 */
		function normalizeIslandSettings(source) {
			const s = source && typeof source === "object" ? source : {};
			const d = ISLAND_SETTINGS_DEFAULTS;
			const num = (value, fallback, min, max) => {
				const parsed = typeof value === "number" ? value : Number.parseFloat(value);
				return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
			};
			const material = s.islandMaterial && typeof s.islandMaterial === "object" ? s.islandMaterial : {};
			const layout = s.islandLayout && typeof s.islandLayout === "object" ? s.islandLayout : {};
			const focus = s.islandFocus && typeof s.islandFocus === "object" ? s.islandFocus : {};
			const pluginsRaw = s.islandPlugins && typeof s.islandPlugins === "object" ? s.islandPlugins : {};
			const plugins = {};
			for (const id of Object.keys(d.islandPlugins)) plugins[id] = pluginsRaw[id] === true;
			const bgRaw = material.background && typeof material.background === "object" ? material.background : {};
			const bgRev = typeof bgRaw.rev === "string" ? bgRaw.rev.slice(0, 64) : "";
			const background = {
				present: bgRaw.present === true && Boolean(bgRev),
				rev: bgRev,
				name: typeof bgRaw.name === "string" ? bgRaw.name.slice(0, 160) : "",
				width: Math.round(num(bgRaw.width, 0, 0, 20000)),
				height: Math.round(num(bgRaw.height, 0, 0, 20000)),
				kind: bgRaw.kind === "video" ? "video" : "image",
				fit: bgRaw.fit === "contain" ? "contain" : "cover",
				dim: Math.round(num(bgRaw.dim, 45, 0, 90)),
				zoom: Math.round(num(bgRaw.zoom, 1, 1, 4) * 100) / 100,
				anchorX: num(bgRaw.anchorX, 0.5, 0, 1),
				anchorY: num(bgRaw.anchorY, 0.5, 0, 1)
			};
			return {
				...s,
				module: typeof s.module === "string" ? s.module : d.module,
				island: s.island !== false,
				islandTheme: ["auto", "light", "dark"].includes(s.islandTheme) ? s.islandTheme : "auto",
				islandPlugins: plugins,
				islandFocus: {
					enabled: focus.enabled !== false,
					idleMinutes: Math.round(num(focus.idleMinutes, d.islandFocus.idleMinutes, 1, 180)),
					autoRepeatMinutes: Math.round(num(focus.autoRepeatMinutes, d.islandFocus.autoRepeatMinutes, 0, 10)),
					strict: focus.strict === true
				},
				islandWeatherCity:
					typeof s.islandWeatherCity === "string" && s.islandWeatherCity.trim()
						? s.islandWeatherCity.trim().slice(0, 40)
						: d.islandWeatherCity,
				islandMaterial: {
					mode: ["auto", "liquid", "frost", "glass", "custom"].includes(material.mode) ? material.mode : d.islandMaterial.mode,
					opacity: num(material.opacity, d.islandMaterial.opacity, 0.2, 0.95),
					blur: Math.round(num(material.blur, d.islandMaterial.blur, 0, 64)),
					saturation: num(material.saturation, d.islandMaterial.saturation, 0.6, 2.4),
					brightness: num(material.brightness, d.islandMaterial.brightness, 0.75, 1.5),
					highlight: num(material.highlight, d.islandMaterial.highlight, 0, 1),
					grain: num(material.grain, d.islandMaterial.grain, 0, 0.6),
					customColor: /^#[0-9a-f]{6}$/i.test(String(material.customColor || "")) ? String(material.customColor) : d.islandMaterial.customColor,
					background
				},
				islandLayout: {
					position: ["center", "left", "right"].includes(layout.position) ? layout.position : "center",
					size: Math.round(num(layout.size, 1, 0.85, 1.25) * 100) / 100,
					animation: ["full", "reduced", "off"].includes(layout.animation) ? layout.animation : "full"
				}
			};
		}

		function readIslandSettings() {
			try {
				const raw = localStorage.getItem(STORAGE_KEY);
				const parsed = raw ? JSON.parse(raw) : null;
				return normalizeIslandSettings(parsed || {});
			} catch (error) {
				return normalizeIslandSettings({});
			}
		}

		function persistIslandSettings(value) {
			try {
				localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
			} catch (error) {
				/* private mode */
			}
		}
