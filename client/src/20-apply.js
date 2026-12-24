		/**
		 * Standalone Dynamic Island client plugin (extracted from DSH Theme Engine).
		 * Registers the island overlay into shell.overlay and its own settings +
		 * plugin-market panel into the sidebar.
		 */
		function apply(ctx) {
			const locale = (() => {
				try {
					return ctx.get("locale") ?? null;
				} catch {
					return null;
				}
			})();
			const subscribeLocale = locale?.subscribe ? (listener) => locale.subscribe(listener) : () => () => {};
			const snapshotLocale = locale?.getSnapshot ? () => locale.getSnapshot().active : () => String(navigator.language || "en");
			activeLang = snapshotLocale();
			const useLang = () => {
				const lang = useSyncExternalStore(subscribeLocale, snapshotLocale, snapshotLocale);
				activeLang = lang;
				return lang;
			};

			let settings = readIslandSettings();
			const settingsListeners = new Set();
			const getSettings = () => settings;
			const setSettings = (patch) => {
				settings = normalizeIslandSettings({ ...settings, ...(patch || {}) });
				persistIslandSettings(settings);
				for (const listener of Array.from(settingsListeners)) {
					try {
						listener();
					} catch (error) {
						/* listener failure must not break settings */
					}
				}
			};
			const subscribeSettings = (listener) => {
				settingsListeners.add(listener);
				return () => settingsListeners.delete(listener);
			};
			const useSettings = () => useSyncExternalStore(subscribeSettings, getSettings, getSettings);

			// Inject the island stylesheet once. The reset at the end neutralises a
			// global code-block colour rule that came bundled with the theme engine.
			try {
				if (typeof document !== "undefined" && !document.querySelector('style[data-live-island="true"]')) {
					const style = document.createElement("style");
					style.setAttribute("data-live-island", "true");
					style.setAttribute("data-liquid-glass", "true");
					style.textContent = CSS + "\npre, pre code, code, kbd, samp { color: revert !important; }\n";
					(document.head || document.documentElement).appendChild(style);
				}
			} catch (error) {
				/* style injection is best-effort */
			}

			// 插件市场(概念稿二): 可选插件目录,默认不安装不占资源。
			// 14 个条目来自手写概念稿: 灵动岛小组件 7 个 + 工具 4 个 + 娱乐 1 个 + 集成 2 个。
			const PLUGIN_MARKET_CATS = {
				island: "marketCatIsland",
				tool: "marketCatTool",
				fun: "marketCatFun",
				integrate: "marketCatIntegrate"
			};
			const PLUGIN_MARKET = [
				{ id: "pomodoro", glyph: "◷", cat: "island", name: "marketPomodoro", desc: "marketPomodoroDesc", ready: true },
				{ id: "perf", glyph: "▤", cat: "island", name: "marketPerf", desc: "marketPerfDesc", ready: true },
				{ id: "audio", glyph: "♪", cat: "island", name: "marketAudio", desc: "marketAudioDesc", ready: true },
				{ id: "checkin", glyph: "✓", cat: "island", name: "marketCheckin", desc: "marketCheckinDesc", ready: true },
				{ id: "mindmap", glyph: "❖", cat: "island", name: "marketMindmap", desc: "marketMindmapDesc", ready: true },
				{ id: "notify", glyph: "◉", cat: "island", name: "marketNotify", desc: "marketNotifyDesc", ready: true },
				{ id: "ai", glyph: "✦", cat: "island", name: "marketAi", desc: "marketAiDesc" },
				{ id: "download", glyph: "⇩", cat: "tool", name: "marketDownload", desc: "marketDownloadDesc" },
				{ id: "canvas", glyph: "✎", cat: "tool", name: "marketCanvas", desc: "marketCanvasDesc", ready: true },
				{ id: "elevate", glyph: "⚙", cat: "tool", name: "marketElevate", desc: "marketElevateDesc", ready: true },
				{ id: "fun", glyph: "♞", cat: "fun", name: "marketFun", desc: "marketFunDesc", ready: true },
				{ id: "see", glyph: "◎", cat: "integrate", name: "marketSeeDesktop", desc: "marketSeeDesktopDesc", ready: true },
				{ id: "use", glyph: "✥", cat: "integrate", name: "marketUseComputer", desc: "marketUseComputerDesc", ready: true }
			];

			// 开发者工具: 插件上传不再是插件, 而是市场最底部的小开关 + 给 AI 的提示词(可一键复制)。
			const ISLAND_DEV_PROMPT = [
				"你是 DSH Theme Engine(液态玻璃主题引擎)的灵动岛插件开发者。请按下面的约定为我生成可导入的灵动岛插件配置或修改方案：",
				"1. 灵动岛设置保存在 localStorage['dsh-liquid-glass.settings.v3']，插件开关在 islandPlugins（键：perf 性能监控 / pomodoro 番茄时钟 / audio 音频监控 / checkin 每日签到 / mindmap 思维导图 / notify 通知 / canvas 画板 / elevate 提权至系统 / fun 娱乐 / upload 开发者工具）。",
				"2. 插件配置导出/导入格式为 JSON：{ kind: 'dsh-island-plugins', version: 1, islandPlugins: {...}, islandMaterial: {...}, islandLayout: {...}, islandTheme: 'auto' | 'light' | 'dark' }。",
				"3. 灵动岛斜杠命令：/mind <请求> 让 AI 先输出 mindmap 代码块（第一行 # 根主题，之后每行 - 子节点，每 2 个空格一级缩进）并在灵动岛单独展开显示思维导图；/see 让 AI 查看桌面截图；/use <任务> 让 AI 操控鼠标键盘。",
				"4. 插件 UI 统一使用岛上的 --island-ink / --island-ink-2 / --island-ink-3 / --island-accent / --island-tint 变量，自动适配深/浅主题。",
				"请根据我的需求输出可直接导入的 JSON 配置或完整的实现步骤：",
				"",
				"我的需求："
			].join("\n");

			function PluginMarket(props) {
				const { t } = props;
				const settingValue = useSettings();
				const pluginsValue = settingValue.islandPlugins ?? { perf: false };
				const [query, setQuery] = useState("");
				const [cat, setCat] = useState("all");
				const [devCopied, setDevCopied] = useState(false);
				const copyDevPrompt = () => {
					try {
						if (navigator.clipboard && navigator.clipboard.writeText) void navigator.clipboard.writeText(ISLAND_DEV_PROMPT);
					} catch (error) {
						/* clipboard denied */
					}
					setDevCopied(true);
					setTimeout(() => setDevCopied(false), 1800);
				};
				const cats = [["all", t("marketCatAll")]].concat(Object.keys(PLUGIN_MARKET_CATS).map((key) => [key, t(PLUGIN_MARKET_CATS[key])]));
				const needle = query.trim().toLowerCase();
				const rows = PLUGIN_MARKET.filter((item) => {
					if (cat !== "all" && item.cat !== cat) return false;
					if (!needle) return true;
					return (t(item.name) + " " + t(item.desc) + " " + item.id).toLowerCase().includes(needle);
				});
				return h(
					"section",
					{ className: "lg-group lg-market" },
					h(
						"div",
						{ className: "lg-market-head" },
						h(
							"div",
							null,
							h("h2", { className: "lg-group-title" }, t("moduleMarket")),
							h("p", { className: "lg-group-hint" }, t("marketHint"))
						),
						h("span", { className: "lg-market-count" }, t("marketCount").split("{n}").join(String(rows.length)))
					),
					h(
						"div",
						{ className: "lg-market-tools" },
						h("input", {
							type: "search",
							className: "lg-input lg-market-search",
							value: query,
							placeholder: t("marketSearch"),
							"aria-label": t("marketSearch"),
							onChange: (event) => setQuery(event.target.value)
						}),
						h(
							"div",
							{ className: "lg-market-cats", role: "group" },
							cats.map((entry) =>
								h(
									"button",
									{
										key: entry[0],
										type: "button",
										className: "lg-market-cat",
										"data-on": cat === entry[0] ? "on" : undefined,
										"aria-pressed": cat === entry[0] ? "true" : "false",
										onClick: () => setCat(entry[0])
									},
									entry[1]
								)
							)
						)
					),
					rows.length
						? h(
								"div",
								{ className: "lg-market-grid" },
								rows.map((item) =>
									h(
										"article",
										{ key: item.id, className: "lg-market-card", "data-cat": item.cat },
										h(
											"div",
											{ className: "lg-market-card-head" },
											h("span", { className: "lg-market-glyph", "aria-hidden": "true" }, item.glyph),
											h(
												"div",
												{ className: "lg-market-card-title" },
												h("b", null, t(item.name)),
												h("span", { className: "lg-market-chip" }, t(PLUGIN_MARKET_CATS[item.cat]))
											),
											h("span", { className: "lg-market-status", "data-ready": item.ready ? "true" : undefined }, t(item.ready ? "marketStatusReady" : "marketStatusPlanned"))
										),
										h("p", { className: "lg-market-desc" }, t(item.desc)),
										h(
											"div",
											{ className: "lg-market-card-foot" },
											item.ready
												? h("span", { className: "lg-market-toggle" },
														h("span", { className: "lg-market-toggle-label" }, t("enable")),
														h(Switch, {
															on: pluginsValue[item.id] === true,
															onChange: (next) => setSettings({ islandPlugins: { ...pluginsValue, [item.id]: next } }),
															label: t(item.name)
														})
													)
												: h("button", { type: "button", className: "lg-market-soon", disabled: true }, t("marketComingSoon"))
										)
									)
								)
							)
						: h("p", { className: "lg-market-empty" }, t("marketEmpty")),
					// 开发者工具: 市场最下面的小开关 + 可直接复制给 AI 的提示词
					h(
						"section",
						{ className: "lg-market-dev", "aria-label": t("marketDevTitle") },
						h(
							"div",
							{ className: "lg-market-dev-head" },
							h("div", { className: "lg-market-dev-title" }, h("b", null, "⇧ " + t("marketDevTitle")), h("span", { className: "lg-market-dev-chip" }, t("marketDevChip"))),
							h(
								"span",
								{ className: "lg-market-toggle" },
								h("span", { className: "lg-market-toggle-label" }, t("marketDevSwitch")),
								h(Switch, {
									on: pluginsValue.upload === true,
									onChange: (next) => setSettings({ islandPlugins: { ...pluginsValue, upload: next } }),
									label: t("marketDevSwitch")
								})
							)
						),
						h("p", { className: "lg-market-dev-hint" }, t("marketDevHint")),
						h(
							"div",
							{ className: "lg-market-dev-prompt" },
							h("textarea", { className: "lg-market-dev-text", readOnly: true, rows: 4, value: ISLAND_DEV_PROMPT, "aria-label": t("marketDevPrompt") }),
							h("button", { type: "button", className: "lg-market-dev-copy", onClick: copyDevPrompt }, devCopied ? t("marketDevCopied") : t("marketDevCopy"))
						)
					)
				);
			}

			const ISLAND_SETTINGS_TABS = [
				["island", "moduleIsland"],
				["market", "moduleMarket"]
			];

			function IslandSettingsPanel() {
				const value = useSettings();
				const lang = useLang();
				const t = makeTranslate(lang);
				const [tab, setTab] = useState("island");
				const materialValue = value.islandMaterial ?? ISLAND_SETTINGS_DEFAULTS.islandMaterial;
				const updateMaterial = (patch) => setSettings({ islandMaterial: { ...materialValue, ...patch } });
				const layoutValue = value.islandLayout ?? ISLAND_SETTINGS_DEFAULTS.islandLayout;
				const updateLayout = (patch) => setSettings({ islandLayout: { ...layoutValue, ...patch } });
				const weatherCityValue = value.islandWeatherCity || "杭州";
				return h(
					"div",
					{ className: "lg-page" },
					h(
						"div",
						{ className: "lg-page-head" },
						h(
							"div",
							{ className: "lg-page-heading" },
							h("h2", { className: "lg-page-title" }, t("section")),
							h("p", { className: "lg-page-intro" }, t("marketHint"))
						),
						h(
							"div",
							{ className: "lg-page-actions" },
							h(
								"span",
								{ className: "lg-status-pill" },
								h("span", { className: "lg-dot", "data-state": value.island ? "running" : "idle" }),
								h("span", null, t("moduleIsland"))
							),
							h(Switch, {
								on: value.island,
								onChange: (next) => setSettings({ island: next }),
								label: t("moduleIsland")
							})
						)
					),
					h(
						"div",
						{ className: "lg-page-body", "data-tab": tab },
						h(
							"div",
							null,
							h(
								"div",
								{ className: "lg-branch-tabs" },
								ISLAND_SETTINGS_TABS.map((entry) =>
									h(
										"button",
										{
											key: entry[0],
											type: "button",
											className: "lg-branch-tab",
											"data-on": tab === entry[0] ? "on" : undefined,
											onClick: () => setTab(entry[0])
										},
										t(entry[1])
									)
								)
							)
						),
						tab === "market"
							? h(PluginMarket, { t })
							: h(
									"div",
									{ className: "lg-branch-body" },
									h(
										"section",
										{ className: "lg-group" },
										h("h2", { className: "lg-group-title" }, t("moduleIsland")),
										h("p", { className: "lg-group-hint" }, t("moduleIslandNote")),
										h(
											Row,
											{ label: t("islandTheme"), hint: t("islandThemeHint") },
											h(
												"select",
												{ className: "lg-select", value: value.islandTheme, onChange: (event) => setSettings({ islandTheme: event.target.value }) },
												h("option", { value: "auto" }, t("islandThemeAuto")),
												h("option", { value: "light" }, t("islandThemeLight")),
												h("option", { value: "dark" }, t("islandThemeDark"))
											)
										),
										h(
											Row,
											{ label: t("marketJump"), hint: t("marketJumpHint") },
											h("button", { type: "button", className: "lg-button", onClick: () => setTab("market") }, t("marketJumpGo") + " →")
										)
									),
									h(
										"section",
										{ className: "lg-group" },
										h("h2", { className: "lg-group-title" }, t("islandWeatherCalendar")),
										h("p", { className: "lg-group-hint" }, t("islandWeatherCityHint")),
										h(
											Row,
											{ label: t("islandWeatherCity"), hint: t("islandWeatherCityHint") },
											h("input", {
												key: weatherCityValue,
												className: "lg-select lg-input",
												type: "text",
												defaultValue: weatherCityValue,
												placeholder: "杭州",
												maxLength: 40,
												onBlur: (event) => setSettings({ islandWeatherCity: event.target.value }),
												onKeyDown: (event) => {
													if (event.key === "Enter") event.currentTarget.blur();
												}
											})
										)
									),
									h(
										"section",
										{ className: "lg-group" },
										h("h2", { className: "lg-group-title" }, t("islandMaterial")),
										h("p", { className: "lg-group-hint" }, t("islandMaterialHint")),
										h(
											Row,
											{ label: t("islandMaterialMode"), hint: t("islandMaterialModeHint") },
											h(
												"select",
												{ className: "lg-select", value: materialValue.mode, onChange: (event) => updateMaterial({ mode: event.target.value }) },
												h("option", { value: "auto" }, t("islandMaterialAuto")),
												h("option", { value: "liquid" }, t("islandMaterialLiquid")),
												h("option", { value: "frost" }, t("islandMaterialFrost")),
												h("option", { value: "glass" }, t("islandMaterialGlass")),
												h("option", { value: "custom" }, t("islandMaterialCustom"))
											)
										),
										materialValue.mode === "custom"
											? h(
													Fragment,
													{ key: "island-custom-bg" },
													h(
														Row,
														{ label: t("islandMaterialCustomColor"), hint: t("islandMaterialCustomColorHint") },
														h("input", {
															type: "color",
															className: "lg-material-color",
															value: /^#[0-9a-f]{6}$/i.test(materialValue.customColor || "") ? materialValue.customColor : "#4c6fff",
															onChange: (event) => updateMaterial({ customColor: event.target.value })
														})
													),
													h(IslandWallpaperControls, { t, material: materialValue, updateMaterial })
												)
											: null,
										h(Slider, {
											label: t("islandMaterialOpacity"),
											value: materialValue.opacity,
											min: 0.2,
											max: 0.95,
											step: 0.01,
											display: Math.round(materialValue.opacity * 100) + "%",
											onChange: (next) => updateMaterial({ opacity: next })
										}),
										h(Slider, {
											label: t("islandMaterialBlur"),
											value: materialValue.blur,
											min: 0,
											max: 64,
											step: 1,
											display: materialValue.blur + " px",
											onChange: (next) => updateMaterial({ blur: next })
										}),
										h(Slider, {
											label: t("islandMaterialSaturation"),
											value: materialValue.saturation,
											min: 0.6,
											max: 2.4,
											step: 0.01,
											display: materialValue.saturation.toFixed(2),
											onChange: (next) => updateMaterial({ saturation: next })
										}),
										h(Slider, {
											label: t("islandMaterialBrightness"),
											value: materialValue.brightness,
											min: 0.75,
											max: 1.5,
											step: 0.01,
											display: materialValue.brightness.toFixed(2),
											onChange: (next) => updateMaterial({ brightness: next })
										}),
										h(Slider, {
											label: t("islandMaterialHighlight"),
											value: materialValue.highlight,
											min: 0,
											max: 1,
											step: 0.01,
											display: Math.round(materialValue.highlight * 100) + "%",
											onChange: (next) => updateMaterial({ highlight: next })
										}),
										h(Slider, {
											label: t("islandMaterialGrain"),
											value: materialValue.grain,
											min: 0,
											max: 0.6,
											step: 0.01,
											display: Math.round(materialValue.grain * 100) + "%",
											onChange: (next) => updateMaterial({ grain: next })
										})
									),
									h(
										"section",
										{ className: "lg-group" },
										h("h2", { className: "lg-group-title" }, t("islandLayout")),
										h("p", { className: "lg-group-hint" }, t("islandLayoutHint")),
										h(
											Row,
											{ label: t("islandPosition"), hint: t("islandPositionHint") },
											h(
												"select",
												{
													className: "lg-select",
													value: layoutValue.position,
													onChange: (event) => updateLayout({ position: event.target.value })
												},
												h("option", { value: "center" }, t("islandPositionCenter")),
												h("option", { value: "left" }, t("islandPositionLeft")),
												h("option", { value: "right" }, t("islandPositionRight"))
											)
										),
										h(Slider, {
											label: t("islandSize"),
											value: layoutValue.size,
											min: 0.85,
											max: 1.25,
											step: 0.01,
											display: Math.round(layoutValue.size * 100) + "%",
											onChange: (next) => updateLayout({ size: next })
										}),
										h(
											Row,
											{ label: t("islandAnim"), hint: t("islandAnimHint") },
											h(
												"select",
												{
													className: "lg-select",
													value: layoutValue.animation,
													onChange: (event) => updateLayout({ animation: event.target.value })
												},
												h("option", { value: "full" }, t("islandAnimFull")),
												h("option", { value: "reduced" }, t("islandAnimReduced")),
												h("option", { value: "off" }, t("islandAnimOff"))
											)
										)
									)
								)
					)
				);
			}

			const PANEL_ID = "live-island";
			function LiveIslandIcon(props) {
				const size = Number(props?.size) || 16;
				return h(
					"svg",
					{
						width: size,
						height: size,
						viewBox: "0 0 16 16",
						fill: "none",
						stroke: "currentColor",
						strokeWidth: 1.4,
						strokeLinecap: "round",
						strokeLinejoin: "round",
						"aria-hidden": "true",
						focusable: "false"
					},
					h("rect", { x: 2.2, y: 4.6, width: 11.6, height: 6.8, rx: 3.4 }),
					h("circle", { cx: 5.4, cy: 8, r: 1.1, fill: "currentColor", stroke: "none" })
				);
			}

			ctx.slots.inject("main", () =>
				ctx.slots.register({ name: "main", key: PANEL_ID }, () => h(IslandSettingsPanel))
			);
			ctx.slots.inject("sidebar.panellist", () =>
				ctx.slots.register(
					{
						name: "sidebar.panellist",
						id: PANEL_ID,
						order: 20,
						label: () => makeTranslate(snapshotLocale())("section")
					},
					LiveIslandIcon
				)
			);

			// The island overlay (the product itself) registers into shell.overlay.
			registerIsland(ctx, { useSettings, setSettings, useLang, snapshotLocale, makeTranslate });
		}
