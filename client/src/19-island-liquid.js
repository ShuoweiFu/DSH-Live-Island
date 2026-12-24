		// ---------------------------------------------------------------------------
		// 灵动岛液态玻璃材质: 直接用 ShuoweiFu/liquid-glass-js (createLiquidCanvas) 渲染,
		// 软件内与桌面 WebView2 页面共用同一份代码; 画布作为一个不进入 React 树的
		// host 节点, 收起时挂进胶囊按钮、展开时挂进抽屉(向上延伸到顶栏),
		// 岛的 CSS 玻璃背景变为透明, 由液态玻璃画布透出来。
		// ---------------------------------------------------------------------------

		/** 画一张抽象极光壁纸, 作为 liquid-glass-js 液态着色器的贴图源。 */
		function islandLiquidPaint(canvas, theme, material) {
			try {
				const g = canvas.getContext("2d");
				if (!g) return;
				const w = canvas.width;
				const h = canvas.height;
				const dark = theme !== "light";
				g.globalCompositeOperation = "source-over";
				g.globalAlpha = 1;
				g.clearRect(0, 0, w, h);
				const bg = g.createLinearGradient(0, 0, w, h);
				if (dark) {
					bg.addColorStop(0, "#060a17");
					bg.addColorStop(0.5, "#101d3c");
					bg.addColorStop(1, "#1d1033");
				} else {
					bg.addColorStop(0, "#f2f7ff");
					bg.addColorStop(0.5, "#e4eeff");
					bg.addColorStop(1, "#f5e9ff");
				}
				g.fillStyle = bg;
				g.fillRect(0, 0, w, h);
				const accent = /^#[0-9a-f]{6}$/i.test(String((material && material.customColor) || "")) ? material.customColor : "";
				const palette = dark
					? [accent || "#4d6bfe", "#7c5cff", "#00b8d9", "#ff5c9a", "#3ddc97"]
					: [accent || "#4f8dff", "#a56bff", "#22c5f0", "#ff6fae", "#36d39a"];
				const spots = [
					[0.16, 0.26, 0.44],
					[0.84, 0.2, 0.46],
					[0.5, 0.86, 0.52],
					[0.28, 0.74, 0.38],
					[0.72, 0.6, 0.4]
				];
				// 深色底用加色发光; 浅色底加色会直接过曝成白色, 改为正常叠加保留色相
				g.globalCompositeOperation = dark ? "lighter" : "source-over";
				for (let i = 0; i < spots.length; i += 1) {
					const s = spots[i];
					const cx = s[0] * w;
					const cy = s[1] * h;
					const r = s[2] * Math.max(w, h);
					const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
					const col = palette[i % palette.length];
					grad.addColorStop(0, col + (dark ? "cc" : "c8"));
					grad.addColorStop(0.55, col + (dark ? "44" : "4a"));
					grad.addColorStop(1, col + "00");
					g.fillStyle = grad;
					g.fillRect(0, 0, w, h);
				}
				// 斜向高光丝带
				g.globalCompositeOperation = "source-over";
				g.globalAlpha = dark ? 0.2 : 0.4;
				g.strokeStyle = "#ffffff";
				g.lineWidth = 26;
				for (let k = 0; k < 3; k += 1) {
					const off = k * 150 - 60;
					g.beginPath();
					g.moveTo(off, h + 20);
					g.bezierCurveTo(off + 150, h * 0.6, off + 220, h * 0.35, off + 420, -20);
					g.stroke();
				}
				g.globalAlpha = 1;
			} catch (error) {
				/* canvas 2d unavailable: keep a blank texture */
			}
		}

		function islandLiquidMaterialValues(settings) {
			const raw = (settings && settings.islandMaterial) || {};
			const num = (value, fallback, min, max) => {
				const n = Number(value);
				return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
			};
			const opacity = num(raw.opacity, 0.66, 0.2, 0.95);
			const brightness = num(raw.brightness, 1.02, 0.75, 1.5);
			const blur = num(raw.blur, 30, 0, 64);
			const saturation = num(raw.saturation, 1.34, 0.6, 2.4);
			const highlight = num(raw.highlight, 0.5, 0, 1);
			return {
				blur: Math.round(Math.min(16, blur * 0.45)),
				flow: 0.45 + highlight * 1.1,
				sat: saturation,
				dim: Math.max(0, Math.min(0.6, (1 - opacity) * 0.8 + (brightness < 1 ? (1 - brightness) * 0.6 : 0)))
			};
		}

		function IslandLiquidBackdrop(props) {
			const { expanded, panelMounted, settings, theme } = props;
			const hostRef = useRef(null);
			const stateRef = useRef({ renderer: null, source: null, ready: false, disposed: false, timers: [], onVis: null });
			const viewRef = useRef({ settings, theme, expanded, panelMounted });
			viewRef.current.settings = settings;
			viewRef.current.theme = theme;
			viewRef.current.expanded = expanded;
			viewRef.current.panelMounted = panelMounted;

			const paintSource = () => {
				const st = stateRef.current;
				if (!st.source) return;
				const view = viewRef.current;
				islandLiquidPaint(st.source, view.theme, (view.settings && view.settings.islandMaterial) || {});
			};
			const applyParams = () => {
				const st = stateRef.current;
				if (!st.renderer) return;
				try {
					st.renderer.setParams(islandLiquidMaterialValues(viewRef.current.settings));
				} catch (error) {
					/* params are best-effort */
				}
			};
			const placeHost = () => {
				const host = hostRef.current;
				if (!host) return;
				const root = document.querySelector(".lg-island-root");
				if (!root) return;
				const view = viewRef.current;
				if (view.expanded && view.panelMounted) {
					const inner = root.querySelector(".lg-island-drawer .lg-island-drawer-inner");
					if (inner) {
						host.className = "lg-island-liquid-host lg-island-liquid-host--panel";
						if (host.parentNode !== inner) inner.appendChild(host);
						return;
					}
				}
				if (view.expanded) {
					const bar = root.querySelector(".lg-island-expanded");
					if (bar) {
						host.className = "lg-island-liquid-host lg-island-liquid-host--bar";
						if (host.parentNode !== bar) bar.appendChild(host);
						return;
					}
				}
				if (!view.panelMounted) {
					const pill = root.querySelector(".lg-island-pill.lg-island-compact");
					if (pill) {
						host.className = "lg-island-liquid-host lg-island-liquid-host--pill";
						if (host.parentNode !== pill) pill.appendChild(host);
					}
				}
			};

			// 创建 host 与 liquid-glass-js 渲染器(仅一次)
			useEffect(() => {
				const st = stateRef.current;
				if (st.ready || hostRef.current) return undefined;
				st.disposed = false;
				const host = document.createElement("div");
				host.className = "lg-island-liquid-host lg-island-liquid-host--pill";
				host.setAttribute("aria-hidden", "true");
				hostRef.current = host;
				const source = document.createElement("canvas");
				source.width = 512;
				source.height = 320;
				st.source = source;
				paintSource();
				placeHost();
				const start = () => {
					if (st.disposed) return;
					import("/liquid-glass/island/lgj/index.js")
						.then(async (mod) => {
							if (st.disposed || !mod || typeof mod.createLiquidCanvas !== "function") return;
							const renderer = mod.createLiquidCanvas({ container: host, onLog: () => {} });
							if (!renderer) return;
							st.renderer = renderer;
							try {
								renderer.setUpscale({ mode: "off", msaa: 1 });
							} catch (error) {
								/* older build without upscale */
							}
							try {
								renderer.setTargetFps(30);
							} catch (error) {
								/* optional */
							}
							try {
								await renderer.setWallpaperCanvas(source);
							} catch (error) {
								/* live source unsupported: renderer stays transparent */
							}
							applyParams();
							try {
								renderer.start();
							} catch (error) {
								/* optional */
							}
							st.ready = true;
							// 等第一帧真正画出来再撤掉 CSS 玻璃背景, 避免闪一下透明
							st.timers.push(
								setTimeout(() => {
									if (st.disposed) return;
									const root = document.querySelector(".lg-island-root");
									if (root) root.classList.add("lg-island-liquid-on");
								}, 240)
							);
						})
						.catch((error) => {
							if (typeof console !== "undefined" && console.warn) console.warn("[live-island] liquid-glass-js unavailable", error);
						});
				};
				st.timers.push(setTimeout(start, 0));
				const onVis = () => {
					try {
						if (st.renderer && typeof st.renderer.setPaused === "function") {
							st.renderer.setPaused("hidden", document.visibilityState === "hidden");
						}
					} catch (error) {
						/* optional */
					}
				};
				document.addEventListener("visibilitychange", onVis);
				st.onVis = onVis;
				return () => {
					st.disposed = true;
					st.ready = false;
					document.removeEventListener("visibilitychange", onVis);
					for (const t of st.timers) clearTimeout(t);
					st.timers = [];
					try {
						if (st.renderer && typeof st.renderer.dispose === "function") st.renderer.dispose();
					} catch (error) {
						/* teardown is best-effort */
					}
					st.renderer = null;
					try {
						if (host.parentNode) host.parentNode.removeChild(host);
					} catch (error) {
						/* ignore */
					}
					hostRef.current = null;
					const root = document.querySelector(".lg-island-root");
					if (root) root.classList.remove("lg-island-liquid-on");
				};
			}, []);

			const materialKey = JSON.stringify({ theme, m: (settings && settings.islandMaterial) || {} });
			useEffect(() => {
				paintSource();
				applyParams();
			}, [materialKey]);

			useEffect(() => {
				placeHost();
			}, [expanded, panelMounted]);

			// 液态着色器会读取 canvas 上的指针位置(涟漪); 转发真实指针移动
			useEffect(() => {
				const onMove = (event) => {
					try {
						const st = stateRef.current;
						if (st.renderer && typeof st.renderer.setMouse === "function") st.renderer.setMouse(event.clientX, event.clientY);
					} catch (error) {
						/* optional */
					}
				};
				if (typeof window !== "undefined") window.addEventListener("pointermove", onMove, { passive: true });
				return () => {
					if (typeof window !== "undefined") window.removeEventListener("pointermove", onMove);
				};
			}, []);

			return null;
		}
