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
			const { expanded, panelMounted, settings, theme, material } = props;
			const hostRef = useRef(null);
			const stateRef = useRef({
				renderer: null,
				source: null,
				ready: false,
				liquidOn: false,
				disposed: false,
				timers: [],
				onVis: null,
				img: null,
				video: null,
				bridgeCanvas: null,
				bridgeFrame: null,
				bridgeKind: "",
				bridgeActive: false,
				bridgeReady: false,
				dim: null,
				bgReady: false,
				customActive: false,
				ro: null,
				layoutRaf: 0
			});
			const viewRef = useRef({ settings, theme, expanded, panelMounted, material });
			viewRef.current.settings = settings;
			viewRef.current.theme = theme;
			viewRef.current.expanded = expanded;
			viewRef.current.panelMounted = panelMounted;
			viewRef.current.material = material;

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
			const isCustomActive = () => Boolean(viewRef.current.material && viewRef.current.material.backgroundActive);
			const isCustomVideo = () => {
				const mat = viewRef.current.material;
				return Boolean(mat && mat.background && mat.background.kind === "video");
			};
			// 隐藏功能: 材质选「自定义壁纸」但还没上传文件时, 若完整 DSH-Theme-Engine
			// (含 DSH-Wallpaper-Engine 的 Scene / Web / Video) 在场, 直接镜像它的实时画面.
			const isBridgeWanted = () => {
				const mat = viewRef.current.material;
				return Boolean(mat && mat.mode === "custom" && !(mat.background && mat.background.present));
			};
			const isBridgeActive = () => Boolean(stateRef.current.bridgeActive && isBridgeWanted());
			const syncPause = () => {
				const st = stateRef.current;
				const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
				if (st.renderer && typeof st.renderer.setPaused === "function") {
					try {
						st.renderer.setPaused("custom-bg", isCustomActive() || isBridgeActive());
						st.renderer.setPaused("hidden", hidden);
					} catch (error) {
						/* optional */
					}
				}
				// 动态视频壁纸: 仅在自定义壁纸为视频、页面可见且已就绪时播放, 其余情况暂停省电
				const video = st.video;
				if (video) {
					try {
						if (isCustomActive() && isCustomVideo() && !hidden && st.bgReady && video.src) {
							if (video.paused) {
								const playing = video.play();
								if (playing && typeof playing.catch === "function") playing.catch(() => {});
							}
						} else if (!video.paused) {
							video.pause();
						}
					} catch (error) {
						/* optional */
					}
				}
			};
			const syncLiquidOn = () => {
				const st = stateRef.current;
				if (typeof document === "undefined") return;
				const root = document.querySelector(".lg-island-root");
				if (!root) return;
				const on = Boolean(st.liquidOn || (isCustomActive() && st.bgReady) || (isBridgeActive() && st.bridgeReady));
				if (root.classList) root.classList.toggle("lg-island-liquid-on", on);
			};
			// 自定义壁纸: 把图片/视频按等比缩放 + 裁切中心铺进 host, 并叠一层可按压暗
			const layoutCustom = () => {
				const st = stateRef.current;
				const host = hostRef.current;
				if (isBridgeActive()) return;
				const video = isCustomVideo() ? st.video : null;
				const media = video || st.img;
				if (!host || !media) return;
				const view = viewRef.current;
				const mat = view.material || {};
				const bg = mat.background || {};
				const w = host.clientWidth || host.offsetWidth || 0;
				const h = host.clientHeight || host.offsetHeight || 0;
				if (!w || !h) return;
				const iw = video ? video.videoWidth || Number(bg.width) || 0 : st.img.naturalWidth || Number(bg.width) || 0;
				const ih = video ? video.videoHeight || Number(bg.height) || 0 : st.img.naturalHeight || Number(bg.height) || 0;
				if (!iw || !ih) return;
				const rect = islandWallpaperRects(iw, ih, w, h, bg.fit, bg.anchorX, bg.anchorY, bg.zoom);
				media.style.left = rect.x.toFixed(2) + "px";
				media.style.top = rect.y.toFixed(2) + "px";
				media.style.width = rect.w.toFixed(2) + "px";
				media.style.height = rect.h.toFixed(2) + "px";
				if (st.dim) {
					st.dim.style.left = rect.x.toFixed(2) + "px";
					st.dim.style.top = rect.y.toFixed(2) + "px";
					st.dim.style.width = rect.w.toFixed(2) + "px";
					st.dim.style.height = rect.h.toFixed(2) + "px";
					const alpha = Math.max(0, Math.min(0.9, (Number(bg.dim) || 0) / 100));
					st.dim.style.background = view.theme === "light" ? "rgba(248,250,255," + alpha.toFixed(3) + ")" : "rgba(8,11,18," + alpha.toFixed(3) + ")";
				}
			};
			const scheduleCustomLayout = () => {
				const st = stateRef.current;
				if (typeof requestAnimationFrame !== "function") {
					layoutCustom();
					return;
				}
				if (st.layoutRaf) return;
				st.layoutRaf = requestAnimationFrame(() => {
					st.layoutRaf = 0;
					layoutCustom();
				});
			};
			const placeHost = () => {
				const host = hostRef.current;
				if (!host) return;
				const root = typeof document !== "undefined" ? document.querySelector(".lg-island-root") : null;
				if (!root) return;
				const view = viewRef.current;
				const st = stateRef.current;
				const bridgeOn = isBridgeActive();
				const customOn = isCustomActive() || bridgeOn;
				const custom = customOn ? " lg-island-liquid-host--custom" : "";
				const mediaClass = isCustomActive() && isCustomVideo() ? " lg-island-liquid-host--media-video" : "";
				const bridgeClass = bridgeOn
					? st.bridgeKind === "web"
						? " lg-island-liquid-host--bridge-web"
						: " lg-island-liquid-host--bridge-canvas"
					: "";
				const setPart = (part) => {
					host.className = "lg-island-liquid-host lg-island-liquid-host--" + part + custom + mediaClass + bridgeClass;
				};
				const attach = (parent, part) => {
					setPart(part);
					if (host.parentNode !== parent) parent.appendChild(host);
					layoutCustom();
					scheduleCustomLayout();
				};
				if (view.expanded && view.panelMounted) {
					const inner = root.querySelector(".lg-island-drawer .lg-island-drawer-inner");
					if (inner) {
						attach(inner, "panel");
						return;
					}
				}
				if (view.expanded) {
					const bar = root.querySelector(".lg-island-expanded");
					if (bar) {
						attach(bar, "bar");
						return;
					}
				}
				if (!view.panelMounted) {
					const pill = root.querySelector(".lg-island-pill.lg-island-compact");
					if (pill) attach(pill, "pill");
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
				// 自定义壁纸层: 图片 + 压暗遮罩, 与液态 canvas 共用同一个 host,
				// 由 lg-island-liquid-host--custom 切换显示; canvas 隐藏并暂停渲染.
				const bgImg = document.createElement("img");
				bgImg.className = "lg-island-custom-image";
				bgImg.alt = "";
				bgImg.draggable = false;
				bgImg.decoding = "async";
				bgImg.style.opacity = "0";
				host.appendChild(bgImg);
				// 动态壁纸视频层 (MP4 / WebM): 静音循环自动播放, 与图片层按 kind 切换显示
				const bgVideo = document.createElement("video");
				bgVideo.className = "lg-island-custom-video";
				bgVideo.muted = true;
				bgVideo.defaultMuted = true;
				bgVideo.loop = true;
				bgVideo.autoplay = true;
				bgVideo.playsInline = true;
				bgVideo.setAttribute("muted", "");
				bgVideo.setAttribute("playsinline", "");
				bgVideo.preload = "auto";
				bgVideo.style.opacity = "0";
				host.appendChild(bgVideo);
				// 隐藏桥接: 镜像完整 DSH-Theme-Engine / DSH-Wallpaper-Engine 的实时画面.
				const bridgeCanvas = document.createElement("canvas");
				bridgeCanvas.className = "lg-island-custom-bridge-canvas";
				bridgeCanvas.setAttribute("aria-hidden", "true");
				bridgeCanvas.style.opacity = "0";
				host.appendChild(bridgeCanvas);
				const bgDim = document.createElement("span");
				bgDim.className = "lg-island-custom-dim";
				host.appendChild(bgDim);
				st.img = bgImg;
				st.video = bgVideo;
				st.bridgeCanvas = bridgeCanvas;
				st.dim = bgDim;
				const source = document.createElement("canvas");
				source.width = 512;
				source.height = 320;
				st.source = source;
				paintSource();
				placeHost();
				if (typeof ResizeObserver === "function") {
					const ro = new ResizeObserver(() => scheduleCustomLayout());
					ro.observe(host);
					st.ro = ro;
				}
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
							syncPause();
							// 等第一帧真正画出来再撤掉 CSS 玻璃背景, 避免闪一下透明
							st.timers.push(
								setTimeout(() => {
									if (st.disposed) return;
									st.liquidOn = true;
									syncLiquidOn();
								}, 240)
							);
						})
						.catch((error) => {
							if (typeof console !== "undefined" && console.warn) console.warn("[live-island] liquid-glass-js unavailable", error);
						});
				};
				st.timers.push(setTimeout(start, 0));
				const onVis = () => {
					syncPause();
				};
				document.addEventListener("visibilitychange", onVis);
				st.onVis = onVis;
				return () => {
					st.disposed = true;
					st.ready = false;
					st.liquidOn = false;
					st.bgReady = false;
					document.removeEventListener("visibilitychange", onVis);
					for (const t of st.timers) clearTimeout(t);
					st.timers = [];
					if (st.layoutRaf && typeof cancelAnimationFrame === "function") {
						try {
							cancelAnimationFrame(st.layoutRaf);
						} catch (error) {
							/* ignore */
						}
					}
					st.layoutRaf = 0;
					try {
						if (st.ro) st.ro.disconnect();
					} catch (error) {
						/* ignore */
					}
					st.ro = null;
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
					st.img = null;
					if (st.video) {
						try {
							st.video.pause();
							st.video.removeAttribute("src");
							st.video.load();
						} catch (error) {
							/* ignore */
						}
					}
					st.video = null;
					st.bridgeCanvas = null;
					st.bridgeKind = "";
					st.bridgeActive = false;
					st.bridgeReady = false;
					st.dim = null;
					const root = document.querySelector(".lg-island-root");
					if (root && root.classList) root.classList.remove("lg-island-liquid-on");
				};
			}, []);

			const materialKey = JSON.stringify({ theme, m: (settings && settings.islandMaterial) || {} });
			useEffect(() => {
				paintSource();
				applyParams();
				layoutCustom();
				scheduleCustomLayout();
				syncPause();
				syncLiquidOn();
			}, [materialKey]);

			// 自定义壁纸图片/视频加载: 仅当材质模式为 custom 且存在已上传文件时请求
			// /liquid-glass/island/background/image (软件内走 DSH 路由, 桌面岛走回环).
			const bgMeta = (material && material.background) || {};
			const customBgActive = Boolean(material && material.backgroundActive);
			const customBgRev = customBgActive ? String(bgMeta.rev || "") : "";
			const customBgKind = customBgActive ? (bgMeta.kind === "video" ? "video" : "image") : "";
			useEffect(() => {
				const st = stateRef.current;
				const host = hostRef.current;
				if (!host) return undefined;
				const isVideo = customBgKind === "video";
				st.customActive = customBgActive;
				if (host.classList) {
					host.classList.toggle("lg-island-liquid-host--custom", customBgActive);
					host.classList.toggle("lg-island-liquid-host--media-video", Boolean(customBgActive && isVideo));
				}
				const media = isVideo ? st.video : st.img;
				const other = isVideo ? st.img : st.video;
				if (other) {
					other.style.opacity = "0";
					if (other.tagName === "VIDEO" && !other.paused) {
						try {
							other.pause();
						} catch (error) {
							/* ignore */
						}
					}
				}
				syncPause();
				if (!customBgActive || !media) {
					st.bgReady = false;
					if (media) media.style.opacity = "0";
					syncPause();
					syncLiquidOn();
					return undefined;
				}
				st.bgReady = false;
				media.style.opacity = "0";
				syncLiquidOn();
				const url = islandBackgroundImageUrl(bgMeta);
				let cancelled = false;
				const onReady = () => {
					if (cancelled || st.disposed) return;
					st.bgReady = true;
					media.style.opacity = "1";
					layoutCustom();
					syncLiquidOn();
					syncPause();
				};
				const onError = () => {
					if (cancelled || st.disposed) return;
					st.bgReady = false;
					media.style.opacity = "0";
					syncLiquidOn();
				};
				if (isVideo) {
					const video = media;
					video.muted = true;
					video.loop = true;
					video.playsInline = true;
					const onVideoReady = () => {
						if (cancelled || st.disposed) return;
						if (!video.videoWidth || !video.videoHeight) return;
						onReady();
					};
					video.addEventListener("loadeddata", onVideoReady);
					video.addEventListener("canplay", onVideoReady);
					video.addEventListener("error", onError);
					video.src = url;
					try {
						video.load();
					} catch (error) {
						/* ignore */
					}
					if (video.readyState >= 2 && video.videoWidth > 0) onVideoReady();
					return () => {
						cancelled = true;
						video.removeEventListener("loadeddata", onVideoReady);
						video.removeEventListener("canplay", onVideoReady);
						video.removeEventListener("error", onError);
						try {
							video.pause();
						} catch (error) {
							/* ignore */
						}
					};
				}
				const img = media;
				const onLoad = () => onReady();
				img.addEventListener("load", onLoad);
				img.addEventListener("error", onError);
				img.src = url;
				if (img.complete && img.naturalWidth > 0) onLoad();
				return () => {
					cancelled = true;
					img.removeEventListener("load", onLoad);
					img.removeEventListener("error", onError);
				};
			}, [customBgActive, customBgRev, customBgKind]);

			// 隐藏桥接: 未上传自定义壁纸文件时, 自动镜像完整 DSH-Theme-Engine /
			// DSH-Wallpaper-Engine 的实时壁纸 (Scene / Web / Video / 内置液态玻璃),
			// 不在任何设置里暴露.
			const bridgeWanted = Boolean(material && material.mode === "custom" && !(material.background && material.background.present));
			const bridgeConfigKey = JSON.stringify({
				theme,
				weId: (settings && settings.weId) || "",
				webPath: (settings && settings.webPath) || "",
				wpProps: (settings && settings.wpProps) || {}
			});
			useEffect(() => {
				const st = stateRef.current;
				const host = hostRef.current;
				if (!host) return undefined;
				let stopped = false;
				let raf = 0;
				let pollTimer = 0;
				let lastDraw = 0;
				let webFrame = null;
				let webSrc = "";
				let currentMedia = null;

				const refreshClasses = () => {
					if (!host.classList) return;
					const active = Boolean(st.bridgeActive && isBridgeWanted());
					host.classList.toggle("lg-island-liquid-host--bridge-canvas", active && st.bridgeKind === "canvas");
					host.classList.toggle("lg-island-liquid-host--bridge-web", active && st.bridgeKind === "web");
					host.classList.toggle("lg-island-liquid-host--custom", active || isCustomActive());
				};
				const setDim = (full, alpha) => {
					const dim = st.dim;
					if (!dim) return;
					if (!full) return;
					dim.style.left = "0px";
					dim.style.top = "0px";
					dim.style.width = "100%";
					dim.style.height = "100%";
					dim.style.background =
						(viewRef.current.theme === "light" ? "rgba(248,250,255," : "rgba(8,11,18,") + Number(alpha).toFixed(3) + ")";
				};
				const stopRaf = () => {
					if (raf && typeof cancelAnimationFrame === "function") {
						try {
							cancelAnimationFrame(raf);
						} catch (error) {
							/* ignore */
						}
					}
					raf = 0;
				};
				const teardown = () => {
					stopRaf();
					if (webFrame && webFrame.parentNode) webFrame.parentNode.removeChild(webFrame);
					webFrame = null;
					webSrc = "";
					currentMedia = null;
					if (st.bridgeCanvas) {
						st.bridgeCanvas.style.opacity = "0";
						try {
							const ctx = st.bridgeCanvas.getContext("2d");
							if (ctx) ctx.clearRect(0, 0, st.bridgeCanvas.width, st.bridgeCanvas.height);
						} catch (error) {
							/* ignore */
						}
					}
					st.bridgeActive = false;
					st.bridgeReady = false;
					st.bridgeKind = "";
					if (host.classList) {
						host.classList.remove("lg-island-liquid-host--bridge-canvas", "lg-island-liquid-host--bridge-web");
						host.classList.toggle("lg-island-liquid-host--custom", isCustomActive());
					}
					syncPause();
					syncLiquidOn();
				};
				const postWebProps = () => {
					if (!webFrame || !webFrame.contentWindow) return;
					const s = viewRef.current.settings || {};
					const key = String(s.weId || s.webPath || "");
					const props = (s.wpProps && typeof s.wpProps === "object" && s.wpProps[key]) || {};
					try {
						webFrame.contentWindow.postMessage({ __lg: "props", props }, "*");
					} catch (error) {
						/* cross-origin sandbox */
					}
				};
				const activateWeb = (frameEl) => {
					const src = frameEl && frameEl.getAttribute ? frameEl.getAttribute("src") || "" : "";
					if (!src || src === "about:blank") return false;
					if (webFrame && webSrc !== src) {
						if (webFrame.parentNode) webFrame.parentNode.removeChild(webFrame);
						webFrame = null;
						webSrc = "";
					}
					if (!webFrame) {
						const iframe = document.createElement("iframe");
						iframe.className = "lg-island-custom-bridge-frame";
						iframe.setAttribute("sandbox", "allow-scripts allow-pointer-lock");
						iframe.setAttribute("referrerpolicy", "no-referrer");
						iframe.setAttribute("tabindex", "-1");
						iframe.setAttribute("aria-hidden", "true");
						iframe.addEventListener("load", () => {
							if (stopped) return;
							postWebProps();
							setTimeout(postWebProps, 250);
							setTimeout(postWebProps, 1200);
						});
						host.insertBefore(iframe, st.dim || null);
						webFrame = iframe;
						webSrc = src;
						iframe.src = src;
					}
					st.bridgeKind = "web";
					st.bridgeActive = true;
					st.bridgeReady = true;
					if (st.bridgeCanvas) st.bridgeCanvas.style.opacity = "0";
					refreshClasses();
					setDim(true, 0.22);
					syncPause();
					syncLiquidOn();
					return true;
				};
				const mediaSize = (media) => {
					if (!media) return { w: 0, h: 0 };
					const tag = media.tagName ? media.tagName.toUpperCase() : "";
					if (tag === "VIDEO") return { w: Number(media.videoWidth) || 0, h: Number(media.videoHeight) || 0 };
					if (tag === "IMG") return { w: Number(media.naturalWidth) || 0, h: Number(media.naturalHeight) || 0 };
					return { w: Number(media.width) || 0, h: Number(media.height) || 0 };
				};
				const drawOnce = () => {
					const media = currentMedia;
					const hostEl = hostRef.current;
					const canvas = st.bridgeCanvas;
					if (!media || !hostEl || !canvas) return;
					const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
					const w = Math.max(1, Math.round((hostEl.clientWidth || 0) * dpr));
					const h = Math.max(1, Math.round((hostEl.clientHeight || 0) * dpr));
					const size = mediaSize(media);
					if (!size.w || !size.h || !hostEl.clientWidth || !hostEl.clientHeight) return;
					if (canvas.width !== w || canvas.height !== h) {
						canvas.width = w;
						canvas.height = h;
					}
					const ctx = canvas.getContext("2d");
					if (!ctx) return;
					const rect = islandWallpaperRects(size.w, size.h, w, h, "cover", 0.5, 0.5, 1);
					try {
						ctx.clearRect(0, 0, w, h);
						ctx.drawImage(media, rect.sx, rect.sy, rect.sw, rect.sh, rect.x, rect.y, rect.w, rect.h);
						if (canvas.style.opacity !== "1") canvas.style.opacity = "1";
						if (!st.bridgeActive || st.bridgeKind !== "canvas") {
							st.bridgeKind = "canvas";
							st.bridgeActive = true;
							st.bridgeReady = true;
							refreshClasses();
							syncPause();
						} else if (!st.bridgeReady) {
							st.bridgeReady = true;
						}
						setDim(true, 0.32);
						syncLiquidOn();
					} catch (error) {
						/* tainted / lost source: leave the fallback glass visible */
					}
				};
				const tick = (ts) => {
					if (stopped) return;
					if (!lastDraw || ts - lastDraw >= 28) {
						lastDraw = ts;
						drawOnce();
					}
					raf = requestAnimationFrame(tick);
				};
				const activateMedia = (media) => {
					const size = mediaSize(media);
					if (!size.w || !size.h) return false;
					currentMedia = media;
					st.bridgeKind = "canvas";
					st.bridgeActive = true;
					st.bridgeReady = true;
					if (st.bridgeCanvas) st.bridgeCanvas.style.opacity = "1";
					refreshClasses();
					if (typeof requestAnimationFrame === "function") {
						if (!raf) {
							lastDraw = 0;
							raf = requestAnimationFrame(tick);
						}
					} else {
						drawOnce();
					}
					syncPause();
					syncLiquidOn();
					return true;
				};
				const visibleStyle = (el) => {
					try {
						const cs = getComputedStyle(el);
						return !(cs.display === "none" || cs.visibility === "hidden");
					} catch (error) {
						return true;
					}
				};
				const findSource = () => {
					if (typeof document === "undefined") return null;
					const html = document.documentElement;
					// 1) DSH-Theme-Engine 的 Web 壁纸 iframe
					if (html && html.dataset && html.dataset.lgWeb === "on") {
						const frame = document.querySelector("iframe.lg-web-frame");
						if (frame && !frame.closest(".lg-island-root")) return { kind: "web", frame };
					}
					// 2) DSH-Wallpaper-Engine (elysia) 的壁纸层
					const layers = document.querySelectorAll(".we-layer");
					for (let i = layers.length - 1; i >= 0; i -= 1) {
						const layer = layers[i];
						if (!layer || layer.closest(".lg-island-root") || !visibleStyle(layer)) continue;
						const iframe = layer.querySelector("iframe");
						if (iframe) {
							const src = iframe.getAttribute("src");
							if (src && src !== "about:blank") return { kind: "web", frame: iframe };
						}
						const media = layer.querySelector("video, canvas, img");
						if (media) return { kind: "media", media };
					}
					if (document.body && document.body.hasAttribute && document.body.hasAttribute("data-we-wallpaper")) {
						const candidates = document.querySelectorAll(
							"body > iframe, body > canvas, body > video, [data-we-layer] canvas, [data-we-layer] video, [data-we-layer] img, [data-we-layer] iframe"
						);
						for (let i = candidates.length - 1; i >= 0; i -= 1) {
							const el = candidates[i];
							if (!el || el.closest(".lg-island-root")) continue;
							if (el.classList && el.classList.contains("lg-web-frame")) continue;
							if (!visibleStyle(el)) continue;
							if (el.tagName === "IFRAME") {
								const src = el.getAttribute("src");
								if (src && src !== "about:blank") return { kind: "web", frame: el };
							} else {
								return { kind: "media", media: el };
							}
						}
					}
					// 3) DSH-Theme-Engine 的实时 canvas (内置液态玻璃 / Wallpaper Engine Scene / Video)
					const canvases = document.querySelectorAll("canvas[data-liquid-glass]");
					for (let i = 0; i < canvases.length; i += 1) {
						const canvas = canvases[i];
						if (canvas.closest(".lg-island-root")) continue;
						if (!canvas.width || !canvas.height) continue;
						try {
							const cs = getComputedStyle(canvas);
							if (cs.display === "none" || Number(cs.opacity) < 0.05) continue;
						} catch (error) {
							/* ignore */
						}
						return { kind: "media", media: canvas };
					}
					return null;
				};
				const apply = () => {
					if (stopped) return;
					const found = findSource();
					if (!found) {
						if (st.bridgeActive || currentMedia || webFrame) teardown();
						return;
					}
					if (found.kind === "web") {
						if (currentMedia) {
							currentMedia = null;
							stopRaf();
						}
						if (!activateWeb(found.frame)) {
							if (st.bridgeActive) teardown();
						}
						return;
					}
					if (webFrame) {
						if (webFrame.parentNode) webFrame.parentNode.removeChild(webFrame);
						webFrame = null;
						webSrc = "";
					}
					const changed = currentMedia !== found.media;
					currentMedia = found.media;
					if (changed || !st.bridgeActive) activateMedia(found.media);
				};
				if (bridgeWanted) {
					apply();
					pollTimer = setInterval(apply, 700);
				} else {
					teardown();
				}
				return () => {
					stopped = true;
					if (pollTimer) clearInterval(pollTimer);
					teardown();
				};
			}, [bridgeWanted, bridgeConfigKey]);

			useEffect(() => {
				placeHost();
				scheduleCustomLayout();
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
