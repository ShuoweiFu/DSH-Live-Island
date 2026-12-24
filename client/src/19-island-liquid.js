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
			const syncPause = () => {
				const st = stateRef.current;
				const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
				if (st.renderer && typeof st.renderer.setPaused === "function") {
					try {
						st.renderer.setPaused("custom-bg", isCustomActive());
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
				const on = Boolean(st.liquidOn || (isCustomActive() && st.bgReady));
				if (root.classList) root.classList.toggle("lg-island-liquid-on", on);
			};
			// 自定义壁纸: 把图片/视频按等比缩放 + 裁切中心铺进 host, 并叠一层可按压暗
			const layoutCustom = () => {
				const st = stateRef.current;
				const host = hostRef.current;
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
				const custom = isCustomActive() ? " lg-island-liquid-host--custom" : "";
				const mediaClass = isCustomActive() && isCustomVideo() ? " lg-island-liquid-host--media-video" : "";
				const setPart = (part) => {
					host.className = "lg-island-liquid-host lg-island-liquid-host--" + part + custom + mediaClass;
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
				const bgDim = document.createElement("span");
				bgDim.className = "lg-island-custom-dim";
				host.appendChild(bgDim);
				st.img = bgImg;
				st.video = bgVideo;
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
