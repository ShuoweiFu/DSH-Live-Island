window.__ModuleLoader__.load({
	id: "dsh-live-island",
	factory: (require) => {
		const React = require("react");
		const { createElement: h, Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } = React;

		// Host routes keep the /liquid-glass prefix so the extracted island talks to
		// the same endpoints the original bundled island used (see host/island.js).
		const API = "/liquid-glass";
		/** Bumped by scripts/build-client.mjs with the wall clock. */
		const CLIENT_BUILD = "v.26.12.25.204034";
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
		const de = {
			section: "Theme Engine",
			title: "Theme Engine",
			look: "Darstellung",
			renderGroup: "Rendering & Status",
			intro: "Ein Plugin, drei Hintergrundmodule: eingebautes Liquid Glass, Wallpaper Engine und elysia395-Kompatibilität. Es läuft immer nur eines; Dynamic Island ist unabhängig.",
			enable: "Theme Engine aktivieren",
			weTabInstalled: "Installiert",
			weTabDiscover: "Entdecken",
			weTabWorkshop: "Workshop",
			weTabDisabled: "In dieser Version werden nur installierte Wallpaper angezeigt",
			weFilterResults: "Gefiltert",
			weProps: "Eigenschaften",
			wePropColor: "Farbschema",
			wePropColorAuto: "Wallpaper folgen",
			wePropVolume: "Lautstärke",
			wePropSpeed: "Wiedergabetempo",
			wePropAlign: "Ausrichtung",
			wePropOffset: "Position",
			wePropFlip: "Spiegeln",
			wePropFilter: "Bildfilter",
			wePropColorOptions: "Farboptionen anzeigen",
			wePresets: "Deine Presets",
			wePresetLoad: "Laden",
			wePresetSave: "Speichern",
			wePresetSaved: "Preset lokal gespeichert.",
			wePresetLoaded: "Lokales Preset geladen.",
			weApplyAll: "Auf alle Wallpaper anwenden",
			weShare: "JSON teilen",
			weShareDone: "JSON zum Teilen erstellt (UI-Demo).",
			weSelectHint: "Wähle links ein Wallpaper, rechts erscheinen seine Eigenschaften.",
			wePlaylist: "Wiedergabeliste",
			wePlaylistHint: "Die Wiedergabeliste verwaltet Wallpaper Engine.",
			weRead: "Lesen",
			weReadHint: "Das Lesen übernimmt Wallpaper Engine.",
			weSave: "Speichern",
			weConfig: "Konfiguration",
			weConfigHint: "Weitere Einstellungen in Wallpaper Engine öffnen.",
			weAdd: "Wallpaper hinzufügen",
			weEditor: "Wallpaper-Editor öffnen",
			weConfirm: "Bestätigen",
			weCancel: "Abbrechen",
			weAlignCover: "Ausfüllen",
			weAlignContain: "Einpassen",
			weAlignStretch: "Strecken",
			weAlignCenter: "Zentrieren",
			weFilterNone: "Keiner",
			weFilterMono: "Schwarzweiß",
			weFilterWarm: "Warm",
			moduleTitle: "Hintergrundmodul",
			moduleHint: "Liquid Glass, Wallpaper Engine und elysia395-Kompatibilität schließen sich aus: nur eines aktiv. Dynamic Island ist unabhängig und läuft mit jedem Modul.",
			moduleGlass: "Liquid-Glass-Hintergrund",
			moduleGlassHint: "Eingebauter Renderer: Live-Desktop-Aufnahme + 13-Tap-Gauß-Glas",
			moduleWallpaper: "Wallpaper Engine",
			moduleWallpaperHint: "Liest die Wallpaper-Engine-Bibliothek und spielt sie live ab",
			moduleElysia: "elysia395-Engine-Kompatibilität",
			moduleElysiaHint: "Bettet sein eigenes Einstellungsfenster ein; Änderungen hier sind Änderungen dort.",
			elysiaPanelLoading: "elysia395-Einstellungen werden geladen…",
			elysiaPanelMissing: "Kein von elysia395 registriertes Einstellungsfenster gefunden. Prüfe, ob das Plugin aktiv ist, und aktualisiere dann.",
			elysiaPanelError: "Panel konnte nicht gelesen werden: ",
			elysiaProfile: "Profil:",
			elysiaRestart: "Das Plugin ist installiert; seine Wallpaper-Ebene lädt erst nach einem DSH-Neustart. Sind beide an, zeichnet jedes seine eigene Ebene.",
			elysiaMissing: "Kein Wallpaper-Engine-Plugin in den Profil-Abhängigkeiten oder in node_modules gefunden.",
			elysiaSettings: "Einstellungen",
			elysiaReadonly: "Hier werden nur die aktuellen elysia395-Einstellungen angezeigt, nichts wird zurückgeschrieben. Ändern im eigenen Einstellungsfenster.",
			elysiaConfig: "Konfigurationsdatei",
			elysiaWallpaper: "Aktuelles Wallpaper",
			elysiaItems: "Optionen",
			elysiaUpdated: "Zuletzt geändert",
			elysiaRefresh: "Aktualisieren",
			elysiaOn: "An",
			elysiaOff: "Aus",
			elysiaNoConfig: "Das Plugin ist installiert, hat aber noch keine lesbare Konfigurationsdatei; sie erscheint, sobald es einmal Einstellungen gespeichert hat.",
			elysiaReadError: "Konfigurationsdatei konnte nicht gelesen werden: ",
			elysiaLegacy: "Dies ist das alte Konfigurationsformat; die Werte werden in der aktuellen Struktur angezeigt.",
			elysiaGroupLook: "Bild",
			elysiaGroupPlayback: "Wiedergabe",
			elysiaGroupGlass: "Glas & Theme",
			elysiaGroupLibrary: "Bibliothek",
			elysiaGroupOther: "Sonstiges",
			moduleIsland: "Dynamic Island",
			moduleIslandHint: "Unabhängiges Modul, läuft neben jedem anderen Modul",
			wallpaperGlassHint: "Unschärfe, Sättigung, Tönung, Froststärke, Abdunkeln und Flow gehören zur Glasebene. Wallpaper Engine und Liquid Glass teilen dieselbe Ebene und werden unter „Liquid-Glass-Hintergrund“ eingestellt.",
			wallpaperGlassJump: "Glas-Optik anpassen",
			appearanceSharedHint: "Die Optik wird pro Modul gespeichert: hier wird nur die Kopie des aktuellen Moduls geändert, ein Modulwechsel übernimmt nichts vom anderen.",
			moduleWeGlass: "Liquid Glass aktivieren",
			moduleWeGlassHint: "Aus: Das Wallpaper wird ohne Liquid-Glass-Ebene im Original gezeigt.",
			moduleIslandNote: "Die Island ist eine Projektionsebene über dem Harness; der Host liefert Status und Approval-Bridge, diese Ebene stellt nur dar und reagiert.",
			islandTitle: "Dynamic Island",
			islandIdle: "Bereit",
			islandIdleHint: "Alle Sitzungen inaktiv",
			islandRunning: "Läuft",
			islandAwaiting: "Ausstehend",
			islandCurrent: "Aktuell",
			islandUnread: "Ungelesen",
			islandSubagents: "Subagenten",
			islandSessions: "Sitzungen",
			islandRuntime: "Laufzeit",
			islandCards: "Kartenlayout",
			islandCardsAll: "Alle",
			islandCardsScroll: "Scrollen",
			islandCardsGroup: "Gruppiert",
			islandDeckUsed: "Verbraucht",
			islandDeckLeft: "Übrig",
			islandDeckInput: "Eingabe",
			islandDeckOutput: "Ausgabe",
			islandDeckCacheMiss: "Cache-Fehler",
			islandDeckPrev: "Vorheriger Schritt",
			islandDeckNow: "Dieser Schritt",
			islandDeckNoApproval: "Keine Freigabe in dieser Runde",
			islandDeckScroll: "Scrollen zum Wechseln",
			islandPeak: "Spitzenzeit",
			islandOffPeak: "Nebenzeit",
			islandPeakHint: "Beijing-Zeit: Werktags 00:30–08:30 und Wochenenden sind Off-Peak, sonst Peak; die Zahl zählt bis zum nächsten Wechsel.",
			islandApiBalance: "API-Guthaben",
			islandApiBalanceHint: "Keine Guthabenquelle konfiguriert; zeigt —",
			islandDiffTitle: "Änderungsdetails",
			islandDiffAdded: "Hinzugefügt",
			islandDiffRemoved: "Entfernt",
			islandDiffEmpty: "Keine Änderungen sichtbar",
			islandDeckTotal: "Gesamt",
			islandPhaseRun: "Befehl läuft",
			islandPhaseEdit: "Datei bearbeiten",
			islandPhaseRead: "Datei ansehen",
			islandPhaseWait: "Warten",
			islandPhaseBrowse: "Websuche",
			islandPhaseApproval: "Wartet auf Freigabe",
			islandPhaseDone: "Erstellt",
			islandPhaseIdle: "Leerlauf",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "Offene Plattform",
			islandLinkPlugins: "Plugins",
			islandLinkTheme: "Theme-Engine",
			islandLinkFull: "Vollversion",
			islandCalendar: "Kalender",
			islandCalendarToday: "Heute",
			islandWeather: "Wetter",
			islandWeatherForecast: "7-Tage-Vorhersage",
			islandWeatherLoading: "Wetter wird geladen…",
			islandWeatherEmpty: "Keine Wetterdaten",
			islandFeels: "Gefühlt",
			islandHumidity: "Luftfeuchte",
			islandWind: "Wind",
			islandWeatherCalendar: "Wetter und Kalender",
			islandWeatherCity: "Stadt",
			islandWeatherCityHint: "Stadt für das Wetter; leer lassen für Netzwerkstandort",

			islandToolRead: "Lesen",
			islandToolEdit: "Bearbeiten",
			islandToolWrite: "Schreiben",
			islandToolRun: "Ausführen",
			islandToolSearch: "Suchen",
			islandToolBrowse: "Browsen",
			islandToolDelegate: "Delegieren",
			islandToolOther: "Aktion",
			islandTurn: "Runde",
			islandStatusIdle: "Inaktiv",
			islandStatusThinking: "Denkt nach",
			islandStatusToolRunning: "Tool läuft",
			islandStatusApproval: "Wartet auf Freigabe",
			islandStatusInput: "Wartet auf Antwort",
			islandStatusCompleted: "Abgeschlossen",
			islandStatusFailed: "Fehlgeschlagen",
			islandStatusCancelled: "Abgebrochen",
			islandApprovalTitle: "Freigabe nötig",
			islandApprovalOperation: "Vorgang",
			islandApprovalNoDetail: "Das Hauptfenster hat keine Argumentdetails geliefert; lies den Grund oben.",
			islandApprovalTruncated: "Inhalt gekürzt",
			islandApprovalCommand: "Befehl",
			islandApprovalPath: "Datei",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "Suche",
			islandApprovalCode: "Code",
			islandApprovalArguments: "Argumente",
			islandOpenSession: "Sitzung öffnen",
			islandApprove: "Einmal erlauben",
			islandReject: "Ablehnen",
			islandQuestionTitle: "Deine Antwort wird benötigt",
			islandSubmitAnswer: "Antwort senden",
			islandNoAnswer: "Option wählen oder Antwort eingeben",
			islandCustomAnswer: "Eigene Antwort…",
			islandAwaitingMain: "Bitte im Hauptfenster erledigen",
			islandActionAbove: "Offene Aktionen stehen oben",
			islandUsage: "Nutzung",
			islandToday: "Heute",
			island7d: "7 Tage",
			island30d: "30 Tage",
			islandCacheHit: "Cache-Treffer",
			islandTools: "Tools",
			islandCost: "Geschätzte Kosten",
			islandCostUnknown: "Keine Preistabelle",
			islandContext: "Kontext",
			islandUsageNote: "Kosten erscheinen erst mit Preistabelle; Token stammen aus den Nutzungsdaten des Hosts und werden nach lokalem Tag getrennt.",
			islandSystem: "Systemressourcen",
			islandDisabled: "Deaktiviert",
			islandUnavailable: "Nicht verfügbar",
			islandCPU: "CPU",
			islandMemory: "RAM",
			islandProcess: "Prozess",
			islandGPU: "GPU",
			islandTemp: "Temp.",
			islandCapabilities: "Fähigkeiten & Plugins",
			islandRefresh: "Aktualisieren",
			islandNative: "Native Sub-Plugins",
			islandPlugins: "Geladene Plugins",
			islandNoPlugins: "Keine Plugin-Liste verfügbar",
			islandCapNote: "Andere Projektionen sollten ihre Einträge daraus bauen und nie Plugin-UI hardcodieren.",
			islandFocus: "Fokus-Timer",
			islandFocusHint: "Zählt nur passive Zeit, solange das Fenster sichtbar und fokussiert ist; Tippen und Generieren pausieren nicht.",
			islandFocusEnabled: "Fokus-Erinnerung aktivieren",
			islandFocusEnabledHint: "Erinnert dich ans Verlassen des Bildschirms, wenn die Schwelle erreicht ist; der Rest der Island bleibt auch ausgeschaltet nutzbar.",
			islandFocusIdle: "Passive Schwelle",
			islandFocusIdleHint: "Nach welcher durchgehenden Verweildauer erinnert wird.",
			islandFocusRepeat: "Automatisch wiederholen",
			islandFocusRepeatHint: "Startet nach einer unbehandelten Erinnerung automatisch eine neue Runde; 0 deaktiviert das.",
			islandFocusRepeatOff: "Aus",
			islandFocusStrict: "Strenger Modus",
			islandFocusStrictHint: "Bei Erreichen wird der Bildschirm abgedeckt; nur „Runde überspringen“ und „Strengen Modus beenden“ stehen zur Wahl.",
			islandFocusMinutes: "{n} Min.",
			islandFocusReminder: "Zeit für eine Pause",
			islandFocusReminderBody: "Du bist seit {n} Minuten passiv in diesem Sitzungsfenster.",
			islandFocusContinue: "Runde fortsetzen",
			islandFocusSkip: "Überspringen",
			islandFocusSkipWarn: "Diese Zeit zählt trotzdem als verbraucht. Trotzdem überspringen?",
			islandFocusConfirmSkip: "Überspringen bestätigen",
			islandFocusCancel: "Abbrechen",
			islandFocusRestart: "Timer neu starten",
			islandFocusRemaining: "Verbleibend",
			islandFocusRounds: "Erinnerungen",
			islandFocusStrictOn: "Strenger Modus ist an",
			islandFocusStrictTitle: "Zeit, vom Bildschirm wegzugehen",
			islandFocusStrictBody: "Du bist seit {n} Minuten durchgehend passiv hier. Komm zurück, wenn die offenen Sitzungen erledigt sind.",
			islandFocusSkipStrict: "Runde überspringen (5 Min. neu)",
			islandFocusExitStrict: "Strengen Modus beenden",
			islandFocusStrictFoot: "Im strengen Modus gibt es keine automatische Wiederholung; nur Überspringen oder Beenden.",
			islandMaterial: "Material der Dynamic Island",
			islandMaterialHint: "Die Dynamic Island hat eigene Glaseinstellungen unabhängig vom Hintergrundmodul: Flüssig nutzt das Liquid-Glass-Wallpaper, Frost ist die eingebaute Mattglasscheibe. Ein Wallpaper-Wechsel überschreibt diese Werte nicht.",
			islandMaterialMode: "Materialmodus",
			islandMaterialModeHint: "Automatisch folgt dem aktiven Hintergrundmodul; Flüssig oder Frost lassen sich auch fest einstellen.",
			islandMaterialAuto: "Automatisch (Hintergrund folgen)",
			islandMaterialLiquid: "Flüssiges Glas",
			islandMaterialFrost: "Eingebauter Frost",
			islandMaterialOpacity: "Glasdichte",
			islandMaterialBlur: "Hintergrundunschärfe",
			islandMaterialSaturation: "Hintergrundsättigung",
			islandMaterialBrightness: "Hintergrundhelligkeit",
			islandMaterialHighlight: "Glanzstärke",
			islandMaterialGrain: "Frostkörnung",
			islandLayout: "Position, Größe und Bewegung",
			islandLayoutHint: "Anker, visuelle Größe und Bewegungsbudget der Kapsel.",
			islandTheme: "Erscheinungsbild",
			islandThemeHint: "Helle oder dunkle Oberfläche; Auto folgt dem DSH-App-Theme.",
			islandThemeAuto: "Wie DSH",
			islandThemeLight: "Hell",
			islandThemeDark: "Dunkel",
			marketJump: "Island-Plugin-Markt",
			marketJumpGo: "Öffnen",
			marketJumpHint: "Optionale Plugins: Pomodoro, Leistungsmonitor, Audio-Monitor, Tägliches Einchecken u. a. — standardmäßig nichts installiert.",
			islandPerf: "Leistungsmonitor",
			islandPerfLoad: "Last",
			marketStatusReady: "Verfügbar",
			islandPerfCore: "Kerne",
			islandPerfAvg: "Kern-Schnitt",
			islandPerfIGpu: "iGPU",
			islandPerfNetwork: "Netzwerk",
			islandPerfDisk: "Datenträger",
			islandPerfRead: "L",
			islandPerfWrite: "S",
			islandPerfOnboard: "verlötet",
			islandPerfDetail: "Details",
			islandPerfSimple: "Kurz",
			puStart: "Start",
			puPause: "Pause",
			puReset: "Zurücksetzen",
			puClear: "Leeren",
			puSave: "Speichern",
			puSend: "Senden",
			puRestart: "Neu",
			puSignIn: "Einchecken",
			puSigned: "Eingecheckt",
			puImport: "Import",
			puExport: "Export",
			puShot: "Bildschirm aufnehmen",
			puAdmin: "Adminrechte",
			puYes: "Ja",
			puNo: "Nein",
			puMin: "min",
			puTodayTomato: "Tomaten heute",
			puFocus: "Fokus",
			puBreak: "Pause",
			puLuck: "Heutiges Glück",
			puStreak: "Serie",
			puDo: "Gut",
			puDont: "Meiden",
			puNoMedia: "Nichts spielt",
			puAudioPlaying: "Läuft",
			puAudioPaused: "Pausiert",
			puMinesweeper: "Minesweeper",
			puMemory: "Memory",
			puIdiom: "Sprichwortkette",
			puMoves: "Züge",
			puWin: "Gewonnen!",
			puLose: "Bombe!",
			puIdiomBad: "Passt nicht — anderes versuchen",
			puIdiomHint: "Sprichwort mit dem letzten Zeichen eingeben…",
			puNoNotice: "Keine Benachrichtigungen",
			puThickness: "Größe",
			puSeeSaved: "Gespeichert in",
			puFailed: "Fehlgeschlagen",
			puUploadHint: "Exportieren oder Konfiguration einfügen und importieren",
			puCopied: "In Zwischenablage kopiert",
			puImported: "Importiert",
			puImportBad: "Ungültige Konfiguration",
			puElevateHint: "Eigenes, immer oberstes schwebendes Fenster über dem Desktop; zum Verschieben ziehen.",
			puSent: "Gesendet",
			puUseHint: "Sendet Text nach 3 Sekunden an das aktive Fenster",
			puDesktopStart: "Auf Desktop anzeigen",
			puDesktopStop: "Desktop-Insel schließen",
			puDesktopRunning: "Läuft",
			puDesktopStopped: "Ausgeblendet",
			puFortuneGreat: "Großes Glück",
			puFortuneGood: "Gutes Glück",
			puFortuneSmall: "Etwas Glück",
			puFortuneMinor: "Wenig Glück",
			puFortuneBad: "Pech",
			puActCode: "Code schreiben",
			puActSleep: "Früh schlafen",
			puActMilkTea: "Milchtee",
			puActSlack: "Durchatmen",
			puActMeeting: "Meetings",
			puActSport: "Sport",
			puActTidy: "Desktop aufräumen",
			puActFeast: "Gut essen",
			islandPosition: "Position",
			islandPositionHint: "Bildschirmanker für Kapsel und aufgeklapptes Panel.",
			islandPositionCenter: "Mitte",
			islandPositionLeft: "Links",
			islandPositionRight: "Rechts",
			islandSize: "Größe",
			islandAnim: "Bewegung",
			islandAnimHint: "Voll behält alle Animationen; reduziert springt mit kurzen Übergängen; aus entfernt jede Bewegung.",
			islandAnimFull: "Voll",
			islandAnimReduced: "Reduziert",
			islandAnimOff: "Aus",
			islandHost: "Host",
			islandConfigNote: "Konfiguration: ~/.dsh/dsh-island-config.json",
			islandOffline: "Verbindung getrennt",
			islandConnecting: "Verbinden…",
			islandCollapse: "Einklappen",
			islandNoSessions: "Keine aktive Sitzung",
			islandCompleted: "Abgeschlossen",
			modulePlugin: "Plugin-Verwaltung",
			modulePluginHint: "Version, Updates und Laufzeitstatus dieses Plugins.",
			pluginHint: "Modulwahl, Update-Prüfung und Wallpaper-Status sind hier gebündelt.",
			moduleMarket: "Island-Plugin-Markt",
			marketHint: "Optionale Plugins aus den Konzeptskizzen: Nichts wird installiert oder ausgeführt, bis du es aktivierst.",
			marketSearch: "Plugins suchen…",
			marketCatAll: "Alle",
			marketCatIsland: "Island",
			marketCatTool: "Werkzeuge",
			marketCatFun: "Spiel",
			marketCatIntegrate: "Integrationen",
			marketStatusPlanned: "Geplant",
			marketComingSoon: "Demnächst",
			marketEmpty: "Keine passenden Plugins",
			marketCount: "{n} optionale Plugins",
			marketPomodoro: "Pomodoro-Timer",
			marketPomodoroDesc: "Fokus-Timer auf der Insel: Intervalle und heutige Pomodoro-Zahl.",
			marketPerf: "Leistungsmonitor",
			marketPerfDesc: "CPU / GPU / Speicher / Netzwerk / Datenträger, auf der Insel einzeilig eingeklappt.",
			marketAudio: "Audio-Monitor",
			marketAudioDesc: "Laufende Medien, Fortschritt und Lautstärke gängiger Player.",
			marketCheckin: "Täglich einchecken",
			marketCheckinDesc: "Tägliches Orakel mit Glück, Gutem und Schlechtem sowie Serie.",
			marketMindmap: "Mindmap",
			marketMindmapDesc: "Tippe /mind im Chat und die Insel zeigt automatisch eine Mindmap.",
			marketNotify: "Systembenachrichtigungen",
			marketNotifyDesc: "Sammelt Meldungen aus Windows, QQ, WeChat, DingTalk und Feishu.",
			marketAi: "KI-Zugang",
			marketAiDesc: "Lokales Modell-Chatfenster auf dem Desktop, mit Screenshot und Bereichsauswahl.",
			marketDownload: "Multithread-Downloader",
			marketDownloadDesc: "Link einfügen und mehrthreadig laden; Fortschritt und Tempo auf der Insel.",
			marketCanvas: "Zeichenfläche",
			marketCanvasDesc: "Auf der Insel skizzieren und entwerfen, mit Auto-Korrektur und Farbwahl.",
			marketFun: "Spiele",
			marketFunDesc: "Minesweeper, Memory und Sprichwort-Kette für die Wartezeit.",
			marketUpload: "Plugin-Upload",
			marketUploadDesc: "Eigene Dynamic-Island-Plugins hochladen und teilen.",
			marketElevate: "Systemrechte",
			marketElevateDesc: "Zeigt die Insel als systemweites, immer sichtbares Overlay direkt auf dem Desktop (unabhängig vom DSH-Fenster).",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "DSH sieht deinen Desktop: Screenshots und Bildschirmaufnahme.",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "DSH steuert Maus und Tastatur.",
			moduleLocked: "Installiere die elysia395-Wallpaper-Engine, dann erscheint hier die Kompatibilitätsoption.",
			wallpaper: "Desktop-Wallpaper synchronisieren",
			wallpaperHint: "Erfasst den aktuellen Desktop (inkl. Wallpaper-Engine-Wallpaper); liegt eine andere App hinter diesem Fenster, wird ihr verdeckter Teil mit einbezogen.",
			blur: "Hintergrund-Unschärfe",
			saturation: "Hintergrund-Sättigung",
			tint: "Glas-Tönung",
			veil: "Froststärke",
			veilHint: "Niedriger wirkt klarer (fast nacktes Glas), höher stärker gefrostet; bei zu wenig Textkontrast auf hellem Wallpaper etwas erhöhen.",
			dim: "Wallpaper abdunkeln",
			flow: "Flow-Effekt",
			flowHint: "Stärke von Brechung, Dispersion und wandernden Glanzlichtern.",
			sourceLabel: "Hintergrundquelle",
			sourceHint: "„Echter Desktop“ bildet den Desktop 1:1 in Bildschirmkoordinaten ab (inkl. Symbole); „Nur Wallpaper“ nimmt das Wallpaper ohne Symbole.",
			sourceDesktop: "Echter Desktop (mit Symbolen)",
			sourceWallpaper: "Nur Wallpaper (ohne Symbole)",
			refreshNow: "Jetzt aktualisieren",
			reset: "Zurücksetzen",
			status: "Wallpaper-Status",
			ready: "Synchronisiert",
			missing: "Kein Wallpaper gefunden",
			error: "Lesen fehlgeschlagen",
			off: "Deaktiviert",
			unknown: "—",
			version: "Version",
			moveHint: "Bewege den Zeiger über das Fenster, um die Glanzlichter im Glas zu sehen.",
			perf: "Leistungsschutz",
			fps: "Max. FPS",
			fpsHint: "Auf iGPUs sind 30 die sichere Wahl; „Unbegrenzt“ nur auf Desktop-dGPUs.",
			autoScale: "Dynamische Auflösung",
			renderMode: "Renderer",
			renderModeHint: "WebGL ist am kompatibelsten; WebGPU braucht GPU-/Browser-Support. Beide machen die Gauß-Unschärfe im Shader.",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "Anti-aliasing (SSAA)",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL (empfohlen)",
			renderWebgpu: "WebGPU (experimentell)",
			webgpuUnavailable: "WebGPU ist hier nicht verfügbar; automatisch zurück auf WebGL gewechselt.",
			autoScaleHint: "Senkt bei hohen Frame-Zeiten die Shader-Auflösung und stellt sie wieder her, sobald es flüssig läuft.",
			unlimited: "Unbegrenzt",
			staticMode: "Grafikfehler: statischer halbtransparenter Fallback aktiv. Nach dem Abkühlen „Erneut versuchen“ drücken, um Liquid Glass zurückzuholen.",
			autoDisabled: "Zwei GPU-Fehler in Folge: Liquid Glass wurde automatisch deaktiviert. Erst nach dem Abkühlen wieder manuell einschalten.",
			retry: "Erneut versuchen",
			noticeClose: "Verstanden",
			renderer: "Render-Modus",
			running: "In Bewegung",
			idleState: "Bei Bedarf",
			pausedState: "Pausiert",
			frozen: "Eingefroren (statisch)",
			scale: "Renderauflösung",
			frames: "Frames gesamt",
			hardware: "GPU",
			hardwareHint: "Wird beim Start unbemerkt gelesen (WEBGL_debug_renderer_info), nur um das Leistungsprofil zu wählen; verlässt niemals das Gerät.",
			preset: "Intelligentes Profil",
			presetHint: "Wählt anhand der GPU ein Leistungsprofil; Umschalten ändert nur FPS, Renderer und Auflösungsgrenze, nicht Wallpaper oder Optik.",
			presetAuto: "Auto (folgt GPU)",
			presetIgpu: "iGPU (sicher)",
			presetBalanced: "dGPU (ausgewogen)",
			presetBeast: "High-End (entfesselt)",
			tier_igpu: "iGPU",
			tier_balanced: "Einstiegs-GPU",
			tier_beast: "High-End-GPU",
			tier_unknown: "Unbekannte GPU",
			igpuNotice: "iGPU erkannt. Leistungsschutz aktiviert: 30 FPS, dynamische Auflösung.",
			balancedNotice: "Dedizierte GPU erkannt. Ausgewogener Modus aktiv: 60 FPS mit dynamischer Auflösung.",
			beastNotice: "High-End-GPU erkannt. Entfesselter Modus aktiv: WebGPU mit hoher FPS-Grenze.",
			presetClamped: "Dieses Profil überschreitet den sicheren Bereich deiner GPU und wurde auf die Schutz-Konfiguration zurückgesetzt.",
			fpsWarn: "Über 40 FPS wird eine iGPU nur heißer, nicht flüssiger.",
			behind: "Verdeckte Fenster einbeziehen",
			behindHint: "An: Apps hinter dem Fenster werden mit in den Hintergrund aufgenommen und scheinen durchs Glas (+0,3–0,8 s pro Aufnahme); aus: nur der Desktop.",
			ink: "Textfarbe",
			inkHint: "Wählt Schwarz oder Weiß anhand der Hintergrundhelligkeit; eine manuelle Wahl bleibt respektiert und wird nie überschrieben.",
			inkHintWeb: "Aus der Wallpaper-Vorschau entnommen (Seitenpixel sind nicht lesbar)",
			inkAuto: "Auto (nach Hintergrundhelligkeit)",
			inkDark: "Dunkler Text",
			inkLight: "Heller Text",
			updateGroup: "Updates & Downloads",
			updateHint: "Fragt npm, GitHub und git nach der neuesten Version; „Download“ öffnet die jeweilige Seite.",
			checkUpdate: "Nach Updates suchen",
			diagGroup: "Diagnoseprotokoll",
			diagHint: "Beim Test auf einem anderen Rechner: einmal exportieren, eine Logdatei mit Versionen, Hardware, Wallpaper-Status und Seiten-Snapshot erzeugen und zurückschicken.",
			exportLog: "Protokoll exportieren",
			exporting: "Wird exportiert…",
			copyLog: "Protokoll kopieren",
			logSaved: "Gespeichert unter",
			logCopied: "In die Zwischenablage kopiert.",
			logHostOnly: "Der Seiten-Snapshot konnte nicht mitgesendet werden; das Protokoll enthält nur die Host-Hälfte.",
			logHostMissing: "Die Export-Route ist noch nicht geladen (Desktop-App neu starten), daher wurde stattdessen der Seiten-Snapshot heruntergeladen:",
			checking: "Wird geprüft…",
			updateCurrent: "Aktuelle Version",
			updateUpToDate: "Aktuell",
			updateAvailable: "Update verfügbar",
			updateFailed: "Prüfung fehlgeschlagen",
			updateNotPublished: "Noch nicht veröffentlicht",
			updateTimeout: "Netzwerk-Timeout",
			updateUnreachable: "Nicht erreichbar",
			download: "Herunterladen",
			updateInstallHint: "Auf anderem Rechner installieren: Plugin-Manager → Installieren → dsh-theme-engine.",
			sourceWe: "Wallpaper-Engine-Projekt",
			sourceFile: "Lokale Datei",
			wePick: "Wallpaper",
			weGroup: "Wallpaper-Zentrale (Wallpaper Engine)",
			weHint: "Liest die lokale Steam-/Wallpaper-Engine-Bibliothek: Videowallpaper können direkt als Glashintergrund dienen; Szenen- und Web-Wallpaper werden von WE abgespielt und kommen über die Live-Desktop-Aufnahme ins Glas.",
			weNoEngine: "Wallpaper Engine ist nicht installiert: Eigenschaften und lokale Dateien unten funktionieren trotzdem, die Bibliothek erscheint nicht.",
			weHintAlign: "Ausrichtung, Position, Spiegeln und Wiedergabetempo betreffen nur die Glasebene; die Einstellungen von Wallpaper Engine bleiben unberührt.",
			weAlignPixel: "Pixel (1:1)",
			wePropMute: "Stumm",
			wePropMuteHint: "Wallpaper starten stumm; Lautstärke erhöhen und Stumm ausschalten, um sie zu hören.",
			wePropAudio: "Systemaudio",
			wePropAudioHint: "Audioreaktive Wallpaper brauchen den System-Mix. Aktivieren sendet 128 Spektralbänder in die Seite; wird die Aufnahme abgelehnt, nutzt die Seite ihren eingebauten Sweep.",
			weAudioStart: "Aktivieren",
			weAudioStop: "Stoppen",
			weAudioLive: "Verbunden",
			weAudioDenied: "Abgelehnt",
			weAudioAsking: "Anfrage läuft",
			weAudioIdle: "Inaktiv",
			weAudioStale: "DSH neu starten",
			wePropReset: "Eigenschaften zurücksetzen",
			weOwnProps: "Wallpaper-Parameter",
			weOwnHint: "Diese Steuerelemente stammen aus der project.json des Wallpapers und entsprechen dem „Eigenschaften“-Panel von Wallpaper Engine; Änderungen werden live übertragen.",
			weOwnScheme: "Farbschema",
			wePanelShow: "Eigenes Einstellungsfenster des Wallpapers anzeigen",
			wePanelShowHint: "Standardmäßig eingeklappt. Die Schublade des Wallpapers liegt über dem Chat; nur öffnen, wenn du seine Parameter brauchst.",
			wePresetName: "Preset-Name",
			wePresetDelete: "Löschen",
			wePresetEmpty: "Noch keine Presets: Eigenschaften einstellen, benennen und speichern.",
			weShareHint: "Hier liegt das Preset-JSON: zum Weitergeben kopieren oder fremdes JSON einfügen und importieren.",
			weImport: "Importieren",
			weJsonBad: "Dieses JSON ließ sich nicht lesen; prüfen und erneut versuchen.",
			weStorePage: "Wallpaper Engine (Steam-Shop)",
			weMissing: "Wallpaper Engine nicht gefunden",
			weRunning: "Wallpaper Engine läuft",
			weNotRunning: "Wallpaper Engine läuft nicht",
			weCurrent: "Aktuell:",
			weRefresh: "Bibliothek aktualisieren",
			weLoading: "Wird gelesen…",
			weStore: "Watt-Beschleuniger (Microsoft Store)",
			weSearch: "Wallpaper suchen…",
			weFilter_all: "Alle",
			weFilter_video: "Video",
			weFilter_scene: "Szene",
			weFilter_web: "Web",
			weType_video: "Video",
			weType_scene: "Szene",
			weType_web: "Web",
			weType_other: "Sonstiges",
			weType_app: "App",
			weGold: "Wallpaper-Engine-Gold-Badge",
			weEmpty: "Kein Wallpaper passt zum aktuellen Filter.",
			weApplied: "Als Glas-Hintergrund übernommen.",
			weApply: "Als Glas-Hintergrund nutzen",
			weInUse: "In Verwendung",
			weScenePlay: "Mit WebWallGL abspielen",
			weSwitching: "Wird gewechselt…",
			weSwitched: "Wallpaper Engine hat gewechselt; das Glas folgt dem Live-Desktop.",
			weSwitchFailed: "Wechsel fehlgeschlagen: ",
			weOpenInWe: "In WE wechseln",
			weScenePlayHint: "Szenen spielt Wallpaper Engine; hier wird WE zum Wechseln angewiesen, das Glas folgt dem Live-Desktop statt eines Standbilds.",
			weSceneEngineHint: "Wird live von der integrierten WebWallGL-Engine gerendert (Teilmenge: Bilder, Text, Partikel, gängige Shader und Effekte; Modelle, Puppets und vollständige SceneScript-Semantik werden nicht unterstützt).",
			wePreviewOnly: "Szenen- und Web-Wallpaper haben kein lesbares Bild; hier erscheint die Vorschau – am Desktop wird nichts geändert.",
			wePreviewNone: "Dieser Eintrag hat weder Vorschaubild noch direkt lesbare Videodatei.",
			weSceneUnsupported: "Die Szene konnte von der integrierten Engine nicht geladen werden; statische Vorschau wird angezeigt (kein Rückfall auf Desktop-Aufnahme).",
			weScenePartial: "Wiedergabe mit der Lite-Engine; einige Ebenen oder Effekte werden nicht unterstützt. Details in der Konsole.",
			weSceneScripts: "Szenenskripte erlauben",
			weSceneScriptsHint: "Skripte laufen im Seitenkontext, nicht in einer Sicherheits-Sandbox. Nur für vertrauenswürdige Szenen aktivieren.",
			weSceneFlag: "WE-SZENE",
			weWebOpening: "Web-Wallpaper-Sandbox wird vorbereitet…",
			weWebApplied: "Das Web-Wallpaper läuft in einer Sandbox; der Glaseffekt liegt darüber.",
			weWebFailed: "Web-Wallpaper ließ sich nicht öffnen: keine nutzbare index.html. Zurückgesetzt.",
			weGlassGroup: "Glas-Optik",
			modesGroup: "Darstellungsmodi",
			modesIndependentHint: "Jeder Modus speichert eigene Werte: Änderungen im hellen Modus wirken nie auf den dunklen.",
			modeResetColor: "Farbe zurücksetzen",
			modeSampledColor: "Aktuelle Hauptfarbe",
			modeResample: "Farbe neu ermitteln",
			modesHint: "Lässt die Glasfarbe dem Wallpaper folgen oder setzt sie manuell; betrifft nur die Glasflächen, nicht das DSH-Theme.",
			mode_auto: "Theme folgen",
			mode_light: "Hell",
			mode_dark: "Dunkel",
			mode_custom: "Eigene Farbe",
			mode_intelligent: "Intelligente Farbwahl",
			modeHint_auto: "Glas folgt dem hellen/dunklen DSH-Theme (aktuelles Verhalten).",
			modeHint_light: "Immer helles Glas.",
			modeHint_dark: "Immer dunkles Glas.",
			modeHint_custom: "Erzeugt die Glas-Palette aus der Farbe darunter.",
			modeHint_intelligent: "Erzeugt die Glas-Palette aus der Hauptfarbe des aktuellen Wallpapers.",
			modeCustomColor: "Glasfarbe",
			modeAutoInvert: "Immer dunkles Glas",
			modeAutoInvertHint: "Behält dunkles Glas auch auf hellem Wallpaper: dunkle Flächen, heller Text; der Frost wird nur so weit verstärkt, wie es für lesbaren Text nötig ist, statt weiße Karten zu malen. Aus folgt dem DSH-Theme.",
			browserRoots: "Laufwerke",
			browserUp: "Übergeordnet",
			browserEmpty: "Keine nutzbare Mediendatei hier.",
			audioGroup: "Klang",
			audioHint: "Gibt dem Glas eine Stimme: Wallpaper Engine kann eigenes Audio abspielen, oder hier eine lokale Playlist hinzufügen und das Liquid auf den Beat reagieren lassen.",
			audioEnable: "Lokales Audio abspielen",
			audioPlaylist: "Wiedergabeliste",
			audioPlaylistHint: "Unterstützt mp3 / flac / wav / ogg / m4a / aac / opus; der Reihe nach in Schleife.",
			audioAdd: "Audio hinzufügen",
			audioEmpty: "Noch keine Audiodatei.",
			audioRate: "Wiedergabetempo",
			audioVolume: "Lautstärke",
			audioReactive: "Audioreaktiv",
			audioReactiveHint: "Schickt Audioenergie an den Shader, damit die Flüssigkeit im Takt pulsiert (Bass deutlicher).",
			audioSystem: "Systemaudio",
			audioSystemHint: "Nimmt auf, was der Rechner abspielt, für den Reaktiv-Effekt (Browser-Freigabe nötig); wird nicht doppelt abgespielt.",
			audioSystemOn: "Systemaudio aktivieren",
			audioSystemOff: "Systemaudio deaktivieren",
			audioTest: "Anhören",
			audioBlocked: "Der Browser hat Autoplay blockiert; auf „Anhören“ tippen, um zu starten.",
			audioSystemDenied: "Freigabe für Systemaudio abgebrochen.",
			audioFailed: "Audio konnte nicht geladen werden.",
			elysiaLabel_scrim: "Abdunkelung",
			elysiaLabel_border: "Rahmen",
			elysiaLabel_blur: "Glas-Unschärfe",
			elysiaLabel_wallpaperBlur: "Wallpaper-Unschärfe",
			elysiaLabel_backgroundBrightness: "Helligkeit",
			elysiaLabel_backgroundContrast: "Kontrast",
			elysiaLabel_backgroundSaturate: "Sättigung",
			elysiaLabel_wallpaperOpacity: "Wallpaper-Deckkraft",
			elysiaLabel_objectFit: "Einpassung",
			elysiaLabel_flip: "Spiegeln",
			elysiaLabel_contentRatingFilter: "Altersfreigabe",
			elysiaLabel_typeFilter: "Typfilter",
			elysiaLabel_playbackRate: "Wiedergabetempo",
			elysiaLabel_videoVolume: "Lautstärke",
			elysiaLabel_videoAudioEnabled: "Video-Ton",
			elysiaLabel_fpsCap: "FPS-Grenze",
			elysiaLabel_sceneLive: "Live-Szene",
			elysiaLabel_sceneLiveFps: "Szenen-FPS",
			elysiaLabel_liveBootDelay: "Startverzögerung",
			elysiaLabel_audioSource: "Audioquelle",
			elysiaLabel_adapterTarget: "Adapter-Ziel",
			elysiaLabel_mediaIntegration: "Medienintegration",
			elysiaLabel_mediaLyricsOnline: "Online-Liedtexte",
			elysiaLabel_pauseOnHidden: "Pause bei versteckt",
			elysiaLabel_pauseOnBlur: "Pause bei Fokusverlust",
			elysiaLabel_pauseOnBattery: "Pause im Akkubetrieb",
			elysiaLabel_glassAlpha: "Glas-Deckkraft",
			elysiaLabel_glassColor: "Glasfarbe",
			elysiaLabel_accent: "Akzentfarbe",
			elysiaLabel_themeFollow: "Theme folgen",
			elysiaLabel_glassWindow: "Fensterglas",
			elysiaLabel_edgeCompat: "Kantenkompatibilität",
			elysiaLabel_sidebarGlass: "Seitenleisten-Glas",
			elysiaLabel_sidebarBlur: "Seitenleisten-Unschärfe",
			elysiaLabel_sidebarAlpha: "Seitenleisten-Deckkraft",
			elysiaLabel_sidebarContentAlpha: "Inhalts-Deckkraft der Seitenleiste",
			elysiaLabel_leftSidebarGlass: "Glas der linken Leiste",
			elysiaLabel_sidebarColor: "Seitenleisten-Farbe",
			elysiaLabel_sidebarContentColor: "Inhaltsfarbe der Seitenleiste",
			elysiaLabel_caretColor: "Cursorfarbe",
			elysiaLabel_rotationEnabled: "Automatisch wechseln",
			elysiaLabel_rotationGroupId: "Wechselgruppe",
			elysiaLabel_rotationGroups: "Wechselgruppen",
			elysiaLabel_hiddenIds: "Versteckte Wallpaper",
			elysiaLabel_userProps: "Benutzereigenschaften",
			elysiaLabel_pickerLayout: "Auswahl-Layout",
			elysiaLabel_switchTransition: "Übergang beim Wechsel",
			elysiaLabel_switchTransitionDir: "Übergangsrichtung",
			elysiaLabel_switchTransitionSpeed: "Übergangstempo",
			elysiaLabel_rotationSeeded: "Wechsel-Seed",
			elysiaLabel_sceneLiveFailures: "Szenen-Fehler",
			elysiaLabel_fontCustom: "Eigene Schrift",
			elysiaLabel_ropeShown: "Seil sichtbar",
			elysiaLabel_ropeForm: "Seilform",
			elysiaLabel_ropeScale: "Seilgröße",
			elysiaLabel_noticeSeen: "Hinweis gelesen",
			crashTitle: "Theme Engine: Oberfläche konnte nicht gerendert werden",
			crashHint: "Bitte den Fehlertext oben an den Maintainer schicken, ich behebe es anhand des Stacktraces.",
			weNoWallpaper: "Stelle in den Systemeinstellungen ein Desktop-Wallpaper ein und aktualisiere dann hier.",
			audioErrNoWebAudio: "Web Audio wird in dieser Umgebung nicht unterstützt.",
			audioErrSystemUnsupported: "Systemaudio-Aufnahme wird in dieser Umgebung nicht unterstützt.",
			audioErrNoTrack: "Keine Audiospur erfasst. Bitte „Systemaudio teilen“ auswählen.",
			islandPerfCores: "Kerne",
			islandPerfCoresEmpty: "Noch keine Kern-Daten (LHM-Sampling nötig)",
			puCanvasHint: "Gespeicherte Leinwand wählen oder neu anlegen; das Zeichnen öffnet in einem eigenen Fenster halb so groß wie DSH.",
			puCanvasOpen: "Leinwand öffnen",
			puCanvasBlank: "Leer",
			puCanvasExport: "Speichern unter",
			puCanvasDelete: "Löschen",
			puCanvasNone: "Noch keine Leinwände",
			puCanvasNew: "Neue Leinwand",
			puCanvasImport: "Lokal öffnen",
			puCanvasExported: "Gespeichert unter",
			marketDevTitle: "Entwicklerwerkzeuge · Plugin-Upload",
			marketDevChip: "Kein Plugin",
			marketDevSwitch: "Aktivieren",
			marketDevHint: "Kopiere den Prompt unten an eine KI, damit sie Insel-Plugin-Konfigurationen erstellt; Import über das Export-/Importformat.",
			marketDevPrompt: "Prompt für KI",
			marketDevCopy: "Prompt kopieren",
			marketDevCopied: "Kopiert ✓",
			islandMaterialGlass: "Milchglas",
			islandMaterialCustom: "Eigenes Hintergrundbild",
			islandMaterialCustomColor: "Benutzerdefinierte Hintergrundfarbe",
			islandMaterialCustomColorHint: "Der Algorithmus leitet aus dieser Farbe einen Aurora-/Glow-Hintergrund ab.",
			islandBgImage: "Eigenes Hintergrundbild",
			islandBgImageHint: "Bild als Insel-Hintergrund wählen; App- und Desktop-Insel teilen es, proportional mit Ausschnittanker gezeichnet.",
			islandBgVideo: "Video",
			islandBgChoose: "Bild wählen…",
			islandBgReplace: "Bild ersetzen…",
			islandBgClear: "Entfernen",
			islandBgUploading: "Wird hochgeladen…",
			islandBgInvalid: "Bild konnte nicht gelesen werden (PNG / JPG / WebP / GIF / BMP)",
			islandBgTooLarge: "Bild ist zu groß (max. 40 MB)",
			islandBgFit: "Skalierungsmodus",
			islandBgFitHint: "Füllen füllt die ganze Insel; Einpassen zeigt das ganze Bild mit Glas ringsum.",
			islandBgFitCover: "Füllen (Ausschnitt)",
			islandBgFitContain: "Einpassen",
			islandBgDim: "Hintergrund abdunkeln",
			islandBgZoom: "Ausschnitt-Zoom",
			islandBgCrop: "Ausschnittposition",
			islandBgCropHint: "Der sichtbare Bereich wächst/schrumpft um den Ausschnittanker; ziehen zum Anpassen.",
			islandBgCropOpen: "Bereich anpassen…",
			islandBgCropTitle: "Hintergrund-Ausschnitt anpassen",
			islandBgCropHelp: "Ziehen · Mausrad zoomt · durchgezogen eingeklappt / gestrichelt ausgeklappt",
			islandBgCropReset: "Zurücksetzen",
			islandBgCropCancel: "Abbrechen",
			islandBgCropApply: "OK"
		};
		const es = {
			section: "Motor de temas",
			title: "Motor de temas",
			look: "Aspecto",
			renderGroup: "Renderizado y estado",
			intro: "Un solo complemento, tres módulos de fondo: Liquid Glass integrado, Wallpaper Engine y compatibilidad con elysia395. Se excluyen entre sí; la isla dinámica puede activarse por separado.",
			enable: "Activar el Motor de temas",
			weTabInstalled: "Instalados",
			weTabDiscover: "Descubrir",
			weTabWorkshop: "Taller",
			weTabDisabled: "Esta versión solo muestra los fondos instalados",
			weFilterResults: "Resultados filtrados",
			weProps: "Propiedades",
			wePropColor: "Color del tema",
			wePropColorAuto: "Seguir el fondo",
			wePropVolume: "Volumen",
			wePropSpeed: "Velocidad de reproducción",
			wePropAlign: "Alineación",
			wePropOffset: "Posición",
			wePropFlip: "Voltear",
			wePropFilter: "Filtro de imagen",
			wePropColorOptions: "Mostrar opciones de color",
			wePresets: "Tus preajustes",
			wePresetLoad: "Cargar",
			wePresetSave: "Guardar",
			wePresetSaved: "Preajuste guardado en este equipo.",
			wePresetLoaded: "Preajuste local cargado.",
			weApplyAll: "Aplicar a todos los fondos",
			weShare: "Compartir JSON",
			weShareDone: "JSON para compartir generado (demostración de la interfaz).",
			weSelectHint: "Elige un fondo a la izquierda y verás sus propiedades a la derecha.",
			wePlaylist: "Lista de reproducción",
			wePlaylistHint: "La lista de reproducción la gestiona Wallpaper Engine.",
			weRead: "Leer",
			weReadHint: "La lectura la gestiona Wallpaper Engine.",
			weSave: "Guardar",
			weConfig: "Configuración",
			weConfigHint: "Para más ajustes, abre Wallpaper Engine.",
			weAdd: "Añadir fondo",
			weEditor: "Abrir el editor de fondos",
			weConfirm: "Confirmar",
			weCancel: "Cancelar",
			weAlignCover: "Cubrir",
			weAlignContain: "Contener",
			weAlignStretch: "Estirar",
			weAlignCenter: "Centrar",
			weFilterNone: "Ninguno",
			weFilterMono: "Blanco y negro",
			weFilterWarm: "Cálido",
			moduleTitle: "Módulos de fondo",
			moduleHint: "El fondo de cristal líquido, el motor de fondos y la compatibilidad con elysia395 se excluyen: activa solo uno. La isla dinámica es independiente y puede convivir con cualquier módulo.",
			moduleGlass: "Fondo de cristal líquido",
			moduleGlassHint: "Renderizado integrado: captura del escritorio en vivo + cristal líquido gaussiano de 13 pasos",
			moduleWallpaper: "Motor de fondos",
			moduleWallpaperHint: "Lee la biblioteca de fondos de Wallpaper Engine y la reproduce en vivo",
			moduleElysia: "Compatibilidad con el motor de fondos elysia395",
			moduleElysiaHint: "Incrusta su propio panel de ajustes; lo que cambies aquí cambia su configuración.",
			elysiaPanelLoading: "Leyendo el panel de ajustes de elysia395…",
			elysiaPanelMissing: "No se encontró ningún panel de ajustes registrado por elysia395. Comprueba que el complemento esté activado y pulsa Actualizar.",
			elysiaPanelError: "No se pudo leer el panel: ",
			elysiaProfile: "Perfil: ",
			elysiaRestart: "El complemento está instalado, pero su capa de fondos solo se carga al reiniciar DSH; si activas ambos, cada uno dibuja su propia capa.",
			elysiaMissing: "No se encontró el complemento del motor de fondos en las dependencias del perfil ni en node_modules.",
			elysiaSettings: "Valores de ajustes",
			elysiaReadonly: "Aquí solo se muestran los ajustes actuales de elysia395, sin escribir nada; para cambiarlos, abre su propio panel de ajustes.",
			elysiaConfig: "Archivo de configuración",
			elysiaWallpaper: "Fondo actual",
			elysiaItems: "Ajustes",
			elysiaUpdated: "Última modificación",
			elysiaRefresh: "Actualizar",
			elysiaOn: "Activado",
			elysiaOff: "Desactivado",
			elysiaNoConfig: "El complemento está instalado, pero todavía no hay un archivo de configuración legible; aparecerá aquí cuando guarde los ajustes una vez.",
			elysiaReadError: "No se pudo leer el archivo de configuración: ",
			elysiaLegacy: "Este es el formato de configuración antiguo; se muestra con la estructura actual.",
			elysiaGroupLook: "Imagen",
			elysiaGroupPlayback: "Reproducción",
			elysiaGroupGlass: "Cristal y tema",
			elysiaGroupLibrary: "Biblioteca de fondos",
			elysiaGroupOther: "Otros",
			moduleIsland: "Isla dinámica",
			moduleIslandHint: "Módulo independiente que puede convivir con los demás",
			wallpaperGlassHint: "El desenfoque del fondo, la saturación, el tinte del cristal, la densidad de la escarcha, el oscurecido y el flujo líquido son parámetros de la capa de cristal; el motor de fondos y el cristal líquido comparten esa capa, así que se ajustan en «Fondo de cristal líquido».",
			wallpaperGlassJump: "Ir a ajustar el aspecto del cristal",
			appearanceSharedHint: "Los parámetros de aspecto se guardan por módulo: aquí ajustas el del módulo actual (cristal líquido o motor de fondos); cambiar de módulo no afecta al otro.",
			moduleWeGlass: "Activar el cristal líquido",
			moduleWeGlassHint: "Si lo desactivas, el motor de fondos muestra el fondo original sin el efecto de cristal líquido.",
			moduleIslandNote: "La isla dinámica es una capa de proyección sobre Harness; el host gestiona el estado y el puente de aprobaciones, y aquí solo se presenta e interactúa.",
			islandTitle: "Isla dinámica",
			islandIdle: "En espera",
			islandIdleHint: "Todas las sesiones inactivas",
			islandRunning: "En ejecución",
			islandAwaiting: "Pendiente",
			islandCurrent: "Actual",
			islandUnread: "Sin leer",
			islandSubagents: "Subagentes",
			islandSessions: "Sesiones",
			islandRuntime: "Estado de ejecución",
			islandCards: "Diseño de tarjetas",
			islandCardsAll: "Todo",
			islandCardsScroll: "Desplazar",
			islandCardsGroup: "Agrupado",
			islandDeckUsed: "Usado",
			islandDeckLeft: "Restante",
			islandDeckInput: "Entrada",
			islandDeckOutput: "Salida",
			islandDeckCacheMiss: "Fallo de caché",
			islandDeckPrev: "Paso anterior",
			islandDeckNow: "Este paso",
			islandDeckNoApproval: "Sin aprobación en este turno",
			islandDeckScroll: "Desliza para cambiar",
			islandPeak: "Hora punta",
			islandOffPeak: "Fuera de punta",
			islandPeakHint: "Hora de Pekín: entre semana 00:30–08:30 y fines de semana son valle; el resto es punta; el número indica el tiempo hasta el próximo cambio.",
			islandApiBalance: "Saldo de API",
			islandApiBalanceHint: "Sin fuente de saldo; muestra —",
			islandDiffTitle: "Detalles del cambio",
			islandDiffAdded: "Añadido",
			islandDiffRemoved: "Eliminado",
			islandDiffEmpty: "No hay cambios que mostrar",
			islandDeckTotal: "Total",
			islandPhaseRun: "Ejecutando comando",
			islandPhaseEdit: "Editando archivo",
			islandPhaseRead: "Viendo archivo",
			islandPhaseWait: "Esperando",
			islandPhaseBrowse: "Búsqueda web",
			islandPhaseApproval: "Esperando aprobación",
			islandPhaseDone: "Generado",
			islandPhaseIdle: "Inactivo",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "Plataforma abierta",
			islandLinkPlugins: "Complementos",
			islandLinkTheme: "Theme Engine",
			islandLinkFull: "Versión completa",
			islandCalendar: "Calendario",
			islandCalendarToday: "Hoy",
			islandWeather: "Tiempo",
			islandWeatherForecast: "Previsión de 7 días",
			islandWeatherLoading: "Cargando el tiempo…",
			islandWeatherEmpty: "Sin datos del tiempo",
			islandFeels: "Sensación",
			islandHumidity: "Humedad",
			islandWind: "Viento",
			islandWeatherCalendar: "Tiempo y calendario",
			islandWeatherCity: "Ciudad",
			islandWeatherCityHint: "Ciudad para el tiempo; vacío usa la ubicación de red",

			islandToolRead: "Leer",
			islandToolEdit: "Editar",
			islandToolWrite: "Escribir",
			islandToolRun: "Ejecutar",
			islandToolSearch: "Buscar",
			islandToolBrowse: "Navegar",
			islandToolDelegate: "Delegar",
			islandToolOther: "Acción",
			islandTurn: "Turno",
			islandStatusIdle: "Inactivo",
			islandStatusThinking: "Pensando",
			islandStatusToolRunning: "Ejecutando herramienta",
			islandStatusApproval: "Esperando aprobación",
			islandStatusInput: "Esperando respuesta",
			islandStatusCompleted: "Completado",
			islandStatusFailed: "Fallido",
			islandStatusCancelled: "Cancelado",
			islandApprovalTitle: "Requiere aprobación",
			islandApprovalOperation: "Operación",
			islandApprovalNoDetail: "La ventana principal no proporcionó detalles de los argumentos; lee el motivo arriba.",
			islandApprovalTruncated: "Contenido truncado",
			islandApprovalCommand: "Comando",
			islandApprovalPath: "Archivo",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "Consulta",
			islandApprovalCode: "Código",
			islandApprovalArguments: "Argumentos",
			islandOpenSession: "Abrir sesión",
			islandApprove: "Permitir una vez",
			islandReject: "Rechazar",
			islandQuestionTitle: "Necesita tu respuesta",
			islandSubmitAnswer: "Enviar respuesta",
			islandNoAnswer: "Elige o escribe una respuesta",
			islandCustomAnswer: "Respuesta personalizada…",
			islandAwaitingMain: "Resuélvelo en la ventana principal",
			islandActionAbove: "La acción pendiente está arriba",
			islandUsage: "Uso",
			islandToday: "Hoy",
			island7d: "Últimos 7 días",
			island30d: "Últimos 30 días",
			islandCacheHit: "Aciertos de caché",
			islandTools: "Herramientas",
			islandCost: "Coste estimado",
			islandCostUnknown: "Sin tabla de precios",
			islandContext: "Contexto",
			islandUsageNote: "El coste solo aparece tras configurar una tabla de precios; los tokens vienen de los registros de uso del host y se reparten por día local.",
			islandSystem: "Recursos del sistema",
			islandDisabled: "Desactivado",
			islandUnavailable: "No disponible",
			islandCPU: "CPU",
			islandMemory: "Memoria",
			islandProcess: "Procesos",
			islandGPU: "GPU",
			islandTemp: "Temperatura",
			islandCapabilities: "Capacidades y complementos",
			islandRefresh: "Actualizar",
			islandNative: "Subcomplementos nativos",
			islandPlugins: "Complementos cargados",
			islandNoPlugins: "No hay ningún manifiesto de complementos disponible",
			islandCapNote: "Otras proyecciones deberían crear sus entradas a partir de estos datos, sin fijar la interfaz de los complementos en el código.",
			islandFocus: "Temporizador de concentración",
			islandFocusHint: "Solo cuenta el tiempo pasivo con la ventana visible y enfocada; escribir o la generación del modelo no lo pausan.",
			islandFocusEnabled: "Activar el recordatorio de concentración",
			islandFocusEnabledHint: "Cuando se cumple el tiempo te avisa para que dejes la pantalla; si lo desactivas, el resto de la isla dinámica sigue funcionando.",
			islandFocusIdle: "Umbral de tiempo pasivo",
			islandFocusIdleHint: "Cuánto tiempo seguido hay que permanecer para recibir el aviso.",
			islandFocusRepeat: "Repetición automática",
			islandFocusRepeatHint: "Si nadie responde al aviso, reinicia un ciclo automáticamente; 0 lo desactiva.",
			islandFocusRepeatOff: "Desactivada",
			islandFocusStrict: "Modo estricto",
			islandFocusStrictHint: "Al cumplirse el tiempo cubre toda la pantalla y solo deja saltar el ciclo o salir del modo estricto.",
			islandFocusMinutes: "{n} min",
			islandFocusReminder: "Es hora de descansar",
			islandFocusReminderBody: "Llevas {n} minutos de permanencia pasiva en esta ventana de sesión.",
			islandFocusContinue: "Seguir este ciclo",
			islandFocusSkip: "Saltar",
			islandFocusSkipWarn: "Este tiempo seguirá contando como uso; ¿seguro que quieres saltarlo?",
			islandFocusConfirmSkip: "Confirmar y saltar",
			islandFocusCancel: "Cancelar",
			islandFocusRestart: "Reiniciar el tiempo",
			islandFocusRemaining: "Restante",
			islandFocusRounds: "Número de avisos",
			islandFocusStrictOn: "Modo estricto activado",
			islandFocusStrictTitle: "Es hora de dejar la pantalla",
			islandFocusStrictBody: "Llevas {n} minutos seguidos de permanencia pasiva. Termina la sesión que tengas entre manos y vuelve.",
			islandFocusSkipStrict: "Saltar este ciclo (reinicia 5 min)",
			islandFocusExitStrict: "Salir del modo estricto",
			islandFocusStrictFoot: "En el modo estricto no hay repetición automática; solo puedes saltar el ciclo o salir de él.",
			islandMaterial: "Material de la isla",
			islandMaterialHint: "La isla tiene sus propios parámetros de cristal, independientes del módulo de fondo: líquido muestrea el fondo de cristal líquido, escarcha es el panel mate integrado, y cambiar de fondo no altera estos valores.",
			islandMaterialMode: "Modo de material",
			islandMaterialModeHint: "Automático sigue el módulo de fondo activo; también puedes fijar líquido o escarcha.",
			islandMaterialAuto: "Automático (seguir fondo)",
			islandMaterialLiquid: "Cristal líquido",
			islandMaterialFrost: "Escarcha integrada",
			islandMaterialOpacity: "Densidad del cristal",
			islandMaterialBlur: "Desenfoque del fondo",
			islandMaterialSaturation: "Saturación del fondo",
			islandMaterialBrightness: "Brillo del fondo",
			islandMaterialHighlight: "Intensidad del reflejo",
			islandMaterialGrain: "Grano de escarcha",
			islandLayout: "Posición, tamaño y movimiento",
			islandLayoutHint: "Anclaje de la cápsula, su escala visual general y su presupuesto de movimiento.",
			islandTheme: "Tema de apariencia",
			islandThemeHint: "Superficie clara u oscura; Automático sigue el tema de la app DSH.",
			islandThemeAuto: "Seguir DSH",
			islandThemeLight: "Claro",
			islandThemeDark: "Oscuro",
			marketJump: "Mercado de plugins de la isla",
			marketJumpGo: "Abrir",
			marketJumpHint: "Plugins opcionales: Pomodoro, Monitor de rendimiento, Monitor de audio, Registro diario y más; nada instalado por defecto.",
			islandPerf: "Monitor de rendimiento",
			islandPerfLoad: "Carga",
			marketStatusReady: "Disponible",
			islandPerfCore: "Núcleos",
			islandPerfAvg: "media núcleos",
			islandPerfIGpu: "iGPU",
			islandPerfNetwork: "Red",
			islandPerfDisk: "Disco",
			islandPerfRead: "L",
			islandPerfWrite: "E",
			islandPerfOnboard: "soldada",
			islandPerfDetail: "Detalle",
			islandPerfSimple: "Simple",
			puStart: "Iniciar",
			puPause: "Pausar",
			puReset: "Reiniciar",
			puClear: "Borrar",
			puSave: "Guardar",
			puSend: "Enviar",
			puRestart: "Reiniciar",
			puSignIn: "Registrar",
			puSigned: "Registrado",
			puImport: "Importar",
			puExport: "Exportar",
			puShot: "Capturar pantalla",
			puAdmin: "Permisos de admin",
			puYes: "Sí",
			puNo: "No",
			puMin: "min",
			puTodayTomato: "Tomates hoy",
			puFocus: "Concentración",
			puBreak: "Descanso",
			puLuck: "Suerte de hoy",
			puStreak: "Racha",
			puDo: "Haz",
			puDont: "Evita",
			puNoMedia: "Nada sonando",
			puAudioPlaying: "Reproduciendo",
			puAudioPaused: "En pausa",
			puMinesweeper: "Buscaminas",
			puMemory: "Memoria",
			puIdiom: "Cadena de refranes",
			puMoves: "Movimientos",
			puWin: "¡Ganaste!",
			puLose: "¡Boom!",
			puIdiomBad: "No enlaza — prueba otra",
			puIdiomHint: "Escribe un refrán que empiece por el último carácter…",
			puNoNotice: "Sin notificaciones",
			puThickness: "Grosor",
			puSeeSaved: "Guardado en",
			puFailed: "Falló",
			puUploadHint: "Exporta o pega una configuración e importa",
			puCopied: "Copiado al portapapeles",
			puImported: "Importado",
			puImportBad: "Configuración no válida",
			puElevateHint: "Ventana flotante propia siempre encima del escritorio; arrastra para mover.",
			puSent: "Enviado",
			puUseHint: "Envía texto a la ventana activa tras 3 segundos",
			puDesktopStart: "Mostrar en el escritorio",
			puDesktopStop: "Cerrar isla de escritorio",
			puDesktopRunning: "En ejecución",
			puDesktopStopped: "Oculta",
			puFortuneGreat: "Gran suerte",
			puFortuneGood: "Buena suerte",
			puFortuneSmall: "Alguna suerte",
			puFortuneMinor: "Poca suerte",
			puFortuneBad: "Mala suerte",
			puActCode: "Programar",
			puActSleep: "Dormir pronto",
			puActMilkTea: "Té con leche",
			puActSlack: "Relajarse",
			puActMeeting: "Reuniones",
			puActSport: "Ejercicio",
			puActTidy: "Ordenar escritorio",
			puActFeast: "Buena comida",
			islandPosition: "Posición",
			islandPositionHint: "Anclaje en pantalla de la cápsula y su panel expandido.",
			islandPositionCenter: "Centro",
			islandPositionLeft: "Izquierda",
			islandPositionRight: "Derecha",
			islandSize: "Tamaño",
			islandAnim: "Movimiento",
			islandAnimHint: "Completo conserva todas las animaciones; reducido salta con transiciones cortas; apagado elimina todo el movimiento.",
			islandAnimFull: "Completo",
			islandAnimReduced: "Reducido",
			islandAnimOff: "Apagado",
			islandHost: "Host",
			islandConfigNote: "Configuración: ~/.dsh/dsh-island-config.json",
			islandOffline: "Conexión interrumpida",
			islandConnecting: "Conectando",
			islandCollapse: "Contraer",
			islandNoSessions: "No hay sesiones activas",
			islandCompleted: "Completado",
			modulePlugin: "Gestión de complementos",
			modulePluginHint: "Versión, actualización y estado de ejecución de este complemento.",
			pluginHint: "Aquí se reúnen la selección de módulos, la búsqueda de actualizaciones y el estado de los fondos.",
			moduleMarket: "Mercado de plugins de la isla",
			marketHint: "Plugins opcionales de los bocetos: nada se instala ni ejecuta hasta que lo actives.",
			marketSearch: "Buscar plugins…",
			marketCatAll: "Todos",
			marketCatIsland: "Isla",
			marketCatTool: "Herramientas",
			marketCatFun: "Juegos",
			marketCatIntegrate: "Integraciones",
			marketStatusPlanned: "Planeado",
			marketComingSoon: "Próximamente",
			marketEmpty: "No hay plugins que coincidan",
			marketCount: "{n} plugins opcionales",
			marketPomodoro: "Pomodoro",
			marketPomodoroDesc: "Temporizador de enfoque en la isla: intervalos y pomodoros de hoy.",
			marketPerf: "Monitor de rendimiento",
			marketPerfDesc: "CPU / GPU / memoria / red / disco, plegado en una línea en la isla.",
			marketAudio: "Monitor de audio",
			marketAudioDesc: "Medio en reproducción, progreso y volumen de los reproductores populares.",
			marketCheckin: "Registro diario",
			marketCheckinDesc: "Un oráculo diario: suerte, lo que conviene y tu racha.",
			marketMindmap: "Mapa mental",
			marketMindmapDesc: "Escribe /mind en el chat y la isla muestra un mapa mental.",
			marketNotify: "Notificaciones del sistema",
			marketNotifyDesc: "Reúne avisos de Windows, QQ, WeChat, DingTalk y Feishu.",
			marketAi: "Acceso a IA",
			marketAiDesc: "Ventana de chat con modelo local en el escritorio, con captura y selección.",
			marketDownload: "Descargador multihilo",
			marketDownloadDesc: "Pega un enlace y descarga en hilos; progreso y velocidad en la isla.",
			marketCanvas: "Pizarra",
			marketCanvasDesc: "Dibuja y borra en la isla con corrección automática y colores.",
			marketFun: "Juegos",
			marketFunDesc: "Buscaminas, memoria y cadena de modismos para la espera.",
			marketUpload: "Subir plugins",
			marketUploadDesc: "Sube y comparte plugins de Dynamic Island que hayas creado.",
			marketElevate: "Elevar al sistema",
			marketElevateDesc: "Muestra la isla como una ventana superpuesta siempre visible directamente en el escritorio (independiente de la ventana de DSH).",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "Que DSH vea tu escritorio: capturas y grabación de pantalla.",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "Que DSH controle el ratón y el teclado.",
			moduleLocked: "Al instalar el motor de fondos elysia395, aparecerá aquí la opción de compatibilidad.",
			wallpaper: "Sincronizar el fondo de escritorio",
			wallpaperHint: "Captura el escritorio actual (incluidos los fondos animados de Wallpaper Engine); si hay otra aplicación detrás de la ventana, también se compone la parte que queda oculta.",
			blur: "Desenfoque del fondo",
			saturation: "Saturación del fondo",
			tint: "Tinte del cristal",
			veil: "Densidad de la escarcha",
			veilHint: "Cuanto más bajo, más transparente (casi cristal desnudo); cuanto más alto, más esmerilado. Súbelo un poco cuando el texto no se lea bien sobre un fondo claro.",
			dim: "Oscurecer el fondo",
			flow: "Flujo líquido",
			flowHint: "Intensidad del flujo de refracción, dispersión y brillos del fondo.",
			sourceLabel: "Origen del fondo",
			sourceHint: "«Escritorio real» asigna el escritorio 1:1 en coordenadas de pantalla (con iconos); «Solo el fondo» toma la imagen del fondo sin iconos.",
			sourceDesktop: "Escritorio real (con iconos)",
			sourceWallpaper: "Solo el fondo (sin iconos)",
			refreshNow: "Actualizar ahora",
			reset: "Restablecer",
			status: "Estado del fondo",
			ready: "Sincronizado",
			missing: "Fondo no encontrado",
			error: "Error de lectura",
			off: "Desactivado",
			unknown: "—",
			version: "Versión",
			moveHint: "Mueve el ratón por el escritorio para ver cómo los brillos del cristal lo siguen.",
			perf: "Protección de rendimiento",
			fps: "FPS máximos",
			fpsHint: "Se recomiendan 30 con gráficos integrados; usa «Sin límite» solo en un equipo de sobremesa con GPU dedicada.",
			autoScale: "Bajar la resolución automáticamente",
			renderMode: "Motor de renderizado",
			renderModeHint: "WebGL ofrece la mejor compatibilidad; WebGPU requiere soporte de la GPU y del navegador. Ambos modos hacen el desenfoque gaussiano con shaders.",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "Anti-aliasing (SSAA)",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL (recomendado)",
			renderWebgpu: "WebGPU (experimental)",
			webgpuUnavailable: "Este entorno no admite WebGPU; se ha vuelto a WebGL automáticamente.",
			autoScaleHint: "Cuando el tiempo por fotograma se dispara, baja la resolución del shader para mantener la fluidez y la restaura cuando se estabiliza.",
			unlimited: "Sin límite",
			staticMode: "Fallo de renderizado en la GPU: se ha pasado a una máscara semitransparente estática como respaldo. Cuando se enfríe, pulsa «Reintentar» para recuperar el cristal líquido.",
			autoDisabled: "Dos fallos de GPU seguidos: el cristal líquido se ha desactivado solo. Actívalo de nuevo a mano cuando el equipo se haya enfriado.",
			retry: "Reintentar",
			noticeClose: "Entendido",
			renderer: "Modo de renderizado",
			running: "Fluyendo",
			idleState: "Renderizado bajo demanda",
			pausedState: "En pausa",
			frozen: "Congelado (estático)",
			scale: "Resolución de renderizado",
			frames: "Fotogramas totales",
			hardware: "GPU",
			hardwareHint: "Se lee en silencio al arrancar (WEBGL_debug_renderer_info); solo sirve para elegir el perfil de rendimiento y no se envía a ningún sitio.",
			preset: "Preajuste inteligente",
			presetHint: "Elige el perfil de rendimiento según la GPU; cambiarlo solo afecta a los FPS, el motor y el límite de resolución, nunca al fondo ni a los ajustes visuales.",
			presetAuto: "Automático (según la GPU)",
			presetIgpu: "Perfil integrado",
			presetBalanced: "Perfil equilibrado",
			presetBeast: "Perfil extremo",
			tier_igpu: "Gráficos integrados",
			tier_balanced: "GPU dedicada básica",
			tier_beast: "GPU dedicada de gama alta",
			tier_unknown: "GPU desconocida",
			igpuNotice: "Se detectaron gráficos integrados y se activó la protección de rendimiento: 30 FPS y resolución automática.",
			balancedNotice: "Se detectó una GPU dedicada y se activó el modo equilibrado: 60 FPS + resolución automática.",
			beastNotice: "Se detectó una GPU de alto rendimiento y se activó el modo extremo: WebGPU + FPS altos.",
			presetClamped: "Ese perfil supera el rango seguro de la GPU, así que se ha vuelto a la configuración de protección.",
			fpsWarn: "Con gráficos integrados, pasar de 40 FPS solo calienta más; no se nota más fluido.",
			behind: "Componer las ventanas ocultas",
			behindHint: "Si está activo, las aplicaciones que quedan detrás de la ventana también se capturan en el fondo y se ven a través del cristal (+0,3–0,8 s por captura); si lo desactivas, solo queda el escritorio.",
			ink: "Color del texto",
			inkHint: "Cambia entre texto negro y blanco según el brillo del fondo; si lo eliges a mano, se respeta y no se sobrescribe",
			inkHintWeb: "Muestreado de la miniatura del fondo (no se pueden leer los píxeles de una página web)",
			inkAuto: "Automático (según el brillo del fondo)",
			inkDark: "Texto oscuro",
			inkLight: "Texto claro",
			updateGroup: "Actualizaciones y descargas",
			updateHint: "Consulta la última versión en npm, GitHub y git; «Descargar» abre la página de ese canal.",
			checkUpdate: "Buscar actualizaciones",
			diagGroup: "Registro de diagnóstico",
			diagHint: "Si lo pruebas en otro equipo, pulsa Exportar para generar un archivo de registro con las versiones, el hardware, el estado del fondo y una instantánea de la página; solo tienes que enviarlo.",
			exportLog: "Exportar registro",
			exporting: "Exportando…",
			copyLog: "Copiar registro",
			logSaved: "Guardado en",
			logCopied: "Copiado al portapapeles.",
			logHostOnly: "La instantánea de la página no pudo adjuntarse a la solicitud; el registro solo incluye la parte del host.",
			logHostMissing: "La ruta de exportación aún no está cargada (disponible tras reiniciar la aplicación de escritorio), así que se descargó la instantánea de la página:",
			checking: "Comprobando…",
			updateCurrent: "Versión actual",
			updateUpToDate: "Actualizado",
			updateAvailable: "Hay una versión nueva",
			updateFailed: "La comprobación falló",
			updateNotPublished: "Aún sin publicar",
			updateTimeout: "Tiempo de espera agotado",
			updateUnreachable: "Inaccesible",
			download: "Descargar",
			updateInstallHint: "Para instalarlo en otro equipo: gestor de complementos → instalar → dsh-theme-engine.",
			sourceWe: "Proyecto de Wallpaper Engine",
			sourceFile: "Archivo local",
			wePick: "Selección de fondo",
			weGroup: "Centro de fondos (Wallpaper Engine)",
			weHint: "Lee la biblioteca de fondos de Steam y Wallpaper Engine del equipo: los fondos de vídeo pueden convertirse directamente en el fondo de cristal; los de escena o web los reproduce Wallpaper Engine y llegan al cristal mediante la captura del escritorio en vivo.",
			weNoEngine: "Wallpaper Engine no está instalado: el panel de propiedades y los archivos locales de abajo siguen funcionando, pero la biblioteca de fondos no aparecerá.",
			weHintAlign: "La alineación, la posición, el volteo y la velocidad de reproducción solo afectan a la capa del fondo de cristal; los ajustes de Wallpaper Engine no cambian.",
			weAlignPixel: "Píxeles (1:1)",
			wePropMute: "Silenciar",
			wePropMuteHint: "Los fondos empiezan silenciados; tras subir el volumen hay que quitar el silencio a mano para que suene.",
			wePropAudio: "Audio del sistema",
			wePropAudioHint: "Los fondos que reaccionan al audio necesitan leer el sonido del sistema para moverse. Al activarlo se envían 128 bandas de espectro a la página; si se deniega, la página vuelve a su espectro sintético interno.",
			weAudioStart: "Activar",
			weAudioStop: "Detener",
			weAudioLive: "Conectado",
			weAudioDenied: "Denegado",
			weAudioAsking: "Solicitando",
			weAudioIdle: "Desactivado",
			weAudioStale: "Requiere reiniciar DSH",
			wePropReset: "Restablecer las propiedades",
			weOwnProps: "Parámetros del fondo",
			weOwnHint: "Estos controles los define el project.json del propio fondo, igual que el panel «Propiedades» de Wallpaper Engine; los cambios se aplican al momento.",
			weOwnScheme: "Color del tema",
			wePanelShow: "Mostrar el panel de ajustes del propio fondo",
			wePanelShowHint: "Oculto por defecto. El cajón de ajustes que dibuja el propio fondo se superpone al chat; ábrelo solo cuando necesites tocar sus parámetros.",
			wePresetName: "Nombre del preajuste",
			wePresetDelete: "Eliminar",
			wePresetEmpty: "Todavía no hay preajustes: ajusta las propiedades, ponles un nombre y guárdalos.",
			weShareHint: "Este es el JSON del preajuste: puedes copiarlo para otra persona o pegar el suyo y pulsar Importar.",
			weImport: "Importar",
			weJsonBad: "No se pudo leer este JSON; revísalo e inténtalo de nuevo.",
			weStorePage: "Wallpaper Engine (tienda de Steam)",
			weMissing: "No se detecta Wallpaper Engine",
			weRunning: "Wallpaper Engine está en ejecución",
			weNotRunning: "Wallpaper Engine no está en ejecución",
			weCurrent: "Actual: ",
			weRefresh: "Actualizar la biblioteca de fondos",
			weLoading: "Cargando…",
			weStore: "Acelerador Watt (Microsoft Store)",
			weSearch: "Buscar fondos…",
			weFilter_all: "Todo",
			weFilter_video: "Vídeo",
			weFilter_scene: "Escena",
			weFilter_web: "Web",
			weType_video: "Vídeo",
			weType_scene: "Escena",
			weType_web: "Web",
			weType_other: "Otro",
			weType_app: "Aplicación",
			weGold: "Insignia de Wallpaper Engine",
			weEmpty: "Ningún fondo coincide con el filtro actual.",
			weApplied: "Aplicado como fondo de cristal.",
			weApply: "Usar como fondo de cristal",
			weInUse: "En uso",
			weScenePlay: "Reproducir con WebWallGL",
			weSwitching: "Cambiando…",
			weSwitched: "Wallpaper Engine ya ha cambiado el fondo; el cristal sigue al escritorio en vivo.",
			weSwitchFailed: "No se pudo cambiar: ",
			weOpenInWe: "Cambiar en WE",
			weScenePlayHint: "La escena la reproduce Wallpaper Engine; aquí se le pide que cambie el fondo y el cristal sigue al escritorio en vivo en lugar de disimularlo con una imagen fija.",
			weSceneEngineHint: "Renderizado en vivo por el motor WebWallGL integrado (subconjunto: imágenes, texto, partículas, shaders y efectos habituales; modelos, esqueletos y semántica completa de SceneScript no compatibles).",
			wePreviewOnly: "Los fondos de escena o web no tienen una imagen legible, así que aquí se muestra su vista previa; el fondo de tu escritorio no se toca.",
			wePreviewNone: "Este elemento no trae vista previa ni un archivo de vídeo que se pueda leer.",
			weSceneUnsupported: "El motor integrado no pudo cargar la escena; se muestra una vista previa estática (sin volver a la captura del escritorio).",
			weScenePartial: "Reproduciendo con el motor lite; algunas capas o efectos no son compatibles. Consulta la consola.",
			weSceneScripts: "Permitir scripts de escena",
			weSceneScriptsHint: "Los scripts se ejecutan en la página, no en un entorno aislado de seguridad. Actívalo solo con escenas de confianza.",
			weSceneFlag: "Escena de WE",
			weWebOpening: "Preparando el entorno aislado del fondo web…",
			weWebApplied: "El fondo web se reproduce en un entorno aislado y el cristal se dibuja encima.",
			weWebFailed: "No se pudo abrir el fondo web: este elemento no tiene un index.html utilizable; se ha vuelto atrás.",
			weGlassGroup: "Aspecto del cristal",
			modesGroup: "Modos de aspecto",
			modesIndependentHint: "Cada modo guarda sus propios valores: ajustar el modo claro nunca cambia el oscuro.",
			modeResetColor: "Restablecer el color",
			modeSampledColor: "Color muestreado",
			modeResample: "Volver a muestrear",
			modesHint: "Haz que el color del cristal siga al fondo o fíjalo a mano; solo cambia el color base de los paneles de cristal, no los ajustes de tema de DSH.",
			mode_auto: "Seguir el tema",
			mode_light: "Claro",
			mode_dark: "Oscuro",
			mode_custom: "Color personalizado",
			mode_intelligent: "Muestreo inteligente",
			modeHint_auto: "El color base del cristal sigue el tema claro u oscuro de DSH (comportamiento actual).",
			modeHint_light: "Usa siempre cristal claro.",
			modeHint_dark: "Usa siempre cristal oscuro.",
			modeHint_custom: "Genera toda la paleta del cristal a partir del color de abajo.",
			modeHint_intelligent: "Genera el color base del cristal a partir del color dominante del fondo actual.",
			modeCustomColor: "Color base del cristal",
			modeAutoInvert: "Usar siempre cristal oscuro",
			modeAutoInvertHint: "El cristal sigue oscuro aunque el fondo sea muy claro: fondo oscuro, texto claro y tarjetas oscuras. La escarcha solo se espesa si el texto no se lee, nunca para blanquear las tarjetas. Si lo desactivas, sigue el tema de DSH.",
			browserRoots: "Unidades",
			browserUp: "Subir un nivel",
			browserEmpty: "Aquí no hay archivos multimedia utilizables.",
			audioGroup: "Sonido",
			audioHint: "Ponle voz al cristal: puede sonar el audio propio de Wallpaper Engine (lo reproduce él) o la lista de música local que añadas aquí, y el cristal late al ritmo.",
			audioEnable: "Reproducir audio local",
			audioPlaylist: "Lista de reproducción",
			audioPlaylistHint: "Compatible con mp3 / flac / wav / ogg / m4a / aac / opus; se reproducen en orden y en bucle.",
			audioAdd: "Añadir audio",
			audioEmpty: "Todavía no hay archivos de audio.",
			audioRate: "Velocidad de reproducción",
			audioVolume: "Volumen",
			audioReactive: "Reacción al audio",
			audioReactiveHint: "Pasa la energía del audio al shader para que el líquido ondee al ritmo (los graves se notan más).",
			audioSystem: "Audio del sistema",
			audioSystemHint: "Captura el sonido que está reproduciendo el equipo para la reacción (requiere permiso del navegador); nunca se reproduce dos veces.",
			audioSystemOn: "Activar el audio del sistema",
			audioSystemOff: "Desactivar el audio del sistema",
			audioTest: "Escuchar",
			audioBlocked: "El navegador bloqueó la reproducción automática; pulsa «Escuchar» para empezar.",
			audioSystemDenied: "Se canceló el permiso de audio del sistema.",
			audioFailed: "No se pudo cargar el audio.",
			elysiaLabel_scrim: "Sombreado",
			elysiaLabel_border: "Borde",
			elysiaLabel_blur: "Desenfoque del cristal",
			elysiaLabel_wallpaperBlur: "Desenfoque del fondo",
			elysiaLabel_backgroundBrightness: "Brillo",
			elysiaLabel_backgroundContrast: "Contraste",
			elysiaLabel_backgroundSaturate: "Saturación",
			elysiaLabel_wallpaperOpacity: "Opacidad del fondo",
			elysiaLabel_objectFit: "Ajuste del objeto",
			elysiaLabel_flip: "Voltear",
			elysiaLabel_contentRatingFilter: "Clasificación por edad",
			elysiaLabel_typeFilter: "Filtro por tipo",
			elysiaLabel_playbackRate: "Velocidad de reproducción",
			elysiaLabel_videoVolume: "Volumen",
			elysiaLabel_videoAudioEnabled: "Audio del vídeo",
			elysiaLabel_fpsCap: "Límite de FPS",
			elysiaLabel_sceneLive: "Escena en vivo",
			elysiaLabel_sceneLiveFps: "FPS de la escena",
			elysiaLabel_liveBootDelay: "Retardo de inicio",
			elysiaLabel_audioSource: "Origen de audio",
			elysiaLabel_adapterTarget: "Destino del adaptador",
			elysiaLabel_mediaIntegration: "Integración multimedia",
			elysiaLabel_mediaLyricsOnline: "Letras en línea",
			elysiaLabel_pauseOnHidden: "Pausar al ocultarse",
			elysiaLabel_pauseOnBlur: "Pausar al perder el foco",
			elysiaLabel_pauseOnBattery: "Pausar con batería",
			elysiaLabel_glassAlpha: "Opacidad del cristal",
			elysiaLabel_glassColor: "Color del cristal",
			elysiaLabel_accent: "Color de acento",
			elysiaLabel_themeFollow: "Seguir el tema",
			elysiaLabel_glassWindow: "Cristal de la ventana",
			elysiaLabel_edgeCompat: "Compatibilidad de bordes",
			elysiaLabel_sidebarGlass: "Cristal de la barra lateral",
			elysiaLabel_sidebarBlur: "Desenfoque de la barra lateral",
			elysiaLabel_sidebarAlpha: "Opacidad de la barra lateral",
			elysiaLabel_sidebarContentAlpha: "Opacidad del contenido de la barra lateral",
			elysiaLabel_leftSidebarGlass: "Cristal de la barra izquierda",
			elysiaLabel_sidebarColor: "Color de la barra lateral",
			elysiaLabel_sidebarContentColor: "Color del contenido de la barra lateral",
			elysiaLabel_caretColor: "Color del cursor",
			elysiaLabel_rotationEnabled: "Rotación automática",
			elysiaLabel_rotationGroupId: "Grupo de rotación",
			elysiaLabel_rotationGroups: "Grupos de rotación",
			elysiaLabel_hiddenIds: "Fondos ocultos",
			elysiaLabel_userProps: "Propiedades de usuario",
			elysiaLabel_pickerLayout: "Diseño del selector",
			elysiaLabel_switchTransition: "Transición al cambiar",
			elysiaLabel_switchTransitionDir: "Dirección de la transición",
			elysiaLabel_switchTransitionSpeed: "Velocidad de la transición",
			elysiaLabel_rotationSeeded: "Semilla de rotación",
			elysiaLabel_sceneLiveFailures: "Fallos de escena",
			elysiaLabel_fontCustom: "Fuente personalizada",
			elysiaLabel_ropeShown: "Mostrar cuerda",
			elysiaLabel_ropeForm: "Forma de la cuerda",
			elysiaLabel_ropeScale: "Tamaño de la cuerda",
			elysiaLabel_noticeSeen: "Aviso visto",
			crashTitle: "Motor de temas: error de renderizado de la interfaz",
			crashHint: "Envía el texto del error de arriba al responsable del proyecto; lo corregiré a partir de la traza de la pila.",
			weNoWallpaper: "Configura un fondo de escritorio en los ajustes del sistema y vuelve aquí para actualizar.",
			audioErrNoWebAudio: "Este entorno no admite Web Audio.",
			audioErrSystemUnsupported: "Este entorno no admite la captura de audio del sistema.",
			audioErrNoTrack: "No se capturó ninguna pista de audio; marca «Compartir audio del sistema».",			islandPerfCores: "Núcleos",
			islandPerfCoresEmpty: "Aún no hay datos por núcleo (requiere muestreo LHM)",
			puCanvasHint: "Elige un lienzo guardado o crea uno nuevo; el dibujo se abre en una ventana aparte de la mitad del tamaño de DSH.",
			puCanvasOpen: "Abrir lienzo",
			puCanvasBlank: "Vacío",
			puCanvasExport: "Guardar como",
			puCanvasDelete: "Eliminar",
			puCanvasNone: "Aún no hay lienzos",
			puCanvasNew: "Nuevo lienzo",
			puCanvasImport: "Abrir local",
			puCanvasExported: "Guardado como",
			marketDevTitle: "Herramientas de desarrollador · Subida de plugins",
			marketDevChip: "No es un plugin",
			marketDevSwitch: "Activar",
			marketDevHint: "Copia el prompt de abajo a una IA para que escriba configuraciones de plugins de la isla y luego impórtalas con el formato de exportación/importación.",
			marketDevPrompt: "Prompt para la IA",
			marketDevCopy: "Copiar prompt",
			marketDevCopied: "Copiado ✓",
			islandMaterialGlass: "Vidrio esmerilado",
			islandMaterialCustom: "Fondo de pantalla personalizado",
			islandMaterialCustomColor: "Color de fondo personalizado",
			islandMaterialCustomColorHint: "El algoritmo de fondo personalizado deriva un fondo aurora/brillo a partir de este color.",
			islandBgImage: "Fondo de pantalla personalizado",
			islandBgImageHint: "Elige una imagen como fondo de la isla; se comparte entre la app y el escritorio y se dibuja proporcionalmente con ancla de recorte.",
			islandBgVideo: "Vídeo",
			islandBgChoose: "Elegir imagen…",
			islandBgReplace: "Cambiar imagen…",
			islandBgClear: "Quitar",
			islandBgUploading: "Subiendo…",
			islandBgInvalid: "No se pudo leer la imagen (PNG / JPG / WebP / GIF / BMP)",
			islandBgTooLarge: "La imagen es demasiado grande (máx. 40 MB)",
			islandBgFit: "Modo de escala",
			islandBgFitHint: "Cubrir llena toda la isla; Ajustar muestra la imagen completa con cristal alrededor.",
			islandBgFitCover: "Cubrir (recortar)",
			islandBgFitContain: "Ajustar (completa)",
			islandBgDim: "Oscurecer fondo",
			islandBgZoom: "Zoom de recorte",
			islandBgCrop: "Posición de recorte",
			islandBgCropHint: "El área visible crece o se reduce alrededor del ancla al cambiar el tamaño; arrastra para ajustar.",
			islandBgCropOpen: "Ajustar área visible…",
			islandBgCropTitle: "Ajustar área visible del fondo",
			islandBgCropHelp: "Arrastra para mover · rueda para zoom · sólido contraída / discontinuo expandida",
			islandBgCropReset: "Restablecer",
			islandBgCropCancel: "Cancelar",
			islandBgCropApply: "Aceptar"
		};
		const fr = {
			section: "Moteur de thème",
			title: "Moteur de thème",
			look: "Apparence",
			renderGroup: "Rendu et état",
			intro: "Un seul plugin, trois modules d'arrière-plan : Liquid Glass intégré, Wallpaper Engine et compatibilité elysia395. Un seul actif à la fois ; la Dynamic Island est indépendante.",
			enable: "Activer le Moteur de thème",
			weTabInstalled: "Installés",
			weTabDiscover: "Découvrir",
			weTabWorkshop: "Atelier",
			weTabDisabled: "Cette version n'affiche que les fonds d'écran installés",
			weFilterResults: "Résultats filtrés",
			weProps: "Propriétés",
			wePropColor: "Couleur du thème",
			wePropColorAuto: "Suivre le fond d'écran",
			wePropVolume: "Volume",
			wePropSpeed: "Vitesse de lecture",
			wePropAlign: "Alignement",
			wePropOffset: "Position",
			wePropFlip: "Miroir",
			wePropFilter: "Filtre d'image",
			wePropColorOptions: "Afficher les options de couleur",
			wePresets: "Vos préréglages",
			wePresetLoad: "Charger",
			wePresetSave: "Enregistrer",
			wePresetSaved: "Préréglage enregistré sur cet appareil.",
			wePresetLoaded: "Préréglage local chargé.",
			weApplyAll: "Appliquer à tous les fonds d'écran",
			weShare: "Partager le JSON",
			weShareDone: "JSON de partage généré (démonstration d'interface).",
			weSelectHint: "Choisissez un fond d'écran à gauche pour voir ses propriétés à droite.",
			wePlaylist: "Liste de lecture",
			wePlaylistHint: "La liste de lecture est gérée par Wallpaper Engine.",
			weRead: "Lire",
			weReadHint: "La lecture est gérée par Wallpaper Engine.",
			weSave: "Enregistrer",
			weConfig: "Config",
			weConfigHint: "Pour plus d'options, ouvrez Wallpaper Engine.",
			weAdd: "Ajouter un fond d'écran",
			weEditor: "Ouvrir l'éditeur de fonds d'écran",
			weConfirm: "Confirmer",
			weCancel: "Annuler",
			weAlignCover: "Couvrir",
			weAlignContain: "Contenir",
			weAlignStretch: "Étirer",
			weAlignCenter: "Centrer",
			weFilterNone: "Aucun",
			weFilterMono: "Monochrome",
			weFilterWarm: "Chaud",
			moduleTitle: "Module d'arrière-plan",
			moduleHint: "Liquid Glass, Wallpaper Engine et compatibilité elysia395 s'excluent : un seul actif à la fois. La Dynamic Island est indépendante et peut accompagner n'importe quel module.",
			moduleGlass: "Arrière-plan Liquid Glass",
			moduleGlassHint: "Rendu intégré : capture du bureau en direct + verre liquide gaussien à 13 taps",
			moduleWallpaper: "Wallpaper Engine",
			moduleWallpaperHint: "Lit la bibliothèque Wallpaper Engine et la joue en direct",
			moduleElysia: "Compatibilité elysia395",
			moduleElysiaHint: "Son panneau de réglages est intégré ; modifier ici revient à modifier sa configuration.",
			elysiaPanelLoading: "Chargement du panneau de réglages d'elysia395…",
			elysiaPanelMissing: "Aucun panneau de réglages elysia395 n'est enregistré. Vérifiez que le plugin est activé, puis actualisez.",
			elysiaPanelError: "Impossible de lire le panneau : ",
			elysiaProfile: "Profil : ",
			elysiaRestart: "Le plugin est installé ; sa couche de fond d'écran ne se charge qu'après un redémarrage de DSH. Activés ensemble, les deux superposent leur couche.",
			elysiaMissing: "Aucun plugin de moteur de fond d'écran dans les dépendances du profil ni dans node_modules.",
			elysiaSettings: "Valeurs",
			elysiaReadonly: "Seuls les réglages actuels d'elysia395 sont affichés, sans écriture. Pour les modifier, ouvrez son propre panneau de réglages.",
			elysiaConfig: "Fichier de configuration",
			elysiaWallpaper: "Fond d'écran actuel",
			elysiaItems: "Réglages",
			elysiaUpdated: "Dernière modification",
			elysiaRefresh: "Actualiser",
			elysiaOn: "Activé",
			elysiaOff: "Désactivé",
			elysiaNoConfig: "Le plugin est installé, mais aucun fichier de configuration n'est lisible pour l'instant. Il apparaîtra après un premier enregistrement des réglages.",
			elysiaReadError: "Impossible de lire le fichier de configuration : ",
			elysiaLegacy: "Ancien format de configuration ; les valeurs sont affichées selon la structure actuelle.",
			elysiaGroupLook: "Image",
			elysiaGroupPlayback: "Lecture",
			elysiaGroupGlass: "Verre et thème",
			elysiaGroupLibrary: "Bibliothèque",
			elysiaGroupOther: "Autre",
			moduleIsland: "Dynamic Island",
			moduleIslandHint: "Module indépendant, compatible avec les autres modules",
			wallpaperGlassHint: "Flou, saturation, teinte, givre, assombrissement et flux liquide appartiennent à la couche de verre. Wallpaper Engine et Liquid Glass partagent cette couche : réglez-la dans « Arrière-plan Liquid Glass ».",
			wallpaperGlassJump: "Régler l'apparence du verre",
			appearanceSharedHint: "L'apparence est enregistrée par module : ces réglages modifient la copie du module actif (Liquid Glass ou Wallpaper Engine). Changer de module ne reprend pas l'apparence de l'autre.",
			moduleWeGlass: "Activer Liquid Glass",
			moduleWeGlassHint: "Désactivé, Wallpaper Engine affiche le fond brut, sans effet Liquid Glass.",
			moduleIslandNote: "La Dynamic Island est une couche de projection au-dessus de DeepSeek Harness ; l'hôte gère l'état et le pont d'approbation, cette couche ne fait qu'afficher et interagir.",
			islandTitle: "Dynamic Island",
			islandIdle: "Inactif",
			islandIdleHint: "Toutes les sessions sont inactives",
			islandRunning: "En cours",
			islandAwaiting: "En attente",
			islandCurrent: "Actuelle",
			islandUnread: "Non lu",
			islandSubagents: "Sous-agents",
			islandSessions: "Sessions",
			islandRuntime: "État d'exécution",
			islandCards: "Disposition des cartes",
			islandCardsAll: "Tout",
			islandCardsScroll: "Défilement",
			islandCardsGroup: "Groupé",
			islandDeckUsed: "Utilisé",
			islandDeckLeft: "Restant",
			islandDeckInput: "Entrée",
			islandDeckOutput: "Sortie",
			islandDeckCacheMiss: "Échec du cache",
			islandDeckPrev: "Étape précédente",
			islandDeckNow: "Cette étape",
			islandDeckNoApproval: "Aucune approbation ce tour",
			islandDeckScroll: "Faites défiler pour changer",
			islandPeak: "Heure pleine",
			islandOffPeak: "Heure creuse",
			islandPeakHint: "Heure de Pékin : en semaine 00:30–08:30 et le week-end sont creux, sinon pointe ; le nombre indique le temps avant le prochain changement.",
			islandApiBalance: "Solde API",
			islandApiBalanceHint: "Aucune source de solde configurée ; affiche —",
			islandDiffTitle: "Détails du changement",
			islandDiffAdded: "Ajouté",
			islandDiffRemoved: "Supprimé",
			islandDiffEmpty: "Aucun changement à afficher",
			islandDeckTotal: "Total",
			islandPhaseRun: "Commande en cours",
			islandPhaseEdit: "Édition du fichier",
			islandPhaseRead: "Lecture du fichier",
			islandPhaseWait: "En attente",
			islandPhaseBrowse: "Recherche web",
			islandPhaseApproval: "Approbation requise",
			islandPhaseDone: "Généré",
			islandPhaseIdle: "Inactif",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "Plateforme ouverte",
			islandLinkPlugins: "Extensions",
			islandLinkTheme: "Theme Engine",
			islandLinkFull: "Édition complète",
			islandCalendar: "Calendrier",
			islandCalendarToday: "Aujourd'hui",
			islandWeather: "Météo",
			islandWeatherForecast: "Prévisions à 7 jours",
			islandWeatherLoading: "Chargement de la météo…",
			islandWeatherEmpty: "Aucune donnée météo",
			islandFeels: "Ressenti",
			islandHumidity: "Humidité",
			islandWind: "Vent",
			islandWeatherCalendar: "Météo et calendrier",
			islandWeatherCity: "Ville",
			islandWeatherCityHint: "Ville pour la météo ; vide = position réseau",

			islandToolRead: "Lire",
			islandToolEdit: "Modifier",
			islandToolWrite: "Écrire",
			islandToolRun: "Exécuter",
			islandToolSearch: "Rechercher",
			islandToolBrowse: "Naviguer",
			islandToolDelegate: "Déléguer",
			islandToolOther: "Action",
			islandTurn: "Tour",
			islandStatusIdle: "Inactif",
			islandStatusThinking: "Réflexion",
			islandStatusToolRunning: "Outil en cours",
			islandStatusApproval: "Approbation requise",
			islandStatusInput: "Réponse attendue",
			islandStatusCompleted: "Terminé",
			islandStatusFailed: "Échec",
			islandStatusCancelled: "Annulé",
			islandApprovalTitle: "Approbation nécessaire",
			islandApprovalOperation: "Opération",
			islandApprovalNoDetail: "La fenêtre principale n'a pas fourni le détail des arguments ; lisez la raison ci-dessus.",
			islandApprovalTruncated: "Contenu tronqué",
			islandApprovalCommand: "Commande",
			islandApprovalPath: "Fichier",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "Recherche",
			islandApprovalCode: "Code",
			islandApprovalArguments: "Arguments",
			islandOpenSession: "Ouvrir la session",
			islandApprove: "Autoriser une fois",
			islandReject: "Refuser",
			islandQuestionTitle: "Votre réponse est attendue",
			islandSubmitAnswer: "Envoyer la réponse",
			islandNoAnswer: "Choisissez une option ou saisissez une réponse",
			islandCustomAnswer: "Réponse personnalisée…",
			islandAwaitingMain: "À traiter dans la fenêtre principale",
			islandActionAbove: "Actions en attente ci-dessus",
			islandUsage: "Utilisation",
			islandToday: "Aujourd'hui",
			island7d: "7 derniers jours",
			island30d: "30 derniers jours",
			islandCacheHit: "Taux de cache",
			islandTools: "Outils",
			islandCost: "Coût estimé",
			islandCostUnknown: "Tarif non configuré",
			islandContext: "Contexte",
			islandUsageNote: "Le coût apparaît après configuration d'une grille tarifaire ; les tokens proviennent des relevés de l'hôte, découpés par jour local.",
			islandSystem: "Ressources système",
			islandDisabled: "Désactivé",
			islandUnavailable: "Indisponible",
			islandCPU: "CPU",
			islandMemory: "Mémoire",
			islandProcess: "Processus",
			islandGPU: "GPU",
			islandTemp: "Temp.",
			islandCapabilities: "Capacités et plugins",
			islandRefresh: "Actualiser",
			islandNative: "Sous-plugins natifs",
			islandPlugins: "Plugins chargés",
			islandNoPlugins: "Aucun inventaire de plugins disponible",
			islandCapNote: "Les autres projections doivent générer leurs entrées à partir de ces données, sans coder l'interface des plugins en dur.",
			islandFocus: "Minuteur de concentration",
			islandFocusHint: "Ne compte que le temps passif lorsque la fenêtre est visible et active ; la saisie et la génération ne le mettent pas en pause.",
			islandFocusEnabled: "Activer les rappels de concentration",
			islandFocusEnabledHint: "Vous rappelle de quitter l'écran au seuil atteint ; le reste de la Dynamic Island fonctionne même si désactivé.",
			islandFocusIdle: "Seuil de présence passive",
			islandFocusIdleHint: "Délai de présence continue avant le rappel.",
			islandFocusRepeat: "Répétition auto",
			islandFocusRepeatHint: "Relance un cycle si le rappel reste sans réponse ; 0 le désactive.",
			islandFocusRepeatOff: "Désactivé",
			islandFocusStrict: "Mode strict",
			islandFocusStrictHint: "Au seuil, masque tout l'écran et ne laisse que « Passer ce cycle » et « Quitter le mode strict ».",
			islandFocusMinutes: "{n} min",
			islandFocusReminder: "C'est l'heure de la pause",
			islandFocusReminderBody: "Vous êtes resté passif {n} minutes dans cette fenêtre de session.",
			islandFocusContinue: "Continuer ce cycle",
			islandFocusSkip: "Passer",
			islandFocusSkipWarn: "Ce temps reste compté comme consommé. Passer quand même ?",
			islandFocusConfirmSkip: "Confirmer et passer",
			islandFocusCancel: "Annuler",
			islandFocusRestart: "Relancer le minuteur",
			islandFocusRemaining: "Restant",
			islandFocusRounds: "Rappels",
			islandFocusStrictOn: "Mode strict activé",
			islandFocusStrictTitle: "Éloignez-vous de l'écran",
			islandFocusStrictBody: "Vous êtes resté passif {n} minutes d'affilée. Revenez une fois les sessions en cours traitées.",
			islandFocusSkipStrict: "Passer ce cycle (relance dans 5 min)",
			islandFocusExitStrict: "Quitter le mode strict",
			islandFocusStrictFoot: "Pas de répétition auto en mode strict : seulement passer ce cycle ou quitter le mode strict.",
			islandMaterial: "Matériau de l'île",
			islandMaterialHint: "L'île possède ses propres réglages de verre, indépendants du module d'arrière-plan : liquide échantillonne le fond en verre liquide, givre est la vitre dépolicie intégrée, et changer de fond ne modifie pas ces valeurs.",
			islandMaterialMode: "Mode de matériau",
			islandMaterialModeHint: "Auto suit le module d'arrière-plan actif ; vous pouvez aussi fixer liquide ou givre.",
			islandMaterialAuto: "Auto (suivre l'arrière-plan)",
			islandMaterialLiquid: "Verre liquide",
			islandMaterialFrost: "Givre intégré",
			islandMaterialOpacity: "Densité du verre",
			islandMaterialBlur: "Flou d'arrière-plan",
			islandMaterialSaturation: "Saturation d'arrière-plan",
			islandMaterialBrightness: "Luminosité d'arrière-plan",
			islandMaterialHighlight: "Intensité du reflet",
			islandMaterialGrain: "Grain de givre",
			islandLayout: "Position, taille et mouvement",
			islandLayoutHint: "Ancrage de la capsule, son échelle visuelle globale et son budget de mouvement.",
			islandTheme: "Thème d'apparence",
			islandThemeHint: "Surface claire ou sombre ; Auto suit le thème de l'application DSH.",
			islandThemeAuto: "Suivre DSH",
			islandThemeLight: "Clair",
			islandThemeDark: "Sombre",
			marketJump: "Marché de plugins de l'îlot",
			marketJumpGo: "Ouvrir",
			marketJumpHint: "Plugins optionnels : Pomodoro, Moniteur de performances, Moniteur audio, Check-in quotidien, etc. — rien n'est installé par défaut.",
			islandPerf: "Moniteur de performances",
			islandPerfLoad: "Charge",
			marketStatusReady: "Disponible",
			islandPerfCore: "Cœurs",
			islandPerfAvg: "moy. cœurs",
			islandPerfIGpu: "iGPU",
			islandPerfNetwork: "Réseau",
			islandPerfDisk: "Disque",
			islandPerfRead: "L",
			islandPerfWrite: "É",
			islandPerfOnboard: "soudée",
			islandPerfDetail: "Détail",
			islandPerfSimple: "Simple",
			puStart: "Démarrer",
			puPause: "Pause",
			puReset: "Réinitialiser",
			puClear: "Effacer",
			puSave: "Enregistrer",
			puSend: "Envoyer",
			puRestart: "Recommencer",
			puSignIn: "Pointer",
			puSigned: "Pointé",
			puImport: "Importer",
			puExport: "Exporter",
			puShot: "Capturer l'écran",
			puAdmin: "Droits admin",
			puYes: "Oui",
			puNo: "Non",
			puMin: "min",
			puTodayTomato: "Tomates aujourd'hui",
			puFocus: "Concentration",
			puBreak: "Pause",
			puLuck: "Chance du jour",
			puStreak: "Série",
			puDo: "Faire",
			puDont: "Éviter",
			puNoMedia: "Rien en lecture",
			puAudioPlaying: "Lecture",
			puAudioPaused: "En pause",
			puMinesweeper: "Démineur",
			puMemory: "Memory",
			puIdiom: "Chaîne d'expressions",
			puMoves: "Coups",
			puWin: "Gagné !",
			puLose: "Boum !",
			puIdiomBad: "Ne s'enchaîne pas — essayez-en une autre",
			puIdiomHint: "Saisissez une expression commençant par le dernier caractère…",
			puNoNotice: "Aucune notification",
			puThickness: "Taille",
			puSeeSaved: "Enregistré dans",
			puFailed: "Échec",
			puUploadHint: "Exportez, ou collez une configuration puis importez",
			puCopied: "Copié dans le presse-papiers",
			puImported: "Importé",
			puImportBad: "Configuration invalide",
			puElevateHint: "Fenêtre flottante séparée toujours au-dessus du bureau ; faites-la glisser pour la déplacer.",
			puSent: "Envoyé",
			puUseHint: "Envoie le texte vers la fenêtre active après 3 secondes",
			puDesktopStart: "Afficher sur le bureau",
			puDesktopStop: "Fermer l'îlot de bureau",
			puDesktopRunning: "En cours",
			puDesktopStopped: "Masquée",
			puFortuneGreat: "Très bon présage",
			puFortuneGood: "Bon présage",
			puFortuneSmall: "Petit présage",
			puFortuneMinor: "Présage mineur",
			puFortuneBad: "Mauvais présage",
			puActCode: "Coder",
			puActSleep: "Dormir tôt",
			puActMilkTea: "Thé au lait",
			puActSlack: "Souffler",
			puActMeeting: "Réunions",
			puActSport: "Sport",
			puActTidy: "Ranger le bureau",
			puActFeast: "Bon repas",
			islandPosition: "Position",
			islandPositionHint: "Ancrage à l'écran de la capsule et de son panneau déplié.",
			islandPositionCenter: "Centre",
			islandPositionLeft: "Gauche",
			islandPositionRight: "Droite",
			islandSize: "Taille",
			islandAnim: "Mouvement",
			islandAnimHint: "Complet garde toutes les animations ; réduit saute avec des transitions courtes ; désactivé supprime tout mouvement.",
			islandAnimFull: "Complet",
			islandAnimReduced: "Réduit",
			islandAnimOff: "Désactivé",
			islandHost: "Hôte",
			islandConfigNote: "Config : ~/.dsh/dsh-island-config.json",
			islandOffline: "Déconnecté",
			islandConnecting: "Connexion",
			islandCollapse: "Réduire",
			islandNoSessions: "Aucune session active",
			islandCompleted: "Terminé",
			modulePlugin: "Gestion des plugins",
			modulePluginHint: "Version, mises à jour et état d'exécution de ce plugin.",
			pluginHint: "Choix du module, recherche de mises à jour et état du fond d'écran réunis ici.",
			moduleMarket: "Marché de plugins de l'îlot",
			marketHint: "Plugins optionnels issus des croquis : rien n'est installé ni exécuté avant que vous l'activiez.",
			marketSearch: "Rechercher un plugin…",
			marketCatAll: "Tous",
			marketCatIsland: "Îlot",
			marketCatTool: "Outils",
			marketCatFun: "Jeux",
			marketCatIntegrate: "Intégrations",
			marketStatusPlanned: "Prévu",
			marketComingSoon: "Bientôt",
			marketEmpty: "Aucun plugin correspondant",
			marketCount: "{n} plugins optionnels",
			marketPomodoro: "Minuteur Pomodoro",
			marketPomodoroDesc: "Minuteur de concentration sur l'îlot : intervalles et pomodoros du jour.",
			marketPerf: "Moniteur de performances",
			marketPerfDesc: "CPU / GPU / mémoire / réseau / disque, replié en une ligne sur l'îlot.",
			marketAudio: "Moniteur audio",
			marketAudioDesc: "Média en cours, progression et volume des lecteurs courants.",
			marketCheckin: "Check-in quotidien",
			marketCheckinDesc: "Un tirage du jour : chance, à faire et à éviter, série en cours.",
			marketMindmap: "Carte mentale",
			marketMindmapDesc: "Tapez /mind dans la conversation et l'îlot affiche une carte mentale.",
			marketNotify: "Notifications système",
			marketNotifyDesc: "Regroupe les alertes de Windows, QQ, WeChat, DingTalk et Feishu.",
			marketAi: "Accès IA",
			marketAiDesc: "Fenêtre de chat à modèle local sur le bureau, avec capture et sélection.",
			marketDownload: "Téléchargeur multi-fils",
			marketDownloadDesc: "Collez un lien et téléchargez en parallèle ; progression et débit sur l'îlot.",
			marketCanvas: "Tableau",
			marketCanvasDesc: "Croquis et brouillons sur l'îlot, redressement auto et couleurs.",
			marketFun: "Jeux",
			marketFunDesc: "Démineur, memory et chaîne d'expressions pendant l'attente.",
			marketUpload: "Ajout de plugins",
			marketUploadDesc: "Téléversez et partagez vos propres plugins Dynamic Island.",
			marketElevate: "Élever au système",
			marketElevateDesc: "Affiche l'îlot comme une surcouche système toujours au premier plan, directement sur le bureau (indépendant de la fenêtre DSH).",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "Que DSH voie votre bureau : captures et enregistrement d'écran.",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "Que DSH pilote votre souris et votre clavier.",
			moduleLocked: "Installez le moteur de fond d'écran elysia395 pour débloquer l'option de compatibilité.",
			wallpaper: "Synchroniser le fond d'écran",
			wallpaperHint: "Capture le bureau en direct (y compris les fonds animés Wallpaper Engine) ; si une autre application est derrière la fenêtre, sa partie masquée est aussi composée.",
			blur: "Flou d'arrière-plan",
			saturation: "Saturation de l'arrière-plan",
			tint: "Teinte du verre",
			veil: "Densité du givre",
			veilHint: "Plus bas = plus transparent (verre nu), plus haut = plus dépoli ; augmentez-la si le texte manque de contraste sur un fond clair.",
			dim: "Assombrissement du fond",
			flow: "Flux liquide",
			flowHint: "Intensité du flux de réfraction, de dispersion et de reflets du fond d'écran.",
			sourceLabel: "Source d'arrière-plan",
			sourceHint: "« Bureau réel » mappe le bureau 1:1 en coordonnées écran (icônes comprises) ; « Fond seul » ne prend que l'image du fond, sans icônes.",
			sourceDesktop: "Bureau réel (avec icônes)",
			sourceWallpaper: "Fond seul (sans icônes)",
			refreshNow: "Actualiser maintenant",
			reset: "Réinitialiser",
			status: "État du fond d'écran",
			ready: "Synchronisé",
			missing: "Aucun fond d'écran",
			error: "Lecture impossible",
			off: "Désactivé",
			unknown: "—",
			version: "Version",
			moveHint: "Déplacez le pointeur pour voir les reflets du verre suivre.",
			perf: "Protection des performances",
			fps: "FPS max",
			fpsHint: "30 est recommandé sur GPU intégré ; « Illimité » seulement sur PC fixe à GPU dédié.",
			autoScale: "Résolution adaptative",
			renderMode: "Moteur de rendu",
			renderModeHint: "WebGL est le plus compatible ; WebGPU exige le support du GPU et du navigateur. Les deux font le flou gaussien dans le shader.",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "Anti-aliasing (SSAA)",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL (recommandé)",
			renderWebgpu: "WebGPU (expérimental)",
			webgpuUnavailable: "WebGPU indisponible ici ; retour automatique à WebGL.",
			autoScaleHint: "Réduit la résolution du shader quand le temps par image grimpe, puis la restaure une fois fluide.",
			unlimited: "Illimité",
			staticMode: "Panne de rendu GPU : repli sur un voile translucide statique. Après refroidissement, cliquez sur « Réessayer » pour retrouver Liquid Glass.",
			autoDisabled: "Deux pannes GPU d'affilée : Liquid Glass a été désactivé. Réactivez-le une fois la machine refroidie.",
			retry: "Réessayer",
			noticeClose: "Compris",
			renderer: "Mode de rendu",
			running: "En flux",
			idleState: "À la demande",
			pausedState: "En pause",
			frozen: "Figé (statique)",
			scale: "Résolution de rendu",
			frames: "Images rendues",
			hardware: "GPU",
			hardwareHint: "Lu silencieusement au démarrage (WEBGL_debug_renderer_info), uniquement pour choisir le profil de performance ; jamais transmis.",
			preset: "Préréglage intelligent",
			presetHint: "Choisit un profil selon le GPU ; le changement ne modifie que la fréquence d'images, le moteur et la limite de résolution, pas votre fond ni votre apparence.",
			presetAuto: "Auto (selon le GPU)",
			presetIgpu: "GPU intégré (sûr)",
			presetBalanced: "GPU dédié (équilibré)",
			presetBeast: "Haut de gamme (libre)",
			tier_igpu: "GPU intégré",
			tier_balanced: "GPU dédié d'entrée de gamme",
			tier_beast: "GPU dédié haut de gamme",
			tier_unknown: "GPU inconnu",
			igpuNotice: "GPU intégré détecté. Protection des performances activée : 30 fps, résolution adaptative.",
			balancedNotice: "GPU dédié détecté. Mode équilibré activé : 60 fps avec résolution adaptative.",
			beastNotice: "GPU haut de gamme détecté. Mode libre activé : WebGPU et plafond de FPS élevé.",
			presetClamped: "Ce profil dépasse la plage sûre du GPU ; retour à la configuration de protection.",
			fpsWarn: "Au-delà de 40 fps, un GPU intégré chauffe sans devenir plus fluide.",
			behind: "Composer les fenêtres masquées",
			behindHint: "Activé, les applications derrière la fenêtre entrent dans la capture et transparaissent dans le verre (+0.3–0.8 s par capture) ; désactivé, seul le bureau reste.",
			ink: "Couleur du texte",
			inkHint: "Choisit automatiquement un texte noir ou blanc selon la luminosité ; un choix manuel est respecté et jamais écrasé",
			inkHintWeb: "Échantillonné depuis la vignette du fond (les pixels de la page sont illisibles)",
			inkAuto: "Auto (selon la luminosité)",
			inkDark: "Texte foncé",
			inkLight: "Texte clair",
			updateGroup: "Mises à jour et téléchargements",
			updateHint: "Interroge npm, GitHub et git pour la dernière version ; « Télécharger » ouvre la page du canal.",
			checkUpdate: "Rechercher des mises à jour",
			diagGroup: "Journal de diagnostic",
			diagHint: "Test sur un autre PC ? Exportez un journal avec les versions, le matériel, l'état du fond d'écran et un instantané de la page, puis renvoyez-le.",
			exportLog: "Exporter le journal",
			exporting: "Exportation…",
			copyLog: "Copier le journal",
			logSaved: "Enregistré dans",
			logCopied: "Copié dans le presse-papiers.",
			logHostOnly: "L'instantané de page n'a pas pu être joint ; le journal ne contient que les infos de l'hôte.",
			logHostMissing: "L'export n'est pas encore chargé (disponible après redémarrage de l'appli) ; l'instantané de page a été téléchargé :",
			checking: "Vérification…",
			updateCurrent: "Version actuelle",
			updateUpToDate: "À jour",
			updateAvailable: "Mise à jour disponible",
			updateFailed: "Échec de la vérification",
			updateNotPublished: "Pas encore publié",
			updateTimeout: "Délai réseau dépassé",
			updateUnreachable: "Injoignable",
			download: "Télécharger",
			updateInstallHint: "Installation sur un autre PC : gestionnaire de plugins → installer → dsh-theme-engine.",
			sourceWe: "Projet Wallpaper Engine",
			sourceFile: "Fichier local",
			wePick: "Fonds d'écran",
			weGroup: "Centre des fonds d'écran (Wallpaper Engine)",
			weHint: "Lit la bibliothèque Steam / Wallpaper Engine locale : un fond vidéo peut servir directement de fond au verre ; les scènes et fonds web sont joués par WE puis captés via le bureau en direct.",
			weNoEngine: "Wallpaper Engine n'est pas installé : le panneau de propriétés et les fichiers locaux restent utilisables, mais la bibliothèque n'apparaîtra pas.",
			weHintAlign: "Alignement, position, miroir et vitesse de lecture ne s'appliquent qu'à la couche de verre, sans toucher aux réglages de Wallpaper Engine.",
			weAlignPixel: "Pixel (1:1)",
			wePropMute: "Muet",
			wePropMuteHint: "Les fonds sont muets par défaut ; augmentez le volume puis désactivez le mode muet pour les entendre.",
			wePropAudio: "Audio système",
			wePropAudioHint: "Les fonds réactifs au son ont besoin de l'audio système. Une fois activé, 128 bandes de spectre sont envoyées à la page ; en cas de refus, elle revient à son balayage interne.",
			weAudioStart: "Activer",
			weAudioStop: "Arrêter",
			weAudioLive: "Connecté",
			weAudioDenied: "Refusé",
			weAudioAsking: "Demande…",
			weAudioIdle: "Désactivé",
			weAudioStale: "Redémarrer DSH",
			wePropReset: "Réinitialiser les propriétés",
			weOwnProps: "Paramètres du fond",
			weOwnHint: "Ces contrôles viennent du project.json du fond, comme le panneau « Propriétés » de Wallpaper Engine ; les changements s'appliquent en direct.",
			weOwnScheme: "Couleur du thème",
			wePanelShow: "Afficher le panneau de réglages du fond",
			wePanelShowHint: "Masqué par défaut : le tiroir dessiné par le fond recouvre la conversation. Ouvrez-le pour ajuster ses paramètres.",
			wePresetName: "Nom du préréglage",
			wePresetDelete: "Supprimer",
			wePresetEmpty: "Aucun préréglage : réglez les propriétés, nommez-les et enregistrez.",
			weShareHint: "Voici le JSON du préréglage : copiez-le pour le partager, ou collez celui d'un autre puis importez.",
			weImport: "Importer",
			weJsonBad: "Ce JSON est illisible ; vérifiez-le et réessayez.",
			weStorePage: "Wallpaper Engine (boutique Steam)",
			weMissing: "Wallpaper Engine non détecté",
			weRunning: "Wallpaper Engine en cours d'exécution",
			weNotRunning: "Wallpaper Engine n'est pas lancé",
			weCurrent: "Actuel :",
			weRefresh: "Actualiser la bibliothèque",
			weLoading: "Chargement…",
			weStore: "Accélérateur Watt (Microsoft Store)",
			weSearch: "Rechercher un fond d'écran…",
			weFilter_all: "Tous",
			weFilter_video: "Vidéo",
			weFilter_scene: "Scène",
			weFilter_web: "Web",
			weType_video: "Vidéo",
			weType_scene: "Scène",
			weType_web: "Web",
			weType_other: "Autre",
			weType_app: "Application",
			weGold: "Badge doré Wallpaper Engine",
			weEmpty: "Aucun fond d'écran ne correspond au filtre.",
			weApplied: "Appliqué comme fond du verre.",
			weApply: "Utiliser comme fond du verre",
			weInUse: "Utilisé",
			weScenePlay: "Lire avec WebWallGL",
			weSwitching: "Changement…",
			weSwitched: "Wallpaper Engine a changé de fond ; le verre suit le bureau en direct.",
			weSwitchFailed: "Échec du changement : ",
			weOpenInWe: "Changer dans WE",
			weScenePlayHint: "La scène est jouée par Wallpaper Engine : cette action demande le changement à WE ; le verre suit alors le bureau en direct au lieu d'une image fixe.",
			weSceneEngineHint: "Rendu en direct par le moteur WebWallGL intégré (sous-ensemble : images, texte, particules, shaders et effets courants ; modèles, squelettes et sémantique SceneScript complète non pris en charge).",
			wePreviewOnly: "Les fonds scène et web n'ont pas d'image lisible : leur aperçu est affiché et votre fond de bureau n'est pas modifié.",
			wePreviewNone: "Cet élément n'a ni aperçu ni fichier vidéo lisible.",
			weSceneUnsupported: "La scène n'a pas pu être chargée par le moteur intégré ; aperçu statique affiché (pas de retour à la capture du bureau).",
			weScenePartial: "Lecture avec le moteur léger ; certaines couches ou effets ne sont pas pris en charge. Voir la console.",
			weSceneScripts: "Autoriser les scripts de scène",
			weSceneScriptsHint: "Les scripts s'exécutent dans la page, sans bac à sable de sécurité. À activer uniquement pour des scènes de confiance.",
			weSceneFlag: "SCÈNE WE",
			weWebOpening: "Préparation du bac à sable du fond web…",
			weWebApplied: "Le fond web s'exécute dans un bac à sable ; le verre s'affiche par-dessus.",
			weWebFailed: "Impossible d'ouvrir ce fond web : aucun index.html utilisable. Retour arrière effectué.",
			weGlassGroup: "Apparence du verre",
			modesGroup: "Modes d'apparence",
			modesIndependentHint: "Chaque mode garde ses propres valeurs : régler le clair ne change pas le sombre.",
			modeResetColor: "Réinitialiser la couleur",
			modeSampledColor: "Couleur dominante",
			modeResample: "Rééchantillonner",
			modesHint: "Laissez la couleur du verre suivre le fond ou fixez-la ; seules les surfaces de verre changent, pas le thème DSH.",
			mode_auto: "Suivre le thème",
			mode_light: "Clair",
			mode_dark: "Sombre",
			mode_custom: "Couleur personnalisée",
			mode_intelligent: "Échantillonnage auto",
			modeHint_auto: "Le verre suit le thème clair/sombre de DSH (comportement actuel).",
			modeHint_light: "Toujours du verre clair.",
			modeHint_dark: "Toujours du verre sombre.",
			modeHint_custom: "Génère toute la palette du verre à partir de la couleur ci-dessous.",
			modeHint_intelligent: "Génère la palette du verre à partir de la couleur dominante du fond actuel.",
			modeCustomColor: "Couleur du verre",
			modeAutoInvert: "Toujours du verre sombre",
			modeAutoInvertHint: "Garde le verre sombre même sur un fond clair : fonds sombres, texte clair, cartes sombres. Le givre ne s'épaissit que pour la lisibilité, sans blanchir les cartes. Désactivé, le verre suit le thème DSH.",
			browserRoots: "Disques",
			browserUp: "Niveau supérieur",
			browserEmpty: "Aucun fichier multimédia utilisable ici.",
			audioGroup: "Son",
			audioHint: "Donnez une voix au verre : utilisez l'audio de Wallpaper Engine (joué par lui), ou ajoutez ici une liste de lecture locale et laissez le liquide suivre le rythme.",
			audioEnable: "Lire l'audio local",
			audioPlaylist: "Liste de lecture",
			audioPlaylistHint: "mp3 / flac / wav / ogg / m4a / aac / opus, lus dans l'ordre et en boucle.",
			audioAdd: "Ajouter un fichier audio",
			audioEmpty: "Aucun fichier audio pour l'instant.",
			audioRate: "Vitesse de lecture",
			audioVolume: "Volume",
			audioReactive: "Réactif à l'audio",
			audioReactiveHint: "Transmet l'énergie audio au shader : le liquide pulse au rythme (basses plus marquées).",
			audioSystem: "Audio système",
			audioSystemHint: "Capture le son joué par la machine pour l'effet (autorisation du navigateur requise) ; aucune double lecture.",
			audioSystemOn: "Activer l'audio système",
			audioSystemOff: "Désactiver l'audio système",
			audioTest: "Écouter",
			audioBlocked: "Le navigateur a bloqué la lecture automatique ; cliquez sur « Écouter » pour démarrer.",
			audioSystemDenied: "Autorisation de l'audio système annulée.",
			audioFailed: "Échec du chargement de l'audio.",
			elysiaLabel_scrim: "Voile",
			elysiaLabel_border: "Bordure",
			elysiaLabel_blur: "Flou du verre",
			elysiaLabel_wallpaperBlur: "Flou du fond",
			elysiaLabel_backgroundBrightness: "Luminosité",
			elysiaLabel_backgroundContrast: "Contraste",
			elysiaLabel_backgroundSaturate: "Saturation",
			elysiaLabel_wallpaperOpacity: "Opacité du fond",
			elysiaLabel_objectFit: "Ajustement",
			elysiaLabel_flip: "Miroir",
			elysiaLabel_contentRatingFilter: "Classification du contenu",
			elysiaLabel_typeFilter: "Filtre par type",
			elysiaLabel_playbackRate: "Vitesse de lecture",
			elysiaLabel_videoVolume: "Volume",
			elysiaLabel_videoAudioEnabled: "Audio vidéo",
			elysiaLabel_fpsCap: "Limite de FPS",
			elysiaLabel_sceneLive: "Scène animée",
			elysiaLabel_sceneLiveFps: "FPS de la scène",
			elysiaLabel_liveBootDelay: "Délai au démarrage",
			elysiaLabel_audioSource: "Source audio",
			elysiaLabel_adapterTarget: "Cible d'adaptation",
			elysiaLabel_mediaIntegration: "Intégration média",
			elysiaLabel_mediaLyricsOnline: "Paroles en ligne",
			elysiaLabel_pauseOnHidden: "Pause si masqué",
			elysiaLabel_pauseOnBlur: "Pause sans focus",
			elysiaLabel_pauseOnBattery: "Pause sur batterie",
			elysiaLabel_glassAlpha: "Opacité du verre",
			elysiaLabel_glassColor: "Couleur du verre",
			elysiaLabel_accent: "Couleur d'accent",
			elysiaLabel_themeFollow: "Suivre le thème",
			elysiaLabel_glassWindow: "Verre des fenêtres",
			elysiaLabel_edgeCompat: "Compatibilité des bords",
			elysiaLabel_sidebarGlass: "Verre de la barre latérale",
			elysiaLabel_sidebarBlur: "Flou de la barre latérale",
			elysiaLabel_sidebarAlpha: "Opacité de la barre latérale",
			elysiaLabel_sidebarContentAlpha: "Opacité du contenu de la barre latérale",
			elysiaLabel_leftSidebarGlass: "Verre de la barre latérale gauche",
			elysiaLabel_sidebarColor: "Couleur de la barre latérale",
			elysiaLabel_sidebarContentColor: "Couleur du contenu de la barre latérale",
			elysiaLabel_caretColor: "Couleur du curseur",
			elysiaLabel_rotationEnabled: "Rotation automatique",
			elysiaLabel_rotationGroupId: "Groupe de rotation",
			elysiaLabel_rotationGroups: "Groupes de rotation",
			elysiaLabel_hiddenIds: "Fonds masqués",
			elysiaLabel_userProps: "Propriétés utilisateur",
			elysiaLabel_pickerLayout: "Disposition du sélecteur",
			elysiaLabel_switchTransition: "Transition de changement",
			elysiaLabel_switchTransitionDir: "Sens de la transition",
			elysiaLabel_switchTransitionSpeed: "Vitesse de transition",
			elysiaLabel_rotationSeeded: "Graine de rotation",
			elysiaLabel_sceneLiveFailures: "Échecs de scène",
			elysiaLabel_fontCustom: "Police personnalisée",
			elysiaLabel_ropeShown: "Corde affichée",
			elysiaLabel_ropeForm: "Forme de la corde",
			elysiaLabel_ropeScale: "Taille de la corde",
			elysiaLabel_noticeSeen: "Avis lu",
			crashTitle: "Moteur de thème : erreur de rendu de l'interface",
			crashHint: "Envoyez le texte d'erreur ci-dessus au mainteneur ; je corrigerai d'après la pile d'appels.",
			weNoWallpaper: "Définissez un fond d'écran dans les paramètres système, puis revenez actualiser ici.",
			audioErrNoWebAudio: "Web Audio n'est pas pris en charge dans cet environnement.",
			audioErrSystemUnsupported: "La capture de l'audio système n'est pas prise en charge ici.",
			audioErrNoTrack: "Aucune piste audio capturée. Cochez « Partager l'audio système ».",			islandPerfCores: "Cœurs",			islandPerfCores: "Cœurs",
			islandPerfCoresEmpty: "Pas encore de données par cœur (échantillonnage LHM requis)",
			puCanvasHint: "Choisissez une toile enregistrée ou créez-en une nouvelle ; le dessin s'ouvre dans une fenêtre séparée de la moitié de DSH.",
			puCanvasOpen: "Ouvrir la toile",
			puCanvasBlank: "Vide",
			puCanvasExport: "Enregistrer sous",
			puCanvasDelete: "Supprimer",
			puCanvasNone: "Aucune toile pour l'instant",
			puCanvasNew: "Nouvelle toile",
			puCanvasImport: "Ouvrir en local",
			puCanvasExported: "Enregistré sous",
			marketDevTitle: "Outils développeur · Import de plugins",
			marketDevChip: "Pas un plugin",
			marketDevSwitch: "Activer",
			marketDevHint: "Copiez le prompt ci-dessous pour une IA afin qu'elle écrive des configurations de plugins d'îlot, puis importez-les au format export/import.",
			marketDevPrompt: "Prompt pour l'IA",
			marketDevCopy: "Copier le prompt",
			marketDevCopied: "Copié ✓",
			islandMaterialGlass: "Verre dépoli",
			islandMaterialCustom: "Fond d'écran personnalisé",
			islandMaterialCustomColor: "Couleur de fond personnalisée",
			islandMaterialCustomColorHint: "L'algorithme de fond personnalisé dérive un fond aurore/lueur à partir de cette couleur.",
			islandBgImage: "Fond d'écran personnalisé",
			islandBgImageHint: "Choisissez une image comme fond de l'île ; partagée entre l'app et le bureau, dessinée proportionnellement avec ancre de recadrage.",
			islandBgVideo: "Vidéo",
			islandBgChoose: "Choisir une image…",
			islandBgReplace: "Remplacer l'image…",
			islandBgClear: "Effacer",
			islandBgUploading: "Envoi…",
			islandBgInvalid: "Impossible de lire cette image (PNG / JPG / WebP / GIF / BMP)",
			islandBgTooLarge: "Image trop lourde (40 Mo max)",
			islandBgFit: "Mode d'échelle",
			islandBgFitHint: "Couvrir remplit toute l'île ; Ajuster garde l'image entière avec du verre autour.",
			islandBgFitCover: "Couvrir (recadrer)",
			islandBgFitContain: "Ajuster (entière)",
			islandBgDim: "Assombrir le fond",
			islandBgZoom: "Zoom de recadrage",
			islandBgCrop: "Position du recadrage",
			islandBgCropHint: "La zone visible s'agrandit ou se réduit autour de l'ancre ; glissez pour ajuster.",
			islandBgCropOpen: "Ajuster la zone…",
			islandBgCropTitle: "Ajuster la zone conservée",
			islandBgCropHelp: "Glisser pour déplacer · molette pour zoomer · trait plein réduite / pointillé déployée",
			islandBgCropReset: "Réinitialiser",
			islandBgCropCancel: "Annuler",
			islandBgCropApply: "OK"
		};
		const ja = {
			section: "テーマエンジン",
			title: "テーマエンジン",
			look: "外観",
			renderGroup: "描画と状態",
			intro: "1つのプラグインで3つの背景モジュールを利用できます：内蔵 Liquid Glass、Wallpaper Engine、elysia395 互換。3つは同時に使えませんが、ダイナミックアイランドは独立して有効にできます。",
			enable: "テーマエンジンを有効化",
			weTabInstalled: "インストール済み",
			weTabDiscover: "見つける",
			weTabWorkshop: "ワークショップ",
			weTabDisabled: "このバージョンではインストール済みの壁紙のみ表示されます",
			weFilterResults: "絞り込み結果",
			weProps: "プロパティ",
			wePropColor: "テーマカラー",
			wePropColorAuto: "壁紙に追従",
			wePropVolume: "音量",
			wePropSpeed: "再生速度",
			wePropAlign: "配置",
			wePropOffset: "位置",
			wePropFlip: "反転",
			wePropFilter: "画像フィルター",
			wePropColorOptions: "カラーオプションを表示",
			wePresets: "マイプリセット",
			wePresetLoad: "読み込む",
			wePresetSave: "保存",
			wePresetSaved: "プリセットをローカルに保存しました。",
			wePresetLoaded: "ローカルのプリセットを読み込みました。",
			weApplyAll: "すべての壁紙に適用",
			weShare: "JSON を共有",
			weShareDone: "共有用 JSON を生成しました（UI デモ）。",
			weSelectHint: "左側で壁紙を選ぶと、右側にそのプロパティが表示されます。",
			wePlaylist: "プレイリスト",
			wePlaylistHint: "プレイリストは Wallpaper Engine が管理します。",
			weRead: "読み取り",
			weReadHint: "読み取り機能は Wallpaper Engine が管理します。",
			weSave: "保存",
			weConfig: "設定",
			weConfigHint: "詳細な設定は Wallpaper Engine を開いてください。",
			weAdd: "壁紙を追加",
			weEditor: "壁紙エディターを開く",
			weConfirm: "確定",
			weCancel: "キャンセル",
			weAlignCover: "カバー",
			weAlignContain: "収める",
			weAlignStretch: "ストレッチ",
			weAlignCenter: "中央",
			weFilterNone: "なし",
			weFilterMono: "モノクロ",
			weFilterWarm: "暖色",
			moduleTitle: "背景モジュール",
			moduleHint: "Liquid Glass 背景、Wallpaper Engine、elysia395 互換は同時に使用できず、1つだけ有効にできます。ダイナミックアイランドは独立しており、どのモジュールとも同時に有効にできます。",
			moduleGlass: "Liquid Glass 背景",
			moduleGlassHint: "内蔵レンダラー：デスクトップのリアルタイムキャプチャ + 13-tap ガウスぼかしの Liquid Glass",
			moduleWallpaper: "Wallpaper Engine",
			moduleWallpaperHint: "Wallpaper Engine の壁紙ライブラリを読み込み、リアルタイムで再生します",
			moduleElysia: "elysia395 壁紙エンジン互換",
			moduleElysiaHint: "elysia395 自身の設定パネルを直接埋め込みます。ここでの変更は、そのまま elysia395 の設定変更になります。",
			elysiaPanelLoading: "elysia395 の設定パネルを読み込み中…",
			elysiaPanelMissing: "elysia395 が登録した設定パネルが見つかりません。プラグインが有効になっていることを確認してから「更新」を押してください。",
			elysiaPanelError: "パネルの読み込みに失敗しました：",
			elysiaProfile: "プロファイル：",
			elysiaRestart: "プラグインはインストールされていますが、DSH を再起動するまで壁紙レイヤーは読み込まれません。両方を有効にすると、それぞれが1層ずつ描画します。",
			elysiaMissing: "プロファイルの依存関係にも node_modules にも壁紙エンジンプラグインが見つかりません。",
			elysiaSettings: "設定値",
			elysiaReadonly: "ここには elysia395 の現在の設定が表示されるだけで、書き戻しは行いません。変更するには elysia395 自身の設定パネルを開いてください。",
			elysiaConfig: "設定ファイル",
			elysiaWallpaper: "現在の壁紙",
			elysiaItems: "設定項目",
			elysiaUpdated: "最終更新",
			elysiaRefresh: "更新",
			elysiaOn: "オン",
			elysiaOff: "オフ",
			elysiaNoConfig: "プラグインはインストールされていますが、読み込める設定ファイルがまだありません。一度設定を保存すると、ここに表示されます。",
			elysiaReadError: "設定ファイルの読み込みに失敗しました：",
			elysiaLegacy: "これは旧形式の設定です。現在の構造に合わせて表示しています。",
			elysiaGroupLook: "画面",
			elysiaGroupPlayback: "再生",
			elysiaGroupGlass: "ガラスとテーマ",
			elysiaGroupLibrary: "壁紙ライブラリ",
			elysiaGroupOther: "その他",
			moduleIsland: "ダイナミックアイランド",
			moduleIslandHint: "独立したモジュールで、他のモジュールと同時に有効にできます",
			wallpaperGlassHint: "背景のぼかし、彩度、ガラスの着色、フロスト濃度、壁紙の暗さ、リキッドフローはガラスレイヤーのパラメータです。Wallpaper Engine と Liquid Glass は同じガラスレイヤーを共有するため、「Liquid Glass 背景」でまとめて調整します。",
			wallpaperGlassJump: "ガラスの外観を調整",
			appearanceSharedHint: "外観パラメータはモジュールごとに保存されます。ここで調整するのは現在のモジュール（Liquid Glass または Wallpaper Engine）自身の外観で、モジュールを切り替えても互いに影響しません。",
			moduleWeGlass: "Liquid Glass を有効化",
			moduleWeGlassHint: "オフにすると Wallpaper Engine は元の壁紙だけを表示し、Liquid Glass 効果は重なりません。",
			moduleIslandNote: "ダイナミックアイランドは Harness の上に重なる投影レイヤーです。状態と承認のブリッジはホストが担当し、ここでは表示と操作のみを行います。",
			islandTitle: "ダイナミックアイランド",
			islandIdle: "待機",
			islandIdleHint: "すべてのセッションがアイドル",
			islandRunning: "実行中",
			islandAwaiting: "保留中",
			islandCurrent: "現在",
			islandUnread: "未読",
			islandSubagents: "サブエージェント",
			islandSessions: "セッション",
			islandRuntime: "実行状態",
			islandCards: "カードレイアウト",
			islandCardsAll: "すべて",
			islandCardsScroll: "スクロール",
			islandCardsGroup: "分類",
			islandDeckUsed: "使用済み",
			islandDeckLeft: "残り",
			islandDeckInput: "入力",
			islandDeckOutput: "出力",
			islandDeckCacheMiss: "キャッシュミス",
			islandDeckPrev: "前のステップ",
			islandDeckNow: "このステップ",
			islandDeckNoApproval: "今回の承認は不要",
			islandDeckScroll: "スクロールで切替",
			islandPeak: "ピーク",
			islandOffPeak: "オフピーク",
			islandPeakHint: "北京時間：平日 00:30–08:30 と週末終日がオフピーク、それ以外はピーク。数字は次回切替までの時間です。",
			islandApiBalance: "API残高",
			islandApiBalanceHint: "残高ソース未設定のため — 表示",
			islandDiffTitle: "変更内容",
			islandDiffAdded: "追加",
			islandDiffRemoved: "削除",
			islandDiffEmpty: "表示できる変更はありません",
			islandDeckTotal: "合計",
			islandPhaseRun: "コマンドを実行中",
			islandPhaseEdit: "ファイルを編集",
			islandPhaseRead: "ファイルを表示",
			islandPhaseWait: "待機中",
			islandPhaseBrowse: "ウェブ検索",
			islandPhaseApproval: "承認待ち",
			islandPhaseDone: "生成完了",
			islandPhaseIdle: "アイドル",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "オープンプラットフォーム",
			islandLinkPlugins: "プラグイン管理",
			islandLinkTheme: "テーマエンジン",
			islandLinkFull: "フル版",
			islandCalendar: "カレンダー",
			islandCalendarToday: "今日",
			islandWeather: "天気",
			islandWeatherForecast: "7日間予報",
			islandWeatherLoading: "天気を取得中…",
			islandWeatherEmpty: "天気データなし",
			islandFeels: "体感",
			islandHumidity: "湿度",
			islandWind: "風速",
			islandWeatherCalendar: "天気とカレンダー",
			islandWeatherCity: "都市",
			islandWeatherCityHint: "天気の都市。空欄ならネットワーク位置",

			islandToolRead: "読取",
			islandToolEdit: "編集",
			islandToolWrite: "書込",
			islandToolRun: "実行",
			islandToolSearch: "検索",
			islandToolBrowse: "閲覧",
			islandToolDelegate: "委任",
			islandToolOther: "操作",
			islandTurn: "ターン",
			islandStatusIdle: "アイドル",
			islandStatusThinking: "思考中",
			islandStatusToolRunning: "ツール実行中",
			islandStatusApproval: "承認待ち",
			islandStatusInput: "回答待ち",
			islandStatusCompleted: "完了",
			islandStatusFailed: "失敗",
			islandStatusCancelled: "キャンセル済み",
			islandApprovalTitle: "承認が必要",
			islandApprovalOperation: "操作内容",
			islandApprovalNoDetail: "メインウィンドウから引数の詳細が提供されていません。上記の理由を確認してください。",
			islandApprovalTruncated: "内容が長いため省略されました",
			islandApprovalCommand: "コマンド",
			islandApprovalPath: "ファイル",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "検索",
			islandApprovalCode: "コード",
			islandApprovalArguments: "引数",
			islandOpenSession: "セッションを開く",
			islandApprove: "1回だけ許可",
			islandReject: "拒否",
			islandQuestionTitle: "回答が必要です",
			islandSubmitAnswer: "回答を送信",
			islandNoAnswer: "選択するか回答を入力してください",
			islandCustomAnswer: "カスタム回答…",
			islandAwaitingMain: "メインウィンドウで処理してください",
			islandActionAbove: "保留中の操作は上にあります",
			islandUsage: "使用量",
			islandToday: "今日",
			island7d: "過去7日間",
			island30d: "過去30日間",
			islandCacheHit: "キャッシュヒット",
			islandTools: "ツール",
			islandCost: "概算コスト",
			islandCostUnknown: "料金未設定",
			islandContext: "コンテキスト",
			islandUsageNote: "コストは料金表を設定すると表示されます。トークン数はホストの使用量記録に基づき、ローカル日付で区切られます。",
			islandSystem: "システムリソース",
			islandDisabled: "無効",
			islandUnavailable: "利用不可",
			islandCPU: "CPU",
			islandMemory: "メモリ",
			islandProcess: "プロセス",
			islandGPU: "GPU",
			islandTemp: "温度",
			islandCapabilities: "機能とプラグイン",
			islandRefresh: "更新",
			islandNative: "ネイティブサブプラグイン",
			islandPlugins: "読み込み済みプラグイン",
			islandNoPlugins: "利用可能なプラグイン一覧がありません",
			islandCapNote: "他の投影先はこのデータから動的にエントリを生成し、プラグイン UI をハードコードしないでください。",
			islandFocus: "集中タイマー",
			islandFocusHint: "ウィンドウが表示されフォーカスされている間の受動的な滞在時間のみを計測します。入力やモデル生成では一時停止しません。",
			islandFocusEnabled: "集中リマインダーを有効化",
			islandFocusEnabledHint: "しきい値に達したら画面から離れるよう促します。オフでもダイナミックアイランドの他の機能は使えます。",
			islandFocusIdle: "受動滞在のしきい値",
			islandFocusIdleHint: "連続してどのくらい滞在したら通知するか。",
			islandFocusRepeat: "自動繰り返し",
			islandFocusRepeatHint: "通知後に対処されない場合、自動で次のラウンドを開始します。0 はオフ。",
			islandFocusRepeatOff: "オフ",
			islandFocusStrict: "厳格モード",
			islandFocusStrictHint: "しきい値に達すると画面全体を覆い、「このラウンドをスキップ」と「厳格モードを終了」だけを残します。",
			islandFocusMinutes: "{n} 分",
			islandFocusReminder: "休憩の時間です",
			islandFocusReminderBody: "このセッションウィンドウに {n} 分間受動的に滞在しています。",
			islandFocusContinue: "このラウンドを続行",
			islandFocusSkip: "スキップ",
			islandFocusSkipWarn: "この時間も消費としてカウントされます。スキップしますか？",
			islandFocusConfirmSkip: "スキップする",
			islandFocusCancel: "キャンセル",
			islandFocusRestart: "タイマーをリセット",
			islandFocusRemaining: "残り",
			islandFocusRounds: "リマインダー回数",
			islandFocusStrictOn: "厳格モードが有効です",
			islandFocusStrictTitle: "画面から離れましょう",
			islandFocusStrictBody: "{n} 分間連続して受動的に滞在しています。手元のセッションを片付けてから戻ってきてください。",
			islandFocusSkipStrict: "このラウンドをスキップ（5分後に再開）",
			islandFocusExitStrict: "厳格モードを終了",
			islandFocusStrictFoot: "厳格モードでは自動繰り返しはありません。「このラウンドをスキップ」か「厳格モードを終了」のみです。",
			islandMaterial: "アイランドの質感",
			islandMaterialHint: "アイランドは背景モジュールとは独立したガラス設定を持ちます。リキッドは液体ガラスの壁紙を、フロストは内蔵のすりガラスを使い、壁紙を変えてもこの値は変わりません。",
			islandMaterialMode: "素材モード",
			islandMaterialModeHint: "自動は現在の背景モジュールに追従します。リキッド／フロストを固定することもできます。",
			islandMaterialAuto: "自動（背景に追従）",
			islandMaterialLiquid: "液体ガラス",
			islandMaterialFrost: "内蔵フロスト",
			islandMaterialOpacity: "ガラスの濃度",
			islandMaterialBlur: "背景のぼかし",
			islandMaterialSaturation: "背景の彩度",
			islandMaterialBrightness: "背景の明るさ",
			islandMaterialHighlight: "ハイライトの強さ",
			islandMaterialGrain: "フロストの粒子",
			islandLayout: "位置・サイズ・アニメーション",
			islandLayoutHint: "カプセルのアンカー位置、全体の視覚スケール、アニメーションの強度。",
			islandTheme: "外観テーマ",
			islandThemeHint: "ライト / ダークの表面。自動は DSH アプリのテーマに従います。",
			islandThemeAuto: "DSH に追従",
			islandThemeLight: "ライト",
			islandThemeDark: "ダーク",
			marketJump: "アイランド プラグインマーケット",
			marketJumpGo: "開く",
			marketJumpHint: "オプションプラグイン:ポモドーロ、パフォーマンス監視、オーディオ監視、デイリーチェックインなど。既定では何もインストールしません。",
			islandPerf: "パフォーマンス監視",
			islandPerfLoad: "負荷",
			marketStatusReady: "利用可能",
			islandPerfCore: "コア",
			islandPerfAvg: "コア平均",
			islandPerfIGpu: "内蔵GPU",
			islandPerfNetwork: "ネットワーク",
			islandPerfDisk: "ディスク",
			islandPerfRead: "読",
			islandPerfWrite: "書",
			islandPerfOnboard: "オンボード",
			islandPerfDetail: "詳細",
			islandPerfSimple: "簡易",
			puStart: "開始",
			puPause: "一時停止",
			puReset: "リセット",
			puClear: "クリア",
			puSave: "保存",
			puSend: "送信",
			puRestart: "やり直す",
			puSignIn: "チェックイン",
			puSigned: "チェックイン済み",
			puImport: "読み込み",
			puExport: "書き出し",
			puShot: "画面をキャプチャ",
			puAdmin: "管理者権限",
			puYes: "はい",
			puNo: "いいえ",
			puMin: "分",
			puTodayTomato: "今日のトマト",
			puFocus: "集中",
			puBreak: "休憩",
			puLuck: "今日の運勢",
			puStreak: "連続記録",
			puDo: "吉",
			puDont: "凶",
			puNoMedia: "再生中のメディアはありません",
			puAudioPlaying: "再生中",
			puAudioPaused: "一時停止",
			puMinesweeper: "マインスイーパー",
			puMemory: "記憶カード",
			puIdiom: "ことわざつなぎ",
			puMoves: "手数",
			puWin: "勝ち!",
			puLose: "爆弾!",
			puIdiomBad: "つながりません。別のを試して",
			puIdiomHint: "最後の文字で始まることわざを入力…",
			puNoNotice: "通知はありません",
			puThickness: "太さ",
			puSeeSaved: "保存先",
			puFailed: "失敗",
			puUploadHint: "設定を書き出すか、貼り付けて読み込み",
			puCopied: "クリップボードにコピーしました",
			puImported: "読み込みました",
			puImportBad: "無効な設定です",
			puElevateHint: "独立した最前面のフローティングウィンドウ。ドラッグで移動できます。",
			puSent: "送信しました",
			puUseHint: "3 秒後にフォーカス中のウィンドウへ文字を送信",
			puDesktopStart: "デスクトップに表示",
			puDesktopStop: "デスクトップアイランドを閉じる",
			puDesktopRunning: "実行中",
			puDesktopStopped: "非表示",
			puFortuneGreat: "大吉",
			puFortuneGood: "中吉",
			puFortuneSmall: "小吉",
			puFortuneMinor: "末吉",
			puFortuneBad: "小凶",
			puActCode: "コードを書く",
			puActSleep: "早寝",
			puActMilkTea: "ミルクティー",
			puActSlack: "ひと休み",
			puActMeeting: "会議",
			puActSport: "運動",
			puActTidy: "デスク整理",
			puActFeast: "ごちそう",
			islandPosition: "位置",
			islandPositionHint: "カプセルと展開パネルの画面アンカー。",
			islandPositionCenter: "中央",
			islandPositionLeft: "左",
			islandPositionRight: "右",
			islandSize: "サイズ",
			islandAnim: "アニメーション",
			islandAnimHint: "フルはすべての動きを維持、リデュースは短い遷移で直接切り替え、オフはすべてのアニメーションを無効化します。",
			islandAnimFull: "フル",
			islandAnimReduced: "リデュース",
			islandAnimOff: "オフ",
			islandHost: "ホスト",
			islandConfigNote: "設定：~/.dsh/dsh-island-config.json",
			islandOffline: "切断",
			islandConnecting: "接続中",
			islandCollapse: "折りたたむ",
			islandNoSessions: "アクティブなセッションはありません",
			islandCompleted: "完了",
			modulePlugin: "プラグイン管理",
			modulePluginHint: "このプラグインのバージョン、更新、実行状態を表示します。",
			pluginHint: "モジュールの選択、更新の確認、壁紙の状態をここにまとめています。",
			moduleMarket: "アイランド プラグインマーケット",
			marketHint: "構想スケッチのオプションプラグインです。有効にするまでインストールも実行もしません。",
			marketSearch: "プラグインを検索…",
			marketCatAll: "すべて",
			marketCatIsland: "アイランド",
			marketCatTool: "ツール",
			marketCatFun: "ゲーム",
			marketCatIntegrate: "連携",
			marketStatusPlanned: "構想中",
			marketComingSoon: "近日公開",
			marketEmpty: "一致するプラグインはありません",
			marketCount: "オプションプラグイン {n} 件",
			marketPomodoro: "ポモドーロ",
			marketPomodoroDesc: "アイランドの集中タイマー:区間タイマーと今日のポモドーロ数。",
			marketPerf: "パフォーマンス監視",
			marketPerfDesc: "CPU / GPU / メモリ / ネットワーク / ディスクを島に1行で表示。",
			marketAudio: "オーディオ監視",
			marketAudioDesc: "再生中のメディア・進行状況・音量を主要プレーヤーから取得。",
			marketCheckin: "デイリーチェックイン",
			marketCheckinDesc: "今日の運勢:人気運、宜・忌、連続チェックイン日数。",
			marketMindmap: "マインドマップ",
			marketMindmapDesc: "会話で /mind と入力すると島にマインドマップが自動で表示。",
			marketNotify: "システム通知",
			marketNotifyDesc: "Windows / QQ / WeChat / DingTalk / Feishu の通知をまとめて表示。",
			marketAi: "AI 連携",
			marketAiDesc: "デスクトップのローカルモデル対話ウィンドウ。スクショと範囲選択に対応。",
			marketDownload: "マルチスレッドダウンローダー",
			marketDownloadDesc: "リンクを貼るだけで並列ダウンロード。進捗と速度を島に表示。",
			marketCanvas: "おえかきボード",
			marketCanvasDesc: "島で落書きや下書き。自動補正とカラー選択付き。",
			marketFun: "ミニゲーム",
			marketFunDesc: "待ち時間にマインスイーパー・記憶カード・ことわざつなぎ。",
			marketUpload: "プラグイン投稿",
			marketUploadDesc: "自作の Dynamic Island プラグインをアップロードして共有。",
			marketElevate: "システム権限",
			marketElevateDesc: "アイランドをシステムレベルの常に最前面のオーバーレイとしてデスクトップ上に直接表示します(DSH ウィンドウに依存しません)。",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "DSH にデスクトップを見せる:スクリーンショットと画面録画。",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "DSH にマウスとキーボードを操作させる。",
			moduleLocked: "elysia395 壁紙エンジンをインストールすると、ここに互換オプションが表示されます。",
			wallpaper: "デスクトップ壁紙を同期",
			wallpaperHint: "現在のデスクトップをキャプチャします（Wallpaper Engine の動く壁紙を含む）。このウィンドウの背後に他のアプリがある場合、そのアプリの隠れている部分も合成されます。",
			blur: "背景のぼかし",
			saturation: "背景の彩度",
			tint: "ガラスの着色",
			veil: "フロスト濃度",
			veilHint: "低いほど透明（ほぼ素のガラス）に、高いほどすりガラス状になります。明るい壁紙で文字が見えにくいときは少し上げてください。",
			dim: "壁紙の暗さ",
			flow: "リキッドフロー",
			flowHint: "壁紙の屈折、分散、ハイライトの流れの強さ。",
			sourceLabel: "背景ソース",
			sourceHint: "「リアルデスクトップ」は画面座標でデスクトップを1:1にマッピングします（アイコンを含む）。「壁紙のみ」はアイコンなしの壁紙画像だけを使います。",
			sourceDesktop: "リアルデスクトップ（アイコン含む）",
			sourceWallpaper: "壁紙のみ（アイコンなし）",
			refreshNow: "今すぐ更新",
			reset: "既定に戻す",
			status: "壁紙の状態",
			ready: "同期済み",
			missing: "壁紙が見つかりません",
			error: "読み取り失敗",
			off: "無効",
			unknown: "—",
			version: "バージョン",
			moveHint: "ウィンドウ上でマウスを動かすと、ガラスのハイライトが追従します。",
			perf: "パフォーマンス保護",
			fps: "最大フレームレート",
			fpsHint: "内蔵GPU では 30 fps を推奨。「無制限」は単体GPU のデスクトップ機でのみ使用してください。",
			autoScale: "動的解像度",
			renderMode: "描画エンジン",
			renderModeHint: "WebGL は互換性が最も高く、WebGPU は GPU/ブラウザの対応が必要です。どちらのモードもガウスぼかしはシェーダーで処理します。",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "Anti-aliasing (SSAA)",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL（推奨）",
			renderWebgpu: "WebGPU（実験的）",
			webgpuUnavailable: "この環境では WebGPU を利用できないため、WebGL に自動で戻しました。",
			autoScaleHint: "フレーム時間が長すぎるとシェーダーの解像度を下げて保護し、滑らかになると自動で戻します。",
			unlimited: "無制限",
			staticMode: "GPU の描画異常：静的な半透明マスクに切り替えました。冷えてから「再試行」を押すと Liquid Glass を復元できます。",
			autoDisabled: "GPU 異常が2回続いたため、Liquid Glass を自動で無効にしました。マシンが冷えたことを確認してから手動で有効にしてください。",
			retry: "再試行",
			noticeClose: "わかりました",
			renderer: "描画モード",
			running: "流動中",
			idleState: "オンデマンド描画",
			pausedState: "一時停止中",
			frozen: "フリーズ（静的）",
			scale: "描画解像度",
			frames: "累計フレーム",
			hardware: "GPU",
			hardwareHint: "起動時にバックグラウンドで読み取り（WEBGL_debug_renderer_info）、パフォーマンス段階の選択にのみ使用します。どこにもアップロードしません。",
			preset: "スマートプリセット",
			presetHint: "GPU に合わせてパフォーマンス段階を自動選択します。切り替えで変わるのはフレームレート、エンジン、解像度の上限だけで、壁紙や見た目の設定には触れません。",
			presetAuto: "自動（GPU に追従）",
			presetIgpu: "内蔵GPU セーフ",
			presetBalanced: "単体GPU バランス",
			presetBeast: "ハイエンド解放",
			tier_igpu: "内蔵GPU",
			tier_balanced: "エントリー単体GPU",
			tier_beast: "ハイエンド単体GPU",
			tier_unknown: "不明な GPU",
			igpuNotice: "内蔵GPU を検出したため、パフォーマンス保護モードを有効にしました：30 fps、動的解像度。",
			balancedNotice: "単体GPU を検出したため、バランスモードを有効にしました：60 fps + 動的解像度。",
			beastNotice: "高性能 GPU を検出したため、解放モードを有効にしました：WebGPU + 高フレームレート。",
			presetClamped: "この段階は GPU の安全範囲を超えるため、保護設定に自動で戻しました。",
			fpsWarn: "内蔵GPU では 40 fps を超えても滑らかにならず、熱くなるだけです。",
			behind: "隠れたウィンドウを合成",
			behindHint: "有効にすると、ウィンドウの背後にあるアプリも背景にキャプチャされ、ガラス越しに透けて見えます（キャプチャごとに 0.3〜0.8 秒多くかかります）。オフの場合はデスクトップの下地のみを残します。",
			ink: "文字色",
			inkHint: "背景の明るさに応じて黒/白の文字を自動で切り替えます。手動で選んだ場合は尊重され、書き換えられません。",
			inkHintWeb: "壁紙のサムネイルから抽出（ページのピクセルは読み取れません）",
			inkAuto: "自動（背景の明るさ）",
			inkDark: "濃い文字",
			inkLight: "明るい文字",
			updateGroup: "更新とダウンロード",
			updateHint: "npm、GitHub、git の3つの経路で最新バージョンを確認します。「ダウンロード」は該当ページを開きます。",
			checkUpdate: "更新を確認",
			diagGroup: "診断ログ",
			diagHint: "別の PC でテストするときは、エクスポートを押すとバージョン、ハードウェア、壁紙の状態、ページスナップショットを含むログファイルが生成されます。それを送り返してください。",
			exportLog: "ログをエクスポート",
			exporting: "エクスポート中…",
			copyLog: "ログをコピー",
			logSaved: "保存先",
			logCopied: "クリップボードにコピーしました。",
			logHostOnly: "ページスナップショットをリクエストに添付できなかったため、ログにはホスト側の情報のみ含まれます。",
			logHostMissing: "エクスポート API がまだ読み込まれていません（デスクトップアプリを再起動すると使えます）。代わりにページスナップショットをダウンロードしました：",
			checking: "確認中…",
			updateCurrent: "現在のバージョン",
			updateUpToDate: "最新です",
			updateAvailable: "新しいバージョンがあります",
			updateFailed: "確認に失敗しました",
			updateNotPublished: "未公開",
			updateTimeout: "ネットワークタイムアウト",
			updateUnreachable: "接続できません",
			download: "ダウンロード",
			updateInstallHint: "他の PC へのインストール：プラグイン管理 → インストール → dsh-theme-engine。",
			sourceWe: "Wallpaper Engine プロジェクト",
			sourceFile: "ローカルファイル",
			wePick: "壁紙の選択",
			weGroup: "壁紙ハブ（Wallpaper Engine）",
			weHint: "本機の Steam / Wallpaper Engine の壁紙ライブラリを読み込みます。動画壁紙はそのままガラス背景に使え、シーン/ウェブ壁紙は WE が再生し、リアルタイムのデスクトップキャプチャ経由でガラスに入ります。",
			weNoEngine: "本機に Wallpaper Engine がインストールされていません。以下のプロパティパネルとローカルファイルはそのまま使えますが、壁紙ライブラリは表示されません。",
			weHintAlign: "配置、位置、反転、再生速度はガラス背景のレイヤーにのみ作用し、Wallpaper Engine 自体の設定は変更しません。",
			weAlignPixel: "ピクセル（1:1）",
			wePropMute: "ミュート",
			wePropMuteHint: "壁紙は既定でミュートです。音量を上げたうえで手動でミュートを解除すると音が出ます。",
			wePropAudio: "システムオーディオ",
			wePropAudioHint: "音に反応する壁紙はシステム音声を読み取ることで動きます。有効にすると 128 バンドのスペクトルをページに送ります。拒否された場合、ページは内蔵の合成スペクトルに自動でフォールバックします。",
			weAudioStart: "有効化",
			weAudioStop: "停止",
			weAudioLive: "接続済み",
			weAudioDenied: "拒否されました",
			weAudioAsking: "要求中",
			weAudioIdle: "オフ",
			weAudioStale: "DSH の再起動が必要",
			wePropReset: "プロパティを既定に戻す",
			weOwnProps: "壁紙プロパティ",
			weOwnHint: "これらのコントロールは壁紙自身の project.json で定義されており、Wallpaper Engine の「プロパティ」パネルと同じものです。変更は即座に反映されます。",
			weOwnScheme: "テーマカラー",
			wePanelShow: "壁紙付属の設定パネルを表示",
			wePanelShowHint: "既定では非表示です。壁紙が描く設定ドロワーはチャットの上に重なるため、壁紙のパラメータを調整するときだけ有効にしてください。",
			wePresetName: "プリセット名",
			wePresetDelete: "削除",
			wePresetEmpty: "プリセットはまだありません。プロパティを調整し、名前を付けて保存してください。",
			weShareHint: "ここはプリセット JSON です。他の人にコピーしたり、他の人の JSON を貼り付けてインポートできます。",
			weImport: "インポート",
			weJsonBad: "この JSON を読み取れませんでした。確認してもう一度試してください。",
			weStorePage: "Wallpaper Engine（Steam ストア）",
			weMissing: "Wallpaper Engine が見つかりません",
			weRunning: "Wallpaper Engine 実行中",
			weNotRunning: "Wallpaper Engine 未実行",
			weCurrent: "現在：",
			weRefresh: "壁紙ライブラリを更新",
			weLoading: "読み込み中…",
			weStore: "Watt アクセラレータ（Microsoft Store）",
			weSearch: "壁紙を検索…",
			weFilter_all: "すべて",
			weFilter_video: "動画",
			weFilter_scene: "シーン",
			weFilter_web: "ウェブ",
			weType_video: "動画",
			weType_scene: "シーン",
			weType_web: "ウェブ",
			weType_other: "その他",
			weType_app: "アプリ",
			weGold: "Wallpaper Engine ゴールドバッジ",
			weEmpty: "絞り込み条件に一致する壁紙はありません。",
			weApplied: "ガラス背景として適用しました。",
			weApply: "ガラス背景として適用",
			weInUse: "使用中",
			weScenePlay: "WebWallGL で再生",
			weSwitching: "切り替え中…",
			weSwitched: "Wallpaper Engine に壁紙を切り替えさせました。ガラスはリアルタイムのデスクトップに追従します。",
			weSwitchFailed: "切り替えに失敗しました：",
			weOpenInWe: "WE で切り替え",
			weScenePlayHint: "シーンは Wallpaper Engine が再生します。ここから WE に切り替えを指示し、ガラスは静止画で代用せず、リアルタイムのデスクトップに追従します。",
			weSceneEngineHint: "内蔵 WebWallGL エンジンでリアルタイム描画します（サブセット：画像・テキスト・パーティクル・一般的なシェーダーとエフェクト。モデル、ボーン、完全な SceneScript セマンティクスは非対応）。",
			wePreviewOnly: "シーン/ウェブ壁紙には読み取れる映像がないため、プレビュー画像を表示しています。デスクトップの壁紙は変更されません。",
			wePreviewNone: "この項目にはプレビュー画像も、直接読み取れる動画ファイルもありません。",
			weSceneUnsupported: "内蔵エンジンでシーンを読み込めなかったため、静的プレビューを表示しています（デスクトップキャプチャには切り替えません）。",
			weScenePartial: "軽量エンジンで再生中です。一部のレイヤーやエフェクトは未対応です。詳細はコンソールを参照してください。",
			weSceneScripts: "シーンスクリプトを許可",
			weSceneScriptsHint: "スクリプトはページのコンテキストで実行され、セキュリティサンドボックスではありません。信頼できるシーンでのみ有効にしてください。",
			weSceneFlag: "WE シーン",
			weWebOpening: "ウェブ壁紙のサンドボックスを準備中…",
			weWebApplied: "ウェブ壁紙はサンドボックス内で描画され、その上にガラス効果が重なります。",
			weWebFailed: "ウェブ壁紙を開けませんでした：この項目には使える index.html がありません。元に戻しました。",
			weGlassGroup: "ガラスの外観",
			modesGroup: "外観モード（4種）",
			modesIndependentHint: "各モードはそれぞれパラメータを保存します。ライトで調整した値がダークに影響することはありません。",
			modeResetColor: "既定色に戻す",
			modeSampledColor: "現在のメインカラー",
			modeResample: "色を再取得",
			modesHint: "ガラス色を壁紙に追従させるか手動で指定します。ガラス面の下地色のみを上書きし、DSH 自体のテーマ設定は変更しません。",
			mode_auto: "テーマに追従",
			mode_light: "ライト",
			mode_dark: "ダーク",
			mode_custom: "カスタムカラー",
			mode_intelligent: "スマートサンプリング",
			modeHint_auto: "ガラスの下地色が DSH のライト/ダークテーマに追従します（現在の動作）。",
			modeHint_light: "常にライトのガラスを使用します。",
			modeHint_dark: "常にダークのガラスを使用します。",
			modeHint_custom: "下の色からガラス下地の配色を生成します。",
			modeHint_intelligent: "現在の壁紙のメインカラーからガラス下地色を生成します。",
			modeCustomColor: "ガラスのメインカラー",
			modeAutoInvert: "常にダークガラスを使用",
			modeAutoInvertHint: "明るい壁紙でもダークガラスを維持します：暗い下地、明るい文字、暗いカード。フロストは文字がはっきり読めるかどうかに応じて自動で厚くなるだけで、明るく見せるためにカードを白く塗ることはありません。オフにすると DSH テーマに追従します。",
			browserRoots: "ドライブ",
			browserUp: "上の階層",
			browserEmpty: "ここに使えるメディアファイルはありません。",
			audioGroup: "サウンド",
			audioHint: "ガラスの背後に音を響かせます：Wallpaper Engine 自身の音声（WE が再生）を使うか、ここでローカルの音楽プレイリストを再生し、ビートに合わせてガラスを揺らせます。",
			audioEnable: "ローカル音声を再生",
			audioPlaylist: "プレイリスト",
			audioPlaylistHint: "mp3 / flac / wav / ogg / m4a / aac / opus に対応しています。順番にループ再生します。",
			audioAdd: "音声を追加",
			audioEmpty: "音声ファイルはまだありません。",
			audioRate: "再生速度",
			audioVolume: "音量",
			audioReactive: "オーディオリアクティブ",
			audioReactiveHint: "音声のエネルギーをシェーダーに渡し、ビートに合わせて液面を揺らします（低音がより強調されます）。",
			audioSystem: "システムオーディオ",
			audioSystemHint: "本機で再生中の音を取得してリアクティブ効果に使います（ブラウザの共有許可が必要）。二重再生はしません。",
			audioSystemOn: "システムオーディオを有効化",
			audioSystemOff: "システムオーディオを無効化",
			audioTest: "試聴",
			audioBlocked: "ブラウザが自動再生をブロックしました。「試聴」を押して再生を開始してください。",
			audioSystemDenied: "システムオーディオの許可がキャンセルされました。",
			audioFailed: "音声の読み込みに失敗しました。",
			elysiaLabel_scrim: "スクリム",
			elysiaLabel_border: "枠線",
			elysiaLabel_blur: "ガラスのぼかし",
			elysiaLabel_wallpaperBlur: "壁紙のぼかし",
			elysiaLabel_backgroundBrightness: "明るさ",
			elysiaLabel_backgroundContrast: "コントラスト",
			elysiaLabel_backgroundSaturate: "彩度",
			elysiaLabel_wallpaperOpacity: "壁紙の不透明度",
			elysiaLabel_objectFit: "フィット方式",
			elysiaLabel_flip: "反転",
			elysiaLabel_contentRatingFilter: "コンテンツレーティング",
			elysiaLabel_typeFilter: "種類フィルター",
			elysiaLabel_playbackRate: "再生速度",
			elysiaLabel_videoVolume: "音量",
			elysiaLabel_videoAudioEnabled: "動画の音声",
			elysiaLabel_fpsCap: "フレームレート上限",
			elysiaLabel_sceneLive: "シーンのライブ表示",
			elysiaLabel_sceneLiveFps: "シーン FPS",
			elysiaLabel_liveBootDelay: "起動遅延",
			elysiaLabel_audioSource: "オーディオソース",
			elysiaLabel_adapterTarget: "アダプターターゲット",
			elysiaLabel_mediaIntegration: "メディア連携",
			elysiaLabel_mediaLyricsOnline: "オンライン歌詞",
			elysiaLabel_pauseOnHidden: "非表示時に一時停止",
			elysiaLabel_pauseOnBlur: "フォーカス喪失時に一時停止",
			elysiaLabel_pauseOnBattery: "バッテリー駆動時に一時停止",
			elysiaLabel_glassAlpha: "ガラスの透明度",
			elysiaLabel_glassColor: "ガラス色",
			elysiaLabel_accent: "アクセントカラー",
			elysiaLabel_themeFollow: "テーマに追従",
			elysiaLabel_glassWindow: "ウィンドウガラス",
			elysiaLabel_edgeCompat: "エッジ互換",
			elysiaLabel_sidebarGlass: "サイドバーガラス",
			elysiaLabel_sidebarBlur: "サイドバーのぼかし",
			elysiaLabel_sidebarAlpha: "サイドバーの透明度",
			elysiaLabel_sidebarContentAlpha: "サイドバー内容の透明度",
			elysiaLabel_leftSidebarGlass: "左サイドバーガラス",
			elysiaLabel_sidebarColor: "サイドバー色",
			elysiaLabel_sidebarContentColor: "サイドバー内容の色",
			elysiaLabel_caretColor: "カーソル色",
			elysiaLabel_rotationEnabled: "自動ローテーション",
			elysiaLabel_rotationGroupId: "ローテーショングループ ID",
			elysiaLabel_rotationGroups: "ローテーショングループ",
			elysiaLabel_hiddenIds: "非表示の壁紙",
			elysiaLabel_userProps: "ユーザープロパティ",
			elysiaLabel_pickerLayout: "ピッカーレイアウト",
			elysiaLabel_switchTransition: "切り替えトランジション",
			elysiaLabel_switchTransitionDir: "トランジション方向",
			elysiaLabel_switchTransitionSpeed: "トランジション速度",
			elysiaLabel_rotationSeeded: "ローテーションシード",
			elysiaLabel_sceneLiveFailures: "シーンの失敗記録",
			elysiaLabel_fontCustom: "カスタムフォント",
			elysiaLabel_ropeShown: "ロープ表示",
			elysiaLabel_ropeForm: "ロープ形状",
			elysiaLabel_ropeScale: "ロープの大きさ",
			elysiaLabel_noticeSeen: "お知らせ既読",
			crashTitle: "テーマエンジン：UI の描画に失敗しました",
			crashHint: "上のエラーメッセージをメンテナーに送ってください。スタックトレースから修正します。",
			weNoWallpaper: "システム設定でデスクトップ壁紙を設定してから、ここに戻って更新してください。",
			audioErrNoWebAudio: "この環境では Web Audio がサポートされていません。",
			audioErrSystemUnsupported: "この環境ではシステムオーディオのキャプチャがサポートされていません。",
			audioErrNoTrack: "オーディオトラックを取得できませんでした。「システムオーディオを共有」にチェックを入れてください。",			islandPerfCores: "コア",
			islandPerfCoresEmpty: "コア別データはまだありません（LHM サンプリングが必要）",
			puCanvasHint: "保存済みのキャンバスを選ぶか新規作成。描画は DSH の半分のサイズの別ウィンドウで開きます。",
			puCanvasOpen: "キャンバスを開く",
			puCanvasBlank: "空白",
			puCanvasExport: "名前を付けて保存",
			puCanvasDelete: "削除",
			puCanvasNone: "キャンバスはまだありません",
			puCanvasNew: "新規キャンバス",
			puCanvasImport: "ローカルから開く",
			puCanvasExported: "別名で保存しました",
			marketDevTitle: "開発者ツール · プラグインアップロード",
			marketDevChip: "プラグインではない",
			marketDevSwitch: "有効",
			marketDevHint: "下のプロンプトをコピーして AI に渡すと、アイランドのプラグイン設定を生成できます。エクスポート/インポート形式で取り込めます。",
			marketDevPrompt: "AI 用プロンプト",
			marketDevCopy: "プロンプトをコピー",
			marketDevCopied: "コピーしました ✓",
			islandMaterialGlass: "すりガラス",
			islandMaterialCustom: "カスタム壁紙",
			islandMaterialCustomColor: "カスタム背景色",
			islandMaterialCustomColorHint: "カスタム背景アルゴリズムがこの色からオーロラ/グロー背景を生成します。",
			islandBgImage: "カスタム壁紙",
			islandBgImageHint: "画像を島の背景に設定します。アプリ内とデスクトップで共有され、比率を保って切り抜き中心を基準に描画されます。",
			islandBgVideo: "動画",
			islandBgChoose: "画像を選択…",
			islandBgReplace: "画像を変更…",
			islandBgClear: "クリア",
			islandBgUploading: "アップロード中…",
			islandBgInvalid: "画像を読み込めません（PNG / JPG / WebP / GIF / BMP）",
			islandBgTooLarge: "画像が大きすぎます（最大 40 MB）",
			islandBgFit: "拡縮方法",
			islandBgFitHint: "塗りつぶしは島全体を覆い、全体を表示は周囲にガラスを残して画像全体を表示します。",
			islandBgFitCover: "塗りつぶし（切り抜き）",
			islandBgFitContain: "全体を表示",
			islandBgDim: "背景の暗さ",
			islandBgZoom: "切り抜きズーム",
			islandBgCrop: "切り抜き位置",
			islandBgCropHint: "サイズ変更時は切り抜き中心を軸に表示範囲が伸縮します。ドラッグで調整できます。",
			islandBgCropOpen: "表示領域を調整…",
			islandBgCropTitle: "壁紙の表示領域を調整",
			islandBgCropHelp: "ドラッグで移動 · ホイールでズーム · 実線：収納 / 破線：展開",
			islandBgCropReset: "リセット",
			islandBgCropCancel: "キャンセル",
			islandBgCropApply: "OK"
		};
		const pt = {
			section: "Motor de temas",
			title: "Motor de temas",
			look: "Aparência",
			renderGroup: "Renderização e estado",
			intro: "Um único plugin, três módulos de fundo: Liquid Glass integrado, Wallpaper Engine e compatibilidade com elysia395. Escolha apenas um; o Dynamic Island é independente.",
			enable: "Ativar o Motor de temas",
			weTabInstalled: "Instalados",
			weTabDiscover: "Descobrir",
			weTabWorkshop: "Oficina",
			weTabDisabled: "Esta versão mostra apenas papéis de parede instalados",
			weFilterResults: "Resultados filtrados",
			weProps: "Propriedades",
			wePropColor: "Tema de cores",
			wePropColorAuto: "Seguir papel de parede",
			wePropVolume: "Volume",
			wePropSpeed: "Velocidade de reprodução",
			wePropAlign: "Alinhamento",
			wePropOffset: "Posição",
			wePropFlip: "Inverter",
			wePropFilter: "Filtro de imagem",
			wePropColorOptions: "Mostrar opções de cor",
			wePresets: "Suas predefinições",
			wePresetLoad: "Carregar",
			wePresetSave: "Salvar",
			wePresetSaved: "Predefinição salva neste dispositivo.",
			wePresetLoaded: "Predefinição local carregada.",
			weApplyAll: "Aplicar a todos os papéis de parede",
			weShare: "Compartilhar JSON",
			weShareDone: "JSON de compartilhamento gerado (demonstração da interface).",
			weSelectHint: "Selecione um papel de parede à esquerda para ver as propriedades à direita.",
			wePlaylist: "Lista de reprodução",
			wePlaylistHint: "A lista de reprodução é gerenciada pelo Wallpaper Engine.",
			weRead: "Ler",
			weReadHint: "A leitura é gerenciada pelo Wallpaper Engine.",
			weSave: "Salvar",
			weConfig: "Configurar",
			weConfigHint: "Abra o Wallpaper Engine para mais configurações.",
			weAdd: "Adicionar papel de parede",
			weEditor: "Abrir editor de papel de parede",
			weConfirm: "Confirmar",
			weCancel: "Cancelar",
			weAlignCover: "Cobrir",
			weAlignContain: "Ajustar",
			weAlignStretch: "Esticar",
			weAlignCenter: "Centralizar",
			weFilterNone: "Nenhum",
			weFilterMono: "Preto e branco",
			weFilterWarm: "Quente",
			moduleTitle: "Módulos de fundo",
			moduleHint: "Liquid Glass, Wallpaper Engine e a compatibilidade com elysia395 são mutuamente exclusivos: ative só um. O Dynamic Island é independente e pode rodar com qualquer módulo.",
			moduleGlass: "Fundo Liquid Glass",
			moduleGlassHint: "Renderização integrada: captura da área de trabalho em tempo real + Liquid Glass gaussiano de 13 taps",
			moduleWallpaper: "Wallpaper Engine",
			moduleWallpaperHint: "Lê a biblioteca do Wallpaper Engine e reproduz em tempo real",
			moduleElysia: "Compatibilidade com o motor elysia395",
			moduleElysiaHint: "Incorpora o próprio painel de configurações dele; alterar aqui é alterar a configuração dele.",
			elysiaPanelLoading: "Carregando o painel de configurações do elysia395…",
			elysiaPanelMissing: "Nenhum painel de configurações registrado pelo elysia395 foi encontrado. Confirme que o plugin está ativado e clique em Atualizar.",
			elysiaPanelError: "Falha ao ler o painel: ",
			elysiaProfile: "Arquivo de configuração: ",
			elysiaRestart: "O plugin está instalado; a camada de papel de parede dele só será carregada após reiniciar o DSH. Com os dois ativados, cada um desenha uma camada.",
			elysiaMissing: "O plugin do motor de papéis de parede não foi encontrado nas dependências do profile nem em node_modules.",
			elysiaSettings: "Valores das configurações",
			elysiaReadonly: "Aqui só são exibidas as configurações atuais do elysia395, sem gravar de volta; para alterar, abra o painel de configurações dele.",
			elysiaConfig: "Arquivo de configuração",
			elysiaWallpaper: "Papel de parede atual",
			elysiaItems: "Itens de configuração",
			elysiaUpdated: "Última alteração",
			elysiaRefresh: "Atualizar",
			elysiaOn: "Ativado",
			elysiaOff: "Desativado",
			elysiaNoConfig: "O plugin está instalado, mas ainda não há um arquivo de configuração legível; ele aparecerá aqui depois que as configurações forem salvas uma vez.",
			elysiaReadError: "Falha ao ler o arquivo de configuração: ",
			elysiaLegacy: "Este é um formato de configuração antigo, exibido com a estrutura atual.",
			elysiaGroupLook: "Imagem",
			elysiaGroupPlayback: "Reprodução",
			elysiaGroupGlass: "Vidro e tema",
			elysiaGroupLibrary: "Biblioteca de papéis de parede",
			elysiaGroupOther: "Outros",
			moduleIsland: "Dynamic Island",
			moduleIslandHint: "Módulo independente; pode ser ativado junto com outros módulos",
			wallpaperGlassHint: "Desfoque do fundo, saturação, tonalidade do vidro, densidade do fosco, escurecimento e fluxo líquido pertencem à camada de vidro. O Wallpaper Engine e o Liquid Glass compartilham a mesma camada de vidro, que é ajustada em “Fundo Liquid Glass”.",
			wallpaperGlassJump: "Ajustar a aparência do vidro",
			appearanceSharedHint: "Os parâmetros de aparência são salvos por módulo: aqui você ajusta a aparência do módulo atual (Liquid Glass ou Wallpaper Engine); trocar de módulo não afeta os outros.",
			moduleWeGlass: "Ativar Liquid Glass",
			moduleWeGlassHint: "Quando desativado, o Wallpaper Engine exibe apenas o papel de parede original, sem o efeito Liquid Glass.",
			moduleIslandNote: "O Dynamic Island é uma camada de projeção sobre o Harness; o host cuida do estado e da ponte de aprovação, e esta camada cuida apenas da apresentação e da interação.",
			islandTitle: "Dynamic Island",
			islandIdle: "Em espera",
			islandIdleHint: "Todas as sessões ociosas",
			islandRunning: "Em execução",
			islandAwaiting: "Pendente",
			islandCurrent: "Atual",
			islandUnread: "Não lidas",
			islandSubagents: "Subagentes",
			islandSessions: "Sessões",
			islandRuntime: "Estado de execução",
			islandCards: "Layout dos cartões",
			islandCardsAll: "Tudo",
			islandCardsScroll: "Rolagem",
			islandCardsGroup: "Agrupado",
			islandDeckUsed: "Usado",
			islandDeckLeft: "Restante",
			islandDeckInput: "Entrada",
			islandDeckOutput: "Saída",
			islandDeckCacheMiss: "Falha de cache",
			islandDeckPrev: "Passo anterior",
			islandDeckNow: "Este passo",
			islandDeckNoApproval: "Sem aprovação neste turno",
			islandDeckScroll: "Role para trocar",
			islandPeak: "Pico",
			islandOffPeak: "Fora de pico",
			islandPeakHint: "Horário de Pequim: dias úteis 00:30–08:30 e fins de semana são fora de pico, o resto é pico; o número indica o tempo até a próxima mudança.",
			islandApiBalance: "Saldo da API",
			islandApiBalanceHint: "Sem fonte de saldo; mostra —",
			islandDiffTitle: "Detalhes da alteração",
			islandDiffAdded: "Adicionado",
			islandDiffRemoved: "Removido",
			islandDiffEmpty: "Nenhuma alteração para mostrar",
			islandDeckTotal: "Total",
			islandPhaseRun: "Executando comando",
			islandPhaseEdit: "Editando arquivo",
			islandPhaseRead: "Vendo arquivo",
			islandPhaseWait: "Aguardando",
			islandPhaseBrowse: "Busca na web",
			islandPhaseApproval: "Aguardando aprovação",
			islandPhaseDone: "Gerado",
			islandPhaseIdle: "Ocioso",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "Plataforma aberta",
			islandLinkPlugins: "Plugins",
			islandLinkTheme: "Theme Engine",
			islandLinkFull: "Versão completa",
			islandCalendar: "Calendário",
			islandCalendarToday: "Hoje",
			islandWeather: "Clima",
			islandWeatherForecast: "Previsão de 7 dias",
			islandWeatherLoading: "Carregando o clima…",
			islandWeatherEmpty: "Sem dados de clima",
			islandFeels: "Sensação",
			islandHumidity: "Umidade",
			islandWind: "Vento",
			islandWeatherCalendar: "Clima e calendário",
			islandWeatherCity: "Cidade",
			islandWeatherCityHint: "Cidade para o clima; vazio usa a localização da rede",

			islandToolRead: "Ler",
			islandToolEdit: "Editar",
			islandToolWrite: "Escrever",
			islandToolRun: "Executar",
			islandToolSearch: "Buscar",
			islandToolBrowse: "Navegar",
			islandToolDelegate: "Delegar",
			islandToolOther: "Ação",
			islandTurn: "Turno",
			islandStatusIdle: "Ociosa",
			islandStatusThinking: "Pensando",
			islandStatusToolRunning: "Ferramenta em execução",
			islandStatusApproval: "Aguardando aprovação",
			islandStatusInput: "Aguardando resposta",
			islandStatusCompleted: "Concluída",
			islandStatusFailed: "Falhou",
			islandStatusCancelled: "Cancelada",
			islandApprovalTitle: "Aprovação necessária",
			islandApprovalOperation: "Operação",
			islandApprovalNoDetail: "A janela principal não forneceu detalhes dos argumentos; leia o motivo acima.",
			islandApprovalTruncated: "Conteúdo truncado",
			islandApprovalCommand: "Comando",
			islandApprovalPath: "Arquivo",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "Consulta",
			islandApprovalCode: "Código",
			islandApprovalArguments: "Argumentos",
			islandOpenSession: "Abrir sessão",
			islandApprove: "Permitir uma vez",
			islandReject: "Recusar",
			islandQuestionTitle: "Sua resposta é necessária",
			islandSubmitAnswer: "Enviar resposta",
			islandNoAnswer: "Selecione ou preencha uma resposta",
			islandCustomAnswer: "Resposta personalizada…",
			islandAwaitingMain: "Resolva na janela principal",
			islandActionAbove: "As ações pendentes estão acima",
			islandUsage: "Uso",
			islandToday: "Hoje",
			island7d: "Últimos 7 dias",
			island30d: "Últimos 30 dias",
			islandCacheHit: "Acertos de cache",
			islandTools: "Ferramentas",
			islandCost: "Custo estimado",
			islandCostUnknown: "Preço não configurado",
			islandContext: "Contexto",
			islandUsageNote: "O custo só aparece depois de configurar a tabela de preços; a contagem de tokens vem dos registros de uso do host, dividida por dia local.",
			islandSystem: "Recursos do sistema",
			islandDisabled: "Desativado",
			islandUnavailable: "Indisponível",
			islandCPU: "CPU",
			islandMemory: "Memória",
			islandProcess: "Processo",
			islandGPU: "GPU",
			islandTemp: "Temperatura",
			islandCapabilities: "Recursos e plugins",
			islandRefresh: "Atualizar",
			islandNative: "Subplugin nativo",
			islandPlugins: "Plugins carregados",
			islandNoPlugins: "Nenhuma lista de plugins disponível",
			islandCapNote: "Outras projeções devem gerar as entradas a partir destes dados, sem embutir a UI dos plugins no código.",
			islandFocus: "Cronômetro de foco",
			islandFocusHint: "Conta apenas o tempo passivo com a janela visível e em foco; digitar e a geração do modelo não pausam a contagem.",
			islandFocusEnabled: "Ativar lembrete de foco",
			islandFocusEnabledHint: "Avisa para sair da tela ao atingir o tempo; desativado, o restante do Dynamic Island continua funcionando.",
			islandFocusIdle: "Limite de permanência passiva",
			islandFocusIdleHint: "Tempo de permanência contínua antes do aviso.",
			islandFocusRepeat: "Repetir automaticamente",
			islandFocusRepeatHint: "Se ninguém responder ao aviso, reinicia o ciclo; 0 desativa.",
			islandFocusRepeatOff: "Desativado",
			islandFocusStrict: "Modo estrito",
			islandFocusStrictHint: "Ao atingir o limite, cobre a tela inteira e deixa apenas “Pular este ciclo” e “Sair do modo estrito”.",
			islandFocusMinutes: "{n} minutos",
			islandFocusReminder: "Hora de descansar",
			islandFocusReminderBody: "Você ficou {n} minutos nesta janela de sessão sem interagir.",
			islandFocusContinue: "Continuar este ciclo",
			islandFocusSkip: "Pular",
			islandFocusSkipWarn: "Esse período ainda conta no consumo. Pular mesmo assim?",
			islandFocusConfirmSkip: "Confirmar pulo",
			islandFocusCancel: "Cancelar",
			islandFocusRestart: "Reiniciar contagem",
			islandFocusRemaining: "Restante",
			islandFocusRounds: "Avisos",
			islandFocusStrictOn: "Modo estrito ativado",
			islandFocusStrictTitle: "Hora de sair da tela",
			islandFocusStrictBody: "Você ficou {n} minutos consecutivos sem interagir. Termine as conversas em andamento e volte.",
			islandFocusSkipStrict: "Pular este ciclo (reiniciar em 5 minutos)",
			islandFocusExitStrict: "Sair do modo estrito",
			islandFocusStrictFoot: "No modo estrito não há repetição automática; só é possível pular este ciclo ou sair do modo estrito.",
			islandMaterial: "Material da ilha",
			islandMaterialHint: "A ilha tem parâmetros de vidro próprios, independentes do módulo de fundo: líquido usa o papel de parede de vidro líquido, gelo é o painel fosco integrado, e trocar de papel de parede não altera estes valores.",
			islandMaterialMode: "Modo de material",
			islandMaterialModeHint: "Automático segue o módulo de fundo ativo; também é possível fixar líquido ou gelo.",
			islandMaterialAuto: "Automático (seguir fundo)",
			islandMaterialLiquid: "Vidro líquido",
			islandMaterialFrost: "Gelo integrado",
			islandMaterialOpacity: "Densidade do vidro",
			islandMaterialBlur: "Desfoque do fundo",
			islandMaterialSaturation: "Saturação do fundo",
			islandMaterialBrightness: "Brilho do fundo",
			islandMaterialHighlight: "Intensidade do reflexo",
			islandMaterialGrain: "Grão de gelo",
			islandLayout: "Posição, tamanho e movimento",
			islandLayoutHint: "Ancoragem da cápsula, sua escala visual geral e seu orçamento de movimento.",
			islandTheme: "Tema de aparência",
			islandThemeHint: "Superfície clara ou escura; Automático segue o tema do app DSH.",
			islandThemeAuto: "Seguir DSH",
			islandThemeLight: "Claro",
			islandThemeDark: "Escuro",
			marketJump: "Mercado de plugins da Ilha",
			marketJumpGo: "Abrir",
			marketJumpHint: "Plugins opcionais: Pomodoro, Monitor de desempenho, Monitor de áudio, Check-in diário e mais — nada instalado por padrão.",
			islandPerf: "Monitor de desempenho",
			islandPerfLoad: "Carga",
			marketStatusReady: "Disponível",
			islandPerfCore: "Núcleos",
			islandPerfAvg: "média núcleos",
			islandPerfIGpu: "iGPU",
			islandPerfNetwork: "Rede",
			islandPerfDisk: "Disco",
			islandPerfRead: "L",
			islandPerfWrite: "G",
			islandPerfOnboard: "soldada",
			islandPerfDetail: "Detalhes",
			islandPerfSimple: "Simples",
			puStart: "Iniciar",
			puPause: "Pausar",
			puReset: "Redefinir",
			puClear: "Limpar",
			puSave: "Salvar",
			puSend: "Enviar",
			puRestart: "Reiniciar",
			puSignIn: "Registrar",
			puSigned: "Registrado",
			puImport: "Importar",
			puExport: "Exportar",
			puShot: "Capturar tela",
			puAdmin: "Permissão de admin",
			puYes: "Sim",
			puNo: "Não",
			puMin: "min",
			puTodayTomato: "Tomates hoje",
			puFocus: "Foco",
			puBreak: "Pausa",
			puLuck: "Sorte de hoje",
			puStreak: "Sequência",
			puDo: "Faça",
			puDont: "Evite",
			puNoMedia: "Nada tocando",
			puAudioPlaying: "Tocando",
			puAudioPaused: "Pausado",
			puMinesweeper: "Campo minado",
			puMemory: "Memória",
			puIdiom: "Cadeia de provérbios",
			puMoves: "Movimentos",
			puWin: "Você venceu!",
			puLose: "Bum!",
			puIdiomBad: "Não encaixa — tente outro",
			puIdiomHint: "Digite um provérbio que comece com o último caractere…",
			puNoNotice: "Sem notificações",
			puThickness: "Espessura",
			puSeeSaved: "Salvo em",
			puFailed: "Falhou",
			puUploadHint: "Exporte ou cole uma configuração e importe",
			puCopied: "Copiado para a área de transferência",
			puImported: "Importado",
			puImportBad: "Configuração inválida",
			puElevateHint: "Janela flutuante separada sempre por cima da área de trabalho; arraste para mover.",
			puSent: "Enviado",
			puUseHint: "Envia texto para a janela em foco após 3 segundos",
			puDesktopStart: "Mostrar na área de trabalho",
			puDesktopStop: "Fechar ilha da área de trabalho",
			puDesktopRunning: "Em execução",
			puDesktopStopped: "Oculta",
			puFortuneGreat: "Ótima sorte",
			puFortuneGood: "Boa sorte",
			puFortuneSmall: "Alguma sorte",
			puFortuneMinor: "Pouca sorte",
			puFortuneBad: "Azar",
			puActCode: "Programar",
			puActSleep: "Dormir cedo",
			puActMilkTea: "Chá com leite",
			puActSlack: "Relaxar",
			puActMeeting: "Reuniões",
			puActSport: "Exercício",
			puActTidy: "Organizar mesa",
			puActFeast: "Boa refeição",
			islandPosition: "Posição",
			islandPositionHint: "Ancoragem na tela da cápsula e do painel expandido.",
			islandPositionCenter: "Centro",
			islandPositionLeft: "Esquerda",
			islandPositionRight: "Direita",
			islandSize: "Tamanho",
			islandAnim: "Movimento",
			islandAnimHint: "Completo mantém todas as animações; reduzido salta com transições curtas; desligado remove todo movimento.",
			islandAnimFull: "Completo",
			islandAnimReduced: "Reduzido",
			islandAnimOff: "Desligado",
			islandHost: "Host",
			islandConfigNote: "Configuração: ~/.dsh/dsh-island-config.json",
			islandOffline: "Conexão perdida",
			islandConnecting: "Conectando",
			islandCollapse: "Recolher",
			islandNoSessions: "Nenhuma sessão ativa",
			islandCompleted: "Concluído",
			modulePlugin: "Gerenciar plugins",
			modulePluginHint: "Versão, atualizações e estado de execução deste plugin.",
			pluginHint: "A seleção de módulos, a verificação de atualizações e o estado do papel de parede ficam aqui.",
			moduleMarket: "Mercado de plugins da Ilha",
			marketHint: "Plugins opcionais dos rascunhos: nada é instalado nem executado até você ativar.",
			marketSearch: "Pesquisar plugins…",
			marketCatAll: "Todos",
			marketCatIsland: "Ilha",
			marketCatTool: "Ferramentas",
			marketCatFun: "Jogos",
			marketCatIntegrate: "Integrações",
			marketStatusPlanned: "Planejado",
			marketComingSoon: "Em breve",
			marketEmpty: "Nenhum plugin correspondente",
			marketCount: "{n} plugins opcionais",
			marketPomodoro: "Pomodoro",
			marketPomodoroDesc: "Timer de foco na ilha: intervalos e pomodoros de hoje.",
			marketPerf: "Monitor de desempenho",
			marketPerfDesc: "CPU / GPU / memória / rede / disco, recolhido em uma linha na ilha.",
			marketAudio: "Monitor de áudio",
			marketAudioDesc: "Mídia em reprodução, progresso e volume dos players populares.",
			marketCheckin: "Check-in diário",
			marketCheckinDesc: "Uma sorte diária: sorte, o que fazer e evitar, e sua sequência.",
			marketMindmap: "Mapa mental",
			marketMindmapDesc: "Digite /mind na conversa e a ilha mostra um mapa mental.",
			marketNotify: "Notificações do sistema",
			marketNotifyDesc: "Reúne avisos do Windows, QQ, WeChat, DingTalk e Feishu.",
			marketAi: "Acesso à IA",
			marketAiDesc: "Janela de chat com modelo local na área de trabalho, com captura e seleção.",
			marketDownload: "Downloader multithread",
			marketDownloadDesc: "Cole um link e baixe em threads; progresso e velocidade na ilha.",
			marketCanvas: "Quadro",
			marketCanvasDesc: "Rascunhe na ilha com correção automática e paleta de cores.",
			marketFun: "Jogos",
			marketFunDesc: "Campo minado, memória e cadeia de provérbios enquanto espera.",
			marketUpload: "Envio de plugins",
			marketUploadDesc: "Envie e compartilhe plugins do Dynamic Island feitos por você.",
			marketElevate: "Elevar ao sistema",
			marketElevateDesc: "Mostra a ilha como uma sobreposição sempre visível diretamente na área de trabalho (independente da janela do DSH).",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "Deixe o DSH ver sua área de trabalho: capturas e gravação de tela.",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "Deixe o DSH controlar o mouse e o teclado.",
			moduleLocked: "As opções de compatibilidade aparecerão aqui após instalar o motor de papéis de parede do elysia395.",
			wallpaper: "Sincronizar o papel de parede da área de trabalho",
			wallpaperHint: "Captura a área de trabalho atual (incluindo papéis de parede animados do Wallpaper Engine); se houver outro aplicativo atrás da janela, as partes ocultas dele também entram na composição.",
			blur: "Desfoque do fundo",
			saturation: "Saturação do fundo",
			tint: "Tonalidade do vidro",
			veil: "Densidade do fosco",
			veilHint: "Quanto menor, mais transparente (quase vidro puro); quanto maior, mais fosco. Aumente um pouco quando o texto não tiver contraste suficiente em papéis de parede claros.",
			dim: "Escurecer papel de parede",
			flow: "Fluxo líquido",
			flowHint: "Intensidade do fluxo de refração, dispersão e brilho do papel de parede.",
			sourceLabel: "Origem do fundo",
			sourceHint: "“Área de trabalho real” mapeia a área de trabalho 1:1 pelas coordenadas da tela (com ícones); “Papel de parede” usa apenas a imagem original, sem ícones.",
			sourceDesktop: "Área de trabalho real (com ícones)",
			sourceWallpaper: "Papel de parede (sem ícones)",
			refreshNow: "Atualizar agora",
			reset: "Restaurar padrões",
			status: "Estado do papel de parede",
			ready: "Sincronizado",
			missing: "Papel de parede não encontrado",
			error: "Falha na leitura",
			off: "Desativado",
			unknown: "—",
			version: "Versão",
			moveHint: "Mova o mouse na área de trabalho para ver o brilho acompanhar o vidro.",
			perf: "Proteção de desempenho",
			fps: "Taxa de quadros máxima",
			fpsHint: "Recomendado 30 para GPU integrada; use “Sem limite” apenas em desktops com GPU dedicada.",
			autoScale: "Redução automática de resolução",
			renderMode: "Motor de renderização",
			renderModeHint: "O WebGL tem melhor compatibilidade; o WebGPU exige suporte da placa/navegador. Os dois modos usam Shader para o desfoque gaussiano.",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "Anti-aliasing (SSAA)",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL (recomendado)",
			renderWebgpu: "WebGPU (experimental)",
			webgpuUnavailable: "WebGPU não é compatível com este ambiente; alternado automaticamente para WebGL.",
			autoScaleHint: "Reduz a resolução do shader quando o tempo de quadro fica alto e restaura quando a fluidez volta.",
			unlimited: "Sem limite",
			staticMode: "Erro na renderização da GPU: foi usado um véu semitransparente estático como alternativa. Após o resfriamento, clique em “Tentar novamente” para restaurar o Liquid Glass.",
			autoDisabled: "Dois erros de GPU consecutivos; o Liquid Glass foi desativado automaticamente. Aguarde o resfriamento e ative manualmente.",
			retry: "Tentar novamente",
			noticeClose: "Entendi",
			renderer: "Modo de renderização",
			running: "Em fluxo",
			idleState: "Renderização sob demanda",
			pausedState: "Pausado",
			frozen: "Congelado (estático)",
			scale: "Resolução de renderização",
			frames: "Quadros acumulados",
			hardware: "Placa de vídeo",
			hardwareHint: "Lido silenciosamente na inicialização (WEBGL_debug_renderer_info) e usado apenas para escolher o perfil de desempenho; não é enviado a lugar nenhum.",
			preset: "Predefinição inteligente",
			presetHint: "Escolhe o perfil de desempenho pela placa de vídeo; a troca altera apenas o limite de FPS, o motor e a resolução, sem tocar no papel de parede nem na aparência.",
			presetAuto: "Automático (seguir a placa de vídeo)",
			presetIgpu: "Integrada (segura)",
			presetBalanced: "Dedicada (equilibrada)",
			presetBeast: "Alto desempenho (sem freios)",
			tier_igpu: "GPU integrada",
			tier_balanced: "GPU dedicada de entrada",
			tier_beast: "GPU dedicada de alto desempenho",
			tier_unknown: "Placa de vídeo desconhecida",
			igpuNotice: "GPU integrada detectada. Modo de proteção ativado: 30 FPS e redução automática de resolução.",
			balancedNotice: "GPU dedicada detectada. Modo equilibrado ativado: 60 FPS + redução automática de resolução.",
			beastNotice: "GPU de alto desempenho detectada. Modo sem freios ativado: WebGPU + taxa de quadros elevada.",
			presetClamped: "Este perfil excede a faixa segura da placa de vídeo; revertido automaticamente para a configuração de proteção.",
			fpsWarn: "Acima de 40 FPS, a GPU integrada só esquenta mais, sem ficar mais fluida.",
			behind: "Compor janelas ocultas",
			behindHint: "Quando ativado, os aplicativos atrás da janela também são capturados no fundo e aparecem através do vidro (cada captura leva de 0,3 a 0,8 s a mais); desativado, só o fundo da área de trabalho é mantido.",
			ink: "Cor do texto",
			inkHint: "Alterna entre texto preto e branco conforme o brilho do fundo; a escolha manual é respeitada e não é mais sobrescrita.",
			inkHintWeb: "Amostrado da miniatura do papel de parede (não é possível ler os pixels do conteúdo web)",
			inkAuto: "Automático (pelo brilho do fundo)",
			inkDark: "Texto escuro",
			inkLight: "Texto claro",
			updateGroup: "Atualizações e download",
			updateHint: "Consulta a versão mais recente no npm, no GitHub e no git; “Baixar” abre a página correspondente.",
			checkUpdate: "Verificar atualizações",
			diagGroup: "Log de diagnóstico",
			diagHint: "Ao testar em outro computador, clique em exportar para gerar um arquivo de log com versão, hardware, estado do papel de parede e instantâneo da página, e envie de volta.",
			exportLog: "Exportar log",
			exporting: "Exportando…",
			copyLog: "Copiar log",
			logSaved: "Salvo em ",
			logCopied: "Copiado para a área de transferência.",
			logHostOnly: "O instantâneo da página não pôde ser enviado com a solicitação; o log contém apenas informações do host.",
			logHostMissing: "A interface de exportação ainda não foi carregada (disponível após reiniciar o aplicativo desktop); baixando o instantâneo da página:",
			checking: "Verificando…",
			updateCurrent: "Versão atual",
			updateUpToDate: "Atualizado",
			updateAvailable: "Nova versão disponível",
			updateFailed: "Falha na verificação",
			updateNotPublished: "Ainda não publicado",
			updateTimeout: "Tempo esgotado",
			updateUnreachable: "Inacessível",
			download: "Baixar",
			updateInstallHint: "Para instalar em outro computador: Gerenciador de plugins → Instalar → dsh-theme-engine.",
			sourceWe: "Projeto do Wallpaper Engine",
			sourceFile: "Arquivo local",
			wePick: "Seleção de papel de parede",
			weGroup: "Central de papéis de parede (Wallpaper Engine)",
			weHint: "Lê a biblioteca local do Steam e do Wallpaper Engine: papéis de parede em vídeo podem servir diretamente como fundo de vidro; cenas e páginas web são reproduzidas pelo WE e entram no vidro pela captura da área de trabalho em tempo real.",
			weNoEngine: "O Wallpaper Engine não está instalado: o painel de propriedades e os arquivos locais abaixo continuam funcionando, mas a biblioteca de papéis de parede não aparece.",
			weHintAlign: "Alinhamento, posição, inversão e velocidade de reprodução afetam apenas a camada do fundo de vidro, sem alterar as configurações do próprio Wallpaper Engine.",
			weAlignPixel: "Pixels (1:1)",
			wePropMute: "Silenciar",
			wePropMuteHint: "O papel de parede começa sem som; depois de ativar o volume, é preciso desativar o silenciamento manualmente para ouvir.",
			wePropAudio: "Áudio do sistema",
			wePropAudioHint: "Papéis de parede com resposta a áudio precisam do som do sistema para se mover. Quando ativado, 128 bandas de espectro são enviadas à página; se a captura for recusada, a página volta automaticamente ao espectro sintetizado interno.",
			weAudioStart: "Ativar",
			weAudioStop: "Parar",
			weAudioLive: "Conectado",
			weAudioDenied: "Recusado",
			weAudioAsking: "Solicitando",
			weAudioIdle: "Não ativado",
			weAudioStale: "Reinicie o DSH",
			wePropReset: "Restaurar propriedades padrão",
			weOwnProps: "Parâmetros do papel de parede",
			weOwnHint: "Estes controles são definidos pelo project.json do próprio papel de parede e correspondem ao painel “Propriedades” do Wallpaper Engine; as alterações são aplicadas em tempo real.",
			weOwnScheme: "Tema de cores",
			wePanelShow: "Exibir o painel de configurações do papel de parede",
			wePanelShowHint: "Recolhido por padrão. A gaveta de configurações desenhada pelo papel de parede cobre a conversa; abra só quando precisar ajustar os parâmetros.",
			wePresetName: "Nome da predefinição",
			wePresetDelete: "Excluir",
			wePresetEmpty: "Nenhuma predefinição ainda: ajuste as propriedades, dê um nome e salve.",
			weShareHint: "Este é o JSON da predefinição; copie e envie para outra pessoa, ou cole o JSON dela e clique em Importar.",
			weImport: "Importar",
			weJsonBad: "Não foi possível ler este JSON. Verifique e tente novamente.",
			weStorePage: "Wallpaper Engine (Steam Store)",
			weMissing: "Wallpaper Engine não detectado",
			weRunning: "Wallpaper Engine em execução",
			weNotRunning: "Wallpaper Engine não está em execução",
			weCurrent: "Atual: ",
			weRefresh: "Atualizar biblioteca",
			weLoading: "Carregando…",
			weStore: "Acelerador Watt (Microsoft Store)",
			weSearch: "Pesquisar papéis de parede…",
			weFilter_all: "Todos",
			weFilter_video: "Vídeo",
			weFilter_scene: "Cena",
			weFilter_web: "Web",
			weType_video: "Vídeo",
			weType_scene: "Cena",
			weType_web: "Web",
			weType_other: "Outro",
			weType_app: "Aplicativo",
			weGold: "Selo dourado do Wallpaper Engine",
			weEmpty: "Nenhum papel de parede corresponde ao filtro.",
			weApplied: "Aplicado como fundo de vidro.",
			weApply: "Aplicar como fundo de vidro",
			weInUse: "Em uso",
			weScenePlay: "Reproduzir com WebWallGL",
			weSwitching: "Alternando…",
			weSwitched: "O Wallpaper Engine trocou o papel de parede; o vidro segue a área de trabalho em tempo real.",
			weSwitchFailed: "Falha ao alternar: ",
			weOpenInWe: "Alternar no WE",
			weScenePlayHint: "Cenas são reproduzidas pelo Wallpaper Engine; aqui o WE é comandado a alternar, e o vidro acompanha a área de trabalho em tempo real, sem simular com imagem estática.",
			weSceneEngineHint: "Renderizado ao vivo pelo motor WebWallGL integrado (subconjunto: imagens, texto, partículas, shaders e efeitos comuns; modelos, esqueletos e semântica completa de SceneScript não são suportados).",
			wePreviewOnly: "Papéis de parede de cena/web não têm imagem legível; aqui é exibida a prévia. Seu papel de parede da área de trabalho não é alterado.",
			wePreviewNone: "Este item não tem prévia nem arquivo de vídeo legível diretamente.",
			weSceneUnsupported: "O motor integrado não conseguiu carregar a cena; exibindo uma prévia estática (sem voltar à captura da área de trabalho).",
			weScenePartial: "Reproduzindo com o motor lite; algumas camadas ou efeitos não são suportados. Veja o console.",
			weSceneScripts: "Permitir scripts de cena",
			weSceneScriptsHint: "Os scripts rodam no contexto da página, não em um sandbox de segurança. Ative apenas para cenas confiáveis.",
			weSceneFlag: "Cena do WE",
			weWebOpening: "Preparando o sandbox do papel de parede web…",
			weWebApplied: "O papel de parede web foi renderizado no sandbox e o efeito de vidro é aplicado por cima.",
			weWebFailed: "Não foi possível abrir o papel de parede web: este item não tem um index.html válido; revertido.",
			weGlassGroup: "Aparência do vidro",
			modesGroup: "Modos de aparência",
			modesIndependentHint: "Cada modo salva seus próprios parâmetros: mudar para o tom claro não afeta o escuro.",
			modeResetColor: "Restaurar cor padrão",
			modeSampledColor: "Cor principal atual",
			modeResample: "Amostrar novamente",
			modesHint: "Faz a cor do vidro seguir o papel de parede ou ser definida manualmente; afeta apenas a cor de base do painel de vidro, não as configurações de tema do próprio DSH.",
			mode_auto: "Seguir tema",
			mode_light: "Claro",
			mode_dark: "Escuro",
			mode_custom: "Cor personalizada",
			mode_intelligent: "Cor inteligente",
			modeHint_auto: "A cor de base do vidro segue o tema claro/escuro do DSH (comportamento atual).",
			modeHint_light: "Usar sempre vidro claro.",
			modeHint_dark: "Usar sempre vidro escuro.",
			modeHint_custom: "Gerar toda a base de vidro a partir da cor abaixo.",
			modeHint_intelligent: "Gerar a cor de base do vidro a partir da cor principal do papel de parede atual.",
			modeCustomColor: "Cor principal do vidro",
			modeAutoInvert: "Usar sempre vidro escuro",
			modeAutoInvertHint: "Mantém o vidro escuro mesmo em papéis de parede claros: base escura, texto claro e cartões escuros. A camada fosca só engrossa conforme a legibilidade do texto, sem pintar os cartões de branco. Desative para seguir o tema do DSH.",
			browserRoots: "Discos",
			browserUp: "Acima",
			browserEmpty: "Não há arquivos de mídia disponíveis aqui.",
			audioGroup: "Som imersivo",
			audioHint: "Dê voz ao vidro: use o áudio do próprio Wallpaper Engine (reproduzido por ele) ou uma lista de músicas locais aqui, fazendo o líquido pulsar no ritmo.",
			audioEnable: "Reproduzir áudio local",
			audioPlaylist: "Lista de reprodução",
			audioPlaylistHint: "Compatível com mp3 / flac / wav / ogg / m4a / aac / opus; reprodução em loop na ordem.",
			audioAdd: "Adicionar áudio",
			audioEmpty: "Nenhum arquivo de áudio ainda.",
			audioRate: "Velocidade de reprodução",
			audioVolume: "Volume",
			audioReactive: "Reação ao áudio",
			audioReactiveHint: "Envia a energia do áudio ao Shader para a superfície líquida pulsar no ritmo (os graves ficam mais evidentes).",
			audioSystem: "Áudio do sistema",
			audioSystemHint: "Captura o som reproduzido no computador para a reação (requer autorização do navegador para compartilhar); não é reproduzido novamente.",
			audioSystemOn: "Ativar áudio do sistema",
			audioSystemOff: "Desativar áudio do sistema",
			audioTest: "Ouvir",
			audioBlocked: "O navegador bloqueou a reprodução automática; clique em “Ouvir” para iniciar.",
			audioSystemDenied: "Autorização do áudio do sistema cancelada.",
			audioFailed: "Falha ao carregar o áudio.",
			elysiaLabel_scrim: "Sobreposição",
			elysiaLabel_border: "Borda",
			elysiaLabel_blur: "Desfoque do vidro",
			elysiaLabel_wallpaperBlur: "Desfoque do papel de parede",
			elysiaLabel_backgroundBrightness: "Brilho",
			elysiaLabel_backgroundContrast: "Contraste",
			elysiaLabel_backgroundSaturate: "Saturação",
			elysiaLabel_wallpaperOpacity: "Opacidade do papel de parede",
			elysiaLabel_objectFit: "Modo de preenchimento",
			elysiaLabel_flip: "Inverter",
			elysiaLabel_contentRatingFilter: "Classificação de conteúdo",
			elysiaLabel_typeFilter: "Filtro de tipo",
			elysiaLabel_playbackRate: "Velocidade de reprodução",
			elysiaLabel_videoVolume: "Volume",
			elysiaLabel_videoAudioEnabled: "Áudio do vídeo",
			elysiaLabel_fpsCap: "Limite de FPS",
			elysiaLabel_sceneLive: "Cena ao vivo",
			elysiaLabel_sceneLiveFps: "FPS da cena",
			elysiaLabel_liveBootDelay: "Atraso de inicialização",
			elysiaLabel_audioSource: "Fonte de áudio",
			elysiaLabel_adapterTarget: "Destino de adaptação",
			elysiaLabel_mediaIntegration: "Integração de mídia",
			elysiaLabel_mediaLyricsOnline: "Letras on-line",
			elysiaLabel_pauseOnHidden: "Pausar quando oculto",
			elysiaLabel_pauseOnBlur: "Pausar ao perder o foco",
			elysiaLabel_pauseOnBattery: "Pausar na bateria",
			elysiaLabel_glassAlpha: "Opacidade do vidro",
			elysiaLabel_glassColor: "Cor do vidro",
			elysiaLabel_accent: "Cor de destaque",
			elysiaLabel_themeFollow: "Seguir tema",
			elysiaLabel_glassWindow: "Vidro da janela",
			elysiaLabel_edgeCompat: "Compatibilidade de bordas",
			elysiaLabel_sidebarGlass: "Vidro da barra lateral",
			elysiaLabel_sidebarBlur: "Desfoque da barra lateral",
			elysiaLabel_sidebarAlpha: "Opacidade da barra lateral",
			elysiaLabel_sidebarContentAlpha: "Opacidade do conteúdo da barra lateral",
			elysiaLabel_leftSidebarGlass: "Vidro da barra lateral esquerda",
			elysiaLabel_sidebarColor: "Cor da barra lateral",
			elysiaLabel_sidebarContentColor: "Cor do conteúdo da barra lateral",
			elysiaLabel_caretColor: "Cor do cursor",
			elysiaLabel_rotationEnabled: "Rotação automática",
			elysiaLabel_rotationGroupId: "Grupo de rotação",
			elysiaLabel_rotationGroups: "Grupos de rotação",
			elysiaLabel_hiddenIds: "Papéis de parede ocultos",
			elysiaLabel_userProps: "Propriedades do usuário",
			elysiaLabel_pickerLayout: "Layout do seletor",
			elysiaLabel_switchTransition: "Transição de troca",
			elysiaLabel_switchTransitionDir: "Direção da transição",
			elysiaLabel_switchTransitionSpeed: "Velocidade da transição",
			elysiaLabel_rotationSeeded: "Semente de rotação",
			elysiaLabel_sceneLiveFailures: "Falhas de cena",
			elysiaLabel_fontCustom: "Fonte personalizada",
			elysiaLabel_ropeShown: "Mostrar cordão",
			elysiaLabel_ropeForm: "Formato do cordão",
			elysiaLabel_ropeScale: "Tamanho do cordão",
			elysiaLabel_noticeSeen: "Aviso lido",
			crashTitle: "Motor de temas: falha ao renderizar a interface",
			crashHint: "Envie o texto do erro acima ao mantenedor para que eu possa corrigi-lo pelo stack trace.",
			weNoWallpaper: "Defina um papel de parede da área de trabalho nas configurações do sistema e volte aqui para atualizar.",
			audioErrNoWebAudio: "Este ambiente não oferece suporte a Web Audio.",
			audioErrSystemUnsupported: "Este ambiente não oferece suporte à captura de áudio do sistema.",
			audioErrNoTrack: "Nenhuma faixa de áudio foi capturada. Marque “Compartilhar áudio do sistema”.",
			islandPerfCores: "Núcleos",
			islandPerfCoresEmpty: "Ainda sem dados por núcleo (requer amostragem LHM)",
			puCanvasHint: "Escolha uma tela salva ou crie uma nova; o desenho abre numa janela separada com metade do tamanho do DSH.",
			puCanvasOpen: "Abrir tela",
			puCanvasBlank: "Em branco",
			puCanvasExport: "Salvar como",
			puCanvasDelete: "Excluir",
			puCanvasNone: "Ainda não há telas",
			puCanvasNew: "Nova tela",
			puCanvasImport: "Abrir local",
			puCanvasExported: "Salvo como",
			marketDevTitle: "Ferramentas de desenvolvedor · Upload de plugins",
			marketDevChip: "Não é um plugin",
			marketDevSwitch: "Ativar",
			marketDevHint: "Copie o prompt abaixo para uma IA escrever configurações de plugins da ilha e depois importe-as no formato exportar/importar.",
			marketDevPrompt: "Prompt para a IA",
			marketDevCopy: "Copiar prompt",
			marketDevCopied: "Copiado ✓",
			islandMaterialGlass: "Vidro fosco",
			islandMaterialCustom: "Papel de parede personalizado",
			islandMaterialCustomColor: "Cor de fundo personalizada",
			islandMaterialCustomColorHint: "O algoritmo de fundo personalizado deriva um fundo aurora/brilho a partir desta cor.",
			islandBgImage: "Papel de parede personalizado",
			islandBgImageHint: "Escolha uma imagem como fundo da ilha; compartilhada entre o app e o desktop e desenhada proporcionalmente com âncora de recorte.",
			islandBgVideo: "Vídeo",
			islandBgChoose: "Escolher imagem…",
			islandBgReplace: "Trocar imagem…",
			islandBgClear: "Limpar",
			islandBgUploading: "Enviando…",
			islandBgInvalid: "Não foi possível ler a imagem (PNG / JPG / WebP / GIF / BMP)",
			islandBgTooLarge: "Imagem muito grande (máx. 40 MB)",
			islandBgFit: "Modo de escala",
			islandBgFitHint: "Cobrir preenche toda a ilha; Ajustar mantém a imagem inteira com vidro ao redor.",
			islandBgFitCover: "Cobrir (recortar)",
			islandBgFitContain: "Ajustar (inteira)",
			islandBgDim: "Escurecer fundo",
			islandBgZoom: "Zoom do recorte",
			islandBgCrop: "Posição do recorte",
			islandBgCropHint: "A área visível cresce ou diminui em torno da âncora; arraste para ajustar.",
			islandBgCropOpen: "Ajustar área mantida…",
			islandBgCropTitle: "Ajustar área da imagem",
			islandBgCropHelp: "Arraste para mover · roda para zoom · sólido recolhida / tracejado expandida",
			islandBgCropReset: "Redefinir",
			islandBgCropCancel: "Cancelar",
			islandBgCropApply: "OK"
		};
		const ru = {
			section: "Theme Engine",
			title: "Theme Engine",
			look: "Внешний вид",
			renderGroup: "Рендеринг и состояние",
			intro: "Один плагин, три фоновых модуля: встроенный Liquid Glass, Wallpaper Engine и совместимость с elysia395. Модули взаимоисключающие, Dynamic Island можно включить отдельно.",
			enable: "Включить Theme Engine",
			weTabInstalled: "Установлено",
			weTabDiscover: "Обзор",
			weTabWorkshop: "Мастерская",
			weTabDisabled: "В этой версии показаны только установленные обои",
			weFilterResults: "Результаты фильтра",
			weProps: "Свойства",
			wePropColor: "Цветовая тема",
			wePropColorAuto: "По обоям",
			wePropVolume: "Громкость",
			wePropSpeed: "Скорость воспроизведения",
			wePropAlign: "Выравнивание",
			wePropOffset: "Положение",
			wePropFlip: "Отражение",
			wePropFilter: "Фильтр изображения",
			wePropColorOptions: "Показывать параметры цвета",
			wePresets: "Ваши пресеты",
			wePresetLoad: "Загрузить",
			wePresetSave: "Сохранить",
			wePresetSaved: "Пресет сохранён локально.",
			wePresetLoaded: "Локальный пресет загружен.",
			weApplyAll: "Применить ко всем обоям",
			weShare: "Поделиться JSON",
			weShareDone: "JSON для отправки создан (демо интерфейса).",
			weSelectHint: "Выберите обои слева, чтобы увидеть их свойства справа.",
			wePlaylist: "Плейлист",
			wePlaylistHint: "Плейлистом управляет Wallpaper Engine.",
			weRead: "Читать",
			weReadHint: "Чтение выполняет Wallpaper Engine.",
			weSave: "Сохранить",
			weConfig: "Настройка",
			weConfigHint: "Для полной настройки откройте Wallpaper Engine.",
			weAdd: "Добавить обои",
			weEditor: "Открыть редактор обоев",
			weConfirm: "Подтвердить",
			weCancel: "Отмена",
			weAlignCover: "Заполнение",
			weAlignContain: "Вписать",
			weAlignStretch: "Растянуть",
			weAlignCenter: "По центру",
			weFilterNone: "Нет",
			weFilterMono: "Ч/б",
			weFilterWarm: "Тёплый",
			moduleTitle: "Фоновый модуль",
			moduleHint: "Liquid Glass, Wallpaper Engine и совместимость с elysia395 взаимоисключающие: можно включить только один. Dynamic Island независим и может работать вместе с любым модулем.",
			moduleGlass: "Фон Liquid Glass",
			moduleGlassHint: "Встроенный рендер: захват рабочего стола в реальном времени + 13-точечное гауссово размытие Liquid Glass",
			moduleWallpaper: "Wallpaper Engine",
			moduleWallpaperHint: "Читает библиотеку Wallpaper Engine и воспроизводит обои из неё в реальном времени",
			moduleElysia: "Совместимость с движком elysia395",
			moduleElysiaHint: "Встраивает его собственную панель настроек: изменения здесь — это изменения его конфигурации.",
			elysiaPanelLoading: "Загрузка панели настроек elysia395…",
			elysiaPanelMissing: "Панель настроек elysia395 не зарегистрирована. Убедитесь, что плагин включён, и нажмите «Обновить».",
			elysiaPanelError: "Не удалось прочитать панель: ",
			elysiaProfile: "Профиль:",
			elysiaRestart: "Плагин установлен; его слой обоев загрузится только после перезапуска DSH. Если включить оба, каждый будет рисовать свой слой.",
			elysiaMissing: "Плагин движка обоев не найден в зависимостях профиля или node_modules.",
			elysiaSettings: "Значения настроек",
			elysiaReadonly: "Здесь только отображаются текущие настройки elysia395, без записи обратно; для изменения откройте его собственную панель настроек.",
			elysiaConfig: "Файл конфигурации",
			elysiaWallpaper: "Текущие обои",
			elysiaItems: "Параметры",
			elysiaUpdated: "Последнее изменение",
			elysiaRefresh: "Обновить",
			elysiaOn: "Вкл.",
			elysiaOff: "Выкл.",
			elysiaNoConfig: "Плагин установлен, но читаемого файла конфигурации пока нет; он появится после первого сохранения настроек.",
			elysiaReadError: "Не удалось прочитать файл конфигурации: ",
			elysiaLegacy: "Это старый формат конфигурации; значения показаны в текущей структуре.",
			elysiaGroupLook: "Изображение",
			elysiaGroupPlayback: "Воспроизведение",
			elysiaGroupGlass: "Стекло и тема",
			elysiaGroupLibrary: "Библиотека обоев",
			elysiaGroupOther: "Другое",
			moduleIsland: "Dynamic Island",
			moduleIslandHint: "Независимый модуль, работает вместе с другими",
			wallpaperGlassHint: "Размытие фона, насыщенность, тонировка стекла, плотность матовости, затемнение и жидкий поток относятся к слою стекла. Wallpaper Engine и Liquid Glass используют один слой, поэтому настраивайте их в разделе «Фон Liquid Glass».",
			wallpaperGlassJump: "Настроить вид стекла",
			appearanceSharedHint: "Параметры внешнего вида хранятся отдельно для каждого модуля: здесь настраивается текущий модуль (Liquid Glass или Wallpaper Engine), изменения одного не влияют на другой.",
			moduleWeGlass: "Включить Liquid Glass",
			moduleWeGlassHint: "Если выключено, Wallpaper Engine показывает исходные обои без слоя Liquid Glass.",
			moduleIslandNote: "Dynamic Island — проекционный слой поверх Harness; хост отвечает за состояние и мост подтверждений, этот слой только отображает и взаимодействует.",
			islandTitle: "Dynamic Island",
			islandIdle: "Простой",
			islandIdleHint: "Все сеансы простаивают",
			islandRunning: "Выполняется",
			islandAwaiting: "Ожидает",
			islandCurrent: "Текущий",
			islandUnread: "Непрочитано",
			islandSubagents: "Субагенты",
			islandSessions: "Сеансы",
			islandRuntime: "Состояние",
			islandCards: "Раскладка карточек",
			islandCardsAll: "Все",
			islandCardsScroll: "Прокрутка",
			islandCardsGroup: "Группы",
			islandDeckUsed: "Использовано",
			islandDeckLeft: "Осталось",
			islandDeckInput: "Ввод",
			islandDeckOutput: "Вывод",
			islandDeckCacheMiss: "Промах кэша",
			islandDeckPrev: "Предыдущий шаг",
			islandDeckNow: "Этот шаг",
			islandDeckNoApproval: "В этом ходе согласование не нужно",
			islandDeckScroll: "Прокрутите для переключения",
			islandPeak: "Пик",
			islandOffPeak: "Вне пика",
			islandPeakHint: "Пекинское время: по будням 00:30–08:30 и все выходные — льготный период, остальное — пик; число показывает время до следующего переключения.",
			islandApiBalance: "Баланс API",
			islandApiBalanceHint: "Источник баланса не настроен; показано —",
			islandDiffTitle: "Детали изменения",
			islandDiffAdded: "Добавлено",
			islandDiffRemoved: "Удалено",
			islandDiffEmpty: "Нет изменений для показа",
			islandDeckTotal: "Всего",
			islandPhaseRun: "Выполняется команда",
			islandPhaseEdit: "Редактирование файла",
			islandPhaseRead: "Просмотр файла",
			islandPhaseWait: "Ожидание",
			islandPhaseBrowse: "Веб-поиск",
			islandPhaseApproval: "Ожидает подтверждения",
			islandPhaseDone: "Готово",
			islandPhaseIdle: "Простой",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "Открытая платформа",
			islandLinkPlugins: "Плагины",
			islandLinkTheme: "Theme Engine",
			islandLinkFull: "Полная версия",
			islandCalendar: "Календарь",
			islandCalendarToday: "Сегодня",
			islandWeather: "Погода",
			islandWeatherForecast: "Прогноз на 7 дней",
			islandWeatherLoading: "Загрузка погоды…",
			islandWeatherEmpty: "Нет данных о погоде",
			islandFeels: "Ощущается",
			islandHumidity: "Влажность",
			islandWind: "Ветер",
			islandWeatherCalendar: "Погода и календарь",
			islandWeatherCity: "Город",
			islandWeatherCityHint: "Город для погоды; пусто — по сети",

			islandToolRead: "Чтение",
			islandToolEdit: "Правка",
			islandToolWrite: "Запись",
			islandToolRun: "Запуск",
			islandToolSearch: "Поиск",
			islandToolBrowse: "Просмотр",
			islandToolDelegate: "Делегировать",
			islandToolOther: "Действие",
			islandTurn: "Ход",
			islandStatusIdle: "Простой",
			islandStatusThinking: "Размышление",
			islandStatusToolRunning: "Инструмент выполняется",
			islandStatusApproval: "Ожидание подтверждения",
			islandStatusInput: "Ожидание ответа",
			islandStatusCompleted: "Завершено",
			islandStatusFailed: "Ошибка",
			islandStatusCancelled: "Отменено",
			islandApprovalTitle: "Требуется подтверждение",
			islandApprovalOperation: "Операция",
			islandApprovalNoDetail: "Главное окно не передало подробности аргументов; прочитайте причину выше.",
			islandApprovalTruncated: "Содержимое сокращено",
			islandApprovalCommand: "Команда",
			islandApprovalPath: "Файл",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "Поиск",
			islandApprovalCode: "Код",
			islandApprovalArguments: "Аргументы",
			islandOpenSession: "Открыть сеанс",
			islandApprove: "Разрешить один раз",
			islandReject: "Отклонить",
			islandQuestionTitle: "Нужен ваш ответ",
			islandSubmitAnswer: "Отправить ответ",
			islandNoAnswer: "Выберите или введите ответ",
			islandCustomAnswer: "Свой ответ…",
			islandAwaitingMain: "Обработайте в главном окне",
			islandActionAbove: "Ожидающие действия — выше",
			islandUsage: "Расход",
			islandToday: "Сегодня",
			island7d: "7 дней",
			island30d: "30 дней",
			islandCacheHit: "Попадание в кеш",
			islandTools: "Инструменты",
			islandCost: "Оценка стоимости",
			islandCostUnknown: "Цены не заданы",
			islandContext: "Контекст",
			islandUsageNote: "Стоимость отображается после настройки тарифов; число токенов берётся из записей использования хоста и делится по локальным дням.",
			islandSystem: "Системные ресурсы",
			islandDisabled: "Отключено",
			islandUnavailable: "Недоступно",
			islandCPU: "CPU",
			islandMemory: "Память",
			islandProcess: "Процесс",
			islandGPU: "GPU",
			islandTemp: "Температура",
			islandCapabilities: "Возможности и плагины",
			islandRefresh: "Обновить",
			islandNative: "Нативные субплагины",
			islandPlugins: "Загруженные плагины",
			islandNoPlugins: "Нет доступного списка плагинов",
			islandCapNote: "Другие проекции должны динамически строить пункты входа по этим данным, не хардкодить UI плагинов.",
			islandFocus: "Таймер концентрации",
			islandFocusHint: "Учитывает только пассивное время, пока окно видимо и в фокусе; ввод текста и генерация модели не приостанавливают его.",
			islandFocusEnabled: "Включить напоминания о концентрации",
			islandFocusEnabledHint: "По достижении порога напомнит отойти от экрана; остальные функции острова работают и при выключенном.",
			islandFocusIdle: "Порог пассивного пребывания",
			islandFocusIdleHint: "Через сколько непрерывного пребывания напомнить.",
			islandFocusRepeat: "Автоповтор",
			islandFocusRepeatHint: "Автоматически начинает новый раунд, если на напоминание не отреагировали; 0 — выключено.",
			islandFocusRepeatOff: "Выкл.",
			islandFocusStrict: "Строгий режим",
			islandFocusStrictHint: "По достижении порога закрывает весь экран, оставляя только «Пропустить раунд» и «Выйти из строгого режима».",
			islandFocusMinutes: "{n} мин",
			islandFocusReminder: "Пора отдохнуть",
			islandFocusReminderBody: "Вы пассивно пробыли в окне этого сеанса {n} минут.",
			islandFocusContinue: "Продолжить раунд",
			islandFocusSkip: "Пропустить",
			islandFocusSkipWarn: "Это время всё равно будет учтено; пропустить?",
			islandFocusConfirmSkip: "Подтвердить пропуск",
			islandFocusCancel: "Отмена",
			islandFocusRestart: "Перезапустить таймер",
			islandFocusRemaining: "Осталось",
			islandFocusRounds: "Число напоминаний",
			islandFocusStrictOn: "Строгий режим включён",
			islandFocusStrictTitle: "Пора отойти от экрана",
			islandFocusStrictBody: "Вы пассивно пробыли {n} минут подряд. Вернитесь после того, как разберётесь с текущими сеансами.",
			islandFocusSkipStrict: "Пропустить раунд (перезапуск 5 мин)",
			islandFocusExitStrict: "Выйти из строгого режима",
			islandFocusStrictFoot: "В строгом режиме нет автоповтора; доступны только пропуск раунда или выход из строгого режима.",
			islandMaterial: "Материал острова",
			islandMaterialHint: "У острова свои параметры стекла, независимые от фонового модуля: «жидкий» использует жидкие обои, «мороз» — встроенную матовую панель; смена обоев не меняет эти значения.",
			islandMaterialMode: "Режим материала",
			islandMaterialModeHint: "«Авто» следует активному фоновому модулю; также можно закрепить «жидкий» или «мороз».",
			islandMaterialAuto: "Авто (следовать фону)",
			islandMaterialLiquid: "Жидкое стекло",
			islandMaterialFrost: "Встроенный мороз",
			islandMaterialOpacity: "Плотность стекла",
			islandMaterialBlur: "Размытие фона",
			islandMaterialSaturation: "Насыщенность фона",
			islandMaterialBrightness: "Яркость фона",
			islandMaterialHighlight: "Сила блика",
			islandMaterialGrain: "Зерно мороза",
			islandLayout: "Позиция, размер и движение",
			islandLayoutHint: "Привязка капсулы, её общий визуальный масштаб и бюджет движения.",
			islandTheme: "Тема оформления",
			islandThemeHint: "Светлая или тёмная поверхность; «Авто» следует теме приложения DSH.",
			islandThemeAuto: "Как в DSH",
			islandThemeLight: "Светлая",
			islandThemeDark: "Тёмная",
			marketJump: "Маркетплейс плагинов острова",
			marketJumpGo: "Открыть",
			marketJumpHint: "Дополнительные плагины: Помодоро, Монитор производительности, Аудиомонитор, Ежедневная отметка и др. — по умолчанию ничего не установлено.",
			islandPerf: "Монитор производительности",
			islandPerfLoad: "Нагрузка",
			marketStatusReady: "Доступно",
			islandPerfCore: "Ядра",
			islandPerfAvg: "среднее ядер",
			islandPerfIGpu: "встроенная",
			islandPerfNetwork: "Сеть",
			islandPerfDisk: "Диск",
			islandPerfRead: "Ч",
			islandPerfWrite: "З",
			islandPerfOnboard: "распаяна",
			islandPerfDetail: "Подробно",
			islandPerfSimple: "Кратко",
			puStart: "Старт",
			puPause: "Пауза",
			puReset: "Сброс",
			puClear: "Очистить",
			puSave: "Сохранить",
			puSend: "Отправить",
			puRestart: "Заново",
			puSignIn: "Отметиться",
			puSigned: "Отмечено",
			puImport: "Импорт",
			puExport: "Экспорт",
			puShot: "Снимок экрана",
			puAdmin: "Права админа",
			puYes: "Да",
			puNo: "Нет",
			puMin: "мин",
			puTodayTomato: "Помидоров сегодня",
			puFocus: "Фокус",
			puBreak: "Перерыв",
			puLuck: "Удача на сегодня",
			puStreak: "Серия",
			puDo: "Можно",
			puDont: "Нельзя",
			puNoMedia: "Ничего не играет",
			puAudioPlaying: "Играет",
			puAudioPaused: "Пауза",
			puMinesweeper: "Сапёр",
			puMemory: "Мемори",
			puIdiom: "Цепочка поговорок",
			puMoves: "Ходы",
			puWin: "Победа!",
			puLose: "Бум!",
			puIdiomBad: "Не подходит — попробуйте другую",
			puIdiomHint: "Введите поговорку с последней буквы…",
			puNoNotice: "Уведомлений нет",
			puThickness: "Толщина",
			puSeeSaved: "Сохранено в",
			puFailed: "Ошибка",
			puUploadHint: "Экспортируйте или вставьте конфиг и импортируйте",
			puCopied: "Скопировано в буфер",
			puImported: "Импортировано",
			puImportBad: "Неверный конфиг",
			puElevateHint: "Отдельное плавающее окно поверх рабочего стола; перетаскивайте, чтобы переместить.",
			puSent: "Отправлено",
			puUseHint: "Через 3 секунды отправит текст в активное окно",
			puDesktopStart: "Показать на рабочем столе",
			puDesktopStop: "Закрыть остров на рабочем столе",
			puDesktopRunning: "Запущен",
			puDesktopStopped: "Скрыт",
			puFortuneGreat: "Большая удача",
			puFortuneGood: "Хорошая удача",
			puFortuneSmall: "Небольшая удача",
			puFortuneMinor: "Малая удача",
			puFortuneBad: "Неудача",
			puActCode: "Писать код",
			puActSleep: "Лечь пораньше",
			puActMilkTea: "Молочный чай",
			puActSlack: "Отдохнуть",
			puActMeeting: "Собрания",
			puActSport: "Спорт",
			puActTidy: "Прибрать стол",
			puActFeast: "Вкусно поесть",
			islandPosition: "Позиция",
			islandPositionHint: "Привязка капсулы и развёрнутой панели к экрану.",
			islandPositionCenter: "По центру",
			islandPositionLeft: "Слева",
			islandPositionRight: "Справа",
			islandSize: "Размер",
			islandAnim: "Движение",
			islandAnimHint: "Полностью сохраняет все анимации; уменьшено — короткие переходы без инерции; выключено — без движения.",
			islandAnimFull: "Полностью",
			islandAnimReduced: "Уменьшено",
			islandAnimOff: "Выключено",
			islandHost: "Хост",
			islandConfigNote: "Конфигурация: ~/.dsh/dsh-island-config.json",
			islandOffline: "Соединение прервано",
			islandConnecting: "Подключение",
			islandCollapse: "Свернуть",
			islandNoSessions: "Нет активных сеансов",
			islandCompleted: "Завершено",
			modulePlugin: "Управление плагинами",
			modulePluginHint: "Версия, обновления и состояние этого плагина.",
			pluginHint: "Выбор модуля, проверка обновлений и состояние обоев — здесь.",
			moduleMarket: "Маркетплейс плагинов острова",
			marketHint: "Дополнительные плагины из эскизов: ничего не устанавливается и не запускается, пока вы не включите.",
			marketSearch: "Поиск плагинов…",
			marketCatAll: "Все",
			marketCatIsland: "Остров",
			marketCatTool: "Инструменты",
			marketCatFun: "Игры",
			marketCatIntegrate: "Интеграции",
			marketStatusPlanned: "В планах",
			marketComingSoon: "Скоро",
			marketEmpty: "Нет подходящих плагинов",
			marketCount: "Дополнительных плагинов: {n}",
			marketPomodoro: "Помодоро",
			marketPomodoroDesc: "Таймер фокуса на острове: интервалы и счётчик помодоро за сегодня.",
			marketPerf: "Монитор производительности",
			marketPerfDesc: "CPU / GPU / память / сеть / диск — одной строкой на острове.",
			marketAudio: "Аудиомонитор",
			marketAudioDesc: "Текущий трек, прогресс и громкость из популярных плееров.",
			marketCheckin: "Ежедневная отметка",
			marketCheckinDesc: "Ежедневный прогноз: удача, что можно и нельзя, серия отметок.",
			marketMindmap: "Интеллект-карта",
			marketMindmapDesc: "Введите /mind в чате — остров автоматически покажет карту мыслей.",
			marketNotify: "Системные уведомления",
			marketNotifyDesc: "Собирает уведомления из Windows, QQ, WeChat, DingTalk и Feishu.",
			marketAi: "Доступ к ИИ",
			marketAiDesc: "Окно чата с локальной моделью на рабочем столе, со скриншотом и выделением.",
			marketDownload: "Многопоточный загрузчик",
			marketDownloadDesc: "Вставьте ссылку — загрузка в потоках; прогресс и скорость на острове.",
			marketCanvas: "Доска",
			marketCanvasDesc: "Рисуйте и набрасывайте на острове с автовыравниванием и палитрой.",
			marketFun: "Мини-игры",
			marketFunDesc: "Сапёр, «Мемори» и цепочка поговорок, пока ждёте ответа.",
			marketUpload: "Загрузка плагинов",
			marketUploadDesc: "Загружайте и делитесь своими плагинами Dynamic Island.",
			marketElevate: "Повышение прав",
			marketElevateDesc: "Показывает остров как системный оверлей поверх всех окон прямо на рабочем столе (не зависит от окна DSH).",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "Дайте DSH видеть рабочий стол: скриншоты и запись экрана.",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "Дайте DSH управлять мышью и клавиатурой.",
			moduleLocked: "После установки движка обоев elysia395 здесь появится вариант совместимости.",
			wallpaper: "Синхронизировать обои рабочего стола",
			wallpaperHint: "Захватывает текущий рабочий стол (включая динамические обои Wallpaper Engine); если за окном находится другое приложение, его перекрытая часть также попадёт в композицию.",
			blur: "Размытие фона",
			saturation: "Насыщенность фона",
			tint: "Тонировка стекла",
			veil: "Плотность матовости",
			veilHint: "Ниже — прозрачнее (почти голое стекло), выше — более матовое; если тексту не хватает контраста на ярких обоях, немного увеличьте.",
			dim: "Затемнение обоев",
			flow: "Жидкий поток",
			flowHint: "Сила преломления, дисперсии и движущихся бликов.",
			sourceLabel: "Источник фона",
			sourceHint: "«Реальный рабочий стол» отображает стол 1:1 в экранных координатах (с иконками); «Только обои» берут исходное изображение без иконок.",
			sourceDesktop: "Реальный рабочий стол (с иконками)",
			sourceWallpaper: "Только обои (без иконок)",
			refreshNow: "Обновить сейчас",
			reset: "Сбросить",
			status: "Состояние обоев",
			ready: "Синхронизировано",
			missing: "Обои не найдены",
			error: "Ошибка чтения",
			off: "Отключено",
			unknown: "—",
			version: "Версия",
			moveHint: "Двигайте курсор по окну — блики на стекле будут следовать за ним.",
			perf: "Защита производительности",
			fps: "Макс. частота кадров",
			fpsHint: "Для встроенной графики рекомендуется 30; «Без ограничений» — только на настольном ПК с дискретной видеокартой.",
			autoScale: "Автоснижение разрешения",
			renderMode: "Движок рендеринга",
			renderModeHint: "WebGL совместим лучше всего; WebGPU требует поддержки видеокарты и браузера. В обоих режимах гауссово размытие выполняет шейдер.",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "Anti-aliasing (SSAA)",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL (рекомендуется)",
			renderWebgpu: "WebGPU (экспериментально)",
			webgpuUnavailable: "WebGPU недоступен в этой среде; выполнен возврат к WebGL.",
			autoScaleHint: "При слишком большом времени кадра снижает разрешение шейдера, а после восстановления плавности возвращает его.",
			unlimited: "Без ограничений",
			staticMode: "Сбой графики: включён статичный полупрозрачный запасной фон. После остывания нажмите «Повторить», чтобы вернуть Liquid Glass.",
			autoDisabled: "Два сбоя графики подряд — Liquid Glass отключён автоматически. Включите вручную после остывания машины.",
			retry: "Повторить",
			noticeClose: "Понятно",
			renderer: "Режим рендеринга",
			running: "Поток",
			idleState: "По требованию",
			pausedState: "Пауза",
			frozen: "Заморожено (статично)",
			scale: "Разрешение рендеринга",
			frames: "Кадров всего",
			hardware: "Видеокарта",
			hardwareHint: "Тихо считывается при запуске (WEBGL_debug_renderer_info) только для выбора профиля производительности; никуда не передаётся.",
			preset: "Умный пресет",
			presetHint: "Автоматически выбирает профиль производительности по видеокарте; переключение меняет только частоту кадров, движок и лимит разрешения, не затрагивая обои и внешний вид.",
			presetAuto: "Авто (по видеокарте)",
			presetIgpu: "Встроенная (безопасно)",
			presetBalanced: "Дискретная (баланс)",
			presetBeast: "Флагманская (максимум)",
			tier_igpu: "Встроенная",
			tier_balanced: "Начальная дискретная",
			tier_beast: "Флагманская дискретная",
			tier_unknown: "Неизвестная видеокарта",
			igpuNotice: "Обнаружена встроенная графика: включён режим защиты производительности — 30 fps, автоснижение разрешения.",
			balancedNotice: "Обнаружена дискретная видеокарта: включён сбалансированный режим — 60 fps + автоснижение разрешения.",
			beastNotice: "Обнаружена высокопроизводительная видеокарта: включён максимальный режим — WebGPU + высокая частота кадров.",
			presetClamped: "Этот профиль выходит за безопасные пределы видеокарты — автоматически применена защитная конфигурация.",
			fpsWarn: "Выше 40 fps встроенная графика только сильнее греется, но не становится плавнее.",
			behind: "Накладывать перекрытые окна",
			behindHint: "Если включено, приложения за окном также попадут в фон и будут видны сквозь стекло (при каждом захвате добавляется 0.3–0.8 с); если выключено, останется только рабочий стол.",
			ink: "Цвет текста",
			inkHint: "Автоматически переключает чёрный или белый текст по яркости фона; ручной выбор сохраняется и не перезаписывается",
			inkHintWeb: "Берётся из миниатюры обоев (пиксели веб-страницы недоступны)",
			inkAuto: "Авто (по яркости фона)",
			inkDark: "Тёмный текст",
			inkLight: "Светлый текст",
			updateGroup: "Обновления и загрузки",
			updateHint: "Проверяет последнюю версию через npm, GitHub и git; «Скачать» откроет страницу соответствующего канала.",
			checkUpdate: "Проверить обновления",
			diagGroup: "Журнал диагностики",
			diagHint: "Проверяете на другом компьютере? Нажмите экспорт — создастся файл журнала с версиями, оборудованием, состоянием обоев и снимком страницы; просто пришлите его обратно.",
			exportLog: "Экспорт журнала",
			exporting: "Экспорт…",
			copyLog: "Копировать журнал",
			logSaved: "Сохранено в",
			logCopied: "Скопировано в буфер обмена.",
			logHostOnly: "Снимок страницы не удалось приложить к запросу; журнал содержит только данные хоста.",
			logHostMissing: "Маршрут экспорта ещё не загружен (доступен после перезапуска настольного приложения), поэтому вместо него скачан снимок страницы:",
			checking: "Проверка…",
			updateCurrent: "Текущая версия",
			updateUpToDate: "Обновлений нет",
			updateAvailable: "Доступно обновление",
			updateFailed: "Ошибка проверки",
			updateNotPublished: "Ещё не опубликовано",
			updateTimeout: "Тайм-аут сети",
			updateUnreachable: "Недоступно",
			download: "Скачать",
			updateInstallHint: "Установка на другом компьютере: менеджер плагинов → установить → dsh-theme-engine.",
			sourceWe: "Проект Wallpaper Engine",
			sourceFile: "Локальный файл",
			wePick: "Выбор обоев",
			weGroup: "Центр обоев (Wallpaper Engine)",
			weHint: "Читает локальную библиотеку Steam и Wallpaper Engine: видеообои могут напрямую служить стеклянным фоном; сцены и веб-обои воспроизводятся WE и попадают в стекло через захват рабочего стола в реальном времени.",
			weNoEngine: "Wallpaper Engine не установлен: панель свойств и локальные файлы ниже продолжат работать, но библиотека обоев не появится.",
			weHintAlign: "Выравнивание, положение, отражение и скорость воспроизведения действуют только на слой стеклянного фона и не меняют настройки самого Wallpaper Engine.",
			weAlignPixel: "Пиксели (1:1)",
			wePropMute: "Без звука",
			wePropMuteHint: "Обои по умолчанию без звука; после увеличения громкости нужно вручную отключить режим «Без звука».",
			wePropAudio: "Системный звук",
			wePropAudioHint: "Обоям с аудиореакцией нужен системный звук. При включении в страницу передаются 128 полос спектра; при отказе страница автоматически переходит на встроенный синтетический спектр.",
			weAudioStart: "Включить",
			weAudioStop: "Остановить",
			weAudioLive: "Подключено",
			weAudioDenied: "Отклонено",
			weAudioAsking: "Запрос",
			weAudioIdle: "Не включено",
			weAudioStale: "Нужен перезапуск DSH",
			wePropReset: "Сбросить свойства",
			weOwnProps: "Параметры обоев",
			weOwnHint: "Эти элементы заданы в project.json самих обоев и совпадают с панелью «Свойства» Wallpaper Engine; изменения применяются сразу.",
			weOwnScheme: "Цветовая схема",
			wePanelShow: "Показывать панель настроек обоев",
			wePanelShowHint: "По умолчанию скрыта. Панель, которую рисуют обои, перекрывает чат; открывайте её, когда нужно настроить параметры обоев.",
			wePresetName: "Название пресета",
			wePresetDelete: "Удалить",
			wePresetEmpty: "Пресетов пока нет: настройте свойства, задайте имя и сохраните.",
			weShareHint: "Здесь JSON пресета: его можно скопировать другим, а можно вставить чужой JSON и нажать «Импорт».",
			weImport: "Импорт",
			weJsonBad: "Не удалось прочитать этот JSON; проверьте его и повторите.",
			weStorePage: "Wallpaper Engine (магазин Steam)",
			weMissing: "Wallpaper Engine не обнаружен",
			weRunning: "Wallpaper Engine запущен",
			weNotRunning: "Wallpaper Engine не запущен",
			weCurrent: "Текущие:",
			weRefresh: "Обновить библиотеку",
			weLoading: "Чтение…",
			weStore: "Watt accelerator (Microsoft Store)",
			weSearch: "Поиск обоев…",
			weFilter_all: "Все",
			weFilter_video: "Видео",
			weFilter_scene: "Сцена",
			weFilter_web: "Веб",
			weType_video: "Видео",
			weType_scene: "Сцена",
			weType_web: "Веб",
			weType_other: "Другое",
			weType_app: "Приложение",
			weGold: "Золотой значок Wallpaper Engine",
			weEmpty: "Нет обоев, подходящих под фильтр.",
			weApplied: "Применено как стеклянный фон.",
			weApply: "Сделать стеклянным фоном",
			weInUse: "Используется",
			weScenePlay: "Воспроизвести в WebWallGL",
			weSwitching: "Переключение…",
			weSwitched: "Wallpaper Engine переключил обои, стекло следует за рабочим столом в реальном времени.",
			weSwitchFailed: "Ошибка переключения: ",
			weOpenInWe: "Переключить в WE",
			weScenePlayHint: "Сцену воспроизводит Wallpaper Engine; здесь WE получает команду переключиться, а стекло следует за рабочим столом в реальном времени, без подмены статичной картинкой.",
			weSceneEngineHint: "Рендеринг в реальном времени встроенным движком WebWallGL (подмножество: изображения, текст, частицы, основные шейдеры и эффекты; модели, скелеты и полная семантика SceneScript не поддерживаются).",
			wePreviewOnly: "У сцен и веб-обоев нет читаемого кадра, поэтому здесь показано их превью; обои на рабочем столе не изменяются.",
			wePreviewNone: "У этого элемента нет ни превью, ни видеофайла для прямого чтения.",
			weSceneUnsupported: "Встроенный движок не смог загрузить сцену; показан статический предпросмотр (без возврата к захвату рабочего стола).",
			weScenePartial: "Воспроизведение упрощённым движком; некоторые слои и эффекты не поддерживаются. Подробности в консоли.",
			weSceneScripts: "Разрешить скрипты сцены",
			weSceneScriptsHint: "Скрипты выполняются в контексте страницы, а не в песочнице безопасности. Включайте только для проверенных сцен.",
			weSceneFlag: "СЦЕНА WE",
			weWebOpening: "Подготовка песочницы веб-обоев…",
			weWebApplied: "Веб-обои отрисованы в песочнице, стекло наложено сверху.",
			weWebFailed: "Не удалось открыть веб-обои: нет пригодного index.html, выполнен откат.",
			weGlassGroup: "Вид стекла",
			modesGroup: "Режимы внешнего вида",
			modesIndependentHint: "Каждый режим хранит свои параметры: настройки светлого не влияют на тёмный.",
			modeResetColor: "Сбросить цвет",
			modeSampledColor: "Текущий основной цвет",
			modeResample: "Взять цвет заново",
			modesHint: "Позволяет стеклу следовать за обоями или задать цвет вручную; переопределяет только фон стеклянных панелей, а не тему самого DSH.",
			mode_auto: "По теме",
			mode_light: "Светлый",
			mode_dark: "Тёмный",
			mode_custom: "Свой цвет",
			mode_intelligent: "Умный подбор цвета",
			modeHint_auto: "Фон стекла следует светлой или тёмной теме DSH (текущее поведение).",
			modeHint_light: "Всегда светлое стекло.",
			modeHint_dark: "Всегда тёмное стекло.",
			modeHint_custom: "Строит всю палитру стекла из цвета ниже.",
			modeHint_intelligent: "Строит палитру стекла из основного цвета текущих обоев.",
			modeCustomColor: "Основной цвет стекла",
			modeAutoInvert: "Всегда тёмное стекло",
			modeAutoInvertHint: "Сохраняет тёмное стекло даже на ярких обоях: тёмный фон, светлый текст, тёмные карточки. Матовость усиливается только настолько, насколько нужно для читаемости текста, а карточки не заливаются белым. Если выключено — следовать теме DSH.",
			browserRoots: "Диски",
			browserUp: "Вверх",
			browserEmpty: "Здесь нет подходящих медиафайлов.",
			audioGroup: "Звук (погружение)",
			audioHint: "Дайте стеклу звук: можно использовать собственное аудио Wallpaper Engine (он воспроизводит его сам) или добавить сюда локальный плейлист и заставить стекло пульсировать в такт.",
			audioEnable: "Воспроизводить локальное аудио",
			audioPlaylist: "Плейлист",
			audioPlaylistHint: "Поддерживаются mp3 / flac / wav / ogg / m4a / aac / opus; воспроизведение по порядку с повтором.",
			audioAdd: "Добавить аудио",
			audioEmpty: "Аудиофайлов пока нет.",
			audioRate: "Скорость воспроизведения",
			audioVolume: "Громкость",
			audioReactive: "Аудиореакция",
			audioReactiveHint: "Передаёт энергию звука в шейдер, чтобы жидкость пульсировала в такт (басы заметнее).",
			audioSystem: "Системный звук",
			audioSystemHint: "Захватывает звук, воспроизводимый на компьютере, для реакции (требуется разрешение браузера), без повторного воспроизведения.",
			audioSystemOn: "Включить системный звук",
			audioSystemOff: "Выключить системный звук",
			audioTest: "Прослушать",
			audioBlocked: "Браузер заблокировал автовоспроизведение; нажмите «Прослушать», чтобы начать.",
			audioSystemDenied: "Разрешение на системный звук отменено.",
			audioFailed: "Не удалось загрузить аудио.",
			elysiaLabel_scrim: "Затенение",
			elysiaLabel_border: "Граница",
			elysiaLabel_blur: "Размытие стекла",
			elysiaLabel_wallpaperBlur: "Размытие обоев",
			elysiaLabel_backgroundBrightness: "Яркость",
			elysiaLabel_backgroundContrast: "Контрастность",
			elysiaLabel_backgroundSaturate: "Насыщенность",
			elysiaLabel_wallpaperOpacity: "Непрозрачность обоев",
			elysiaLabel_objectFit: "Способ заполнения",
			elysiaLabel_flip: "Отражение",
			elysiaLabel_contentRatingFilter: "Возрастной рейтинг",
			elysiaLabel_typeFilter: "Фильтр по типу",
			elysiaLabel_playbackRate: "Скорость воспроизведения",
			elysiaLabel_videoVolume: "Громкость",
			elysiaLabel_videoAudioEnabled: "Звук видео",
			elysiaLabel_fpsCap: "Лимит FPS",
			elysiaLabel_sceneLive: "Живая сцена",
			elysiaLabel_sceneLiveFps: "FPS сцены",
			elysiaLabel_liveBootDelay: "Задержка запуска",
			elysiaLabel_audioSource: "Источник звука",
			elysiaLabel_adapterTarget: "Цель адаптации",
			elysiaLabel_mediaIntegration: "Интеграция с медиа",
			elysiaLabel_mediaLyricsOnline: "Тексты онлайн",
			elysiaLabel_pauseOnHidden: "Пауза при скрытии",
			elysiaLabel_pauseOnBlur: "Пауза без фокуса",
			elysiaLabel_pauseOnBattery: "Пауза при питании от батареи",
			elysiaLabel_glassAlpha: "Прозрачность стекла",
			elysiaLabel_glassColor: "Цвет стекла",
			elysiaLabel_accent: "Акцентный цвет",
			elysiaLabel_themeFollow: "Следовать теме",
			elysiaLabel_glassWindow: "Стекло окна",
			elysiaLabel_edgeCompat: "Совместимость с краями",
			elysiaLabel_sidebarGlass: "Стекло боковой панели",
			elysiaLabel_sidebarBlur: "Размытие боковой панели",
			elysiaLabel_sidebarAlpha: "Прозрачность боковой панели",
			elysiaLabel_sidebarContentAlpha: "Прозрачность содержимого панели",
			elysiaLabel_leftSidebarGlass: "Стекло левой панели",
			elysiaLabel_sidebarColor: "Цвет боковой панели",
			elysiaLabel_sidebarContentColor: "Цвет содержимого панели",
			elysiaLabel_caretColor: "Цвет курсора",
			elysiaLabel_rotationEnabled: "Авторотация",
			elysiaLabel_rotationGroupId: "Группа ротации",
			elysiaLabel_rotationGroups: "Группы ротации",
			elysiaLabel_hiddenIds: "Скрытые обои",
			elysiaLabel_userProps: "Пользовательские свойства",
			elysiaLabel_pickerLayout: "Макет выбора",
			elysiaLabel_switchTransition: "Переход переключения",
			elysiaLabel_switchTransitionDir: "Направление перехода",
			elysiaLabel_switchTransitionSpeed: "Скорость перехода",
			elysiaLabel_rotationSeeded: "Сид ротации",
			elysiaLabel_sceneLiveFailures: "Журнал сбоев сцены",
			elysiaLabel_fontCustom: "Свой шрифт",
			elysiaLabel_ropeShown: "Показ шнура",
			elysiaLabel_ropeForm: "Форма шнура",
			elysiaLabel_ropeScale: "Размер шнура",
			elysiaLabel_noticeSeen: "Уведомление прочитано",
			crashTitle: "Theme Engine: ошибка отрисовки интерфейса",
			crashHint: "Отправьте текст ошибки выше менеджеру проекта, чтобы я исправил её по стеку.",
			weNoWallpaper: "Задайте обои рабочего стола в системных настройках и вернитесь сюда, чтобы обновить.",
			audioErrNoWebAudio: "Web Audio не поддерживается в этой среде.",
			audioErrSystemUnsupported: "Захват системного звука не поддерживается в этой среде.",
			audioErrNoTrack: "Аудиодорожка не захвачена. Отметьте «Поделиться системным звуком».",			islandPerfCores: "Ядра",			islandPerfCores: "Ядра",
			islandPerfCoresEmpty: "Данных по ядрам пока нет (нужен LHM-сэмплинг)",
			puCanvasHint: "Выберите сохранённый холст или создайте новый; рисование откроется в отдельном окне размером в половину DSH.",
			puCanvasOpen: "Открыть холст",
			puCanvasBlank: "Пусто",
			puCanvasExport: "Сохранить как",
			puCanvasDelete: "Удалить",
			puCanvasNone: "Холстов пока нет",
			puCanvasNew: "Новый холст",
			puCanvasImport: "Открыть локальный",
			puCanvasExported: "Сохранено как",
			marketDevTitle: "Инструменты разработчика · Загрузка плагинов",
			marketDevChip: "Не плагин",
			marketDevSwitch: "Включить",
			marketDevHint: "Скопируйте промпт ниже в ИИ, чтобы он составил конфигурации плагинов острова, затем импортируйте их в формате экспорт/импорт.",
			marketDevPrompt: "Промпт для ИИ",
			marketDevCopy: "Скопировать промпт",
			marketDevCopied: "Скопировано ✓",
			islandMaterialGlass: "Матовое стекло",
			islandMaterialCustom: "Свои обои",
			islandMaterialCustomColor: "Пользовательский цвет фона",
			islandMaterialCustomColorHint: "Алгоритм пользовательского фона строит фон-аврору/свечение из этого цвета.",
			islandBgImage: "Свои обои",
			islandBgImageHint: "Выберите изображение для фона острова; общее для приложения и рабочего стола, рисуется пропорционально с центром кадрирования.",
			islandBgVideo: "Видео",
			islandBgChoose: "Выбрать изображение…",
			islandBgReplace: "Заменить изображение…",
			islandBgClear: "Очистить",
			islandBgUploading: "Загрузка…",
			islandBgInvalid: "Не удалось прочитать изображение (PNG / JPG / WebP / GIF / BMP)",
			islandBgTooLarge: "Изображение слишком большое (макс. 40 МБ)",
			islandBgFit: "Режим масштаба",
			islandBgFitHint: "Заполнение заполняет весь остров; Вписать сохраняет всё изображение со стеклом вокруг.",
			islandBgFitCover: "Заполнить (кадрировать)",
			islandBgFitContain: "Вписать целиком",
			islandBgDim: "Затемнить фон",
			islandBgZoom: "Масштаб кадрирования",
			islandBgCrop: "Позиция кадрирования",
			islandBgCropHint: "Видимая область расширяется или сжимается вокруг центра кадрирования; перетащите для настройки.",
			islandBgCropOpen: "Настроить область…",
			islandBgCropTitle: "Настройка области обоев",
			islandBgCropHelp: "Перетаскивание · колесо для масштаба · сплошная — свёрнута / пунктир — развёрнута",
			islandBgCropReset: "Сбросить",
			islandBgCropCancel: "Отмена",
			islandBgCropApply: "ОК"
		};
		const zh = {
			section: "主题引擎",
			title: "主题引擎",
			look: "外观",
			renderGroup: "渲染与状态",
			intro: "一个总插件，三种背景模块：内置液态玻璃、Wallpaper Engine、elysia395 兼容。三者互斥，灵动岛可独立开启。",
			enable: "启用主题引擎",
			weTabInstalled: "已安装",
			weTabDiscover: "发现",
			weTabWorkshop: "创意工坊",
			weTabDisabled: "此版本只展示已安装的壁纸",
			weFilterResults: "筛选结果",
			weProps: "属性",
			wePropColor: "主题配色",
			wePropColorAuto: "跟随壁纸",
			wePropVolume: "音量",
			wePropSpeed: "播放速度",
			wePropAlign: "对齐方式",
			wePropOffset: "位置",
			wePropFlip: "翻转",
			wePropFilter: "图片筛选器",
			wePropColorOptions: "显示颜色选项",
			wePresets: "您的预设",
			wePresetLoad: "加载",
			wePresetSave: "保存",
			wePresetSaved: "预设已保存到本机。",
			wePresetLoaded: "已加载本机预设。",
			weApplyAll: "应用到所有壁纸",
			weShare: "分享 JSON",
			weShareDone: "已生成分享 JSON（界面演示）。",
			weSelectHint: "先在左侧选择一张壁纸，右侧会显示它的属性。",
			wePlaylist: "播放列表",
			wePlaylistHint: "播放列表由 Wallpaper Engine 接管。",
			weRead: "读取",
			weReadHint: "读取功能由 Wallpaper Engine 接管。",
			weSave: "保存",
			weConfig: "配置",
			weConfigHint: "更多配置请打开 Wallpaper Engine。",
			weAdd: "添加壁纸",
			weEditor: "打开壁纸编辑器",
			weConfirm: "确认",
			weCancel: "取消",
			weAlignCover: "覆盖",
			weAlignContain: "包含",
			weAlignStretch: "拉伸",
			weAlignCenter: "居中",
			weFilterNone: "无",
			weFilterMono: "黑白",
			weFilterWarm: "暖色",
			moduleTitle: "背景模块",
			moduleHint: "液态玻璃背景、壁纸引擎、elysia395 兼容三者互斥，只能开启一个；灵动岛独立，可与任意模块同时开启。",
			moduleGlass: "液态玻璃背景",
			moduleGlassHint: "内置渲染：桌面实时捕获 + 13-tap 高斯液态玻璃",
			moduleWallpaper: "壁纸引擎",
			moduleWallpaperHint: "读取 Wallpaper Engine 壁纸库并实时播放",
			moduleElysia: "elysia395 壁纸引擎兼容",
			moduleElysiaHint: "直接嵌入它自己的设置面板；在这里改，就是改它的配置。",
			elysiaPanelLoading: "正在读取 elysia395 的设置面板…",
			elysiaPanelMissing: "没有找到 elysia395 注册的设置面板。确认插件已启用后点刷新。",
			elysiaPanelError: "读取面板失败：",
			elysiaProfile: "配置文件：",
			elysiaRestart: "插件已安装，重启 DSH 后它的壁纸层才会加载；两者同时开启会各画一层。",
			elysiaMissing: "没有在 profile 的依赖或 node_modules 里找到壁纸引擎插件。",
			elysiaSettings: "设置值",
			elysiaReadonly: "这里只显示 elysia395 当前的设置，不会写回；要修改请打开它自己的设置面板。",
			elysiaConfig: "配置文件",
			elysiaWallpaper: "当前壁纸",
			elysiaItems: "设置项",
			elysiaUpdated: "最后修改",
			elysiaRefresh: "刷新",
			elysiaOn: "开启",
			elysiaOff: "关闭",
			elysiaNoConfig: "插件已安装，但还没有可读取的配置文件；它保存过一次设置后，这里就会出现。",
			elysiaReadError: "配置文件读取失败：",
			elysiaLegacy: "这是旧版配置格式，已按当前结构展示。",
			elysiaGroupLook: "画面",
			elysiaGroupPlayback: "播放",
			elysiaGroupGlass: "玻璃与主题",
			elysiaGroupLibrary: "壁纸库",
			elysiaGroupOther: "其他",
			moduleIsland: "灵动岛",
			moduleIslandHint: "独立模块，可与其他模块同时开启",
			wallpaperGlassHint: "背景模糊、饱和度、玻璃着色、霜面浓度、压暗与液态流动属于玻璃层参数，壁纸引擎与液态玻璃共用同一层玻璃，统一在「液态玻璃背景」里调整。",
			wallpaperGlassJump: "去调整玻璃外观",
			appearanceSharedHint: "外观参数按模块各存一份：这里调整的是当前模块（液态玻璃或壁纸引擎）自己的外观，切换模块不会互相影响。",
			moduleWeGlass: "启用液态玻璃",
			moduleWeGlassHint: "关闭后壁纸引擎只显示原始壁纸，不再叠加液态玻璃效果。",
			moduleIslandNote: "灵动岛是叠加在 Harness 之上的投影层；宿主负责状态与审批桥接，这里只负责呈现与交互。",
			islandTitle: "灵动岛",
			islandIdle: "待机",
			islandIdleHint: "所有会话空闲",
			islandRunning: "运行中",
			islandAwaiting: "待处理",
			islandCurrent: "当前",
			islandUnread: "未读",
			islandSubagents: "子代理",
			islandSessions: "会话",
			islandRuntime: "运行状态",
			islandCards: "卡片布局",
			islandCardsAll: "全部",
			islandCardsScroll: "滚动",
			islandCardsGroup: "分类",
			islandDeckUsed: "已用",
			islandDeckLeft: "剩余",
			islandDeckInput: "输入",
			islandDeckOutput: "输出",
			islandDeckCacheMiss: "缓存未命中",
			islandDeckPrev: "上一步",
			islandDeckNow: "这一步",
			islandDeckNoApproval: "本轮无需审批",
			islandDeckScroll: "滚动切换",
			islandPeak: "峰时",
			islandOffPeak: "谷时",
			islandPeakHint: "按北京时间：工作日 00:30–08:30 与周末全天为谷时，其余为峰时；数字是距下次切换的时间。",
			islandApiBalance: "API 余额",
			islandApiBalanceHint: "余额来源未配置，显示为 —",
			islandDiffTitle: "改动详情",
			islandDiffAdded: "新增",
			islandDiffRemoved: "删除",
			islandDiffEmpty: "没有可显示的改动",
			islandDeckTotal: "共用",
			islandPhaseRun: "运行命令",
			islandPhaseEdit: "编辑文件",
			islandPhaseRead: "查看文件",
			islandPhaseWait: "等待命令",
			islandPhaseBrowse: "联网搜索",
			islandPhaseApproval: "等待审批",
			islandPhaseDone: "已生成",
			islandPhaseIdle: "空闲",
			islandLinkWeb: "DeepSeek 网页版",
			islandLinkPlatform: "开放平台",
			islandLinkPlugins: "插件管理",
			islandLinkTheme: "主题引擎",
			islandLinkFull: "完整版",
			islandCalendar: "日历",
			islandCalendarToday: "今天",
			islandWeather: "天气",
			islandWeatherForecast: "7 日天气",
			islandWeatherLoading: "正在获取天气…",
			islandWeatherEmpty: "暂无天气数据",
			islandFeels: "体感",
			islandHumidity: "湿度",
			islandWind: "风速",
			islandWeatherCalendar: "天气与日历",
			islandWeatherCity: "城市",
			islandWeatherCityHint: "天气定位所用城市；留空则按网络定位",
			islandToolRead: "读取",
			islandToolEdit: "编辑",
			islandToolWrite: "写入",
			islandToolRun: "运行",
			islandToolSearch: "搜索",
			islandToolBrowse: "浏览",
			islandToolDelegate: "委派",
			islandToolOther: "操作",
			islandTurn: "回合",
			islandStatusIdle: "空闲",
			islandStatusThinking: "思考中",
			islandStatusToolRunning: "工具运行中",
			islandStatusApproval: "等待审批",
			islandStatusInput: "等待回答",
			islandStatusCompleted: "已完成",
			islandStatusFailed: "失败",
			islandStatusCancelled: "已取消",
			islandApprovalTitle: "需要审批",
			islandApprovalOperation: "操作详情",
			islandApprovalNoDetail: "主窗口尚未提供参数详情，请对照原因处理。",
			islandApprovalTruncated: "内容过长，已截断",
			islandApprovalCommand: "命令",
			islandApprovalPath: "文件",
			islandApprovalUrl: "链接",
			islandApprovalQuery: "查询",
			islandApprovalCode: "代码",
			islandApprovalArguments: "参数",
			islandOpenSession: "打开会话",
			islandApprove: "允许一次",
			islandReject: "拒绝",
			islandQuestionTitle: "需要你的回答",
			islandSubmitAnswer: "提交回答",
			islandNoAnswer: "请选择或填写答案",
			islandCustomAnswer: "自定义回答…",
			islandAwaitingMain: "请在主窗口处理",
			islandActionAbove: "待处理操作见上方",
			islandUsage: "用量",
			islandToday: "今天",
			island7d: "近 7 天",
			island30d: "近 30 天",
			islandCacheHit: "缓存命中",
			islandTools: "工具",
			islandCost: "估算费用",
			islandCostUnknown: "未配置价格",
			islandContext: "上下文",
			islandUsageNote: "费用需要配置价目表后才显示；令牌数来自宿主用量记录，按本地日切分。",
			islandSystem: "系统资源",
			islandDisabled: "已关闭",
			islandUnavailable: "不可用",
			islandCPU: "CPU",
			islandMemory: "内存",
			islandProcess: "进程",
			islandGPU: "GPU",
			islandTemp: "温度",
			islandCapabilities: "能力与插件",
			islandRefresh: "刷新",
			islandNative: "原生子插件",
			islandPlugins: "已加载插件",
			islandNoPlugins: "没有可用的插件清单",
			islandCapNote: "其他投影端应据此动态生成入口，不硬编码插件 UI。",
			islandFocus: "专注计时",
			islandFocusHint: "只统计窗口可见且聚焦时的被动停留；打字和模型生成不会暂停。",
			islandFocusEnabled: "启用专注提醒",
			islandFocusEnabledHint: "到点后提醒你离开屏幕；关闭后灵动岛其他功能仍然可用。",
			islandFocusIdle: "被动停留阈值",
			islandFocusIdleHint: "连续停留多久后提醒。",
			islandFocusRepeat: "自动再来",
			islandFocusRepeatHint: "提醒后无人处理时自动重计一轮；0 表示关闭。",
			islandFocusRepeatOff: "关闭",
			islandFocusStrict: "严格模式",
			islandFocusStrictHint: "到点后整屏遮罩，只保留跳过本轮与退出严格模式。",
			islandFocusMinutes: "{n} 分钟",
			islandFocusReminder: "该休息了",
			islandFocusReminderBody: "你已在这个会话窗口被动停留 {n} 分钟。",
			islandFocusContinue: "继续本轮",
			islandFocusSkip: "跳过",
			islandFocusSkipWarn: "这段时间仍会被计入消耗；确定要跳过吗？",
			islandFocusConfirmSkip: "确认跳过",
			islandFocusCancel: "取消",
			islandFocusRestart: "重新计时",
			islandFocusRemaining: "剩余",
			islandFocusRounds: "提醒次数",
			islandFocusStrictOn: "严格模式已开启",
			islandFocusStrictTitle: "该离开屏幕了",
			islandFocusStrictBody: "你已经连续被动停留 {n} 分钟。处理完手头的会话再回来。",
			islandFocusSkipStrict: "跳过本轮（重计 5 分钟）",
			islandFocusExitStrict: "退出严格模式",
			islandFocusStrictFoot: "严格模式下没有自动再来；只有跳过本轮或退出严格模式。",
			islandMaterial: "灵动岛材质",
			islandMaterialHint: "灵动岛拥有独立于背景模块的玻璃参数：液态模式采样液态壁纸，磨砂模式为灵动岛自带霜面，切换壁纸不会改掉这里的数值。",
			islandMaterialMode: "材质模式",
			islandMaterialModeHint: "自动跟随当前背景模块；也可以固定为液态或磨砂。",
			islandMaterialAuto: "自动（跟随背景）",
			islandMaterialLiquid: "液态玻璃",
			islandMaterialFrost: "自带磨砂",
			islandMaterialOpacity: "玻璃浓度",
			islandMaterialBlur: "背景模糊",
			islandMaterialSaturation: "背景饱和",
			islandMaterialBrightness: "背景亮度",
			islandMaterialHighlight: "高光强度",
			islandMaterialGrain: "磨砂颗粒",
			islandLayout: "位置、尺寸与动画",
			islandLayoutHint: "胶囊的屏幕锚点、整体视觉比例与动画档位。",
			islandTheme: "外观主题",
			islandThemeHint: "浅色 / 深色表面;自动跟随 DSH 应用主题。",
			islandThemeAuto: "跟随 DSH",
			islandThemeLight: "浅色",
			islandThemeDark: "深色",
			marketJump: "灵动岛插件市场",
			marketJumpGo: "前往",
			marketJumpHint: "可选插件:番茄时钟、性能监控、音频监控、每日签到等,默认不安装。",
			islandPerf: "性能监控",
			islandPerfLoad: "负载",
			marketStatusReady: "可用",
			islandPerfCore: "核心",
			islandPerfAvg: "核平均",
			islandPerfIGpu: "核显",
			islandPerfNetwork: "网络",
			islandPerfDisk: "硬盘",
			islandPerfRead: "读",
			islandPerfWrite: "写",
			islandPerfOnboard: "板载",
			islandPerfDetail: "详情",
			islandPerfSimple: "简版",
			puStart: "开始",
			puPause: "暂停",
			puReset: "重置",
			puClear: "清空",
			puSave: "保存",
			puSend: "发送",
			puRestart: "重开",
			puSignIn: "签到",
			puSigned: "已签到",
			puImport: "导入",
			puExport: "导出",
			puShot: "截取当前屏幕",
			puAdmin: "管理员权限",
			puYes: "是",
			puNo: "否",
			puMin: "分钟",
			puTodayTomato: "今日番茄",
			puFocus: "专注",
			puBreak: "休息",
			puLuck: "今日人品",
			puStreak: "连续签到",
			puDo: "宜",
			puDont: "忌",
			puNoMedia: "没有正在播放的媒体",
			puAudioPlaying: "播放中",
			puAudioPaused: "已暂停",
			puMinesweeper: "扫雷",
			puMemory: "翻牌记忆",
			puIdiom: "成语接龙",
			puMoves: "步数",
			puWin: "你赢了!",
			puLose: "踩雷了",
			puIdiomBad: "接不上,换一个",
			puIdiomHint: "输入以上一字开头的成语…",
			puNoNotice: "暂无通知",
			puThickness: "粗细",
			puSeeSaved: "已保存到",
			puFailed: "失败",
			puUploadHint: "导出配置或粘贴配置后导入",
			puCopied: "已复制到剪贴板",
			puImported: "已导入",
			puImportBad: "配置无效",
			puElevateHint: "独立置顶悬浮窗,始终显示在桌面最上层;可拖动。",
			puSent: "已发送",
			puUseHint: "3 秒后向当前焦点窗口发送文本",
			puDesktopStart: "在桌面显示",
			puDesktopStop: "关闭桌面灵动岛",
			puDesktopRunning: "运行中",
			puDesktopStopped: "未显示",
			puFortuneGreat: "大吉",
			puFortuneGood: "中吉",
			puFortuneSmall: "小吉",
			puFortuneMinor: "末吉",
			puFortuneBad: "小凶",
			puActCode: "写代码",
			puActSleep: "早睡",
			puActMilkTea: "喝奶茶",
			puActSlack: "摸鱼",
			puActMeeting: "开会",
			puActSport: "运动",
			puActTidy: "整理桌面",
			puActFeast: "吃顿好的",
			islandPosition: "位置",
			islandPositionHint: "胶囊与展开面板的屏幕锚点。",
			islandPositionCenter: "居中",
			islandPositionLeft: "靠左",
			islandPositionRight: "靠右",
			islandSize: "尺寸",
			islandAnim: "动画",
			islandAnimHint: "完整保留全部动效；精简为短过渡并直接跳转；关闭移除一切动画。",
			islandAnimFull: "完整",
			islandAnimReduced: "精简",
			islandAnimOff: "关闭",
			islandHost: "宿主",
			islandConfigNote: "配置：~/.dsh/dsh-island-config.json",
			islandOffline: "连接中断",
			islandConnecting: "连接中",
			islandCollapse: "收起",
			islandNoSessions: "没有活跃会话",
			islandCompleted: "已完成",
			modulePlugin: "插件管理",
			modulePluginHint: "本插件的版本、更新与运行状态。",
			pluginHint: "模块选择、检查更新与壁纸状态集中在这里。",
			moduleMarket: "灵动岛插件市场",
			marketHint: "以下为概念稿里的可选插件:默认不安装、不占资源,按需启用。",
			marketSearch: "搜索插件…",
			marketCatAll: "全部",
			marketCatIsland: "灵动岛",
			marketCatTool: "工具",
			marketCatFun: "娱乐",
			marketCatIntegrate: "集成",
			marketStatusPlanned: "规划中",
			marketComingSoon: "敬请期待",
			marketEmpty: "没有匹配的插件",
			marketCount: "共 {n} 个可选插件",
			marketPomodoro: "番茄时钟",
			marketPomodoroDesc: "灵动岛上的专注计时:分段计时,统计今日番茄数。",
			marketPerf: "性能监控",
			marketPerfDesc: "CPU / GPU / 内存 / 网络 / 磁盘,可缩成一行显示在岛上。",
			marketAudio: "音频监控",
			marketAudioDesc: "显示正在播放的媒体、进度与音量,识别主流播放器。",
			marketCheckin: "每日签到",
			marketCheckinDesc: "每日一签:今日人品、宜忌与连续签到天数。",
			marketMindmap: "思维导图",
			marketMindmapDesc: "在对话里输入 /mind,灵动岛自动弹出思维导图。",
			marketNotify: "系统级通知",
			marketNotifyDesc: "汇总 Windows、QQ、微信、钉钉、飞书的消息提醒。",
			marketAi: "AI 接入",
			marketAiDesc: "桌面上的本地模型对话窗,支持截图与框选提问。",
			marketDownload: "多线程下载器",
			marketDownloadDesc: "粘贴链接即可多线程下载,进度与速度显示在岛上。",
			marketCanvas: "画板",
			marketCanvasDesc: "在岛上涂鸦、打草稿,支持自动矫正与调色。",
			marketFun: "娱乐",
			marketFunDesc: "扫雷、翻牌记忆、成语接龙,等回复的时候摸个鱼。",
			marketUpload: "插件上传",
			marketUploadDesc: "上传并分享你自己写的灵动岛插件。",
			marketElevate: "提权至系统",
			marketElevateDesc: "把灵动岛做成系统级悬浮窗,直接显示在桌面最上层(不依赖 DSH 窗口)。",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "让 DSH 看见你的桌面:截图与录屏能力。",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "让 DSH 操控电脑的鼠标与键盘。",
			moduleLocked: "安装 elysia395 壁纸引擎后，这里会出现兼容选项。",
			wallpaper: "同步桌面壁纸",
			wallpaperHint: "抓取当前桌面（含 Wallpaper Engine 动态壁纸）；窗口后面压着别的应用时，会把那个应用被遮住的部分一起合成进来。",
			blur: "背景模糊",
			saturation: "背景饱和",
			tint: "玻璃着色",
			veil: "霜面浓度",
			veilHint: "越低越通透（接近裸玻璃），越高越像磨砂玻璃；文字在亮壁纸上对比不足时，把它调高一点。",
			dim: "壁纸压暗",
			flow: "液态流动",
			flowHint: "壁纸折射、色散与高光的流动强度。",
			sourceLabel: "背景来源",
			sourceHint: "「真实桌面」按屏幕坐标 1:1 映射桌面（含图标）；「壁纸本体」只取壁纸原图，不含图标。",
			sourceDesktop: "真实桌面（含图标）",
			sourceWallpaper: "壁纸本体（无图标）",
			refreshNow: "立即刷新",
			reset: "恢复默认",
			status: "壁纸状态",
			ready: "已同步",
			missing: "未找到壁纸",
			error: "读取失败",
			off: "已关闭",
			unknown: "—",
			version: "版本",
			moveHint: "桌面上移动鼠标，可以看到玻璃上的高光跟随。",
			perf: "性能保护",
			fps: "最大帧率",
			fpsHint: "核显建议 30；「无限制」只在独显台式机上使用。",
			autoScale: "自动降分辨率",
			renderMode: "渲染引擎",
			renderModeHint: "WebGL 兼容最好；WebGPU 需要显卡/浏览器支持。两种模式都由 Shader 完成高斯模糊。",
			upscaler: "分辨率放大",
			upscalerHint: "先以较低内部分辨率渲染，再用空间或时间算法放大；FSR1 是 12-tap EASU + RCAS，4K 下建议 65%。与 SSAA 二选一，选超分会自动关闭抗锯齿。",
			upscaleOff: "关闭（原生）",
			upscaleBilinear: "双线性",
			upscaleBicubic: "双三次",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1（EASU 12-tap + RCAS）",
			upscaleTaau: "TAA-style（时域累积）",
			upscaleChecker: "棋盘混合",
			upscaleNeural: "神经风格锐化",
			upscaleScale: "内部分辨率",
			upscaleScaleHint: "50% 最省，100% 最清晰；只在超分开启时生效。",
			msaa: "抗锯齿（SSAA）",
			msaaHint: "WebGL1 没有硬件 MSAA；这里用 SSAA 超采样：2x2/4x4 渲染后盒式降采样。与超分二选一，4x4 受 16MP 预算封顶。",
			msaaOff: "关闭",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA（16MP 封顶）",
			msaa4Warn: "16MP 预算下，1080p 的 4x4 实际只有约 2.8x（盒式降采样退成 2x2），4K 约 1.4x（退成单 tap）；核显仍可能掉帧。",
			upscaleGroup: "超分与抗锯齿",
			upscaleGroupHint: "主题内置的后处理管线：低分辨率渲染，再用空间或时间算法放大；支持 FSR1（12-tap EASU + RCAS）、TAA-style、棋盘混合和边缘锐化回退。超分与 SSAA 二选一。",
			upscaleBadge: "主题画质管线",
			upscaleSceneNative: "当前是 WE 场景壁纸：场景层已在独立的 1600×900 像素预算舞台完成光栅化，主题合成强制原生输出，不再叠加第二层超分或 SSAA。切回图片/视频壁纸后，上方设置恢复生效。",


			renderWebgl: "WebGL（推荐）",
			renderWebgpu: "WebGPU（实验）",
			webgpuUnavailable: "此环境不支持 WebGPU，已自动切回 WebGL。",
			autoScaleHint: "帧时间过高时降低着色器分辨率保命，流畅后自动恢复。",
			unlimited: "无限制",
			staticMode: "显卡渲染异常：已切换为静态半透明遮罩兜底。冷却后点「重新尝试」恢复液态玻璃。",
			autoDisabled: "连续两次显卡异常，已自动关闭液态玻璃。确认机器冷却后再手动开启。",
			retry: "重新尝试",
			noticeClose: "知道了",
			renderer: "渲染模式",
			running: "流动中",
			idleState: "按需渲染",
			pausedState: "已暂停",
			frozen: "冻结（静态）",
			scale: "渲染分辨率",
			frames: "累计帧",
			hardware: "显卡",
			hardwareHint: "启动时静默读取（WEBGL_debug_renderer_info），只用于选择性能档位，不会上传到任何地方。",
			preset: "智能预设",
			presetHint: "按显卡自动选择性能档位；切换只改帧率/引擎/分辨率上限，不会动你的壁纸与观感设置。",
			presetAuto: "自动（跟随显卡）",
			presetIgpu: "核显保命档",
			presetBalanced: "独显均衡档",
			presetBeast: "火神狂暴档",
			tier_igpu: "核显",
			tier_balanced: "入门独显",
			tier_beast: "高端独显",
			tier_unknown: "未知显卡",
			igpuNotice: "检测到核显，已为你开启性能保护模式：30 帧、自动降分辨率。",
			balancedNotice: "检测到独立显卡，已启用均衡模式：60 帧 + 自动降分辨率。",
			beastNotice: "检测到高性能显卡，已启用狂暴模式：WebGPU + 高阶帧率。",
			presetClamped: "该档位超出显卡安全范围，已自动回落到保护配置。",
			fpsWarn: "核显超过 40 帧只会更烫，不会更顺滑。",
			behind: "合成被遮挡的窗口",
			behindHint: "开启后，窗口后面压着的应用会被一起拍进背景，玻璃里能透出它们（每次抓取多花 0.3–0.8 秒）；关掉只保留桌面底图。",
			ink: "文字颜色",
			inkHint: "按背景亮度自动切换黑/白文字；手动选择会被尊重，不再被改写",
			inkHintWeb: "取样自壁纸缩略图（网页内容读不到像素）",
			inkAuto: "自动（按背景亮度）",
			inkDark: "深色文字",
			inkLight: "浅色文字",
			updateGroup: "更新与下载",
			updateHint: "从 npm、GitHub 和 git 三个渠道查询最新版本；「下载」会打开对应页面。",
			checkUpdate: "检查更新",
	diagGroup: "诊断日志",
	diagHint: "在别的电脑上测试时，点一下导出，生成一份包含版本、硬件、壁纸状态和页面快照的日志文件，发回来即可。",
	exportLog: "导出日志",
	exporting: "正在导出…",
	copyLog: "复制日志",
	logSaved: "已保存到",
	logCopied: "已复制到剪贴板。",
	logHostOnly: "页面快照未能随请求上传，日志只含宿主信息。",
	logHostMissing: "导出接口尚未加载（重启桌面端后可用），已改为下载页面快照：",
			checking: "检查中…",
			updateCurrent: "当前版本",
			updateUpToDate: "已是最新",
			updateAvailable: "有新版本",
			updateFailed: "检查失败",
			updateNotPublished: "尚未发布",
			updateTimeout: "网络超时",
			updateUnreachable: "无法访问",
			download: "下载",
			updateInstallHint: "其他电脑安装：插件管理器 → 安装 → dsh-theme-engine。",
			sourceWe: "Wallpaper Engine 项目",
			sourceFile: "本地文件",
			wePick: "壁纸选择",
			weGroup: "壁纸中枢（Wallpaper Engine）",
			weHint: "读取本机 Steam 与 Wallpaper Engine 的壁纸库：视频壁纸可直接成为玻璃背景；场景/网页壁纸由 WE 播放，经实时桌面捕获进入玻璃。",
			weNoEngine: "本机未安装 Wallpaper Engine：下面的属性面板与本地文件照样能用，壁纸库不会出现。",
			weHintAlign: "对齐方式、位置、翻转与播放速度只作用于玻璃背景这一层，不改动 Wallpaper Engine 本身的设置。",
			weAlignPixel: "像素（1:1）",
			wePropMute: "静音",
			wePropMuteHint: "壁纸默认静音；打开音量后需要手动关闭静音才会出声。",
			wePropAudio: "系统音频",
			wePropAudioHint: "音域回响这类壁纸要读系统声音才会动。启用后按 128 段频谱送进页面；被拒绝时页面自动回落到内置合成谱。",
			weAudioStart: "启用",
			weAudioStop: "停止",
			weAudioLive: "已连接",
			weAudioDenied: "被拒绝",
			weAudioAsking: "请求中",
			weAudioIdle: "未启用",
			weAudioStale: "需重启 DSH",
			wePropReset: "恢复默认属性",
			weOwnProps: "壁纸参数",
			weOwnHint: "这些控件由壁纸自己的 project.json 定义，和 Wallpaper Engine 的“属性”面板一致；改动会实时下发。",
			weOwnScheme: "主题配色",
				wePanelShow: "显示壁纸自带的设置面板",
				wePanelShowHint: "默认收起。壁纸自己画的设置抽屉会盖在对话上，需要调壁纸参数时再打开。",
			wePresetName: "预设名称",
			wePresetDelete: "删除",
			wePresetEmpty: "还没有预设：调好属性后起个名字保存。",
			weShareHint: "这里是预设 JSON，可复制给别人，也可粘贴别人的 JSON 后点导入。",
			weImport: "导入",
			weJsonBad: "这段 JSON 读不出来，检查一下再试。",
			weStorePage: "Wallpaper Engine（Steam 商店）",

			weMissing: "未检测到 Wallpaper Engine",
			weRunning: "Wallpaper Engine 运行中",
			weNotRunning: "Wallpaper Engine 未运行",
			weCurrent: "当前：",
			weRefresh: "刷新壁纸库",
			weLoading: "读取中…",
			weStore: "瓦特加速器（微软商店）",
			weSearch: "搜索壁纸…",
			weFilter_all: "全部",
			weFilter_video: "视频",
			weFilter_scene: "场景",
			weFilter_web: "网页",
			weType_video: "视频",
			weType_scene: "场景",
			weType_web: "网页",
			weType_other: "其他",
			weType_app: "应用",
			weGold: "Wallpaper Engine 金标",
			weEmpty: "没有符合筛选条件的壁纸。",
			weApplied: "已应用为该玻璃背景。",
			weApply: "应用为玻璃背景",
			weInUse: "使用中",
			weScenePlay: "用 WebWallGL 播放",
			weSwitching: "正在切换…",
			weSwitched: "已让 Wallpaper Engine 切换壁纸，玻璃跟随实时桌面。",
			weSwitchFailed: "切换失败：",
			weOpenInWe: "在 WE 中切换",
			weScenePlayHint: "场景由 Wallpaper Engine 播放；这里会命令 WE 切换，玻璃跟随实时桌面，不再用静图冒充。",
			weSceneEngineHint: "场景由内置 WebWallGL 引擎实时渲染（精简子集：图像、文本、粒子、常用着色器与效果；模型、骨骼和完整 SceneScript 语义不支持）。",
			wePreviewOnly: "场景/网页壁纸没有可读的画面，这里显示它的预览图；不会改动你桌面上的壁纸。",
			wePreviewNone: "这一项没有预览图，也没有可直接读取的视频文件。",
			weSceneUnsupported: "场景未能由内置引擎载入，已显示静态预览（不会降级为桌面捕获）。",
			weScenePartial: "正在用精简引擎播放；部分图层或效果不受支持，详情见控制台。",
			weSceneScripts: "允许场景脚本",
			weSceneScriptsHint: "脚本在页面环境中运行，不是安全沙箱；只对信任的场景开启。",
			weSceneFlag: "WE 场景",
			weWebOpening: "正在准备网页壁纸沙箱…",
			weWebApplied: "网页壁纸已在沙箱里渲染，玻璃效果覆盖在它上面。",
			weWebFailed: "网页壁纸打不开：这一项没有可用的 index.html，已回退。",
			weGlassGroup: "玻璃外观",
			modesGroup: "外观模式（四象）",
			modesIndependentHint: "每个模式各自保存参数：切到浅色调的数值不会影响深色。",
			modeResetColor: "恢复默认色",
			modeSampledColor: "当前主色",
			modeResample: "重新取色",
			modesHint: "让玻璃颜色跟随壁纸或手动指定；只覆盖玻璃面板底色，不改 DSH 自身主题设置。",
			mode_auto: "跟随主题",
			mode_light: "浅色",
			mode_dark: "深色",
			mode_custom: "自定义颜色",
			mode_intelligent: "智能取色",
			modeHint_auto: "玻璃底色跟随 DSH 深浅主题（当前行为）。",
			modeHint_light: "始终使用浅色玻璃。",
			modeHint_dark: "始终使用深色玻璃。",
			modeHint_custom: "从下方颜色生成整套玻璃底色。",
			modeHint_intelligent: "从当前壁纸主色生成玻璃底色。",
			modeCustomColor: "玻璃主色",
			modeAutoInvert: "始终使用深色玻璃",
			modeAutoInvertHint: "壁纸再亮也保持深色玻璃：深色底、浅色字、深色卡片。霜层只按文字是否清楚自动加厚，不会为了变亮把卡片刷成白底。关闭则跟随 DSH 主题。",
			browserRoots: "磁盘",
			browserUp: "上一级",
			browserEmpty: "这里没有可用的媒体文件。",
			audioGroup: "声音（声临其境）",
			audioHint: "给玻璃背后配音：可以用 Wallpaper Engine 自带的声音（由它自己播放），也可以在这里放本地音乐播放列表，并让玻璃随节拍律动。",
			audioEnable: "播放本地音频",
			audioPlaylist: "播放列表",
			audioPlaylistHint: "支持 mp3 / flac / wav / ogg / m4a / aac / opus；按顺序循环播放。",
			audioAdd: "添加音频",
			audioEmpty: "还没有音频文件。",
			audioRate: "播放倍速",
			audioVolume: "音量",
			audioReactive: "音频律动",
			audioReactiveHint: "把音频能量传给 Shader，让液面随节拍起伏（低音更明显）。",
			audioSystem: "系统音频",
			audioSystemHint: "捕获本机正在播放的声音用于律动（需要浏览器授权共享），不会二次播放。",
			audioSystemOn: "开启系统音频",
			audioSystemOff: "关闭系统音频",
			audioTest: "试听",
			audioBlocked: "浏览器拦截了自动播放，点「试听」开始播放。",
			audioSystemDenied: "已取消系统音频授权。",
			audioFailed: "音频加载失败。",
			elysiaLabel_scrim: "遮罩",
			elysiaLabel_border: "边框",
			elysiaLabel_blur: "玻璃模糊",
			elysiaLabel_wallpaperBlur: "壁纸模糊",
			elysiaLabel_backgroundBrightness: "亮度",
			elysiaLabel_backgroundContrast: "对比度",
			elysiaLabel_backgroundSaturate: "饱和度",
			elysiaLabel_wallpaperOpacity: "壁纸不透明度",
			elysiaLabel_objectFit: "填充方式",
			elysiaLabel_flip: "翻转",
			elysiaLabel_contentRatingFilter: "内容分级",
			elysiaLabel_typeFilter: "类型筛选",
			elysiaLabel_playbackRate: "播放速度",
			elysiaLabel_videoVolume: "音量",
			elysiaLabel_videoAudioEnabled: "视频声音",
			elysiaLabel_fpsCap: "帧率上限",
			elysiaLabel_sceneLive: "场景动态",
			elysiaLabel_sceneLiveFps: "场景帧率",
			elysiaLabel_liveBootDelay: "启动延迟",
			elysiaLabel_audioSource: "音频来源",
			elysiaLabel_adapterTarget: "适配目标",
			elysiaLabel_mediaIntegration: "媒体集成",
			elysiaLabel_mediaLyricsOnline: "在线歌词",
			elysiaLabel_pauseOnHidden: "隐藏时暂停",
			elysiaLabel_pauseOnBlur: "失焦暂停",
			elysiaLabel_pauseOnBattery: "电池暂停",
			elysiaLabel_glassAlpha: "玻璃透明度",
			elysiaLabel_glassColor: "玻璃颜色",
			elysiaLabel_accent: "强调色",
			elysiaLabel_themeFollow: "跟随主题",
			elysiaLabel_glassWindow: "窗口玻璃",
			elysiaLabel_edgeCompat: "边缘兼容",
			elysiaLabel_sidebarGlass: "侧栏玻璃",
			elysiaLabel_sidebarBlur: "侧栏模糊",
			elysiaLabel_sidebarAlpha: "侧栏透明度",
			elysiaLabel_sidebarContentAlpha: "侧栏内容透明度",
			elysiaLabel_leftSidebarGlass: "左侧栏玻璃",
			elysiaLabel_sidebarColor: "侧栏颜色",
			elysiaLabel_sidebarContentColor: "侧栏内容颜色",
			elysiaLabel_caretColor: "光标颜色",
			elysiaLabel_rotationEnabled: "自动轮换",
			elysiaLabel_rotationGroupId: "轮换分组",
			elysiaLabel_rotationGroups: "轮换组",
			elysiaLabel_hiddenIds: "隐藏壁纸",
			elysiaLabel_userProps: "用户属性",
			elysiaLabel_pickerLayout: "选择器布局",
			elysiaLabel_switchTransition: "切换过渡",
			elysiaLabel_switchTransitionDir: "过渡方向",
			elysiaLabel_switchTransitionSpeed: "过渡速度",
			elysiaLabel_rotationSeeded: "轮换种子",
			elysiaLabel_sceneLiveFailures: "场景失败记录",
			elysiaLabel_fontCustom: "自定义字体",
			elysiaLabel_ropeShown: "挂绳显示",
			elysiaLabel_ropeForm: "挂绳形态",
			elysiaLabel_ropeScale: "挂绳大小",
			elysiaLabel_noticeSeen: "已读提示",
			crashTitle: "主题引擎：界面渲染出错",
			crashHint: "请把上面这段错误文字发给项目经理，我会按堆栈修复。",
			weNoWallpaper: "在系统设置里设置桌面壁纸后，回到这里刷新。",
			audioErrNoWebAudio: "当前环境不支持 Web Audio。",
			audioErrSystemUnsupported: "当前环境不支持系统音频采集。",
			audioErrNoTrack: "没有捕获到音频轨道，请勾选「分享系统音频」。",
			islandPerfCores: "每核",
			islandPerfCoresEmpty: "暂无每核数据（需要 LHM 硬件采样）",
			puCanvasHint: "点选已有画板或新建画板；绘制在独立窗口中打开，窗口大小为 DSH 的一半。",
			puCanvasOpen: "打开画板",
			puCanvasBlank: "空白",
			puCanvasExport: "另存为",
			puCanvasDelete: "删除",
			puCanvasNone: "还没有画板",
			puCanvasNew: "新建画板",
			puCanvasImport: "本地打开",
			puCanvasExported: "已另存为",
			marketDevTitle: "开发者工具 · 插件上传",
			marketDevChip: "非插件",
			marketDevSwitch: "启用",
			marketDevHint: "复制下面这段提示词发给 AI，即可让 AI 帮你编写/生成灵动岛插件配置，再按导出/导入格式导入。",
			marketDevPrompt: "给 AI 的提示词",
			marketDevCopy: "复制提示词",
			marketDevCopied: "已复制 ✓",
			islandMaterialGlass: "毛玻璃",
			islandMaterialCustom: "自定义壁纸",
			islandMaterialCustomColor: "自定义背景颜色",
			islandMaterialCustomColorHint: "自定义背景算法会从该颜色派生出流光/极光背景。",
			islandBgImage: "自定义壁纸",
			islandBgImageHint: "选一张图片或动态壁纸（GIF / 动态 WebP / MP4 / WebM）作为灵动岛背景；软件内与桌面岛共用，按等比缩放与裁切中心绘制。",
			islandBgVideo: "动态视频",
			islandBgChoose: "选择图片…",
			islandBgReplace: "更换图片…",
			islandBgClear: "清除",
			islandBgUploading: "上传中…",
			islandBgInvalid: "无法读取这张图片（支持 PNG / JPG / WebP / GIF / BMP）",
			islandBgTooLarge: "图片太大（上限 40 MB）",
			islandBgFit: "缩放方式",
			islandBgFitHint: "填充裁切铺满整块岛；完整适应保留整张图，四周透出玻璃底色。",
			islandBgFitCover: "填充裁切",
			islandBgFitContain: "完整适应",
			islandBgDim: "背景压暗",
			islandBgZoom: "裁切缩放",
			islandBgCrop: "裁切位置",
			islandBgCropHint: "窗口尺寸变化时围绕裁切中心多露或少露；可拖拽调整保留区域。",
			islandBgCropOpen: "调整保留区域…",
			islandBgCropTitle: "调整壁纸保留区域",
			islandBgCropHelp: "拖动移动保留区 · 滚轮缩放 · 实线收起 / 虚线展开",
			islandBgCropReset: "重置",
			islandBgCropCancel: "取消",
			islandBgCropApply: "确定"
		};
		const en = {
			section: "Theme Engine",
			title: "Theme Engine",
			look: "Appearance",
			renderGroup: "Rendering & status",
			intro: "One plugin, three background modules: built-in Liquid Glass, Wallpaper Engine and elysia395 compatibility. Pick exactly one; Dynamic Island is independent.",
			enable: "Enable Theme Engine",
			weTabInstalled: "Installed",
			weTabDiscover: "Discover",
			weTabWorkshop: "Workshop",
			weTabDisabled: "Only installed wallpapers are shown here",
			weFilterResults: "Filtered",
			weProps: "Properties",
			wePropColor: "Color theme",
			wePropColorAuto: "Follow wallpaper",
			wePropVolume: "Volume",
			wePropSpeed: "Playback speed",
			wePropAlign: "Alignment",
			wePropOffset: "Position",
			wePropFlip: "Flip",
			wePropFilter: "Image filter",
			wePropColorOptions: "Show color options",
			wePresets: "Your presets",
			wePresetLoad: "Load",
			wePresetSave: "Save",
			wePresetSaved: "Preset saved locally.",
			wePresetLoaded: "Local preset loaded.",
			weApplyAll: "Apply to all wallpapers",
			weShare: "Share JSON",
			weShareDone: "Share JSON generated (UI demo).",
			weSelectHint: "Pick a wallpaper on the left to see its properties here.",
			wePlaylist: "Playlist",
			wePlaylistHint: "The playlist is handled by Wallpaper Engine.",
			weRead: "Read",
			weReadHint: "Reading is handled by Wallpaper Engine.",
			weSave: "Save",
			weConfig: "Config",
			weConfigHint: "Open Wallpaper Engine for the full configuration.",
			weAdd: "Add wallpaper",
			weEditor: "Open wallpaper editor",
			weConfirm: "Confirm",
			weCancel: "Cancel",
			weAlignCover: "Cover",
			weAlignContain: "Contain",
			weAlignStretch: "Stretch",
			weAlignCenter: "Center",
			weFilterNone: "None",
			weFilterMono: "Monochrome",
			weFilterWarm: "Warm",
			moduleTitle: "Background module",
			moduleHint: "Liquid Glass, Wallpaper Engine and elysia395 compatibility are mutually exclusive: pick one. Dynamic Island is independent and can run alongside any module.",
			moduleGlass: "Liquid Glass background",
			moduleGlassHint: "Built-in renderer: live desktop capture + 13-tap Gaussian glass",
			moduleWallpaper: "Wallpaper Engine",
			moduleWallpaperHint: "Reads the Wallpaper Engine library and plays it live",
			moduleElysia: "elysia395 engine compatibility",
			moduleElysiaHint: "Its own settings panel, embedded — edits here are its edits.",
			elysiaPanelLoading: "Loading elysia395's settings panel…",
			elysiaPanelMissing: "elysia395's settings panel is not registered. Make sure the plugin is enabled, then refresh.",
			elysiaPanelError: "Could not read the panel: ",
			elysiaProfile: "Profile:",
			elysiaRestart: "The plugin is installed; its wallpaper layer only loads after DSH restarts. With both on, each paints its own layer.",
			elysiaMissing: "No wallpaper engine plugin found in the profile dependencies or node_modules.",
			elysiaSettings: "Settings",
			elysiaReadonly: "This only reads elysia395's current settings; nothing is written back. Edit them in its own settings panel.",
			elysiaConfig: "Config file",
			elysiaWallpaper: "Current wallpaper",
			elysiaItems: "Settings",
			elysiaUpdated: "Last modified",
			elysiaRefresh: "Refresh",
			elysiaOn: "On",
			elysiaOff: "Off",
			elysiaNoConfig: "The plugin is installed but has no readable config file yet; one will appear after it saves its settings once.",
			elysiaReadError: "Could not read the config file: ",
			elysiaLegacy: "This is the older config layout; values are shown as they are.",
			elysiaGroupLook: "Picture",
			elysiaGroupPlayback: "Playback",
			elysiaGroupGlass: "Glass & theme",
			elysiaGroupLibrary: "Library",
			elysiaGroupOther: "Other",
			moduleIsland: "Dynamic Island",
			moduleIslandHint: "Independent module, runs with any other module",
			wallpaperGlassHint: "Blur, saturation, tint, frost, dim and flow belong to the glass layer. Wallpaper Engine and Liquid Glass share the same layer, so they are tuned under \"Liquid Glass\".",
			wallpaperGlassJump: "Tune glass appearance",
			appearanceSharedHint: "Appearance is stored per module: these knobs edit the current module's own copy, so switching modules never inherits the other look.",
			moduleWeGlass: "Enable liquid glass",
			moduleWeGlassHint: "Turn off to show the raw wallpaper without the liquid glass layer.",
			moduleIslandNote: "The island is a projection over the Harness; the host owns state and approval bridging, this layer only presents and interacts.",
			islandTitle: "Dynamic Island",
			islandIdle: "Idle",
			islandIdleHint: "All sessions idle",
			islandRunning: "Running",
			islandAwaiting: "Pending",
			islandCurrent: "Current",
			islandUnread: "Unread",
			islandSubagents: "Subagents",
			islandSessions: "Sessions",
			islandRuntime: "Runtime",
			islandCards: "Card layout",
			islandCardsAll: "All",
			islandCardsScroll: "Scroll",
			islandCardsGroup: "Grouped",
			islandDeckUsed: "Used",
			islandDeckLeft: "Left",
			islandDeckInput: "Input",
			islandDeckOutput: "Output",
			islandDeckCacheMiss: "Cache miss",
			islandDeckPrev: "Prev step",
			islandDeckNow: "This step",
			islandDeckNoApproval: "No approval this turn",
			islandDeckScroll: "Scroll to switch",
			islandPeak: "Peak",
			islandOffPeak: "Off-peak",
			islandPeakHint: "Beijing time: weekdays 00:30–08:30 and weekends are off-peak, everything else is peak; the timer counts down to the next switch.",
			islandApiBalance: "API balance",
			islandApiBalanceHint: "No balance source configured; shows —",
			islandDiffTitle: "Change details",
			islandDiffAdded: "Added",
			islandDiffRemoved: "Removed",
			islandDiffEmpty: "No changes to show",
			islandDeckTotal: "Total",
			islandPhaseRun: "Running command",
			islandPhaseEdit: "Editing file",
			islandPhaseRead: "Viewing file",
			islandPhaseWait: "Waiting",
			islandPhaseBrowse: "Web search",
			islandPhaseApproval: "Awaiting approval",
			islandPhaseDone: "Generated",
			islandPhaseIdle: "Idle",
			islandLinkWeb: "DeepSeek Web",
			islandLinkPlatform: "Open Platform",
			islandLinkPlugins: "Plugins",
			islandLinkTheme: "Theme Engine",
			islandLinkFull: "Full edition",
			islandCalendar: "Calendar",
			islandCalendarToday: "Today",
			islandWeather: "Weather",
			islandWeatherForecast: "7-day forecast",
			islandWeatherLoading: "Loading weather…",
			islandWeatherEmpty: "No weather data",
			islandFeels: "Feels like",
			islandHumidity: "Humidity",
			islandWind: "Wind",
			islandWeatherCalendar: "Weather and calendar",
			islandWeatherCity: "City",
			islandWeatherCityHint: "City used for weather; leave empty to use network location",
			islandToolRead: "Read",
			islandToolEdit: "Edit",
			islandToolWrite: "Write",
			islandToolRun: "Run",
			islandToolSearch: "Search",
			islandToolBrowse: "Browse",
			islandToolDelegate: "Delegate",
			islandToolOther: "Action",
			islandTurn: "Turn",
			islandStatusIdle: "Idle",
			islandStatusThinking: "Thinking",
			islandStatusToolRunning: "Running tool",
			islandStatusApproval: "Awaiting approval",
			islandStatusInput: "Awaiting answer",
			islandStatusCompleted: "Completed",
			islandStatusFailed: "Failed",
			islandStatusCancelled: "Cancelled",
			islandApprovalTitle: "Approval needed",
			islandApprovalOperation: "Operation",
			islandApprovalNoDetail: "The main window supplied no argument detail; read the reason above.",
			islandApprovalTruncated: "Content truncated",
			islandApprovalCommand: "Command",
			islandApprovalPath: "File",
			islandApprovalUrl: "URL",
			islandApprovalQuery: "Query",
			islandApprovalCode: "Code",
			islandApprovalArguments: "Arguments",
			islandOpenSession: "Open session",
			islandApprove: "Allow once",
			islandReject: "Reject",
			islandQuestionTitle: "Your answer is needed",
			islandSubmitAnswer: "Submit answer",
			islandNoAnswer: "Pick an option or type an answer",
			islandCustomAnswer: "Custom answer…",
			islandAwaitingMain: "Handle this in the main window",
			islandActionAbove: "Pending actions are above",
			islandUsage: "Usage",
			islandToday: "Today",
			island7d: "7 days",
			island30d: "30 days",
			islandCacheHit: "Cache hit",
			islandTools: "Tools",
			islandCost: "Est. cost",
			islandCostUnknown: "No price table",
			islandContext: "Context",
			islandUsageNote: "Cost appears only after a price table is configured; tokens come from host usage records and split by local day.",
			islandSystem: "System",
			islandDisabled: "Disabled",
			islandUnavailable: "Unavailable",
			islandCPU: "CPU",
			islandMemory: "Memory",
			islandProcess: "Process",
			islandGPU: "GPU",
			islandTemp: "Temp",
			islandCapabilities: "Capabilities & plugins",
			islandRefresh: "Refresh",
			islandNative: "Native sub-plugins",
			islandPlugins: "Loaded plugins",
			islandNoPlugins: "No plugin inventory available",
			islandCapNote: "Other projections should build entries from this data, never hardcode plugin UI.",
			islandFocus: "Focus timer",
			islandFocusHint: "Counts only passive time while the window is visible and focused; typing and generation do not pause it.",
			islandFocusEnabled: "Enable focus reminders",
			islandFocusEnabledHint: "Remind you to leave the screen when the threshold is reached; the rest of the island still works when off.",
			islandFocusIdle: "Passive threshold",
			islandFocusIdleHint: "How long to stay before the reminder.",
			islandFocusRepeat: "Auto repeat",
			islandFocusRepeatHint: "Restart a round automatically after an unhandled reminder; 0 turns it off.",
			islandFocusRepeatOff: "Off",
			islandFocusStrict: "Strict mode",
			islandFocusStrictHint: "At threshold, cover the screen and leave only skip-round and exit-strict.",
			islandFocusMinutes: "{n} min",
			islandFocusReminder: "Time to rest",
			islandFocusReminderBody: "You have stayed passively in this session window for {n} minutes.",
			islandFocusContinue: "Continue this round",
			islandFocusSkip: "Skip",
			islandFocusSkipWarn: "This time still counts as consumed. Skip anyway?",
			islandFocusConfirmSkip: "Confirm skip",
			islandFocusCancel: "Cancel",
			islandFocusRestart: "Restart timer",
			islandFocusRemaining: "Remaining",
			islandFocusRounds: "Reminders",
			islandFocusStrictOn: "Strict mode is on",
			islandFocusStrictTitle: "Step away from the screen",
			islandFocusStrictBody: "You have stayed passively for {n} minutes. Come back after the open sessions are handled.",
			islandFocusSkipStrict: "Skip round (restart 5 min)",
			islandFocusExitStrict: "Exit strict mode",
			islandFocusStrictFoot: "Strict mode has no auto repeat; only skip-round or exit-strict.",
			islandMaterial: "Dynamic island material",
			islandMaterialHint: "The island owns its glass parameters independently of the background module: liquid samples the liquid wallpaper, frost is the island's built-in frosted pane, and switching wallpapers never overwrites these values.",
			islandMaterialMode: "Material mode",
			islandMaterialModeHint: "Auto follows the active background module; you can also pin liquid or frost.",
			islandMaterialAuto: "Auto (follow background)",
			islandMaterialLiquid: "Liquid glass",
			islandMaterialFrost: "Built-in frost",
			islandMaterialOpacity: "Glass density",
			islandMaterialBlur: "Backdrop blur",
			islandMaterialSaturation: "Backdrop saturation",
			islandMaterialBrightness: "Backdrop brightness",
			islandMaterialHighlight: "Specular strength",
			islandMaterialGrain: "Frost grain",
			islandLayout: "Position, size and motion",
			islandLayoutHint: "Where the capsule anchors, its overall visual scale and its motion budget.",
			islandTheme: "Appearance theme",
			islandThemeHint: "Light or dark surface; Auto follows the DSH app theme.",
			islandThemeAuto: "Follow DSH",
			islandThemeLight: "Light",
			islandThemeDark: "Dark",
			marketJump: "Island Plugin Market",
			marketJumpGo: "Open",
			marketJumpHint: "Optional plugins: Pomodoro, Performance Monitor, Audio Monitor, Daily Check-in and more — nothing installed by default.",
			islandPerf: "Performance Monitor",
			islandPerfLoad: "Load",
			marketStatusReady: "Available",
			islandPerfCore: "Cores",
			islandPerfAvg: "core avg",
			islandPerfIGpu: "iGPU",
			islandPerfNetwork: "Network",
			islandPerfDisk: "Disk",
			islandPerfRead: "R",
			islandPerfWrite: "W",
			islandPerfOnboard: "onboard",
			islandPerfDetail: "Details",
			islandPerfSimple: "Simple",
			puStart: "Start",
			puPause: "Pause",
			puReset: "Reset",
			puClear: "Clear",
			puSave: "Save",
			puSend: "Send",
			puRestart: "Restart",
			puSignIn: "Check in",
			puSigned: "Checked in",
			puImport: "Import",
			puExport: "Export",
			puShot: "Capture screen",
			puAdmin: "Admin rights",
			puYes: "Yes",
			puNo: "No",
			puMin: "min",
			puTodayTomato: "Tomatoes today",
			puFocus: "Focus",
			puBreak: "Break",
			puLuck: "Today's luck",
			puStreak: "Streak",
			puDo: "Do",
			puDont: "Avoid",
			puNoMedia: "Nothing playing",
			puAudioPlaying: "Playing",
			puAudioPaused: "Paused",
			puMinesweeper: "Minesweeper",
			puMemory: "Memory",
			puIdiom: "Idiom chain",
			puMoves: "Moves",
			puWin: "You win!",
			puLose: "Boom!",
			puIdiomBad: "Doesn't chain — try another",
			puIdiomHint: "Type an idiom starting with the last character…",
			puNoNotice: "No notifications",
			puThickness: "Size",
			puSeeSaved: "Saved to",
			puFailed: "Failed",
			puUploadHint: "Export, or paste a config and import",
			puCopied: "Copied to clipboard",
			puImported: "Imported",
			puImportBad: "Invalid config",
			puElevateHint: "Separate topmost floating window above the desktop; drag to move.",
			puSent: "Sent",
			puUseHint: "Sends text to the focused window after 3 seconds",
			puDesktopStart: "Show on desktop",
			puDesktopStop: "Close desktop island",
			puDesktopRunning: "Running",
			puDesktopStopped: "Hidden",
			puFortuneGreat: "Great luck",
			puFortuneGood: "Good luck",
			puFortuneSmall: "Fair luck",
			puFortuneMinor: "Minor luck",
			puFortuneBad: "Bad luck",
			puActCode: "Write code",
			puActSleep: "Sleep early",
			puActMilkTea: "Milk tea",
			puActSlack: "Take it easy",
			puActMeeting: "Meetings",
			puActSport: "Exercise",
			puActTidy: "Tidy desktop",
			puActFeast: "A nice meal",
			islandPosition: "Position",
			islandPositionHint: "Screen anchor for the capsule and its expanded panel.",
			islandPositionCenter: "Centre",
			islandPositionLeft: "Left",
			islandPositionRight: "Right",
			islandSize: "Size",
			islandAnim: "Motion",
			islandAnimHint: "Full keeps every animation; reduced snaps with short transitions; off removes all motion.",
			islandAnimFull: "Full",
			islandAnimReduced: "Reduced",
			islandAnimOff: "Off",
			islandHost: "Host",
			islandConfigNote: "Config: ~/.dsh/dsh-island-config.json",
			islandOffline: "Disconnected",
			islandConnecting: "Connecting",
			islandCollapse: "Collapse",
			islandNoSessions: "No active sessions",
			islandCompleted: "Completed",
			modulePlugin: "Plugin manager",
			modulePluginHint: "Version, updates and runtime status for this plugin.",
			pluginHint: "Module choice, update checks and wallpaper status live here.",
			moduleMarket: "Island Plugin Market",
			marketHint: "Optional plugins from the concept sketches: nothing is installed or running until you enable it.",
			marketSearch: "Search plugins…",
			marketCatAll: "All",
			marketCatIsland: "Island",
			marketCatTool: "Tools",
			marketCatFun: "Fun",
			marketCatIntegrate: "Integrations",
			marketStatusPlanned: "Planned",
			marketComingSoon: "Coming soon",
			marketEmpty: "No matching plugins",
			marketCount: "{n} optional plugins",
			marketPomodoro: "Pomodoro",
			marketPomodoroDesc: "Focus timer on the island: intervals and today's pomodoro count.",
			marketPerf: "Performance Monitor",
			marketPerfDesc: "CPU / GPU / memory / network / disk, collapsed into one line on the island.",
			marketAudio: "Audio Monitor",
			marketAudioDesc: "Now-playing media, progress and volume from popular players.",
			marketCheckin: "Daily Check-in",
			marketCheckinDesc: "A daily fortune draw with luck, do's and don'ts, and your streak.",
			marketMindmap: "Mind Map",
			marketMindmapDesc: "Type /mind in a conversation and the island pops up a mind map.",
			marketNotify: "System Notifications",
			marketNotifyDesc: "Collects alerts from Windows, QQ, WeChat, DingTalk and Feishu.",
			marketAi: "AI Access",
			marketAiDesc: "A local-model chat window on the desktop, with screenshot and region capture.",
			marketDownload: "Multi-thread Downloader",
			marketDownloadDesc: "Paste a link to download in threads; progress and speed on the island.",
			marketCanvas: "Canvas",
			marketCanvasDesc: "Sketch and draft on the island with auto-straightening and color picking.",
			marketFun: "Arcade",
			marketFunDesc: "Minesweeper, memory match and idiom chain while you wait for a reply.",
			marketUpload: "Plugin Upload",
			marketUploadDesc: "Upload and share Dynamic Island plugins you wrote yourself.",
			marketElevate: "Elevate to System",
			marketElevateDesc: "Shows the island as a system-level always-on-top overlay directly on the desktop (independent of the DSH window).",
			marketSeeDesktop: "dsh-see-desktop",
			marketSeeDesktopDesc: "Let DSH see your desktop: screenshots and screen recording.",
			marketUseComputer: "dsh-use-computer",
			marketUseComputerDesc: "Let DSH drive your mouse and keyboard.",
			moduleLocked: "Install the elysia395 wallpaper engine to unlock the compatibility option.",
			wallpaper: "Sync desktop wallpaper",
			wallpaperHint: "Captures the live desktop (Wallpaper Engine included); when another app sits behind this window, the occluded part of that app is composited in too.",
			blur: "Background blur",
			saturation: "Background saturation",
			tint: "Glass tint",
			veil: "Frost density",
			veilHint: "Lower is clearer (bare glass), higher is more frosted; raise it a little when text is hard to read over a bright wallpaper.",
			dim: "Wallpaper dim",
			flow: "Liquid flow",
			flowHint: "Strength of the refraction, dispersion and moving highlights.",
			sourceLabel: "Background source",
			sourceHint: "Real desktop maps the desktop 1:1 in screen space (icons included); Wallpaper only takes the icon-free wallpaper picture.",
			sourceDesktop: "Real desktop (icons)",
			sourceWallpaper: "Wallpaper only (no icons)",
			refreshNow: "Refresh now",
			reset: "Reset",
			status: "Wallpaper status",
			ready: "Synced",
			missing: "No wallpaper found",
			error: "Read failed",
			off: "Disabled",
			unknown: "—",
			version: "Version",
			moveHint: "Move the pointer over the window to see the glass highlights follow.",
			perf: "Performance guard",
			fps: "Max frame rate",
			fpsHint: "30 is the safe choice on integrated GPUs; use unlimited only on a discrete desktop GPU.",
			autoScale: "Dynamic resolution",
			renderMode: "Renderer",
			renderModeHint: "WebGL is the most compatible; WebGPU needs GPU/browser support. Both run their Gaussian blur in the shader.",
			upscaler: "Resolution upscaler",
			upscalerHint: "Render at a lower internal resolution, then upscale spatially or temporally. FSR1 uses 12-tap EASU + RCAS; 65% is the safe 4K choice. Exclusive with SSAA.",
			upscaleOff: "Off (native)",
			upscaleBilinear: "Bilinear",
			upscaleBicubic: "Bicubic",
			upscaleLanczos: "Lanczos",
			upscaleFsr1: "FSR1 (EASU 12-tap + RCAS)",
			upscaleTaau: "TAA-style (temporal)",
			upscaleChecker: "Checkerboard blend",
			upscaleNeural: "Neural-style sharpen",
			upscaleScale: "Internal resolution",
			upscaleScaleHint: "50% is cheapest, 100% is sharpest; active only with an upscaler.",
			msaa: "抗锯齿（SSAA）",
			msaaHint: "WebGL1 has no hardware MSAA; this uses SSAA: render at 2x2/4x4, then box-resolve. Exclusive with upscaling; 4x4 is capped by the 16MP budget.",
			msaaOff: "Off",
			msaa2: "2x2 SSAA",
			msaa4: "4x4 SSAA (16MP cap)",
			msaa4Warn: "Under the 16MP budget, 1080p 4x4 resolves at about 2.8x (2x2 branch); 4K at about 1.4x (single tap). iGPUs may still stall.",
			upscaleGroup: "Upscaling & anti-aliasing",
			upscaleGroupHint: "A built-in post pipeline: render low, upscale spatially or temporally. FSR1 (12-tap EASU + RCAS), TAA-style, checkerboard blending and an edge-sharpen fallback. Upscaling and SSAA are mutually exclusive.",
			upscaleBadge: "Theme pipeline",
			upscaleSceneNative: "This is a WE scene wallpaper: the scene is already rasterized on its own stage, capped at a 1600×900 pixel budget. Theme composition stays at native output and adds no second upscale or SSAA pass; the controls above apply again for image or video wallpapers.",


			renderWebgl: "WebGL (recommended)",
			renderWebgpu: "WebGPU (experimental)",
			webgpuUnavailable: "WebGPU is unavailable here; switched back to WebGL.",
			autoScaleHint: "Drops the shader resolution when frame times spike, and restores it when smooth again.",
			unlimited: "Unlimited",
			staticMode: "Graphics failure: switched to the static translucent fallback. When the machine cools down, press Retry to restore liquid glass.",
			autoDisabled: "The GPU failed twice, so liquid glass was disabled automatically. Re-enable it after the machine cools down.",
			retry: "Retry",
			noticeClose: "Got it",
			renderer: "Renderer",
			running: "Flowing",
			idleState: "On demand",
			pausedState: "Paused",
			frozen: "Frozen (static)",
			scale: "Resolution",
			frames: "Frames",
			hardware: "GPU",
			hardwareHint: "Read silently at startup (WEBGL_debug_renderer_info) only to pick a performance profile; it never leaves the machine.",
			preset: "Smart preset",
			presetHint: "Picks a performance profile from the detected GPU; switching only touches frame rate, engine and resolution caps, not your wallpaper or look.",
			presetAuto: "Auto (follow GPU)",
			presetIgpu: "Integrated (safe)",
			presetBalanced: "Discrete (balanced)",
			presetBeast: "High-end (unleashed)",
			tier_igpu: "Integrated",
			tier_balanced: "Entry discrete",
			tier_beast: "High-end discrete",
			tier_unknown: "Unknown GPU",
			igpuNotice: "Integrated GPU detected. Performance guard enabled: 30 fps, dynamic resolution.",
			balancedNotice: "Discrete GPU detected. Balanced mode enabled: 60 fps with dynamic resolution.",
			beastNotice: "High-end GPU detected. Unleashed mode enabled: WebGPU with a high frame cap.",
			presetClamped: "That profile exceeds your GPU's safe range, so it was reset to the protective configuration.",
			fpsWarn: "Above 40 fps an integrated GPU only gets hotter, not smoother.",
			behind: "Composite occluded windows",
			behindHint: "When on, apps sitting behind the window are captured into the background too, so the glass shows them (+0.3–0.8 s per capture); off keeps only the desktop.",
			ink: "Text colour",
			inkHint: "Picks black or white text from the background; a manual choice is respected and never rewritten",
			inkHintWeb: "Sampled from the wallpaper preview (page pixels are unreadable)",
			inkAuto: "Auto (by background)",
			inkDark: "Dark text",
			inkLight: "Light text",
			updateGroup: "Updates & downloads",
			updateHint: "Queries npm, GitHub and git for the newest version; Download opens that channel's page.",
			checkUpdate: "Check for updates",
	diagGroup: "Diagnostic log",
	diagHint: "Testing on another computer? Export a log with the versions, the hardware, the wallpaper state and a page snapshot, then send the file back.",
	exportLog: "Export log",
	exporting: "Exporting…",
	copyLog: "Copy log",
	logSaved: "Saved to",
	logCopied: "Copied to the clipboard.",
	logHostOnly: "The page snapshot did not ride along; the log carries the host half only.",
	logHostMissing: "The export route is not loaded yet (restart the desktop app), so the page snapshot was downloaded instead:",
			checking: "Checking…",
			updateCurrent: "Current version",
			updateUpToDate: "Up to date",
			updateAvailable: "Update available",
			updateFailed: "Check failed",
			updateNotPublished: "Not published yet",
			updateTimeout: "Network timeout",
			updateUnreachable: "Unreachable",
			download: "Download",
			updateInstallHint: "Install on another machine: plugin manager → install → dsh-theme-engine.",
			sourceWe: "Wallpaper Engine project",
			sourceFile: "Local file",
			wePick: "Wallpapers",
			weGroup: "Wallpaper centre (Wallpaper Engine)",
			weHint: "Reads the local Steam / Wallpaper Engine library: video wallpapers can back the glass directly; scenes and web wallpapers are played by WE and arrive through the live desktop capture.",
			weNoEngine: "Wallpaper Engine is not installed: the property sheet and local files below still work, the library will not appear.",
			weHintAlign: "Alignment, position, flip and playback speed only affect the glass layer; Wallpaper Engine's own settings are untouched.",
			weAlignPixel: "Pixel (1:1)",
			wePropMute: "Mute",
			wePropMuteHint: "Wallpapers start muted; raise the volume and turn mute off to hear them.",
			wePropAudio: "System audio",
			wePropAudioHint: "Audio-reactive wallpapers need the system mix to move. Enabling sends 128 spectrum bins into the page; if the capture is refused the page falls back to its built-in sweep.",
			weAudioStart: "Enable",
			weAudioStop: "Stop",
			weAudioLive: "Live",
			weAudioDenied: "Refused",
			weAudioAsking: "Asking",
			weAudioIdle: "Off",
			weAudioStale: "Restart DSH",
			wePropReset: "Reset properties",
			weOwnProps: "Wallpaper properties",
			weOwnHint: "These controls come from the wallpaper's own project.json, the same panel Wallpaper Engine shows. Changes apply immediately.",
			weOwnScheme: "Scheme color",
				wePanelShow: "Show the wallpaper's own settings panel",
				wePanelShowHint: "Hidden by default: the drawer the wallpaper draws sits on top of the chat. Turn it on when you need its controls.",
			wePresetName: "Preset name",
			wePresetDelete: "Delete",
			wePresetEmpty: "No presets yet: dial the properties in, name them and save.",
			weShareHint: "Preset JSON lives here: copy it to someone else, or paste theirs and press import.",
			weImport: "Import",
			weJsonBad: "That JSON could not be parsed; check it and try again.",
			weStorePage: "Wallpaper Engine (Steam store)",

			weMissing: "Wallpaper Engine not detected",
			weRunning: "Wallpaper Engine is running",
			weNotRunning: "Wallpaper Engine is not running",
			weCurrent: "Current:",
			weRefresh: "Refresh library",
			weLoading: "Reading…",
			weStore: "Watt accelerator (Microsoft Store)",
			weSearch: "Search wallpapers…",
			weFilter_all: "All",
			weFilter_video: "Video",
			weFilter_scene: "Scene",
			weFilter_web: "Web",
			weType_video: "Video",
			weType_scene: "Scene",
			weType_web: "Web",
			weType_other: "Other",
			weType_app: "App",
			weGold: "Wallpaper Engine badge",
			weEmpty: "No wallpaper matches the current filter.",
			weApplied: "Applied as the glass background.",
			weApply: "Use as glass background",
			weInUse: "In use",
			weScenePlay: "Play with WebWallGL",
			weSwitching: "Switching…",
			weSwitched: "Wallpaper Engine switched; the glass now follows the live desktop.",
			weSwitchFailed: "Switch failed: ",
			weOpenInWe: "Switch in WE",
			weScenePlayHint: "Wallpaper Engine plays the scene; this asks WE to switch, then the glass follows the live desktop instead of pinning a still.",
			weSceneEngineHint: "Rendered live by the built-in WebWallGL engine (lite subset: images, text, particles, common shaders and effects; models, puppets and full SceneScript semantics are not supported).",
			wePreviewOnly: "Scenes and web wallpapers have no frame we can read, so this shows their preview still — nothing on your desktop is touched.",
			wePreviewNone: "This item ships no preview image and no video file we can stream.",
			weSceneUnsupported: "The scene could not be loaded by the built-in engine; showing a static preview instead of falling back to desktop capture.",
			weScenePartial: "Playing with the lite engine; some layers or effects are unsupported. See the console for details.",
			weSceneScripts: "Allow scene scripts",
			weSceneScriptsHint: "Scripts run in the page realm, not a security sandbox. Enable only for scenes you trust.",
			weSceneFlag: "WE SCENE",
			weWebOpening: "Preparing the web wallpaper sandbox…",
			weWebApplied: "The web wallpaper runs in a sandbox; the glass renders above it.",
			weWebFailed: "This web wallpaper could not be opened: no usable index.html. Reverted.",
			weGlassGroup: "Glass look",
			modesGroup: "Appearance modes",
			modesIndependentHint: "Each mode keeps its own values — tweaking Light never changes Dark.",
			modeResetColor: "Reset colour",
			modeSampledColor: "Sampled colour",
			modeResample: "Resample",
			modesHint: "Let the glass follow the wallpaper or pin a colour; this only overrides the glass surfaces, not the DSH theme itself.",
			mode_auto: "Follow theme",
			mode_light: "Light",
			mode_dark: "Dark",
			mode_custom: "Custom colour",
			mode_intelligent: "Smart sampling",
			modeHint_auto: "Glass follows the DSH light/dark theme (current behaviour).",
			modeHint_light: "Always light glass.",
			modeHint_dark: "Always dark glass.",
			modeHint_custom: "Build the glass palette from the colour below.",
			modeHint_intelligent: "Buid the glass palette from the current wallpaper's dominant colour.",
			modeCustomColor: "Glass colour",
			modeAutoInvert: "Always dark glass",
			modeAutoInvertHint: "Keeps the dark glass on a bright wallpaper too — dark plates, light text — and thickens the frost only as far as the text needs to stay legible, instead of painting white cards. Off follows the DSH theme.",
			browserRoots: "Drives",
			browserUp: "Up",
			browserEmpty: "No usable media file here.",
			audioGroup: "Sound",
			audioHint: "Give the glass a voice: Wallpaper Engine can play its own audio, or add a local playlist here and let the liquid react to the beat.",
			audioEnable: "Play local audio",
			audioPlaylist: "Playlist",
			audioPlaylistHint: "mp3 / flac / wav / ogg / m4a / aac / opus, played in order and looped.",
			audioAdd: "Add audio",
			audioEmpty: "No audio file yet.",
			audioRate: "Playback rate",
			audioVolume: "Volume",
			audioReactive: "Audio reactive",
			audioReactiveHint: "Feeds audio energy to the shader so the liquid pulses with the beat (bass is stronger).",
			audioSystem: "System audio",
			audioSystemHint: "Captures what the machine is playing for the reactive effect (needs browser permission); never played twice.",
			audioSystemOn: "Enable system audio",
			audioSystemOff: "Disable system audio",
			audioTest: "Preview",
			audioBlocked: "The browser blocked autoplay; press Preview to start.",
			audioSystemDenied: "System audio permission was cancelled.",
			audioFailed: "Audio failed to load.",
			elysiaLabel_scrim: "Scrim",
			elysiaLabel_border: "Border",
			elysiaLabel_blur: "Glass blur",
			elysiaLabel_wallpaperBlur: "Wallpaper blur",
			elysiaLabel_backgroundBrightness: "Brightness",
			elysiaLabel_backgroundContrast: "Contrast",
			elysiaLabel_backgroundSaturate: "Saturation",
			elysiaLabel_wallpaperOpacity: "Wallpaper opacity",
			elysiaLabel_objectFit: "Object fit",
			elysiaLabel_flip: "Flip",
			elysiaLabel_contentRatingFilter: "Content rating",
			elysiaLabel_typeFilter: "Type filter",
			elysiaLabel_playbackRate: "Playback rate",
			elysiaLabel_videoVolume: "Volume",
			elysiaLabel_videoAudioEnabled: "Video audio",
			elysiaLabel_fpsCap: "FPS cap",
			elysiaLabel_sceneLive: "Live scene",
			elysiaLabel_sceneLiveFps: "Scene FPS",
			elysiaLabel_liveBootDelay: "Boot delay",
			elysiaLabel_audioSource: "Audio source",
			elysiaLabel_adapterTarget: "Adapter target",
			elysiaLabel_mediaIntegration: "Media integration",
			elysiaLabel_mediaLyricsOnline: "Online lyrics",
			elysiaLabel_pauseOnHidden: "Pause when hidden",
			elysiaLabel_pauseOnBlur: "Pause on blur",
			elysiaLabel_pauseOnBattery: "Pause on battery",
			elysiaLabel_glassAlpha: "Glass opacity",
			elysiaLabel_glassColor: "Glass colour",
			elysiaLabel_accent: "Accent",
			elysiaLabel_themeFollow: "Follow theme",
			elysiaLabel_glassWindow: "Window glass",
			elysiaLabel_edgeCompat: "Edge compatibility",
			elysiaLabel_sidebarGlass: "Sidebar glass",
			elysiaLabel_sidebarBlur: "Sidebar blur",
			elysiaLabel_sidebarAlpha: "Sidebar opacity",
			elysiaLabel_sidebarContentAlpha: "Sidebar content opacity",
			elysiaLabel_leftSidebarGlass: "Left sidebar glass",
			elysiaLabel_sidebarColor: "Sidebar colour",
			elysiaLabel_sidebarContentColor: "Sidebar content colour",
			elysiaLabel_caretColor: "Caret colour",
			elysiaLabel_rotationEnabled: "Auto rotate",
			elysiaLabel_rotationGroupId: "Rotation group",
			elysiaLabel_rotationGroups: "Rotation groups",
			elysiaLabel_hiddenIds: "Hidden wallpapers",
			elysiaLabel_userProps: "User properties",
			elysiaLabel_pickerLayout: "Picker layout",
			elysiaLabel_switchTransition: "Switch transition",
			elysiaLabel_switchTransitionDir: "Transition direction",
			elysiaLabel_switchTransitionSpeed: "Transition speed",
			elysiaLabel_rotationSeeded: "Rotation seed",
			elysiaLabel_sceneLiveFailures: "Scene failures",
			elysiaLabel_fontCustom: "Custom font",
			elysiaLabel_ropeShown: "Rope shown",
			elysiaLabel_ropeForm: "Rope form",
			elysiaLabel_ropeScale: "Rope scale",
			elysiaLabel_noticeSeen: "Notice seen",
			crashTitle: "Theme Engine: the interface failed to render",
			crashHint: "Send the error text above to the maintainer so I can fix it from the stack trace.",
			weNoWallpaper: "Set a desktop wallpaper in the system settings, then come back and refresh.",
			audioErrNoWebAudio: "Web Audio is not supported in this environment.",
			audioErrSystemUnsupported: "System audio capture is not supported in this environment.",
			audioErrNoTrack: "No audio track was captured. Select “Share system audio”.",
			islandPerfCores: "Cores",
			islandPerfCoresEmpty: "No per-core data yet (needs LHM sampling)",
			puCanvasHint: "Pick a saved canvas or create a new one; drawing opens in a separate window sized to half of DSH.",
			puCanvasOpen: "Open canvas",
			puCanvasBlank: "Blank",
			puCanvasExport: "Save as",
			puCanvasDelete: "Delete",
			puCanvasNone: "No canvases yet",
			puCanvasNew: "New canvas",
			puCanvasImport: "Open local",
			puCanvasExported: "Saved as",
			marketDevTitle: "Developer tools · Plugin upload",
			marketDevChip: "Not a plugin",
			marketDevSwitch: "Enable",
			marketDevHint: "Copy the prompt below to your AI to have it write island plugin configs, then import them with the export/import format.",
			marketDevPrompt: "Prompt for AI",
			marketDevCopy: "Copy prompt",
			marketDevCopied: "Copied ✓",
			islandMaterialGlass: "Frosted glass",
			islandMaterialCustom: "Custom wallpaper",
			islandMaterialCustomColor: "Custom background color",
			islandMaterialCustomColorHint: "The custom background algorithm derives an aurora/glow background from this color.",
			islandBgImage: "Custom wallpaper",
			islandBgImageHint: "Pick an image or dynamic wallpaper (GIF / animated WebP / MP4 / WebM) as the island background, shared by the in-app and desktop islands and drawn with proportional cover/contain and a crop anchor.",
			islandBgVideo: "Video",
			islandBgChoose: "Choose image…",
			islandBgReplace: "Replace image…",
			islandBgClear: "Clear",
			islandBgUploading: "Uploading…",
			islandBgInvalid: "Could not read this image (PNG / JPG / WebP / GIF / BMP)",
			islandBgTooLarge: "Image is too large (40 MB max)",
			islandBgFit: "Scale mode",
			islandBgFitHint: "Cover fills the whole island; Contain keeps the full image with glass around it.",
			islandBgFitCover: "Cover",
			islandBgFitContain: "Contain",
			islandBgDim: "Background dim",
			islandBgZoom: "Crop zoom",
			islandBgCrop: "Crop position",
			islandBgCropHint: "The visible area grows or shrinks around the crop anchor as the island resizes; drag to adjust the kept region.",
			islandBgCropOpen: "Adjust kept area…",
			islandBgCropTitle: "Adjust wallpaper kept area",
			islandBgCropHelp: "Drag to move · wheel to zoom · solid collapsed / dashed expanded",
			islandBgCropReset: "Reset",
			islandBgCropCancel: "Cancel",
			islandBgCropApply: "OK"
		};

		function dictFor(lang) {
			const code = String(lang || "").toLowerCase().split(/[-_]/)[0];
			if (code === "zh") return zh;
			if (code === "ja") return ja;
			if (code === "de") return de;
			if (code === "es") return es;
			if (code === "fr") return fr;
			if (code === "pt") return pt;
			if (code === "ru") return ru;
			return en;
		}

		function makeTranslate(lang) {
			const dict = dictFor(lang);
			return (key) => dict[key] ?? key;
		}

		/** UI copy for code paths that have no translate function in scope. */
		function uiT(key) {
			return makeTranslate(activeLang)(key);
		}
		const CSS = String.raw`
:root {
	--lg-dim: 0.08;
	--lg-mx: 50%;
	--lg-my: 30%;
	--lg-fallback: #0b0e14;
	/*
	 * Brand blue in every theme, never derived from the ink: an ink-derived
	 * caret is near-white on light glass, i.e. a caret you cannot see where
	 * you type. Mirrors the composer's own business-primary token.
	 */
	--lg-caret: var(--dsw-alias-state-business-primary, #4d6bfe);
}

/*
 * Code text does NOT follow the ink. The ink describes what the glass sits
 * on; a code block is painted with its own opaque markdown token (see the
 * codePlate values in 03-settings.js), so the text on it needs its own grey
 * that flips with the ink instead of with the theme. Without this, light ink
 * on a light code plate is white on white.
 */
:root {
	--lg-code-fg: #4a5261;
}

html[data-lg-ink="light"] {
	--lg-code-fg: #d8dfe8;
}

pre,
pre code,
code,
kbd,
samp {
	color: var(--lg-code-fg) !important;
}

html[data-lg-enabled="on"],
html[data-lg-enabled="on"] body {
	background: transparent !important;
}

/* Startup scrim: a flat themed base behind the app until the shader's first
   frame arrives. The shader canvas covers it completely once running; when the
   fifth protection layer trips, this same layer becomes the static translucent
   fallback (see [data-lg-webgl="static"] below), so a dead GPU can never show a
   black pane. */
html[data-lg-enabled="on"] body::before {
	content: "";
	position: fixed;
	inset: 0;
	z-index: -2;
	pointer-events: none;
	background-color: var(--lg-fallback);
	opacity: calc(1 - var(--lg-dim));
	transition: opacity 240ms ease;
}

/* Static fallback: half-transparent scrim over the desktop, no wallpaper image,
   no shader, no backdrop-filter. Text keeps its themed ink and stays legible. */
html[data-lg-enabled="on"][data-lg-webgl="static"] body::before {
	opacity: 0.62;
}

/* Soft moving sheen + depth over the wallpaper. */
html[data-lg-enabled="on"] body::after {
	content: "";
	position: fixed;
	inset: 0;
	z-index: -1;
	pointer-events: none;
	background:
		radial-gradient(140% 90% at 78% -20%, rgba(255, 255, 255, 0.16), transparent 58%),
		radial-gradient(120% 70% at 12% 110%, rgba(255, 255, 255, 0.07), transparent 55%),
		linear-gradient(160deg, rgba(255, 255, 255, 0.05), transparent 42%, rgba(0, 0, 0, 0.12));
}

html[data-lg-enabled="on"][data-lg-mode="light"] body::after {
	background:
		radial-gradient(140% 90% at 78% -20%, rgba(255, 255, 255, 0.3), transparent 60%),
		radial-gradient(120% 70% at 12% 110%, rgba(255, 255, 255, 0.18), transparent 55%),
		linear-gradient(160deg, rgba(255, 255, 255, 0.12), transparent 45%, rgba(12, 16, 24, 0.04));
}

/* Gate: an application window really sits behind DSH, so nothing may show
   through. Hide every glass layer and let the shipped opaque theme win. */
html[data-lg-suppressed="on"] body::before,
html[data-lg-suppressed="on"] body::after,
html[data-lg-suppressed="on"] canvas[data-liquid-glass],
html[data-lg-suppressed="on"] #root::after,
html[data-lg-suppressed="on"] .lg-light {
	display: none !important;
}

html[data-lg-suppressed="on"] #root {
	background: transparent !important;
	-webkit-backdrop-filter: none !important;
	backdrop-filter: none !important;
}

/* Web wallpaper mode. The frame is an opaque-origin iframe, so no shader can
   sample it: here the frame *is* the backdrop and the compositor has to do the
   glass. This is the only mode where #root carries a backdrop-filter. */
html[data-lg-web="on"] .lg-web-frame {
	position: fixed;
	inset: 0;
	width: 100%;
	height: 100%;
	z-index: -3;
	border: 0;
	background: transparent;
	pointer-events: none;
}

/* The scrim would paint straight over the frame (it sits at z-index -2 and is
   almost opaque). The sheen stays: it is what keeps the pane looking like
   glass rather than a screenshot. */
html[data-lg-web="on"] body::before {
	display: none !important;
}

html[data-lg-web="on"] canvas[data-liquid-glass],
html[data-lg-module="elysia"] canvas[data-liquid-glass] {
	opacity: 0 !important;
	pointer-events: none !important;
}

html[data-lg-web="on"][data-lg-enabled="on"] #root {
	-webkit-backdrop-filter: blur(18px) saturate(1.2);
	backdrop-filter: blur(18px) saturate(1.2);
}

/* "Raw wallpaper": the glass look is switched off, so the picture must be the
   wallpaper's own pixels — no sheen, no pointer halo, no edge bevel. */
html[data-lg-weglass="off"] body::after,
html[data-lg-weglass="off"] .lg-light,
html[data-lg-weglass="off"] #root::after {
	display: none !important;
}

/* The glass pane. Every GPU backend blurs the wallpaper in its own shader
   prepass, so the compositor must never run a second backdrop blur over the
   canvas. The static fallback deliberately has none either: it is a flat
   translucent scrim, which is exactly what "no GPU" can guarantee. */
html[data-lg-enabled="on"][data-lg-webgl="on"] #root,
html[data-lg-enabled="on"][data-lg-webgl="gpu"] #root,
html[data-lg-enabled="on"][data-lg-webgl="static"] #root,
html[data-lg-enabled="on"][data-lg-webgl="off"] #root {
	background: transparent !important;
	-webkit-backdrop-filter: none !important;
	backdrop-filter: none !important;
}

/* DSH's composer card ships as an opaque white slab (rgb(255,255,255)), which
   breaks the glass pane. It carries the stable data-composer-card attribute, so
   the frosted treatment below targets it directly (no CSS-module hash games). */

/* Edge bevel: reads as a thick pane with an inner lens ring. */
html[data-lg-enabled="on"] #root::after {
	content: "";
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

/* Wallpaper module: the wallpaper is the subject. Every decorative light layer
   (the moving sheen, the pointer halo, the sweeping beam and the soft lens ring)
   reads as a grey film over the picture, so they step aside and only the crisp
   pane outline survives. */
html[data-lg-module="wallpaper"] body::after,
html[data-lg-module="wallpaper"] .lg-light {
	display: none !important;
}

html[data-lg-module="wallpaper"] #root::after {
	background: none;
	box-shadow:
		inset 0 0 0 1px rgba(255, 255, 255, 0.14),
		inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

/* Pointer-tracked highlight + a slow light sweep, above the whole app. */
.lg-light {
	position: fixed;
	inset: 0;
	z-index: 3;
	pointer-events: none;
	overflow: hidden;
	border-radius: 16px;
}

.lg-light::before {
	content: "";
	position: absolute;
	inset: 0;
	background: radial-gradient(
		420px 340px at var(--lg-mx) var(--lg-my),
		rgba(255, 255, 255, 0.2),
		rgba(255, 255, 255, 0.06) 38%,
		transparent 68%
	);
	mix-blend-mode: screen;
	opacity: 0.55;
	transition: opacity 0.4s ease;
}

.lg-light::after {
	content: "";
	position: absolute;
	inset: -30% -10%;
	background: linear-gradient(
		115deg,
		transparent 32%,
		rgba(255, 255, 255, 0.14) 46%,
		rgba(255, 255, 255, 0.03) 52%,
		transparent 64%
	);
	mix-blend-mode: overlay;
	animation: lg-sweep 16s ease-in-out infinite;
}

@keyframes lg-sweep {
	0% { transform: translate3d(-26%, -4%, 0) rotate(-2deg); }
	50% { transform: translate3d(26%, 4%, 0) rotate(2deg); }
	100% { transform: translate3d(-26%, -4%, 0) rotate(-2deg); }
}

@media (prefers-reduced-motion: reduce) {
	.lg-light::after { animation: none; }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
	html[data-lg-enabled="on"] #root {
		background: color-mix(in srgb, var(--lg-fallback) 88%, transparent) !important;
	}
}

/* ---- native message composer: frosted glass ---- */
/*
 * The conversation's input card is the one native surface the user stares at
 * all day, so it gets the same treatment as the settings cards: a translucent
 * wash of the overlay token plus a real backdrop blur, a hairline ring and a
 * top-edge highlight.  The wallpaper and the transcript behind it stay visible
 * (frosted), instead of the opaque input slab DSH ships by default.
 */
div[data-composer-card] {
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 64%, transparent);
	-webkit-backdrop-filter: blur(30px) saturate(1.34);
	backdrop-filter: blur(30px) saturate(1.34);
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.3),
		inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent),
		0 12px 32px rgba(8, 12, 20, 0.12);
}

html[data-lg-mode="dark"] div[data-composer-card] {
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.08),
		inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent),
		0 14px 36px rgba(0, 0, 0, 0.42);
}

/*
 * No sidebar frost. The pane used to blur its backdrop and carry a milky
 * floor of its own (--lg-sidebar-fill). Both are gone: a frosted pane hides
 * the wallpaper it is supposed to sit on, and the fill also fogged the
 * whole window while the shell shared the token. The sidebar now paints
 * only the app's own bare-glass fill, and the wallpaper stays sharp behind
 * the nav labels.
 */

/*
 * The insertion caret is the one thing the frosted composer still breaks.
 * DSH paints no caret-color, so it stays currentColor, and the ink the
 * token layer picks is already inverted against the wallpaper (05-ink.js
 * decides "dark" or "light" ink from the sampled luminance).  Reusing that
 * same token alone would paint the caret IN the ink colour, which is exactly
 * where it hides; the caret reads data-lg-ink instead and lands on the far
 * side of the ink, while the ring below keeps the ink tint.
 * caret-color is the only caret property CSS exposes, so the width stays
 * 1px and the rest of the contrast comes from the sheet -- :focus-within
 * lifts the ring and the top highlight while you type.
 */
div[data-composer-card] textarea,
div[data-composer-card] [contenteditable]:not([contenteditable="false"]) {
	caret-color: var(--lg-caret);
}

div[data-composer-card]:focus-within {
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.55),
		inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-label-primary) 45%, transparent),
		0 12px 32px rgba(8, 12, 20, 0.16);
}

html[data-lg-mode="dark"] div[data-composer-card]:focus-within {
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.14),
		inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-label-primary) 45%, transparent),
		0 14px 36px rgba(0, 0, 0, 0.46);
}

div[data-composer-card] textarea::selection,
div[data-composer-card] [contenteditable]:not([contenteditable="false"])::selection {
	background: color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent);
	color: var(--dsw-alias-label-primary);
}

html[data-lg-mode="dark"] div[data-composer-card] textarea::selection,
html[data-lg-mode="dark"] div[data-composer-card] [contenteditable]:not([contenteditable="false"])::selection {
	background: color-mix(in srgb, var(--dsw-alias-label-primary) 32%, transparent);
}

/*
 * The "edited N files" turn summary is another floating surface on the
 * transcript, so it gets the same frosted treatment as the composer instead of
 * DSH's filled header slab.  The data-changed-files attribute on the card root
 * (ChangedFiles.tsx) is stable; the module class names are hashed.  The
 * header/list inherit --changes-fill / --changes-hover, so overriding the
 * tokens is enough to keep hover and focus states readable.
 */
div[data-changed-files] {
	--changes-fill: color-mix(in srgb, var(--dsw-alias-bg-overlay) 78%, transparent);
	--changes-hover: color-mix(in srgb, var(--dsw-alias-bg-overlay) 92%, transparent);
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 76%, transparent);
	border-color: color-mix(in srgb, var(--dsw-alias-border-l2) 80%, transparent);
	-webkit-backdrop-filter: blur(26px) saturate(1.28);
	backdrop-filter: blur(26px) saturate(1.28);
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.3),
		0 12px 32px rgba(8, 12, 20, 0.12);
}

html[data-lg-mode="dark"] div[data-changed-files] {
	--changes-fill: color-mix(in srgb, var(--dsw-alias-bg-overlay) 72%, transparent);
	--changes-hover: color-mix(in srgb, var(--dsw-alias-bg-overlay) 86%, transparent);
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 70%, transparent);
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.08),
		0 14px 36px rgba(0, 0, 0, 0.42);
}

/*
 * DSH's native settings sheet is the last filled slab in the UI: SettingsRoot
 * paints its 800x800 panel with --dsw-alias-bg-layer-2 and no backdrop blur, so
 * it hides the wallpaper behind a milky card.  The panel root carries the
 * stable data-shortcut-modal="settings" attribute (SettingsRoot.tsx); the
 * module class names next to it are hashed.  Same recipe as the composer and
 * the edited-files card: a translucent wash, a real blur, a hairline ring and
 * a top-edge highlight, so the sheet reads as frosted glass without dimming
 * the section text.
 */
div[data-shortcut-modal="settings"] {
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 78%, transparent);
	-webkit-backdrop-filter: blur(28px) saturate(1.3);
	backdrop-filter: blur(28px) saturate(1.3);
	box-shadow:
		var(--dsw-elevation-prominent),
		inset 0 1px 0 rgba(255, 255, 255, 0.3),
		inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-border-l2) 75%, transparent);
}

html[data-lg-mode="dark"] div[data-shortcut-modal="settings"] {
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 72%, transparent);
	box-shadow:
		var(--dsw-elevation-prominent),
		inset 0 1px 0 rgba(255, 255, 255, 0.07),
		inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-border-l2) 75%, transparent);
}

/* ---- main panel page (native plugin-page chrome) ---- */
/*
 * DSH 不给插件页面套全局 box-sizing reset：页头/页身用 width:100% 铺满主区域，
 * 左右只留 padding(clamp 24~48px)。默认 content-box 下外框会比 100% 多出两倍
 * 内边距（≈96px），整列就溢出到窗口右缘之外——非最大化时右上角「已同步」
 * 开关正是被窗口边框切掉的那一截。改成 border-box 后宽度才与主区域一致。
 *
 * 这里刻意不再设 max-width:960px：那个窄栏在宽窗上左右各空出几百像素。
 * 现在页头与卡片铺满整个主区域；壁纸页由 .lg-ws 自己切成书架 + 详情两栏，
 * 不再由 .lg-branch-body 做通用网格。
 */
.lg-page,
.lg-page-head,
.lg-page-body {
	box-sizing: border-box;
}

/*
 * The page itself is bare glass: the wallpaper, the liquid shader and the
 * frosted app backdrop must all stay visible through this column.  No sheet is
 * painted over the workspace and no glyph carries a halo; legibility comes
 * from sampling the surface under each region and flipping that region's ink.
 */
.lg-page {
	display: flex;
	flex-direction: column;
	flex: 1;
	width: 100%;
	height: 100%;
	min-height: 0;
	background: transparent;
	color: var(--dsw-alias-label-primary);
	/* Secondary ink is the faintest text on this page; lift it toward primary so
	   the copy survives a busy wallpaper.  Local ink overrides this per region. */
	--dsw-alias-label-secondary: color-mix(in srgb, var(--dsw-alias-label-primary) 94%, transparent);
}

/*
 * Region ink. 05-ink.js samples the wallpaper under a block, composites the
 * block's own translucent fill over it, and stamps dark/light here.  The tokens
 * cascade, so labels, values and hints inside that one block flip together while
 * a neighbouring block over the opposite half of the wallpaper keeps its own
 * pair.  Deliberately no text-shadow: a halo on a bright picture is exactly the
 * white fog this replaces.
 */
[data-lg-ink-local="dark"] {
	--dsw-alias-label-primary: #0c0e14;
	--dsw-alias-label-secondary: rgba(12, 14, 20, 0.8);
	--dsw-alias-label-tertiary: rgba(12, 14, 20, 0.66);
	--dsw-alias-label-quaternary: rgba(12, 14, 20, 0.55);
	--dsw-alias-label-caption: rgba(12, 14, 20, 0.72);
	--dsw-alias-label-dimmed: rgba(12, 14, 20, 0.42);
	--dsw-alias-label-primary-dimmed: rgba(12, 14, 20, 0.6);
	--dsw-alias-menu-icon: rgba(12, 14, 20, 0.75);
}

[data-lg-ink-local="light"] {
	--dsw-alias-label-primary: #f6f8fc;
	--dsw-alias-label-secondary: rgba(246, 248, 252, 0.84);
	--dsw-alias-label-tertiary: rgba(246, 248, 252, 0.7);
	--dsw-alias-label-quaternary: rgba(246, 248, 252, 0.58);
	--dsw-alias-label-caption: rgba(246, 248, 252, 0.74);
	--dsw-alias-label-dimmed: rgba(246, 248, 252, 0.44);
	--dsw-alias-label-primary-dimmed: rgba(246, 248, 252, 0.62);
	--dsw-alias-menu-icon: rgba(246, 248, 252, 0.78);
}

.lg-page-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 24px;
	width: 100%;
	padding: 28px clamp(24px, 4vw, 48px) 20px;
}

.lg-page-heading {
	min-width: 0;
}

.lg-page-title {
	margin: 0;
	font-size: 20px;
	line-height: 28px;
	font-weight: 500;
	letter-spacing: -0.01em;
}

.lg-page-intro {
	margin: 6px 0 0;
	font-size: 13px;
	line-height: 20px;
	color: var(--dsw-alias-label-secondary);
}

.lg-page-actions {
	display: flex;
	align-items: center;
	gap: 12px;
	flex: none;
	padding-top: 4px;
}

.lg-status-pill {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
	white-space: nowrap;
}

.lg-status-pill .lg-dot {
	margin-top: 0;
}

.lg-page-body {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-height: 0;
	width: 100%;
	padding: 0 clamp(24px, 4vw, 48px) 48px;
	overflow-y: auto;
	overscroll-behavior: contain;
}

/* The page body's fixed chrome (tabs, hint, other tabs' cards) keeps its
   natural height; the wallpaper workspace is the one panel that grows into
   the rest of the viewport instead of being pinned to a guessed pixel height. */
.lg-page-body > * {
	flex-shrink: 0;
}

/*
 * Wallpaper workspace — one bounded surface, two independently scrolling
 * columns. On this tab the page body stops scrolling, the branch body takes the
 * rest of the viewport and the card fills that: the library scrolls inside its
 * own column, the selected wallpaper's pane stays exactly where it is, and the
 * card's border, radius and bottom padding form the edge the grid used to run
 * past. The active tab is stamped on the page body as data-tab, so these rules
 * never depend on :has(). Below 1101px the columns fold into one and the page scrolls
 * again (see the media query at the end of the wallpaper block).
 */
.lg-page-body[data-tab="wallpaper"] {
	overflow: hidden;
}

.lg-page-body[data-tab="wallpaper"] > .lg-branch-body {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-height: 0;
}

.lg-page-body[data-tab="wallpaper"] > .lg-branch-body > .lg-ws {
	flex: 1 1 auto;
	min-height: 0;
}

/*
 * One floating glass card per group: a faint wash of the theme's own layer-2
 * token plus a backdrop blur.  The card, not the page, is what keeps labels
 * legible over a busy wallpaper; the gaps between cards stay fully transparent
 * so the liquid background reads through.
 */
.lg-group {
	display: flex;
	flex-direction: column;
	gap: 0;
	margin: 0 0 24px;
	padding: 6px 18px;
	border: 0.5px solid var(--dsw-alias-border-l1);
	border-radius: 14px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 86%, transparent);
	-webkit-backdrop-filter: blur(24px) saturate(1.18);
	backdrop-filter: blur(24px) saturate(1.18);
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.lg-group:last-child {
	margin-bottom: 0;
}

/*
 * elysia395's own panel is a whole settings surface with its own card head,
 * tabs and controls. It sits inside one frosted group so its labels stay
 * readable on any wallpaper; we only give it the full width and a little
 * breathing room, never a second opaque board.
 */
.lg-elysia-embed {
	padding: 6px 14px 14px;
}

.lg-elysia-embed > .we-picker {
	width: 100%;
}

.lg-elysia-wait {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 18px 0;
}

.lg-elysia-wait .lg-group-hint {
	margin: 0;
}

.lg-group-title {
	margin: 0 0 6px;
	font-size: 14px;
	line-height: 22px;
	font-weight: 500;
	color: var(--dsw-alias-label-primary);
}

.lg-group-hint {
	margin: 10px 0 0;
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
}

.lg-group-hint[data-warn="on"] {
	color: var(--dsw-alias-state-warn-primary);
}

.lg-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 24px;
	padding: 16px 0;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-group > .lg-row:last-child,
.lg-group > .lg-field:last-child {
	border-bottom-color: transparent;
}

.lg-label {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.lg-label > span:first-child {
	font-size: 14px;
	line-height: 20px;
}

.lg-hint {
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
}

.lg-hint[data-warn="on"] {
	color: var(--dsw-alias-state-warn-primary);
}

.lg-badge {
	display: inline-flex;
	align-items: center;
	flex: none;
	height: 18px;
	padding: 0 6px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 4px;
	background: var(--dsw-alias-bg-layer-2);
	color: var(--dsw-alias-label-primary);
	font-size: 10px;
	font-weight: 500;
	line-height: 16px;
	letter-spacing: 0.02em;
	white-space: nowrap;
}

.lg-select {
	height: 34px;
	min-width: 148px;
	max-width: 240px;
	padding: 0 10px;
	border: 0.5px solid color-mix(in srgb, var(--dsw-alias-border-l2) 78%, transparent);
	border-radius: 8px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 56%, transparent);
	-webkit-backdrop-filter: blur(18px) saturate(1.22);
	backdrop-filter: blur(18px) saturate(1.22);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
	color: var(--dsw-alias-label-primary);
	font-size: 13px;
	line-height: 20px;
	cursor: pointer;
}

.lg-select:hover {
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 72%, transparent);
}

.lg-select:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}

.lg-select:disabled:hover {
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 56%, transparent);
}

.lg-select:focus-visible {
	outline: 2px solid var(--dsw-alias-brand-primary);
	outline-offset: 2px;
}

/* A native <select> popup is painted by the platform, not by the sheet: it
 * keeps the select's own text colour and pairs it with a light list, so white
 * theme text landed white-on-white. Pin both ends of the list to the ink we
 * actually chose, and the popup stays readable on any wallpaper. */
html[data-lg-ink="dark"] select option {
	background-color: #ffffff;
	color: #0c0e14;
}

html[data-lg-ink="light"] select option {
	background-color: #1b1e26;
	color: #f6f8fc;
}

.lg-switch {
	position: relative;
	flex: none;
	width: 36px;
	height: 20px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: var(--dsw-alias-bg-layer-3);
	cursor: pointer;
	transition: background-color 0.18s ease;
}

.lg-switch:hover {
	background: var(--dsw-alias-interactive-bg-hover);
}

.lg-switch[data-on="true"] {
	background: var(--dsw-alias-brand-primary);
}

.lg-switch[data-on="true"]:hover {
	filter: brightness(1.05);
}

.lg-switch i {
	position: absolute;
	top: 2px;
	left: 2px;
	width: 16px;
	height: 16px;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
	transition: transform 0.18s ease;
}

.lg-switch[data-on="true"] i {
	transform: translateX(16px);
}

.lg-switch:focus-visible {
	outline: 0;
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent);
}

.lg-switch:disabled {
	opacity: 0.5;
	cursor: default;
}

.lg-field {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 16px 0;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-field-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 16px;
	min-width: 0;
	font-size: 14px;
	line-height: 20px;
}

.lg-field-head span {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-field-head b {
	flex: none;
	font-size: 12px;
	font-weight: 500;
	font-variant-numeric: tabular-nums;
	color: var(--dsw-alias-label-secondary);
}

/*
 * Apple-style damped glass slider. The track is a 4px hairline of the theme's
 * own secondary ink at 20%; the travelled part is a barely-there brand wash,
 * painted by a JS-fed custom property so every value change animates the fill
 * without re-rendering anything but the input.
 */
.lg-range {
	--lg-fill: 0%;
	--lg-track: color-mix(in srgb, var(--dsw-alias-label-secondary) 20%, transparent);
	--lg-fill-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent);
	width: 100%;
	height: 20px;
	margin: 0;
	padding: 0;
	appearance: none;
	-webkit-appearance: none;
	background: transparent;
	cursor: pointer;
}

.lg-range::-webkit-slider-runnable-track {
	height: 4px;
	border-radius: 999px;
	background: linear-gradient(
		to right,
		var(--lg-fill-color) 0,
		var(--lg-fill-color) var(--lg-fill),
		var(--lg-track) var(--lg-fill),
		var(--lg-track) 100%
	);
}

.lg-range::-webkit-slider-thumb {
	appearance: none;
	-webkit-appearance: none;
	width: 16px;
	height: 16px;
	margin-top: -6px;
	border: 0;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15), 0 1px 2px rgba(0, 0, 0, 0.1);
	transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.16s ease;
	will-change: transform;
}

.lg-range:hover::-webkit-slider-thumb {
	transform: scale(1.15);
	box-shadow: 0 3px 8px rgba(0, 0, 0, 0.18), 0 1px 3px rgba(0, 0, 0, 0.12);
}

.lg-range:active::-webkit-slider-thumb {
	transform: scale(0.95);
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}

.lg-range::-moz-range-track {
	height: 4px;
	border-radius: 999px;
	background: var(--lg-track);
}

.lg-range::-moz-range-progress {
	height: 4px;
	border-radius: 999px;
	background: var(--lg-fill-color);
}

.lg-range::-moz-range-thumb {
	width: 16px;
	height: 16px;
	border: 0;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15), 0 1px 2px rgba(0, 0, 0, 0.1);
	transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
}

.lg-range:hover::-moz-range-thumb {
	transform: scale(1.15);
}

.lg-range:active::-moz-range-thumb {
	transform: scale(0.95);
}

.lg-range:focus-visible {
	outline: 2px solid var(--dsw-alias-brand-primary);
	outline-offset: 4px;
	border-radius: 999px;
}

.lg-status {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	padding: 16px 0;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
}

.lg-status b {
	font-weight: 500;
	color: var(--dsw-alias-label-primary);
}

.lg-dot {
	flex: none;
	width: 8px;
	height: 8px;
	margin-top: 5px;
	border-radius: 50%;
	background: var(--dsw-alias-state-idle-primary);
}

.lg-dot[data-state="ready"] {
	background: var(--dsw-alias-state-success-primary);
}

.lg-dot[data-state="error"],
.lg-dot[data-state="missing"] {
	background: var(--dsw-alias-state-error-primary);
}

.lg-facts {
	display: flex;
	flex-direction: column;
	margin: 8px 0 0;
	padding: 0;
}

.lg-fact {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 24px;
	min-height: 44px;
	padding: 8px 0;
	margin: 0;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-fact:last-child {
	border-bottom: 0;
}

.lg-fact dt {
	margin: 0;
	font-size: 13px;
	line-height: 20px;
	color: var(--dsw-alias-label-secondary);
}

.lg-elysia .lg-fact dd {
	max-width: 68%;
}

.lg-fact dd {
	margin: 0;
	font-size: 13px;
	line-height: 20px;
	font-variant-numeric: tabular-nums;
	text-align: right;
	overflow-wrap: anywhere;
	color: var(--dsw-alias-label-primary);
}

/* Read-only elysia395 values: plain rows on the existing glass card. No extra
   panel or plate — the user allows frosted glass only, nothing that reads as a
   board laid over the wallpaper. */
.lg-elysia {
	margin-top: 4px;
}

.lg-elysia-read {
	margin-top: 8px;
}

.lg-elysia-groups {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
	gap: 4px 40px;
	margin-top: 8px;
}

.lg-elysia-group {
	min-width: 0;
}

.lg-elysia-group-title {
	margin: 14px 0 2px;
	font-size: 12px;
	line-height: 18px;
	font-weight: 600;
	letter-spacing: 0.04em;
	color: var(--dsw-alias-label-secondary);
}

.lg-elysia-rows {
	display: flex;
	flex-direction: column;
}

.lg-elysia-row {
	justify-content: space-between;
	gap: 16px;
	min-height: 32px;
	padding: 6px 0;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-elysia-row:last-child {
	border-bottom: 0;
}

.lg-elysia-key {
	min-width: 0;
	font-size: 13px;
	line-height: 20px;
	color: var(--dsw-alias-label-secondary);
}

.lg-elysia-val {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 6px;
	min-width: 0;
	font-size: 13px;
	line-height: 20px;
	font-variant-numeric: tabular-nums;
	text-align: right;
	overflow-wrap: anywhere;
	color: var(--dsw-alias-label-primary);
}

.lg-elysia-swatch {
	display: inline-flex;
	flex: none;
	gap: 3px;
}

.lg-elysia-swatch i {
	width: 12px;
	height: 12px;
	border-radius: 50%;
	box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l3);
}

.lg-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	padding-top: 16px;
}

.lg-button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	height: 34px;
	padding: 0 14px;
	border: 0.5px solid var(--dsw-alias-border-l4);
	border-radius: 8px;
	background: var(--dsw-alias-bg-layer-3);
	color: var(--dsw-alias-label-primary);
	font-size: 13px;
	line-height: 20px;
	text-decoration: none;
	cursor: pointer;
}

.lg-button[disabled] {
	opacity: 0.55;
	cursor: default;
}

.lg-button:hover {
	background: var(--dsw-alias-interactive-bg-hover);
}

.lg-button:active {
	background: var(--dsw-alias-interactive-bg-active);
}

.lg-button:focus-visible {
	outline: 2px solid var(--dsw-alias-brand-primary);
	outline-offset: 2px;
}

@media (max-width: 720px) {
	.lg-page-head {
		flex-direction: column;
		gap: 12px;
	}

	.lg-page-actions {
		width: 100%;
		justify-content: space-between;
		padding-top: 0;
	}
}

.lg-warn {
	position: fixed;
	left: 50%;
	bottom: 22px;
	z-index: 2147483000;
	display: flex;
	align-items: center;
	gap: 10px;
	max-width: min(720px, calc(100vw - 40px));
	padding: 10px 14px;
	border: 1px solid var(--dsw-alias-state-warn-primary);
	border-radius: 12px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 82%, #000 18%);
	color: var(--dsw-alias-label-primary);
	font-size: 12.5px;
	line-height: 1.45;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
	transform: translateX(-50%);
	pointer-events: auto;
	backdrop-filter: blur(10px);
}

.lg-warn[data-degrade="off"] {
	border-color: var(--dsw-alias-state-error-primary);
}

.lg-warn-text {
	flex: 1;
}

/* ---- Wallpaper Engine centre / file browser ---------------------------- */

.lg-we-status {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 10px;
	padding: 12px 0 0;
	font-size: 13px;
	line-height: 20px;
	color: var(--dsw-alias-label-primary);
}

.lg-we-tools {
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin-top: 12px;
}

.lg-input {
	height: 34px;
	padding: 0 10px;
	border: 0.5px solid color-mix(in srgb, var(--dsw-alias-border-l2) 78%, transparent);
	border-radius: 8px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 56%, transparent);
	-webkit-backdrop-filter: blur(18px) saturate(1.22);
	backdrop-filter: blur(18px) saturate(1.22);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
	color: var(--dsw-alias-label-primary);
	font-size: 13px;
	line-height: 20px;
}

.lg-input::placeholder {
	color: var(--dsw-alias-label-tertiary);
}

.lg-input:focus-visible {
	outline: 2px solid var(--dsw-alias-brand-primary);
	outline-offset: 1px;
}

.lg-we-search {
	max-width: 340px;
}

.lg-chips {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.lg-chip {
	height: 26px;
	padding: 0 10px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 999px;
	background: transparent;
	color: var(--dsw-alias-label-secondary);
	font-size: 12px;
	line-height: 24px;
	cursor: pointer;
}

.lg-chip[data-on] {
	border-color: transparent;
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
	color: var(--dsw-alias-label-primary);
}

.lg-chip:hover {
	color: var(--dsw-alias-label-primary);
}

.lg-we-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	gap: 12px;
	max-height: 440px;
	overflow-y: auto;
	padding: 4px 2px 8px;
	margin-top: 12px;
}

.lg-we-card {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 6px;
	border: 0.5px solid var(--dsw-alias-border-l1);
	border-radius: 12px;
	background: var(--dsw-alias-bg-layer-2);
	color: var(--dsw-alias-label-primary);
	text-align: left;
	cursor: pointer;
}

.lg-we-card:hover {
	border-color: var(--dsw-alias-brand-primary);
}

.lg-we-card[data-active="on"] {
	border-color: var(--dsw-alias-brand-primary);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, transparent);
}

.lg-we-gold {
	display: inline-flex;
	align-items: center;
	height: 18px;
	padding: 0 6px;
	border-radius: 6px;
	font-size: 10px;
	font-weight: 600;
	line-height: 18px;
	letter-spacing: 0.04em;
	color: #3a2a00;
	background: linear-gradient(135deg, #ffe9a8, #e8b64a 55%, #c78d1f);
	box-shadow: 0 1px 2px rgba(120, 80, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.55);
	flex: none;
}

.lg-we-gold-inline {
	margin-right: 2px;
}

.lg-we-thumb {
	display: flex;
	align-items: center;
	justify-content: center;
	aspect-ratio: 16 / 10;
	border-radius: 8px;
	overflow: hidden;
	background: var(--dsw-alias-bg-layer-3);
}

.lg-we-thumb img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.lg-we-fallback {
	font-size: 11px;
	letter-spacing: 0.12em;
	color: var(--dsw-alias-label-secondary);
}

.lg-we-name {
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
	font-size: 12.5px;
	line-height: 17px;
}

.lg-we-meta {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 11px;
	line-height: 16px;
	color: var(--dsw-alias-label-secondary);
}

/* Scenes run inside Wallpaper Engine, so the card carries a badge instead of
   pretending the plugin decodes the package itself. */
.lg-we-flag {
	height: 18px;
	padding: 0 6px;
	border-radius: 6px;
	background: color-mix(in srgb, #d4a017 22%, transparent);
	color: #a9770a;
	font-size: 10px;
	line-height: 18px;
	letter-spacing: 0.02em;
	white-space: nowrap;
}

html[data-lg-mode="dark"] .lg-we-flag {
	background: color-mix(in srgb, #f0c04a 26%, transparent);
	color: #f3cf7c;
}


/* The glass sliders under the wallpaper switch live in here. Off means the
   wallpaper is shown raw, so the accordion is not even rendered. */
.lg-accordion {
	border-radius: 12px;
	background: var(--dsw-alias-bg-layer-2);
	overflow: hidden;
}

.lg-accordion-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	padding: 10px 12px;
	border: 0;
	background: transparent;
	color: inherit;
	font: inherit;
	font-size: 13px;
	line-height: 20px;
	text-align: left;
	cursor: pointer;
}

.lg-accordion-head:hover {
	background: color-mix(in srgb, currentColor 6%, transparent);
}

.lg-accordion-chevron {
	display: inline-block;
	transition: transform 160ms ease;
}

.lg-accordion-chevron[data-open="on"] {
	transform: rotate(90deg);
}

.lg-accordion-body {
	padding: 2px 12px 12px;
	animation: lg-accordion-in 180ms ease;
}

@keyframes lg-accordion-in {
	from { opacity: 0; transform: translateY(-4px); }
	to { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
	.lg-accordion-body { animation: none; }
	.lg-accordion-chevron { transition: none; }
}

.lg-we-type {
	height: 18px;
	padding: 0 6px;
	border-radius: 6px;
	background: var(--dsw-alias-bg-layer-3);
	font-size: 10px;
	line-height: 18px;
	letter-spacing: 0.02em;
}

.lg-wp-sheet {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px 16px;
	border-radius: 14px;
	background: var(--lg-surface, rgba(255, 255, 255, 0.05));
	border: 1px solid var(--lg-border, var(--dsw-alias-border-l2));
}

/* Section headers inside a wallpaper's own property sheet (project.json text
 * entries such as "===音频响应 / Audio Response==="). */
.lg-wp-section {
	margin: 8px 0 0;
	padding-top: 10px;
	border-top: 1px solid var(--dsw-alias-border-l2);
	font-size: 11px;
	font-weight: 600;
	letter-spacing: 0.04em;
	color: var(--dsw-alias-label-secondary, inherit);
	opacity: 0.85;
}

.lg-wp-color {
	width: 44px;
	height: 24px;
	padding: 0;
	border: 1px solid var(--dsw-alias-border-l2);
	border-radius: 6px;
	background: transparent;
	cursor: pointer;
}

.lg-wp-audio { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.lg-wp-audio .lg-status-pill { min-width: 56px; text-align: center; }

.lg-wp-saverow {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
}

.lg-wp-saverow .lg-input {
	flex: 1 1 160px;
	min-width: 0;
}

.lg-textarea {
	width: 100%;
	box-sizing: border-box;
	resize: vertical;
	font: inherit;
	font-size: 12px;
	line-height: 1.5;
	padding: 8px 10px;
	border-radius: 10px;
	color: inherit;
	background: color-mix(in srgb, var(--lg-field, var(--dsw-alias-bg-overlay)) 62%, transparent);
	-webkit-backdrop-filter: blur(18px) saturate(1.2);
	backdrop-filter: blur(18px) saturate(1.2);
	border: 1px solid color-mix(in srgb, var(--lg-border, var(--dsw-alias-border-l2)) 76%, transparent);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
}

.lg-textarea:focus-visible {
	outline: 2px solid var(--dsw-alias-brand-primary);
	outline-offset: 1px;
}

.lg-wp-presets {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.lg-wp-preset {
	display: flex;
	gap: 8px;
	align-items: center;
}

.lg-wp-preset-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 12px;
}

.lg-browser {

	margin-top: 12px;
	padding: 10px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 12px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 72%, transparent);
}

.lg-browser-bar {
	display: flex;
	align-items: center;
	gap: 8px;
}

.lg-browser-path {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
}

.lg-browser-list {
	display: flex;
	flex-direction: column;
	max-height: 260px;
	overflow-y: auto;
	margin-top: 8px;
}

.lg-browser-row {
	padding: 7px 10px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--dsw-alias-label-primary);
	font-size: 12.5px;
	line-height: 19px;
	text-align: left;
	cursor: pointer;
}

.lg-browser-row:hover {
	background: var(--dsw-alias-interactive-bg-hover);
}

.lg-audio-list {
	display: flex;
	flex-direction: column;
	gap: 6px;
	margin: 4px 0 8px;
}

.lg-audio-row {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 7px 10px;
	border: 0.5px solid var(--dsw-alias-border-l1);
	border-radius: 8px;
	background: var(--dsw-alias-bg-layer-1);
}

.lg-audio-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 12.5px;
	color: var(--dsw-alias-label-primary);
}

.lg-audio-remove {
	width: 22px;
	height: 22px;
	padding: 0;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--dsw-alias-label-secondary);
	font-size: 15px;
	line-height: 22px;
	cursor: pointer;
}

.lg-audio-remove:hover {
	background: var(--dsw-alias-interactive-bg-hover);
	color: var(--dsw-alias-label-primary);
}

.lg-warn-inline {
	margin: 6px 0 0;
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-state-warn-primary);
}

.lg-modes {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;
	margin-top: 10px;
}

.lg-mode {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 12px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 12px;
	background: var(--dsw-alias-bg-layer-1);
	color: var(--dsw-alias-label-primary);
	text-align: left;
	cursor: pointer;
}

.lg-mode[data-on] {
	border-color: var(--dsw-alias-brand-primary);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1));
}

.lg-mode strong {
	font-size: 13px;
	font-weight: 500;
	line-height: 20px;
}

.lg-mode span {
	font-size: 11.5px;
	line-height: 16px;
	color: var(--dsw-alias-label-secondary);
}

.lg-mode-panel {
	margin-top: 4px;
}

.lg-mode-panel > div > * {
	animation: lg-panel-in 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes lg-panel-in {
	from {
		opacity: 0;
		transform: translateY(-4px);
	}
	to {
		opacity: 1;
		transform: none;
	}
}

@media (prefers-reduced-motion: reduce) {
	.lg-mode-panel > div > * {
		animation: none;
	}
}

.lg-color-value {
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
	font-variant-numeric: tabular-nums;
}

.lg-swatch {
	width: 18px;
	height: 18px;
	border-radius: 6px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	background: var(--dsw-alias-bg-overlay);
}

.lg-color {
	width: 46px;
	height: 30px;
	padding: 0;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 8px;
	background: transparent;
	cursor: pointer;
}

@media (max-width: 720px) {
	.lg-modes {
		grid-template-columns: 1fr;
	}

	.lg-we-grid {
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
	}
}

/*
 * The composer's thinking-effort label ("High") ships in DSH as
 * <span class="_9r0rkG_triggerEffort">, painted with --dsw-alias-label-caption,
 * so it reads as idle grey right beside the model name.  The user asked for
 * blue: the effort value gets a hue of its own instead.  Matching on the
 * suffixed local name keeps working when DSH rebuilds and the CSS-module hash
 * in front of the underscore changes.
 */
[class*="_triggerEffort"] {
	color: #4d6bfe !important;
}

html[data-lg-mode="dark"] [class*="_triggerEffort"] {
	color: #93a7ff !important;
}

/* ---- background module chooser ---- */
.lg-group-subtitle {
	margin: 14px 0 8px;
	font-size: 12px;
	font-weight: 500;
	letter-spacing: 0.02em;
	color: var(--dsw-alias-label-secondary);
}

.lg-branch-tabs {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
	margin: 0 0 14px;
}

.lg-branch-tab {
	height: 32px;
	padding: 0 14px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 10px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 70%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 13px;
	cursor: pointer;
}

.lg-branch-tab:hover {
	color: var(--dsw-alias-label-primary);
}

/* Island and the plugin manager are standalone tools, not members of the
   three-way background module choice.  Push them to the far side of the same
   row so the group that is mutually exclusive reads as its own cluster; no
   divider or panel is introduced. */
.lg-branch-tab.lg-tab-common {
	margin-left: auto;
}

.lg-branch-tab[data-on="on"] {
	color: var(--dsw-alias-label-primary);
	border-color: var(--dsw-alias-brand-primary);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
}

.lg-island {
	margin-left: auto;
}

.lg-branch-body {
	display: block;
}

.lg-module-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;
	margin: 0 0 10px;
}

.lg-module {
	position: relative;
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 14px 16px;
	text-align: left;
	border-radius: 12px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent);
	color: inherit;
	cursor: pointer;
	transition:
		border-color 0.16s ease,
		background 0.16s ease,
		transform 0.16s ease;
}

.lg-module:hover {
	border-color: var(--dsw-alias-border-l4);
}

.lg-module:active {
	transform: scale(0.99);
}

.lg-module[data-on="on"] {
	border-color: var(--dsw-alias-brand-primary);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
}

.lg-module-name {
	font-size: 14px;
	font-weight: 500;
}

.lg-module-hint {
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
	padding-right: 14px;
}

.lg-module-dot {
	position: absolute;
	top: 14px;
	right: 14px;
	width: 8px;
	height: 8px;
	border-radius: 50%;
	background: var(--dsw-alias-border-l4);
}

.lg-module[data-on="on"] .lg-module-dot {
	background: var(--dsw-alias-brand-primary);
}

@media (max-width: 720px) {
	.lg-module-grid {
		grid-template-columns: 1fr;
	}
}

/* ---- Wallpaper Engine style settings panel ---- */
.lg-we-app {
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 16px;
	overflow: hidden;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 42%, transparent);
	-webkit-backdrop-filter: blur(22px) saturate(1.22);
	backdrop-filter: blur(22px) saturate(1.22);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 14px 34px rgba(8, 12, 20, 0.1);
}

html[data-lg-mode="dark"] .lg-we-app {
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 38%, transparent);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 16px 38px rgba(0, 0, 0, 0.4);
}

.lg-we-topbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	padding: 10px 12px;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 52%, transparent);
	-webkit-backdrop-filter: blur(18px) saturate(1.2);
	backdrop-filter: blur(18px) saturate(1.2);
}

.lg-we-tabs {
	display: flex;
	align-items: center;
	gap: 4px;
}

.lg-we-tab {
	padding: 6px 12px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--dsw-alias-label-secondary);
	font-size: 13px;
	cursor: pointer;
}

.lg-we-tab:hover:not(:disabled) {
	color: var(--dsw-alias-label-primary);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3) 60%, transparent);
}

.lg-we-tab[data-on="on"] {
	color: var(--dsw-alias-brand-primary);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
	font-weight: 500;
}

.lg-we-tab:disabled {
	opacity: 0.42;
	cursor: default;
}

.lg-we-toolbar {
	display: flex;
	align-items: center;
	gap: 6px;
	flex: 1;
	min-width: 220px;
}

.lg-we-search {
	flex: 1;
	min-width: 120px;
	height: 30px;
}

.lg-we-toolcount {
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
	white-space: nowrap;
}

.lg-we-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	border-radius: 8px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3) 58%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 12px;
	text-decoration: none;
	cursor: pointer;
}

.lg-we-icon:hover {
	color: var(--dsw-alias-label-primary);
	border-color: var(--dsw-alias-border-l4);
}

.lg-we-current {
	margin-left: auto;
	max-width: 46%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
}

.lg-we-body {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 268px;
	min-height: 320px;
}

.lg-we-left {
	padding: 12px;
	overflow-y: auto;
	max-height: 520px;
}

.lg-we-grid-lg {
	grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
	gap: 8px;
	max-height: none;
	padding: 0;
}

.lg-we-card[data-applied="on"] {
	outline: 2px solid var(--dsw-alias-brand-primary);
	outline-offset: -1px;
}

.lg-we-side {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 12px;
	border-left: 0.5px solid var(--dsw-alias-border-l2);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 48%, transparent);
	-webkit-backdrop-filter: blur(20px) saturate(1.2);
	backdrop-filter: blur(20px) saturate(1.2);
	overflow-y: auto;
	max-height: 520px;
}

.lg-we-side-empty {
	justify-content: center;
	align-items: center;
	text-align: center;
}

.lg-we-side-hero {
	display: flex;
	gap: 10px;
	align-items: center;
}

.lg-we-side-thumb {
	position: relative;
	width: 76px;
	height: 48px;
	flex: none;
	border-radius: 8px;
	overflow: hidden;
	background: var(--dsw-alias-bg-layer-3);
}

.lg-we-side-thumb img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.lg-we-side-title {
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.lg-we-side-title strong {
	font-size: 13px;
	font-weight: 500;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-we-side-section {
	margin-top: 4px;
	padding-top: 8px;
	border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-we-side-section h3 {
	margin: 0 0 6px;
	font-size: 12px;
	font-weight: 500;
	color: var(--dsw-alias-label-secondary);
}

.lg-we-prop {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 5px 0;
}

.lg-we-prop-label {
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
	white-space: nowrap;
}

.lg-we-prop-control {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	flex: 1;
	min-width: 0;
}

.lg-we-prop-control .lg-range {
	width: 120px;
}

.lg-we-prop-control .lg-input {
	height: 26px;
	max-width: 118px;
	font-size: 12px;
}

.lg-we-prop-value {
	font-size: 12px;
	color: var(--dsw-alias-label-primary);
}

.lg-we-side-actions {
	margin-top: 6px;
}

.lg-we-footer {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	padding: 10px 12px;
	border-top: 0.5px solid var(--dsw-alias-border-l2);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 56%, transparent);
	-webkit-backdrop-filter: blur(18px) saturate(1.2);
	backdrop-filter: blur(18px) saturate(1.2);
}

.lg-we-footer-group {
	display: flex;
	align-items: center;
	gap: 4px;
}

.lg-we-footer-group:last-child {
	margin-left: auto;
}

.lg-we-foot {
	padding: 5px 8px;
	border: 0;
	border-radius: 7px;
	background: transparent;
	color: var(--dsw-alias-label-secondary);
	font-size: 12px;
	cursor: pointer;
}

.lg-we-foot:hover {
	color: var(--dsw-alias-label-primary);
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3) 60%, transparent);
}

.lg-we-sep {
	width: 0.5px;
	height: 14px;
	background: var(--dsw-alias-border-l2);
	margin: 0 2px;
}

.lg-we-primary {
	color: var(--dsw-alias-on-brand, #fff);
	background: var(--dsw-alias-brand-primary);
	border-color: transparent;
}

.lg-we-primary[disabled] {
	opacity: 0.5;
	cursor: default;
}

@media (max-width: 860px) {
	.lg-we-body {
		grid-template-columns: 1fr;
	}
	.lg-we-side {
		border-left: 0;
		border-top: 0.5px solid var(--dsw-alias-border-l2);
		max-height: 360px;
	}
}

/*
 * Wallpaper workspace. One surface, two panes: the library keeps every column
 * the window can afford, the detail pane holds the selected wallpaper's own
 * controls. The pane is intentionally not a card grid — the wallpaper itself is
 * the subject, and its settings belong beside it, not below another thumbnail.
 */
.lg-ws-shell {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
	overflow: hidden;
}

/* ---- page-level categories ---------------------------------------------
   Wallpaper picker, glass look and sound are the three things that may not be
   open together. Their heads sit outside the wallpaper card, on the page
   itself, and exactly one body is mounted below them. */
.lg-ws-cats {
	display: flex;
	flex-direction: column;
	margin: 0 0 12px;
}

.lg-ws-cat {
	border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-ws-cat:last-child {
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-ws-cat-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	width: 100%;
	padding: 13px 4px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--dsw-alias-label-primary);
	font-family: inherit;
	font-size: 14px;
	font-weight: 500;
	line-height: 22px;
	text-align: left;
	cursor: pointer;
	transition: color 180ms ease;
}

.lg-ws-cat-head:hover,
.lg-ws-cat[data-open="on"] .lg-ws-cat-head {
	color: var(--dsw-alias-brand-primary);
}

.lg-ws-cat-main {
	display: flex;
	align-items: baseline;
	gap: 10px;
	min-width: 0;
}

.lg-ws-cat-title {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-ws-cat-meta {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 11px;
	font-weight: 400;
	color: var(--dsw-alias-label-secondary);
}

.lg-ws-cat-chevron {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: none;
	width: 16px;
	height: 16px;
	font-size: 16px;
	line-height: 1;
	color: var(--dsw-alias-label-secondary);
	transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease;
}

.lg-ws-cat[data-open="on"] .lg-ws-cat-chevron {
	transform: rotate(90deg);
	color: var(--dsw-alias-brand-primary);
}

.lg-ws-panel {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
	overflow-y: auto;
	scrollbar-width: thin;
	scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 28%, transparent) transparent;
	animation: lg-ws-panel-in 360ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

/* The wallpaper workspace scrolls its two columns, never itself: one page
   scroller moving the library and the detail pane together is exactly what made
   the right side slide away. Glass look and sound keep the panel scroller. */
.lg-ws-panel[data-kind="wallpaper"] {
	overflow: hidden;
}

.lg-ws-wall {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-height: 0;
}

@keyframes lg-ws-panel-in {
	from {
		opacity: 0;
		transform: translateY(8px);
	}
	to {
		opacity: 1;
		transform: none;
	}
}

.lg-ws-uni {
	display: flex;
	flex-direction: column;
	gap: 4px;
	box-sizing: border-box;
	max-width: 920px;
	padding: 8px 2px 48px;
}

.lg-ws-uni-upscale {
	max-width: 1000px;
}

@media (min-width: 1200px) {
	.lg-ws-uni-glass {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: 44px;
		align-items: start;
		max-width: none;
	}

	.lg-ws-uni-glass > .lg-group-hint,
	.lg-ws-uni-glass > .lg-row,
	.lg-ws-uni-wide {
		grid-column: 1 / -1;
	}
}

.lg-ws {
	display: flex;
	flex-direction: column;
	gap: 14px;
	box-sizing: border-box;
	height: auto;
	min-height: 560px;
	padding: 18px clamp(16px, 2vw, 26px) 20px;
	border: 0.5px solid var(--dsw-alias-border-l1);
	border-radius: 16px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 88%, transparent);
	-webkit-backdrop-filter: blur(24px) saturate(1.18);
	backdrop-filter: blur(24px) saturate(1.18);
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}

.lg-ws-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 24px;
	padding: 0 2px;
}

.lg-ws-head-main {
	min-width: 0;
}

.lg-ws-title {
	margin: 0;
	font-size: 15px;
	font-weight: 600;
	line-height: 22px;
	color: var(--dsw-alias-label-primary);
}

.lg-ws-sub {
	margin: 3px 0 0;
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
}

.lg-ws-head-compact {
	justify-content: flex-end;
}

.lg-ws-head-side {
	display: flex;
	align-items: center;
	gap: 18px;
	flex: 0 1 auto;
	min-width: 0;
	padding-top: 1px;
}

.lg-ws .lg-we-status {
	padding: 0;
	gap: 8px;
	font-size: 12px;
	flex-wrap: nowrap;
	min-width: 0;
}

/* The running wallpaper's title is user data: cap it instead of letting a long
   name push the glass switch out of the header. */
.lg-ws .lg-we-status .lg-hint {
	min-width: 0;
	max-width: clamp(140px, 18vw, 320px);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-ws-switch {
	display: flex;
	align-items: center;
	gap: 10px;
	flex: none;
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
	white-space: nowrap;
}

.lg-ws-body {
	display: grid;
	grid-template-columns: minmax(0, 1fr) clamp(340px, 26vw, 480px);
	/* One bounded row: both columns get the card's height and scroll privately.
	   Without this the row sizes to the taller pane and overflow-hides it. */
	grid-template-rows: minmax(0, 1fr);
	flex: 1 1 auto;
	min-height: 0;
	overflow: hidden;
}

/* ---- library ---------------------------------------------------------- */

.lg-ws-library {
	display: flex;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
	padding-right: 22px;
	overflow: hidden;
}

.lg-ws-tools {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	margin: 0 0 4px;
}

.lg-ws-tools .lg-we-search {
	flex: 1 1 220px;
	max-width: 420px;
	height: 34px;
}

.lg-ws-tools .lg-chips {
	flex: none;
}

.lg-ws-tools > .lg-button {
	margin-left: auto;
	flex: none;
}

.lg-ws-library .lg-we-grid {
	flex: 1 1 auto;
	min-height: 0;
	max-height: none;
	margin-top: 6px;
	/* The grid is the only thing that scrolls on the left; the gutter stays
	   reserved and the last row keeps 18px of air above the card's bottom edge. */
	padding: 4px 2px 18px;
	overflow-x: hidden;
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-gutter: stable;
	align-content: start;
	grid-template-columns: repeat(auto-fill, minmax(clamp(144px, 10.5vw, 188px), 1fr));
	gap: 14px;
	scrollbar-width: thin;
	scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 28%, transparent) transparent;
}

.lg-ws-library .lg-we-card {
	position: relative;
	gap: 7px;
	padding: 7px;
	border-radius: 13px;
	transition:
		transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
		border-color 200ms ease,
		box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1),
		background 200ms ease;
}

.lg-ws-library .lg-we-card:hover {
	transform: translateY(-2px);
	border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent);
	box-shadow: 0 10px 24px rgba(0, 0, 0, 0.1);
}

.lg-ws-library .lg-we-card[data-selected="on"] {
	border-color: var(--dsw-alias-brand-primary);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-2));
	box-shadow:
		0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 40%, transparent),
		0 10px 26px rgba(0, 0, 0, 0.12);
}

.lg-ws-library .lg-we-card[data-applied="on"] {
	outline: none;
}

.lg-ws-library .lg-we-card[data-applied="on"]::after {
	content: "";
	position: absolute;
	top: 14px;
	right: 14px;
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: var(--dsw-alias-brand-primary);
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent);
	pointer-events: none;
}

/* ---- selected wallpaper detail ---------------------------------------- */

.lg-ws-detail {
	display: flex;
	flex-direction: column;
	min-height: 0;
	/* max-height, not height: the pane is pinned beside the library and scrolls
	   its own content, so picking a wallpaper on the left never moves it. */
	max-height: 100%;
	padding: 0 4px 18px 22px;
	border-left: 0.5px solid var(--dsw-alias-border-l2);
	/* The pane is a fixed-width column: vertical scrolling only, so a wide child
	   can never summon a second scrollbar across the bottom of the card. */
	overflow-x: hidden;
	overflow-y: auto;
	overscroll-behavior: contain;
	scrollbar-gutter: stable;
	scrollbar-width: thin;
	scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 28%, transparent) transparent;
}

.lg-ws-detail-inner {
	display: flex;
	flex-direction: column;
	animation: lg-ws-detail-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes lg-ws-detail-in {
	from {
		opacity: 0;
		transform: translateX(14px);
	}
	to {
		opacity: 1;
		transform: none;
	}
}

.lg-ws-hero {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 2px 2px 16px;
}

.lg-ws-preview {
	position: relative;
	width: 100%;
	height: clamp(150px, 17vw, 220px);
	border-radius: 12px;
	overflow: hidden;
	background: var(--dsw-alias-bg-layer-3);
	box-shadow: inset 0 0 0 0.5px var(--dsw-alias-border-l2);
}

.lg-ws-preview img {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.lg-ws-hero-text {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.lg-ws-name {
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
	margin: 0;
	font-size: 15px;
	line-height: 22px;
	font-weight: 600;
	color: var(--dsw-alias-label-primary);
}

.lg-ws-meta {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
	font-size: 11px;
	line-height: 16px;
	color: var(--dsw-alias-label-secondary);
}

.lg-ws-inuse {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 1px 7px 1px 6px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent);
	color: var(--dsw-alias-brand-primary);
	font-size: 10px;
	line-height: 15px;
	font-weight: 500;
}

.lg-ws-inuse::before {
	content: "";
	width: 5px;
	height: 5px;
	border-radius: 50%;
	background: currentColor;
}

.lg-ws-actions {
	display: flex;
	gap: 8px;
	padding-top: 2px;
}

.lg-ws-apply {
	flex: 1;
	height: 36px;
	border: 0;
	border-radius: 10px;
	background: var(--dsw-alias-brand-primary);
	color: var(--dsw-alias-on-brand, #fff);
	font-size: 13px;
	font-weight: 500;
	cursor: pointer;
	transition: filter 180ms ease, transform 120ms ease, background 180ms ease;
}

.lg-ws-apply:hover:not(:disabled) {
	filter: brightness(1.06);
}

.lg-ws-apply:active:not(:disabled) {
	transform: scale(0.985);
}

.lg-ws-apply:disabled {
	opacity: 0.55;
	cursor: default;
}

.lg-ws-apply[data-applied="on"] {
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent);
	color: var(--dsw-alias-brand-primary);
	opacity: 1;
}

.lg-ws-note {
	margin: 0;
	font-size: 12px;
	line-height: 18px;
	color: var(--dsw-alias-label-secondary);
}

.lg-ws-scripts {
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 8px 0 0;
	font-size: 12px;
	color: var(--dsw-alias-label-secondary);
	cursor: pointer;
	user-select: none;
}

.lg-ws-scripts input {
	accent-color: var(--dsw-alias-brand-primary);
}

.lg-ws-note[data-warn="on"] {
	color: var(--dsw-alias-state-warn-primary);
}

/* ---- exclusive accordion ---------------------------------------------- */

.lg-ws-sec {
	border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-ws-sec-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	width: 100%;
	padding: 14px 2px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--dsw-alias-label-primary);
	font-size: 13px;
	font-weight: 500;
	line-height: 20px;
	text-align: left;
	cursor: pointer;
	transition: color 180ms ease;
}

.lg-ws-sec-head:hover {
	color: var(--dsw-alias-brand-primary);
}

.lg-ws-sec-head-main {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.lg-ws-sec-meta {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 11px;
	font-weight: 400;
	color: var(--dsw-alias-label-secondary);
}

.lg-ws-sec-chevron {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: none;
	width: 16px;
	height: 16px;
	font-size: 16px;
	line-height: 1;
	color: var(--dsw-alias-label-secondary);
	transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease;
}

.lg-ws-sec[data-open="on"] .lg-ws-sec-chevron {
	transform: rotate(90deg);
	color: var(--dsw-alias-brand-primary);
}

/*
 * Height animation without measuring: the body is always mounted, its single
 * grid row goes 0fr -> 1fr. Opening one section closes the others, so the old
 * panel collapses while the new one expands in the same 380ms beat.
 */
.lg-ws-sec-body {
	display: grid;
	grid-template-rows: 0fr;
	transition: grid-template-rows 380ms cubic-bezier(0.22, 1, 0.36, 1);
}

.lg-ws-sec[data-open="on"] .lg-ws-sec-body {
	grid-template-rows: 1fr;
}

.lg-ws-sec-clip {
	overflow: hidden;
	min-height: 0;
	visibility: hidden;
	transition: visibility 0s linear 380ms;
}

.lg-ws-sec[data-open="on"] .lg-ws-sec-clip {
	visibility: visible;
	transition: visibility 0s;
}

.lg-ws-sec-content {
	padding: 0 2px 18px;
	opacity: 0;
	transform: translateY(-6px);
	transition: opacity 200ms ease, transform 340ms cubic-bezier(0.22, 1, 0.36, 1);
}

.lg-ws-sec[data-open="on"] .lg-ws-sec-content {
	opacity: 1;
	transform: none;
	transition-delay: 40ms;
}

.lg-ws-sec .lg-wp-sheet {
	gap: 2px;
	padding: 0;
	border: 0;
	border-radius: 0;
	background: transparent;
}

.lg-ws-sec .lg-wp-sheet > .lg-group-title {
	display: none;
}

.lg-ws-sec .lg-wp-sheet .lg-field:last-child,
.lg-ws-sec .lg-wp-sheet .lg-row:last-child {
	border-bottom-color: transparent;
}

.lg-ws-sec .lg-modes {
	grid-template-columns: repeat(2, minmax(0, 1fr));
}

.lg-ws-file {
	display: flex;
	align-items: flex-end;
	flex-direction: column;
	gap: 10px;
	padding-top: 2px;
}

.lg-ws-file .lg-hint {
	word-break: break-all;
}

.lg-ws-empty {
	display: flex;
	flex: 1;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 12px;
	padding: 48px 20px;
	text-align: center;
	color: var(--dsw-alias-label-secondary);
}

.lg-ws-empty-mark {
	display: grid;
	grid-template-columns: repeat(2, 24px);
	gap: 4px;
	opacity: 0.5;
}

.lg-ws-empty-mark i {
	display: block;
	width: 24px;
	height: 17px;
	border: 1px dashed currentColor;
	border-radius: 4px;
}

.lg-ws-empty p {
	max-width: 250px;
	margin: 0;
	font-size: 12px;
	line-height: 18px;
}

@media (min-width: 1800px) {
	.lg-ws-body {
		/* Wider screens reveal more of the selected wallpaper, never less. */
		grid-template-columns: minmax(0, 1fr) clamp(480px, 26vw, 560px);
	}

	.lg-ws-library .lg-we-grid {
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 16px;
	}

	.lg-ws-preview {
		height: 240px;
	}
}

@media (max-width: 1100px) {
	/* One column: the two panes stack, so the page itself scrolls again. */
	.lg-page-body[data-tab="wallpaper"] {
		overflow-y: auto;
	}

	.lg-page-body[data-tab="wallpaper"] > .lg-branch-body {
		display: block;
	}

	.lg-page-body[data-tab="wallpaper"] > .lg-branch-body > .lg-ws {
		min-height: 560px;
	}

	.lg-ws {
		height: auto;
	}

	.lg-ws-panel[data-kind="wallpaper"] {
		overflow-y: auto;
	}

	.lg-ws-body {
		overflow: visible;
	}

	.lg-ws-head {
		flex-direction: column;
		gap: 10px;
	}

	.lg-ws-head-side {
		width: 100%;
		justify-content: space-between;
		flex-wrap: wrap;
	}

	.lg-ws-body {
		grid-template-columns: minmax(0, 1fr);
	}

	.lg-ws-library {
		padding-right: 0;
	}

	.lg-ws-library .lg-we-grid {
		max-height: 52vh;
	}

	.lg-ws-detail {
		padding: 18px 2px 0;
		border-left: 0;
		border-top: 0.5px solid var(--dsw-alias-border-l2);
	}
}

@media (prefers-reduced-motion: reduce) {
	.lg-ws-library .lg-we-card,
	.lg-ws-detail-inner,
	.lg-ws-sec-chevron,
	.lg-ws-sec-body,
	.lg-ws-sec-content {
		transition: none;
		animation: none;
	}
}

/*
 * Liquid-glass settings reuse the wallpaper workspace's visual language: one
 * full-height frosted surface instead of a stack of separate cards. The two
 * columns are purely presentational — every control keeps its own binding and
 * copy. Left: appearance + colour modes; right: renderer settings.
 */
.lg-page-body[data-tab="glass"] {
	overflow: hidden;
}

.lg-page-body[data-tab="glass"] > .lg-branch-body {
	display: grid;
	grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
	align-items: start;
	gap: clamp(24px, 3vw, 46px);
	flex: 1 1 auto;
	min-height: 0;
	padding: 18px clamp(18px, 2vw, 28px) 22px;
	border: 0.5px solid var(--dsw-alias-border-l1);
	border-radius: 16px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 88%, transparent);
	-webkit-backdrop-filter: blur(24px) saturate(1.18);
	backdrop-filter: blur(24px) saturate(1.18);
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
	overflow-y: auto;
	scrollbar-width: thin;
	scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 28%, transparent) transparent;
}

.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group {
	grid-column: 1;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 0;
	background: transparent;
	-webkit-backdrop-filter: none;
	backdrop-filter: none;
	box-shadow: none;
}


/* A dedicated card for the theme's upscaler pipeline. Separate from the
   renderer list so it gets its own surface and badge instead of three cramped
   rows inside "render". Still translucent glass, never an opaque slab. */
.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-upscale-card,
.lg-ws-uni-upscale > .lg-upscale-card {
	grid-column: 1 / -1;
	grid-row: 3;
	margin-top: 2px;
	padding: clamp(16px, 1.7vw, 22px) clamp(18px, 2vw, 26px) clamp(16px, 1.6vw, 20px);
	border: 0.5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, var(--dsw-alias-border-l1));
	border-radius: 14px;
	background:
		linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent), transparent 55%),
		color-mix(in srgb, var(--dsw-alias-bg-overlay) 58%, transparent);
	box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 18%, transparent);
}

.lg-ws-uni-upscale > .lg-upscale-card {
	box-sizing: border-box;
	margin: 0;
	width: 100%;
}

.lg-upscale-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16px;
	margin-bottom: 14px;
}

.lg-upscale-head .lg-group-title {
	margin: 0;
	padding: 0;
	border-bottom: 0;
	font-size: 15px;
	line-height: 22px;
}

.lg-upscale-head .lg-group-hint {
	margin: 4px 0 0;
	max-width: 68ch;
}

.lg-upscale-badge {
	flex: none;
	padding: 3px 10px;
	border: 0.5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, transparent);
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
	color: var(--dsw-alias-brand-primary);
	font-size: 11px;
	line-height: 18px;
	font-weight: 600;
	letter-spacing: 0.02em;
	white-space: nowrap;
}

.lg-upscale-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 18px clamp(18px, 2.2vw, 32px);
	align-items: start;
}

.lg-upscale-grid > .lg-row {
	flex-direction: column;
	align-items: stretch;
	gap: 7px;
	min-width: 0;
}

.lg-upscale-grid > .lg-row > .lg-label {
	flex-direction: column;
	align-items: flex-start;
	gap: 2px;
}

.lg-upscale-grid > .lg-row .lg-select {
	width: 100%;
}

.lg-upscale-grid > .lg-group-hint {
	grid-column: 1 / -1;
	margin: 0;
}

@media (max-width: 1240px) {
	.lg-upscale-grid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (max-width: 1100px) {
	.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-upscale-card {
		padding: 16px 0 0;
		border: 0;
		border-top: 0.5px solid var(--dsw-alias-border-l2);
		border-radius: 0;
		background: transparent;
		box-shadow: none;
	}

	.lg-upscale-grid {
		grid-template-columns: 1fr;
	}

	.lg-upscale-head {
		flex-direction: column;
		gap: 8px;
	}
}

/* Two appearance stacks on the left, all renderer settings on the right. */
.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group:nth-child(1) {
	grid-row: 1;
}

.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group:nth-child(2) {
	grid-row: 2;
}

.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group:nth-child(3) {
	grid-column: 2;
	grid-row: 1 / span 2;
	padding-left: clamp(22px, 2.4vw, 40px);
	border-left: 0.5px solid var(--dsw-alias-border-l2);
}

.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group > .lg-group-title {
	margin-top: 0;
	padding-bottom: 10px;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2);
	font-size: 15px;
	line-height: 22px;
	font-weight: 600;
}

.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group:nth-child(2) {
	padding-top: 22px;
}

@media (max-width: 1100px) {
	.lg-page-body[data-tab="glass"] {
		overflow-y: auto;
	}

	.lg-page-body[data-tab="glass"] > .lg-branch-body {
		display: block;
		flex: none;
		overflow: visible;
		min-height: 0;
	}

	.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group {
		margin: 0 0 24px;
	}

	.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group:last-child {
		margin-bottom: 0;
	}

	.lg-page-body[data-tab="glass"] > .lg-branch-body > .lg-group:nth-child(3) {
		padding-top: 22px;
		padding-left: 0;
		border-left: 0;
		border-top: 0.5px solid var(--dsw-alias-border-l2);
	}
}

/* ---------------------------------------------------------------------------
   Dynamic Island overlay
   ---------------------------------------------------------------------------
   The overlay slot is click-through; only the pill and the open panel opt back
   into pointer events. The island deliberately sits below the glass edge and
   warning layers so an open settings sheet still wins.
--------------------------------------------------------------------------- */
.lg-island-root {
	position: fixed;
	top: 10px;
	left: 50%;
	z-index: 2147482000;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	width: max-content;
	max-width: calc(100vw - 20px);
	transform: translateX(-50%);
	pointer-events: none;
	-webkit-app-region: no-drag;
	color: var(--dsw-alias-label-primary);
	font: inherit;
	-webkit-font-smoothing: antialiased;
}

.lg-island-pill {
	pointer-events: auto;
	-webkit-app-region: no-drag;
	display: flex;
	align-items: center;
	gap: 9px;
	box-sizing: border-box;
	min-height: 32px;
	padding: 5px 13px 5px 7px;
	border: 0.5px solid color-mix(in srgb, var(--dsw-alias-border-l4, rgba(255, 255, 255, 0.32)) 82%, transparent);
	border-radius: 999px;
	background:
		linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0.03)),
		color-mix(in srgb, var(--dsw-alias-bg-layer-1, #11151d) 72%, transparent);
	box-shadow:
		0 10px 30px rgba(0, 0, 0, 0.24),
		inset 0 1px 0 rgba(255, 255, 255, 0.24),
		inset 0 -1px 0 rgba(0, 0, 0, 0.18);
	backdrop-filter: blur(24px) saturate(1.45);
	-webkit-backdrop-filter: blur(24px) saturate(1.45);
	color: inherit;
	font: inherit;
	text-align: left;
	cursor: pointer;
	user-select: none;
	transition:
		width 0.34s cubic-bezier(0.22, 1.2, 0.36, 1),
		min-height 0.34s cubic-bezier(0.22, 1.2, 0.36, 1),
		padding 0.34s cubic-bezier(0.22, 1.2, 0.36, 1),
		border-radius 0.34s cubic-bezier(0.22, 1.2, 0.36, 1),
		transform 0.22s ease,
		box-shadow 0.22s ease;
}

.lg-island-pill:hover {
	box-shadow:
		0 14px 38px rgba(0, 0, 0, 0.3),
		inset 0 1px 0 rgba(255, 255, 255, 0.3),
		inset 0 -1px 0 rgba(0, 0, 0, 0.2);
	transform: translateY(-1px);
}

.lg-island-pill:active {
	transform: translateY(0) scale(0.985);
}

.lg-island-pill[data-form="dormant"] {
	min-width: 118px;
	max-width: 210px;
	min-height: 32px;
}

.lg-island-pill[data-form="compact"] {
	min-width: 212px;
	max-width: 330px;
	min-height: 36px;
}

.lg-island-pill[data-form="expanded"] {
	width: 100%;
	min-width: 312px;
	min-height: 40px;
	border-radius: 18px;
	padding-right: 15px;
}

.lg-island-live {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex: 0 0 auto;
	width: 22px;
	height: 22px;
	border-radius: 50%;
	background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 20%, transparent);
	color: var(--dsw-alias-brand-primary, #4d6bfe);
	transition: background 0.25s ease, color 0.25s ease;
}

.lg-island-live[data-state="offline"] {
	background: color-mix(in srgb, #f0a03c 18%, transparent);
	color: #f0a03c;
}

.lg-island-whale {
	position: relative;
	display: block;
	width: 13px;
	height: 10px;
	border-radius: 60% 55% 50% 48%;
	background: currentColor;
	opacity: 0.92;
}

.lg-island-whale::before {
	content: "";
	position: absolute;
	top: 2.4px;
	right: 2px;
	width: 1.6px;
	height: 1.6px;
	border-radius: 50%;
	background: rgba(8, 12, 20, 0.82);
}

.lg-island-whale::after {
	content: "";
	position: absolute;
	right: -4px;
	bottom: 1.5px;
	width: 5px;
	height: 4px;
	border-radius: 0 60% 60% 0;
	background: currentColor;
	transform: rotate(-16deg);
}

.lg-island-pill[data-form="compact"] .lg-island-whale,
.lg-island-pill[data-form="expanded"] .lg-island-whale {
	animation: lg-island-breathe 1.9s ease-in-out infinite;
}

.lg-island-offline-mark {
	position: absolute;
	right: -2px;
	bottom: -2px;
	width: 7px;
	height: 7px;
	border: 1.5px solid var(--dsw-alias-bg-layer-1, #11151d);
	border-radius: 50%;
	background: #f0a03c;
}

.lg-island-copy {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
	max-width: 224px;
	overflow: hidden;
}

.lg-island-eyebrow {
	overflow: hidden;
	color: var(--dsw-alias-label-secondary);
	font-size: 9.5px;
	font-weight: 600;
	letter-spacing: 0.08em;
	line-height: 1.1;
	text-overflow: ellipsis;
	text-transform: uppercase;
	white-space: nowrap;
}

.lg-island-title {
	overflow: hidden;
	color: var(--dsw-alias-label-primary);
	font-size: 12px;
	font-weight: 600;
	line-height: 1.25;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-pill[data-form="dormant"] .lg-island-title {
	font-weight: 500;
}

.lg-island-badge {
	flex: 0 0 auto;
	min-width: 18px;
	padding: 1px 5px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 22%, transparent);
	color: var(--dsw-alias-brand-primary, #4d6bfe);
	font-size: 10px;
	font-weight: 700;
	line-height: 1.5;
	text-align: center;
}

.lg-island-chevron {
	flex: 0 0 auto;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 11px;
	line-height: 1;
	transition: transform 0.25s ease;
}

.lg-island-pill[data-form="expanded"] .lg-island-chevron {
	transform: rotate(180deg);
}

.lg-island-panel {
	pointer-events: auto;
	-webkit-app-region: no-drag;
	display: flex;
	flex-direction: column;
	gap: 9px;
	box-sizing: border-box;
	width: min(354px, calc(100vw - 20px));
	max-height: min(72vh, 620px);
	padding: 11px;
	overflow: auto;
	overscroll-behavior: contain;
	border: 0.5px solid color-mix(in srgb, var(--dsw-alias-border-l4, rgba(255, 255, 255, 0.3)) 82%, transparent);
	border-radius: 20px;
	background:
		linear-gradient(180deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.015)),
		color-mix(in srgb, var(--dsw-alias-bg-layer-1, #11151d) 82%, transparent);
	box-shadow:
		0 26px 70px rgba(0, 0, 0, 0.34),
		inset 0 1px 0 rgba(255, 255, 255, 0.2);
	backdrop-filter: blur(34px) saturate(1.5);
	-webkit-backdrop-filter: blur(34px) saturate(1.5);
	color: var(--dsw-alias-label-primary);
	font-size: 12px;
	scrollbar-width: thin;
	animation: lg-island-panel-in 0.34s cubic-bezier(0.22, 1.2, 0.36, 1);
}

.lg-island-panel-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 8px;
	padding: 1px 2px 7px;
	border-bottom: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.12));
}

.lg-island-brand {
	display: flex;
	align-items: center;
	gap: 7px;
	min-width: 0;
}

.lg-island-mark {
	width: 9px;
	height: 9px;
	border-radius: 50%;
	background: var(--dsw-alias-brand-primary, #4d6bfe);
	box-shadow: 0 0 0 4px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 16%, transparent);
}

.lg-island-brand strong {
	font-size: 12.5px;
	font-weight: 700;
	letter-spacing: 0.01em;
}

.lg-island-summary {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	flex-wrap: wrap;
	gap: 4px;
}

.lg-island-chip {
	padding: 2px 6px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.08)) 66%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 9.5px;
	font-weight: 600;
	white-space: nowrap;
}

.lg-island-chip[data-tone="active"] {
	background: color-mix(in srgb, #46c07a 18%, transparent);
	color: #46c07a;
}

.lg-island-chip[data-tone="warning"] {
	background: color-mix(in srgb, #f0a03c 20%, transparent);
	color: #f0a03c;
}

.lg-island-link {
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--dsw-alias-label-secondary);
	font: inherit;
	font-size: 10px;
	cursor: pointer;
}

.lg-island-link:hover {
	color: var(--dsw-alias-label-primary);
	text-decoration: underline;
}

.lg-island-link:disabled {
	cursor: default;
	opacity: 0.55;
}

.lg-island-mini {
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9.5px;
	font-weight: 500;
	white-space: nowrap;
}

.lg-island-code {
	margin-left: auto;
	padding: 1px 5px;
	border-radius: 5px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.08)) 70%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 9.5px;
	white-space: nowrap;
}

.lg-island-action {
	display: flex;
	flex-direction: column;
	gap: 7px;
	padding: 10px;
	border: 0.5px solid color-mix(in srgb, #f0a03c 34%, transparent);
	border-radius: 13px;
	background:
		linear-gradient(135deg, rgba(240, 160, 60, 0.13), rgba(240, 160, 60, 0.03)),
		color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.05)) 78%, transparent);
}

.lg-island-action[data-tone="question"] {
	border-color: color-mix(in srgb, #5b9dff 38%, transparent);
	background:
		linear-gradient(135deg, rgba(91, 157, 255, 0.13), rgba(91, 157, 255, 0.03)),
		color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.05)) 78%, transparent);
}

.lg-island-action[data-tone="focus"] {
	border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 38%, transparent);
	background:
		linear-gradient(135deg, rgba(77, 107, 254, 0.14), rgba(77, 107, 254, 0.03)),
		color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.05)) 78%, transparent);
}

.lg-island-action-head,
.lg-island-card-head {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.lg-island-action-head strong,
.lg-island-card-head strong {
	font-size: 11.5px;
	font-weight: 700;
}

.lg-island-icon {
	flex: 0 0 auto;
	color: currentColor;
	opacity: 0.86;
}

.lg-island-action[data-tone="approval"] .lg-island-icon {
	color: #f0a03c;
}

.lg-island-action[data-tone="question"] .lg-island-icon {
	color: #5b9dff;
}

.lg-island-action[data-tone="focus"] .lg-island-icon {
	color: var(--dsw-alias-brand-primary, #4d6bfe);
}

.lg-island-action-detail {
	margin: 0;
	color: var(--dsw-alias-label-secondary);
	font-size: 11px;
	line-height: 1.45;
	white-space: pre-wrap;
	word-break: break-word;
}

.lg-island-action-id {
	margin: 0;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 9px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.lg-island-actions {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
}

.lg-island-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-height: 27px;
	padding: 4px 10px;
	border: 0.5px solid var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.18));
	border-radius: 8px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.08)) 74%, transparent);
	color: var(--dsw-alias-label-primary);
	font: inherit;
	font-size: 11px;
	font-weight: 600;
	cursor: pointer;
	transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}

.lg-island-btn:hover {
	border-color: var(--dsw-alias-border-l4, rgba(255, 255, 255, 0.3));
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.1)) 88%, transparent);
}

.lg-island-btn:active {
	transform: scale(0.97);
}

.lg-island-btn:disabled {
	cursor: default;
	opacity: 0.5;
}

.lg-island-btn[data-variant="primary"] {
	border-color: transparent;
	background: var(--dsw-alias-brand-primary, #4d6bfe);
	color: #fff;
}

.lg-island-btn[data-variant="danger"] {
	border-color: color-mix(in srgb, #e05b5b 55%, transparent);
	background: color-mix(in srgb, #e05b5b 16%, transparent);
	color: #ff9a9a;
}

.lg-island-note {
	margin: 0;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9.5px;
	line-height: 1.45;
}

.lg-island-warn {
	margin: 0;
	color: #f0a03c;
	font-size: 10px;
	line-height: 1.45;
}

.lg-island-error {
	margin: 0;
	color: #ff8d8d;
	font-size: 10px;
	line-height: 1.45;
	word-break: break-word;
}

.lg-island-confirm {
	display: flex;
	flex-direction: column;
	gap: 7px;
	padding: 8px;
	border-radius: 9px;
	background: color-mix(in srgb, #e05b5b 10%, transparent);
}

.lg-island-question {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.lg-island-question-header {
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9.5px;
	font-weight: 700;
	letter-spacing: 0.06em;
	text-transform: uppercase;
}

.lg-island-question-text {
	margin: 0;
	font-size: 11.5px;
	font-weight: 600;
	line-height: 1.4;
}

.lg-island-options {
	display: flex;
	flex-wrap: wrap;
	gap: 5px;
}

.lg-island-option {
	padding: 4px 8px;
	border: 0.5px solid var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.18));
	border-radius: 7px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.07)) 62%, transparent);
	color: var(--dsw-alias-label-primary);
	font: inherit;
	font-size: 10.5px;
	cursor: pointer;
}

.lg-island-option[data-on="true"] {
	border-color: var(--dsw-alias-brand-primary, #4d6bfe);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 20%, transparent);
	color: var(--dsw-alias-brand-primary, #4d6bfe);
}

.lg-island-input {
	box-sizing: border-box;
	width: 100%;
	min-height: 27px;
	padding: 4px 8px;
	border: 0.5px solid var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.18));
	border-radius: 7px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.04)) 82%, transparent);
	color: var(--dsw-alias-label-primary);
	font: inherit;
	font-size: 11px;
	outline: none;
}

.lg-island-input:focus {
	border-color: var(--dsw-alias-brand-primary, #4d6bfe);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 20%, transparent);
}

.lg-island-card {
	display: flex;
	flex-direction: column;
	gap: 7px;
	padding: 9px 10px;
	border: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.12));
	border-radius: 12px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.04)) 64%, transparent);
}

.lg-island-card-head {
	justify-content: space-between;
}

.lg-island-metrics {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 6px;
}

.lg-island-metric {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
	padding: 5px 6px;
	border-radius: 7px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.06)) 58%, transparent);
}

.lg-island-metric span {
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 8.5px;
	letter-spacing: 0.04em;
	text-transform: uppercase;
	white-space: nowrap;
}

.lg-island-metric strong {
	overflow: hidden;
	color: var(--dsw-alias-label-primary);
	font-size: 13px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-metric small {
	overflow: hidden;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 8.5px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-context {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.lg-island-bar {
	position: relative;
	height: 4px;
	overflow: hidden;
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.08)) 80%, transparent);
}

.lg-island-bar > span {
	display: block;
	height: 100%;
	border-radius: inherit;
	background: #46c07a;
	transition: width 0.3s ease;
}

.lg-island-bar[data-health="yellow"] > span {
	background: #f0a03c;
}

.lg-island-bar[data-health="red"] > span {
	background: #e05b5b;
}

.lg-island-context-text {
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9px;
	font-variant-numeric: tabular-nums;
}

.lg-island-list {
	display: flex;
	flex-direction: column;
	gap: 5px;
}

.lg-island-session {
	display: flex;
	flex-direction: column;
	gap: 5px;
	padding: 7px 8px;
	border: 0.5px solid transparent;
	border-radius: 10px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.04)) 55%, transparent);
	cursor: pointer;
	transition: background 0.16s ease, border-color 0.16s ease;
}

.lg-island-session:hover {
	border-color: var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.18));
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.08)) 66%, transparent);
}

.lg-island-session[data-current="true"] {
	border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 42%, transparent);
}

.lg-island-session-head {
	display: flex;
	align-items: center;
	gap: 5px;
	min-width: 0;
}

.lg-island-session-title {
	overflow: hidden;
	flex: 1 1 auto;
	font-size: 11px;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-session-status {
	flex: 0 0 auto;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9px;
	white-space: nowrap;
}

.lg-island-session[data-status="awaiting_approval"] .lg-island-session-status,
.lg-island-session[data-status="awaiting_input"] .lg-island-session-status {
	color: #f0a03c;
}

.lg-island-session[data-status="failed"] .lg-island-session-status {
	color: #ff8d8d;
}

.lg-island-session-meta {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 3px 8px;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9px;
	font-variant-numeric: tabular-nums;
}

.lg-island-tool {
	max-width: 46%;
	overflow: hidden;
	padding: 0 5px;
	border-radius: 4px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.08)) 66%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-subagents {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
	padding-left: 4px;
}

.lg-island-subagent {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 1px 5px;
	border-radius: 5px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.07)) 54%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 9px;
}

.lg-island-dot {
	display: inline-block;
	flex: 0 0 auto;
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--dsw-alias-label-tertiary, #7b8494);
}

.lg-island-dot[data-tone="active"] {
	background: #46c07a;
	box-shadow: 0 0 0 3px color-mix(in srgb, #46c07a 16%, transparent);
	animation: lg-island-dot-pulse 1.6s ease-in-out infinite;
}

.lg-island-dot[data-tone="thinking"] {
	background: #5b9dff;
}

.lg-island-dot[data-tone="awaiting_approval"],
.lg-island-dot[data-tone="awaiting_input"],
.lg-island-dot[data-tone="warning"] {
	background: #f0a03c;
}

.lg-island-dot[data-tone="failed"],
.lg-island-dot[data-tone="error"] {
	background: #e05b5b;
}

.lg-island-empty {
	margin: 0;
	padding: 12px 8px;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 10px;
	text-align: center;
}

.lg-island-cards {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 7px;
}

.lg-island-cap {
	display: flex;
	flex-direction: column;
	gap: 3px;
}

.lg-island-cap-title {
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 8.5px;
	font-weight: 700;
	letter-spacing: 0.08em;
	text-transform: uppercase;
}

.lg-island-cap-item {
	display: flex;
	align-items: center;
	gap: 5px;
	min-width: 0;
	font-size: 9.5px;
}

.lg-island-cap-name {
	overflow: hidden;
	flex: 1 1 auto;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-cap-line {
	display: flex;
	flex-wrap: wrap;
	gap: 3px 8px;
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 9px;
}

.lg-island-focus-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 4px;
	color: var(--dsw-alias-label-secondary);
	font-size: 9.5px;
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 4px 8px;
	padding-top: 6px;
	border-top: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.12));
	color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
	font-size: 8.5px;
}

.lg-island-strict {
	position: fixed;
	inset: 0;
	z-index: 2147483100;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	padding: 24px;
	background:
		radial-gradient(circle at 50% 30%, rgba(77, 107, 254, 0.2), transparent 52%),
		rgba(5, 7, 11, 0.88);
	backdrop-filter: blur(20px) saturate(0.8);
	-webkit-backdrop-filter: blur(20px) saturate(0.8);
	color: #f4f6fb;
	pointer-events: auto;
	animation: lg-island-fade-in 0.3s ease;
}

.lg-island-strict-inner {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12px;
	max-width: 560px;
	text-align: center;
}

.lg-island-strict-mark {
	width: 38px;
	height: 38px;
	border: 2px solid rgba(255, 255, 255, 0.4);
	border-radius: 50%;
	box-shadow: 0 0 0 9px rgba(255, 255, 255, 0.06);
}

.lg-island-strict-mark::before {
	content: "";
	display: block;
	width: 2px;
	height: 13px;
	margin: 7px auto 0;
	border-radius: 2px;
	background: rgba(255, 255, 255, 0.7);
}

.lg-island-strict h2 {
	margin: 0;
	font-size: 22px;
	font-weight: 700;
	letter-spacing: 0.01em;
}

.lg-island-strict-body {
	max-width: 440px;
	margin: 0;
	color: rgba(244, 246, 251, 0.7);
	font-size: 12.5px;
	line-height: 1.55;
}

.lg-island-strict-list {
	display: flex;
	flex-direction: column;
	gap: 5px;
	box-sizing: border-box;
	width: 100%;
	max-height: 38vh;
	padding: 9px;
	overflow: auto;
	border: 0.5px solid rgba(255, 255, 255, 0.14);
	border-radius: 12px;
	background: rgba(255, 255, 255, 0.05);
	text-align: left;
}

.lg-island-strict-row {
	display: flex;
	align-items: center;
	gap: 7px;
	padding: 4px 2px;
	font-size: 11px;
}

.lg-island-strict-name {
	overflow: hidden;
	flex: 1 1 auto;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-strict-status {
	color: rgba(244, 246, 251, 0.55);
	font-size: 9.5px;
	white-space: nowrap;
}

.lg-island-strict-time {
	min-width: 42px;
	color: rgba(244, 246, 251, 0.75);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 9.5px;
	text-align: right;
}

.lg-island-strict-actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
}

.lg-island-strict .lg-island-btn {
	border-color: rgba(255, 255, 255, 0.2);
	background: rgba(255, 255, 255, 0.1);
	color: #f4f6fb;
}

.lg-island-strict .lg-island-btn[data-variant="danger"] {
	border-color: rgba(224, 91, 91, 0.6);
	background: rgba(224, 91, 91, 0.22);
}

.lg-island-strict-foot {
	margin: 0;
	color: rgba(244, 246, 251, 0.42);
	font-size: 9.5px;
}


/* ---------------------------------------------------------------------------
   Dynamic Island — liquid-glass v2
   Smoked optical glass, white specular rim, status-tinted live signal. The
   old block above remains as the structural fallback; this layer owns the
   final look so the island reads as one continuous piece of glass instead
   of a gray notification pill.
--------------------------------------------------------------------------- */
.lg-island-root {
	/* No local --dsw-alias-* overrides here. The island is a sibling of the
	   app chrome and must inherit the same adaptive glass tokens, otherwise
	   its "glass" is a private dark palette and stops following the wallpaper. */
	top: 12px;
	gap: 9px;
	color: var(--island-ink, inherit);
	/* Concept geometry: size scales the whole overlay (pill, panel, deck)
	   as a visual transform — layout and hit-testing never reflow. */
	scale: var(--island-scale, 1);
}

/* Position overrides: left / right drop the centering translate and anchor
   the capsule (with its expanded panel) to the chosen screen edge instead. */
.lg-island-root[data-position="left"] {
	left: 12px;
	align-items: flex-start;
	transform: none;
}

.lg-island-root[data-position="right"] {
	left: auto;
	right: 12px;
	align-items: flex-end;
	transform: none;
}

/* Motion budget. "reduced" keeps state changes visible but snaps them short;
   "off" removes every transition and animation. The deck wheel snaps under
   both (see IslandV2Deck.kick); prefers-reduced-motion still wins on its own. */
.lg-island-root[data-anim="reduced"] *,
.lg-island-root[data-anim="reduced"] *::before,
.lg-island-root[data-anim="reduced"] *::after {
	transition-duration: 0.08s !important;
	animation-duration: 0.08s !important;
}

.lg-island-root[data-anim="off"] *,
.lg-island-root[data-anim="off"] *::before,
.lg-island-root[data-anim="off"] *::after {
	transition: none !important;
	animation: none !important;
}

.lg-island-pill {
	position: relative;
	isolation: isolate;
	display: flex;
	align-items: center;
	gap: 10px;
	box-sizing: border-box;
	min-height: 40px;
	padding: 6px 15px 6px 6px;
	overflow: hidden;
	border: 0;
	border-radius: 999px;
	background:
		radial-gradient(120% 170% at 12% -80%, rgba(255, 255, 255, 0.44), rgba(255, 255, 255, 0.04) 48%, transparent 62%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.015) 50%, rgba(255, 255, 255, 0.055)),
		rgba(11, 15, 23, 0.55);
	box-shadow:
		0 22px 54px rgba(2, 5, 11, 0.33),
		0 4px 16px rgba(2, 5, 11, 0.17),
		inset 0 1px 0 rgba(255, 255, 255, 0.68),
		inset 0 -1px 0 rgba(255, 255, 255, 0.1),
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.34);
	backdrop-filter: blur(42px) saturate(1.85) brightness(1.03);
	-webkit-backdrop-filter: blur(42px) saturate(1.85) brightness(1.03);
	color: var(--island-ink);
	font: inherit;
	text-align: left;
	cursor: pointer;
	user-select: none;
	transition:
		transform 0.26s cubic-bezier(0.2, 1.3, 0.3, 1),
		box-shadow 0.26s ease,
		background-color 0.26s ease;
}

.lg-island-pill::before {
	content: "";
	position: absolute;
	inset: 0;
	z-index: 0;
	border-radius: inherit;
	background:
		linear-gradient(112deg, transparent 10%, rgba(255, 255, 255, 0.2) 31%, rgba(255, 255, 255, 0.02) 43%, transparent 59%),
		radial-gradient(100% 90% at 50% -45%, rgba(255, 255, 255, 0.3), transparent 64%);
	opacity: 0.9;
	pointer-events: none;
}

.lg-island-pill::after {
	content: "";
	position: absolute;
	right: 13%;
	bottom: 0;
	left: 13%;
	z-index: 2;
	height: 1px;
	background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--island-accent) 62%, transparent), transparent);
	opacity: 0.85;
	pointer-events: none;
}

.lg-island-pill > * {
	position: relative;
	z-index: 1;
}

.lg-island-pill:hover {
	transform: translateY(-1px) scale(1.008);
	box-shadow:
		0 26px 64px rgba(2, 5, 11, 0.4),
		0 6px 20px rgba(2, 5, 11, 0.2),
		inset 0 1px 0 rgba(255, 255, 255, 0.8),
		inset 0 -1px 0 rgba(255, 255, 255, 0.12),
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.42),
		0 0 30px color-mix(in srgb, var(--island-accent) 20%, transparent);
}

.lg-island-pill:active {
	transform: translateY(0) scale(0.992);
}

.lg-island-pill:focus-visible {
	outline: 2px solid color-mix(in srgb, var(--island-accent) 72%, white);
	outline-offset: 3px;
}

.lg-island-pill[data-form="dormant"] {
	min-width: 0;
	max-width: 224px;
	min-height: 36px;
	padding: 4px 13px 4px 5px;
	gap: 8px;
}

.lg-island-pill[data-form="compact"] {
	min-width: 238px;
	max-width: min(366px, calc(100vw - 24px));
	min-height: 40px;
}

.lg-island-pill[data-form="dormant"] .lg-island-live {
	width: 24px;
	height: 24px;
}

.lg-island-pill[data-form="dormant"] .lg-island-copy {
	max-width: 180px;
}

.lg-island-pill[data-form="dormant"] .lg-island-title {
	color: var(--island-ink-2);
	font-size: 11.5px;
	font-weight: 500;
}

/* One card, not a pill above a dropdown: when the island opens the panel is
   the island. The panel carries its own title and collapse affordance. */
.lg-island-root[data-expanded="true"] .lg-island-pill {
	display: none;
}

.lg-island-pill[data-status="thinking"] {
	--island-accent: #8fb7ff;
}

.lg-island-pill[data-status="tool_running"] {
	--island-accent: #6ee7b7;
}

.lg-island-pill[data-status="awaiting_approval"],
.lg-island-pill[data-status="awaiting_input"] {
	--island-accent: #ffc46b;
}

.lg-island-pill[data-status="failed"] {
	--island-accent: #ff8f9e;
}

.lg-island-pill[data-status="completed"] {
	--island-accent: #8fe7b8;
}

.lg-island-pill[data-status="idle"] {
	--island-accent: #b9c6dc;
}

.lg-island-live {
	width: 28px;
	height: 28px;
	border: 0;
	background:
		radial-gradient(circle at 34% 24%, rgba(255, 255, 255, 0.98), rgba(255, 255, 255, 0.3) 27%, transparent 58%),
		color-mix(in srgb, var(--island-accent) 17%, rgba(255, 255, 255, 0.06));
	box-shadow:
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.42),
		inset 0 -6px 12px rgba(0, 0, 0, 0.28),
		0 0 20px color-mix(in srgb, var(--island-accent) 25%, transparent);
	color: color-mix(in srgb, var(--island-accent) 42%, white);
}

.lg-island-live[data-state="offline"] {
	background:
		radial-gradient(circle at 34% 24%, rgba(255, 255, 255, 0.9), rgba(255, 255, 255, 0.2) 28%, transparent 58%),
		rgba(255, 196, 107, 0.14);
	color: #ffd08a;
	box-shadow:
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.36),
		inset 0 -6px 12px rgba(0, 0, 0, 0.25),
		0 0 18px rgba(255, 196, 107, 0.22);
}

.lg-island-offline-mark {
	right: -2px;
	bottom: -2px;
	width: 7px;
	height: 7px;
	border: 1.5px solid rgba(16, 20, 28, 0.9);
	background: #ffc46b;
	box-shadow: 0 0 8px rgba(255, 196, 107, 0.72);
}

.lg-island-signal {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 2px;
	width: 14px;
	height: 13px;
	filter: drop-shadow(0 0 5px color-mix(in srgb, var(--island-accent) 48%, transparent));
}

.lg-island-signal i {
	display: block;
	width: 2px;
	height: 6px;
	border-radius: 999px;
	background: currentColor;
	opacity: 0.96;
	transform-origin: center;
}

.lg-island-signal i:nth-child(2) {
	height: 11px;
}

.lg-island-signal i:nth-child(3) {
	height: 8px;
}

@keyframes lg-island-signal {
	0%, 100% { transform: scaleY(0.55); opacity: 0.62; }
	50% { transform: scaleY(1); opacity: 1; }
}

.lg-island-pill[data-status="thinking"] .lg-island-signal i,
.lg-island-pill[data-status="tool_running"] .lg-island-signal i {
	animation: lg-island-signal 1.15s ease-in-out infinite;
}

.lg-island-pill[data-status="thinking"] .lg-island-signal i:nth-child(2),
.lg-island-pill[data-status="tool_running"] .lg-island-signal i:nth-child(2) {
	animation-delay: 0.13s;
}

.lg-island-pill[data-status="thinking"] .lg-island-signal i:nth-child(3),
.lg-island-pill[data-status="tool_running"] .lg-island-signal i:nth-child(3) {
	animation-delay: 0.26s;
}

.lg-island-copy {
	gap: 2px;
	max-width: 260px;
}

.lg-island-eyebrow {
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-weight: 600;
	letter-spacing: 0.1em;
	line-height: 1.2;
}

.lg-island-title {
	color: var(--island-ink);
	font-size: 12.5px;
	font-weight: 600;
	letter-spacing: -0.005em;
	line-height: 1.18;
}

.lg-island-badge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 20px;
	height: 18px;
	padding: 0 6px;
	border: 0.5px solid rgba(255, 255, 255, 0.2);
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.12);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24);
	color: var(--island-ink);
	font-size: 9.5px;
	font-weight: 600;
	line-height: 1;
}

.lg-island-chevron {
	position: relative;
	width: 9px;
	height: 9px;
	color: var(--island-ink-3);
	font-size: 0;
	line-height: 1;
	opacity: 0.8;
}

.lg-island-chevron::before {
	content: "";
	position: absolute;
	top: 1px;
	left: 1px;
	width: 5px;
	height: 5px;
	border-right: 1.2px solid currentColor;
	border-bottom: 1.2px solid currentColor;
	transform: rotate(45deg);
}

.lg-island-panel {
	position: relative;
	isolation: isolate;
	display: flex;
	flex-direction: column;
	gap: 10px;
	box-sizing: border-box;
	width: min(384px, calc(100vw - 24px));
	max-height: min(76vh, 680px);
	padding: 12px;
	overflow: hidden auto;
	overscroll-behavior: contain;
	border: 0;
	border-radius: 26px;
	background:
		radial-gradient(120% 90% at 18% -30%, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0.03) 48%, transparent 62%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.018) 46%, rgba(255, 255, 255, 0.05)),
		rgba(10, 14, 22, 0.64);
	box-shadow:
		0 34px 100px rgba(1, 4, 10, 0.48),
		0 10px 30px rgba(1, 4, 10, 0.24),
		inset 0 1px 0 rgba(255, 255, 255, 0.6),
		inset 0 -1px 0 rgba(255, 255, 255, 0.08),
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.26);
	backdrop-filter: blur(56px) saturate(1.8) brightness(1.03);
	-webkit-backdrop-filter: blur(56px) saturate(1.8) brightness(1.03);
	color: var(--island-ink);
	font-size: 12px;
	scrollbar-width: thin;
	scrollbar-color: rgba(255, 255, 255, 0.22) transparent;
	animation: lg-island-panel-in 0.38s cubic-bezier(0.18, 1.15, 0.32, 1);
}

.lg-island-panel::before {
	content: "";
	position: absolute;
	inset: 0;
	z-index: 0;
	border-radius: inherit;
	background:
		linear-gradient(114deg, transparent 8%, rgba(255, 255, 255, 0.12) 28%, transparent 45%),
		radial-gradient(90% 58% at 50% -32%, rgba(255, 255, 255, 0.2), transparent 72%);
	pointer-events: none;
}

.lg-island-panel > * {
	position: relative;
	z-index: 1;
}

.lg-island-panel-head {
	align-items: flex-start;
	gap: 10px;
	padding: 2px 3px 10px;
	border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.lg-island-brand {
	gap: 8px;
}

.lg-island-mark {
	width: 7px;
	height: 7px;
	background: #8fa9ff;
	box-shadow:
		0 0 0 4px rgba(127, 155, 255, 0.14),
		0 0 14px rgba(127, 155, 255, 0.62);
}

.lg-island-brand strong {
	font-size: 13px;
	font-weight: 650;
	letter-spacing: 0.005em;
}

.lg-island-brand .lg-island-mini {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-summary {
	gap: 5px;
}

.lg-island-chip {
	padding: 3px 8px;
	border: 0.5px solid rgba(255, 255, 255, 0.1);
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.06);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
	color: var(--island-ink-2);
	font-size: 9px;
	font-weight: 600;
}

.lg-island-chip[data-tone="active"] {
	border-color: rgba(110, 231, 183, 0.2);
	background: rgba(110, 231, 183, 0.12);
	color: #8fe7b8;
}

.lg-island-chip[data-tone="warning"] {
	border-color: rgba(255, 196, 107, 0.22);
	background: rgba(255, 196, 107, 0.13);
	color: #ffc46b;
}

.lg-island-link {
	padding: 3px 8px;
	border: 0.5px solid rgba(255, 255, 255, 0.12);
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.06);
	color: var(--island-ink-2);
	font-size: 9.5px;
	font-weight: 500;
	text-decoration: none;
	transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.lg-island-link:hover {
	border-color: rgba(255, 255, 255, 0.22);
	background: rgba(255, 255, 255, 0.11);
	color: var(--island-ink);
	text-decoration: none;
}

.lg-island-action {
	gap: 8px;
	padding: 12px;
	border: 0.5px solid rgba(255, 255, 255, 0.13);
	border-radius: 18px;
	background:
		radial-gradient(120% 100% at 0% 0%, rgba(255, 196, 107, 0.14), transparent 58%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.025));
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.14),
		0 8px 24px rgba(0, 0, 0, 0.12);
}

.lg-island-action[data-tone="question"] {
	border-color: rgba(125, 168, 255, 0.22);
	background:
		radial-gradient(120% 100% at 0% 0%, rgba(125, 168, 255, 0.16), transparent 58%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.025));
}

.lg-island-action[data-tone="focus"] {
	border-color: rgba(127, 155, 255, 0.24);
	background:
		radial-gradient(120% 100% at 0% 0%, rgba(127, 155, 255, 0.16), transparent 58%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.025));
}

.lg-island-action-head strong,
.lg-island-card-head strong {
	font-size: 12px;
	font-weight: 650;
	letter-spacing: 0.005em;
}

.lg-island-code {
	padding: 2px 6px;
	border: 0.5px solid rgba(255, 255, 255, 0.08);
	border-radius: 6px;
	background: rgba(255, 255, 255, 0.07);
	color: var(--island-ink-2);
	font-size: 9px;
}

.lg-island-action-detail {
	color: var(--island-ink-2);
	font-size: 11.5px;
	line-height: 1.5;
}

.lg-island-approval-reason {
	margin: 0;
	color: var(--island-ink);
	font-size: 11.5px;
	font-weight: 600;
	line-height: 1.5;
	white-space: pre-wrap;
	word-break: break-word;
}

.lg-island-approval-detail {
	overflow: hidden;
	border: 0.5px solid rgba(255, 255, 255, 0.1);
	border-radius: 10px;
	background: rgba(0, 0, 0, 0.18);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.lg-island-approval-detail-head {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 6px 9px;
	border-bottom: 0.5px solid rgba(255, 255, 255, 0.08);
	color: var(--island-ink-3);
	font-size: 9px;
	font-weight: 600;
	letter-spacing: 0.06em;
	text-transform: uppercase;
}

.lg-island-approval-kind {
	padding: 1px 5px;
	border-radius: 4px;
	background: rgba(255, 255, 255, 0.08);
	color: var(--island-ink-2);
	font-size: 8.5px;
	letter-spacing: 0.02em;
}

.lg-island-approval-truncated {
	margin-left: auto;
	color: #f0a03c;
	font-size: 8.5px;
	letter-spacing: 0;
	text-transform: none;
}

.lg-island-approval-detail pre {
	max-height: 220px;
	margin: 0;
	padding: 8px 10px;
	overflow: auto;
	overscroll-behavior: contain;
	color: var(--island-ink);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 10.5px;
	line-height: 1.55;
	white-space: pre-wrap;
	word-break: break-word;
	tab-size: 2;
	scrollbar-width: thin;
	user-select: text;
}

.lg-island-action-id {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-btn {
	min-height: 30px;
	padding: 5px 12px;
	border: 0.5px solid rgba(255, 255, 255, 0.16);
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.07);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
	color: var(--island-ink);
	font-size: 11px;
	font-weight: 600;
	transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}

.lg-island-btn:hover {
	border-color: rgba(255, 255, 255, 0.24);
	background: rgba(255, 255, 255, 0.12);
}

.lg-island-btn[data-variant="primary"] {
	border-color: rgba(255, 255, 255, 0.22);
	background: linear-gradient(180deg, #93aaff, #5d79ff 55%, #4661e8);
	box-shadow:
		0 6px 18px rgba(77, 107, 254, 0.32),
		inset 0 1px 0 rgba(255, 255, 255, 0.4);
	color: #fff;
}

.lg-island-btn[data-variant="primary"]:hover {
	background: linear-gradient(180deg, #a2b6ff, #6b85ff 55%, #5069ef);
}

.lg-island-btn[data-variant="danger"] {
	border-color: rgba(255, 110, 125, 0.35);
	background: rgba(255, 110, 125, 0.12);
	color: #ffb0b9;
}

.lg-island-note {
	color: var(--island-ink-3);
	font-size: 9.5px;
	line-height: 1.5;
}

.lg-island-warn {
	color: #ffc46b;
	font-size: 10px;
}

.lg-island-error {
	color: #ff9aa5;
	font-size: 10px;
}

.lg-island-confirm {
	padding: 9px;
	border: 0.5px solid rgba(255, 110, 125, 0.16);
	border-radius: 12px;
	background: rgba(255, 110, 125, 0.08);
}

.lg-island-question-header {
	color: var(--island-ink-3);
	font-size: 9px;
	letter-spacing: 0.08em;
}

.lg-island-question-text {
	font-size: 11.5px;
	font-weight: 600;
}

.lg-island-option {
	padding: 4px 9px;
	border: 0.5px solid rgba(255, 255, 255, 0.13);
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.055);
	color: var(--island-ink-2);
	font-size: 10.5px;
	transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.lg-island-option[data-on="true"] {
	border-color: rgba(143, 169, 255, 0.55);
	background: rgba(127, 155, 255, 0.18);
	box-shadow: 0 0 0 1px rgba(127, 155, 255, 0.1);
	color: #dfe8ff;
}

.lg-island-input {
	min-height: 29px;
	padding: 5px 9px;
	border: 0.5px solid rgba(255, 255, 255, 0.14);
	border-radius: 10px;
	background: rgba(255, 255, 255, 0.055);
	color: var(--island-ink);
	font-size: 11px;
}

.lg-island-input::placeholder {
	color: rgba(255, 255, 255, 0.34);
}

.lg-island-input:focus {
	border-color: rgba(143, 169, 255, 0.65);
	box-shadow: 0 0 0 2px rgba(127, 155, 255, 0.16);
}

.lg-island-card {
	gap: 9px;
	padding: 11px 12px;
	border: 0.5px solid rgba(255, 255, 255, 0.09);
	border-radius: 18px;
	background: linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.018));
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.lg-island-metrics {
	gap: 5px;
}

.lg-island-metric {
	gap: 2px;
	padding: 6px 7px;
	border: 0.5px solid rgba(255, 255, 255, 0.05);
	border-radius: 10px;
	background: rgba(255, 255, 255, 0.045);
}

.lg-island-metric span {
	color: var(--island-ink-3);
	font-size: 8px;
	letter-spacing: 0.08em;
}

.lg-island-metric strong {
	color: var(--island-ink);
	font-size: 13px;
	font-weight: 650;
}

.lg-island-metric small {
	color: var(--island-ink-3);
	font-size: 8px;
}

.lg-island-context-text {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-bar {
	height: 5px;
	background: rgba(255, 255, 255, 0.09);
	box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.2);
}

.lg-island-bar > span {
	background: linear-gradient(90deg, #68e0ad, #8fe7b8);
	box-shadow: 0 0 10px rgba(104, 224, 173, 0.3);
}

.lg-island-bar[data-health="yellow"] > span {
	background: linear-gradient(90deg, #ffd08a, #ffb45e);
	box-shadow: 0 0 10px rgba(255, 180, 94, 0.28);
}

.lg-island-bar[data-health="red"] > span {
	background: linear-gradient(90deg, #ff9aa4, #ff6e7e);
	box-shadow: 0 0 10px rgba(255, 110, 126, 0.3);
}

.lg-island-list {
	gap: 6px;
}

.lg-island-session {
	gap: 6px;
	padding: 9px 10px;
	border: 0.5px solid rgba(255, 255, 255, 0.06);
	border-radius: 15px;
	background: rgba(255, 255, 255, 0.035);
	transition: background 0.16s ease, border-color 0.16s ease;
}

.lg-island-session:hover {
	border-color: rgba(255, 255, 255, 0.14);
	background: rgba(255, 255, 255, 0.075);
}

.lg-island-session[data-current="true"] {
	border-color: rgba(127, 155, 255, 0.32);
	background:
		linear-gradient(90deg, rgba(127, 155, 255, 0.12), rgba(255, 255, 255, 0.035) 56%);
}

.lg-island-session-title {
	font-size: 11.5px;
	font-weight: 600;
}

.lg-island-session-status {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-session-meta {
	color: var(--island-ink-3);
	font-size: 9px;
	gap: 3px 8px;
}

.lg-island-tool {
	padding: 1px 5px;
	border-radius: 5px;
	background: rgba(255, 255, 255, 0.07);
	color: var(--island-ink-2);
	font-size: 9px;
}

.lg-island-subagent {
	padding: 2px 6px;
	border: 0.5px solid rgba(255, 255, 255, 0.06);
	border-radius: 6px;
	background: rgba(255, 255, 255, 0.055);
	color: var(--island-ink-2);
	font-size: 9px;
}

.lg-island-dot {
	width: 6px;
	height: 6px;
	background: rgba(255, 255, 255, 0.34);
}

.lg-island-dot[data-tone="active"] {
	background: #6ee7b7;
	box-shadow: 0 0 0 3px rgba(110, 231, 183, 0.14), 0 0 10px rgba(110, 231, 183, 0.46);
}

.lg-island-dot[data-tone="thinking"] {
	background: #8fb7ff;
}

.lg-island-dot[data-tone="awaiting_approval"],
.lg-island-dot[data-tone="awaiting_input"],
.lg-island-dot[data-tone="warning"] {
	background: #ffc46b;
}

.lg-island-dot[data-tone="failed"],
.lg-island-dot[data-tone="error"] {
	background: #ff8f9e;
}

.lg-island-empty {
	color: var(--island-ink-3);
	font-size: 10px;
}

.lg-island-cards {
	gap: 8px;
}

.lg-island-cap-title {
	color: var(--island-ink-3);
	font-size: 8px;
	letter-spacing: 0.09em;
}

.lg-island-cap-item {
	font-size: 9.5px;
}

.lg-island-cap-line {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-focus-row {
	color: var(--island-ink-2);
	font-size: 9.5px;
}

.lg-island-panel-foot {
	padding-top: 8px;
	border-top: 1px solid rgba(255, 255, 255, 0.08);
	color: var(--island-ink-3);
	font-size: 8.5px;
}

.lg-island-strict {
	padding: 24px;
	background:
		radial-gradient(circle at 50% 26%, rgba(127, 155, 255, 0.16), transparent 54%),
		rgba(4, 7, 12, 0.74);
	backdrop-filter: blur(30px) saturate(1.05);
	-webkit-backdrop-filter: blur(30px) saturate(1.05);
}

.lg-island-strict-inner {
	width: min(560px, 100%);
	box-sizing: border-box;
	gap: 13px;
	padding: 30px 30px 26px;
	border: 0.5px solid rgba(255, 255, 255, 0.16);
	border-radius: 30px;
	background:
		radial-gradient(110% 90% at 18% -30%, rgba(255, 255, 255, 0.16), transparent 56%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.02)),
		rgba(12, 16, 26, 0.62);
	box-shadow:
		0 40px 120px rgba(0, 0, 0, 0.5),
		inset 0 1px 0 rgba(255, 255, 255, 0.28);
	backdrop-filter: blur(32px) saturate(1.4);
	-webkit-backdrop-filter: blur(32px) saturate(1.4);
}

.lg-island-strict h2 {
	font-size: 24px;
	font-weight: 650;
	letter-spacing: -0.01em;
}

.lg-island-strict .lg-island-strict-list {
	border-radius: 16px;
	background: rgba(255, 255, 255, 0.035);
}

.lg-island-strict .lg-island-strict-mark {
	border-color: rgba(255, 255, 255, 0.5);
	box-shadow:
		0 0 0 9px rgba(255, 255, 255, 0.05),
		0 0 28px rgba(127, 155, 255, 0.22);
}

/* ---------------------------------------------------------------------------
   Dynamic Island — v3 Midnight glass
   Cool smoked glass instead of olive translucency. The focus timer becomes the
   one hero element; sessions get a status spine and real hierarchy; chrome is
   quiet enough to disappear. v2 above stays as the structural fallback.
--------------------------------------------------------------------------- */
.lg-island-root {
	/* Palette inherited from the active glass tokens; the adaptive frost
	   layer below paints the island from those tokens. */
}

.lg-island-pill {
	gap: 9px;
	padding: 5px 13px 5px 5px;
	background:
		radial-gradient(120% 160% at 12% -74%, rgba(226, 238, 255, 0.3), rgba(255, 255, 255, 0.02) 46%, transparent 62%),
		linear-gradient(180deg, rgba(52, 66, 92, 0.38), rgba(10, 14, 22, 0.14) 52%, rgba(255, 255, 255, 0.04)),
		rgba(6, 9, 15, 0.68);
	box-shadow:
		0 18px 46px rgba(0, 3, 9, 0.4),
		0 3px 12px rgba(0, 3, 9, 0.22),
		inset 0 1px 0 rgba(255, 255, 255, 0.55),
		inset 0 -1px 0 rgba(255, 255, 255, 0.08),
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.22);
	backdrop-filter: blur(46px) saturate(1.1) brightness(0.95);
	-webkit-backdrop-filter: blur(46px) saturate(1.1) brightness(0.95);
}

.lg-island-pill::before {
	background:
		linear-gradient(112deg, transparent 10%, rgba(255, 255, 255, 0.16) 30%, rgba(255, 255, 255, 0.01) 43%, transparent 58%),
		radial-gradient(100% 90% at 50% -48%, rgba(255, 255, 255, 0.22), transparent 66%);
	opacity: 0.6;
}

.lg-island-pill::after {
	right: 16%;
	left: 16%;
	opacity: 0.5;
}

.lg-island-pill:hover {
	box-shadow:
		0 22px 56px rgba(0, 3, 9, 0.46),
		0 5px 18px rgba(0, 3, 9, 0.24),
		inset 0 1px 0 rgba(255, 255, 255, 0.66),
		inset 0 -1px 0 rgba(255, 255, 255, 0.1),
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.3);
}

.lg-island-pill[data-form="compact"] {
	max-width: min(390px, calc(100vw - 24px));
}

.lg-island-live {
	width: 27px;
	height: 27px;
	background:
		radial-gradient(circle at 33% 23%, rgba(255, 255, 255, 0.62), rgba(255, 255, 255, 0.08) 33%, transparent 58%),
		radial-gradient(circle at 50% 72%, color-mix(in srgb, var(--island-accent) 26%, transparent), transparent 72%),
		rgba(8, 12, 19, 0.56);
	box-shadow:
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.28),
		inset 0 -7px 13px rgba(0, 0, 0, 0.3),
		0 0 15px color-mix(in srgb, var(--island-accent) 17%, transparent);
	color: color-mix(in srgb, var(--island-accent) 26%, rgba(255, 255, 255, 0.92));
}

.lg-island-live[data-state="offline"] {
	background:
		radial-gradient(circle at 33% 23%, rgba(255, 255, 255, 0.52), rgba(255, 255, 255, 0.06) 33%, transparent 58%),
		rgba(255, 196, 107, 0.12);
	box-shadow:
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.24),
		inset 0 -7px 13px rgba(0, 0, 0, 0.28),
		0 0 14px rgba(255, 196, 107, 0.16);
}

.lg-island-signal {
	width: 13px;
	gap: 2px;
	filter: drop-shadow(0 0 4px color-mix(in srgb, var(--island-accent) 36%, transparent));
}

.lg-island-signal i {
	width: 1.6px;
	opacity: 0.86;
}

.lg-island-copy {
	max-width: 268px;
}

.lg-island-eyebrow {
	color: var(--island-ink-3);
	font-size: 8px;
	font-weight: 600;
	letter-spacing: 0.13em;
}

.lg-island-badge {
	min-width: 17px;
	height: 17px;
	padding: 0 5px;
	border: 0;
	background: rgba(255, 255, 255, 0.08);
	box-shadow: none;
	color: rgba(235, 241, 252, 0.7);
	font-size: 9px;
	font-weight: 600;
}

.lg-island-chevron {
	width: 8px;
	height: 8px;
	opacity: 0.55;
}

.lg-island-panel {
	gap: 12px;
	width: min(396px, calc(100vw - 24px));
	max-height: min(66vh, 620px);
	padding: 13px;
	border-radius: 28px;
	background:
		radial-gradient(120% 80% at 16% -22%, rgba(160, 183, 232, 0.15), transparent 54%),
		linear-gradient(162deg, rgba(38, 49, 70, 0.36), rgba(10, 14, 22, 0.2) 46%, rgba(8, 11, 17, 0.54)),
		rgba(6, 9, 15, 0.74);
	box-shadow:
		0 34px 96px rgba(0, 2, 8, 0.56),
		0 9px 28px rgba(0, 2, 8, 0.28),
		inset 0 1px 0 rgba(255, 255, 255, 0.42),
		inset 0 -1px 0 rgba(255, 255, 255, 0.06),
		inset 0 0 0 0.5px rgba(255, 255, 255, 0.16);
	backdrop-filter: blur(64px) saturate(1.05) brightness(0.92);
	-webkit-backdrop-filter: blur(64px) saturate(1.05) brightness(0.92);
}

.lg-island-panel::before {
	background:
		linear-gradient(114deg, transparent 9%, rgba(255, 255, 255, 0.085) 28%, transparent 45%),
		radial-gradient(90% 58% at 50% -34%, rgba(255, 255, 255, 0.12), transparent 72%);
	opacity: 0.8;
}

.lg-island-panel-head {
	position: sticky;
	top: 0;
	z-index: 4;
	align-items: center;
	margin: -13px -13px 0;
	padding: 14px 15px 10px;
	border-bottom: 1px solid rgba(255, 255, 255, 0.06);
	background: linear-gradient(180deg, rgba(8, 11, 18, 0.94) 0%, rgba(8, 11, 18, 0.78) 62%, rgba(8, 11, 18, 0) 100%);
}

.lg-island-brand {
	align-items: center;
	gap: 9px;
}

.lg-island-mark {
	width: 6px;
	height: 6px;
	background: #aebcff;
	box-shadow:
		0 0 0 3px rgba(143, 169, 255, 0.12),
		0 0 11px rgba(143, 169, 255, 0.56);
}

.lg-island-brand-copy {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
}

.lg-island-brand strong {
	font-size: 13px;
	font-weight: 650;
	letter-spacing: 0.005em;
	line-height: 1.18;
}

.lg-island-brand-sub {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-weight: 500;
	letter-spacing: 0.055em;
	line-height: 1.2;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-brand[data-live="false"] .lg-island-mark {
	background: #ffc46b;
	box-shadow:
		0 0 0 3px rgba(255, 196, 107, 0.1),
		0 0 11px rgba(255, 196, 107, 0.5);
}

.lg-island-summary {
	gap: 9px;
}

.lg-island-chip,
.lg-island-chip[data-tone="active"],
.lg-island-chip[data-tone="warning"],
.lg-island-chip[data-tone="muted"] {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 0;
	border: 0;
	background: none;
	box-shadow: none;
	color: rgba(224, 232, 246, 0.48);
	font-size: 9.5px;
	font-weight: 500;
}

.lg-island-chip::before {
	content: "";
	width: 4px;
	height: 4px;
	border-radius: 50%;
	background: currentColor;
	opacity: 0.7;
}

.lg-island-chip[data-tone="active"] {
	color: #8fe0bb;
}

.lg-island-chip[data-tone="warning"] {
	color: #ffc46b;
}

.lg-island-chip[data-tone="muted"] {
	color: rgba(224, 232, 246, 0.36);
}

.lg-island-link[data-role="collapse"] {
	display: grid;
	flex: 0 0 26px;
	place-items: center;
	width: 26px;
	height: 26px;
	padding: 0;
	border: 0.5px solid rgba(255, 255, 255, 0.09);
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.045);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1);
	color: rgba(235, 241, 252, 0.6);
	font-size: 0;
	line-height: 1;
}

.lg-island-link[data-role="collapse"]::before {
	content: "";
	width: 5px;
	height: 5px;
	margin-top: 2px;
	border-top: 1.2px solid currentColor;
	border-left: 1.2px solid currentColor;
	transform: rotate(45deg);
}

.lg-island-link[data-role="collapse"]:hover {
	border-color: rgba(255, 255, 255, 0.18);
	background: rgba(255, 255, 255, 0.09);
	color: rgba(250, 252, 255, 0.9);
	text-decoration: none;
}

.lg-island-section-label {
	display: flex;
	align-items: center;
	gap: 9px;
	padding: 2px 2px 0;
	color: rgba(205, 216, 235, 0.4);
	font-size: 8.5px;
	font-weight: 600;
	letter-spacing: 0.13em;
	line-height: 1.2;
}

.lg-island-section-label::after {
	content: "";
	flex: 1;
	height: 1px;
	background: linear-gradient(90deg, rgba(255, 255, 255, 0.075), transparent);
}

.lg-island-section-count {
	color: rgba(205, 216, 235, 0.32);
	font-size: 8px;
	font-weight: 500;
	letter-spacing: 0.02em;
}

.lg-island-card {
	gap: 10px;
	padding: 12px 13px;
	border: 0.5px solid rgba(255, 255, 255, 0.07);
	border-radius: 18px;
	background: linear-gradient(180deg, rgba(255, 255, 255, 0.048), rgba(255, 255, 255, 0.014));
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.065),
		0 8px 24px rgba(0, 3, 9, 0.1);
}

.lg-island-card-head strong {
	font-size: 12px;
	font-weight: 600;
}

.lg-island-card.lg-island-focus {
	gap: 0;
	padding: 13px 14px 10px;
	border-radius: 20px;
	background:
		radial-gradient(120% 150% at 8% -18%, rgba(143, 169, 255, 0.16), transparent 55%),
		linear-gradient(180deg, rgba(255, 255, 255, 0.062), rgba(255, 255, 255, 0.016));
}

.lg-island-focus-hero {
	display: flex;
	align-items: center;
	gap: 13px;
}

.lg-island-ring {
	--island-ring: #8fe0ba;
	position: relative;
	display: grid;
	flex: 0 0 50px;
	place-items: center;
	width: 50px;
	height: 50px;
	border-radius: 50%;
	background: conic-gradient(
		from -90deg,
		var(--island-ring) var(--island-progress, 0%),
		rgba(255, 255, 255, 0.075) var(--island-progress, 0%)
	);
	box-shadow: 0 0 20px color-mix(in srgb, var(--island-ring) 14%, transparent);
}

.lg-island-ring[data-health="yellow"] {
	--island-ring: #ffc46b;
}

.lg-island-ring[data-health="red"] {
	--island-ring: #ff8f9e;
}

.lg-island-ring::before {
	content: "";
	position: absolute;
	inset: 4px;
	border-radius: 50%;
	background: rgba(9, 13, 20, 0.86);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.lg-island-ring > span {
	position: relative;
	z-index: 1;
	color: rgba(248, 251, 255, 0.92);
	font-size: 13px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	line-height: 1;
}

.lg-island-ring small {
	margin-left: 1px;
	color: rgba(224, 232, 246, 0.42);
	font-size: 7.5px;
	font-weight: 500;
}

.lg-island-focus-copy {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
}

.lg-island-kicker {
	color: rgba(205, 216, 235, 0.42);
	font-size: 8px;
	font-weight: 600;
	letter-spacing: 0.14em;
	line-height: 1.2;
}

.lg-island-focus-time {
	color: rgba(248, 251, 255, 0.96);
	font-size: 26px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	letter-spacing: -0.02em;
	line-height: 1.12;
}

.lg-island-focus-time small {
	margin-left: 6px;
	color: rgba(205, 216, 235, 0.38);
	font-size: 9px;
	font-weight: 500;
	letter-spacing: 0.02em;
}

.lg-island-focus-sub {
	color: rgba(224, 232, 246, 0.38);
	font-size: 9px;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
}

.lg-island-focus-foot {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 10px;
	padding-top: 9px;
	border-top: 1px solid rgba(255, 255, 255, 0.06);
	color: rgba(205, 216, 235, 0.38);
	font-size: 8.5px;
	line-height: 1.2;
}

.lg-island-focus-tag {
	padding: 2px 6px;
	border-radius: 999px;
	background: rgba(255, 196, 107, 0.09);
	color: #ffc46b;
	font-size: 8px;
	font-weight: 500;
}

.lg-island-focus-foot .lg-island-link {
	margin-left: auto;
	padding: 0;
	border: 0;
	background: none;
	color: rgba(224, 232, 246, 0.52);
	font-size: 8.5px;
	font-weight: 500;
}

.lg-island-focus-foot .lg-island-link:hover {
	color: rgba(250, 252, 255, 0.9);
	text-decoration: none;
}

.lg-island-list {
	gap: 7px;
}

.lg-island-session {
	position: relative;
	gap: 7px;
	padding: 10px 11px 10px 13px;
	overflow: hidden;
	border: 0.5px solid rgba(255, 255, 255, 0.055);
	border-radius: 16px;
	background: rgba(255, 255, 255, 0.026);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.035);
	transition: background 0.16s ease, border-color 0.16s ease;
}

.lg-island-session::before {
	content: "";
	position: absolute;
	top: 11px;
	bottom: 11px;
	left: 0;
	width: 2px;
	border-radius: 0 2px 2px 0;
	background: var(--row-accent, rgba(255, 255, 255, 0.14));
	opacity: 0.8;
}

.lg-island-session[data-status="thinking"] {
	--row-accent: #8fb7ff;
}

.lg-island-session[data-status="tool_running"] {
	--row-accent: #6ee7b7;
}

.lg-island-session[data-status="awaiting_approval"],
.lg-island-session[data-status="awaiting_input"] {
	--row-accent: #ffc46b;
}

.lg-island-session[data-status="failed"] {
	--row-accent: #ff8f9e;
}

.lg-island-session[data-status="completed"] {
	--row-accent: #8fe7b8;
}

.lg-island-session:hover {
	border-color: rgba(255, 255, 255, 0.11);
	background: rgba(255, 255, 255, 0.055);
}

.lg-island-session[data-current="true"] {
	border-color: rgba(143, 169, 255, 0.22);
	background: linear-gradient(90deg, rgba(143, 169, 255, 0.09), rgba(255, 255, 255, 0.026) 55%);
}

.lg-island-session-head {
	gap: 7px;
}

.lg-island-session-title {
	min-width: 0;
	flex: 1;
	overflow: hidden;
	color: rgba(248, 251, 255, 0.94);
	font-size: 12.5px;
	font-weight: 600;
	letter-spacing: -0.005em;
	line-height: 1.25;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-session .lg-island-dot {
	width: 5px;
	height: 5px;
	flex: 0 0 5px;
}

.lg-island-session-status {
	flex: 0 0 auto;
	color: rgba(205, 216, 235, 0.38);
	font-size: 9px;
	white-space: nowrap;
}

.lg-island-session[data-status="failed"] .lg-island-session-status {
	color: rgba(255, 143, 158, 0.8);
}

.lg-island-session[data-status="awaiting_approval"] .lg-island-session-status,
.lg-island-session[data-status="awaiting_input"] .lg-island-session-status {
	color: rgba(255, 196, 107, 0.78);
}

.lg-island-session[data-status="completed"] .lg-island-session-status {
	color: rgba(143, 224, 187, 0.72);
}

.lg-island-session .lg-island-mini {
	color: rgba(143, 169, 255, 0.7);
	font-size: 8px;
}

.lg-island-session-meta {
	gap: 3px 8px;
	color: rgba(205, 216, 235, 0.38);
	font-size: 9px;
}

.lg-island-tool {
	padding: 1px 5px;
	border-radius: 5px;
	background: rgba(255, 255, 255, 0.05);
	color: rgba(224, 232, 246, 0.52);
	font-size: 8.5px;
}

.lg-island-session .lg-island-context {
	display: flex;
	align-items: center;
	gap: 8px;
}

.lg-island-bar {
	height: 3px;
	overflow: hidden;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.07);
	box-shadow: none;
}

.lg-island-session .lg-island-bar {
	flex: 1;
	min-width: 0;
}

.lg-island-bar > span {
	background: linear-gradient(90deg, #6fc9a8, #8fe0ba);
	box-shadow: none;
}

.lg-island-bar[data-health="yellow"] > span {
	background: linear-gradient(90deg, #eab266, #ffc46b);
	box-shadow: none;
}

.lg-island-bar[data-health="red"] > span {
	background: linear-gradient(90deg, #e87d8c, #ff8f9e);
	box-shadow: none;
}

.lg-island-session .lg-island-context-text {
	flex: 0 0 auto;
	color: rgba(205, 216, 235, 0.36);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
}

.lg-island-subagents {
	gap: 5px;
}

.lg-island-subagent {
	padding: 2px 6px;
	border: 0;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.042);
	color: rgba(224, 232, 246, 0.54);
	font-size: 8.5px;
}

.lg-island-cards {
	gap: 8px;
}

.lg-island-metrics {
	gap: 6px;
}

.lg-island-metric {
	gap: 1px;
	padding: 8px 8px 7px;
	border: 0;
	border-radius: 12px;
	background: rgba(255, 255, 255, 0.032);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.035);
}

.lg-island-metric span {
	color: rgba(205, 216, 235, 0.4);
	font-size: 7.5px;
	letter-spacing: 0.1em;
}

.lg-island-metric strong {
	color: rgba(248, 251, 255, 0.94);
	font-size: 14px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	line-height: 1.2;
}

.lg-island-metric small {
	color: rgba(205, 216, 235, 0.36);
	font-size: 7.5px;
}

.lg-island-context-text {
	color: rgba(205, 216, 235, 0.36);
	font-size: 8.5px;
}

.lg-island-btn {
	min-height: 28px;
	padding: 4px 11px;
	border: 0.5px solid rgba(255, 255, 255, 0.12);
	background: rgba(255, 255, 255, 0.055);
	font-size: 10.5px;
	font-weight: 500;
}

.lg-island-btn[data-variant="primary"] {
	border-color: rgba(255, 255, 255, 0.18);
	background: linear-gradient(180deg, #9aafff, #627df5 56%, #5069e8);
	box-shadow:
		0 6px 18px rgba(77, 107, 254, 0.26),
		inset 0 1px 0 rgba(255, 255, 255, 0.34);
	font-weight: 600;
}

.lg-island-panel-foot {
	padding-top: 10px;
	border-top: 1px solid rgba(255, 255, 255, 0.06);
	color: rgba(205, 216, 235, 0.3);
	font-size: 8px;
	line-height: 1.4;
}

.lg-island-empty {
	padding: 4px 2px;
	color: rgba(205, 216, 235, 0.36);
	font-size: 9px;
}

@media (prefers-reduced-motion: reduce) {
	.lg-island-signal i {
		animation: none !important;
	}
}

@keyframes lg-island-breathe {
	0%, 100% { transform: scaleY(0.9) translateY(0); opacity: 0.78; }
	50% { transform: scaleY(1.08) translateY(-0.5px); opacity: 1; }
}

@keyframes lg-island-dot-pulse {
	0%, 100% { box-shadow: 0 0 0 3px color-mix(in srgb, #46c07a 14%, transparent); }
	50% { box-shadow: 0 0 0 4px color-mix(in srgb, #46c07a 24%, transparent); }
}

@keyframes lg-island-panel-in {
	from { opacity: 0; transform: translateY(-7px) scale(0.975); }
	to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes lg-island-fade-in {
	from { opacity: 0; }
	to { opacity: 1; }
}


/* ---------------------------------------------------------------------------
   Dynamic Island — v4 adaptive frost
   The island is no longer a dark notification plate. It borrows the same
   glass tokens as the composer and the theme settings page: the plate is a
   translucent slice of the active wallpaper, the ink follows the glass
   polarity, and every hairline/card is derived from --dsw-alias-* so a light
   wallpaper gives a warm white capsule while a dark one gives smoked glass.
   Geometry and hierarchy from v3 stay untouched.
--------------------------------------------------------------------------- */
.lg-island-root {
	/* Tint RGB for every low-alpha hairline/card inside the island. Dark glass
	   uses white washes; [data-theme="light"] flips it to deep ink. */
	--island-tint: 255 255 255;
	--island-glow-rgb: 157 183 255;
	--island-ink: var(--dsw-alias-label-primary, rgba(246, 248, 252, 0.96));
	--island-ink-2: var(--dsw-alias-label-secondary, rgba(246, 248, 252, 0.7));
	--island-ink-3: var(--dsw-alias-label-tertiary, rgba(246, 248, 252, 0.54));
	--island-accent: var(--dsw-alias-brand-primary, #4d6bfe);
	--island-hair: var(--dsw-alias-border-l2, rgb(var(--island-tint, 255 255 255) / 0.16));
	--island-hair-soft: color-mix(in srgb, var(--island-hair) 62%, transparent);
	/* Same frost layer as the composer and the edited-files card: bg-overlay,
	   not the near-opaque bg-layer-3 plate. */
	--island-glass: color-mix(in srgb, var(--dsw-alias-bg-overlay, rgb(var(--island-tint, 255 255 255) / 0.5)) 64%, transparent);
	--island-glass-strong: color-mix(in srgb, var(--dsw-alias-bg-overlay, rgb(var(--island-tint, 255 255 255) / 0.5)) 76%, transparent);
	--island-card: color-mix(in srgb, var(--dsw-alias-card-fill, rgb(var(--island-tint, 255 255 255) / 0.62)) 78%, transparent);
	--island-card-strong: color-mix(in srgb, var(--dsw-alias-card-fill, rgb(var(--island-tint, 255 255 255) / 0.62)) 92%, transparent);
	--island-sheen: rgb(var(--island-tint, 255 255 255) / 0.16);
	--island-inner-hi: rgb(var(--island-tint, 255 255 255) / 0.34);
	--island-shadow-color: rgba(0, 0, 0, 0.3);
	--island-status-thinking: var(--dsw-alias-brand-primary, #4d6bfe);
	--island-status-tool: var(--dsw-alias-state-success-primary, #2b9b74);
	--island-status-wait: var(--dsw-alias-state-warn-primary, #b7791f);
	--island-status-fail: var(--dsw-alias-state-error-primary, #d1435b);
	--island-status-done: var(--dsw-alias-state-success-primary, #2b9b74);
}

/* Dark ink on a light wallpaper: deeper accents, soft grey shadow, a bright
   top highlight. This is the pair the theme settings page uses. */
html[data-lg-ink="dark"] .lg-island-root {
	--island-accent: #3f5fe0;
	--island-sheen: rgb(var(--island-tint, 255 255 255) / 0.28);
	--island-inner-hi: rgb(var(--island-tint, 255 255 255) / 0.44);
	--island-shadow-color: rgba(24, 27, 34, 0.17);
	--island-status-thinking: #3d5bd9;
	--island-status-tool: #13795b;
	--island-status-wait: #a4650c;
	--island-status-fail: #c23a50;
	--island-status-done: #1f7a55;
}

/* Light ink on a dark wallpaper: the same glass, lit from inside. */
html[data-lg-ink="light"] .lg-island-root {
	--island-accent: #93a7ff;
	--island-sheen: rgb(var(--island-tint, 255 255 255) / 0.08);
	--island-inner-hi: rgb(var(--island-tint, 255 255 255) / 0.12);
	--island-shadow-color: rgba(0, 0, 0, 0.5);
	--island-status-thinking: #8fb7ff;
	--island-status-tool: #6ee7b7;
	--island-status-wait: #ffc46b;
	--island-status-fail: #ff8f9e;
	--island-status-done: #8fe7b8;
}

.lg-island-pill {
	background: var(--island-glass);
	box-shadow:
		0 14px 36px color-mix(in srgb, var(--island-shadow-color) 72%, transparent),
		0 2px 8px color-mix(in srgb, var(--island-shadow-color) 48%, transparent),
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px color-mix(in srgb, var(--island-hair) 82%, transparent);
	/* No live backdrop sampling on the always-visible pill. A 30px blur
	   recomposited on every width/spring frame was the island's largest
	   continuous GPU cost; the flat frost mix above keeps the same glass
	   vocabulary without forcing a full-surface backdrop pass. */
}

.lg-island-pill::before {
	background: linear-gradient(180deg, var(--island-sheen), transparent 34%);
	opacity: 0.42;
}

.lg-island-pill::after {
	opacity: 0.32;
}

.lg-island-pill:hover {
	box-shadow:
		0 22px 54px var(--island-shadow-color),
		0 5px 16px color-mix(in srgb, var(--island-shadow-color) 70%, transparent),
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px var(--island-hair);
}

.lg-island-pill[data-status="thinking"] { --island-accent: var(--island-status-thinking); }
.lg-island-pill[data-status="tool_running"] { --island-accent: var(--island-status-tool); }
.lg-island-pill[data-status="awaiting_approval"],
.lg-island-pill[data-status="awaiting_input"] { --island-accent: var(--island-status-wait); }
.lg-island-pill[data-status="failed"] { --island-accent: var(--island-status-fail); }
.lg-island-pill[data-status="completed"] { --island-accent: var(--island-status-done); }
.lg-island-pill[data-status="idle"] { --island-accent: var(--island-ink-3); }

.lg-island-live {
	background:
		radial-gradient(circle at 33% 23%, var(--island-inner-hi), transparent 56%),
		color-mix(in srgb, var(--island-accent) 12%, var(--island-card-strong));
	box-shadow:
		inset 0 0 0 0.5px var(--island-hair),
		0 0 14px color-mix(in srgb, var(--island-accent) 16%, transparent);
	color: color-mix(in srgb, var(--island-accent) 66%, var(--island-ink));
}

.lg-island-live[data-state="offline"] {
	background:
		radial-gradient(circle at 33% 23%, var(--island-inner-hi), transparent 58%),
		color-mix(in srgb, var(--island-status-wait) 14%, var(--island-glass-strong));
	box-shadow:
		inset 0 0 0 0.5px var(--island-hair),
		0 0 12px color-mix(in srgb, var(--island-status-wait) 16%, transparent);
}

.lg-island-signal {
	filter: drop-shadow(0 0 4px color-mix(in srgb, var(--island-accent) 28%, transparent));
}

.lg-island-eyebrow {
	color: var(--island-ink-3);
}

.lg-island-title {
	color: var(--island-ink);
}

.lg-island-badge {
	border: 0;
	background: var(--island-card-strong);
	box-shadow: inset 0 0 0 0.5px var(--island-hair-soft);
	color: var(--island-ink-2);
}

.lg-island-chevron {
	color: var(--island-ink-3);
	opacity: 0.7;
}

.lg-island-panel {
	background: var(--island-glass-strong);
	box-shadow:
		0 24px 60px color-mix(in srgb, var(--island-shadow-color) 78%, transparent),
		0 6px 18px color-mix(in srgb, var(--island-shadow-color) 52%, transparent),
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px color-mix(in srgb, var(--island-hair) 82%, transparent);
	backdrop-filter: blur(18px) saturate(1.2);
	-webkit-backdrop-filter: blur(18px) saturate(1.2);
	color: var(--island-ink);
	scrollbar-color: color-mix(in srgb, var(--island-ink-3) 55%, transparent) transparent;
}

.lg-island-panel::before {
	background: linear-gradient(180deg, var(--island-sheen), transparent 18%);
	opacity: 0.3;
}

.lg-island-panel-head {
	border-bottom: 1px solid var(--island-hair-soft);
	background: linear-gradient(
		180deg,
		var(--island-glass-strong) 0%,
		color-mix(in srgb, var(--island-glass-strong) 82%, transparent) 66%,
		transparent 100%
	);
}

.lg-island-brand strong {
	color: var(--island-ink);
}

.lg-island-brand-sub {
	color: var(--island-ink-3);
}

.lg-island-mark {
	background: var(--island-accent);
	box-shadow:
		0 0 0 3px color-mix(in srgb, var(--island-accent) 14%, transparent),
		0 0 10px color-mix(in srgb, var(--island-accent) 46%, transparent);
}

.lg-island-brand[data-live="false"] .lg-island-mark {
	background: var(--island-status-wait);
	box-shadow:
		0 0 0 3px color-mix(in srgb, var(--island-status-wait) 12%, transparent),
		0 0 10px color-mix(in srgb, var(--island-status-wait) 42%, transparent);
}

.lg-island-chip,
.lg-island-chip[data-tone="active"],
.lg-island-chip[data-tone="warning"],
.lg-island-chip[data-tone="muted"] {
	color: var(--island-ink-3);
}

.lg-island-chip[data-tone="active"] { color: var(--island-status-tool); }
.lg-island-chip[data-tone="warning"] { color: var(--island-status-wait); }
.lg-island-chip[data-tone="muted"] { color: var(--island-ink-3); }

.lg-island-link[data-role="collapse"] {
	border: 0.5px solid var(--island-hair);
	background: var(--island-card);
	box-shadow: inset 0 1px 0 var(--island-inner-hi);
	color: var(--island-ink-2);
}

.lg-island-link[data-role="collapse"]:hover {
	border-color: var(--island-hair);
	background: var(--island-card-strong);
	color: var(--island-ink);
}

.lg-island-section-label {
	color: var(--island-ink-3);
}

.lg-island-section-label::after {
	background: linear-gradient(90deg, var(--island-hair-soft), transparent);
}

.lg-island-section-count {
	color: var(--island-ink-3);
	opacity: 0.82;
}

.lg-island-card {
	border: 0.5px solid var(--island-hair-soft);
	background: linear-gradient(180deg, var(--island-card-strong), var(--island-card));
	box-shadow:
		inset 0 1px 0 var(--island-inner-hi),
		0 8px 20px color-mix(in srgb, var(--island-shadow-color) 38%, transparent);
}

.lg-island-card-head strong {
	color: var(--island-ink);
}

.lg-island-card.lg-island-focus {
	background:
		radial-gradient(120% 150% at 8% -18%, color-mix(in srgb, var(--island-accent) 9%, transparent), transparent 55%),
		linear-gradient(180deg, var(--island-card-strong), var(--island-card));
}

.lg-island-ring {
	background: conic-gradient(
		from -90deg,
		var(--island-ring, var(--island-status-done)) var(--island-progress, 0%),
		color-mix(in srgb, var(--island-hair) 68%, transparent) var(--island-progress, 0%)
	);
	box-shadow: 0 0 18px color-mix(in srgb, var(--island-ring, var(--island-status-done)) 14%, transparent);
}

.lg-island-ring[data-health="yellow"] { --island-ring: var(--island-status-wait); }
.lg-island-ring[data-health="red"] { --island-ring: var(--island-status-fail); }

.lg-island-ring::before {
	background: var(--island-glass-strong);
	box-shadow: inset 0 1px 0 var(--island-inner-hi);
}

.lg-island-ring > span {
	color: var(--island-ink);
}

.lg-island-ring small {
	color: var(--island-ink-3);
}

.lg-island-kicker {
	color: var(--island-ink-3);
}

.lg-island-focus-time {
	color: var(--island-ink);
}

.lg-island-focus-time small {
	color: var(--island-ink-3);
}

.lg-island-focus-sub {
	color: var(--island-ink-3);
}

.lg-island-focus-foot {
	border-top: 1px solid var(--island-hair-soft);
	color: var(--island-ink-3);
}

.lg-island-focus-tag {
	background: color-mix(in srgb, var(--island-status-wait) 12%, transparent);
	color: var(--island-status-wait);
}

.lg-island-focus-foot .lg-island-link {
	color: var(--island-ink-2);
}

.lg-island-focus-foot .lg-island-link:hover {
	color: var(--island-ink);
}

.lg-island-session {
	border: 0.5px solid var(--island-hair-soft);
	background: var(--island-card);
	box-shadow: inset 0 1px 0 var(--island-inner-hi);
}

.lg-island-session::before {
	background: var(--row-accent, var(--island-hair));
}

.lg-island-session[data-status="thinking"] { --row-accent: var(--island-status-thinking); }
.lg-island-session[data-status="tool_running"] { --row-accent: var(--island-status-tool); }
.lg-island-session[data-status="awaiting_approval"],
.lg-island-session[data-status="awaiting_input"] { --row-accent: var(--island-status-wait); }
.lg-island-session[data-status="failed"] { --row-accent: var(--island-status-fail); }
.lg-island-session[data-status="completed"] { --row-accent: var(--island-status-done); }

.lg-island-session:hover {
	border-color: var(--island-hair);
	background: var(--island-card-strong);
}

.lg-island-session[data-current="true"] {
	border-color: color-mix(in srgb, var(--island-accent) 28%, var(--island-hair));
	background:
		linear-gradient(90deg, color-mix(in srgb, var(--island-accent) 9%, transparent), var(--island-card) 58%);
}

.lg-island-session-title {
	color: var(--island-ink);
}

.lg-island-session-status {
	color: var(--island-ink-3);
}

.lg-island-session[data-status="failed"] .lg-island-session-status {
	color: var(--island-status-fail);
}

.lg-island-session[data-status="awaiting_approval"] .lg-island-session-status,
.lg-island-session[data-status="awaiting_input"] .lg-island-session-status {
	color: var(--island-status-wait);
}

.lg-island-session[data-status="completed"] .lg-island-session-status {
	color: var(--island-status-done);
}

.lg-island-session .lg-island-mini {
	color: color-mix(in srgb, var(--island-accent) 68%, var(--island-ink-2));
}

.lg-island-session-meta {
	color: var(--island-ink-3);
}

.lg-island-tool {
	background: var(--island-card-strong);
	color: var(--island-ink-2);
}

.lg-island-bar {
	background: color-mix(in srgb, var(--island-hair) 60%, transparent);
}

.lg-island-bar > span {
	background: linear-gradient(90deg, color-mix(in srgb, var(--island-status-done) 70%, transparent), var(--island-status-done));
}

.lg-island-bar[data-health="yellow"] > span {
	background: linear-gradient(90deg, color-mix(in srgb, var(--island-status-wait) 70%, transparent), var(--island-status-wait));
}

.lg-island-bar[data-health="red"] > span {
	background: linear-gradient(90deg, color-mix(in srgb, var(--island-status-fail) 70%, transparent), var(--island-status-fail));
}

.lg-island-session .lg-island-context-text {
	color: var(--island-ink-3);
}

.lg-island-subagent {
	background: var(--island-card-strong);
	color: var(--island-ink-2);
}

.lg-island-metric {
	background: var(--island-card);
	box-shadow: inset 0 1px 0 var(--island-inner-hi);
}

.lg-island-metric span {
	color: var(--island-ink-3);
}

.lg-island-metric strong {
	color: var(--island-ink);
}

.lg-island-metric small {
	color: var(--island-ink-3);
}

.lg-island-context-text {
	color: var(--island-ink-3);
}

.lg-island-btn {
	border: 0.5px solid var(--island-hair);
	background: var(--island-card);
	color: var(--island-ink);
}

.lg-island-btn:hover {
	border-color: var(--island-hair);
	background: var(--island-card-strong);
}

.lg-island-btn[data-variant="primary"] {
	border-color: color-mix(in srgb, var(--island-accent) 42%, var(--island-hair));
	background: color-mix(in srgb, var(--island-accent) 22%, var(--island-card-strong));
	box-shadow:
		inset 0 1px 0 var(--island-inner-hi),
		0 4px 12px color-mix(in srgb, var(--island-accent) 12%, transparent);
	color: var(--island-ink);
	font-weight: 600;
}

.lg-island-btn[data-variant="danger"] {
	border-color: color-mix(in srgb, var(--island-status-fail) 42%, var(--island-hair));
	background: color-mix(in srgb, var(--island-status-fail) 14%, var(--island-card));
	color: var(--island-status-fail);
}

.lg-island-panel-foot {
	border-top: 1px solid var(--island-hair-soft);
	color: var(--island-ink-3);
}

.lg-island-empty {
	color: var(--island-ink-3);
}

/* ---------------------------------------------------------------------------
   Dynamic Island — liquid-glass v5 / Apple capsule behavior
   The pill no longer disappears when the island opens: it stays as the top bar
   of one continuous capsule and the panel unfolds beneath it. Pointer intent
   timers and the delayed drawer unmount live in client/src/16-island.js; this
   layer owns geometry, spring motion and idle breathing.
--------------------------------------------------------------------------- */
.lg-island-root {
	--island-spring: cubic-bezier(0.18, 1.28, 0.32, 1);
	pointer-events: auto;
	top: 12px;
	gap: 0;
	width: var(--island-w, 344px);
	max-width: calc(100vw - 20px);
	border-radius: 28px;
	-webkit-app-region: no-drag;
	transition: width 0.46s var(--island-spring);
}

/* The island scales with the viewport instead of being a fixed 216/344/396
   capsule. The whole root is already pointer-events:auto above, so widening it
   also widens the hover/click target — no separate fixed hit rectangle. */
.lg-island-root[data-form="dormant"] { --island-w: clamp(260px, 18vw, 400px); }
.lg-island-root[data-form="compact"] { --island-w: clamp(340px, 24vw, 520px); }
.lg-island-root[data-form="alert"] { --island-w: clamp(360px, 26vw, 560px); }
.lg-island-root[data-offline="true"] { --island-w: clamp(260px, 18vw, 400px); }
.lg-island-root[data-form="expanded"] {
	--island-w: clamp(400px, 30vw, 640px);
	box-shadow:
		0 24px 60px color-mix(in srgb, var(--island-shadow-color) 78%, transparent),
		0 6px 18px color-mix(in srgb, var(--island-shadow-color) 52%, transparent);
}

.lg-island-root .lg-island-pill {
	width: 100%;
	-webkit-app-region: no-drag;
	min-width: 0;
	max-width: none;
	min-height: 38px;
	transition:
		min-height 0.46s var(--island-spring),
		padding 0.46s var(--island-spring),
		border-radius 0.46s var(--island-spring),
		transform 0.22s ease;
}

.lg-island-root[data-expanded="true"] .lg-island-pill {
	display: flex;
	min-height: 46px;
	padding: 7px 15px 7px 7px;
	border-radius: 28px 28px 16px 16px;
	background: var(--island-glass-strong);
	box-shadow:
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px color-mix(in srgb, var(--island-hair) 82%, transparent);
}

.lg-island-root[data-expanded="true"] .lg-island-pill:hover,
.lg-island-root[data-expanded="true"] .lg-island-pill:active {
	transform: none;
}

.lg-island-root[data-expanded="true"] .lg-island-pill::after {
	opacity: 0;
}

.lg-island-root[data-expanded="false"] .lg-island-pill::before {
	/* Static sheen: breathing a full-pill overlay repaints the capsule every
	   animation frame even when nothing else moves. The orb carries the life. */
	opacity: 0.46;
}

.lg-island-drawer {
	display: grid;
	grid-template-rows: 0fr;
	width: 100%;
	min-width: 0;
	opacity: 0;
	visibility: hidden;
	transform: translateY(-7px) scale(0.985);
	transform-origin: top center;
	pointer-events: none;
	transition:
		grid-template-rows 0.46s var(--island-spring),
		opacity 0.24s ease,
		transform 0.46s var(--island-spring),
		visibility 0s linear 0.46s;
}

.lg-island-drawer[data-open="true"] {
	grid-template-rows: 1fr;
	opacity: 1;
	visibility: visible;
	transform: none;
	pointer-events: auto;
	transition-delay: 0s;
}

.lg-island-drawer-inner {
	min-height: 0;
	overflow: hidden;
}

.lg-island-root .lg-island-panel {
	width: 100%;
	-webkit-app-region: no-drag;
	min-width: 0;
	max-width: none;
	margin-top: -1px;
	padding: 12px 13px 13px;
	border: 0.5px solid color-mix(in srgb, var(--island-hair) 82%, transparent);
	border-top: 0;
	border-radius: 16px 16px 28px 28px;
	background: var(--island-glass-strong);
	box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--island-inner-hi) 32%, transparent);
	backdrop-filter: blur(18px) saturate(1.2);
	-webkit-backdrop-filter: blur(18px) saturate(1.2);
	animation: none;
}

.lg-island-root .lg-island-panel-head {
	display: none;
}

.lg-island-live[data-state="on"] {
	animation: lg-island-orb-breathe 4.2s ease-in-out infinite;
}

/* Low-frame-budget fallback: drop only the expensive live backdrop pass.
   Motion stays on purpose. Disabling the spring made the island snap open,
   which reads as broken rather than fast; the capsule is already blur-free,
   so the glass cost left here is the panel's backdrop sampling. */
.lg-island-root[data-lowfx="true"] .lg-island-pill,
.lg-island-root[data-lowfx="true"] .lg-island-panel {
	backdrop-filter: none;
	-webkit-backdrop-filter: none;
}

/* ---------------------------------------------------------------------------
   Dynamic Island v6 — compositor-first geometry
   Width and grid-row animation relaid out the capsule and panel every frame,
   which is what turned the spring into a slideshow on a wallpaper-heavy page.
   The root keeps its expanded width; the visible capsule grows with a
   transform and the panel is revealed with clip-path. Expanding changes no
   layout. The panel stays mounted, so moving the pointer down from the bar
   into it is still inside the same hover root and cannot collapse it.
--------------------------------------------------------------------------- */
.lg-island-root:not([data-offline="true"]) {
	--island-expanded-w: min(640px, calc(100vw - 20px));
	--island-compact-w: min(344px, calc(100vw - 20px));
	width: var(--island-expanded-w);
	height: 46px;
	gap: 0;
	transition: none;
	pointer-events: none;
	overflow: visible;
}

.lg-island-root:not([data-offline="true"])[data-form="expanded"] {
	box-shadow: none;
}

/* Collapsed: the compact capsule is its own layer and fades while the wide
   skin grows underneath it. Its box never changes size. */
.lg-island-root:not([data-offline="true"]) > .lg-island-pill.lg-island-compact {
	position: relative;
	z-index: 3;
	/* 灵动岛长度随文字伸缩(概念稿): 收起胶囊取内容宽,不再写死 344px */
	width: max-content;
	max-width: min(var(--island-compact-max, 560px), calc(100vw - 24px), 100%);
	height: 38px;
	min-height: 38px;
	margin: 4px auto 0;
	padding: 6px 15px 6px 6px;
	border-radius: 999px;
	background: var(--island-glass);
	-webkit-backdrop-filter: blur(30px) saturate(1.34);
	backdrop-filter: blur(30px) saturate(1.34);
	box-shadow:
		0 14px 36px color-mix(in srgb, var(--island-shadow-color) 72%, transparent),
		0 2px 8px color-mix(in srgb, var(--island-shadow-color) 48%, transparent),
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px color-mix(in srgb, var(--island-hair) 82%, transparent);
	transition:
		opacity 0.18s ease,
		transform 0.42s var(--island-spring);
	opacity: 1;
	transform: none;
}

.lg-island-root:not([data-offline="true"])[data-expanded="true"] > .lg-island-pill.lg-island-compact {
	display: flex;
	height: 38px;
	min-height: 38px;
	padding: 6px 15px 6px 6px;
	border-radius: 999px;
	background: transparent;
	box-shadow: none;
	opacity: 0;
	transform: translateY(-2px) scale(0.985);
	pointer-events: none;
	transition:
		opacity 0.16s ease 0.12s,
		transform 0.42s var(--island-spring);
}

/* While the wide skin grows, the compact title remains centred on top of it
   and cross-fades into the left-aligned expanded title. Without this the
   capsule is briefly a blank white bar between the two title layers. */
.lg-island-root:not([data-offline="true"])[data-expanded="true"] > .lg-island-pill.lg-island-compact::before {
	opacity: 0;
}

/* Expanded top bar: transparent button over a skin that is always laid out at
   full width. Only transform changes, so no text reflows during the spring. */
.lg-island-root:not([data-offline="true"]) > .lg-island-expanded {
	position: absolute;
	inset: 0;
	z-index: 2;
	display: flex;
	align-items: center;
	width: 100%;
	height: 46px;
	min-height: 46px;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 28px;
	background: transparent;
	color: inherit;
	font: inherit;
	text-align: left;
	cursor: pointer;
	user-select: none;
	-webkit-app-region: no-drag;
	opacity: 1;
	visibility: visible;
	pointer-events: auto;
	transition: opacity 0.18s ease;
}

.lg-island-root:not([data-offline="true"])[data-expanded="false"] > .lg-island-expanded {
	opacity: 0;
	visibility: hidden;
	pointer-events: none;
	transition:
		opacity 0.18s ease,
		visibility 0s linear 0.46s;
}

.lg-island-root:not([data-offline="true"]) .lg-island-expanded-skin {
	position: absolute;
	inset: 0;
	z-index: 0;
	display: block;
	width: 100%;
	height: 100%;
	min-height: 0;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 28px 28px 16px 16px;
	background: var(--island-glass-strong);
	-webkit-backdrop-filter: blur(30px) saturate(1.34);
	backdrop-filter: blur(30px) saturate(1.34);
	box-shadow:
		0 14px 36px color-mix(in srgb, var(--island-shadow-color) 72%, transparent),
		0 2px 8px color-mix(in srgb, var(--island-shadow-color) 48%, transparent),
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px color-mix(in srgb, var(--island-hair) 82%, transparent);
	pointer-events: none;
	transform-origin: center;
	transform: scaleX(var(--island-compact-ratio, 0.5375)) scaleY(0.8261);
	transition: transform 0.46s var(--island-spring);
}

.lg-island-root:not([data-offline="true"])[data-expanded="true"] .lg-island-expanded-skin {
	transform: none;
}

.lg-island-root:not([data-offline="true"]) .lg-island-expanded-content {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	gap: 10px;
	width: 100%;
	height: 46px;
	padding: 7px 15px 7px 7px;
	box-sizing: border-box;
	opacity: 0;
	transform: translateY(2px);
	pointer-events: none;
	transition:
		opacity 0.18s ease 0.16s,
		transform 0.34s var(--island-spring) 0.16s;
}

.lg-island-root:not([data-offline="true"])[data-expanded="true"] .lg-island-expanded-content {
	opacity: 1;
	transform: none;
}

.lg-island-root:not([data-offline="true"])[data-expanded="false"] .lg-island-expanded-content {
	transition:
		opacity 0.1s ease,
		transform 0.18s ease;
}

.lg-island-root:not([data-offline="true"]) .lg-island-expanded-content .lg-island-chevron {
	transform: rotate(180deg);
}

/* The panel is absolutely positioned under the bar. No grid-row animation:
   clip-path reveals it and it keeps a fixed, scrollable height. */
.lg-island-root:not([data-offline="true"]) > .lg-island-drawer {
	position: absolute;
	top: 46px;
	left: 0;
	z-index: 0;
	display: block;
	width: 100%;
	min-width: 0;
	opacity: 0;
	visibility: hidden;
	pointer-events: none;
	transform: translateY(-10px) scale(0.988);
	transform-origin: top center;
	transition:
		opacity 0.2s ease,
		transform 0.46s var(--island-spring),
		visibility 0s linear 0.46s;
}

.lg-island-root:not([data-offline="true"]) > .lg-island-drawer[data-open="true"] {
	opacity: 1;
	visibility: visible;
	pointer-events: auto;
	transform: none;
	transition-delay: 0s;
}

.lg-island-root:not([data-offline="true"]) > .lg-island-drawer .lg-island-drawer-inner {
	min-height: 0;
	overflow: visible;
	display: block;
}

.lg-island-root:not([data-offline="true"]) .lg-island-panel {
	width: 100%;
	max-height: min(68vh, var(--island-panel-max-h, 620px));
	overflow-y: auto;
	overflow-x: hidden;
	overscroll-behavior: contain;
	scrollbar-width: thin;
	-webkit-backdrop-filter: blur(30px) saturate(1.34);
	backdrop-filter: blur(30px) saturate(1.34);
}

@keyframes lg-island-sheen-breathe {
	0%, 100% { opacity: 0.34; }
	50% { opacity: 0.54; }
}

@keyframes lg-island-orb-breathe {
	0%, 100% {
		transform: scale(1);
		box-shadow:
			inset 0 0 0 0.5px var(--island-hair),
			0 0 14px color-mix(in srgb, var(--island-accent) 16%, transparent);
	}
	50% {
		transform: scale(1.045);
		box-shadow:
			inset 0 0 0 0.5px var(--island-hair),
			0 0 22px color-mix(in srgb, var(--island-accent) 28%, transparent);
	}
}

.lg-island-root[data-offline="true"] .lg-island-pill {
	background: color-mix(in srgb, var(--island-glass) 82%, rgba(255, 120, 120, 0.08));
}

.lg-island-action-time {
	margin-left: 7px;
	color: var(--island-ink-3);
	font-variant-numeric: tabular-nums;
}

.lg-island-action-time[data-expired="true"] {
	color: #ffc46b;
}

.lg-island-strict-pending {
	display: flex;
	flex-direction: column;
	gap: 8px;
	box-sizing: border-box;
	width: 100%;
	max-height: min(38vh, 420px);
	padding: 2px;
	overflow: auto;
	text-align: left;
}

.lg-island-strict-pending .lg-island-action {
	border-radius: 16px;
	color: #f4f6fb;
}

@media (prefers-reduced-motion: reduce) {
	.lg-island-root,
	.lg-island-root .lg-island-pill,
	.lg-island-drawer,
	.lg-island-root .lg-island-panel {
		transition: none;
	}
	.lg-island-root .lg-island-pill::before,
	.lg-island-live[data-state="on"] {
		animation: none;
	}
}

@media (prefers-reduced-motion: reduce) {
	.lg-island-pill,
	.lg-island-whale,
	.lg-island-chevron,
	.lg-island-dot,
	.lg-island-panel,
	.lg-island-strict {
		animation: none;
		transition: none;
	}
}

/* ---- dsh-context（上下文洞察）适配 ---- */
/*
 * dsh-context 用 body[data-ds-dark-theme] 是否存在决定自己的明暗分支。主题引擎
 * 不写这个属性（只改写 --dsw-alias-* 令牌），插件于是永远走浅色分支，把
 * .lc-ov-page 画成不透明浅灰 #f1f3f5；引擎的墨色（ink）却是白字——白字白底，
 * 对比度只有 1.04。这里把插件自己消费的 --lc-* 变量钉在引擎的实时令牌上：
 * 声明落在插件根节点自身，胜过从 body 继承来的浅色值，也不受两边样式表插入
 * 顺序影响；ink 翻转时画布、轨道、细线一起跟着翻。
 */
.lc-ov-page,
.lc-root {
	--lc-canvas: var(--dsw-alias-bg-base);
	--lc-control-track: var(--dsw-alias-bg-layer-2);
	--lc-subpanel-bg: var(--dsw-alias-bg-layer-2);
	--lc-list-stripe: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
	--lc-line-fine: 0.5px solid color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);
	--lc-line-strong: 0.5px solid color-mix(in srgb, var(--dsw-alias-label-primary) 20%, transparent);
	--lc-line-dashed: 0.5px dashed color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent);
}

/* ---------------------------------------------------------------------------
   Dynamic Island v7 — independent optical material
   The island follows the theme engine's two backgrounds without borrowing its
   glass budget: "liquid" samples the built-in liquid-glass wallpaper with a
   refractive accent wash, "frost" is the island's own static frost for WE,
   elysia and custom wallpapers. All values come from islandMaterial settings,
   so changing the wallpaper module never silently repaints the capsule.
--------------------------------------------------------------------------- */
.lg-island-root[data-material] {
	/* The pane is the island's own material: a fixed deep tint, not the page's
	   overlay token. The theme engine's overlay is translucent and can be light
	   (the actual WE wallpaper session made it cream), which turned the capsule
	   into a light pane with white labels. A fixed tint keeps the material
	   independent of the page and the labels readable. The configured alpha is
	   the final pane alpha; the backdrop blur does the glass work. */
	--island-glass: rgb(18 22 31 / var(--island-glass-pct, 66%));
	--island-glass-strong: rgb(18 22 31 / var(--island-glass-strong-pct, 76%));
	/* The theme's label token follows the page; the island's ink must follow
	   the island's dark material instead. */
	--island-ink: rgba(246, 248, 252, 0.96);
	--island-ink-2: rgba(246, 248, 252, 0.7);
	--island-ink-3: rgba(246, 248, 252, 0.54);
	/* One filter definition keeps capsule, skin and panel optically identical.
	   The variables are emitted by islandMaterialConfig in 16-island.js. */
	--island-material-filter: blur(var(--island-material-blur, 30px))
		saturate(var(--island-material-saturation, 1.34))
		brightness(var(--island-material-brightness, 1.02));
}

/* Fill and backdrop pass: compact capsule stays at the user's opacity, the
   expanded skin and panel get a slightly denser version so text keeps its
   contrast over a bright wallpaper. */
.lg-island-root[data-material]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact {
	background-color: var(--island-glass);
}

.lg-island-root[data-material]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material]:not([data-offline="true"]) .lg-island-panel {
	background-color: var(--island-glass-strong);
}

.lg-island-root[data-material]:not([data-offline="true"])[data-expanded="true"] > .lg-island-pill.lg-island-compact {
	background-color: transparent;
	background-image: none;
}

.lg-island-root[data-material]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material]:not([data-offline="true"]) .lg-island-panel {
	-webkit-backdrop-filter: var(--island-material-filter);
	backdrop-filter: var(--island-material-filter);
}

/* Liquid: a cool accent wash on the left, a faint counter-light on the right,
   and one diagonal specular. It reads as a thick refractive slab without
   adding a second backdrop pass or a moving shader behind the text. */
.lg-island-root[data-material="liquid"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="liquid"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="liquid"]:not([data-offline="true"]) .lg-island-panel {
	background-image:
		radial-gradient(130% 180% at 6% -60%, color-mix(in srgb, var(--island-accent) 20%, transparent), transparent 52%),
		radial-gradient(110% 160% at 92% 140%, color-mix(in srgb, var(--island-accent) 9%, transparent), transparent 62%),
		linear-gradient(118deg, transparent 20%, var(--island-hi-soft) 48%, transparent 74%);
	background-repeat: no-repeat;
}

/* Frost: the island's own built-in frosted pane. The grain is baked into an
   inline SVG with the user's alpha, so grain=0 is a clean glass and grain=.6
   is a visible paper-like frost. No external texture or runtime canvas. */
.lg-island-root[data-material="frost"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="frost"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="frost"]:not([data-offline="true"]) .lg-island-panel {
	background-image:
		var(--island-noise),
		radial-gradient(120% 100% at 50% -40%, var(--island-hi-soft), transparent 64%);
	background-size: 180px 180px, auto;
	background-repeat: repeat, no-repeat;
	background-blend-mode: soft-light, normal;
}

/* Specular layer. Liquid gets the long diagonal streak and a strong top-left
   bloom; frost gets a quieter, wider bloom so the grain stays the texture. */
.lg-island-root[data-material="liquid"] .lg-island-pill::before,
.lg-island-root[data-material="liquid"] .lg-island-panel::before {
	background:
		linear-gradient(112deg, transparent 8%, var(--island-hi) 30%, transparent 48%),
		radial-gradient(100% 90% at 50% -45%, var(--island-hi-soft), transparent 66%);
	opacity: 0.9;
}

.lg-island-root[data-material="frost"] .lg-island-pill::before,
.lg-island-root[data-material="frost"] .lg-island-panel::before {
	background:
		radial-gradient(110% 100% at 50% -42%, var(--island-hi-soft), transparent 70%),
		linear-gradient(180deg, rgb(var(--island-tint, 255 255 255) / 0.03), transparent 36%);
	opacity: 0.62;
}

/* 毛玻璃(glass): 中性半透明磨砂 + 背景模糊; 与液态/霜材质共用同一套变量。 */
.lg-island-root[data-material="glass"]:not([data-offline="true"]) {
	--island-glass: rgb(74 82 98 / var(--island-glass-pct, 66%));
	--island-glass-strong: rgb(74 82 98 / var(--island-glass-strong-pct, 76%));
}

.lg-island-root[data-material="glass"][data-theme="light"]:not([data-offline="true"]) {
	--island-glass: rgb(252 253 255 / var(--island-glass-pct, 66%));
	--island-glass-strong: rgb(252 253 255 / var(--island-glass-strong-pct, 76%));
}

.lg-island-root[data-material="glass"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="glass"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="glass"]:not([data-offline="true"]) .lg-island-panel {
	background-image:
		linear-gradient(180deg, rgb(255 255 255 / 0.18), transparent 46%),
		radial-gradient(120% 160% at 12% -70%, rgb(255 255 255 / 0.2), transparent 60%);
}

/* 自定义背景(custom): 由 --island-custom-bg 驱动(占位极光算法, 后续替换为用户提供的算法) */
.lg-island-root[data-material="custom"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="custom"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="custom"]:not([data-offline="true"]) .lg-island-panel {
	background-color: var(--island-glass-strong);
	background-image: var(--island-custom-bg);
	background-size: 160% 160%;
	background-position: 30% 20%;
}

.lg-island-root[data-material="custom"][data-theme="light"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="custom"][data-theme="light"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="custom"][data-theme="light"]:not([data-offline="true"]) .lg-island-panel {
	background-image: linear-gradient(180deg, rgb(255 255 255 / 0.34), transparent 50%), var(--island-custom-bg);
}

/* 展开/收起动画只走合成层(transform/opacity): 提升为独立合成层并去掉需要重绘的 clip-path 过渡 */
.lg-island-root .lg-island-pill,
.lg-island-root .lg-island-expanded,
.lg-island-root .lg-island-expanded-skin,
.lg-island-root .lg-island-drawer {
	will-change: transform, opacity;
}

/* Liquid edge: a cool hairline instead of the neutral border. Frost edge:
   a slightly brighter white rim, like a real frosted pane catching light. */
.lg-island-root[data-material="liquid"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="liquid"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="liquid"]:not([data-offline="true"]) .lg-island-panel {
	box-shadow:
		0 16px 42px color-mix(in srgb, var(--island-shadow-color) 70%, transparent),
		0 3px 12px color-mix(in srgb, var(--island-shadow-color) 44%, transparent),
		inset 0 1px 0 var(--island-inner-hi),
		inset 0 0 0 0.5px color-mix(in srgb, var(--island-accent) 22%, var(--island-hair));
}

.lg-island-root[data-material="frost"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material="frost"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material="frost"]:not([data-offline="true"]) .lg-island-panel {
	box-shadow:
		0 18px 44px color-mix(in srgb, var(--island-shadow-color) 66%, transparent),
		0 3px 10px color-mix(in srgb, var(--island-shadow-color) 42%, transparent),
		inset 0 1px 0 color-mix(in srgb, var(--island-inner-hi) 82%, transparent),
		inset 0 0 0 0.5px color-mix(in srgb, #fff 24%, var(--island-hair));
}

/* The offline capsule has no .lg-island-compact wrapper but still belongs to
   the same material family. */
.lg-island-root[data-material][data-offline="true"] > .lg-island-pill {
	background-color: var(--island-glass);
	-webkit-backdrop-filter: var(--island-material-filter);
	backdrop-filter: var(--island-material-filter);
}

/* Low-frame fallback wins over the material block: the style stays, the live
   backdrop pass goes. */
.lg-island-root[data-material][data-lowfx="true"] > .lg-island-pill,
.lg-island-root[data-material][data-lowfx="true"] .lg-island-expanded-skin,
.lg-island-root[data-material][data-lowfx="true"] .lg-island-panel {
	-webkit-backdrop-filter: none;
	backdrop-filter: none;
}

/* ---------------------------------------------------------------------------
   Dynamic Island v2 — interior console
   The v6 shell owns the capsule and drawer geometry; this block only restyles
   the panel interior. A large inset scrim raises local contrast without
   replacing the v7 material layer, so the material still shows through at the
   edges while card text no longer reads the page underneath. All cards and
   actions from the old panel are preserved; the new surface only groups them.
--------------------------------------------------------------------------- */
.lg-island-root[data-material]:not([data-offline="true"]) .lg-island-panel.lg-island-panel-v2 {
	display: flex;
	flex-direction: column;
	gap: 0;
	box-sizing: border-box;
	width: 100%;
	max-height: min(70vh, 640px);
	padding: 0;
	overflow-x: hidden;
	overflow-y: auto;
	overscroll-behavior: contain;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-top: 0;
	border-radius: 16px 16px 28px 28px;
	background-color: var(--island-glass-strong);
	/* Keep the v7 liquid/frost images underneath, but paint a deep local
	   scrim above them. Inset shadows sit below the content, so labels stay
	   crisp while the page behind the panel recedes. */
	box-shadow:
		inset 0 0 0 1000px rgba(5, 8, 13, 0.46),
		0 30px 80px rgba(0, 0, 0, 0.52),
		0 4px 18px rgba(0, 0, 0, 0.34),
		inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.18);
	color: var(--island-ink);
	font-size: 12px;
	scrollbar-width: thin;
	scrollbar-color: rgb(var(--island-tint, 255 255 255) / 0.22) transparent;
}

/* The fixed dark pane needs its own readable accents: the theme's status
   tokens can follow a light wallpaper and turn dark inside the island. */
/* No blur means no optical separation; raise the local scrim so low-FPS
   sessions do not read the page through the console. */
.lg-island-root[data-material][data-lowfx="true"] .lg-island-panel.lg-island-panel-v2 {
	box-shadow:
		inset 0 0 0 1000px rgba(5, 8, 13, 0.58),
		0 30px 80px rgba(0, 0, 0, 0.52),
		0 4px 18px rgba(0, 0, 0, 0.34),
		inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.18);
}

.lg-island-token {
	flex: 0 0 auto;
	padding: 0 1px;
	color: var(--island-ink-3, rgba(246, 248, 252, 0.54));
	font-size: 10px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	letter-spacing: 0.01em;
	white-space: nowrap;
}

.lg-island-panel-v2 {
	--island-accent: #9db7ff;
	--island-status-thinking: #9db7ff;
	--island-status-tool: #6ee7b7;
	--island-status-wait: #ffc46b;
	--island-status-fail: #ff8f9e;
	--island-status-done: #8fe7b8;
}

.lg-island-panel-v2,
.lg-island-panel-v2 * {
	box-sizing: border-box;
}

.lg-island-panel-v2 button {
	font-family: inherit;
}

.lg-island-panel-v2 .li2-head {
	position: sticky;
	top: 0;
	z-index: 4;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex: 0 0 auto;
	padding: 12px 16px 10px;
	border-bottom: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.08);
	border-radius: 16px 16px 0 0;
	background: linear-gradient(180deg, rgba(8, 12, 18, 0.94), rgba(8, 12, 18, 0.82));
}

.lg-island-panel-v2 .li2-brand {
	display: flex;
	align-items: center;
	gap: 9px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-brand-orb {
	flex: 0 0 auto;
	width: 9px;
	height: 9px;
	border-radius: 50%;
	background: var(--island-status-tool);
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--island-status-tool) 16%, transparent);
}

.lg-island-panel-v2 .li2-brand[data-live="false"] .li2-brand-orb {
	background: var(--island-status-wait);
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--island-status-wait) 16%, transparent);
}

.lg-island-panel-v2 .li2-brand-copy {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-brand-name {
	color: var(--island-ink);
	font-size: 13px;
	font-weight: 700;
	letter-spacing: 0.01em;
	line-height: 1.15;
}

.lg-island-panel-v2 .li2-brand-sub {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 9.5px;
	line-height: 1.2;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-head-stats {
	display: flex;
	align-items: center;
	gap: 6px;
	flex: 0 0 auto;
}

.lg-island-panel-v2 .li2-stat {
	display: inline-flex;
	align-items: baseline;
	gap: 4px;
	padding: 3px 7px;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.06);
	color: var(--island-ink-2);
	font-size: 9px;
	line-height: 1.35;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-stat b {
	color: var(--island-ink);
	font-size: 10.5px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-v2 .li2-stat[data-tone="warn"] {
	background: rgba(255, 196, 107, 0.12);
	color: #ffd08c;
}

.lg-island-panel-v2 .li2-stat[data-tone="warn"] b {
	color: #ffd08c;
}

.lg-island-panel-v2 .li2-close {
	display: grid;
	place-items: center;
	width: 24px;
	height: 24px;
	padding: 0;
	border: 0.5px solid transparent;
	border-radius: 8px;
	background: transparent;
	color: var(--island-ink-3);
	font-size: 16px;
	line-height: 1;
	cursor: pointer;
	appearance: none;
	transition: background 0.16s ease, color 0.16s ease;
}

.lg-island-panel-v2 .li2-close:hover {
	border-color: rgb(var(--island-tint, 255 255 255) / 0.08);
	background: rgb(var(--island-tint, 255 255 255) / 0.08);
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-body {
	display: flex;
	flex-direction: column;
	gap: 12px;
	flex: 0 0 auto;
	padding: 12px 16px 14px;
}

.lg-island-panel-v2 .li2-modes {
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 3px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.09);
	border-radius: 11px;
	background: rgb(var(--island-tint, 255 255 255) / 0.035);
}

.lg-island-panel-v2 .li2-modes-label {
	margin: 0 auto 0 7px;
	color: var(--island-ink-3);
	font-size: 9px;
	font-weight: 700;
	letter-spacing: 0.09em;
	text-transform: uppercase;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-mode {
	flex: 0 0 auto;
	padding: 5px 10px;
	border: 0.5px solid transparent;
	border-radius: 8px;
	background: transparent;
	color: var(--island-ink-3);
	font-size: 10.5px;
	font-weight: 600;
	line-height: 1.2;
	cursor: pointer;
	appearance: none;
	transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.lg-island-panel-v2 .li2-mode:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.06);
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-mode[data-active="true"] {
	border-color: rgb(var(--island-glow-rgb, 157 183 255) / 0.28);
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.16);
	color: #e6edff;
}

.lg-island-panel-v2 .li2-section {
	display: flex;
	flex-direction: column;
	gap: 7px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-section-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-section-title {
	color: var(--island-ink-3);
	font-size: 9px;
	font-weight: 700;
	letter-spacing: 0.1em;
	line-height: 1.3;
	text-transform: uppercase;
}

.lg-island-panel-v2 .li2-section-count {
	color: var(--island-ink-3);
	font-size: 9px;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-section-head--decision .li2-section-title,
.lg-island-panel-v2 .li2-section-count[data-tone="warn"] {
	color: #ffc46b;
}

/* ---- featured active session ---- */
.lg-island-panel-v2 .li2-now {
	position: relative;
	display: flex;
	flex-direction: column;
	gap: 7px;
	width: 100%;
	padding: 12px 14px 12px 16px;
	overflow: hidden;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
	border-radius: 16px;
	background: linear-gradient(135deg, rgb(var(--island-tint, 255 255 255) / 0.075), rgb(var(--island-tint, 255 255 255) / 0.018));
	color: var(--island-ink);
	text-align: left;
	cursor: pointer;
	appearance: none;
	transition: background 0.16s ease, border-color 0.16s ease;
}

.lg-island-panel-v2 .li2-now:hover {
	border-color: rgb(var(--island-tint, 255 255 255) / 0.18);
	background: linear-gradient(135deg, rgb(var(--island-tint, 255 255 255) / 0.1), rgb(var(--island-tint, 255 255 255) / 0.028));
}

.lg-island-panel-v2 .li2-now::before {
	content: "";
	position: absolute;
	top: 13px;
	bottom: 13px;
	left: 0;
	width: 3px;
	border-radius: 0 3px 3px 0;
	background: var(--island-status-thinking);
}

.lg-island-panel-v2 .li2-now[data-status="tool_running"]::before {
	background: var(--island-status-tool);
}

.lg-island-panel-v2 .li2-now[data-status="failed"]::before,
.lg-island-panel-v2 .li2-now[data-status="cancelled"]::before {
	background: var(--island-status-fail);
}

.lg-island-panel-v2 .li2-now[data-status="awaiting_approval"]::before,
.lg-island-panel-v2 .li2-now[data-status="awaiting_input"]::before {
	background: var(--island-status-wait);
}

.lg-island-panel-v2 .li2-now-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.lg-island-panel-v2 .li2-now-kicker {
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-weight: 700;
	letter-spacing: 0.12em;
	line-height: 1.3;
	text-transform: uppercase;
}

.lg-island-panel-v2 .li2-now-status {
	color: color-mix(in srgb, var(--island-accent) 66%, white);
	font-size: 10px;
	font-weight: 600;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-now-title {
	display: -webkit-box;
	overflow: hidden;
	color: var(--island-ink);
	font-size: 16px;
	font-weight: 650;
	letter-spacing: -0.01em;
	line-height: 1.3;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
}

.lg-island-panel-v2 .li2-now-meta {
	display: flex;
	align-items: center;
	gap: 7px;
	flex-wrap: wrap;
	overflow: hidden;
	color: var(--island-ink-2);
	font-size: 10px;
	line-height: 1.35;
}

.lg-island-panel-v2 .li2-now-tool {
	padding: 1px 5px;
	border-radius: 5px;
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 9.5px;
}

.lg-island-panel-v2 .li2-now-context {
	display: flex;
	align-items: center;
	gap: 8px;
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .li2-now-context-bar {
	flex: 1 1 auto;
	height: 3px;
	overflow: hidden;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-now-context-bar i {
	display: block;
	height: 100%;
	border-radius: inherit;
	background: var(--island-accent);
}

/* ---- compact focus strip (the reminder keeps the full action card) ---- */
.lg-island-panel-v2 .li2-focus {
	display: grid;
	grid-template-columns: 34px minmax(0, 1fr) auto;
	align-items: center;
	gap: 10px;
	padding: 9px 12px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.08);
	border-radius: 14px;
	background: rgb(var(--island-tint, 255 255 255) / 0.035);
}

.lg-island-panel-v2 .li2-focus[data-health="green"] {
	--li2-focus-color: #6ee7b7;
}

.lg-island-panel-v2 .li2-focus[data-health="yellow"] {
	--li2-focus-color: #ffc46b;
}

.lg-island-panel-v2 .li2-focus[data-health="red"] {
	--li2-focus-color: #ff8f9e;
}

.lg-island-panel-v2 .li2-focus-ring {
	position: relative;
	display: grid;
	place-items: center;
	width: 34px;
	height: 34px;
	border-radius: 50%;
	background: conic-gradient(var(--li2-focus-color) var(--li2-progress), rgb(var(--island-tint, 255 255 255) / 0.12) 0);
}

.lg-island-panel-v2 .li2-focus-ring::after {
	content: "";
	position: absolute;
	inset: 3px;
	border-radius: 50%;
	background: #0b1017;
}

.lg-island-panel-v2 .li2-focus-ring span {
	position: relative;
	z-index: 1;
	color: var(--island-ink);
	font-size: 9px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-v2 .li2-focus-copy {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-focus-kicker {
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-weight: 700;
	letter-spacing: 0.1em;
	line-height: 1.3;
	text-transform: uppercase;
}

.lg-island-panel-v2 .li2-focus-time {
	color: var(--island-ink);
	font-size: 14px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	line-height: 1.25;
}

.lg-island-panel-v2 .li2-focus-time small {
	margin-left: 4px;
	color: var(--island-ink-3);
	font-size: 9px;
	font-weight: 500;
}

.lg-island-panel-v2 .li2-focus-sub {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 9.5px;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-focus-restart {
	padding: 4px 6px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--island-ink-2);
	font-size: 9.5px;
	cursor: pointer;
	appearance: none;
}

.lg-island-panel-v2 .li2-focus-restart:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.08);
	color: var(--island-ink);
}

/* ---- session rows ---- */
.lg-island-panel-v2 .li2-session-list {
	display: flex;
	flex-direction: column;
	border-top: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.07);
}

/* Scroll mode is a single tray of conversation cards: every row is a card,
   the panel (not a nested box) is the scroll surface, and clicking a card
   switches to that session. */
.lg-island-panel-v2 .li2-session-list--cards {
	gap: 7px;
	padding: 2px 0 1px;
	border-top: 0;
}

.lg-island-panel-v2 .li2-session-list--cards .li2-session {
	padding: 9px 10px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.085);
	border-bottom: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.085);
	border-radius: 12px;
	background: linear-gradient(180deg, rgb(var(--island-tint, 255 255 255) / 0.052), rgb(var(--island-tint, 255 255 255) / 0.028));
	box-shadow: inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.045);
	transition: border-color 0.16s ease, background 0.16s ease;
}

.lg-island-panel-v2 .li2-session-list--cards .li2-session:hover {
	border-color: rgb(var(--island-glow-rgb, 157 183 255) / 0.22);
	background: linear-gradient(180deg, rgb(var(--island-glow-rgb, 157 183 255) / 0.11), rgb(var(--island-tint, 255 255 255) / 0.04));
}

.lg-island-panel-v2 .li2-session-list--cards .li2-session:last-child {
	border-bottom: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.085);
}

.lg-island-panel-v2 .li2-session-list--cards .li2-session-rail {
	height: 28px;
}

/* ---- scroll deck: one full-height conversation card per viewport ---- */
.lg-island-panel-v2 .li2-deck-section {
	gap: 8px;
}

.lg-island-panel-v2 .li2-deck {
	position: relative;
	height: clamp(232px, 29vh, 244px);
	padding: 1px 2px 10px;
	overflow: hidden;
	overscroll-behavior: contain;
}

.lg-island-panel-v2 .li2-deck[data-tall="true"] {
	height: clamp(300px, 44vh, 368px);
}

.lg-island-panel-v2 .li2-deck-stage {
	position: relative;
	height: 100%;
	perspective: 980px;
	perspective-origin: 50% 50%;
	transform-style: preserve-3d;
}

.lg-island-panel-v2 .li2-deck-face {
	position: absolute;
	inset: 0;
	z-index: 1;
	opacity: 0.28;
	transform: translate3d(0, 58%, -90px) rotateX(-62deg) scale(0.9);
	transform-origin: 50% 50%;
	backface-visibility: hidden;
	pointer-events: none;
	will-change: transform, opacity, filter;
	transition: none;
}

.lg-island-panel-v2 .li2-deck-card {
	position: relative;
	display: flex;
	flex: 0 0 auto;
	flex-direction: column;
	gap: 6px;
	width: 100%;
	height: 100%;
	min-height: 100%;
	padding: 10px 13px 8px 16px;
	overflow: hidden;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.115);
	border-radius: 15px;
	background:
		radial-gradient(120% 90% at 8% 0%, rgb(var(--island-glow-rgb, 157 183 255) / 0.11), transparent 54%),
		linear-gradient(145deg, rgb(var(--island-tint, 255 255 255) / 0.075), rgb(var(--island-tint, 255 255 255) / 0.022));
	box-shadow:
		inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.055),
		0 8px 24px rgba(0, 0, 0, 0.14);
	color: var(--island-ink);
	text-align: left;
	cursor: pointer;
	scroll-snap-align: start;
	scroll-snap-stop: always;
	appearance: none;
	transition: border-color 0.16s ease, background 0.16s ease;
}

.lg-island-panel-v2 .li2-deck-card > * {
	flex-shrink: 0;
}

.lg-island-panel-v2 .li2-deck-card:hover {
	border-color: rgb(var(--island-glow-rgb, 157 183 255) / 0.3);
	background:
		radial-gradient(120% 90% at 8% 0%, rgb(var(--island-glow-rgb, 157 183 255) / 0.16), transparent 56%),
		linear-gradient(145deg, rgb(var(--island-tint, 255 255 255) / 0.095), rgb(var(--island-tint, 255 255 255) / 0.03));
}

.lg-island-panel-v2 .li2-deck-card::before {
	content: "";
	position: absolute;
	top: 12px;
	bottom: 12px;
	left: 0;
	width: 3px;
	border-radius: 0 3px 3px 0;
	background: var(--island-status-thinking);
}

.lg-island-panel-v2 .li2-deck-card[data-status="tool_running"]::before {
	background: var(--island-status-tool);
}

.lg-island-panel-v2 .li2-deck-card[data-status="failed"]::before,
.lg-island-panel-v2 .li2-deck-card[data-status="cancelled"]::before {
	background: var(--island-status-fail);
}

.lg-island-panel-v2 .li2-deck-card[data-status="awaiting_approval"]::before,
.lg-island-panel-v2 .li2-deck-card[data-status="awaiting_input"]::before {
	background: var(--island-status-wait);
}

.lg-island-panel-v2 .li2-deck-head {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-deck-index {
	flex: 0 0 auto;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
	font-weight: 700;
	letter-spacing: 0.06em;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-deck-head .lg-island-dot {
	width: 6px;
	height: 6px;
	flex: 0 0 auto;
}

.lg-island-panel-v2 .li2-deck-status {
	overflow: hidden;
	color: var(--island-ink-2);
	font-size: 9.5px;
	font-weight: 600;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-head-tokens {
	flex: 0 0 auto;
	margin-left: auto;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-deck-title {
	overflow: hidden;
	color: var(--island-ink);
	font-size: 15px;
	font-weight: 650;
	letter-spacing: -0.01em;
	line-height: 1.25;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-summary {
	display: flex;
	align-items: center;
	gap: 6px;
	overflow: hidden;
	min-width: 0;
	color: var(--island-ink-3);
	font-size: 9.5px;
	line-height: 1.3;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-turn {
	flex: 0 0 auto;
}

.lg-island-panel-v2 .li2-deck-now {
	overflow: hidden;
	flex: 0 1 auto;
	padding: 1px 5px;
	border-radius: 5px;
	background: rgb(var(--island-tint, 255 255 255) / 0.075);
	color: var(--island-ink);
	font-family: inherit;
	font-size: 9px;
	font-weight: 600;
	text-overflow: ellipsis;
}

.lg-island-panel-v2 .li2-deck-sub {
	overflow: hidden;
	min-width: 0;
	text-overflow: ellipsis;
}

.lg-island-panel-v2 .li2-deck-context {
	display: flex;
	align-items: center;
	gap: 7px;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-bar {
	flex: 1 1 auto;
	height: 3px;
	overflow: hidden;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-deck-bar i {
	display: block;
	height: 100%;
	border-radius: inherit;
	background: var(--island-accent);
}

.lg-island-panel-v2 .li2-deck-metrics {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	overflow: hidden;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.075);
	border-radius: 9px;
	background: rgb(var(--island-tint, 255 255 255) / 0.022);
}

.lg-island-panel-v2 .li2-deck-metrics > span {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
	padding: 5px 7px;
	border-right: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.065);
}

.lg-island-panel-v2 .li2-deck-metrics > span:last-child {
	border-right: 0;
}

.lg-island-panel-v2 .li2-deck-metrics small {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 8px;
	font-weight: 500;
	line-height: 1.2;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-metrics b {
	overflow: hidden;
	color: var(--island-ink);
	font-size: 11px;
	font-variant-numeric: tabular-nums;
	font-weight: 650;
	line-height: 1.2;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-steps {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.lg-island-panel-v2 .li2-deck-step,
.lg-island-panel-v2 .li2-deck-approval {
	display: grid;
	grid-template-columns: 42px minmax(0, 1fr);
	gap: 6px;
	align-items: start;
	min-width: 0;
}

.lg-island-panel-v2 .li2-deck-label {
	padding-top: 1px;
	color: var(--island-ink-3);
	font-size: 8px;
	font-weight: 650;
	letter-spacing: 0.05em;
	line-height: 1.3;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-copy {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-deck-copy b {
	overflow: hidden;
	color: var(--island-ink-2);
	font-family: inherit;
	font-size: 9.5px;
	font-weight: 600;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-copy small {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 8.5px;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-step--now .li2-deck-copy b {
	color: color-mix(in srgb, var(--island-accent) 70%, white);
}

.lg-island-panel-v2 .li2-deck-approval .li2-deck-copy b {
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.lg-island-panel-v2 .li2-deck-approval {
	padding: 5px 7px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.07);
	border-radius: 8px;
	background: rgb(var(--island-tint, 255 255 255) / 0.025);
}

.lg-island-panel-v2 .li2-deck-approval[data-pending="true"] {
	border-color: rgba(255, 196, 107, 0.26);
	background: rgba(255, 196, 107, 0.07);
}

.lg-island-panel-v2 .li2-deck-approval[data-pending="true"] .li2-deck-label {
	color: #ffc46b;
}

.lg-island-panel-v2 .li2-deck-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-top: auto;
	padding-top: 1px;
	color: var(--island-ink-3);
	font-size: 8px;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-deck-hint {
	flex: 0 0 auto;
	color: var(--island-ink-3);
}

@media (max-width: 430px) {
	.lg-island-panel-v2 .li2-deck {
		height: clamp(238px, 31vh, 252px);
	}

	.lg-island-panel-v2 .li2-deck[data-tall="true"] {
		height: clamp(300px, 52vh, 390px);
	}

	.lg-island-panel-v2 .li2-deck-card {
		padding-right: 10px;
	}

	.lg-island-panel-v2 .li2-deck-metrics > span {
		padding: 5px 5px;
	}
}



/* ---- console strip: clock, date, peak, balance, weather, usage ---- */
.lg-island-panel-v2 .li2-head.li2-console {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	gap: 12px;
	padding: 9px 14px 9px 16px;
}

.lg-island-panel-v2 .li2-console-main {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-clock {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-clock b {
	color: var(--island-ink);
	font-size: 25px;
	font-variant-numeric: tabular-nums;
	font-weight: 600;
	letter-spacing: -0.025em;
	line-height: 1;
}

.lg-island-panel-v2 .li2-console-date {
	display: flex;
	align-items: center;
	gap: 7px;
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 9px;
	line-height: 1.3;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-console-date span {
	overflow: hidden;
	text-overflow: ellipsis;
}

.lg-island-panel-v2 .li2-console-date em {
	color: var(--island-ink-3);
	font-style: normal;
	opacity: 0.82;
}

.lg-island-panel-v2 .li2-console-chips {
	display: flex;
	align-items: center;
	gap: 5px;
	flex-wrap: wrap;
	min-width: 0;
}

.lg-island-panel-v2 .li2-chip {
	overflow: hidden;
	max-width: 150px;
	padding: 2px 7px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.07);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.045);
	color: var(--island-ink-2);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
	line-height: 1.5;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-chip--peak[data-peak="true"] {
	border-color: rgba(255, 196, 107, 0.24);
	background: rgba(255, 196, 107, 0.08);
	color: #ffc46b;
}

.lg-island-panel-v2 .li2-chip--peak[data-peak="false"] {
	border-color: rgba(121, 211, 176, 0.22);
	background: rgba(121, 211, 176, 0.07);
	color: #8ad9bb;
}

.lg-island-panel-v2 .li2-console-sub {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-weather {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	overflow: hidden;
	max-width: 150px;
	color: var(--island-ink-2);
	font-size: 9px;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-weather i {
	font-size: 12px;
	font-style: normal;
	line-height: 1;
}

.lg-island-panel-v2 .li2-live {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	overflow: hidden;
	max-width: 150px;
	color: var(--island-ink-3);
	font-size: 8.5px;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-live i {
	width: 5px;
	height: 5px;
	flex: 0 0 auto;
	border-radius: 50%;
	background: var(--island-status-tool);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--island-status-tool) 14%, transparent);
}

.lg-island-panel-v2 .li2-live[data-live="false"] i {
	background: var(--island-status-wait);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--island-status-wait) 14%, transparent);
}

.lg-island-panel-v2 .li2-console .li2-close {
	flex: 0 0 auto;
}

/* ---- step diff: opened by clicking 上一步 / 这一步 ---- */
.lg-island-panel-v2 .li2-deck-step[data-detail="true"] {
	padding: 3px 5px;
	margin: -3px -5px;
	border-radius: 7px;
	cursor: zoom-in;
	transition: background 0.15s ease;
}

.lg-island-panel-v2 .li2-deck-step[data-detail="true"]:hover,
.lg-island-panel-v2 .li2-deck-step[data-detail="true"]:focus-visible {
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.1);
	outline: none;
}

.lg-island-panel-v2 .li2-deck-step[data-detail="true"] .li2-deck-copy small {
	text-decoration: underline dotted rgb(var(--island-glow-rgb, 157 183 255) / 0.5);
	text-underline-offset: 2px;
}

.lg-island-panel-v2 .li2-deck-diff {
	position: absolute;
	inset: 0;
	z-index: 6;
	display: flex;
	flex-direction: column;
	gap: 5px;
	padding: 9px 11px 8px;
	border-radius: inherit;
	background: linear-gradient(180deg, rgba(11, 15, 23, 0.98), rgba(8, 11, 17, 0.995));
	box-shadow: inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.06);
	cursor: default;
}

.lg-island-panel-v2 .li2-deck-diff-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-deck-diff-head > div {
	display: flex;
	flex-direction: column;
	gap: 1px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-deck-diff-head b {
	color: var(--island-ink);
	font-size: 10px;
	font-weight: 650;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-deck-diff-head small {
	overflow: hidden;
	color: var(--island-ink-3);
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 8px;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-deck-diff-close {
	display: grid;
	place-items: center;
	flex: 0 0 auto;
	width: 18px;
	height: 18px;
	padding: 0;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.08);
	border-radius: 6px;
	background: rgb(var(--island-tint, 255 255 255) / 0.05);
	color: var(--island-ink-3);
	font-size: 12px;
	line-height: 1;
	cursor: pointer;
	appearance: none;
}

.lg-island-panel-v2 .li2-deck-diff-close:hover {
	color: var(--island-ink);
	background: rgb(var(--island-tint, 255 255 255) / 0.12);
}

.lg-island-panel-v2 .li2-deck-diff-body {
	flex: 1 1 auto;
	overflow-y: auto;
	overscroll-behavior: contain;
	margin: 0 -4px;
	padding: 0 4px;
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 8px;
	line-height: 1.6;
	scrollbar-width: thin;
}

.lg-island-panel-v2 .li2-diff-line {
	display: grid;
	grid-template-columns: 10px minmax(0, 1fr);
	gap: 4px;
	min-width: 0;
	color: var(--island-ink-2);
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.lg-island-panel-v2 .li2-diff-line[data-type="add"] {
	background: rgba(88, 196, 142, 0.12);
	color: #b9e9d0;
}

.lg-island-panel-v2 .li2-diff-line[data-type="del"] {
	background: rgba(255, 107, 107, 0.11);
	color: #ffc2c2;
}

.lg-island-panel-v2 .li2-diff-line[data-type="same"] {
	color: var(--island-ink-3);
}

.lg-island-panel-v2 .li2-diff-line[data-type="gap"] {
	justify-content: center;
	color: var(--island-ink-3);
	opacity: 0.55;
}

.lg-island-panel-v2 .li2-diff-mark {
	text-align: center;
	font-weight: 700;
	user-select: none;
}

.lg-island-panel-v2 .li2-diff-line code {
	font: inherit;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.lg-island-panel-v2 .li2-deck-diff-foot {
	display: flex;
	align-items: center;
	gap: 10px;
	flex: 0 0 auto;
	color: var(--island-ink-3);
	font-size: 8px;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-deck-diff-foot [data-type="add"] {
	color: #8ad9bb;
}

.lg-island-panel-v2 .li2-deck-diff-foot [data-type="del"] {
	color: #ff9f9f;
}

@media (max-width: 720px) {
	.lg-island-panel-v2 .li2-head.li2-console {
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
	}

	.lg-island-panel-v2 .li2-console-sub {
		justify-content: flex-end;
	}

	.lg-island-panel-v2 .li2-console-clock b {
		font-size: 22px;
	}
}

@media (max-width: 430px) {
	.lg-island-panel-v2 .li2-console-chips {
		gap: 4px;
	}

	.lg-island-panel-v2 .li2-chip {
		max-width: 118px;
		font-size: 8px;
	}
}

.lg-island-panel-v2 .li2-session {
	display: grid;
	grid-template-columns: 3px minmax(0, 1fr) auto;
	align-items: center;
	gap: 10px;
	width: 100%;
	padding: 8px 3px;
	border: 0;
	border-bottom: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.065);
	border-radius: 0;
	background: transparent;
	color: var(--island-ink);
	text-align: left;
	cursor: pointer;
	appearance: none;
}

.lg-island-panel-v2 .li2-session:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.035);
}

.lg-island-panel-v2 .li2-session:last-child {
	border-bottom: 0;
}

.lg-island-panel-v2 .li2-session-rail {
	width: 3px;
	height: 24px;
	border-radius: 999px;
	background: var(--island-ink-3);
	justify-self: start;
}

.lg-island-panel-v2 .li2-session[data-status="thinking"] .li2-session-rail {
	background: var(--island-status-thinking);
}

.lg-island-panel-v2 .li2-session[data-status="tool_running"] .li2-session-rail {
	background: var(--island-status-tool);
}

.lg-island-panel-v2 .li2-session[data-status="failed"] .li2-session-rail,
.lg-island-panel-v2 .li2-session[data-status="cancelled"] .li2-session-rail {
	background: var(--island-status-fail);
}

.lg-island-panel-v2 .li2-session[data-status="awaiting_approval"] .li2-session-rail,
.lg-island-panel-v2 .li2-session[data-status="awaiting_input"] .li2-session-rail {
	background: var(--island-status-wait);
}

.lg-island-panel-v2 .li2-session-copy {
	display: flex;
	flex-direction: column;
	gap: 3px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-session-line {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-session-title {
	overflow: hidden;
	min-width: 0;
	color: var(--island-ink);
	font-size: 12px;
	font-weight: 600;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-tag {
	flex: 0 0 auto;
	padding: 0 5px;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.08);
	color: var(--island-ink-2);
	font-size: 8px;
	font-weight: 500;
	line-height: 1.5;
}

.lg-island-panel-v2 .li2-tag[data-tone="accent"] {
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.16);
	color: #c4d3ff;
}

.lg-island-panel-v2 .li2-session-meta {
	display: flex;
	align-items: center;
	gap: 6px;
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 9.5px;
	line-height: 1.3;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-session-status {
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-session[data-status="tool_running"] .li2-session-status {
	color: var(--island-status-tool);
}

.lg-island-panel-v2 .li2-session[data-status="thinking"] .li2-session-status {
	color: var(--island-status-thinking);
}

.lg-island-panel-v2 .li2-session-tool {
	overflow: hidden;
	max-width: 150px;
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 9px;
	text-overflow: ellipsis;
}

.lg-island-panel-v2 .li2-session-ctx {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 3px;
	min-width: 38px;
	color: var(--island-ink-3);
	font-size: 9px;
	font-variant-numeric: tabular-nums;
	line-height: 1.2;
}

.lg-island-panel-v2 .li2-ctx-bar {
	width: 38px;
	height: 3px;
	overflow: hidden;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-ctx-bar i {
	display: block;
	height: 100%;
	border-radius: inherit;
	background: var(--island-accent);
}

.lg-island-panel-v2 .li2-idle-toggle {
	display: flex;
	align-items: center;
	gap: 6px;
	width: 100%;
	padding: 7px 3px 2px;
	border: 0;
	background: transparent;
	color: var(--island-ink-3);
	font-size: 9.5px;
	text-align: left;
	cursor: pointer;
	appearance: none;
}

.lg-island-panel-v2 .li2-idle-toggle:hover {
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-idle-mark {
	width: 10px;
	font-size: 12px;
	line-height: 1;
	text-align: center;
}

.lg-island-panel-v2 .li2-idle-action {
	margin-left: auto;
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .li2-session-list--idle {
	margin-top: 2px;
	border-top: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.05);
}

.lg-island-panel-v2 .li2-empty {
	margin: 0;
	padding: 10px 3px;
	color: var(--island-ink-3);
	font-size: 10px;
}

/* ---- decision cards: keep every control, reduce their visual weight ---- */
.lg-island-panel-v2 .li2-decisions {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.lg-island-panel-v2 .lg-island-action {
	gap: 7px;
	padding: 11px 12px;
	border: 0.5px solid rgba(255, 196, 107, 0.3);
	border-radius: 14px;
	background: linear-gradient(135deg, rgba(240, 160, 60, 0.1), rgba(240, 160, 60, 0.02)), rgba(20, 24, 32, 0.86);
	color: var(--island-ink);
}

.lg-island-panel-v2 .lg-island-action[data-tone="question"] {
	border-color: rgb(var(--island-glow-rgb, 157 183 255) / 0.32);
	background: linear-gradient(135deg, rgba(91, 157, 255, 0.1), rgba(91, 157, 255, 0.02)), rgba(20, 24, 32, 0.86);
}

.lg-island-panel-v2 .lg-island-action[data-tone="focus"] {
	border-color: rgb(var(--island-glow-rgb, 157 183 255) / 0.32);
	background: linear-gradient(135deg, rgba(93, 126, 255, 0.12), rgba(93, 126, 255, 0.02)), rgba(20, 24, 32, 0.86);
}

.lg-island-panel-v2 .lg-island-action-head strong,
.lg-island-panel-v2 .lg-island-card-head strong {
	color: var(--island-ink);
	font-size: 11.5px;
}

.lg-island-panel-v2 .lg-island-action-detail {
	color: var(--island-ink-2);
	font-size: 11px;
	line-height: 1.5;
}

.lg-island-panel-v2 .lg-island-action-id {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .lg-island-note {
	color: var(--island-ink-3);
	font-size: 9.5px;
}

.lg-island-panel-v2 .lg-island-question-text {
	color: var(--island-ink);
	font-size: 11.5px;
}

.lg-island-panel-v2 .lg-island-question-header {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .lg-island-btn,
.lg-island-panel-v2 .lg-island-option {
	color: var(--island-ink);
}

.lg-island-panel-v2 .lg-island-btn {
	min-height: 26px;
	padding: 4px 9px;
	border-color: rgb(var(--island-tint, 255 255 255) / 0.16);
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	font-size: 10.5px;
}

.lg-island-panel-v2 .lg-island-btn:hover {
	border-color: rgb(var(--island-tint, 255 255 255) / 0.26);
	background: rgb(var(--island-tint, 255 255 255) / 0.11);
}

.lg-island-panel-v2 .lg-island-btn[data-variant="primary"] {
	border-color: transparent;
	background: #6f8dff;
	color: #fff;
}

.lg-island-panel-v2 .lg-island-btn[data-variant="danger"] {
	border-color: rgba(255, 143, 158, 0.5);
	background: rgba(224, 91, 91, 0.15);
	color: #ffb3b3;
}

.lg-island-panel-v2 .lg-island-option {
	border-color: rgb(var(--island-tint, 255 255 255) / 0.14);
	background: rgb(var(--island-tint, 255 255 255) / 0.06);
	font-size: 10px;
}

.lg-island-panel-v2 .lg-island-option[data-on="true"] {
	border-color: #9db7ff;
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.18);
	color: #d5e0ff;
}

.lg-island-panel-v2 .lg-island-input {
	border-color: rgb(var(--island-tint, 255 255 255) / 0.16);
	background: rgba(0, 0, 0, 0.22);
	color: var(--island-ink);
}

.lg-island-panel-v2 .lg-island-input::placeholder {
	color: var(--island-ink-3);
}

.lg-island-panel-v2 .lg-island-input:focus {
	border-color: #9db7ff;
	box-shadow: 0 0 0 2px rgb(var(--island-glow-rgb, 157 183 255) / 0.16);
}

/* ---- runtime tabs replace the stacked runtime cards ---- */
.lg-island-panel-v2 .li2-runtime {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.lg-island-panel-v2 .li2-tabs {
	display: flex;
	gap: 2px;
	padding: 3px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.07);
	border-radius: 11px;
	background: rgba(0, 0, 0, 0.22);
}

.lg-island-panel-v2 .li2-tab {
	flex: 1 1 0;
	min-width: 0;
	height: 26px;
	padding: 0 6px;
	overflow: hidden;
	border: 0;
	border-radius: 8px;
	background: transparent;
	color: var(--island-ink-3);
	font-size: 10px;
	font-weight: 600;
	line-height: 26px;
	text-overflow: ellipsis;
	white-space: nowrap;
	cursor: pointer;
	appearance: none;
	transition: background 0.16s ease, color 0.16s ease;
}

.lg-island-panel-v2 .li2-tab:hover {
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-tab[data-active="true"] {
	background: rgb(var(--island-tint, 255 255 255) / 0.09);
	box-shadow: inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.08);
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-runtime-body {
	min-height: 148px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-card {
	gap: 6px;
	padding: 10px 11px;
	border-color: rgb(var(--island-tint, 255 255 255) / 0.07);
	border-radius: 14px;
	background: rgb(var(--island-tint, 255 255 255) / 0.035);
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-card-head {
	justify-content: flex-end;
	min-height: 0;
	margin: 0;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-card-head > strong {
	display: none;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-metrics {
	gap: 6px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-metric {
	gap: 1px;
	padding: 7px 8px;
	border-radius: 9px;
	background: rgb(var(--island-tint, 255 255 255) / 0.035);
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-metric span {
	color: var(--island-ink-3);
	font-size: 8.5px;
	letter-spacing: 0.06em;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-metric strong {
	color: var(--island-ink);
	font-size: 14px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-metric small {
	color: var(--island-ink-3);
	font-size: 8.5px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-context-text {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-bar {
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-bar > span {
	background: var(--island-accent);
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-cap-title {
	color: var(--island-ink-3);
	font-size: 8.5px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-cap-item {
	color: var(--island-ink-2);
	font-size: 10px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-cap-line {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-note {
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .li2-runtime-body .lg-island-error {
	color: #ffb3b3;
	font-size: 10px;
}

/* ---- footer ---- */
.lg-island-panel-v2 .li2-foot {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px 10px;
	flex: 0 0 auto;
	padding: 9px 16px 12px;
	border-top: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink-3);
	font-size: 9px;
	line-height: 1.35;
}

.lg-island-panel-v2 .li2-foot-host {
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-foot-focus {
	margin-left: auto;
	color: var(--island-ink-3);
}

@media (max-width: 430px) {
	.lg-island-panel-v2 .li2-head {
		padding: 10px 12px 8px;
	}

	.lg-island-panel-v2 .li2-body {
		padding: 10px 12px 12px;
	}

	.lg-island-panel-v2 .li2-brand-sub {
		max-width: 130px;
	}

	.lg-island-panel-v2 .li2-stat {
		padding: 3px 6px;
	}

	.lg-island-panel-v2 .li2-now-title {
		font-size: 15px;
	}

	.lg-island-panel-v2 .li2-session {
		grid-template-columns: 3px minmax(0, 1fr);
	}

	.lg-island-panel-v2 .li2-session-ctx {
		display: none;
	}

	.lg-island-panel-v2 .li2-runtime-body .lg-island-metrics {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (prefers-reduced-motion: reduce) {
	.lg-island-panel-v2 .li2-close,
	.lg-island-panel-v2 .li2-now,
	.lg-island-panel-v2 .li2-tab {
		transition: none;
	}
}

.lg-island-root[data-material][data-lowfx="true"] .lg-island-panel {
	-webkit-backdrop-filter: none;
	backdrop-filter: none;
}


/* ---- v8 console: the concept's large clock, date block, stat stack ---- */
.lg-island-panel-v2 .li2-head.li2-console {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: 7px;
	padding: 11px 14px 8px 17px;
	overflow: visible;
}

.lg-island-panel-v2 .li2-console-main {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 14px;
	width: 100%;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-clock {
	display: flex;
	flex-direction: column;
	/* 列内最宽的是日期行;flex-end 会把较窄的时钟右对齐,在左侧留出空玻璃。
	   时钟与日期行都从左内边距起排。 */
	align-items: flex-start;
	gap: 11px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-clock > b {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-size: 38px;
	font-variant-numeric: tabular-nums;
	font-weight: 300;
	letter-spacing: -0.045em;
	line-height: 0.86;
	text-shadow: 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.08);
}

.lg-island-panel-v2 .li2-console-date {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	align-items: baseline;
	gap: 0;
	min-width: 0;
	padding: 0 0 2px;
	border: 0;
	border-radius: 7px;
	background: transparent;
	color: var(--island-ink-2);
	cursor: pointer;
	font-family: inherit;
	text-align: left;
	transition: background 0.15s ease;
}

.lg-island-panel-v2 .li2-console-date:hover,
.lg-island-panel-v2 .li2-console-date:focus-visible {
	background: rgb(var(--island-tint, 255 255 255) / 0.055);
	outline: none;
}

.lg-island-panel-v2 .li2-console-date span {
	overflow: hidden;
	font-size: 10.5px;
	line-height: 1.25;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-console-date .li2-console-week {
	color: var(--island-ink-3);
	font-size: 9.5px;
	font-weight: 500;
}

.lg-island-panel-v2 .li2-console-date em {
	grid-column: 1 / -1;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-style: normal;
	opacity: 0.9;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-console-stat {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 4px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-chips {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 5px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-chip {
	max-width: none;
	font-size: 8.5px;
}

.lg-island-panel-v2 .li2-chip--balance {
	border-color: rgb(var(--island-tint, 255 255 255) / 0.09);
	background: rgb(var(--island-tint, 255 255 255) / 0.038);
}

.lg-island-panel-v2 .li2-console-weather-row {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-used {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
	line-height: 1.2;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 button.li2-weather {
	max-width: none;
	padding: 2px 7px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.075);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.045);
	color: var(--island-ink-2);
	cursor: pointer;
	font-family: inherit;
	font-size: 9px;
	transition: background 0.15s ease, border-color 0.15s ease;
}

.lg-island-panel-v2 button.li2-weather:hover,
.lg-island-panel-v2 button.li2-weather:focus-visible {
	border-color: rgb(var(--island-glow-rgb, 157 183 255) / 0.3);
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.1);
	outline: none;
}

.lg-island-panel-v2 .li2-weather em {
	color: var(--island-ink-3);
	font-size: 8px;
	font-style: normal;
}

.lg-island-panel-v2 .li2-weather--none {
	color: var(--island-ink-3);
	font-size: 8.5px;
}

.lg-island-panel-v2 .li2-console-sub {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	min-width: 0;
	padding-top: 1px;
}

.lg-island-panel-v2 .li2-calendar,
.lg-island-panel-v2 .li2-forecast {
	position: absolute;
	top: calc(100% + 6px);
	left: 12px;
	z-index: 30;
	width: min(330px, calc(100% - 24px));
	padding: 11px 11px 9px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.14);
	border-radius: 15px;
	background: rgba(13, 18, 27, 0.94);
	box-shadow:
		0 18px 50px rgba(0, 0, 0, 0.55),
		0 2px 10px rgba(0, 0, 0, 0.32),
		inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.1);
	-webkit-backdrop-filter: blur(26px) saturate(1.2);
	backdrop-filter: blur(26px) saturate(1.2);
	animation: li2-pop 0.16s ease-out;
}

@keyframes li2-pop {
	from { opacity: 0; transform: translateY(-4px) scale(0.985); }
	to { opacity: 1; transform: none; }
}

.lg-island-panel-v2 .li2-cal-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 7px;
}

.lg-island-panel-v2 .li2-cal-head b {
	color: var(--island-ink);
	font-size: 12px;
	font-weight: 650;
	letter-spacing: -0.01em;
}

.lg-island-panel-v2 .li2-cal-nav {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	padding: 0;
	border: 0;
	border-radius: 7px;
	background: rgb(var(--island-tint, 255 255 255) / 0.05);
	color: var(--island-ink-2);
	cursor: pointer;
	font-family: inherit;
	font-size: 14px;
	line-height: 1;
	transition: background 0.15s ease;
}

.lg-island-panel-v2 .li2-cal-nav:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.11);
}

.lg-island-panel-v2 .li2-cal-week {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 1px;
	margin-bottom: 2px;
	color: var(--island-ink-3);
	font-size: 7.5px;
	text-align: center;
}

.lg-island-panel-v2 .li2-cal-grid {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 1px;
}

.lg-island-panel-v2 .li2-cal-day {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0;
	height: 31px;
	min-width: 0;
	padding: 2px 0 1px;
	border: 0;
	border-radius: 7px;
	background: transparent;
	color: var(--island-ink-2);
	cursor: pointer;
	font-family: inherit;
	transition: background 0.12s ease, color 0.12s ease;
}

.lg-island-panel-v2 .li2-cal-day:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
}

.lg-island-panel-v2 .li2-cal-day b {
	font-size: 10px;
	font-variant-numeric: tabular-nums;
	font-weight: 500;
	line-height: 1.05;
}

.lg-island-panel-v2 .li2-cal-day small {
	overflow: hidden;
	max-width: 100%;
	color: var(--island-ink-3);
	font-size: 6px;
	line-height: 1.05;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-cal-day[data-outside="true"] {
	opacity: 0.3;
}

.lg-island-panel-v2 .li2-cal-day[data-weekend="true"] b {
	color: #ffc46b;
}

.lg-island-panel-v2 .li2-cal-day[data-today="true"] {
	box-shadow: inset 0 0 0 1px rgb(var(--island-glow-rgb, 157 183 255) / 0.55);
}

.lg-island-panel-v2 .li2-cal-day[data-selected="true"] {
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.22);
	color: #fff;
	box-shadow: inset 0 0 0 1px rgb(var(--island-glow-rgb, 157 183 255) / 0.4);
}

.lg-island-panel-v2 .li2-cal-day[data-selected="true"] small {
	color: rgb(var(--island-tint, 255 255 255) / 0.7);
}

.lg-island-panel-v2 .li2-cal-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-top: 7px;
	padding-top: 6px;
	border-top: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.08);
	color: var(--island-ink-3);
	font-size: 8px;
}

.lg-island-panel-v2 .li2-cal-today {
	padding: 2px 6px;
	border: 0;
	border-radius: 6px;
	background: rgb(var(--island-glow-rgb, 157 183 255) / 0.12);
	color: #b9cbff;
	cursor: pointer;
	font-family: inherit;
	font-size: 8.5px;
}

.lg-island-panel-v2 .li2-forecast {
	left: auto;
	right: 12px;
	width: min(348px, calc(100% - 24px));
	padding: 11px 12px 9px;
}

.lg-island-panel-v2 .li2-forecast-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 3px;
}

.lg-island-panel-v2 .li2-forecast-head b {
	display: block;
	color: var(--island-ink);
	font-size: 12px;
	font-weight: 650;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-forecast-head small {
	display: block;
	margin-top: 1px;
	color: var(--island-ink-3);
	font-size: 8px;
}

.lg-island-panel-v2 .li2-forecast-now {
	display: flex;
	align-items: center;
	gap: 9px;
	padding: 7px 2px 8px;
	border-bottom: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.08);
}

.lg-island-panel-v2 .li2-forecast-now > i {
	flex: 0 0 auto;
	font-size: 24px;
	font-style: normal;
	line-height: 1;
}

.lg-island-panel-v2 .li2-forecast-now > b {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-size: 26px;
	font-variant-numeric: tabular-nums;
	font-weight: 300;
	letter-spacing: -0.04em;
	line-height: 1;
}

.lg-island-panel-v2 .li2-forecast-now > div {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-forecast-now span {
	overflow: hidden;
	color: var(--island-ink-2);
	font-size: 8.5px;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-forecast-now small {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 8px;
	line-height: 1.3;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-forecast-days {
	display: flex;
	flex-direction: column;
	gap: 1px;
	margin-top: 5px;
}

.lg-island-panel-v2 .li2-forecast-day {
	display: grid;
	grid-template-columns: 56px 22px 34px 30px minmax(0, 1fr);
	align-items: center;
	gap: 3px;
	padding: 4px 5px;
	border-radius: 7px;
	color: var(--island-ink-2);
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-v2 .li2-forecast-day[data-today="true"] {
	background: rgb(var(--island-tint, 255 255 255) / 0.045);
}

.lg-island-panel-v2 .li2-forecast-day i {
	font-size: 13px;
	font-style: normal;
	line-height: 1;
	text-align: center;
}

.lg-island-panel-v2 .li2-forecast-name {
	overflow: hidden;
	color: var(--island-ink-2);
	font-size: 9px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-forecast-day b {
	font-size: 10px;
	font-weight: 600;
	text-align: right;
}

.lg-island-panel-v2 .li2-forecast-day small {
	color: var(--island-ink-3);
	font-size: 9px;
	text-align: right;
}

.lg-island-panel-v2 .li2-forecast-day em {
	overflow: hidden;
	color: #9db7ff;
	font-size: 8px;
	font-style: normal;
	text-align: right;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-forecast-empty {
	padding: 14px 4px;
	color: var(--island-ink-3);
	font-size: 9px;
	text-align: center;
}

.lg-island-panel-v2 .li2-deck-head-left {
	flex: 0 0 auto;
	color: var(--island-ink-3);
	font-size: 8.5px;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-deck-metrics {
	grid-template-columns: repeat(5, minmax(0, 1fr));
}

@media (max-width: 430px) {
	.lg-island-panel-v2 .li2-head.li2-console {
		padding: 9px 11px 7px 13px;
	}

	.lg-island-panel-v2 .li2-console-main {
		gap: 9px;
	}

	.lg-island-panel-v2 .li2-console-clock {
		gap: 8px;
	}

	.lg-island-panel-v2 .li2-console-clock > b {
		font-size: 30px;
	}

	.lg-island-panel-v2 .li2-console-date span {
		font-size: 9.5px;
	}

	.lg-island-panel-v2 .li2-console-date .li2-console-week {
		font-size: 8.5px;
	}

	.lg-island-panel-v2 .li2-console-used {
		display: none;
	}

	.lg-island-panel-v2 .li2-calendar,
	.lg-island-panel-v2 .li2-forecast {
		left: 8px;
		right: 8px;
		width: auto;
	}

	.lg-island-panel-v2 .li2-deck-metrics > span {
		padding: 5px 4px;
	}

	.lg-island-panel-v2 .li2-deck-metrics small {
		font-size: 7.5px;
	}

	/* dsh-claude-style adapter: while the skin's stamp is on <body>, its
	   wallpaper protocol paints the canvas-colour mask on body::after over our
	   wallpaper layers (see 22-claude-style.js). Our sheen owns the same
	   pseudo-element; stand it down so the mask owns it alone and sits directly
	   on the wallpaper. */
	html[data-lg-claude-style="on"] body::after {
		display: none !important;
	}
}

/* ---------------------------------------------------------------------------
   Dynamic Island — Python 版视觉对齐（v.26.12.13）
   借鉴 E:\DynamicIsland 的 QPainter 配方：扁平深墨玻璃 rgb(25 25 25) +
   顶部高光渐变 + 1px 白描边(15%) + 鼠标跟随光晕 + 系统蓝呼吸光点。
   材质系统不砍：玻璃浓度 / 高光 / 颗粒 / 模糊 / 饱和仍由滑杆驱动。
--------------------------------------------------------------------------- */
.lg-island-root {
	--island-glass: rgb(25 25 25 / var(--island-glass-pct, 66%));
	--island-glass-strong: rgb(25 25 25 / var(--island-glass-strong-pct, 76%));
	--island-mx: -80px;
	--island-my: -80px;
}

/* 胶囊：鼠标光晕 + 顶部高光 + 颗粒 + 深墨底色；外阴影压掉，只留白描边 */
.lg-island-pill {
	background:
		radial-gradient(circle at var(--island-mx) var(--island-my),
			rgb(var(--island-tint, 255 255 255) / 0.12),
			rgb(var(--island-tint, 255 255 255) / 0.05) 35%,
			rgb(var(--island-tint, 255 255 255) / 0.015) 70%,
			transparent 100%),
		linear-gradient(180deg,
			rgb(var(--island-tint, 255 255 255) / calc(0.05 + var(--island-material-highlight, 0.5) * 0.10)),
			transparent 55%),
		var(--island-noise, linear-gradient(transparent, transparent)),
		var(--island-glass, rgb(25 25 25 / 66%));
	box-shadow:
		inset 0 0 0 1px rgb(var(--island-tint, 255 255 255) / 0.15),
		inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.05);
}

.lg-island-pill:hover {
	background:
		radial-gradient(circle at var(--island-mx) var(--island-my),
			rgb(var(--island-tint, 255 255 255) / 0.16),
			rgb(var(--island-tint, 255 255 255) / 0.07) 35%,
			rgb(var(--island-tint, 255 255 255) / 0.02) 70%,
			transparent 100%),
		linear-gradient(180deg,
			rgb(var(--island-tint, 255 255 255) / calc(0.07 + var(--island-material-highlight, 0.5) * 0.12)),
			transparent 55%),
		var(--island-noise, linear-gradient(transparent, transparent)),
		var(--island-glass-strong, rgb(25 25 25 / 76%));
}

/* 展开皮肤与面板：同一块连续玻璃，与胶囊共用白描边 */
.lg-island-expanded-skin,
.lg-island-panel {
	background:
		linear-gradient(180deg,
			rgb(var(--island-tint, 255 255 255) / calc(0.04 + var(--island-material-highlight, 0.5) * 0.06)),
			transparent 38%),
		var(--island-noise, linear-gradient(transparent, transparent)),
		var(--island-glass-strong, rgb(25 25 25 / 76%));
	box-shadow:
		inset 0 0 0 1px rgb(var(--island-tint, 255 255 255) / 0.15),
		inset 0 1px 0 rgb(var(--island-tint, 255 255 255) / 0.05);
}

/* 呼吸光点：Python 版系统蓝 #0A84FF，1.6s 呼吸周期；信号条让位给纯色核心 */
.lg-island-live {
	border: 0;
	background:
		radial-gradient(circle at 50% 45%,
			rgba(214, 240, 255, 0.95),
			rgba(10, 132, 255, 0.85) 55%,
			rgba(10, 132, 255, 0.32) 100%);
	animation: py-island-breathe 1.6s ease-in-out infinite;
}

.lg-island-live .lg-island-signal {
	display: none;
}

.lg-island-live[data-state="offline"] {
	background:
		radial-gradient(circle at 50% 45%,
			rgba(255, 236, 214, 0.95),
			rgba(240, 160, 60, 0.85) 55%,
			rgba(240, 160, 60, 0.3) 100%);
	animation: none;
	box-shadow: inset 0 0 0 0.5px rgb(var(--island-tint, 255 255 255) / 0.25);
}

@keyframes py-island-breathe {
	0%, 100% {
		box-shadow:
			inset 0 0 0 0.5px rgb(var(--island-tint, 255 255 255) / 0.25),
			0 0 0 0 rgba(10, 132, 255, 0);
	}
	50% {
		box-shadow:
			inset 0 0 0 0.5px rgb(var(--island-tint, 255 255 255) / 0.25),
			0 0 0 5px rgba(10, 132, 255, 0.16),
			0 0 12px 5px rgba(10, 132, 255, 0.28);
	}
}

/* 徽标芯片：Python 白系按钮 token（底 10% / 悬停 25% / 描边 12%） */
.lg-island-panel-v2 .li2-chip,
.lg-island-chip {
	background: rgb(var(--island-tint, 255 255 255) / 0.10);
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	box-shadow: none;
}

.lg-island-panel-v2 .li2-chip:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.25);
}

/* 控制台时钟：Segoe UI 优先 + 等宽数字（Python 版同款观感） */
.lg-island-panel-v2 .li2-console-clock b {
	font-family: "Segoe UI", var(--dsw-font-sans, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif);
	font-variant-numeric: tabular-nums;
	font-weight: 600;
}

/* 控制台日期条：一行横排（图标 + 日期 + 星期 + 农历），Python 版同款简洁观感 */
.lg-island-panel-v2 .li2-console-date {
	display: flex;
	align-items: center;
	gap: 7px;
}

/* Python 版比例：面板收窄，内容自然填满；宿主条删除后关闭按钮挪进右上角 */
.lg-island-panel-v2 {
	width: 360px;
	max-width: calc(100vw - 20px);
}

.lg-island-panel-v2 .li2-head.li2-console {
	position: relative;
	padding-right: 36px;
}

.lg-island-panel-v2 .li2-close {
	position: absolute;
	top: 9px;
	right: 10px;
}

/* 底部行只剩专注指示；没内容时整行塌掉 */
.li2-foot:empty {
	display: none;
}

/* 手绘日历图标（圆角框 + 顶部两个装订环） */
.li2-cal-icon {
	position: relative;
	width: 13px;
	height: 13px;
	flex: 0 0 auto;
	border: 1px solid currentColor;
	border-radius: 3px;
	opacity: 0.75;
}

.li2-cal-icon::before,
.li2-cal-icon::after {
	content: "";
	position: absolute;
	top: -1px;
	width: 3px;
	height: 4px;
	border: 1px solid currentColor;
	border-bottom: 0;
	border-radius: 2px 2px 0 0;
}

.li2-cal-icon::before {
	left: 2px;
}

.li2-cal-icon::after {
	right: 2px;
}

/* 概念图一 · 思考中行：□ 思考中: <阶段> (<对话名>) */
.lg-island-panel-v2 .li2-thinking {
	display: flex;
	align-items: center;
	gap: 7px;
	min-width: 0;
	padding: 6px 9px;
	border-radius: 9px;
	background: rgb(var(--island-tint, 255 255 255) / 0.055);
	color: var(--island-ink-2);
	font-size: 10.5px;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-thinking-box {
	position: relative;
	flex: 0 0 auto;
	width: 11px;
	height: 11px;
	border: 1px solid currentColor;
	border-radius: 3px;
	opacity: 0.75;
}

.lg-island-panel-v2 .li2-thinking[data-active="true"] .li2-thinking-box::after {
	content: "";
	position: absolute;
	inset: 2px;
	border-radius: 1.5px;
	background: #0a84ff;
	animation: py-island-thinking-pulse 1.4s ease-in-out infinite;
}

@keyframes py-island-thinking-pulse {
	0%, 100% { opacity: 0.45; }
	50% { opacity: 1; }
}

.lg-island-panel-v2 .li2-thinking-label {
	flex: 0 0 auto;
	color: var(--island-ink-3);
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-thinking-phase {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-weight: 600;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-thinking-conv {
	min-width: 0;
	overflow: hidden;
	color: var(--island-ink-3);
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* 概念图一底栏：DeepSeek 网页版 / 开放平台 | 插件管理 | 主题引擎 | 完整版 */
.lg-island-panel-v2 .li2-links {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 2px 0;
	min-width: 0;
}

.lg-island-panel-v2 .li2-link {
	padding: 0 6px;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	line-height: 1.5;
	text-decoration: none;
	cursor: pointer;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-link + .li2-link {
	border-left: 1px solid rgb(var(--island-tint, 255 255 255) / 0.14);
}

.lg-island-panel-v2 .li2-link:first-child {
	padding-left: 0;
}

.lg-island-panel-v2 .li2-link:hover,
.lg-island-panel-v2 .li2-link:focus-visible {
	color: var(--island-ink);
	outline: none;
	text-decoration: underline;
	text-underline-offset: 2px;
}

@media (max-width: 430px) {
	.lg-island-panel-v2 .li2-thinking {
		font-size: 10px;
		padding: 5px 8px;
	}
}

/* dsh-claude-style adapter: 该皮肤把会话标题簇(左)与视图标签(右)都抬进系统标题栏的
   顶栏带(fixed, 高约 40px),窗口正中不再空着。16-island.js 的 islandClaudeBandFit()
   量出标题簇与标签之间的空白带,岛留在原 top,横向挪进空白带并按空白宽度收紧胶囊
   —— 不压标题、不压标签、不下移挡正文。无皮肤时这些规则不生效。 */
html[data-lg-claude-style="on"] .lg-island-root[data-claude-fit="true"] {
	left: var(--island-band-left, 50%);
}

html[data-lg-claude-style="on"] .lg-island-root[data-claude-fit="true"][data-position="left"] {
	left: var(--island-band-start, 12px);
	transform: none;
}

html[data-lg-claude-style="on"] .lg-island-root[data-claude-fit="true"][data-position="right"] {
	left: var(--island-band-end, auto);
	transform: translateX(-100%);
}

/* ---------------------------------------------------------------------------
   Dynamic Island — 浅色主题（v.26.12.19）
   data-theme="light"（默认 auto 跟随 DSH 应用主题：body 无 data-ds-dark-theme）
   时：浅色磨砂玻璃 + 深墨文字；低透明度描边/底色通过 --island-tint 翻成深墨。
   控制台头部、日历/天气弹层、决策卡、diff 预览等硬编码深底同步改浅。
--------------------------------------------------------------------------- */
.lg-island-root[data-material][data-theme="light"] {
	--island-glass: rgb(250 250 252 / var(--island-glass-pct, 66%));
	--island-glass-strong: rgb(250 250 252 / var(--island-glass-strong-pct, 76%));
	--island-tint: 24 28 38;
	--island-glow-rgb: 77 107 254;
	--island-ink: rgba(22, 26, 35, 0.95);
	--island-ink-2: rgba(22, 26, 35, 0.66);
	--island-ink-3: rgba(22, 26, 35, 0.48);
	--island-accent: #2f55d9;
	--island-hair: rgba(15, 23, 42, 0.12);
	--island-hair-soft: rgba(15, 23, 42, 0.08);
	--island-card: rgba(255, 255, 255, 0.6);
	--island-card-strong: rgba(255, 255, 255, 0.78);
	--island-sheen: rgba(255, 255, 255, 0.75);
	--island-inner-hi: rgba(255, 255, 255, 0.9);
	--island-shadow-color: rgba(15, 23, 42, 0.22);
	--island-status-thinking: #3355d8;
	--island-status-tool: #13795b;
	--island-status-wait: #9a5b00;
	--island-status-fail: #c23a50;
	--island-status-done: #1f7a55;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 {
	--island-accent: #2f55d9;
	--island-status-thinking: #3355d8;
	--island-status-tool: #13795b;
	--island-status-wait: #9a5b00;
	--island-status-fail: #c23a50;
	--island-status-done: #1f7a55;
}

/* 胶囊：浅色磨砂 + 白色高光 + 深墨细描边与外阴影（压过材质块的同名规则） */
.lg-island-root[data-material][data-theme="light"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root[data-material][data-theme="light"] > .lg-island-pill {
	background:
		radial-gradient(circle at var(--island-mx) var(--island-my),
			rgba(255, 255, 255, 0.94),
			rgba(255, 255, 255, 0.44) 35%,
			rgba(255, 255, 255, 0.12) 70%,
			transparent 100%),
		linear-gradient(180deg,
			rgba(255, 255, 255, calc(0.42 + var(--island-material-highlight, 0.5) * 0.3)),
			transparent 55%),
		var(--island-noise, linear-gradient(transparent, transparent)),
		var(--island-glass, rgb(250 250 252 / 66%));
	box-shadow:
		0 18px 44px rgba(15, 23, 42, 0.16),
		0 3px 10px rgba(15, 23, 42, 0.08),
		inset 0 0 0 1px rgba(15, 23, 42, 0.08),
		inset 0 1px 0 rgba(255, 255, 255, 0.85);
}

.lg-island-root[data-material][data-theme="light"]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact:hover,
.lg-island-root[data-material][data-theme="light"] > .lg-island-pill:hover {
	background:
		radial-gradient(circle at var(--island-mx) var(--island-my),
			rgba(255, 255, 255, 1),
			rgba(255, 255, 255, 0.52) 35%,
			rgba(255, 255, 255, 0.16) 70%,
			transparent 100%),
		linear-gradient(180deg,
			rgba(255, 255, 255, calc(0.5 + var(--island-material-highlight, 0.5) * 0.3)),
			transparent 55%),
		var(--island-noise, linear-gradient(transparent, transparent)),
		var(--island-glass-strong, rgb(250 250 252 / 76%));
}

/* 展开皮肤与面板：同一块浅色玻璃 */
.lg-island-root[data-material][data-theme="light"]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root[data-material][data-theme="light"]:not([data-offline="true"]) .lg-island-panel {
	background:
		linear-gradient(180deg,
			rgba(255, 255, 255, calc(0.42 + var(--island-material-highlight, 0.5) * 0.28)),
			transparent 38%),
		var(--island-noise, linear-gradient(transparent, transparent)),
		var(--island-glass-strong, rgb(250 250 252 / 76%));
	box-shadow:
		0 24px 60px rgba(15, 23, 42, 0.18),
		0 4px 14px rgba(15, 23, 42, 0.08),
		inset 0 0 0 1px rgba(15, 23, 42, 0.08),
		inset 0 1px 0 rgba(255, 255, 255, 0.85);
}

/* 低帧率无模糊模式：不要深色遮罩，浅色玻璃改用轻投影 */
.lg-island-root[data-material][data-theme="light"][data-lowfx="true"] .lg-island-panel.lg-island-panel-v2 {
	box-shadow:
		0 24px 60px rgba(15, 23, 42, 0.18),
		0 4px 14px rgba(15, 23, 42, 0.08),
		inset 0 0 0 1px rgba(15, 23, 42, 0.08),
		inset 0 1px 0 rgba(255, 255, 255, 0.85);
}

/* 岛内硬编码深底表面 → 浅底 */
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-head {
	background: linear-gradient(180deg, rgba(255, 255, 255, 0.78), rgba(255, 255, 255, 0.42));
	border-bottom-color: rgba(15, 23, 42, 0.08);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-calendar,
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-forecast {
	border-color: rgba(15, 23, 42, 0.12);
	background: rgba(252, 252, 254, 0.97);
	box-shadow:
		0 18px 50px rgba(15, 23, 42, 0.2),
		0 2px 10px rgba(15, 23, 42, 0.1),
		inset 0 1px 0 rgba(255, 255, 255, 0.9);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-deck-diff {
	background: linear-gradient(180deg, rgba(252, 252, 254, 0.98), rgba(246, 247, 251, 0.995));
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-action {
	border-color: rgba(180, 110, 10, 0.3);
	background: linear-gradient(135deg, rgba(240, 160, 60, 0.12), rgba(240, 160, 60, 0.03)), rgba(255, 255, 255, 0.82);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-action[data-tone="question"] {
	border-color: rgba(47, 85, 217, 0.28);
	background: linear-gradient(135deg, rgba(91, 157, 255, 0.12), rgba(91, 157, 255, 0.03)), rgba(255, 255, 255, 0.82);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-action[data-tone="focus"] {
	border-color: rgba(47, 85, 217, 0.28);
	background: linear-gradient(135deg, rgba(93, 126, 255, 0.14), rgba(93, 126, 255, 0.03)), rgba(255, 255, 255, 0.82);
}

/* 只适用于深色玻璃的浅色状态字 → 压暗 */
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-chip--peak[data-peak="true"] {
	border-color: rgba(180, 110, 10, 0.3);
	background: rgba(255, 196, 107, 0.18);
	color: #8a5200;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-chip--peak[data-peak="false"] {
	border-color: rgba(19, 121, 91, 0.28);
	background: rgba(19, 121, 91, 0.1);
	color: #13795b;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-stat[data-tone="warn"],
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-stat[data-tone="warn"] b,
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-section-count[data-tone="warn"],
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-cal-day[data-weekend="true"] b,
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-deck-approval[data-pending="true"] .li2-deck-label,
.lg-island-root[data-material][data-theme="light"] .lg-island-action-time[data-expired="true"] {
	color: #9a5b00;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-deck-approval[data-pending="true"] {
	border-color: rgba(180, 110, 10, 0.28);
	background: rgba(255, 196, 107, 0.12);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-focus[data-health="green"] {
	--li2-focus-color: #1a8a68;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-focus[data-health="yellow"] {
	--li2-focus-color: #b7791f;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-focus[data-health="red"] {
	--li2-focus-color: #c23a50;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-focus-ring::after {
	background: #f7f8fb;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-mode[data-active="true"] {
	color: var(--island-ink);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-diff-line[data-type="add"] {
	color: #13795b;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-diff-line[data-type="del"],
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-deck-diff-foot [data-type="del"] {
	color: #b4233a;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-tag[data-tone="accent"] {
	color: #2f55d9;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-option[data-on="true"] {
	border-color: #2f55d9;
	color: var(--island-ink);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-input:focus {
	border-color: #2f55d9;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-cal-today {
	color: #2f55d9;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-cal-day[data-selected="true"] {
	background: #4d6bfe;
	color: #fff;
	box-shadow: inset 0 0 0 1px rgba(47, 85, 217, 0.5);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-cal-day[data-selected="true"] small {
	color: rgba(255, 255, 255, 0.82);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-btn[data-variant="primary"] {
	background: #4d6bfe;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-btn[data-variant="danger"] {
	border-color: rgba(194, 58, 80, 0.35);
	background: rgba(224, 91, 91, 0.1);
	color: #b4233a;
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .lg-island-error,
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-runtime-body .lg-island-error {
	color: #b4233a;
}

/* ---------------------------------------------------------------------------
   插件市场(概念稿二): 可选插件目录 — 搜索 + 分类 + 卡片网格
--------------------------------------------------------------------------- */
.lg-market-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	padding: 14px 0 4px;
}

.lg-market-head .lg-group-title {
	margin: 0;
}

.lg-market-head .lg-group-hint {
	margin: 4px 0 0;
}

.lg-market-count {
	flex: 0 0 auto;
	padding: 4px 9px;
	border-radius: 999px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	color: var(--dsw-alias-label-secondary);
	font-size: 11px;
	white-space: nowrap;
}

.lg-market-tools {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	padding: 8px 0 12px;
}

.lg-market-search {
	flex: 1 1 180px;
	min-width: 140px;
	max-width: 260px;
	height: 32px;
}

.lg-market-cats {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.lg-market-cat {
	height: 28px;
	padding: 0 11px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 70%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 12px;
	cursor: pointer;
}

.lg-market-cat:hover {
	color: var(--dsw-alias-label-primary);
}

.lg-market-cat[data-on="on"] {
	border-color: var(--dsw-alias-brand-primary);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);
	color: var(--dsw-alias-label-primary);
}

.lg-market-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
	gap: 10px;
	padding: 2px 0 14px;
}

.lg-market-card {
	position: relative;
	display: flex;
	flex-direction: column;
	gap: 8px;
	min-height: 122px;
	padding: 12px 13px 11px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 12px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent);
	transition: border-color 0.15s ease, background 0.15s ease, transform 0.15s ease;
}

.lg-market-card:hover {
	border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l2));
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 72%, transparent);
	transform: translateY(-1px);
}

.lg-market-card-head {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.lg-market-glyph {
	display: grid;
	place-items: center;
	flex: 0 0 auto;
	width: 30px;
	height: 30px;
	border-radius: 9px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
	color: var(--dsw-alias-label-primary);
	font-size: 15px;
	line-height: 1;
}

.lg-market-card-title {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	flex: 1 1 auto;
}

.lg-market-card-title b {
	overflow: hidden;
	color: var(--dsw-alias-label-primary);
	font-size: 12.5px;
	font-weight: 600;
	line-height: 1.25;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-market-chip {
	color: var(--dsw-alias-label-tertiary);
	font-size: 10px;
	line-height: 1.2;
}

.lg-market-status {
	flex: 0 0 auto;
	align-self: flex-start;
	padding: 2px 6px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
	color: var(--dsw-alias-label-secondary);
	font-size: 10px;
	white-space: nowrap;
}

.lg-market-desc {
	flex: 1 1 auto;
	margin: 0;
	color: var(--dsw-alias-label-secondary);
	font-size: 11.5px;
	line-height: 1.5;
}

.lg-market-card-foot {
	display: flex;
	align-items: center;
	justify-content: flex-end;
}

.lg-market-soon {
	height: 26px;
	padding: 0 11px;
	border: 0.5px solid var(--dsw-alias-border-l2);
	border-radius: 8px;
	background: transparent;
	color: var(--dsw-alias-label-tertiary);
	font-size: 11px;
	cursor: default;
}

.lg-market-soon[disabled] {
	opacity: 0.8;
}

/* 开发者工具: 市场最底部的小开关 + 给 AI 的提示词 */
.lg-market-dev {
	display: flex;
	flex-direction: column;
	gap: 8px;
	margin-top: 16px;
	padding: 12px 13px 13px;
	border: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));
	border-radius: 14px;
	background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, rgba(34, 38, 48, 0.5)) 55%, transparent);
}

.lg-market-dev-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.lg-market-dev-title {
	display: flex;
	align-items: center;
	gap: 7px;
	min-width: 0;
	color: var(--dsw-alias-label-primary, #f6f8fc);
	font-size: 12.5px;
}

.lg-market-dev-chip {
	padding: 2px 7px;
	border-radius: 999px;
	border: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));
	color: var(--dsw-alias-label-secondary, rgba(246, 248, 252, 0.82));
	font-size: 10px;
	white-space: nowrap;
}

.lg-market-dev-hint {
	margin: 0;
	color: var(--dsw-alias-label-secondary, rgba(246, 248, 252, 0.82));
	font-size: 11.5px;
	line-height: 1.5;
}

.lg-market-dev-prompt {
	display: flex;
	align-items: flex-end;
	gap: 8px;
}

.lg-market-dev-text {
	flex: 1 1 auto;
	min-width: 0;
	min-height: 64px;
	max-height: 140px;
	padding: 8px 10px;
	border: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));
	border-radius: 10px;
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay, rgba(28, 32, 42, 0.8)) 60%, transparent);
	color: var(--dsw-alias-label-primary, #f6f8fc);
	font-family: inherit;
	font-size: 11px;
	line-height: 1.5;
	resize: vertical;
}

.lg-market-dev-copy {
	flex: 0 0 auto;
	padding: 7px 12px;
	border: 0;
	border-radius: 9px;
	background: var(--dsw-alias-brand-primary, #6e9bff);
	color: #fff;
	font-size: 12px;
	cursor: pointer;
	white-space: nowrap;
}

.lg-market-dev-copy:hover {
	filter: brightness(1.08);
}

.lg-market-empty {
	margin: 0;
	padding: 18px 0 20px;
	color: var(--dsw-alias-label-tertiary);
	font-size: 12px;
	text-align: center;
}

@media (max-width: 520px) {
	.lg-market-grid {
		grid-template-columns: 1fr;
	}
}

/* 插件市场: 已实现插件卡片——状态徽章与启用开关 */
.lg-market-status[data-ready="true"] {
	background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #2b9b74) 18%, transparent);
	color: var(--dsw-alias-state-success-primary, #2b9b74);
}

.lg-market-toggle {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	color: var(--dsw-alias-label-secondary);
	font-size: 11px;
}

/* ---------------------------------------------------------------------------
   性能监控插件(概念稿第八张)
   胶囊一行简版: [芯片图标] Intel Core i7-12700H 80% 94°C(长度随文字)
   面板「灵动岛展开(简版)」: 每设备一行纯文字; 点「详情」切「缩放」详版——每设备
   名称行 + 一条/多条进度条(用量、温度、显存、读写、聚合网络)。
   颜色全走 --island-tint / --island-ink / --island-accent,浅深主题自动翻转。
--------------------------------------------------------------------------- */
.island-chip-icon {
	display: inline-block;
	flex: 0 0 auto;
	vertical-align: -2px;
}

.lg-island-perf {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	/* The model line is the sketch message: never squeeze it; the title copy
	   gives way first (ellipsis) when the capsule hits its width cap. */
	flex: 0 0 auto;
	min-width: 0;
	padding: 3px 8px;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink-2);
	font-size: 10px;
	font-variant-numeric: tabular-nums;
	line-height: 1.25;
	white-space: nowrap;
}

/* 音频监控(收起胶囊): 动态音柱, 展开态不显示图形界面 */
.lg-island-audio-wave {
	flex: 0 0 auto;
	display: inline-flex;
	align-items: flex-end;
	gap: 2px;
	height: 14px;
	padding: 0 2px;
}

.lg-island-audio-wave i {
	display: block;
	width: 2px;
	height: 100%;
	border-radius: 1px;
	background: linear-gradient(180deg, var(--island-accent, #8fb0ff), color-mix(in srgb, var(--island-accent, #8fb0ff) 55%, transparent));
	transform-origin: bottom center;
	animation: lg-island-eq 0.9s ease-in-out infinite;
}

.lg-island-audio-wave i:nth-child(1) { animation-delay: -0.15s; animation-duration: 0.82s; }
.lg-island-audio-wave i:nth-child(2) { animation-delay: -0.5s; animation-duration: 0.66s; }
.lg-island-audio-wave i:nth-child(3) { animation-delay: -0.3s; animation-duration: 0.94s; }
.lg-island-audio-wave i:nth-child(4) { animation-delay: -0.62s; animation-duration: 0.7s; }
.lg-island-audio-wave i:nth-child(5) { animation-delay: -0.08s; animation-duration: 0.86s; }

@keyframes lg-island-eq {
	0%, 100% { transform: scaleY(0.28); }
	50% { transform: scaleY(1); }
}

.lg-island-root[data-anim="reduced"] .lg-island-audio-wave i {
	animation-duration: 1.6s !important;
}

.lg-island-root[data-anim="off"] .lg-island-audio-wave i {
	animation: none !important;
	transform: scaleY(0.62);
}

.lg-island-perf-glyph {
	display: inline-flex;
	flex: 0 0 auto;
	align-items: center;
	font-size: 10px;
	opacity: 0.75;
}

.lg-island-perf-model {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	max-width: 150px;
}

.lg-island-perf-val {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-weight: 600;
}

.lg-island-perf-temp {
	flex: 0 0 auto;
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-perf {
	display: flex;
	flex-direction: column;
	gap: 7px;
	padding: 9px 11px 10px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
	border-radius: 12px;
	background: rgb(var(--island-tint, 255 255 255) / 0.04);
}

.lg-island-panel-v2 .li2-perf-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-perf-title {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	flex: 0 0 auto;
	color: var(--island-ink);
	font-size: 11px;
	font-weight: 600;
}

.lg-island-panel-v2 .li2-perf-toggle {
	flex: 0 0 auto;
	height: 22px;
	padding: 0 8px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.06);
	color: var(--island-ink-2);
	font: inherit;
	font-size: 9.5px;
	line-height: 1;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-perf-toggle:hover,
.lg-island-panel-v2 .li2-perf-toggle:focus-visible {
	border-color: color-mix(in srgb, var(--island-accent) 55%, transparent);
	color: var(--island-ink);
	outline: none;
}

/* ---- 简版: 每设备一行纯文字 ---- */
.lg-island-panel-v2 .li2-perf-simple {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-perf-line {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 10px;
	min-width: 0;
	font-size: 10px;
	line-height: 1.35;
}

.lg-island-panel-v2 .li2-perf-line-name {
	min-width: 0;
	overflow: hidden;
	color: var(--island-ink);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-perf-line-name em {
	margin-right: 2px;
	color: var(--island-ink-3);
	font-style: normal;
}

.lg-island-panel-v2 .li2-perf-line-val {
	flex: 0 0 auto;
	color: var(--island-ink-2);
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

/* ---- 详版: 设备头 + 进度条组 ---- */
.lg-island-panel-v2 .li2-perf-detail {
	display: flex;
	flex-direction: column;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-perf-dev {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-perf-dev-head {
	display: flex;
	align-items: baseline;
	gap: 5px;
	min-width: 0;
	font-size: 10px;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-perf-dev-id {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-size: 10px;
	font-weight: 600;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-perf-dev-name {
	min-width: 0;
	overflow: hidden;
	color: var(--island-ink-2);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-perf-dev-note {
	flex: 0 0 auto;
	margin-left: auto;
	color: var(--island-ink-3);
	font-size: 9px;
	font-style: normal;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-perf-meters {
	display: flex;
	flex-wrap: wrap;
	gap: 3px 10px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-perf-meters--single .li2-perf-meter {
	flex: 1 1 100%;
}

.lg-island-panel-v2 .li2-perf-meter {
	display: flex;
	align-items: center;
	gap: 5px;
	flex: 1 1 120px;
	min-width: 0;
	font-size: 9.5px;
	line-height: 1.3;
}

.lg-island-panel-v2 .li2-perf-bar {
	position: relative;
	display: block;
	flex: 1 1 auto;
	min-width: 36px;
	height: 5px;
	overflow: hidden;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-perf-bar i {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 0;
	border-radius: inherit;
	background: color-mix(in srgb, var(--island-accent) 78%, transparent);
	transition: width 0.4s ease;
}

.lg-island-panel-v2 .li2-perf-meter--temp .li2-perf-bar i {
	background: color-mix(in srgb, var(--island-status-wait) 78%, transparent);
}

.lg-island-panel-v2 .li2-perf-meter b {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-size: 9.5px;
	font-variant-numeric: tabular-nums;
	font-weight: 600;
	white-space: nowrap;
}

/* 每核详情: 点 CPU 展开的每核占用率 / 温度 / 电压表 */
.lg-island-panel-v2 .li2-perf-line--click,
.lg-island-panel-v2 .li2-perf-dev-head--click {
	cursor: pointer;
}

.lg-island-panel-v2 .li2-perf-line--click:hover .li2-perf-line-name,
.lg-island-panel-v2 .li2-perf-dev-head--click:hover .li2-perf-dev-name {
	color: var(--island-accent);
}

.lg-island-panel-v2 .li2-perf-cores {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	gap: 3px 10px;
	margin-top: 4px;
	padding-top: 6px;
	border-top: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-perf-core {
	display: flex;
	align-items: center;
	gap: 5px;
	min-width: 0;
	font-size: 9px;
	line-height: 1.4;
	color: var(--island-ink-2);
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-v2 .li2-perf-core-id {
	flex: 0 0 auto;
	width: 20px;
	color: var(--island-ink-3);
}

.lg-island-panel-v2 .li2-perf-core-bar {
	position: relative;
	flex: 1 1 auto;
	min-width: 24px;
	height: 4px;
	overflow: hidden;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-perf-core-bar i {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 0;
	border-radius: inherit;
	background: color-mix(in srgb, var(--island-accent) 78%, transparent);
	transition: width 0.4s ease;
}

.lg-island-panel-v2 .li2-perf-core-load {
	flex: 0 0 auto;
	min-width: 30px;
	text-align: right;
	color: var(--island-ink);
	font-weight: 600;
}

.lg-island-panel-v2 .li2-perf-core-temp {
	flex: 0 0 auto;
	min-width: 28px;
	text-align: right;
	color: color-mix(in srgb, var(--island-status-wait) 82%, var(--island-ink));
}

.lg-island-panel-v2 .li2-perf-core-volt {
	flex: 0 0 auto;
	min-width: 42px;
	text-align: right;
}

.lg-island-panel-v2 .li2-perf-core-empty {
	margin: 4px 0 0;
	color: var(--island-ink-3);
	font-size: 9px;
}

/* ---------------------------------------------------------------------------
   灵动岛插件卡片(概念稿 4-7 张): 番茄时钟 / 音频监控 / 每日签到 / 思维导图 /
   通知 / 画板 / 娱乐 / 截图 / 提权 / SendKeys / 导入导出
   全部颜色走 --island-tint / --island-ink / --island-accent,浅深主题自动翻转。
--------------------------------------------------------------------------- */
.lg-island-panel-v2 .li2-plugs {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.lg-island-panel-v2 .li2-plug {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 9px 11px 10px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
	border-radius: 12px;
	background: rgb(var(--island-tint, 255 255 255) / 0.04);
	color: var(--island-ink-2);
	font-size: 10px;
}

.lg-island-panel-v2 .li2-plug-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-plug-title {
	flex: 0 0 auto;
	color: var(--island-ink);
	font-size: 11px;
	font-weight: 600;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-plug-note {
	min-width: 0;
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 9.5px;
	text-align: right;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-plug-hint {
	margin: 0;
	color: var(--island-ink-3);
	font-size: 9.5px;
	line-height: 1.4;
	word-break: break-all;
}

.lg-island-panel-v2 .li2-plug-empty {
	margin: 0;
	color: var(--island-ink-3);
	font-size: 9.5px;
}

.lg-island-panel-v2 .li2-plug-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.lg-island-panel-v2 .li2-plug-btns {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.lg-island-panel-v2 .li2-plug-row {
	display: flex;
	align-items: center;
	gap: 6px;
}

.lg-island-panel-v2 .li2-plug-btn {
	height: 24px;
	padding: 0 10px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.14);
	border-radius: 8px;
	background: rgb(var(--island-tint, 255 255 255) / 0.06);
	color: var(--island-ink);
	font: inherit;
	font-size: 10px;
	cursor: pointer;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-plug-btn[data-primary="true"] {
	border-color: color-mix(in srgb, var(--island-accent) 55%, transparent);
	background: color-mix(in srgb, var(--island-accent) 22%, transparent);
}

.lg-island-panel-v2 .li2-plug-btn[disabled] {
	opacity: 0.55;
	cursor: default;
}

.lg-island-panel-v2 .li2-plug-select,
.lg-island-panel-v2 .li2-plug-input,
.lg-island-panel-v2 .li2-plug-textarea {
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.14);
	border-radius: 8px;
	background: rgb(var(--island-tint, 255 255 255) / 0.05);
	color: var(--island-ink);
	font: inherit;
	font-size: 10px;
	outline: none;
}

.lg-island-panel-v2 .li2-plug-select {
	height: 24px;
	padding: 0 6px;
}

.lg-island-panel-v2 .li2-plug-input {
	flex: 1 1 auto;
	min-width: 0;
	height: 24px;
	padding: 0 8px;
}

.lg-island-panel-v2 .li2-plug-textarea {
	width: 100%;
	min-height: 48px;
	padding: 6px 8px;
	box-sizing: border-box;
	resize: vertical;
	font-family: ui-monospace, monospace;
	font-size: 9px;
}

.lg-island-panel-v2 .li2-plug-bar {
	position: relative;
	display: block;
	flex: 1 1 auto;
	height: 4px;
	overflow: hidden;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-plug-bar i {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 0;
	border-radius: inherit;
	background: color-mix(in srgb, var(--island-accent) 78%, transparent);
}

/* 番茄时钟 */
.lg-island-panel-v2 .li2-pom-body {
	display: flex;
	align-items: center;
	gap: 12px;
}

.lg-island-panel-v2 .li2-pom-ring {
	--pom-progress: 0%;
	position: relative;
	display: grid;
	place-items: center;
	flex: 0 0 auto;
	width: 58px;
	height: 58px;
	border-radius: 50%;
	background: conic-gradient(var(--island-accent) var(--pom-progress), rgb(var(--island-tint, 255 255 255) / 0.12) 0);
}

.lg-island-panel-v2 .li2-pom-ring::before {
	content: "";
	position: absolute;
	inset: 4px;
	border-radius: 50%;
	background: color-mix(in srgb, var(--island-glass-strong, rgb(250 250 252 / 76%)) 92%, transparent);
}

.lg-island-panel-v2 .li2-pom-ring span {
	position: relative;
	color: var(--island-ink);
	font-size: 12px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-v2 .li2-pom-side {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
}

/* 音频监控 */
.lg-island-panel-v2 .li2-audio-title {
	overflow: hidden;
	color: var(--island-ink);
	font-size: 11px;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-audio-artist {
	overflow: hidden;
	color: var(--island-ink-3);
	font-size: 9.5px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-audio-progress {
	display: flex;
	align-items: center;
	gap: 8px;
}

.lg-island-panel-v2 .li2-audio-time {
	flex: 0 0 auto;
	color: var(--island-ink-3);
	font-size: 9px;
	font-variant-numeric: tabular-nums;
}

/* 每日签到 */
.lg-island-panel-v2 .li2-checkin-body {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.lg-island-panel-v2 .li2-checkin-luck {
	display: flex;
	align-items: baseline;
	gap: 8px;
}

.lg-island-panel-v2 .li2-checkin-luck b {
	color: var(--island-accent);
	font-size: 22px;
	font-weight: 700;
	letter-spacing: 0.06em;
}

.lg-island-panel-v2 .li2-checkin-luck small {
	color: var(--island-ink-3);
	font-size: 9.5px;
}

.lg-island-panel-v2 .li2-checkin-acts {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 12px;
	color: var(--island-ink-2);
	font-size: 10px;
}

.lg-island-panel-v2 .li2-checkin-acts em {
	color: var(--island-ink-3);
	font-style: normal;
}

/* 思维导图 */
/* /mind 思维导图: WPS 风格脑图 —— 居中根主题 + 左右彩色分支 + 贝塞尔曲线 + 圆角节点 */
.lg-island-panel-v2 .li2-mw-tree {
	position: relative;
	min-width: 0;
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-mw-tree[data-ready="false"] {
	min-height: 96px;
}

.lg-island-panel-v2 .li2-mw-measure {
	position: absolute;
	left: -99999px;
	top: 0;
	width: 240px;
	visibility: hidden;
	pointer-events: none;
}

.lg-island-panel-v2 .li2-mw-measure .li2-mw-node {
	position: relative;
	left: auto !important;
	top: auto !important;
	display: inline-block;
	width: max-content;
	height: auto;
	margin: 3px;
}

.lg-island-panel-v2 .li2-mw-scroll {
	overflow-x: auto;
	overflow-y: hidden;
	padding: 2px 2px 4px;
	scrollbar-width: thin;
	scrollbar-color: rgb(var(--island-tint, 255 255 255) / 0.22) transparent;
}

.lg-island-panel-v2 .li2-mw-scroll::-webkit-scrollbar {
	height: 5px;
}

.lg-island-panel-v2 .li2-mw-scroll::-webkit-scrollbar-thumb {
	background: rgb(var(--island-tint, 255 255 255) / 0.22);
	border-radius: 3px;
}

.lg-island-panel-v2 .li2-mw-canvas {
	position: relative;
	margin: 0 auto;
}

.lg-island-panel-v2 .li2-mw-lines {
	position: absolute;
	left: 0;
	top: 0;
	overflow: visible;
	pointer-events: none;
}

.lg-island-panel-v2 .li2-mw-node {
	position: absolute;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	text-align: center;
	line-height: 1.35;
	font-size: 10.5px;
	white-space: normal;
	overflow-wrap: anywhere;
	word-break: break-word;
}

.lg-island-panel-v2 .li2-mw-text {
	display: block;
	max-width: 100%;
}

.lg-island-panel-v2 .li2-mw-root {
	z-index: 2;
	padding: 9px 16px;
	max-width: 210px;
	border-radius: 13px;
	background: linear-gradient(135deg, color-mix(in srgb, var(--island-accent, #6e9bff) 92%, #ffffff 8%), color-mix(in srgb, var(--island-accent, #6e9bff) 62%, #4f46e5 38%));
	color: #ffffff;
	font-size: 12.5px;
	font-weight: 700;
	letter-spacing: 0.01em;
	text-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
	box-shadow: 0 8px 20px color-mix(in srgb, var(--mind-color, #4d6bfe) 44%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.35);
}

.lg-island-panel-v2 .li2-mw-root .li2-mw-text {
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}

.lg-island-panel-v2 .li2-mw-branch {
	z-index: 2;
	padding: 6px 12px;
	max-width: 190px;
	border-radius: 10px;
	background: linear-gradient(135deg, color-mix(in srgb, var(--mind-color, #3B82F6) 94%, #ffffff 6%), color-mix(in srgb, var(--mind-color, #3B82F6) 78%, #000000 22%));
	color: #ffffff;
	font-size: 11.5px;
	font-weight: 650;
	box-shadow: 0 5px 14px color-mix(in srgb, var(--mind-color, #3B82F6) 36%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.28);
}

.lg-island-panel-v2 .li2-mw-leaf {
	z-index: 1;
	padding: 5px 10px;
	max-width: 200px;
	border-radius: 9px;
	border: 1px solid color-mix(in srgb, var(--mind-color, #3B82F6) 46%, transparent);
	background: color-mix(in srgb, var(--mind-color, #3B82F6) 14%, var(--island-card, rgb(255 255 255 / 0.06)));
	color: var(--island-ink);
	font-size: 10.5px;
	box-shadow: 0 3px 9px rgb(0 0 0 / 0.12);
}

.lg-island-panel-v2 .li2-mw-leaf-3 {
	border-style: dashed;
	border-color: color-mix(in srgb, var(--mind-color, #3B82F6) 40%, transparent);
	background: color-mix(in srgb, var(--mind-color, #3B82F6) 9%, transparent);
	font-size: 10px;
	color: var(--island-ink-2);
}

.lg-island-panel-v2 .li2-mind-only {
	padding: 12px 14px 14px;
	border-radius: 16px 16px 28px 28px;
	background: var(--island-glass-strong, rgb(18 22 31 / 76%));
	border: 0.5px solid color-mix(in srgb, var(--island-hair) 82%, transparent);
	border-top: 0;
}

.lg-island-panel-v2 .li2-mind-only .li2-mw-tree {
	padding-top: 4px;
}

.lg-island-panel-v2 .li2-mind-close {
	flex: 0 0 auto;
	width: 22px;
	height: 22px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.08);
	color: var(--island-ink-2);
	font-size: 13px;
	line-height: 22px;
	text-align: center;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-mind-close:hover {
	background: rgb(var(--island-tint, 255 255 255) / 0.16);
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-mind-root {
	align-self: flex-start;
	padding: 4px 9px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--island-accent) 18%, transparent);
	color: var(--island-ink);
	font-size: 10px;
	font-weight: 600;
}

.lg-island-panel-v2 .li2-mind-branches {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin: 0 0 0 8px;
	padding: 0 0 0 10px;
	border-left: 1px solid rgb(var(--island-tint, 255 255 255) / 0.16);
	list-style: none;
}

.lg-island-panel-v2 .li2-mind-branches li {
	position: relative;
	display: flex;
	align-items: baseline;
	gap: 6px;
	font-size: 9.5px;
}

.lg-island-panel-v2 .li2-mind-branches li::before {
	content: "";
	position: absolute;
	left: -10px;
	top: 50%;
	width: 8px;
	height: 1px;
	background: rgb(var(--island-tint, 255 255 255) / 0.16);
}

.lg-island-panel-v2 .li2-mind-node {
	color: var(--island-ink-2);
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-mind-branches small {
	min-width: 0;
	overflow: hidden;
	color: var(--island-ink-3);
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* 通知摘要 */
.lg-island-panel-v2 .li2-notice-list {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.lg-island-panel-v2 .li2-notice-list li {
	display: flex;
	align-items: baseline;
	gap: 6px;
	min-width: 0;
	font-size: 9.5px;
}

.lg-island-panel-v2 .li2-notice-list b {
	flex: 0 0 auto;
	color: var(--island-accent);
	font-weight: 600;
}

.lg-island-panel-v2 .li2-notice-list span {
	min-width: 0;
	overflow: hidden;
	color: var(--island-ink-2);
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* 画板 */
/* 画板(管理视图): 画板列表 + 新建 / 本地打开 / 另存为 / 删除; 绘制在独立窗口 */
.lg-island-panel-v2 .li2-canvas-list {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.lg-island-panel-v2 .li2-canvas-row {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-canvas-open {
	flex: 1 1 auto;
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 8px;
	min-width: 0;
	padding: 5px 9px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-radius: 9px;
	background: rgb(var(--island-tint, 255 255 255) / 0.05);
	color: var(--island-ink);
	font-size: 10.5px;
	text-align: left;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-canvas-open:hover {
	border-color: color-mix(in srgb, var(--island-accent) 50%, transparent);
	background: color-mix(in srgb, var(--island-accent) 12%, transparent);
}

.lg-island-panel-v2 .li2-canvas-open b {
	min-width: 0;
	overflow: hidden;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-canvas-open small {
	flex: 0 0 auto;
	color: var(--island-ink-3);
	font-size: 9px;
}

.lg-island-panel-v2 .li2-canvas-mini {
	flex: 0 0 auto;
	width: 24px;
	height: 24px;
	padding: 0;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-radius: 8px;
	background: transparent;
	color: var(--island-ink-2);
	font-size: 11px;
	line-height: 22px;
	text-align: center;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-canvas-mini:hover {
	color: var(--island-ink);
	background: rgb(var(--island-tint, 255 255 255) / 0.1);
}

.lg-island-panel-v2 .li2-canvas-board {
	display: block;
	width: 100%;
	height: 130px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.14);
	border-radius: 8px;
	touch-action: none;
	cursor: crosshair;
}

.lg-island-panel-v2 .li2-canvas-tools {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.lg-island-panel-v2 .li2-canvas-colors {
	display: flex;
	gap: 4px;
}

.lg-island-panel-v2 .li2-canvas-color {
	width: 16px;
	height: 16px;
	padding: 0;
	border: 1.5px solid transparent;
	border-radius: 50%;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-canvas-color[data-on="true"] {
	border-color: var(--island-ink);
}

.lg-island-panel-v2 .li2-canvas-size {
	width: 64px;
	accent-color: var(--island-accent);
}

/* 娱乐 */
.lg-island-panel-v2 .li2-arc-tabs {
	display: flex;
	gap: 4px;
}

.lg-island-panel-v2 .li2-arc-tab {
	height: 22px;
	padding: 0 8px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-radius: 999px;
	background: transparent;
	color: var(--island-ink-3);
	font: inherit;
	font-size: 9.5px;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-arc-tab[data-on="true"] {
	border-color: color-mix(in srgb, var(--island-accent) 55%, transparent);
	background: color-mix(in srgb, var(--island-accent) 18%, transparent);
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-mine-grid {
	display: grid;
	grid-template-columns: repeat(var(--mine-cols, 6), 1fr);
	gap: 3px;
	max-width: 210px;
}

.lg-island-panel-v2 .li2-mine-cell {
	height: 26px;
	padding: 0;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-radius: 6px;
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink);
	font: inherit;
	font-size: 11px;
	font-weight: 600;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-mine-cell[data-open="true"] {
	background: rgb(var(--island-tint, 255 255 255) / 0.02);
	cursor: default;
}

.lg-island-panel-v2 .li2-mine-cell[data-mine="true"] {
	background: rgba(220, 38, 38, 0.25);
}

.lg-island-panel-v2 .li2-mine-cell[data-adj="1"] { color: #3b82f6; }
.lg-island-panel-v2 .li2-mine-cell[data-adj="2"] { color: #16a34a; }
.lg-island-panel-v2 .li2-mine-cell[data-adj="3"] { color: #dc2626; }
.lg-island-panel-v2 .li2-mine-cell[data-adj="4"] { color: #7c3aed; }

.lg-island-panel-v2 .li2-memory-grid {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: 4px;
	max-width: 190px;
}

.lg-island-panel-v2 .li2-memory-card {
	height: 38px;
	padding: 0;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.12);
	border-radius: 8px;
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink-3);
	font: inherit;
	font-size: 15px;
	cursor: pointer;
}

.lg-island-panel-v2 .li2-memory-card[data-open="true"] {
	background: color-mix(in srgb, var(--island-accent) 16%, transparent);
	color: var(--island-ink);
}

.lg-island-panel-v2 .li2-memory-card[data-done="true"] {
	opacity: 0.5;
	cursor: default;
}

.lg-island-panel-v2 .li2-idiom {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.lg-island-panel-v2 .li2-idiom-current {
	align-self: flex-start;
	padding: 5px 10px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--island-accent) 18%, transparent);
	color: var(--island-ink);
	font-size: 14px;
	font-weight: 600;
	letter-spacing: 0.08em;
}

/* 多任务轮询指示: 1/3 */
.lg-island-rotate {
	flex: 0 0 auto;
	color: var(--island-ink-3);
	font-size: 9px;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

/* 轮询切换会话标题: 旧标题先水平收拢到 0 宽并淡出, 再让新标题从 0 弹性展开.
   宽度由 16-island.js 实测后写在内联 style 上, 胶囊的 max-content 宽度跟着连续
   伸缩, 不再因为长短标题切换而瞬移. */
.lg-island-copy--anim {
	display: flex;
	min-width: 0;
	overflow: hidden;
	transition: width 0.42s var(--island-spring);
}

.lg-island-copy--anim .lg-island-copy-clip {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	flex: 0 0 auto;
	overflow: hidden;
	transform-origin: left center;
	transition:
		opacity 0.24s ease 0.03s,
		transform 0.34s var(--island-spring);
}

.lg-island-copy--anim[data-phase="out"] {
	transition: width 0.175s cubic-bezier(0.4, 0, 1, 1);
}

.lg-island-copy--anim[data-phase="out"] .lg-island-copy-clip {
	opacity: 0;
	transform: translateX(-8px) scaleX(0.94);
	transition:
		opacity 0.12s ease,
		transform 0.175s ease;
}

.lg-island-copy--measure {
	position: absolute;
	left: 0;
	top: 0;
	z-index: -1;
	visibility: hidden;
	pointer-events: none;
	width: max-content;
	height: 0;
	overflow: visible;
	white-space: nowrap;
}
/* ---------------------------------------------------------------------------
   灵动岛液态玻璃材质 (ShuoweiFu/liquid-glass-js): host 画布铺在胶囊/抽屉底下,
   岛的 CSS 玻璃背景透明化, 由 createLiquidCanvas 的 WebGL2 液态着色器透出。
--------------------------------------------------------------------------- */
.lg-island-liquid-host {
	position: absolute;
	inset: 0;
	z-index: 0;
	overflow: hidden;
	pointer-events: none;
	border-radius: inherit;
}

.lg-island-liquid-host canvas {
	border-radius: inherit;
}

.lg-island-liquid-host--panel {
	top: -46px;
	left: 0;
	right: 0;
	bottom: 0;
	width: auto;
	height: auto;
	z-index: 0;
	border-radius: 28px;
}

.lg-island-liquid-host--bar {
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	width: auto;
	height: auto;
	z-index: 0;
	border-radius: 28px;
}

/* 展开时紧凑胶囊的背景已透明, 但它的内描边阴影会留下一个空心胶囊残影,
   液态画布接管背景后去掉阴影, 只保留文字做交叉淡出。 */
.lg-island-root.lg-island-liquid-on[data-expanded="true"] > .lg-island-pill.lg-island-compact {
	box-shadow: none !important;
}

.lg-island-root.lg-island-liquid-on > .lg-island-pill.lg-island-compact,
.lg-island-root.lg-island-liquid-on[data-material]:not([data-offline="true"]) > .lg-island-pill.lg-island-compact,
.lg-island-root.lg-island-liquid-on .lg-island-expanded-skin,
.lg-island-root.lg-island-liquid-on[data-material]:not([data-offline="true"]) .lg-island-expanded-skin,
.lg-island-root.lg-island-liquid-on .lg-island-panel,
.lg-island-root.lg-island-liquid-on[data-material]:not([data-offline="true"]) .lg-island-panel {
	background: transparent !important;
	background-color: transparent !important;
	background-image: none !important;
}

.lg-island-root.lg-island-liquid-on > .lg-island-pill.lg-island-compact {
	-webkit-backdrop-filter: none !important;
	backdrop-filter: none !important;
}

.lg-island-root.lg-island-liquid-on .lg-island-pill > :not(.lg-island-liquid-host),
.lg-island-root.lg-island-liquid-on .lg-island-expanded-content,
.lg-island-root.lg-island-liquid-on .lg-island-drawer-inner > .lg-island-panel {
	position: relative;
	z-index: 1;
}

.lg-island-root.lg-island-liquid-on .lg-island-liquid-host + * {
	position: relative;
	z-index: 1;
}

/* ---------------------------------------------------------------------------
   自定义壁纸 (对齐 DynamicIsland/settings.py 的等比缩放 + 裁切锚点):
   图片与压暗层共用液态 host; --island-expanded-w / --island-panel-max-h 由
   islandMaterialConfig 按壁纸宽高比写入, 展开尺寸跟着壁纸走.
--------------------------------------------------------------------------- */
.lg-island-liquid-host--custom {
	background: var(--island-glass-strong, rgba(18, 22, 31, 0.86));
}

.lg-island-liquid-host > .lg-island-custom-image,
.lg-island-liquid-host > .lg-island-custom-video {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
	max-width: none;
	display: block;
	pointer-events: none;
	user-select: none;
	transition: opacity 0.18s ease;
}

.lg-island-liquid-host > .lg-island-custom-video {
	object-fit: fill;
	background: transparent;
}

.lg-island-liquid-host > .lg-island-custom-dim {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
	display: block;
	pointer-events: none;
}

.lg-island-liquid-host--custom > canvas[data-liquid-glass] {
	display: none !important;
}

.lg-island-liquid-host:not(.lg-island-liquid-host--custom) > .lg-island-custom-image,
.lg-island-liquid-host:not(.lg-island-liquid-host--custom) > .lg-island-custom-video,
.lg-island-liquid-host:not(.lg-island-liquid-host--custom) > .lg-island-custom-dim {
	display: none !important;
}

.lg-island-liquid-host--media-video > .lg-island-custom-image {
	display: none !important;
}

.lg-island-liquid-host:not(.lg-island-liquid-host--media-video) > .lg-island-custom-video {
	display: none !important;
}

.lg-island-root.lg-island-liquid-on[data-material-source="custom"] .lg-island-expanded-skin,
.lg-island-root.lg-island-liquid-on[data-material-source="custom"] .lg-island-panel {
	-webkit-backdrop-filter: none !important;
	backdrop-filter: none !important;
}

/* 设置页: 自定义壁纸控件与「调整保留区域…」选择器 */
.lg-island-bg-actions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.lg-island-bg-actions-gap {
	flex: 1 1 auto;
}

.lg-island-bg-meta {
	margin: 2px 0 0;
	word-break: break-all;
}

.lg-island-bg-error {
	color: var(--dsw-alias-state-error-primary, #ff6b7a) !important;
}

.lg-island-bg-modal {
	position: fixed;
	inset: 0;
	z-index: 2147483000;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 20px;
	background: rgba(5, 8, 14, 0.58);
	-webkit-backdrop-filter: blur(4px);
	backdrop-filter: blur(4px);
}

.lg-island-bg-dialog {
	width: min(640px, 100%);
	max-height: calc(100vh - 40px);
	overflow: auto;
	padding: 16px;
	border-radius: 18px;
	border: 0.5px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.18));
	background: color-mix(in srgb, var(--dsw-alias-bg-overlay, #1c202a) 92%, #000 8%);
	color: var(--dsw-alias-label-primary, #f4f6fb);
	box-shadow: 0 24px 70px rgba(0, 0, 0, 0.5);
}

.lg-island-bg-dialog-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 12px;
	font-size: 14px;
}

.lg-island-bg-crop-stage {
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: 240px;
	padding: 12px;
	border-radius: 12px;
	background: rgba(0, 0, 0, 0.28);
	overflow: hidden;
}

.lg-island-bg-crop-image {
	position: relative;
	display: inline-block;
	max-width: 100%;
	overflow: hidden;
	border-radius: 10px;
	line-height: 0;
	cursor: grab;
	touch-action: none;
	user-select: none;
}

.lg-island-bg-crop-image:active {
	cursor: grabbing;
}

.lg-island-bg-crop-image img,
.lg-island-bg-crop-image video {
	display: block;
	max-width: 100%;
	max-height: min(56vh, 420px);
	width: auto;
	height: auto;
	pointer-events: none;
	user-select: none;
}

.lg-island-bg-frame {
	position: absolute;
	box-sizing: border-box;
	pointer-events: none;
}

.lg-island-bg-frame--collapsed {
	border: 2px solid rgba(255, 255, 255, 0.96);
	box-shadow: 0 0 0 9999px rgba(4, 7, 13, 0.46);
}

.lg-island-bg-frame--expanded {
	border: 2px dashed rgba(255, 255, 255, 0.84);
}

.lg-island-bg-zoom-badge {
	position: absolute;
	right: 8px;
	bottom: 8px;
	padding: 2px 7px;
	border-radius: 6px;
	background: rgba(0, 0, 0, 0.55);
	color: #fff;
	font-family: var(--mono, monospace);
	font-size: 10px;
	line-height: 1.5;
	pointer-events: none;
}

.lg-island-bg-dialog-help {
	margin: 10px 0 12px;
	color: var(--dsw-alias-label-secondary, rgba(244, 246, 251, 0.7));
	font-size: 12px;
}

.lg-island-bg-dialog-actions {
	display: flex;
	align-items: center;
	gap: 8px;
}

.lg-island-bg-dialog-actions .lg-button--primary {
	background: var(--dsw-alias-brand-primary, #4d6bfe);
	border-color: transparent;
	color: #fff;
}

/* ---------------------------------------------------------------------------
   锁屏风时钟: 日期在时间上方, 大号细体 -> 纵向拉伸的渐变玻璃数字 (抄参考图)
--------------------------------------------------------------------------- */
.lg-island-panel-v2 .li2-console-clock {
	flex-direction: column;
	align-items: flex-start;
	gap: 4px;
}

.lg-island-panel-v2 .li2-console-clock > .li2-console-date {
	order: 0;
	padding: 0 5px;
	margin-left: -5px;
}

.lg-island-panel-v2 .li2-console-clock .li2-console-time {
	order: 1;
	display: flex;
	align-items: flex-end;
	gap: 6px;
	min-width: 0;
}

.lg-island-panel-v2 .li2-console-clock .li2-console-time-main {
	display: block;
	flex: 0 0 auto;
	font-family: "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", var(--dsw-font-sans, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif);
	font-size: 58px;
	font-weight: 200;
	font-variant-numeric: tabular-nums;
	letter-spacing: -0.035em;
	line-height: 0.86;
	padding-right: 3px;
	background: linear-gradient(165deg, #ffffff 2%, #f1f6ff 30%, #c2dcff 62%, #ead6ff 100%);
	-webkit-background-clip: text;
	background-clip: text;
	-webkit-text-fill-color: transparent;
	color: transparent;
	filter: drop-shadow(0 3px 14px rgba(108, 158, 255, 0.32));
	transform: scaleY(1.1);
	transform-origin: left bottom;
}

.lg-island-panel-v2 .li2-console-clock .li2-console-time-sec {
	flex: 0 0 auto;
	margin-bottom: 2px;
	font-family: "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", var(--dsw-font-sans, sans-serif);
	font-size: 17px;
	font-weight: 300;
	font-variant-numeric: tabular-nums;
	letter-spacing: 0;
	line-height: 1;
	color: var(--island-ink-2);
	opacity: 0.72;
	transform: translateY(-3px);
}

.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-console-clock .li2-console-time-main,
.lg-island-root[data-theme="light"] .lg-island-panel-v2 .li2-console-clock .li2-console-time-main {
	background: linear-gradient(165deg, #172136 0%, #2d4a7e 36%, #4c72bd 64%, #7050aa 100%);
	-webkit-background-clip: text;
	background-clip: text;
	-webkit-text-fill-color: transparent;
	color: transparent;
	filter: drop-shadow(0 2px 10px rgba(74, 104, 170, 0.22));
}

.lg-island-panel-v2 .li2-chip-wait {
	font-style: normal;
	opacity: 0.72;
}

@media (max-width: 430px) {
	.lg-island-panel-v2 .li2-console-clock .li2-console-time-main {
		font-size: 44px;
	}

	.lg-island-panel-v2 .li2-console-clock .li2-console-time-sec {
		font-size: 14px;
	}
}

/* ---------------------------------------------------------------------------
   隐藏桥接: 自定义壁纸未上传文件且完整 DSH-Theme-Engine 在场时, 镜像其
   DSH-Wallpaper-Engine / 液态玻璃的实时画面 (Scene / Web / Video).
--------------------------------------------------------------------------- */
.lg-island-liquid-host > .lg-island-custom-bridge-canvas,
.lg-island-liquid-host > .lg-island-custom-bridge-frame {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
	display: none;
	max-width: none;
	border: 0;
	border-radius: inherit;
	pointer-events: none;
	background: transparent;
}

.lg-island-liquid-host--bridge-canvas > .lg-island-custom-bridge-canvas {
	display: block;
}

.lg-island-liquid-host--bridge-web > .lg-island-custom-bridge-frame {
	display: block;
}

.lg-island-liquid-host--bridge-canvas > .lg-island-custom-image,
.lg-island-liquid-host--bridge-canvas > .lg-island-custom-video,
.lg-island-liquid-host--bridge-web > .lg-island-custom-image,
.lg-island-liquid-host--bridge-web > .lg-island-custom-video {
	display: none !important;
}

/* ---------------------------------------------------------------------------
   Dynamic Island 展开面板 · 锁屏时间主视觉（仅追加覆盖旧 .li2-console-* 规则）
--------------------------------------------------------------------------- */
.lg-island-panel-v2[data-panel-mode="lock"] {
	gap: 0;
	padding-bottom: 10px;
}

.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: flex-start;
	gap: 8px;
	padding: 18px 24px 10px;
	text-align: center;
	overflow: visible;
}

.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock .li2-console-main {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8px;
	width: 100%;
	min-width: 0;
	margin: 0;
}

.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock .li2-lock-date {
	order: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	max-width: 100%;
	margin: 0 auto;
	padding: 4px 12px;
	border: 0.5px solid var(--island-hair-soft, rgba(255, 255, 255, 0.14));
	border-radius: 999px;
	background: color-mix(in srgb, var(--island-glass-strong, rgba(18, 22, 31, 0.7)) 58%, transparent);
	box-shadow: inset 0 1px 0 var(--island-inner-hi, rgba(255, 255, 255, 0.18));
	-webkit-backdrop-filter: blur(14px) saturate(1.2);
	backdrop-filter: blur(14px) saturate(1.2);
	color: var(--island-ink-2);
	font-size: 11px;
	font-weight: 500;
	line-height: 1.25;
	letter-spacing: 0.02em;
	text-align: center;
	white-space: nowrap;
	cursor: pointer;
	transition: transform 0.16s ease, opacity 0.16s ease;
}

.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock .li2-lock-date:hover,
.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock .li2-lock-date:focus-visible {
	background: color-mix(in srgb, var(--island-glass-strong, rgba(18, 22, 31, 0.7)) 78%, transparent);
	outline: none;
	transform: translateY(-1px);
}

.lg-island-panel-v2 .li2-lock-date > span,
.lg-island-panel-v2 .li2-lock-date em {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-lock-date .li2-console-week {
	color: var(--island-ink-3);
	font-size: 10px;
	font-weight: 500;
}

.lg-island-panel-v2 .li2-lock-date em {
	color: var(--island-ink-3);
	font-size: 10px;
	font-style: normal;
	opacity: 0.9;
}

.lg-island-panel-v2 .li2-lock-clock {
	order: 1;
	position: relative;
	display: inline-flex;
	align-items: flex-end;
	justify-content: center;
	gap: 4px;
	max-width: 100%;
	margin: 2px auto 0;
	padding: 0;
	line-height: 0.82;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-lock-hm {
	display: block;
	flex: 0 0 auto;
	margin: 0;
	padding: 0 0 0 0.02em;
	font-family: "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", var(--dsw-font-sans, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif);
	font-size: clamp(72px, 17vh, 128px);
	font-weight: 200;
	line-height: 0.82;
	letter-spacing: -0.065em;
	font-variant-numeric: tabular-nums;
	background: linear-gradient(165deg, #ffffff 0%, #f2f7ff 34%, #bfe2ff 68%, #8fc9ff 100%);
	-webkit-background-clip: text;
	background-clip: text;
	-webkit-text-fill-color: transparent;
	color: transparent;
	filter: drop-shadow(0 4px 22px rgba(120, 180, 255, 0.28));
	transform: scaleY(1.08);
	transform-origin: center bottom;
}

.lg-island-panel-v2 .li2-lock-sec {
	display: block;
	flex: 0 0 auto;
	align-self: flex-end;
	margin: 0 0 0.14em 2px;
	padding: 0;
	font-family: "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", var(--dsw-font-sans, sans-serif);
	font-size: 12px;
	font-weight: 300;
	line-height: 1;
	letter-spacing: 0;
	color: rgba(224, 238, 255, 0.46);
	font-variant-numeric: tabular-nums;
}

.lg-island-panel-v2 .li2-console-meta {
	order: 2;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 6px;
	width: 100%;
	max-width: 100%;
	margin: 4px auto 0;
	padding: 0;
}

.lg-island-panel-v2 .li2-console-meta .li2-chip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	max-width: none;
	margin: 0;
	padding: 3px 9px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink-2);
	font-size: 9.5px;
	font-variant-numeric: tabular-nums;
	line-height: 1.45;
	white-space: nowrap;
	text-overflow: clip;
	overflow: visible;
}

.lg-island-panel-v2 .li2-console-meta .li2-chip-wait {
	font-style: normal;
	opacity: 0.7;
}

.lg-island-panel-v2 .li2-console-meta .li2-weather.li2-chip--weather {
	appearance: none;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 9px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.07);
	color: var(--island-ink-2);
	font: inherit;
	font-size: 9.5px;
	line-height: 1.45;
	cursor: pointer;
	transition: transform 0.16s ease, opacity 0.16s ease;
}

.lg-island-panel-v2 .li2-console-meta .li2-weather.li2-chip--weather:hover,
.lg-island-panel-v2 .li2-console-meta .li2-weather.li2-chip--weather:focus-visible {
	background: rgb(var(--island-tint, 255 255 255) / 0.13);
	outline: none;
}

.lg-island-panel-v2 .li2-console-meta .li2-weather i,
.lg-island-panel-v2 .li2-console-meta .li2-weather em {
	font-style: normal;
}

.lg-island-panel-v2 .li2-console-meta .li2-weather em {
	opacity: 0.65;
}

.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock .li2-thinking {
	align-self: center;
	justify-content: center;
	width: auto;
	max-width: 92%;
	margin: 0;
	padding: 4px 11px;
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.045);
	color: var(--island-ink-3);
	font-size: 10px;
	line-height: 1.35;
}

.lg-island-panel-v2 .li2-head.li2-console.li2-console--lock .li2-close {
	position: absolute;
	top: 12px;
	right: 14px;
	z-index: 3;
}

.lg-island-panel-v2 .li2-lock-dock {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 72px;
	width: 100%;
	margin-top: 8px;
	padding: 0;
}

.lg-island-panel-v2 .li2-lock-orb {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 44px;
	padding: 0;
	border: 0.5px solid var(--island-hair, rgba(255, 255, 255, 0.18));
	border-radius: 50%;
	background:
		linear-gradient(180deg, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.05)),
		color-mix(in srgb, var(--island-glass-strong, rgba(255, 255, 255, 0.12)) 72%, transparent);
	box-shadow:
		inset 0 1px 0 var(--island-inner-hi, rgba(255, 255, 255, 0.28)),
		0 10px 26px var(--island-shadow-color, rgba(0, 0, 0, 0.35));
	-webkit-backdrop-filter: blur(18px) saturate(1.25);
	backdrop-filter: blur(18px) saturate(1.25);
	color: var(--island-ink-2);
	cursor: pointer;
	font-size: 17px;
	line-height: 1;
	transition: transform 0.16s ease, opacity 0.16s ease;
}

.lg-island-panel-v2 .li2-lock-orb:hover,
.lg-island-panel-v2 .li2-lock-orb:focus-visible {
	transform: translateY(-1px) scale(1.04);
	box-shadow:
		inset 0 1px 0 var(--island-inner-hi, rgba(255, 255, 255, 0.34)),
		0 12px 30px var(--island-shadow-color, rgba(0, 0, 0, 0.4));
	outline: none;
}

.lg-island-panel-v2 .li2-lock-orb:active {
	transform: scale(0.96);
}

.lg-island-panel-v2 .li2-lock-orb[data-active="true"] {
	box-shadow:
		inset 0 0 0 1px color-mix(in srgb, var(--island-accent, #6e9bff) 55%, transparent),
		inset 0 1px 0 var(--island-inner-hi, rgba(255, 255, 255, 0.34)),
		0 10px 26px var(--island-shadow-color, rgba(0, 0, 0, 0.35));
}

.lg-island-panel-v2 .li2-lock-orb-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 18px;
	height: 18px;
	line-height: 1;
	pointer-events: none;
}

.lg-island-panel-v2 .li2-lock-orb .li2-cal-icon {
	display: inline-flex;
	transform: scale(1.25);
}

.lg-island-panel-v2 .li2-lock-minimal {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 7px;
	width: 100%;
	padding: 0 20px 6px;
	box-sizing: border-box;
	color: var(--island-ink-3);
	font-size: 10px;
	text-align: center;
}

.lg-island-panel-v2 .li2-lock-minimal-row {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	max-width: 100%;
	padding: 4px 11px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.08);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.045);
}

.lg-island-panel-v2 .li2-lock-status-dot {
	flex: 0 0 auto;
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--island-ink-3);
}

.lg-island-panel-v2 .li2-lock-status-dot[data-tone="active"] {
	background: var(--island-accent, #6e9bff);
	box-shadow: 0 0 8px color-mix(in srgb, var(--island-accent, #6e9bff) 55%, transparent);
}

.lg-island-panel-v2 .li2-lock-status-dot[data-tone="warn"] {
	background: var(--island-status-wait, #ffc46b);
	box-shadow: 0 0 8px color-mix(in srgb, var(--island-status-wait, #ffc46b) 50%, transparent);
}

.lg-island-panel-v2 .li2-lock-minimal-text {
	overflow: hidden;
	max-width: 100%;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.lg-island-panel-v2 .li2-lock-mini-actions {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
}

.lg-island-panel-v2 .li2-lock-mini-btn,
.lg-island-panel-v2 .li2-panel-mode {
	appearance: none;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 4px 12px;
	border: 0.5px solid rgb(var(--island-tint, 255 255 255) / 0.1);
	border-radius: 999px;
	background: rgb(var(--island-tint, 255 255 255) / 0.055);
	color: var(--island-ink-2);
	cursor: pointer;
	font-family: inherit;
	font-size: 10px;
	line-height: 1.4;
	transition: transform 0.16s ease, opacity 0.16s ease;
}

.lg-island-panel-v2 .li2-lock-mini-btn:hover,
.lg-island-panel-v2 .li2-lock-mini-btn:focus-visible,
.lg-island-panel-v2 .li2-panel-mode:hover,
.lg-island-panel-v2 .li2-panel-mode:focus-visible {
	background: rgb(var(--island-tint, 255 255 255) / 0.12);
	outline: none;
}

.lg-island-panel-v2 .li2-lock-mini-btn:active,
.lg-island-panel-v2 .li2-panel-mode:active {
	transform: scale(0.97);
}

.lg-island-panel-v2 .li2-panel-modes {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	width: 100%;
	padding: 0 18px 8px;
	box-sizing: border-box;
}

.lg-island-panel-v2 .li2-panel-mode[data-active="true"] {
	border-color: color-mix(in srgb, var(--island-accent, #6e9bff) 42%, transparent);
	background: color-mix(in srgb, var(--island-accent, #6e9bff) 22%, transparent);
	color: var(--island-ink);
}

.lg-island-root[data-theme="light"] .lg-island-panel-v2 .li2-lock-hm,
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-lock-hm {
	background: linear-gradient(165deg, #111c33 0%, #233f6f 38%, #3f68ad 70%, #5a7fc7 100%);
	-webkit-background-clip: text;
	background-clip: text;
	-webkit-text-fill-color: transparent;
	color: transparent;
	filter: drop-shadow(0 3px 14px rgba(60, 90, 160, 0.18));
}

.lg-island-root[data-theme="light"] .lg-island-panel-v2 .li2-lock-sec,
.lg-island-root[data-material][data-theme="light"] .lg-island-panel-v2 .li2-lock-sec {
	color: rgba(30, 48, 82, 0.46);
}

.lg-island-root[data-lowfx="true"] .lg-island-panel-v2 .li2-lock-date,
.lg-island-root[data-lowfx="true"] .lg-island-panel-v2 .li2-lock-orb {
	-webkit-backdrop-filter: none;
	backdrop-filter: none;
}

@media (max-width: 560px) {
	.lg-island-panel-v2 .li2-lock-dock {
		gap: 56px;
	}

	.lg-island-panel-v2 .li2-lock-hm {
		font-size: clamp(64px, 16vh, 96px);
	}
}

@media (prefers-reduced-motion: reduce) {
	.lg-island-panel-v2 .li2-lock-date,
	.lg-island-panel-v2 .li2-lock-orb,
	.lg-island-panel-v2 .li2-lock-mini-btn,
	.lg-island-panel-v2 .li2-panel-mode {
		transition: none;
	}
}

`;

		/**
		 * WebGL liquid wallpaper: the desktop picture is re-rendered every frame
		 * through a shader that warps it like a slow liquid, adds chromatic
		 * dispersion and moving caustics, and ripples around the pointer. CSS alone
		 * cannot do this — backdrop-filter only blurs, it cannot displace.
		 */
		function Switch({ on, onChange, label }) {
			return h(
				"button",
				{
					type: "button",
					className: "lg-switch",
					role: "switch",
					"aria-checked": on,
					"aria-label": label,
					"data-on": on ? "true" : "false",
					onClick: () => onChange(!on)
				},
				h("i")
			);
		}

		function Slider({ label, value, min, max, step, display, onChange }) {
			const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
			return h(
				"label",
				{ className: "lg-field" },
				h("div", { className: "lg-field-head" }, h("span", null, label), h("b", null, display)),
				h("input", {
					type: "range",
					className: "lg-range",
					min,
					max,
					step,
					value,
					style: { "--lg-fill": `${pct}%` },
					onChange: (event) => onChange(Number(event.target.value))
				})
			);
		}

		function Row({ label, hint, children }) {
			return h(
				"div",
				{ className: "lg-row" },
				h("div", { className: "lg-label" }, h("span", null, label), hint ? h("span", { className: "lg-hint" }, hint) : null),
				children
			);
		}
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

		// ---------------------------------------------------------------------------
		// Dynamic Island (island/* sub-plugins, web presentation host)
		//
		// The host half lives in host/island.js and owns IslandState. This half is a
		// projection: it long-polls /liquid-glass/island/state, merges the host's
		// event-derived rows with the client's live session status, and answers real
		// approvals/questions through the SAME PendingApproval/PendingQuestion objects
		// the main window publishes. It never registers a second approval waterfall
		// listener, so there is exactly one decision write-back path.
		// ---------------------------------------------------------------------------

		const ISLAND_FOCUS_STORAGE_KEY = "dsh-liquid-glass.island.focus.v1";
		const ISLAND_FOCUS_SESSION_KEY = "dsh-liquid-glass.island.session";
		const ISLAND_LOWFX_KEY = "dsh-liquid-glass.island.lowfx.v3";
		const ISLAND_FOCUS_DEFAULT = Object.freeze({
			enabled: true,
			idleMinutes: 15,
			autoRepeatMinutes: 2,
			strict: false
		});
		// Island-only material defaults. These are intentionally independent of
		// DEFAULT_SETTINGS.moduleValues: the island keeps its own optical budget
		// even when the background module's tint/veil changes.
		const ISLAND_MATERIAL_DEFAULT = Object.freeze({
			mode: "auto",
			opacity: 0.66,
			blur: 30,
			saturation: 1.34,
			brightness: 1.02,
			highlight: 0.5,
			grain: 0.18
		});
		let islandFocusInitial = null;
		const ISLAND_STATUS_KEYS = {
			idle: "islandStatusIdle",
			thinking: "islandStatusThinking",
			tool_running: "islandStatusToolRunning",
			awaiting_approval: "islandStatusApproval",
			awaiting_input: "islandStatusInput",
			completed: "islandStatusCompleted",
			failed: "islandStatusFailed",
			cancelled: "islandStatusCancelled"
		};

		function islandText(t, key, vars) {
			let value = t(key);
			if (vars) {
				for (const name of Object.keys(vars)) {
					value = value.split("{" + name + "}").join(String(vars[name]));
				}
			}
			return value;
		}

		function islandMinutesLabel(t, minutes) {
			return islandText(t, "islandFocusMinutes", { n: minutes });
		}

		function islandShort(value, max) {
			const text = typeof value === "string" ? value.trim() : "";
			if (!text) return "";
			if (text.length <= max) return text;
			return text.slice(0, Math.max(1, max - 1)) + "…";
		}

		/** 概念图一底栏外链: 网页版 / 开放平台 / 完整版。DSH 的 https 外链走
		 * setWindowOpenHandler 交给系统浏览器打开, 不会把主窗口导航走。 */
		function openExternalUrl(url) {
			try {
				if (typeof window !== "undefined" && typeof window.open === "function") {
					window.open(url, "_blank", "noopener,noreferrer");
					return;
				}
			} catch (error) {
				/* Electron 拒绝时静默 */
			}
			try {
				if (typeof window !== "undefined" && window.location) window.location.href = url;
			} catch (error) {
				/* no-op */
			}
		}

		const ISLAND_APPROVAL_DETAIL_KEYS = {
			command: "islandApprovalCommand",
			path: "islandApprovalPath",
			url: "islandApprovalUrl",
			query: "islandApprovalQuery",
			code: "islandApprovalCode",
			arguments: "islandApprovalArguments"
		};

		const ISLAND_APPROVAL_DETAIL_LIMIT = 4000;
		const ISLAND_APPROVAL_SHELL_TOOLS = { bash: true, shell: true, sh: true, zsh: true, pwsh: true, powershell: true, cmd: true, terminal_send: true, execute: true };
		/**
		 * Approval detail bridge. shell.overlay cannot read Chat state directly
		 * (its standard props have no useChat), but conversation.approval.detail
		 * does receive useChat and { callId }. A dynamic registration shadows the
		 * shipped ApprovalCommand entry for single slots; this probe resolves the
		 * call recursively through subCalls (PTC approvals target a subCallId),
		 * publishes the human-visible operation for the island, and still returns
		 * the same command string the shipped component returned so the main
		 * approval card is unchanged.
		 */
		const islandApprovalDetailStore = (() => {
			const entries = new Map();
			const listeners = new Set();
			let version = 0;
			const emit = () => {
				version += 1;
				for (const listener of Array.from(listeners)) {
					try {
						listener();
					} catch (error) {
						// A projection subscriber must never break the approval card.
					}
				}
			};
			const drop = (id) => {
				if (!entries.has(id)) return;
				entries.delete(id);
				emit();
			};
			return {
				subscribe(listener) {
					if (typeof listener !== "function") return () => {};
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
				getVersion() {
					return version;
				},
				get(callId) {
					return callId ? entries.get(String(callId)) || null : null;
				},
				publish(callId, detail) {
					if (!callId) return;
					const id = String(callId);
					if (!detail || typeof detail.text !== "string" || !detail.text.trim()) {
						drop(id);
						return;
					}
					const next = {
						kind: typeof detail.kind === "string" && detail.kind ? detail.kind : "arguments",
						text: detail.text,
						truncated: detail.truncated === true
					};
					const current = entries.get(id);
					if (current && current.kind === next.kind && current.text === next.text && current.truncated === next.truncated) return;
					entries.set(id, next);
					emit();
				}
			};
		})();

		function islandApprovalDetailText(kind, text) {
			const normalized = typeof text === "string" ? text : "";
			if (!normalized.trim()) return null;
			return {
				kind,
				text: normalized.length > ISLAND_APPROVAL_DETAIL_LIMIT ? normalized.slice(0, ISLAND_APPROVAL_DETAIL_LIMIT) : normalized,
				truncated: normalized.length > ISLAND_APPROVAL_DETAIL_LIMIT
			};
		}

		function islandApprovalArgField(args, names) {
			for (const name of names) {
				const value = args && args[name];
				if (typeof value === "string" && value.trim()) return value;
			}
			return "";
		}

		function islandApprovalParseArguments(raw) {
			if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
			if (typeof raw !== "string" || !raw.trim()) return null;
			try {
				const parsed = JSON.parse(raw);
				return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
			} catch (error) {
				return null;
			}
		}

		/** Mirrors host/island.js approvalDetailFromArguments. */
		function islandApprovalDetailFromArguments(raw, toolName) {
			if (raw === undefined || raw === null || raw === "") return null;
			let args = raw;
			if (typeof raw === "string") {
				const text = raw.trim();
				if (!text) return null;
				try {
					args = JSON.parse(text);
				} catch (error) {
					return islandApprovalDetailText("arguments", raw);
				}
			}
			if (!args || typeof args !== "object" || Array.isArray(args)) {
				return typeof raw === "string" ? islandApprovalDetailText("arguments", raw) : null;
			}
			const tool = typeof toolName === "string" ? toolName.toLowerCase() : "";
			const path = islandApprovalArgField(args, ["file_path", "filePath", "path", "filename", "file"]);
			if (tool === "write") {
				const content = islandApprovalArgField(args, ["content", "text", "data"]);
				const parts = [path, content].filter(Boolean);
				if (parts.length) return islandApprovalDetailText("code", parts.join("\n\n"));
			}
			if (tool === "edit" || tool === "str_replace" || tool === "str-replace") {
				const oldText = typeof args.old_string === "string" ? args.old_string : "";
				const newText = typeof args.new_string === "string" ? args.new_string : "";
				if (oldText || newText) {
					const parts = [];
					if (path) parts.push(path);
					if (oldText) parts.push("--- old_string\n" + oldText);
					if (newText) parts.push("+++ new_string\n" + newText);
					return islandApprovalDetailText("code", parts.join("\n\n"));
				}
				if (path) return islandApprovalDetailText("path", path);
			}
			const command = islandApprovalArgField(args, ["command", "cmd", "script"]);
			if (command) return islandApprovalDetailText("command", command);
			if (path) return islandApprovalDetailText("path", path);
			const url = islandApprovalArgField(args, ["url", "uri", "href"]);
			if (url) return islandApprovalDetailText("url", url);
			const query = islandApprovalArgField(args, ["query", "pattern", "glob"]);
			if (query) {
				const scope = islandApprovalArgField(args, ["path", "file_path", "filePath"]);
				return islandApprovalDetailText("query", scope && scope !== query ? query + "\n" + scope : query);
			}
			const code = islandApprovalArgField(args, ["patch", "diff", "code", "source"]);
			if (code) return islandApprovalDetailText("code", code);
			try {
				return islandApprovalDetailText("arguments", JSON.stringify(args, null, 2));
			} catch (error) {
				return islandApprovalDetailText("arguments", String(raw));
			}
		}

		function islandFindChatToolCall(root, callId) {
			if (!root || !callId) return null;
			if (root.callId === callId) return root;
			const subCalls = Array.isArray(root.subCalls) ? root.subCalls : [];
			for (const sub of subCalls) {
				const found = islandFindChatToolCall(sub, callId);
				if (found) return found;
			}
			return null;
		}

		function islandFindChatToolCallInSnapshot(snapshot, callId) {
			if (!snapshot || !callId || !snapshot.nodes) return null;
			const nodes = typeof snapshot.nodes.values === "function" ? snapshot.nodes.values() : Array.isArray(snapshot.nodes) ? snapshot.nodes : [];
			for (const node of nodes) {
				if (!node || node.kind !== "tool-call" || !node.data || !node.data.root) continue;
				const found = islandFindChatToolCall(node.data.root, callId);
				if (found) return found;
			}
			return null;
		}

		function islandApprovalDetailFromChatCall(call) {
			if (!call) return null;
			const args = islandApprovalParseArguments(call.argsRaw) || (call.args && typeof call.args === "object" ? call.args : null);
			return islandApprovalDetailFromArguments(args, call.name);
		}

		function islandApprovalCommandFromChatCall(call) {
			if (!call) return null;
			const args = islandApprovalParseArguments(call.argsRaw) || (call.args && typeof call.args === "object" ? call.args : null);
			if (!args) return null;
			if (typeof args.command === "string" && args.command.trim()) return args.command;
			if (call.name === "terminal_send" && typeof args.text === "string" && args.text.trim()) return args.text;
			return null;
		}

		function islandApprovalDetailKind(text, toolName) {
			const value = typeof text === "string" ? text.trim() : "";
			if (!value) return "arguments";
			if (/^https?:\/\/\S+$/i.test(value)) return "url";
			if (/^(?:diff --git |--- |\+\+\+ |@@ )/m.test(value)) return "code";
			if (/^[A-Za-z]:[\\/][^\n]*$/.test(value) || (/^\/[^\n]*$/.test(value) && !/\s/.test(value))) return "path";
			const tool = typeof toolName === "string" ? toolName.toLowerCase() : "";
			if (ISLAND_APPROVAL_SHELL_TOOLS[tool] || /^(?:git|npm|pnpm|node|python|python3|pwsh|powershell|cd|ls|dir|rm|mv|cp|curl)\b/i.test(value)) return "command";
			return "arguments";
		}

		/** Last-resort fallback: the shipped detail slot still renders the command
		 * for root-call approvals, so read it from the main card when the bridge
		 * has not published yet (first frame) or the probe is not mounted. */
		function islandApprovalDetailFromDom(pending) {
			if (typeof document === "undefined" || !document.querySelectorAll) return null;
			// Only exact request-key/callId matches are safe: reading the sole
			// on-screen approval card for a different session would attach the wrong
			// command to a decision, which is worse than showing no detail.
			const keys = [pending && pending.key, pending && pending.callId].filter(Boolean).map(String);
			if (!keys.length) return null;
			try {
				const cards = document.querySelectorAll("[data-approval-key]");
				let card = null;
				for (const candidate of cards) {
					if (keys.includes(String(candidate.getAttribute("data-approval-key") || ""))) {
						card = candidate;
						break;
					}
				}
				if (!card) return null;
				const block = card.querySelector("div[class*='_command']");
				const text = block && block.textContent ? block.textContent.trim() : "";
				if (!text) return null;
				return islandApprovalDetailText(islandApprovalDetailKind(text, pending && pending.toolName), text);
			} catch (error) {
				return null;
			}
		}

		function islandApprovalReason(row, pending, lang) {
			const display = pending && pending.displayReason;
			let localized = "";
			if (typeof display === "string") localized = display;
			else if (display && typeof display === "object") localized = display[lang] || display[String(lang).split("-")[0]] || display.en || "";
			return localized || (pending && pending.reason) || (row && row.approval && row.approval.reason) || "";
		}

		function islandApprovalDetail(row, pending) {
			const candidates = [pending && pending.detail, row && row.approval && row.approval.detail];
			for (const source of candidates) {
				if (!source) continue;
				if (typeof source === "string" && source.trim()) return { kind: "arguments", text: source, truncated: false };
				if (typeof source === "object" && typeof source.text === "string" && source.text.trim()) {
					return {
						kind: typeof source.kind === "string" && source.kind ? source.kind : "arguments",
						text: source.text,
						truncated: source.truncated === true
					};
				}
			}
			// Host detail is authoritative when the host is new enough; the chat
			// bridge covers hosts that predate tool/ptc-dispatch-start, and the DOM
			// fallback covers the first frame before the probe publishes.
			const callId = (pending && pending.callId) || (row && row.approval && row.approval.callId) || "";
			const bridged = islandApprovalDetailStore.get(callId);
			if (bridged) return bridged;
			return islandApprovalDetailFromDom(pending);
		}

		/** The collapsed capsule names the decision itself: the first line of the
		 * pending operation, or the first question text. Kept outside the component
		 * so it can be tested without a DOM. */
		function islandCollapsedDecisionPreview(row, expanded) {
			if (expanded || !row) return null;
			if (row.status === "awaiting_approval") {
				const detail = islandApprovalDetail(row, row.pending);
				if (!detail || typeof detail.text !== "string") return null;
				const line = detail.text.split(/\r?\n/).map((part) => part.trim()).find(Boolean) || "";
				return line ? { kind: "approval", text: islandShort(line, 34) } : null;
			}
			if (row.status === "awaiting_input") {
				const questions = row.pending && Array.isArray(row.pending.questions) ? row.pending.questions : [];
				const first = questions.find((question) => question && typeof question.question === "string" && question.question.trim());
				return first ? { kind: "question", text: islandShort(first.question.trim(), 34) } : null;
			}
			return null;
		}

		function islandApprovalDetailLabel(t, kind) {
			return t(ISLAND_APPROVAL_DETAIL_KEYS[kind] || ISLAND_APPROVAL_DETAIL_KEYS.arguments);
		}

		function IslandApprovalDetail(props) {
			const { detail, t } = props;
			if (!detail) return null;
			return h(
				"div",
				{ className: "lg-island-approval-detail" },
				h(
					"div",
					{ className: "lg-island-approval-detail-head" },
					h("span", null, t("islandApprovalOperation")),
					h("span", { className: "lg-island-approval-kind" }, islandApprovalDetailLabel(t, detail.kind)),
					detail.truncated ? h("span", { className: "lg-island-approval-truncated" }, t("islandApprovalTruncated")) : null
				),
				h("pre", null, detail.text)
			);
		}

		/**
		 * Replacement for the shipped conversation.approval.detail entry. Single
		 * slots shadow by priority, and a dynamically registered entry wins, so
		 * this mounts inside every main approval card. It returns exactly the
		 * command string the shipped component returned, preserving the main UI,
		 * while publishing the richer island projection (edit/path/URL/query too).
		 */
		function IslandApprovalDetailProbe(props) {
			const callId = props && typeof props.callId === "string" ? props.callId : "";
			const useChat = props && props.useChat;
			const call = useChat((snapshot) => islandFindChatToolCallInSnapshot(snapshot, callId));
			const detail = islandApprovalDetailFromChatCall(call);
			const command = islandApprovalCommandFromChatCall(call);
			const kind = detail ? detail.kind : "";
			const text = detail ? detail.text : "";
			const truncated = detail ? detail.truncated === true : false;
			useEffect(() => {
				if (!callId) return undefined;
				islandApprovalDetailStore.publish(callId, kind ? { kind, text, truncated } : null);
				return () => islandApprovalDetailStore.publish(callId, null);
			}, [callId, kind, text, truncated]);
			return command || null;
		}

		function islandFormatTokens(value) {
			const n = Number(value);
			if (!Number.isFinite(n) || n <= 0) return "0";
			if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
			if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
			if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
			return String(Math.round(n));
		}

		function islandFormatBytes(value) {
			const n = Number(value);
			if (!Number.isFinite(n) || n <= 0) return "0 B";
			const units = ["B", "KB", "MB", "GB", "TB"];
			let scaled = n;
			let index = 0;
			while (scaled >= 1024 && index < units.length - 1) {
				scaled /= 1024;
				index += 1;
			}
			return scaled.toFixed(scaled >= 100 || index === 0 ? 0 : 1) + " " + units[index];
		}

		/** 性能监控插件(概念稿第八张)· 把 CPU 型号洗成手稿同款短名:
		 * "12th Gen Intel(R) Core(TM) i7-12700H CPU" → "Intel Core i7-12700H". */
		function islandCpuModelName(raw) {
			const text = String(raw || "")
				.replace(/\((R|TM|C)\)/gi, "")
				.replace(/\bCPU\b|\bProcessor\b/gi, "")
				.replace(/\s+/g, " ")
				.trim()
				.replace(/^\d+(?:st|nd|rd|th)\s+Gen\s+/i, "");
			return text || "CPU";
		}

		/** GPU 短名: "Intel(R) Iris(R) Xe Graphics" → "Intel Iris Xe". */
		function islandGpuModelName(raw) {
			const text = String(raw || "")
				.replace(/\((R|TM|C)\)/gi, "")
				.replace(/\s+/g, " ")
				.trim()
				.replace(/\s+Graphics$/i, "");
			return text || "GPU";
		}

		/** 网卡短名: "Intel(R) Wi-Fi 6E AX211 160MHz" → "AX211"(手稿: AX8C ----)。 */
		function islandNetName(raw) {
			const text = String(raw || "").replace(/\((R|TM)\)/gi, "").replace(/\s+/g, " ").trim();
			const hit = text.match(/\b(AX\d{3,4}|BE\d{3}|AC\d{3,4})\b/i);
			if (hit) return hit[1].toUpperCase();
			if (/wi-?fi/i.test(text)) return "Wi-Fi";
			if (/ethernet|gbe|pcie/i.test(text)) return "Ethernet";
			return text || "—";
		}

		function islandPerfGb(bytes, digits) {
			const gb = Math.max(0, Number(bytes) || 0) / 1073741824;
			let text = gb.toFixed(digits == null ? 1 : digits);
			if (text.indexOf(".") >= 0) text = text.replace(/\.?0+$/, "");
			return text + "GB";
		}

		function islandPerfMb(bytes) {
			return Math.round(Math.max(0, Number(bytes) || 0) / 1048576) + "MB";
		}

		/** 字节/秒 → "4.2MB/s"(硬盘读写)。 */
		function islandPerfByteRate(bytesPerSec) {
			const n = Math.max(0, Number(bytesPerSec) || 0);
			if (n >= 1073741824) return (n / 1073741824).toFixed(1) + "GB/s";
			if (n >= 1048576) return (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + "MB/s";
			if (n >= 1024) return Math.round(n / 1024) + "KB/s";
			return Math.round(n) + "B/s";
		}

		/** 比特/秒 → "800Mbps" / "2.4Gbps"。 */
		function islandPerfBitRate(bitsPerSec) {
			const bits = Math.max(0, Number(bitsPerSec) || 0);
			if (bits >= 1e9) {
				const g = bits / 1e9;
				return (Math.abs(g - Math.round(g)) < 0.05 ? String(Math.round(g)) : g.toFixed(1)) + "Gbps";
			}
			if (bits >= 1e6) return Math.round(bits / 1e6) + "Mbps";
			if (bits >= 1e3) return Math.round(bits / 1e3) + "Kbps";
			return Math.round(bits) + "bps";
		}

		/** 性能监控插件的视图投影:宿主 system 探针 → 手稿三种呈现共用的数据。 */
		function islandPerfView(system) {
			if (!system || system.enabled === false) return null;
			const cpu = system.cpu && typeof system.cpu === "object" ? system.cpu : {};
			const memory = system.memory && typeof system.memory === "object" ? system.memory : {};
			const proc = system.process && typeof system.process === "object" ? system.process : {};
			const hw = system.hardware && typeof system.hardware === "object" ? system.hardware : {};
			const hwMem = hw.memory && typeof hw.memory === "object" ? hw.memory : {};
			const hwDisk = hw.disk && typeof hw.disk === "object" ? hw.disk : {};
			const hwNet = hw.network && typeof hw.network === "object" ? hw.network : {};
			const gpu = system.gpu && typeof system.gpu === "object" ? system.gpu : null;
			const net = system.network && typeof system.network === "object" ? system.network : null;
			const disk = system.disk && typeof system.disk === "object" ? system.disk : null;
			const clamp = (value) => Math.max(0, Math.min(100, value));
			const roundPct = (value) => (Number.isFinite(value) ? Math.round(clamp(value)) : null);
			const cpuPct = roundPct(Number(cpu.usagePercent)) ?? 0;
			const memRaw = Number(memory.ratio);
			const memPct = Number.isFinite(memRaw) ? Math.round(clamp(memRaw * 100)) : 0;
			const tempRaw = system.temperatureC;
			const tempC = tempRaw !== null && tempRaw !== undefined && Number.isFinite(Number(tempRaw)) ? Math.round(Number(tempRaw)) : null;
			const roundedTemp = (value) => (value !== null && value !== undefined && Number.isFinite(Number(value)) ? Math.round(Number(value)) : null);
			const gpuTempC = gpu ? roundedTemp(gpu.temperatureC) : null;
			const diskTempC = disk ? roundedTemp(disk.temperatureC) : null;
			const coreTemperatures = Array.isArray(system.coreTemperatures) ? system.coreTemperatures.filter((c) => c && Number.isFinite(Number(c.value))).map((c) => ({ name: String(c.name || ""), value: Math.round(Number(c.value)) })) : [];
			const optNumber = (value) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
			const coreList = Array.isArray(system.coreList)
				? system.coreList
						.filter((c) => c && Number.isFinite(Number(c.n)))
						.slice(0, 64)
						.map((c) => ({
							n: Math.round(Number(c.n)),
							load: optNumber(c.load) === null ? null : Math.round(clamp(optNumber(c.load))),
							temp: optNumber(c.temp) === null ? null : Math.round(optNumber(c.temp)),
							volt: optNumber(c.volt) === null ? null : Math.round(optNumber(c.volt) * 1000) / 1000
						}))
				: [];
			const cpuVoltage = optNumber(system.cpuVoltage) === null ? null : Math.round(optNumber(system.cpuVoltage) * 1000) / 1000;
			const gpuPct = gpu ? roundPct(Number(gpu.usagePercent)) ?? 0 : null;
			const gpuMemUsedBytes = gpu ? Number(gpu.memoryUsedBytes) || 0 : 0;
			const gpuMemTotalBytes = gpu ? Number(gpu.memoryTotalBytes) || 0 : 0;
			const netLinkBits = net ? Number(net.linkBitsPerSec) || 0 : 0;
			const netBytesPerSec = net ? Number(net.bytesPerSec) || 0 : 0;
			const netPct = net ? (netLinkBits > 0 ? Math.round(clamp(((netBytesPerSec * 8) / netLinkBits) * 100)) : 0) : null;
			const memType = String(hwMem.type || "");
			return {
				model: islandCpuModelName(cpu.model),
				cpuPct,
				coreCount: Number(cpu.count) || 0,
				tempC,
				coreMaxC: roundedTemp(system.coreMaxC),
				coreAvgC: roundedTemp(system.coreAvgC),
				coreTemperatures,
				coreList,
				cpuVoltage,
				gpuTempC,
				diskTempC,
				gpuName: gpu ? islandGpuModelName(gpu.name) : "",
				gpuPct,
				gpuIntegrated: Boolean(gpu && gpu.integrated),
				gpuMemUsedBytes,
				gpuMemTotalBytes,
				gpuMemPct: gpuMemTotalBytes > 0 ? Math.round(clamp((gpuMemUsedBytes / gpuMemTotalBytes) * 100)) : 0,
				hasGpu: Boolean(gpu),
				memPct,
				memUsed: Number(memory.usedBytes) || 0,
				memTotal: Number(memory.totalBytes) || 0,
				memType,
				memModuleCount: Number(hwMem.moduleCount) || 0,
				memModuleBytes: Number(hwMem.moduleBytes) || 0,
				memSpeedMhz: Number(hwMem.speedMhz) || 0,
				memConfiguredMhz: Number(hwMem.configuredMhz) || 0,
				memOnboard: /LPDDR/i.test(memType),
				netName: islandNetName(net && net.name ? net.name : hwNet.name || ""),
				netBytesPerSec,
				netLinkBits,
				netPct,
				hasNet: Boolean(net),
				diskName: String((disk && disk.model) || hwDisk.model || ""),
				diskSizeBytes: Number((disk && disk.sizeBytes) || hwDisk.sizeBytes) || 0,
				diskReadBps: disk ? Number(disk.readBytesPerSec) || 0 : 0,
				diskWriteBps: disk ? Number(disk.writeBytesPerSec) || 0 : 0,
				hasDisk: Boolean(disk),
				rss: Number(proc.rssBytes) || 0
			};
		}

		/** 手绘芯片图标: 方块 + 四周引脚 + 中心小方块(概念稿第八张胶囊左侧)。 */
		function IslandChipIcon(props) {
			const size = Number(props && props.size) || 12;
			return h(
				"svg",
				{
					className: "island-chip-icon",
					viewBox: "0 0 16 16",
					width: size,
					height: size,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 1.1,
					strokeLinecap: "round",
					"aria-hidden": "true",
					focusable: "false"
				},
				h("rect", { x: 4.6, y: 4.6, width: 6.8, height: 6.8, rx: 1.3 }),
				h("rect", { x: 6.7, y: 6.7, width: 2.6, height: 2.6, rx: 0.4 }),
				h("path", { d: "M6.3 2v2.6M9.7 2v2.6M6.3 11.4V14M9.7 11.4V14M2 6.3h2.6M2 9.7h2.6M11.4 6.3H14M11.4 9.7H14" })
			);
		}

		/** 性能监控 · 展开面板:默认「灵动岛展开(简版)」5 行纯文字;点「详情」
		 * 切到「缩放」详版——每设备一条用量 / 温度 / 显存进度条(概念稿第八张)。 */
		function IslandPerfCard(props) {
			const { system, t } = props;
			const [detail, setDetail] = useState(false);
			// 每核详情: 点 CPU(简版 CPU 行或详版 CPU 设备头)展开每核占用率 / 温度 / 电压。
			const [coresOpen, setCoresOpen] = useState(false);
			const view = islandPerfView(system);
			if (!view) return null;
			const tempText = (value) => (value === null || value === undefined ? "—°C" : value + "°C");
			const meter = (value, label, extraClass) =>
				h(
					"span",
					{ className: "li2-perf-meter" + (extraClass ? " " + extraClass : "") },
					h(
						"span",
						{ className: "li2-perf-bar", "aria-hidden": "true" },
						h("i", { style: { width: Math.max(0, Math.min(100, Number(value) || 0)) + "%" } })
					),
					h("b", null, label)
				);
			const devHead = (id, name, note, onClick) =>
				h(
					"div",
					{
						className: "li2-perf-dev-head" + (onClick ? " li2-perf-dev-head--click" : ""),
						onClick: onClick || undefined,
						role: onClick ? "button" : undefined,
						tabIndex: onClick ? 0 : undefined,
						"aria-expanded": onClick ? (coresOpen ? "true" : "false") : undefined
					},
					h("b", { className: "li2-perf-dev-id" }, id),
					h("span", { className: "li2-perf-dev-name" }, name),
					note ? h("em", { className: "li2-perf-dev-note" }, note) : null
				);
			const line = (name, value, onClick) =>
				h(
					"div",
					{
						className: "li2-perf-line" + (onClick ? " li2-perf-line--click" : ""),
						onClick: onClick || undefined,
						role: onClick ? "button" : undefined,
						tabIndex: onClick ? 0 : undefined
					},
					h("span", { className: "li2-perf-line-name" }, name),
					h("span", { className: "li2-perf-line-val" }, value)
				);
			const coreRows =
				coresOpen && view.coreList.length
					? h(
							"div",
							{ className: "li2-perf-cores", "aria-label": t("islandPerfCores") },
							view.coreList.map((core) =>
								h(
									"div",
									{ key: "core-" + core.n, className: "li2-perf-core" },
									h("span", { className: "li2-perf-core-id" }, "#" + core.n),
									h(
										"span",
										{ className: "li2-perf-core-bar", "aria-hidden": "true" },
										h("i", { style: { width: (core.load === null ? 0 : core.load) + "%" } })
									),
									h("b", { className: "li2-perf-core-load" }, core.load === null ? "—" : core.load + "%"),
									h("span", { className: "li2-perf-core-temp" }, core.temp === null ? "—°C" : core.temp + "°C"),
									h("span", { className: "li2-perf-core-volt" }, core.volt === null ? "—V" : core.volt.toFixed(3) + "V")
								)
							)
						)
					: null;
			const gpuMemory = islandPerfGb(view.gpuMemUsedBytes) + "/" + islandPerfGb(view.gpuMemTotalBytes, 0);
			const memHeadParts = [
				view.memTotal ? islandPerfGb(view.memTotal, 0) : "",
				view.memType,
				view.memOnboard ? t("islandPerfOnboard") : "",
				view.memModuleCount && view.memModuleBytes ? islandPerfGb(view.memModuleBytes, 0) + "×" + view.memModuleCount : "",
				view.memSpeedMhz && view.memConfiguredMhz ? view.memSpeedMhz + "MHz/" + view.memConfiguredMhz + "MHz" : ""
			].filter(Boolean);
			const diskRatePct = (bytesPerSec) => Math.max(0, Math.min(100, ((Number(bytesPerSec) || 0) / 1073741824) * 100));
			const netText = (view.hasNet ? islandPerfBitRate(view.netBytesPerSec * 8) + "/" + islandPerfBitRate(view.netLinkBits) : "");
			const simple = h(
				"div",
				{ className: "li2-perf-simple" },
				line(view.model, view.cpuPct + "%" + (view.tempC !== null ? " " + tempText(view.tempC) : ""), () => {
					setDetail(true);
					setCoresOpen(true);
				}),
				view.hasGpu ? line(view.gpuName, "3D " + view.gpuPct + "% " + gpuMemory + (view.gpuTempC !== null ? " " + tempText(view.gpuTempC) : "")) : null,
				line(h(Fragment, null, h("em", null, t("islandMemory")), " " + (view.memType || "")), islandPerfGb(view.memUsed) + "/" + islandPerfGb(view.memTotal)),
				view.hasNet ? line(h(Fragment, null, h("em", null, t("islandPerfNetwork")), " " + view.netName), netText) : null,
				view.hasDisk
					? line(
							h(Fragment, null, h("em", null, t("islandPerfDisk")), " " + view.diskName),
							t("islandPerfRead") + " " + islandPerfByteRate(view.diskReadBps) + " " + t("islandPerfWrite") + " " + islandPerfByteRate(view.diskWriteBps) + (view.diskTempC !== null ? " " + tempText(view.diskTempC) : "")
						)
					: null
			);
			const detailed = h(
				"div",
				{ className: "li2-perf-detail" },
				h(
					"div",
					{ className: "li2-perf-dev" },
					devHead(
						"CPU #0",
						view.model,
						(view.coreCount ? view.coreCount + " " + t("islandPerfAvg") + " · " : "") + t("islandPerfCores") + (coresOpen ? " ▴" : " ▾"),
						() => setCoresOpen((value) => !value)
					),
					h(
						"div",
						{ className: "li2-perf-meters" },
						meter(view.cpuPct, view.cpuPct + "%"),
						meter(view.tempC === null ? 0 : view.tempC, tempText(view.tempC), "li2-perf-meter--temp")
					),
					coreRows,
					coresOpen && !view.coreList.length ? h("p", { className: "li2-perf-core-empty" }, t("islandPerfCoresEmpty")) : null
				),
				view.hasGpu
					? h(
							"div",
							{ className: "li2-perf-dev" },
							devHead("GPU #0", view.gpuName, view.gpuIntegrated ? t("islandPerfIGpu") : ""),
							h(
								"div",
								{ className: "li2-perf-meters" },
								meter(view.gpuPct, "3D " + view.gpuPct + "%"),
								meter(view.gpuMemPct, gpuMemory),
								meter(view.gpuTempC === null ? 0 : view.gpuTempC, tempText(view.gpuTempC), "li2-perf-meter--temp")
							)
						)
					: null,
				h(
					"div",
					{ className: "li2-perf-dev" },
					devHead(t("islandMemory"), memHeadParts.join(" "), ""),
					h(
						"div",
						{ className: "li2-perf-meters li2-perf-meters--single" },
						meter(view.memPct, islandPerfMb(view.memUsed) + "/" + islandPerfMb(view.memTotal) + " " + view.memPct + "%")
					)
				),
				view.hasNet
					? h(
							"div",
							{ className: "li2-perf-dev" },
							devHead(t("islandPerfNetwork"), view.netName, ""),
							h(
								"div",
								{ className: "li2-perf-meters li2-perf-meters--single" },
								meter(view.netPct, netText + " " + view.netPct + "%")
							)
						)
					: null,
				view.hasDisk
					? h(
							"div",
							{ className: "li2-perf-dev" },
							devHead(t("islandPerfDisk") + " #0", view.diskName, view.diskSizeBytes ? islandPerfGb(view.diskSizeBytes, 0) : ""),
							h(
								"div",
								{ className: "li2-perf-meters" },
								meter(diskRatePct(view.diskReadBps), t("islandPerfRead") + " " + islandPerfByteRate(view.diskReadBps)),
								meter(diskRatePct(view.diskWriteBps), t("islandPerfWrite") + " " + islandPerfByteRate(view.diskWriteBps)),
								meter(view.diskTempC === null ? 0 : view.diskTempC, tempText(view.diskTempC), "li2-perf-meter--temp")
							)
						)
					: null
			);
			return h(
				"section",
				{ className: "li2-perf", "aria-label": t("islandPerf"), "data-detail": detail ? "true" : "false" },
				h(
					"div",
					{ className: "li2-perf-head" },
					h("span", { className: "li2-perf-title" }, h(IslandChipIcon, { size: 12 }), t("islandPerf")),
					h(
						"button",
						{
							type: "button",
							className: "li2-perf-toggle",
							"aria-pressed": detail ? "true" : "false",
							onClick: () => setDetail((value) => !value)
						},
						detail ? t("islandPerfSimple") : t("islandPerfDetail")
					)
				),
				detail ? detailed : simple
			);
		}

		/* ====================== 灵动岛插件(概念稿 4-7 张) ====================== */

		function islandDayKey(date) {
			const d = date instanceof Date ? date : new Date(date);
			const pad = (n) => String(n).padStart(2, "0");
			return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
		}

		function islandStoreRead(key, fallback) {
			try {
				const raw = JSON.parse(localStorage.getItem(key) || "null");
				return raw && typeof raw === "object" ? raw : fallback;
			} catch (error) {
				return fallback;
			}
		}

		function islandStoreWrite(key, value) {
			try {
				localStorage.setItem(key, JSON.stringify(value));
			} catch (error) {
				/* private mode */
			}
		}

		function islandApi(path, options) {
			return fetch(API + path, { credentials: "same-origin", cache: "no-store", ...(options || {}) });
		}

		function IslandPlugHead(props) {
			return h(
				"div",
				{ className: "li2-plug-head" },
				h("span", { className: "li2-plug-title" }, props.glyph ? props.glyph + " " : "", props.title),
				props.note ? h("span", { className: "li2-plug-note li2-plug-note--right" }, props.note) : null
			);
		}

		/* ---- 番茄时钟 ---- */
		function IslandPomodoroCard(props) {
			const { t, now } = props;
			const KEY = "dsh-liquid-glass.island.pomodoro.v1";
			const today = islandDayKey(now);
			const [state, setState] = useState(() => {
				const raw = islandStoreRead(KEY, null);
				if (raw) {
					const minutes = [15, 25, 45].includes(Number(raw.minutes)) ? Number(raw.minutes) : 25;
					const phase = raw.phase === "break" ? "break" : "work";
					const fallbackMs = (phase === "work" ? minutes : Math.max(1, Math.round(minutes / 5))) * 60000;
					return {
						minutes,
						phase,
						running: raw.running === true && Number(raw.endsAt) > 0,
						endsAt: Number(raw.endsAt) || 0,
						pausedMs: Number.isFinite(Number(raw.pausedMs)) ? Math.max(0, Number(raw.pausedMs)) : fallbackMs,
						day: raw.day || today,
						count: raw.day === today ? Number(raw.count) || 0 : 0
					};
				}
				return { minutes: 25, phase: "work", running: false, endsAt: 0, pausedMs: 25 * 60000, day: today, count: 0 };
			});
			const totalMs = (state.phase === "work" ? state.minutes : Math.max(1, Math.round(state.minutes / 5))) * 60000;
			const remaining = state.running ? Math.max(0, state.endsAt - now) : Math.max(0, state.pausedMs);
			const update = (patch) =>
				setState((prev) => {
					const next = { ...prev, ...patch };
					islandStoreWrite(KEY, next);
					return next;
				});
			useEffect(() => {
				if (!state.running || now < state.endsAt) return;
				if (state.phase === "work") {
					const breakMs = Math.max(1, Math.round(state.minutes / 5)) * 60000;
					update({ phase: "break", running: false, endsAt: 0, pausedMs: breakMs, day: today, count: (state.day === today ? state.count : 0) + 1 });
				} else {
					update({ phase: "work", running: false, endsAt: 0, pausedMs: state.minutes * 60000 });
				}
			}, [now, state.running, state.endsAt, state.phase]);
			const toggle = () => {
				if (state.running) update({ running: false, endsAt: 0, pausedMs: remaining });
				else update({ running: true, endsAt: now + remaining, day: today, count: state.day === today ? state.count : 0 });
			};
			const reset = () => update({ running: false, endsAt: 0, phase: "work", pausedMs: state.minutes * 60000 });
			const changeMinutes = (value) => update({ minutes: value, running: false, endsAt: 0, phase: "work", pausedMs: value * 60000 });
			const pct = totalMs > 0 ? Math.min(1, Math.max(0, 1 - remaining / totalMs)) : 0;
			const mm = String(Math.floor(remaining / 60000)).padStart(2, "0");
			const ss = String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0");
			const count = state.day === today ? state.count : 0;
			return h(
				"section",
				{ className: "li2-plug li2-pomodoro", "aria-label": t("marketPomodoro"), "data-phase": state.phase },
				h(IslandPlugHead, { glyph: "◷", title: t("marketPomodoro"), note: (state.phase === "work" ? t("puFocus") : t("puBreak")) + " · " + t("puTodayTomato") + " " + count }),
				h(
					"div",
					{ className: "li2-pom-body" },
					h(
						"div",
						{ className: "li2-pom-ring", style: { "--pom-progress": Math.round(pct * 100) + "%" }, role: "timer", "aria-label": mm + ":" + ss },
						h("span", null, mm + ":" + ss)
					),
					h(
						"div",
						{ className: "li2-pom-side" },
						h(
							"select",
							{ className: "li2-plug-select", value: String(state.minutes), onChange: (event) => changeMinutes(Number(event.target.value)), "aria-label": t("puMin") },
							[15, 25, 45].map((m) => h("option", { key: m, value: String(m) }, m + " " + t("puMin")))
						),
						h(
							"div",
							{ className: "li2-plug-btns" },
							h("button", { type: "button", className: "li2-plug-btn", "data-primary": "true", onClick: toggle }, state.running ? t("puPause") : t("puStart")),
							h("button", { type: "button", className: "li2-plug-btn", onClick: reset }, t("puReset"))
						)
					)
				)
			);
		}

		/* ---- 音频监控 ---- */
		function islandAudioView(system) {
			const audio = system && system.audio && typeof system.audio === "object" ? system.audio : null;
			if (!audio || !audio.title) return null;
			return {
				title: String(audio.title || ""),
				artist: String(audio.artist || ""),
				app: String(audio.app || ""),
				playing: audio.status === "Playing",
				positionSec: Math.max(0, Number(audio.positionSec) || 0),
				durationSec: Math.max(0, Number(audio.durationSec) || 0)
			};
		}

		function islandAudioClock(sec) {
			const total = Math.max(0, Math.floor(Number(sec) || 0));
			return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
		}

		function IslandAudioCard(props) {
			const { system, t } = props;
			const view = islandAudioView(system);
			if (!view) {
				return h(
					"section",
					{ className: "li2-plug li2-audio", "aria-label": t("marketAudio") },
					h(IslandPlugHead, { glyph: "♪", title: t("marketAudio"), note: t("puNoMedia") })
				);
			}
			const pct = view.durationSec > 0 ? Math.min(100, Math.max(0, (view.positionSec / view.durationSec) * 100)) : 0;
			return h(
				"section",
				{ className: "li2-plug li2-audio", "aria-label": t("marketAudio") },
				h(IslandPlugHead, { glyph: "♪", title: t("marketAudio"), note: view.playing ? t("puAudioPlaying") : t("puAudioPaused") }),
				h("div", { className: "li2-audio-title" }, view.title),
				view.artist ? h("div", { className: "li2-audio-artist" }, view.artist) : null,
				h(
					"div",
					{ className: "li2-audio-progress" },
					h("span", { className: "li2-plug-bar", "aria-hidden": "true" }, h("i", { style: { width: pct + "%" } })),
					h("span", { className: "li2-audio-time" }, islandAudioClock(view.positionSec) + " / " + islandAudioClock(view.durationSec))
				)
			);
		}

		/* ---- 每日签到 ---- */
		const ISLAND_FORTUNE_TIERS = [
			{ min: 90, key: "puFortuneGreat" },
			{ min: 78, key: "puFortuneGood" },
			{ min: 64, key: "puFortuneSmall" },
			{ min: 50, key: "puFortuneMinor" },
			{ min: 0, key: "puFortuneBad" }
		];
		const ISLAND_FORTUNE_ACTS = ["puActCode", "puActSleep", "puActMilkTea", "puActSlack", "puActMeeting", "puActSport", "puActTidy", "puActFeast"];

		function islandDailyFortune(dayKey) {
			let h = 2166136261;
			for (let i = 0; i < dayKey.length; i += 1) {
				h ^= dayKey.charCodeAt(i);
				h = Math.imul(h, 16777619);
			}
			const next = () => {
				h ^= h << 13;
				h ^= h >>> 17;
				h ^= h << 5;
				h |= 0;
				return Math.abs(h);
			};
			const luck = 40 + (next() % 61);
			const tier = ISLAND_FORTUNE_TIERS.find((item) => luck >= item.min) || ISLAND_FORTUNE_TIERS[ISLAND_FORTUNE_TIERS.length - 1];
			const doAct = ISLAND_FORTUNE_ACTS[next() % ISLAND_FORTUNE_ACTS.length];
			let avoidAct = ISLAND_FORTUNE_ACTS[next() % ISLAND_FORTUNE_ACTS.length];
			if (avoidAct === doAct) avoidAct = ISLAND_FORTUNE_ACTS[(ISLAND_FORTUNE_ACTS.indexOf(doAct) + 3) % ISLAND_FORTUNE_ACTS.length];
			return { luck, tier: tier.key, doAct, avoidAct };
		}

		function IslandCheckinCard(props) {
			const { t, now } = props;
			const KEY = "dsh-liquid-glass.island.checkin.v1";
			const today = islandDayKey(now);
			const [store, setStore] = useState(() => {
				const raw = islandStoreRead(KEY, null);
				return { days: Array.isArray(raw && raw.days) ? raw.days.filter((d) => typeof d === "string").slice(-120) : [] };
			});
			const signedToday = store.days.includes(today);
			const fortune = islandDailyFortune(today);
			const daySet = new Set(store.days);
			let streak = 0;
			const cursor = new Date(now);
			if (!daySet.has(today)) cursor.setDate(cursor.getDate() - 1);
			while (daySet.has(islandDayKey(cursor))) {
				streak += 1;
				cursor.setDate(cursor.getDate() - 1);
			}
			const sign = () => {
				if (signedToday) return;
				setStore((prev) => {
					const next = { days: prev.days.concat(today).slice(-120) };
					islandStoreWrite(KEY, next);
					return next;
				});
			};
			return h(
				"section",
				{ className: "li2-plug li2-checkin", "aria-label": t("marketCheckin") },
				h(IslandPlugHead, { glyph: "✓", title: t("marketCheckin"), note: t("puStreak") + " " + streak }),
				h(
					"div",
					{ className: "li2-checkin-body" },
					h("div", { className: "li2-checkin-luck" }, h("b", null, t(fortune.tier)), h("small", null, t("puLuck") + " " + fortune.luck)),
					h(
						"div",
						{ className: "li2-checkin-acts" },
						h("span", null, h("em", null, t("puDo")), " ", t(fortune.doAct)),
						h("span", null, h("em", null, t("puDont")), " ", t(fortune.avoidAct))
					),
					h(
						"div",
						{ className: "li2-plug-foot" },
						h(
							"button",
							{ type: "button", className: "li2-plug-btn", "data-primary": signedToday ? "false" : "true", disabled: signedToday, onClick: sign },
							signedToday ? t("puSigned") : t("puSignIn")
						)
					)
				)
			);
		}

		/* ---- 思维导图 ---- */
		/**
		 * 专属思维导图格式（/mind 提示词约定 ```mindmap 代码块）:
		 *   第一行是根主题（# 标题 或纯文本），之后每个 `- 子项` 一行，
		 *   每 2 个空格多一级缩进。这里把它解析成 { text, children } 树。
		 */
		function islandParseMindmap(raw) {
			const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n").filter((line) => line.trim());
			if (!lines.length) return null;
			const indentOf = (line) => /^[ \t]*/.exec(line)[0].replace(/\t/g, "  ").length;
			const strip = (line) => line.replace(/^\s*(?:[-*+•]\s+|#{1,6}\s+|\d+[.)]\s+)?/, "").replace(/\s+$/, "").trim();
			const root = { text: strip(lines[0]) || "思维导图", children: [] };
			const stack = [{ node: root, indent: -1 }];
			for (let i = 1; i < lines.length; i += 1) {
				const text = strip(lines[i]);
				if (!text) continue;
				const indent = indentOf(lines[i]);
				const node = { text, children: [] };
				while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
				stack[stack.length - 1].node.children.push(node);
				stack.push({ node, indent });
			}
			return root;
		}

		// WPS 风格思维导图: 根主题居中, 一级分支左右均分并各自着色, 子分支逐级展开,
		// 所有连线用三次贝塞尔曲线; 节点尺寸先隐藏测量再按布局绝对定位。
		const ISLAND_MIND_COLORS = ["#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#06B6D4", "#EC4899", "#84CC16"];
		const ISLAND_MIND_ROOT_COLOR = "#4d6bfe";

		function islandMindLayout(tree, sizes) {
			const sizeOf = (key, depth) => {
				const s = sizes && typeof sizes.get === "function" ? sizes.get(key) : null;
				const fallback = { w: depth === 0 ? 150 : depth === 1 ? 118 : 132, h: depth === 0 ? 44 : 30 };
				return s && s.w > 0 && s.h > 0 ? s : fallback;
			};
			const rootSize = sizeOf("r", 0);
			const children = Array.isArray(tree.children) ? tree.children.slice(0, 16) : [];
			// WPS 默认脑图: 一级分支前半在右、后半在左
			const half = Math.ceil(children.length / 2);
			const rightKids = children.slice(0, half);
			const leftKids = children.slice(half);
			const V_GAP = 8;
			const H_GAP = 26;
			const PAD = 6;
			const buildSide = (kids, side, baseIndex) => {
				const records = [];
				let cursor = 0;
				const colWidths = [];
				const place = (node, depth, key, colorIdx, parentKey) => {
					const sz = sizeOf(key, depth);
					if (!colWidths[depth] || sz.w > colWidths[depth]) colWidths[depth] = sz.w;
					const rec = { key: key, node: node, depth: depth, w: sz.w, h: sz.h, colorIdx: colorIdx, parentKey: parentKey, y: 0, children: [] };
					const sub = Array.isArray(node.children) ? node.children.slice(0, 16) : [];
					if (!sub.length) {
						rec.y = cursor;
						cursor += sz.h + V_GAP;
					} else {
						const placed = sub.map((child, i) => place(child, depth + 1, key + "." + i, colorIdx, key));
						rec.children = placed;
						const firstCenter = placed[0].y + placed[0].h / 2;
						const lastCenter = placed[placed.length - 1].y + placed[placed.length - 1].h / 2;
						rec.y = (firstCenter + lastCenter) / 2 - sz.h / 2;
					}
					records.push(rec);
					return rec;
				};
				const top = kids.map((child, i) => place(child, 1, "r." + (baseIndex + i), (baseIndex + i) % ISLAND_MIND_COLORS.length, "r"));
				if (!top.length) return null;
				const firstC = top[0].y + top[0].h / 2;
				const lastC = top[top.length - 1].y + top[top.length - 1].h / 2;
				const sideCenter = top.length === 1 ? firstC : (firstC + lastC) / 2;
				let minY = 0;
				let maxY = 0;
				const maxDepthSeen = 1;
				for (const rec of records) {
					minY = Math.min(minY, rec.y - sideCenter);
					maxY = Math.max(maxY, rec.y + rec.h - sideCenter);
				}
				const maxDepth = records.reduce((m, rec) => Math.max(m, rec.depth), maxDepthSeen);
				const colX = [];
				let acc = H_GAP;
				for (let d = 1; d <= maxDepth; d += 1) {
					colX[d] = acc;
					acc += (colWidths[d] || 0) + H_GAP;
				}
				return { side: side, records: records, sideCenter: sideCenter, minY: minY, maxY: maxY, colX: colX, colWidths: colWidths, maxDepth: maxDepth, width: acc, kids: top };
			};
			const right = buildSide(rightKids, 1, 0);
			const left = buildSide(leftKids, -1, half);
			let halfH = rootSize.h / 2;
			if (right) halfH = Math.max(halfH, -right.minY, right.maxY);
			if (left) halfH = Math.max(halfH, -left.minY, left.maxY);
			const centerY = halfH + PAD;
			const rootX = PAD + (left ? left.width : 0);
			const rootY = centerY - rootSize.h / 2;
			const width = PAD * 2 + (left ? left.width : 0) + rootSize.w + (right ? right.width : 0);
			const height = centerY + halfH + PAD;
			const nodes = [{ key: "r", text: tree.text, depth: 0, color: ISLAND_MIND_ROOT_COLOR, x: rootX, y: rootY, w: rootSize.w, h: rootSize.h }];
			const edges = [];
			const emitSide = (sideData) => {
				if (!sideData) return;
				const dir = sideData.side;
				const placeRec = (rec, parentBox) => {
					const colW = sideData.colWidths[rec.depth] || rec.w;
					const x = dir === 1 ? rootX + rootSize.w + sideData.colX[rec.depth] + (colW - rec.w) / 2 : rootX - sideData.colX[rec.depth] - (colW - rec.w) / 2 - rec.w;
					const y = centerY + (rec.y - sideData.sideCenter);
					const box = { x: x, y: y, w: rec.w, h: rec.h };
					const color = ISLAND_MIND_COLORS[rec.colorIdx % ISLAND_MIND_COLORS.length];
					nodes.push({ key: rec.key, text: rec.node.text, depth: rec.depth, color: color, x: x, y: y, w: rec.w, h: rec.h });
					const startX = dir === 1 ? parentBox.x + parentBox.w : parentBox.x;
					const startY = parentBox.y + parentBox.h / 2;
					const endX = dir === 1 ? x : x + rec.w;
					const endY = y + rec.h / 2;
					const dx = Math.abs(endX - startX);
					const k = Math.max(14, Math.min(dx * 0.55, 48));
					const c1 = dir === 1 ? startX + k : startX - k;
					const c2 = dir === 1 ? endX - k : endX + k;
					edges.push({
						d: "M " + startX.toFixed(1) + " " + startY.toFixed(1) + " C " + c1.toFixed(1) + " " + startY.toFixed(1) + ", " + c2.toFixed(1) + " " + endY.toFixed(1) + ", " + endX.toFixed(1) + " " + endY.toFixed(1),
						color: color,
						width: rec.depth === 1 ? 2.6 : 1.6,
						depth: rec.depth
					});
					for (const child of rec.children || []) placeRec(child, box);
				};
				const rootBox = { x: rootX, y: rootY, w: rootSize.w, h: rootSize.h };
				for (const topRec of sideData.kids) placeRec(topRec, rootBox);
			};
			emitSide(right);
			emitSide(left);
			return { width: Math.ceil(width), height: Math.ceil(height), nodes: nodes, edges: edges };
		}

		function islandMindNodeClass(depth) {
			if (depth === 0) return "li2-mw-node li2-mw-root";
			if (depth === 1) return "li2-mw-node li2-mw-branch";
			if (depth === 2) return "li2-mw-node li2-mw-leaf li2-mw-leaf-2";
			return "li2-mw-node li2-mw-leaf li2-mw-leaf-3";
		}

		function islandMindSignature(tree) {
			try {
				return JSON.stringify(tree);
			} catch (error) {
				return String((tree && tree.text) || "");
			}
		}

		function IslandMindTree(props) {
			const tree = props && props.tree;
			const [layout, setLayout] = useState(null);
			const measureRef = useRef(null);
			const sig = tree ? islandMindSignature(tree) : "";
			useEffect(() => {
				const box = measureRef.current;
				if (!box || !tree) return;
				const sizes = new Map();
				const els = box.querySelectorAll("[data-mind-key]");
				for (let i = 0; i < els.length; i += 1) {
					const el = els[i];
					const rect = el.getBoundingClientRect();
					if (rect.width > 0 && rect.height > 0) {
						sizes.set(el.getAttribute("data-mind-key"), { w: Math.ceil(rect.width) + 2, h: Math.ceil(rect.height) });
					}
				}
				const next = islandMindLayout(tree, sizes);
				setLayout({ sig: sig, width: next.width, height: next.height, nodes: next.nodes, edges: next.edges });
			}, [sig]);
			if (!tree) return null;
			const ready = Boolean(layout && layout.sig === sig);
			if (!ready) {
				const measured = [];
				const collect = (node, depth, key, color) => {
					measured.push(
						h(
							"div",
							{ key: key, className: islandMindNodeClass(depth), "data-mind-key": key, style: { "--mind-color": color } },
							h("span", { className: "li2-mw-text" }, node.text)
						)
					);
					const kids = Array.isArray(node.children) ? node.children : [];
					for (let i = 0; i < kids.length; i += 1) {
						const childColor = depth === 0 ? ISLAND_MIND_COLORS[i % ISLAND_MIND_COLORS.length] : color;
						collect(kids[i], depth + 1, key + "." + i, childColor);
					}
				};
				collect(tree, 0, "r", ISLAND_MIND_ROOT_COLOR);
				return h(
					"div",
					{ className: "li2-mw-tree", "data-ready": "false" },
					h("div", { className: "li2-mw-measure", ref: measureRef, "aria-hidden": "true" }, measured)
				);
			}
			return h(
				"div",
				{ className: "li2-mw-tree", "data-ready": "true" },
				h(
					"div",
					{ className: "li2-mw-scroll" },
					h(
						"div",
						{ className: "li2-mw-canvas", style: { width: layout.width + "px", height: layout.height + "px" } },
						h(
							"svg",
							{
								className: "li2-mw-lines",
								width: layout.width,
								height: layout.height,
								viewBox: "0 0 " + layout.width + " " + layout.height,
								"aria-hidden": "true",
								focusable: "false"
							},
							layout.edges.map((edge, index) =>
								h("path", {
									key: "e" + index,
									d: edge.d,
									fill: "none",
									stroke: edge.color,
									strokeWidth: edge.width,
									strokeLinecap: "round",
									strokeLinejoin: "round",
									opacity: edge.depth === 1 ? "0.92" : "0.78"
								})
							)
						),
						layout.nodes.map((node) =>
							h(
								"div",
								{
									key: node.key,
									className: islandMindNodeClass(node.depth),
									"data-depth": node.depth,
									style: {
										left: node.x + "px",
										top: node.y + "px",
										width: node.w + "px",
										height: node.h + "px",
										"--mind-color": node.color
									}
								},
								h("span", { className: "li2-mw-text" }, node.text)
							)
						)
					)
				)
			);
		}

		function IslandMindmapCard(props) {
			const { row, t } = props;
			if (!row) return null;
			const parsed = row.mindmap && row.mindmap.raw ? islandParseMindmap(row.mindmap.raw) : null;
			if (parsed) {
				return h(
					"section",
					{ className: "li2-plug li2-mindmap", "aria-label": t("marketMindmap"), "data-source": "mindmap" },
					h(IslandPlugHead, { glyph: "❖", title: t("marketMindmap"), note: row.title }),
					h(IslandMindTree, { tree: parsed })
				);
			}
			const tools = Array.isArray(row.recentTools) ? row.recentTools.slice(-5).reverse() : [];
			const branches = [
				{ key: "status", label: islandStatusLabel(t, row), meta: row.turn ? t("islandTurn") + " " + row.turn + (row.step ? " · #" + row.step : "") : "" }
			];
			for (const tool of tools) {
				const step = islandDeckStep(tool, t);
				branches.push({ key: "tool-" + branches.length, label: step.label, meta: step.target || "" });
			}
			if (row.subagentCount) branches.push({ key: "sub", label: t("islandSubagents"), meta: String(row.subagentCount) });
			return h(
				"section",
				{ className: "li2-plug li2-mindmap", "aria-label": t("marketMindmap") },
				h(IslandPlugHead, { glyph: "❖", title: t("marketMindmap") }),
				h("div", { className: "li2-mind-root" }, row.title),
				h(
					"ul",
					{ className: "li2-mind-branches" },
					branches.map((b) => h("li", { key: b.key }, h("span", { className: "li2-mind-node" }, b.label), b.meta ? h("small", null, b.meta) : null))
				)
			);
		}

		/* ---- 系统级通知(会话事件摘要) ---- */
		function IslandNoticeCard(props) {
			const { rows, t } = props;
			const items = [];
			for (const row of rows) {
				const pendingKind = row.pending && row.pending.kind ? row.pending.kind : "";
				if (row.status === "awaiting_approval" || row.status === "awaiting_input" || row.status === "failed" || row.status === "completed" || pendingKind) {
					items.push({ key: row.id, title: row.title, text: islandStatusLabel(t, row), tone: row.status });
				}
			}
			return h(
				"section",
				{ className: "li2-plug li2-notice", "aria-label": t("marketNotify") },
				h(IslandPlugHead, { glyph: "◉", title: t("marketNotify") }),
				items.length
					? h(
							"ul",
							{ className: "li2-notice-list" },
							items.slice(0, 6).map((it) => h("li", { key: it.key, "data-tone": it.tone }, h("b", null, it.text), h("span", null, it.title)))
						)
					: h("p", { className: "li2-plug-empty" }, t("puNoNotice"))
			);
		}

		/* ---- 画板: 岛内只做管理(选择/新建/本地打开/另存为), 绘制在独立窗口 ---- */
		function islandCanvasBounds() {
			try {
				if (typeof window === "undefined") return undefined;
				// 桌面岛页面里的 window 是悬浮窗本身(不是 DSH 窗口); 让宿主自己去找 DSH 窗口尺寸。
				if (window.__islandDesktop) return undefined;
				const w = Number(window.outerWidth) || Number(window.innerWidth) || 0;
				const h = Number(window.outerHeight) || Number(window.innerHeight) || 0;
				if (!(w > 200 && h > 200)) return undefined;
				return { x: Number(window.screenX) || 0, y: Number(window.screenY) || 0, w, h };
			} catch (error) {
				return undefined;
			}
		}

		function IslandCanvasCard(props) {
			const { t } = props;
			const [items, setItems] = useState([]);
			const [msg, setMsg] = useState("");
			const [busy, setBusy] = useState(false);
			const call = (op, payload) =>
				islandApi("/island/tools/canvas", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ ...(payload || {}), op })
				})
					.then((r) => r.json())
					.catch((error) => ({ ok: false, error: String((error && error.message) || error) }));
			const refresh = () =>
				call("list").then((d) => {
					if (d && d.ok && Array.isArray(d.items)) setItems(d.items);
				});
			useEffect(() => {
				refresh();
			}, []);
			const failText = (d) => (d && d.error === "cancelled" ? "" : String((d && d.error) || t("puFailed")));
			const open = (id) => {
				if (busy) return;
				setBusy(true);
				setMsg("");
				call("open", { id: id || undefined, bounds: islandCanvasBounds() })
					.then((d) => {
						setBusy(false);
						if (d && d.ok) refresh();
						else setMsg(failText(d));
					});
			};
			const importLocal = () => {
				if (busy) return;
				setBusy(true);
				setMsg("");
				call("import").then((d) => {
					if (!d || !d.ok) {
						setBusy(false);
						setMsg(failText(d));
						return;
					}
					// 导入成功后直接打开这张画板的编辑窗口
					call("open", { id: d.item && d.item.id, bounds: islandCanvasBounds() }).then((r) => {
						setBusy(false);
						refresh();
						if (!r || !r.ok) setMsg(failText(r));
					});
				});
			};
			const exportOne = (id) => {
				if (busy) return;
				setBusy(true);
				setMsg("");
				call("export", { id }).then((d) => {
					setBusy(false);
					setMsg(d && d.ok ? t("puCanvasExported") + " " + d.path : failText(d));
				});
			};
			const remove = (id) => {
				if (busy) return;
				setBusy(true);
				setMsg("");
				call("delete", { id }).then((d) => {
					setBusy(false);
					refresh();
					if (!d || !d.ok) setMsg(failText(d));
				});
			};
			const fmtTime = (ms) => {
				try {
					return new Date(Number(ms) || Date.now()).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
				} catch (error) {
					return "";
				}
			};
			return h(
				"section",
				{ className: "li2-plug li2-canvas", "aria-label": t("marketCanvas") },
				h(IslandPlugHead, { glyph: "✎", title: t("marketCanvas"), note: msg || (busy ? "…" : "") }),
				h("p", { className: "li2-plug-hint" }, t("puCanvasHint")),
				h(
					"div",
					{ className: "li2-canvas-list" },
					items.length
						? items.slice(0, 8).map((item) =>
								h(
									"div",
									{ key: item.id, className: "li2-canvas-row" },
									h(
										"button",
										{ type: "button", className: "li2-canvas-open", disabled: busy, onClick: () => open(item.id), title: t("puCanvasOpen") },
										h("b", null, item.name),
										h("small", null, item.hasImage ? fmtTime(item.updatedAt) : t("puCanvasBlank"))
									),
									h("button", { type: "button", className: "li2-canvas-mini", disabled: busy, onClick: () => exportOne(item.id), title: t("puCanvasExport") }, "⤓"),
									h("button", { type: "button", className: "li2-canvas-mini", disabled: busy, onClick: () => remove(item.id), title: t("puCanvasDelete") }, "×")
								)
							)
						: h("p", { className: "li2-plug-empty" }, t("puCanvasNone"))
				),
				h(
					"div",
					{ className: "li2-plug-btns" },
					h("button", { type: "button", className: "li2-plug-btn", "data-primary": "true", disabled: busy, onClick: () => open("") }, "＋ " + t("puCanvasNew")),
					h("button", { type: "button", className: "li2-plug-btn", disabled: busy, onClick: importLocal }, t("puCanvasImport"))
				)
			);
		}
		/* ---- 娱乐: 扫雷 / 翻牌记忆 / 成语接龙 ---- */
		const ISLAND_IDIOMS = [
			"一心一意", "意气风发", "发愤图强", "强词夺理", "理直气壮", "壮志凌云", "云开见日", "日新月异", "异想天开", "开门见山",
			"山高水长", "长驱直入", "入木三分", "分秒必争", "争先恐后", "后来居上", "上天入地", "地久天长", "长话短说", "说一不二",
			"二话不说", "说三道四", "四面八方", "方兴未艾", "爱不释手", "手到擒来", "来日方长", "长年累月", "月下老人", "人定胜天",
			"天长地久", "久而久之"
		];

		function islandMineBoard(size, mines) {
			const cells = Array.from({ length: size * size }, () => ({ mine: false, adj: 0, open: false, flag: false }));
			let seed = (Date.now() % 2147483646) + 1;
			const rnd = () => {
				seed = (seed * 48271) % 2147483647;
				return seed / 2147483647;
			};
			let placed = 0;
			while (placed < mines) {
				const i = Math.floor(rnd() * cells.length);
				if (!cells[i].mine) {
					cells[i].mine = true;
					placed += 1;
				}
			}
			for (let i = 0; i < cells.length; i += 1) {
				if (cells[i].mine) continue;
				const x = i % size;
				const y = Math.floor(i / size);
				let adj = 0;
				for (let dy = -1; dy <= 1; dy += 1) {
					for (let dx = -1; dx <= 1; dx += 1) {
						if (!dx && !dy) continue;
						const nx = x + dx;
						const ny = y + dy;
						if (nx >= 0 && ny >= 0 && nx < size && ny < size && cells[ny * size + nx].mine) adj += 1;
					}
				}
				cells[i].adj = adj;
			}
			return cells;
		}

		function islandMineOpen(cells, size, index) {
			const next = cells.map((c) => ({ ...c }));
			const stack = [index];
			while (stack.length) {
				const i = stack.pop();
				const cell = next[i];
				if (!cell || cell.open || cell.flag) continue;
				cell.open = true;
				if (cell.mine || cell.adj > 0) continue;
				const x = i % size;
				const y = Math.floor(i / size);
				for (let dy = -1; dy <= 1; dy += 1) {
					for (let dx = -1; dx <= 1; dx += 1) {
						const nx = x + dx;
						const ny = y + dy;
						if (nx >= 0 && ny >= 0 && nx < size && ny < size) stack.push(ny * size + nx);
					}
				}
			}
			return next;
		}

		function IslandMinesweeper(props) {
			const { t } = props;
			const SIZE = 6;
			const MINES = 6;
			const [board, setBoard] = useState(() => islandMineBoard(SIZE, MINES));
			const [dead, setDead] = useState(false);
			const won = board.every((c) => c.mine || c.open);
			const reset = () => {
				setBoard(islandMineBoard(SIZE, MINES));
				setDead(false);
			};
			const openCell = (index) => {
				if (dead || won) return;
				const cell = board[index];
				if (!cell || cell.open || cell.flag) return;
				if (cell.mine) {
					setDead(true);
					setBoard(board.map((c) => ({ ...c, open: c.open || c.mine })));
					return;
				}
				setBoard(islandMineOpen(board, SIZE, index));
			};
			const toggleFlag = (event, index) => {
				event.preventDefault();
				if (dead || won) return;
				const cell = board[index];
				if (!cell || cell.open) return;
				setBoard(board.map((c, i) => (i === index ? { ...c, flag: !c.flag } : c)));
			};
			return h(
				"div",
				{ className: "li2-mine" },
				h(
					"div",
					{ className: "li2-mine-grid", style: { "--mine-cols": SIZE }, role: "grid", "aria-label": t("puMinesweeper") },
					board.map((cell, index) =>
						h(
							"button",
							{
								key: index,
								type: "button",
								className: "li2-mine-cell",
								"data-open": cell.open ? "true" : "false",
								"data-mine": cell.mine && cell.open ? "true" : "false",
								"data-adj": cell.open && !cell.mine ? cell.adj : undefined,
								onClick: () => openCell(index),
								onContextMenu: (event) => toggleFlag(event, index)
							},
							cell.flag ? "🚩" : cell.open ? (cell.mine ? "💣" : cell.adj || "") : ""
						)
					)
				),
				h(
					"div",
					{ className: "li2-plug-foot" },
					h("span", { className: "li2-plug-note" }, dead ? t("puLose") : won ? t("puWin") : ""),
					h("button", { type: "button", className: "li2-plug-btn", onClick: reset }, t("puRestart"))
				)
			);
		}

		function islandMemoryDeck() {
			const symbols = ["◈", "✦", "✿", "❖", "◆", "☀", "☂", "♞"];
			const deck = symbols.concat(symbols).map((sym, i) => ({ id: i, sym, open: false, done: false }));
			let seed = (Date.now() % 2147483646) + 1;
			const rnd = () => {
				seed = (seed * 48271) % 2147483647;
				return seed / 2147483647;
			};
			for (let i = deck.length - 1; i > 0; i -= 1) {
				const j = Math.floor(rnd() * (i + 1));
				const tmp = deck[i];
				deck[i] = deck[j];
				deck[j] = tmp;
			}
			return deck;
		}

		function IslandMemoryGame(props) {
			const { t } = props;
			const [cards, setCards] = useState(islandMemoryDeck);
			const [pick, setPick] = useState([]);
			const [moves, setMoves] = useState(0);
			const won = cards.length > 0 && cards.every((c) => c.done);
			useEffect(() => {
				if (pick.length !== 2) return undefined;
				const [a, b] = pick;
				const same = cards[a].sym === cards[b].sym;
				const timer = setTimeout(() => {
					setCards((prev) => prev.map((c, i) => (i === a || i === b ? { ...c, open: same ? true : false, done: same ? true : c.done } : c)));
					setPick([]);
					setMoves((m) => m + 1);
				}, 550);
				return () => clearTimeout(timer);
			}, [pick]);
			const click = (index) => {
				if (pick.length >= 2 || won) return;
				const card = cards[index];
				if (card.open || card.done) return;
				setCards((prev) => prev.map((c, i) => (i === index ? { ...c, open: true } : c)));
				setPick((prev) => prev.concat(index));
			};
			return h(
				"div",
				{ className: "li2-memory" },
				h(
					"div",
					{ className: "li2-memory-grid" },
					cards.map((card, index) =>
						h(
							"button",
							{
								key: card.id,
								type: "button",
								className: "li2-memory-card",
								"data-open": card.open || card.done ? "true" : "false",
								"data-done": card.done ? "true" : "false",
								onClick: () => click(index)
							},
							card.open || card.done ? card.sym : "?"
						)
					)
				),
				h(
					"div",
					{ className: "li2-plug-foot" },
					h("span", { className: "li2-plug-note" }, won ? t("puWin") + " · " : "", t("puMoves") + " " + moves),
					h("button", { type: "button", className: "li2-plug-btn", onClick: () => { setCards(islandMemoryDeck()); setPick([]); setMoves(0); } }, t("puRestart"))
				)
			);
		}

		function IslandIdiomGame(props) {
			const { t } = props;
			const [current, setCurrent] = useState("一心一意");
			const [used, setUsed] = useState([]);
			const [input, setInput] = useState("");
			const [msg, setMsg] = useState("");
			const submit = () => {
				const value = input.trim();
				if (!value) return;
				if (value[0] !== current[current.length - 1]) {
					setMsg(t("puIdiomBad"));
					return;
				}
				const nextUsed = used.concat(current, value);
				const reply = ISLAND_IDIOMS.find((item) => item[0] === value[value.length - 1] && !nextUsed.includes(item));
				setUsed(nextUsed);
				setCurrent(reply || value);
				setMsg(reply ? "" : t("puWin"));
				setInput("");
			};
			return h(
				"div",
				{ className: "li2-idiom" },
				h("div", { className: "li2-idiom-current" }, current),
				h(
					"div",
					{ className: "li2-plug-row" },
					h("input", {
						className: "li2-plug-input",
						value: input,
						placeholder: t("puIdiomHint"),
						onChange: (event) => setInput(event.target.value),
						onKeyDown: (event) => {
							if (event.key === "Enter") submit();
						}
					}),
					h("button", { type: "button", className: "li2-plug-btn", onClick: submit }, t("puSend"))
				),
				msg ? h("p", { className: "li2-plug-hint" }, msg) : null,
				h(
					"div",
					{ className: "li2-plug-btns" },
					h("button", { type: "button", className: "li2-plug-btn", onClick: () => { setCurrent("一心一意"); setUsed([]); setInput(""); setMsg(""); } }, t("puRestart"))
				)
			);
		}

		function IslandArcadeCard(props) {
			const { t } = props;
			const [tab, setTab] = useState("mine");
			const tabs = [
				["mine", t("puMinesweeper")],
				["memory", t("puMemory")],
				["idiom", t("puIdiom")]
			];
			return h(
				"section",
				{ className: "li2-plug li2-arcade", "aria-label": t("marketFun") },
				h(IslandPlugHead, { glyph: "♞", title: t("marketFun") }),
				h(
					"div",
					{ className: "li2-arc-tabs" },
					tabs.map((entry) =>
						h("button", { key: entry[0], type: "button", className: "li2-arc-tab", "data-on": tab === entry[0] ? "true" : "false", onClick: () => setTab(entry[0]) }, entry[1])
					)
				),
				tab === "mine" ? h(IslandMinesweeper, { t }) : tab === "memory" ? h(IslandMemoryGame, { t }) : h(IslandIdiomGame, { t })
			);
		}

		/* ---- dsh-see-desktop: 截图 ---- */
		function IslandSeeCard(props) {
			const { t } = props;
			const [state, setState] = useState({ busy: false, path: "", error: "" });
			const shot = () => {
				setState({ busy: true, path: "", error: "" });
				islandApi("/island/tools/screenshot", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
					.then((r) => r.json())
					.then((d) => setState({ busy: false, path: (d && d.path) || "", error: d && d.ok ? "" : String((d && d.error) || t("puFailed")) }))
					.catch((e) => setState({ busy: false, path: "", error: String((e && e.message) || e) }));
			};
			return h(
				"section",
				{ className: "li2-plug li2-see", "aria-label": t("marketSeeDesktop") },
				h(IslandPlugHead, { glyph: "◎", title: t("marketSeeDesktop") }),
				h(
					"div",
					{ className: "li2-plug-btns" },
					h("button", { type: "button", className: "li2-plug-btn", "data-primary": "true", disabled: state.busy, onClick: shot }, state.busy ? "…" : t("puShot"))
				),
				state.path ? h("p", { className: "li2-plug-hint li2-plug-path" }, t("puSeeSaved") + ": " + state.path) : null,
				state.error ? h("p", { className: "li2-plug-hint", "data-warn": "on" }, state.error) : null
			);
		}

		/* ---- 提权至系统: 把灵动岛做成桌面系统级悬浮窗(WPF 置顶,不依赖 DSH 窗口) ---- */
		function IslandElevateCard(props) {
			const { t, desktopSettings } = props;
			const [state, setState] = useState({ loading: true, running: false, busy: false });
			const apply = (d, extra) =>
				setState((prev) => ({
					loading: false,
					busy: false,
					running: d && typeof d.running === "boolean" ? d.running : prev.running,
					...(extra || {})
				}));
			const sync = () => {
				islandApi("/island/tools/desktop-island")
					.then((r) => r.json())
					.then((d) => apply(d))
					.catch(() => setState((prev) => ({ ...prev, loading: false })));
			};
			useEffect(() => {
				sync();
			}, []);
			const toggle = () => {
				setState((prev) => ({ ...prev, busy: true }));
				islandApi("/island/tools/desktop-island", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ on: !state.running, settings: desktopSettings || undefined })
				})
					.then((r) => r.json())
					.then((d) => apply(d))
					.catch(() => setState((prev) => ({ ...prev, busy: false })));
			};
			return h(
				"section",
				{ className: "li2-plug li2-elevate", "aria-label": t("marketElevate"), "data-running": state.running ? "true" : "false" },
				h(IslandPlugHead, { glyph: "⚙", title: t("marketElevate"), note: state.loading ? "…" : state.running ? t("puDesktopRunning") : t("puDesktopStopped") }),
				h("p", { className: "li2-plug-hint" }, t("puElevateHint")),
				h(
					"div",
					{ className: "li2-plug-btns" },
					h(
						"button",
						{ type: "button", className: "li2-plug-btn", "data-primary": state.running ? "false" : "true", disabled: state.busy, onClick: toggle },
						state.running ? t("puDesktopStop") : t("puDesktopStart")
					)
				)
			);
		}

		/* ---- dsh-use-computer: 向当前焦点窗口发送文本 ---- */
		function IslandUseCard(props) {
			const { t } = props;
			const [text, setText] = useState("");
			const [msg, setMsg] = useState("");
			const send = () => {
				const value = text.trim();
				if (!value) return;
				setMsg("…");
				islandApi("/island/tools/sendkeys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: value }) })
					.then((r) => r.json())
					.then((d) => setMsg(d && d.ok ? t("puSent") : String((d && d.error) || t("puFailed"))))
					.catch((e) => setMsg(String((e && e.message) || e)));
			};
			return h(
				"section",
				{ className: "li2-plug li2-use", "aria-label": t("marketUseComputer") },
				h(IslandPlugHead, { glyph: "✥", title: t("marketUseComputer"), note: msg || "" }),
				h("p", { className: "li2-plug-hint" }, t("puUseHint")),
				h(
					"div",
					{ className: "li2-plug-row" },
					h("input", {
						className: "li2-plug-input",
						value: text,
						placeholder: "Hello…",
						onChange: (event) => setText(event.target.value),
						onKeyDown: (event) => {
							if (event.key === "Enter") send();
						}
					}),
					h("button", { type: "button", className: "li2-plug-btn", "data-primary": "true", onClick: send }, t("puSend"))
				)
			);
		}

		/* ---- 插件上传: 导出 / 导入插件配置 ---- */
		function IslandUploadCard(props) {
			const { t, settings, applySettings } = props;
			const [text, setText] = useState("");
			const [msg, setMsg] = useState("");
			const exportConfig = () => {
				const payload = {
					kind: "dsh-island-plugins",
					version: 1,
					islandPlugins: (settings && settings.islandPlugins) || {},
					islandMaterial: settings && settings.islandMaterial,
					islandLayout: settings && settings.islandLayout,
					islandTheme: settings && settings.islandTheme
				};
				const json = JSON.stringify(payload, null, 2);
				setText(json);
				try {
					if (navigator.clipboard && navigator.clipboard.writeText) void navigator.clipboard.writeText(json);
				} catch (error) {
					/* clipboard denied */
				}
				setMsg(t("puCopied"));
			};
			const importConfig = () => {
				try {
					const data = JSON.parse(text);
					const plugins = data && typeof data.islandPlugins === "object" && data.islandPlugins ? data.islandPlugins : null;
					if (!plugins || typeof applySettings !== "function") {
						setMsg(t("puImportBad"));
						return;
					}
					applySettings({ islandPlugins: { ...((settings && settings.islandPlugins) || {}), ...plugins } });
					setMsg(t("puImported"));
				} catch (error) {
					setMsg(t("puImportBad"));
				}
			};
			return h(
				"section",
				{ className: "li2-plug li2-upload", "aria-label": t("marketUpload") },
				h(IslandPlugHead, { glyph: "⇧", title: t("marketUpload"), note: msg }),
				h("textarea", {
					className: "li2-plug-textarea",
					rows: 3,
					value: text,
					placeholder: t("puUploadHint"),
					onChange: (event) => setText(event.target.value)
				}),
				h(
					"div",
					{ className: "li2-plug-btns" },
					h("button", { type: "button", className: "li2-plug-btn", onClick: exportConfig }, t("puExport")),
					h("button", { type: "button", className: "li2-plug-btn", "data-primary": "true", onClick: importConfig }, t("puImport"))
				)
			);
		}

		/** 渲染所有已启用的插件卡片(按固定顺序;未启用的不占位)。 */
		function IslandPluginCards(props) {
			const { t, now, settings, hostState, rows, primary, applySettings } = props;
			const on = (id) => Boolean(settings && settings.islandPlugins && settings.islandPlugins[id] === true);
			const system = hostState ? hostState.system : null;
			const cards = [];
			if (on("pomodoro")) cards.push(h(IslandPomodoroCard, { key: "pomodoro", t, now }));
			if (on("checkin")) cards.push(h(IslandCheckinCard, { key: "checkin", t, now }));
			if (on("notify")) cards.push(h(IslandNoticeCard, { key: "notify", rows, t }));
			if (on("canvas")) cards.push(h(IslandCanvasCard, { key: "canvas", t }));
			if (on("fun")) cards.push(h(IslandArcadeCard, { key: "fun", t }));
			// 音频监控只在收起胶囊呈现(动态音柱); 截图/操控已改为斜杠命令(/see /use); 插件上传是市场底部的开发者工具。
			if (on("elevate")) {
				const dark = typeof document !== "undefined" && document.body && document.body.hasAttribute("data-ds-dark-theme");
				cards.push(
					h(IslandElevateCard, {
						key: "elevate",
						t,
						desktopSettings: { settings, layout: (settings && settings.islandLayout) || {}, theme: islandThemeConfig(settings, dark) }
					})
				);
			}
			// 思维导图(/mind): 放在面板最下方——/mind 触发时走「只显示思维导图」的展开;
			// 手动展开完整面板时它在底部, 要往下滑才能看到。
			const mindRow = (rows || []).reduce((best, row) => {
				if (!row || !row.mindmap || !row.mindmap.raw) return best;
				if (!best || (Number(row.mindmap.at) || 0) > (Number(best.mindmap.at) || 0)) return row;
				return best;
			}, null);
			if (on("mindmap") || mindRow) cards.push(h(IslandMindmapCard, { key: "mindmap", row: mindRow || primary, t }));
			return cards.length ? h("div", { className: "li2-plugs" }, cards) : null;
		}

		function islandFormatDuration(ms) {
			const total = Math.max(0, Math.floor(Number(ms) / 1000));
			const hours = Math.floor(total / 3600);
			const minutes = Math.floor((total % 3600) / 60);
			const seconds = total % 60;
			const pad = (value) => String(value).padStart(2, "0");
			return hours > 0 ? hours + ":" + pad(minutes) + ":" + pad(seconds) : minutes + ":" + pad(seconds);
		}

		function islandFocusConfig(settings) {
			const raw = settings && settings.islandFocus;
			const source = raw && typeof raw === "object" ? raw : {};
			const number = (value, fallback, min, max) => {
				const parsed = typeof value === "number" ? value : Number.parseFloat(value);
				return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
			};
			return {
				enabled: source.enabled !== false,
				idleMinutes: Math.round(number(source.idleMinutes, ISLAND_FOCUS_DEFAULT.idleMinutes, 1, 180)),
				autoRepeatMinutes: Math.round(number(source.autoRepeatMinutes, ISLAND_FOCUS_DEFAULT.autoRepeatMinutes, 0, 10)),
				strict: source.strict === true
			};
		}

		/**
		 * Resolve the island's own material. "auto" follows the background module:
		 * the built-in liquid wallpaper gets a refractive glass capsule, while
		 * Wallpaper Engine / elysia / a custom image gets the island's own frost.
		 * Explicit "liquid"/"frost" pins the look without changing the theme mode.
		 * The returned vars are applied to the island root, so every surface
		 * (compact capsule, expanded skin, panel) samples one coherent material.
		 */
		/**
		 * 自定义背景算法(占位实现): 把用户选的颜色派生成一组极光/流光渐变层。
		 * 用户之后提供的 Python 算法只需替换这里的图层计算; CSS 变量与设置 UI 不变。
		 */
		function islandCustomBackground(hex) {
			const color = /^#[0-9a-f]{6}$/i.test(String(hex || "")) ? String(hex) : "#4c6fff";
			const r = parseInt(color.slice(1, 3), 16);
			const g = parseInt(color.slice(3, 5), 16);
			const b = parseInt(color.slice(5, 7), 16);
			const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
			const light = "#" + toHex(r + (255 - r) * 0.5) + toHex(g + (255 - g) * 0.5) + toHex(b + (255 - b) * 0.5);
			const dark = "#" + toHex(r * 0.4) + toHex(g * 0.4) + toHex(b * 0.55);
			const accent = "#" + toHex(255 - r * 0.35) + toHex(255 - g * 0.35) + toHex(255 - b * 0.25);
			return [
				"radial-gradient(120% 160% at 12% -30%, " + light + "b8, transparent 58%)",
				"radial-gradient(110% 150% at 92% 120%, " + accent + "80, transparent 60%)",
				"radial-gradient(85% 120% at 60% 40%, " + color + "b0, transparent 72%)",
				"linear-gradient(135deg, " + dark + ", " + color + " 55%, " + dark + ")"
			].join(", ");
		}

		/**
		 * 自定义壁纸的等比缩放 + 裁切几何, 移植自 DynamicIsland/settings.py 的
		 * background_rects(): 填充裁切(cover)铺满视口, 完整适应(contain)整图缩进;
		 * anchor 是原图归一化裁切中心, zoom 在等比缩放基础上再放大 (1..4).
		 * 返回源矩形(原图像素)与目标矩形(视口像素); 窗口尺寸变化时可见范围围绕
		 * 同一裁切中心扩大/收缩, 贴边夹取绝不露出图外.
		 */
		function islandWallpaperRects(imgW, imgH, viewW, viewH, fit, anchorX, anchorY, zoom) {
			const iw = Math.max(1, Math.round(Number(imgW) || 1));
			const ih = Math.max(1, Math.round(Number(imgH) || 1));
			const vw = Math.max(1, Number(viewW) || 1);
			const vh = Math.max(1, Number(viewH) || 1);
			const axis = (value, fallback) => {
				const n = Number(value);
				return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
			};
			const u = axis(anchorX, 0.5);
			const v = axis(anchorY, 0.5);
			const zNumber = Number(zoom);
			const z = Number.isFinite(zNumber) ? Math.max(1, Math.min(4, zNumber)) : 1;
			let scale = fit === "contain" ? Math.min(vw / iw, vh / ih) : Math.max(vw / iw, vh / ih);
			scale = Math.max(scale * z, 1e-9);
			const sw = Math.min(iw, vw / scale);
			const sh = Math.min(ih, vh / scale);
			const sx = Math.max(0, Math.min(iw - sw, u * iw - sw / 2));
			const sy = Math.max(0, Math.min(ih - sh, v * ih - sh / 2));
			return {
				sx,
				sy,
				sw,
				sh,
				x: (vw - sw * scale) / 2,
				y: (vh - sh * scale) / 2,
				w: sw * scale,
				h: sh * scale
			};
		}

		/**
		 * 自定义壁纸模式下, 展开态的宽高按壁纸宽高比来定 (消息: 可以根据壁纸的
		 * 宽高来定义展开的宽高): 尽量在 640×666 的桌面窗口安全范围内保持原比例,
		 * 返回 { width, totalHeight, panelHeight } (totalHeight 含 46px 顶栏).
		 */
		function islandWallpaperExpandedSize(background) {
			const iw = Number(background && background.width) || 0;
			const ih = Number(background && background.height) || 0;
			if (!(iw > 0) || !(ih > 0)) return null;
			const aspect = iw / ih;
			const maxW = 640;
			const maxH = 666;
			const minW = 360;
			const minH = 360;
			let width = maxW;
			let total = width / aspect;
			if (total > maxH) {
				total = maxH;
				width = total * aspect;
			}
			if (width < minW) {
				width = minW;
				total = Math.min(maxH, width / aspect);
			}
			if (total < minH) {
				total = minH;
				width = Math.min(maxW, total * aspect);
			}
			width = Math.max(minW, Math.min(maxW, Math.round(width)));
			total = Math.max(minH, Math.min(maxH, Math.round(total)));
			return { width, totalHeight: total, panelHeight: Math.max(220, total - 46) };
		}

		function islandMaterialConfig(settings) {
			const raw = settings && settings.islandMaterial && typeof settings.islandMaterial === "object" ? settings.islandMaterial : {};
			const number = (value, fallback, min, max) => {
				const parsed = typeof value === "number" ? value : Number.parseFloat(value);
				return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
			};
			const requested = ["auto", "liquid", "frost", "glass", "custom"].includes(raw.mode) ? raw.mode : ISLAND_MATERIAL_DEFAULT.mode;
			const moduleId = settings && typeof settings.module === "string" ? settings.module : "glass";
			const mode = requested === "auto" ? (moduleId === "glass" ? "liquid" : "frost") : requested;
			const opacity = number(raw.opacity, ISLAND_MATERIAL_DEFAULT.opacity, 0.2, 0.95);
			const strongOpacity = Math.min(0.97, opacity + 0.1);
			const blur = Math.round(number(raw.blur, ISLAND_MATERIAL_DEFAULT.blur, 0, 64));
			const saturation = number(raw.saturation, ISLAND_MATERIAL_DEFAULT.saturation, 0.6, 2.4);
			const brightness = number(raw.brightness, ISLAND_MATERIAL_DEFAULT.brightness, 0.75, 1.5);
			const highlight = number(raw.highlight, ISLAND_MATERIAL_DEFAULT.highlight, 0, 1);
			const grain = number(raw.grain, ISLAND_MATERIAL_DEFAULT.grain, 0, 0.6);
			const customColor = /^#[0-9a-f]{6}$/i.test(String(raw.customColor || "")) ? String(raw.customColor) : "#4c6fff";
			const customBg = islandCustomBackground(customColor);
			const bgRaw = raw.background && typeof raw.background === "object" ? raw.background : {};
			const bgRev = typeof bgRaw.rev === "string" ? bgRaw.rev.slice(0, 64) : "";
			const background = {
				present: bgRaw.present === true && Boolean(bgRev),
				rev: bgRev,
				name: typeof bgRaw.name === "string" ? bgRaw.name.slice(0, 160) : "",
				width: Math.round(number(bgRaw.width, 0, 0, 20000)),
				height: Math.round(number(bgRaw.height, 0, 0, 20000)),
				kind: bgRaw.kind === "video" ? "video" : "image",
				fit: bgRaw.fit === "contain" ? "contain" : "cover",
				dim: number(bgRaw.dim, 45, 0, 90),
				zoom: number(bgRaw.zoom, 1, 1, 4),
				anchorX: number(bgRaw.anchorX, 0.5, 0, 1),
				anchorY: number(bgRaw.anchorY, 0.5, 0, 1)
			};
			const backgroundActive = mode === "custom" && background.present;
			const expandedSize = backgroundActive ? islandWallpaperExpandedSize(background) : null;
			// Encode the grain into the SVG itself: one static texture, no extra
			// pseudo-element and no runtime canvas. The alpha is the slider value,
			// so 0 really means "no frost".
			const noiseSvg =
				"<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180' color-interpolation-filters='sRGB'>" +
				"<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.86' numOctaves='3' stitchTiles='stitch'/>" +
				"<feColorMatrix type='saturate' values='0'/>" +
				"<feComponentTransfer><feFuncA type='linear' slope='" + grain.toFixed(3) + "' intercept='0'/></feComponentTransfer>" +
				"</filter><rect width='100%' height='100%' filter='url(#n)'/></svg>";
			const vars = {
				"--island-custom-bg": customBg,
				"--island-glass-pct": (opacity * 100).toFixed(1) + "%",
				"--island-glass-strong-pct": (strongOpacity * 100).toFixed(1) + "%",
				"--island-material-blur": blur + "px",
				"--island-material-saturation": saturation.toFixed(2),
				"--island-material-brightness": brightness.toFixed(2),
				"--island-material-highlight": highlight.toFixed(2),
				"--island-material-grain": grain.toFixed(3),
				"--island-hi": "rgba(255,255,255," + (0.16 + highlight * 0.42).toFixed(3) + ")",
				"--island-hi-soft": "rgba(255,255,255," + (0.03 + highlight * 0.13).toFixed(3) + ")",
				"--island-noise": "url(\"data:image/svg+xml," + encodeURIComponent(noiseSvg) + "\")"
			};
			if (expandedSize) {
				vars["--island-expanded-w"] = expandedSize.width + "px";
				vars["--island-panel-max-h"] = expandedSize.panelHeight + "px";
			}
			return {
				mode,
				requestedMode: requested,
				opacity,
				strongOpacity,
				blur,
				saturation,
				brightness,
				highlight,
				grain,
				customColor,
				background,
				backgroundActive,
				expandedSize,
				vars
			};
		}

		function islandBackgroundDefaults() {
			return { present: false, rev: "", name: "", width: 0, height: 0, kind: "image", fit: "cover", dim: 45, zoom: 1, anchorX: 0.5, anchorY: 0.5 };
		}

		function islandBackgroundIsVideo(background) {
			return Boolean(background && background.kind === "video");
		}

		function islandBackgroundImageUrl(background) {
			const rev = background && background.rev ? String(background.rev) : "";
			return API + "/island/background/image?v=" + encodeURIComponent(rev);
		}

		/** 「调整保留区域…」可视化选择器: 拖动移动裁切中心 / 滚轮缩放, 实线收起 / 虚线展开. */
		function IslandBackgroundCropDialog({ t, background, onApply, onClose }) {
			const bg = { ...islandBackgroundDefaults(), ...(background || {}) };
			const [anchorX, setAnchorX] = useState(Number.isFinite(Number(bg.anchorX)) ? Number(bg.anchorX) : 0.5);
			const [anchorY, setAnchorY] = useState(Number.isFinite(Number(bg.anchorY)) ? Number(bg.anchorY) : 0.5);
			const [zoom, setZoom] = useState(Number.isFinite(Number(bg.zoom)) ? Math.max(1, Math.min(4, Number(bg.zoom))) : 1);
			const dragRef = useRef(null);
			const imageRef = useRef(null);
			useEffect(() => {
				const onKey = (event) => {
					if (event && event.key === "Escape") onClose();
				};
				if (typeof window !== "undefined") window.addEventListener("keydown", onKey);
				return () => {
					if (typeof window !== "undefined") window.removeEventListener("keydown", onKey);
				};
			}, []);
			const expanded = islandWallpaperExpandedSize(bg) || { width: 640, totalHeight: 666, panelHeight: 620 };
			const collapsedView = { w: 360, h: 38 };
			const expandedView = { w: expanded.width, h: expanded.totalHeight };
			const iw = Math.max(1, Number(bg.width) || 1);
			const ih = Math.max(1, Number(bg.height) || 1);
			const frameStyle = (view) => {
				const rect = islandWallpaperRects(iw, ih, view.w, view.h, bg.fit, anchorX, anchorY, zoom);
				return {
					left: (rect.sx / iw) * 100 + "%",
					top: (rect.sy / ih) * 100 + "%",
					width: (rect.sw / iw) * 100 + "%",
					height: (rect.sh / ih) * 100 + "%"
				};
			};
			const onPointerDown = (event) => {
				if (event.button !== undefined && event.button !== 0) return;
				const el = imageRef.current;
				const rect = el ? el.getBoundingClientRect() : null;
				if (!rect || rect.width <= 0 || rect.height <= 0) return;
				dragRef.current = { x: event.clientX, y: event.clientY, ax: anchorX, ay: anchorY, w: rect.width, h: rect.height };
				try {
					if (event.currentTarget && event.currentTarget.setPointerCapture) event.currentTarget.setPointerCapture(event.pointerId);
				} catch (error) {
					/* pointer capture optional */
				}
				if (event.preventDefault) event.preventDefault();
			};
			const onPointerMove = (event) => {
				const drag = dragRef.current;
				if (!drag) return;
				const nextX = Math.max(0, Math.min(1, drag.ax + (event.clientX - drag.x) / drag.w));
				const nextY = Math.max(0, Math.min(1, drag.ay + (event.clientY - drag.y) / drag.h));
				setAnchorX(nextX);
				setAnchorY(nextY);
			};
			const endDrag = () => {
				dragRef.current = null;
			};
			const onWheel = (event) => {
				if (event.preventDefault) event.preventDefault();
				const steps = Math.max(-4, Math.min(4, -Number(event.deltaY || 0) / 100));
				if (!steps) return;
				setZoom((value) => Math.max(1, Math.min(4, value * Math.pow(1.12, steps))));
			};
			return h(
				"div",
				{
					className: "lg-island-bg-modal",
					role: "presentation",
					onMouseDown: (event) => {
						if (event.target === event.currentTarget) onClose();
					}
				},
				h(
					"div",
					{ className: "lg-island-bg-dialog", role: "dialog", "aria-modal": "true", "aria-label": t("islandBgCropTitle") },
					h(
						"div",
						{ className: "lg-island-bg-dialog-head" },
						h("strong", null, t("islandBgCropTitle")),
						h("button", { type: "button", className: "lg-button", onClick: onClose, "aria-label": t("islandBgCropCancel") }, "×")
					),
					h(
						"div",
						{ className: "lg-island-bg-crop-stage" },
						h(
							"div",
							{
								className: "lg-island-bg-crop-image",
								ref: imageRef,
								onPointerDown,
								onPointerMove,
								onPointerUp: endDrag,
								onPointerCancel: endDrag,
								onWheel
							},
							islandBackgroundIsVideo(bg)
								? h("video", {
										src: islandBackgroundImageUrl(bg),
										muted: true,
										loop: true,
										autoPlay: true,
										playsInline: true,
										preload: "metadata"
									})
								: h("img", { src: islandBackgroundImageUrl(bg), alt: "", draggable: false }),
							h("span", { className: "lg-island-bg-frame lg-island-bg-frame--collapsed", style: frameStyle(collapsedView) }),
							h("span", { className: "lg-island-bg-frame lg-island-bg-frame--expanded", style: frameStyle(expandedView) }),
							h("span", { className: "lg-island-bg-zoom-badge" }, "×" + zoom.toFixed(2))
						)
					),
					h("p", { className: "lg-island-bg-dialog-help" }, t("islandBgCropHelp")),
					h(
						"div",
						{ className: "lg-island-bg-dialog-actions" },
						h(
							"button",
							{
								type: "button",
								className: "lg-button",
								onClick: () => {
									setAnchorX(0.5);
									setAnchorY(0.5);
									setZoom(1);
								}
							},
							t("islandBgCropReset")
						),
						h("span", { className: "lg-island-bg-actions-gap" }),
						h("button", { type: "button", className: "lg-button", onClick: onClose }, t("islandBgCropCancel")),
						h(
							"button",
							{
								type: "button",
								className: "lg-button lg-button--primary",
								onClick: () => onApply({ anchorX, anchorY, zoom })
							},
							t("islandBgCropApply")
						)
					)
				)
			);
		}

		/** 设置页「自定义壁纸」控件组: 上传 / 清除 / 缩放方式 / 压暗 / 裁切缩放 / 保留区域. */
		function IslandWallpaperControls({ t, material, updateMaterial }) {
			const background = { ...islandBackgroundDefaults(), ...((material && material.background) || {}) };
			const fileRef = useRef(null);
			const [busy, setBusy] = useState(false);
			const [error, setError] = useState("");
			const [cropOpen, setCropOpen] = useState(false);
			const patchBackground = (patch) => updateMaterial({ background: { ...background, ...patch } });
			const pickFile = () => {
				if (!fileRef.current) return;
				fileRef.current.value = "";
				fileRef.current.click();
			};
			const handleFile = (event) => {
				const file = event.target.files && event.target.files[0];
				if (!file) return;
				const type = String(file.type || "");
				const isVideo = /^video\/(mp4|webm)$/i.test(type);
				const isImage = /^image\/(png|jpeg|jpg|webp|gif|bmp)$/i.test(type);
				if (!isVideo && !isImage) {
					setError(t("islandBgInvalid"));
					return;
				}
				if (file.size > 40 * 1024 * 1024) {
					setError(t("islandBgTooLarge"));
					return;
				}
				setBusy(true);
				setError("");
				const reader = new FileReader();
				reader.onerror = () => {
					setBusy(false);
					setError(t("islandBgInvalid"));
				};
				reader.onload = () => {
					const dataUrl = String(reader.result || "");
					const finish = (width, height) => {
						fetch(API + "/island/tools/background", {
							method: "POST",
							headers: { "content-type": "application/json" },
							body: JSON.stringify({ op: "set", dataUrl, name: file.name || "wallpaper", width, height, kind: isVideo ? "video" : "image" })
						})
							.then((res) => res.json())
							.then((data) => {
								if (!data || data.ok !== true) throw new Error((data && data.error) || "upload failed");
								updateMaterial({
									mode: "custom",
									background: {
										...background,
										present: true,
										rev: String(data.rev || ""),
										name: String(data.name || file.name || ""),
										width: Number(data.width) || width,
										height: Number(data.height) || height,
										kind: data.kind === "video" || isVideo ? "video" : "image"
									}
								});
							})
							.catch((err) => setError(String((err && err.message) || err)))
							.then(() => setBusy(false), () => setBusy(false));
					};
					if (isVideo) {
						const probe = document.createElement("video");
						probe.preload = "metadata";
						probe.muted = true;
						probe.onloadedmetadata = () => finish(probe.videoWidth || 0, probe.videoHeight || 0);
						probe.onerror = () => {
							setBusy(false);
							setError(t("islandBgInvalid"));
						};
						probe.src = dataUrl;
						return;
					}
					const probe = new Image();
					probe.onload = () => finish(probe.naturalWidth || probe.width || 0, probe.naturalHeight || probe.height || 0);
					probe.onerror = () => {
						setBusy(false);
						setError(t("islandBgInvalid"));
					};
					probe.src = dataUrl;
				};
				reader.readAsDataURL(file);
			};
			const clear = () => {
				setBusy(true);
				setError("");
				fetch(API + "/island/tools/background", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ op: "clear" })
				})
					.catch(() => null)
					.then(() => {
						patchBackground({ present: false, rev: "", name: "", width: 0, height: 0 });
						setBusy(false);
					});
			};
			const rows = [
				h(
					Row,
					{ key: "pick", label: t("islandBgImage"), hint: t("islandBgImageHint") },
					h(
						"div",
						{ className: "lg-island-bg-actions" },
						h("input", {
							type: "file",
							accept: "image/png,image/jpeg,image/webp,image/gif,image/bmp,video/mp4,video/webm",
							ref: fileRef,
							style: { display: "none" },
							onChange: handleFile
						}),
						h(
							"button",
							{ type: "button", className: "lg-button", disabled: busy, onClick: pickFile },
							busy ? t("islandBgUploading") : background.present ? t("islandBgReplace") : t("islandBgChoose")
						),
						background.present
							? h("button", { type: "button", className: "lg-button", disabled: busy, onClick: clear }, t("islandBgClear"))
							: null
					)
				)
			];
			if (background.present) {
				rows.push(
					h(
						"p",
						{ key: "meta", className: "lg-group-hint lg-island-bg-meta" },
						(background.name || "image") + (background.width && background.height ? " · " + background.width + "×" + background.height : "") + (islandBackgroundIsVideo(background) ? " · " + t("islandBgVideo") : "")
					)
				);
				rows.push(
					h(
						Row,
						{ key: "fit", label: t("islandBgFit"), hint: t("islandBgFitHint") },
						h(
							"select",
							{
								className: "lg-select",
								value: background.fit,
								onChange: (event) => patchBackground({ fit: event.target.value === "contain" ? "contain" : "cover" })
							},
							h("option", { value: "cover" }, t("islandBgFitCover")),
							h("option", { value: "contain" }, t("islandBgFitContain"))
						)
					)
				);
				rows.push(
					h(Slider, {
						key: "dim",
						label: t("islandBgDim"),
						value: background.dim,
						min: 0,
						max: 90,
						step: 1,
						display: Math.round(background.dim) + "%",
						onChange: (next) => patchBackground({ dim: next })
					})
				);
				rows.push(
					h(Slider, {
						key: "zoom",
						label: t("islandBgZoom"),
						value: background.zoom,
						min: 1,
						max: 4,
						step: 0.05,
						display: Math.round(background.zoom * 100) + "%",
						onChange: (next) => patchBackground({ zoom: next })
					})
				);
				rows.push(
					h(
						Row,
						{ key: "crop", label: t("islandBgCrop"), hint: t("islandBgCropHint") },
						h("button", { type: "button", className: "lg-button", onClick: () => setCropOpen(true) }, t("islandBgCropOpen"))
					)
				);
			}
			if (error) rows.push(h("p", { key: "error", className: "lg-group-hint lg-island-bg-error" }, error));
			if (cropOpen && background.present) {
				rows.push(
					h(IslandBackgroundCropDialog, {
						key: "crop-dialog",
						t,
						background,
						onClose: () => setCropOpen(false),
						onApply: (patch) => {
							patchBackground(patch);
							setCropOpen(false);
						}
					})
				);
			}
			return h(Fragment, null, ...rows);
		}

		/**
		 * Island geometry settings. Position anchors the capsule to a screen
		 * corner or the centre; size scales the whole overlay (pill, panel and
		 * deck) as a visual transform, never a reflow; animation "reduced"
		 * snaps instead of easing and "off" removes every transition. Invalid
		 * values fall back to the concept-default: centred, 100%, full motion.
		 */
		function islandLayoutConfig(settings) {
			const raw = settings && settings.islandLayout && typeof settings.islandLayout === "object" ? settings.islandLayout : {};
			const number = (value, fallback, min, max) => {
				const parsed = typeof value === "number" ? value : Number.parseFloat(value);
				return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
			};
			return {
				position: ["center", "left", "right"].includes(raw.position) ? raw.position : "center",
				size: Math.round(number(raw.size, 1, 0.85, 1.25) * 100) / 100,
				animation: ["full", "reduced", "off"].includes(raw.animation) ? raw.animation : "full"
			};
		}

		/**
		 * Island surface polarity. "auto" follows the DSH app theme (the body's
		 * data-ds-dark-theme marker); "light" / "dark" pin the plate and ink
		 * regardless of the app theme.
		 */
		function islandThemeConfig(settings, dsDark) {
			const raw = settings && typeof settings.islandTheme === "string" ? settings.islandTheme : "auto";
			if (raw === "light" || raw === "dark") return raw;
			return dsDark ? "dark" : "light";
		}

		/** Observe DSH's own light/dark marker so a theme flip repaints the island
		 * without a reload (the same attribute the settings page watches). */
		function useDsDarkTheme() {
			const read = () => {
				try {
					return Boolean(typeof document !== "undefined" && document.body && document.body.hasAttribute("data-ds-dark-theme"));
				} catch (error) {
					return false;
				}
			};
			const [dark, setDark] = useState(read);
			useEffect(() => {
				const node = typeof document !== "undefined" ? document.body : null;
				if (!node) return undefined;
				const sync = () => setDark(node.hasAttribute("data-ds-dark-theme"));
				sync();
				const observer = typeof MutationObserver === "function" ? new MutationObserver(sync) : null;
				if (observer) observer.observe(node, { attributes: true, attributeFilter: ["data-ds-dark-theme"] });
				return () => {
					if (observer) observer.disconnect();
				};
			}, []);
			return dark;
		}

		/**
		 * dsh-claude-style「标题进入顶栏」适配: 皮肤把会话标题簇(左)和视图标签(右)
		 * 都抬进 fixed 顶栏带,窗口正中不再空着。量出两者之间的空白带,岛的胶囊
		 * 留在原 top,横向挪进空白带并按空白宽度收紧 —— 不压标题、不压标签、
		 * 也不下移到正文上。皮肤不在场(或没有顶栏带/标签)时返回 null。
		 */
		function islandClaudeBandFit() {
			try {
				const doc = typeof document !== "undefined" ? document : null;
				if (!doc || !doc.body || !doc.documentElement) return null;
				if (doc.documentElement.dataset.lgClaudeStyle !== "on") return null;
				if (!doc.body.hasAttribute("data-dsh-claude-style")) return null;
				// 标题簇(到 ✳ Claude 为止): 不限 band 容器,兼容皮肤把控件放到 inline 位置的变体。
				let titleRight = -Infinity;
				const titles = doc.body.querySelectorAll("[data-dsh-header-title], [data-dsh-header-more], [data-dsh-header-trail]");
				for (const el of titles) {
					const rect = el.getBoundingClientRect();
					if (rect.width > 0 && rect.height > 0 && rect.top < 200) titleRight = Math.max(titleRight, rect.right);
				}
				// 视图标签(对话 / 轨迹 / …): 皮肤默认只留布局、opacity: 0,鼠标移到顶栏才淡入
				// (--dsh-header-controls-opacity),所以 rect 永远量得到;这里不检查可见性。
				let tabsLeft = Infinity;
				const tabs = doc.body.querySelectorAll("[data-dsh-view-tabs]");
				for (const el of tabs) {
					const rect = el.getBoundingClientRect();
					if (rect.width > 0 && rect.height > 0 && rect.top < 200) tabsLeft = Math.min(tabsLeft, rect.left);
				}
				if (!Number.isFinite(titleRight) || !Number.isFinite(tabsLeft)) return null;
				const left = titleRight + 10;
				const right = tabsLeft - 10;
				const width = right - left;
				if (width < 140) return null;
				return {
					left: Math.round(left),
					right: Math.round(right),
					center: Math.round((left + right) / 2),
					maxWidth: Math.round(Math.min(width, 560))
				};
			} catch (error) {
				return null;
			}
		}

		/** 把空白带结果写到岛根节点: data-claude-fit + 四个 CSS 变量。 */
		function applyClaudeBandFit(root) {
			if (!root || typeof root.removeAttribute !== "function") return;
			const fit = islandClaudeBandFit();
			if (!fit) {
				root.removeAttribute("data-claude-fit");
				root.style.removeProperty("--island-band-left");
				root.style.removeProperty("--island-band-start");
				root.style.removeProperty("--island-band-end");
				root.style.removeProperty("--island-compact-max");
				return;
			}
			root.setAttribute("data-claude-fit", "true");
			root.style.setProperty("--island-band-left", fit.center + "px");
			root.style.setProperty("--island-band-start", fit.left + "px");
			root.style.setProperty("--island-band-end", fit.right + "px");
			root.style.setProperty("--island-compact-max", fit.maxWidth + "px");
		}

		function islandFocusLoad() {
			// React StrictMode may invoke a state initializer twice. Cache the first
			// result so the second invocation cannot observe the session marker we
			// just wrote and mistake a cold start for a refresh.
			if (islandFocusInitial) return islandFocusInitial;
			let cold = true;
			try {
				cold = sessionStorage.getItem(ISLAND_FOCUS_SESSION_KEY) === null;
				sessionStorage.setItem(ISLAND_FOCUS_SESSION_KEY, "1");
			} catch (error) {
				cold = true;
			}
			const now = Date.now();
			if (cold) {
				islandFocusInitial = { accumulatedMs: 0, roundStartedAt: now, reminders: 0, reminderAt: 0, autoRepeatAt: 0, roundThresholdMs: 0 };
				return islandFocusInitial;
			}
			try {
				const raw = JSON.parse(localStorage.getItem(ISLAND_FOCUS_STORAGE_KEY) || "null");
				if (raw && typeof raw === "object") {
					const finite = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
					islandFocusInitial = {
						accumulatedMs: finite(raw.accumulatedMs),
						roundStartedAt: finite(raw.roundStartedAt) || now,
						reminders: Math.floor(finite(raw.reminders)),
						reminderAt: finite(raw.reminderAt),
						autoRepeatAt: finite(raw.autoRepeatAt),
						roundThresholdMs: finite(raw.roundThresholdMs)
					};
					return islandFocusInitial;
				}
			} catch (error) {
				// Corrupt focus state is disposable.
			}
			islandFocusInitial = { accumulatedMs: 0, roundStartedAt: now, reminders: 0, reminderAt: 0, autoRepeatAt: 0, roundThresholdMs: 0 };
			return islandFocusInitial;
		}

		function islandFocusSave(state) {
			try {
				localStorage.setItem(
					ISLAND_FOCUS_STORAGE_KEY,
					JSON.stringify({
						accumulatedMs: Math.max(0, Math.floor(state.accumulatedMs)),
						roundStartedAt: state.roundStartedAt,
						reminders: state.reminders,
						reminderAt: state.reminderAt,
						autoRepeatAt: state.autoRepeatAt,
						roundThresholdMs: Math.max(0, Math.floor(Number(state.roundThresholdMs) || 0))
					})
				);
			} catch (error) {
				// Storage can be unavailable; the timer still works for this page.
			}
		}

		function islandPageActive() {
			try {
				return document.visibilityState === "visible" && document.hasFocus();
			} catch (error) {
				return document.visibilityState === "visible";
			}
		}

		function useIslandFocus(settings) {
			const [state, setState] = useState(islandFocusLoad);
			const stateRef = useRef(state);
			stateRef.current = state;
			const settingsRef = useRef(settings);
			settingsRef.current = settings;
			const savedRef = useRef(0);

			useEffect(() => {
				let last = Date.now();
				const timer = setInterval(() => {
					const now = Date.now();
					const delta = Math.min(2000, Math.max(0, now - last));
					last = now;
					const config = islandFocusConfig(settingsRef.current);
					setState((previous) => {
						if (!config.enabled) return previous;
						const threshold = previous.roundThresholdMs > 0 ? previous.roundThresholdMs : config.idleMinutes * 60000;
						const next = { ...previous };
						if (islandPageActive()) next.accumulatedMs = previous.accumulatedMs + delta;
						if (next.reminderAt) {
							if (!config.strict && config.autoRepeatMinutes > 0 && next.autoRepeatAt > 0 && now >= next.autoRepeatAt) {
								next.accumulatedMs = 0;
								next.roundStartedAt = now;
								next.reminderAt = now;
								next.autoRepeatAt = now + config.autoRepeatMinutes * 60000;
								next.reminders = previous.reminders + 1;
							}
						} else if (next.accumulatedMs >= threshold) {
							next.reminderAt = now;
							next.autoRepeatAt = config.autoRepeatMinutes > 0 ? now + config.autoRepeatMinutes * 60000 : 0;
							next.reminders = previous.reminders + 1;
						}
						return next;
					});
				}, 1000);

				const persist = () => islandFocusSave(stateRef.current);
				const onHide = () => {
					persist();
					last = Date.now();
				};
				document.addEventListener("visibilitychange", onHide);
				window.addEventListener("focus", onHide);
				window.addEventListener("blur", onHide);
				window.addEventListener("beforeunload", persist);
				return () => {
					clearInterval(timer);
					persist();
					document.removeEventListener("visibilitychange", onHide);
					window.removeEventListener("focus", onHide);
					window.removeEventListener("blur", onHide);
					window.removeEventListener("beforeunload", persist);
				};
			}, []);

			useEffect(() => {
				const now = Date.now();
				if (now - savedRef.current < 5000) return;
				savedRef.current = now;
				islandFocusSave(state);
			}, [state]);

			const restart = useCallback(() => {
				setState((previous) => ({ ...previous, accumulatedMs: 0, roundStartedAt: Date.now(), reminderAt: 0, autoRepeatAt: 0, roundThresholdMs: 0 }));
			}, []);
			const continueRound = useCallback(() => {
				setState((previous) => ({ ...previous, accumulatedMs: 0, roundStartedAt: Date.now(), reminderAt: 0, autoRepeatAt: 0, roundThresholdMs: 0 }));
			}, []);
			const skipRound = useCallback((strict) => {
				const at = Date.now();
				setState((previous) => ({
					...previous,
					accumulatedMs: 0,
					roundStartedAt: at,
					reminderAt: 0,
					autoRepeatAt: 0,
					// Strict skip always buys five more minutes, even when the configured
					// passive-stay period itself is shorter than five minutes.
					roundThresholdMs: strict ? 5 * 60000 : 0
				}));
			}, []);
			const config = islandFocusConfig(settings);
			const thresholdMs = state.roundThresholdMs > 0 ? state.roundThresholdMs : config.idleMinutes * 60000;
			const accumulatedMs = Math.min(thresholdMs, Math.max(0, state.accumulatedMs));
			return {
				...state,
				config,
				thresholdMs,
				accumulatedMs,
				remainingMs: Math.max(0, thresholdMs - accumulatedMs),
				ratio: thresholdMs > 0 ? accumulatedMs / thresholdMs : 0,
				// A disabled focus timer must not keep the island expanded. The
				// reminder progress is preserved in storage and resumes when the
				// user enables the timer again.
				reminding: Boolean(config.enabled && state.reminderAt > 0),
				strict: Boolean(config.enabled && config.strict && state.reminderAt > 0),
				active: islandPageActive(),
				actions: { restart, continueRound, skipRound }
			};
		}

		function createIslandHostClient() {
			let snapshot = { phase: "idle", state: null, receivedAt: 0, error: "", attempts: 0 };
			const listeners = new Set();
			let running = false;
			let stopped = false;
			let controller = null;
			let retryTimer = null;
			// Performance Monitor plugin demand: appends perf=1 to every state
			// poll so the host keeps its hardware sampler alive while enabled.
			let perfDemand = false;

			function emit(patch) {
				snapshot = { ...snapshot, ...patch };
				for (const listener of Array.from(listeners)) {
					try {
						listener();
					} catch (error) {
						// A projection listener must never break the poller.
					}
				}
			}

			function ackJump(id) {
				const token = snapshot.state && snapshot.state.token;
				if (!token || !id) return;
				fetch(API + "/island/jump/ack", {
					method: "POST",
					credentials: "same-origin",
					cache: "no-store",
					headers: { "content-type": "application/json", "x-island-token": token },
					body: JSON.stringify({ id })
				}).catch(() => {});
			}

			async function loop() {
				if (!running || stopped) return;
				const startedAt = Date.now();
				const myController = typeof AbortController === "function" ? new AbortController() : null;
				controller = myController;
				let timeout = null;
				if (myController) timeout = setTimeout(() => myController.abort(), 20000);
				try {
					const since = snapshot.state && snapshot.state.rev ? snapshot.state.rev : 0;
					const response = await fetch(API + "/island/state?wait=1&since=" + encodeURIComponent(String(since)) + (perfDemand ? "&perf=1" : ""), {
						credentials: "same-origin",
						cache: "no-store",
						headers: { Accept: "application/json" },
						signal: myController ? myController.signal : undefined
					});
					if (!response.ok) throw new Error("HTTP " + response.status);
					const state = await response.json();
					if (!state || !Array.isArray(state.sessions)) throw new Error("invalid island state");
					emit({ phase: "live", state, receivedAt: Date.now(), error: "", attempts: 0 });
					if (state.jump && state.jump.id) ackJump(state.jump.id);
				} catch (error) {
					if (!running || stopped) return;
					const attempts = snapshot.attempts + 1;
					emit({
						phase: snapshot.state ? "stale" : "error",
						error: String((error && error.message) || error || "offline"),
						attempts
					});
				} finally {
					if (timeout) clearTimeout(timeout);
					if (controller === myController) controller = null;
				}
				if (!running || stopped) return;
				const elapsed = Date.now() - startedAt;
				const delay =
					snapshot.phase === "live"
						? Math.max(120, 700 - elapsed)
						: Math.min(15000, 1000 * Math.pow(2, Math.min(snapshot.attempts, 4)));
				retryTimer = setTimeout(() => {
					retryTimer = null;
					void loop();
				}, delay);
			}

			return {
				snapshot() {
					return snapshot;
				},
				subscribe(listener) {
					listeners.add(listener);
					return () => listeners.delete(listener);
				},
				start() {
					if (running && !stopped) return;
					running = true;
					stopped = false;
					void loop();
				},
				stop() {
					stopped = true;
					running = false;
					if (retryTimer) clearTimeout(retryTimer);
					retryTimer = null;
					if (controller) controller.abort();
					controller = null;
				},
				ackJump,
				emit,
				setPerf(on) {
					perfDemand = Boolean(on);
				}
			};
		}

		function islandCurrentSessionId(sessionList) {
			if (!sessionList || !Array.isArray(sessionList.ids)) return null;
			for (const id of sessionList.ids) {
				const summary = sessionList.byId && sessionList.byId[id];
				if (summary && summary.retainedBy && Number(summary.retainedBy.mainView) > 0) return id;
			}
			return null;
		}

		function islandWorkspacePath(workspaceList, currentSummary) {
			const items = workspaceList && Array.isArray(workspaceList.items) ? workspaceList.items : [];
			const cwd = currentSummary && currentSummary.cwd;
			if (!cwd) return null;
			const found = items.find((item) => item && (item.path === cwd || cwd.indexOf(item.path + "\\") === 0 || cwd.indexOf(item.path + "/") === 0));
			return found ? found.path : cwd;
		}

		function islandPriorityOf(row, now, weights, activeWorkspacePath) {
			const config = weights && typeof weights === "object" ? weights : {};
			const approval =
				row.status === "awaiting_approval" || row.status === "awaiting_input" ? Number(config.approval) || 1000 : 0;
			const failure = row.status === "failed" ? Number(config.failure) || 120 : 0;
			const tau = Math.max(1, Number(config.recencyTauMs) || Number(config.tau) || 300000);
			const recency = (Number(config.recency) || 25) * Math.exp(-(now - (row.lastActivityAt || now)) / tau);
			const subagents = (Number(config.subagents) || 8) * Math.log1p(row.subagentCount || 0);
			const workspace = (Number(config.workspace) || 15) * (activeWorkspacePath && row.workspaceId === activeWorkspacePath ? 1 : 0);
			return approval + failure + recency + subagents + workspace + (row.isCurrent ? 1 : 0);
		}

		function islandCollapseRank(row) {
			const score = Number(row.priority) || 0;
			if (row.status === "awaiting_approval") return 6000000 + score;
			if (row.status === "awaiting_input") return 5000000 + score;
			if (row.status === "failed") return 4000000 + score;
			if (row.status === "tool_running" || row.status === "thinking") return 3000000 + score;
			if (row.completionUnread) return 2000000 + score;
			if (row.isCurrent) return 1000000 + score;
			return score;
		}

		function islandStatusLabel(t, row) {
			if (row.status === "thinking" && row.subagentCount > 0) {
				return t("islandStatusThinking") + " +" + row.subagentCount;
			}
			return t(ISLAND_STATUS_KEYS[row.status] || "islandStatusIdle");
		}

		function islandRows(input) {
			const hostState = input.hostState;
			const sessionList = input.sessionList;
			const statusMap = input.statusMap;
			const now = input.now;
			const weights = hostState && hostState.config ? hostState.config.weights : null;
			const hostSessions = hostState && Array.isArray(hostState.sessions) ? hostState.sessions : [];
			const hostById = new Map(hostSessions.map((entry) => [entry.sessionId, entry]));
			const rows = [];
			const seen = new Set();
			const ids = sessionList && Array.isArray(sessionList.ids) ? sessionList.ids : [];
			const statusOf = (id) => {
				if (!statusMap) return null;
				if (typeof statusMap.get === "function") return statusMap.get(id) || null;
				return statusMap[id] || null;
			};

			for (const id of ids) {
				const summary = sessionList && sessionList.byId ? sessionList.byId[id] : null;
				if (!summary || summary.origin === "subagent") continue;
				const host = hostById.get(id) || null;
				seen.add(id);
				const live = statusOf(id);
				const pending = live && live.pendingInteraction ? live.pendingInteraction : null;
				const isCurrent = id === input.currentSessionId;
				let status = "idle";
				if (pending) status = pending.kind === "approval" ? "awaiting_approval" : "awaiting_input";
				else if (live && live.running === true) status = host && host.status === "tool_running" ? "tool_running" : "thinking";
				else if (host && (host.status === "failed" || host.status === "cancelled" || host.status === "completed")) status = host.status;
				else if (host && (host.status === "awaiting_approval" || host.status === "awaiting_input")) status = host.status;
				else if (live && live.completionUnread) status = "completed";
				else if (live && live.running === false) status = "idle";
				else if (host && host.status) status = host.status;

				const completedAt = host && host.completedAt ? host.completedAt : status === "completed" ? summary.updatedAt || 0 : 0;
				if (!isCurrent && status !== "failed" && completedAt && now - completedAt > 600000) continue;
				if (!isCurrent && status === "idle" && !host && !(live && live.running)) continue;
				if (summary.blank && !isCurrent && !host && !pending) continue;

				const title = summary.displayTitle || summary.title || (host && host.title) || id.slice(0, 8);
				const row = {
					id,
					sessionId: id,
					title,
					status,
					hostStatus: host ? host.status : null,
					displayStatus: host ? host.displayStatus : null,
					startedAt: (host && host.startedAt) || summary.updatedAt || now,
					lastActivityAt: (host && host.lastActivityAt) || summary.updatedAt || now,
					completedAt,
					turn: host ? host.turn : 0,
					step: host ? host.step : 0,
					currentStep: host ? host.currentStep : null,
					cwd: (host && host.cwd) || summary.cwd || "",
					workspaceId: (host && host.workspaceId) || summary.cwd || "",
					recentTools: host && Array.isArray(host.recentTools) ? host.recentTools : [],
					context: host && host.context ? host.context : null,
					usage: host && host.usage ? host.usage : null,
					subagents: host && Array.isArray(host.subagents) ? host.subagents : [],
					subagentCount: host && Number.isFinite(host.subagentCount) ? host.subagentCount : 0,
					approval: host ? host.approval : null,
					mindmap: host && host.mindmap ? host.mindmap : null,
					question: host ? host.question : null,
					pending,
					pendingInteraction: pending ? (pending.kind === "approval" ? "approval" : "question") : host ? host.pendingInteraction : null,
					error: host ? host.error : null,
					origin: summary.origin || (host ? host.origin : null),
					parentSessionId: summary.parentId || (host ? host.parentSessionId : null),
					isCurrent,
					completionUnread: Boolean(live && live.completionUnread)
				};
				row.priority = islandPriorityOf(row, now, weights, input.activeWorkspacePath);
				row.rank = islandCollapseRank(row);
				rows.push(row);
			}

			for (const host of hostSessions) {
				if (!host || seen.has(host.sessionId) || host.origin === "subagent") continue;
				if (host.status === "completed" && !host.completedAt) continue;
				const hostCurrent = host.sessionId === input.currentSessionId;
				if (!hostCurrent && (host.status === "completed" || host.status === "cancelled") && host.completedAt && now - host.completedAt > 600000) continue;
				if (!hostCurrent && host.status === "idle") continue;
				const row = {
					id: host.sessionId,
					sessionId: host.sessionId,
					title: host.title || host.sessionId.slice(0, 8),
					status: host.status || "idle",
					hostStatus: host.status,
					displayStatus: host.displayStatus,
					startedAt: host.startedAt || now,
					lastActivityAt: host.lastActivityAt || now,
					completedAt: host.completedAt || 0,
					turn: host.turn || 0,
					step: host.step || 0,
					currentStep: host.currentStep || null,
					cwd: host.cwd || "",
					workspaceId: host.workspaceId || host.cwd || "",
					recentTools: Array.isArray(host.recentTools) ? host.recentTools : [],
					context: host.context || null,
					usage: host.usage || null,
					subagents: Array.isArray(host.subagents) ? host.subagents : [],
					subagentCount: host.subagentCount || 0,
					approval: host.approval || null,
					mindmap: host && host.mindmap ? host.mindmap : null,
					question: host.question || null,
					pending: null,
					pendingInteraction: host.pendingInteraction || null,
					error: host.error || null,
					origin: host.origin || null,
					parentSessionId: host.parentSessionId || null,
					isCurrent: host.sessionId === input.currentSessionId,
					completionUnread: false
				};
				row.priority = islandPriorityOf(row, now, weights, input.activeWorkspacePath);
				row.rank = islandCollapseRank(row);
				rows.push(row);
			}

			rows.sort((a, b) => b.rank - a.rank);
			return rows;
		}

		function islandCounts(rows) {
			const counts = { total: rows.length, active: 0, awaiting: 0, failed: 0, subagents: 0 };
			for (const row of rows) {
				if (row.status === "thinking" || row.status === "tool_running") counts.active += 1;
				if (row.status === "awaiting_approval" || row.status === "awaiting_input") counts.awaiting += 1;
				if (row.status === "failed") counts.failed += 1;
				counts.subagents += row.subagentCount || 0;
			}
			return counts;
		}

		function useIslandNow(active) {
			const [now, setNow] = useState(Date.now());
			useEffect(() => {
				if (!active) return undefined;
				// Three seconds is plenty for recency decay and the completion
				// window; a 1 Hz clock here re-rendered the whole overlay every
				// second for no visible gain.
				const timer = setInterval(() => setNow(Date.now()), 3000);
				return () => clearInterval(timer);
			}, [active]);
			return now;
		}

		function islandLowFxStored() {
			try {
				return sessionStorage.getItem(ISLAND_LOWFX_KEY) === "1";
			} catch (error) {
				return false;
			}
		}

		function useIslandLowFx(active, expanded) {
			const [lowFx, setLowFx] = useState(islandLowFxStored);
			useEffect(() => {
				if (!active) return undefined;
				let cancelled = false;
				let raf = 0;
				let timer = 0;
				let started = 0;
				let frames = 0;
				const sample = (ts) => {
					if (cancelled) return;
					if (!started) started = ts;
					frames += 1;
					const elapsed = ts - started;
					if (elapsed < 700) {
						raf = requestAnimationFrame(sample);
						return;
					}
					const fps = (frames * 1000) / elapsed;
					if (fps < 24) {
						if (!lowFx) {
							setLowFx(true);
							try {
								sessionStorage.setItem(ISLAND_LOWFX_KEY, "1");
							} catch (error) {
								// A blocked sessionStorage still allows the in-memory flag.
							}
						}
					} else if (lowFx && fps >= 40) {
						// Hysteresis: a short startup dip must not remove the spring for
						// the rest of the session, and a healthy window restores it.
						setLowFx(false);
						try {
							sessionStorage.removeItem(ISLAND_LOWFX_KEY);
						} catch (error) {
							// Ignore a blocked sessionStorage.
						}
					}
				};
				const canSample = () => {
					try {
						return document.visibilityState === "visible" && document.hasFocus();
					} catch (error) {
						return true;
					}
				};
				const begin = () => {
					if (cancelled || !canSample()) return;
					if (raf) cancelAnimationFrame(raf);
					started = 0;
					frames = 0;
					raf = requestAnimationFrame(sample);
				};
				const onFocus = () => begin();
				const onBlur = () => {
					// Chromium throttles rAF for an unfocused window; sampling
					// then would misread "occluded" as "the island is slow".
					if (raf) cancelAnimationFrame(raf);
					raf = 0;
					started = 0;
					frames = 0;
				};
				// While low-FX is on, probe less often: enough to notice a recovered
				// page, cheap enough not to become its own animation cost.
				timer = setTimeout(begin, lowFx ? 1800 : expanded ? 80 : 1200);
				window.addEventListener("focus", onFocus);
				window.addEventListener("blur", onBlur);
				document.addEventListener("visibilitychange", onFocus);
				return () => {
					cancelled = true;
					clearTimeout(timer);
					if (raf) cancelAnimationFrame(raf);
					window.removeEventListener("focus", onFocus);
					window.removeEventListener("blur", onBlur);
					document.removeEventListener("visibilitychange", onFocus);
				};
			}, [active, expanded, lowFx]);
			return lowFx;
		}

		function IslandDot(props) {
			return h("span", { className: "lg-island-dot", "data-tone": props.tone || "muted", "aria-hidden": "true" });
		}

		function IslandIcon(props) {
			const kind = props.kind;
			const common = {
				className: "lg-island-icon",
				viewBox: "0 0 16 16",
				width: 16,
				height: 16,
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.5,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				focusable: "false"
			};
			if (kind === "approval") {
				return h("svg", common, h("path", { d: "M8 2.2 14 13.2H2Z" }), h("path", { d: "M8 6.2v3.1" }), h("path", { d: "M8 11.5h.01" }));
			}
			if (kind === "question") {
				return h("svg", common, h("circle", { cx: 8, cy: 8, r: 5.8 }), h("path", { d: "M6.4 6.2a1.7 1.7 0 0 1 3.3.5c0 1.1-1.7 1.2-1.7 2.4" }), h("path", { d: "M8 11.6h.01" }));
			}
			if (kind === "failed") {
				return h("svg", common, h("circle", { cx: 8, cy: 8, r: 5.8 }), h("path", { d: "m6.2 6.2 3.6 3.6" }), h("path", { d: "m9.8 6.2-3.6 3.6" }));
			}
			return h("svg", common, h("circle", { cx: 8, cy: 8, r: 5.6 }), h("path", { d: "M8 4.7V8l2.2 1.4" }));
		}

		function IslandSessionCard(props) {
			const { row, t, onOpen } = props;
			const context = row.context;
			const ratio = context && Number.isFinite(context.ratio) ? Math.min(1, Math.max(0, context.ratio)) : 0;
			const health = context && context.health ? context.health : "unknown";
			const lastTool = row.recentTools.length ? row.recentTools[row.recentTools.length - 1] : null;
			const stepLabel = row.currentStep ? row.currentStep.label : "";
			const showStep = Boolean(stepLabel) && stepLabel !== (lastTool && lastTool.name);
			const active = row.status === "thinking" || row.status === "tool_running";
			return h(
				"div",
				{
					className: "lg-island-session",
					"data-status": row.status,
					"data-current": row.isCurrent ? "true" : "false",
					role: "button",
					tabIndex: 0,
					onClick: () => onOpen(row.id),
					onKeyDown: (event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							onOpen(row.id);
						}
					}
				},
				h(
					"div",
					{ className: "lg-island-session-head" },
					h(IslandDot, { tone: active ? "active" : row.status }),
					h("span", { className: "lg-island-session-title" }, row.title),
					row.isCurrent ? h("span", { className: "lg-island-mini" }, t("islandCurrent")) : null,
					h("span", { className: "lg-island-session-status" }, islandStatusLabel(t, row))
				),
				h(
					"div",
					{ className: "lg-island-session-meta" },
					h("span", null, t("islandTurn") + " " + (row.turn || 0) + (showStep ? " · " + islandShort(stepLabel, 28) : "")),
					lastTool ? h("span", { className: "lg-island-tool" }, lastTool.name + (lastTool.status === "error" ? " ✕" : "")) : null,
					row.subagentCount ? h("span", null, row.subagentCount + " " + t("islandSubagents")) : null,
					row.completionUnread ? h("span", { className: "lg-island-mini" }, t("islandUnread")) : null
				),
				context && context.window
					? h(
							"div",
							{ className: "lg-island-context" },
							h("div", { className: "lg-island-bar", "data-health": health }, h("span", { style: { width: Math.round(ratio * 100) + "%" } })),
							h(
								"span",
								{ className: "lg-island-context-text" },
								islandFormatTokens(context.used) + " / " + islandFormatTokens(context.window) + " · " + Math.round(ratio * 100) + "%"
							)
						)
					: null,
				row.subagents.length
					? h(
							"div",
							{ className: "lg-island-subagents" },
							row.subagents.slice(0, 4).map((subagent) =>
								h(
									"span",
									{ key: subagent.id || subagent.runId, className: "lg-island-subagent", "data-status": subagent.status },
									h(IslandDot, { tone: subagent.status === "stopped" ? "muted" : "active" }),
									islandShort(subagent.label || subagent.id || "", 24)
								)
							),
							row.subagents.length > 4 ? h("span", { className: "lg-island-mini" }, "+" + (row.subagents.length - 4)) : null
						)
					: null
			);
		}

		function IslandApprovalCard(props) {
			const { row, t, lang } = props;
			const pending = row.pending;
			const timeoutMs =
				Number.isFinite(Number(props.timeoutMs)) && Number(props.timeoutMs) > 0
					? Math.max(5000, Math.min(300000, Number(props.timeoutMs)))
					: 30000;
			const pendingKey = pending ? String(pending.callId || "pending") : "";
			const [busy, setBusy] = useState(false);
			const [error, setError] = useState("");
			const [remainingMs, setRemainingMs] = useState(timeoutMs);
			// B4: a renderer that stops responding must never turn into a silent
			// allow. The island disables its own buttons after the timeout and
			// leaves the decision to the main window; it never auto-approves.
			useEffect(() => {
				setRemainingMs(timeoutMs);
				if (!pending) return undefined;
				const deadline = Date.now() + timeoutMs;
				let timer = 0;
				const tick = () => {
					const left = Math.max(0, deadline - Date.now());
					setRemainingMs(left);
					if (left <= 0 && timer) {
						clearInterval(timer);
						timer = 0;
					}
				};
				timer = setInterval(tick, 1000);
				return () => {
					if (timer) clearInterval(timer);
				};
			}, [pendingKey, timeoutMs]);
			const expired = Boolean(pending) && remainingMs <= 0;
			const reason = islandApprovalReason(row, pending, lang);
			const toolName = (pending && pending.toolName) || (row.approval && row.approval.toolName) || "tool";
			const detail = islandApprovalDetail(row, pending);
			const answer = async (outcome) => {
				if (!pending || typeof pending.answer !== "function" || busy || expired) return;
				setBusy(true);
				setError("");
				try {
					await pending.answer(outcome);
				} catch (failure) {
					setError(String((failure && failure.message) || failure));
				} finally {
					setBusy(false);
				}
			};
			return h(
				"section",
				{ className: "lg-island-action", "data-tone": "approval", "data-busy": busy ? "true" : "false" },
				h("div", { className: "lg-island-action-head" }, h(IslandIcon, { kind: "approval" }), h("strong", null, t("islandApprovalTitle")), h("span", { className: "lg-island-code" }, toolName)),
				reason ? h("p", { className: "lg-island-approval-reason" }, reason) : null,
				detail ? h(IslandApprovalDetail, { detail, t }) : null,
				!detail && !reason ? h("p", { className: "lg-island-action-detail" }, t("islandApprovalNoDetail")) : null,
				pending && pending.callId
					? h(
							"p",
							{ className: "lg-island-action-id" },
							"callId " + pending.callId,
							h(
								"span",
								{ className: "lg-island-action-time", "data-expired": expired ? "true" : "false" },
								expired ? t("islandAwaitingMain") : Math.max(0, Math.ceil(remainingMs / 1000)) + "s"
							)
						)
					: null,
				error ? h("p", { className: "lg-island-error" }, error) : null,
				h(
					"div",
					{ className: "lg-island-actions" },
					h(
						"button",
						{ type: "button", className: "lg-island-btn", "data-variant": "primary", disabled: busy || !pending || expired, onClick: () => answer("allowed-once") },
						t("islandApprove")
					),
					h(
						"button",
						{ type: "button", className: "lg-island-btn", disabled: busy || !pending || expired, onClick: () => answer("rejected") },
						t("islandReject")
					)
				),
				expired || !pending ? h("p", { className: "lg-island-note" }, t("islandAwaitingMain")) : null
			);
		}

		function IslandHostApprovalCard(props) {
			const { row, t, lang, onOpen } = props;
			const reason = islandApprovalReason(row, null, lang);
			const detail = islandApprovalDetail(row, null);
			const toolName = (row.approval && row.approval.toolName) || "tool";
			return h(
				"section",
				{ className: "lg-island-action", "data-tone": "approval" },
				h("div", { className: "lg-island-action-head" }, h(IslandIcon, { kind: "approval" }), h("strong", null, t("islandApprovalTitle")), h("span", { className: "lg-island-code" }, toolName)),
				reason ? h("p", { className: "lg-island-approval-reason" }, reason) : null,
				detail ? h(IslandApprovalDetail, { detail, t }) : null,
				!detail && !reason ? h("p", { className: "lg-island-action-detail" }, t("islandApprovalNoDetail")) : null,
				h("p", { className: "lg-island-note" }, t("islandAwaitingMain")),
				h(
					"div",
					{ className: "lg-island-actions" },
					h("button", { type: "button", className: "lg-island-btn", "data-variant": "primary", onClick: () => onOpen && onOpen(row.id) }, t("islandOpenSession"))
				)
			);
		}

		function IslandQuestionCard(props) {
			const { row, t } = props;
			const pending = row.pending;
			const questions = pending && Array.isArray(pending.questions) ? pending.questions : [];
			const [selection, setSelection] = useState({});
			const [custom, setCustom] = useState({});
			const [busy, setBusy] = useState(false);
			const [error, setError] = useState("");
			const choose = (question, label) => {
				const current = selection[question.id] || [];
				if (question.multiSelect) {
					const next = current.includes(label) ? current.filter((value) => value !== label) : current.concat(label);
					setSelection({ ...selection, [question.id]: next });
				} else {
					setSelection({ ...selection, [question.id]: [label] });
				}
			};
			const submit = async () => {
				if (!pending || typeof pending.answer !== "function" || busy) return;
				const answers = [];
				for (const question of questions) {
					const selected = selection[question.id] || [];
					const typed = String(custom[question.id] || "").trim();
					if (!selected.length && !typed) {
						setError(t("islandNoAnswer"));
						return;
					}
					answers.push({ id: question.id, selected, ...(typed ? { custom: typed } : {}) });
				}
				setBusy(true);
				setError("");
				try {
					await pending.answer({ answers });
				} catch (failure) {
					setError(String((failure && failure.message) || failure));
				} finally {
					setBusy(false);
				}
			};
			if (!pending) {
				return h(
					"section",
					{ className: "lg-island-action", "data-tone": "question" },
					h("div", { className: "lg-island-action-head" }, h(IslandIcon, { kind: "question" }), h("strong", null, t("islandQuestionTitle"))),
					h("p", { className: "lg-island-note" }, t("islandAwaitingMain"))
				);
			}
			return h(
				"section",
				{ className: "lg-island-action", "data-tone": "question", "data-busy": busy ? "true" : "false" },
				h("div", { className: "lg-island-action-head" }, h(IslandIcon, { kind: "question" }), h("strong", null, t("islandQuestionTitle"))),
				questions.map((question) =>
					h(
						"div",
						{ key: question.id, className: "lg-island-question" },
						question.header ? h("span", { className: "lg-island-question-header" }, question.header) : null,
						h("p", { className: "lg-island-question-text" }, question.question),
						question.detail ? h("p", { className: "lg-island-action-detail" }, question.detail) : null,
						Array.isArray(question.options) && question.options.length
							? h(
									"div",
									{ className: "lg-island-options" },
									question.options.map((option) =>
										h(
											"button",
											{
												key: option.label,
												type: "button",
												className: "lg-island-option",
												"data-on": (selection[question.id] || []).includes(option.label) ? "true" : "false",
												onClick: () => choose(question, option.label),
												title: option.description || option.label
											},
											option.label
										)
									)
								)
							: null,
						h("input", {
							className: "lg-island-input",
							type: "text",
							value: custom[question.id] || "",
							placeholder: t("islandCustomAnswer"),
							onChange: (event) => setCustom({ ...custom, [question.id]: event.target.value })
						})
					)
				),
				error ? h("p", { className: "lg-island-error" }, error) : null,
				h(
					"div",
					{ className: "lg-island-actions" },
					h("button", { type: "button", className: "lg-island-btn", "data-variant": "primary", disabled: busy, onClick: submit }, t("islandSubmitAnswer"))
				)
			);
		}

		function IslandFocusCard(props) {
			const { focus, t, actions } = props;
			const [skipConfirm, setSkipConfirm] = useState(false);
			if (!focus.config.enabled) return null;
			if (focus.reminding) {
				return h(
					"section",
					{ className: "lg-island-action", "data-tone": "focus" },
					h(
						"div",
						{ className: "lg-island-action-head" },
						h(IslandIcon, { kind: "focus" }),
						h("strong", null, t("islandFocusReminder")),
						h("span", { className: "lg-island-code" }, focus.config.idleMinutes + " min")
					),
					h("p", { className: "lg-island-action-detail" }, islandText(t, "islandFocusReminderBody", { n: focus.config.idleMinutes })),
					skipConfirm
						? h(
								"div",
								{ className: "lg-island-confirm" },
								h("p", { className: "lg-island-warn" }, t("islandFocusSkipWarn")),
								h(
									"div",
									{ className: "lg-island-actions" },
									h(
										"button",
										{
											type: "button",
											className: "lg-island-btn",
											"data-variant": "danger",
											onClick: () => {
												actions.skipRound(focus.config.strict);
												setSkipConfirm(false);
											}
										},
										t("islandFocusConfirmSkip")
									),
									h("button", { type: "button", className: "lg-island-btn", onClick: () => setSkipConfirm(false) }, t("islandFocusCancel"))
								)
							)
						: h(
								"div",
								{ className: "lg-island-actions" },
								h("button", { type: "button", className: "lg-island-btn", "data-variant": "primary", onClick: actions.continueRound }, t("islandFocusContinue")),
								h("button", { type: "button", className: "lg-island-btn", onClick: () => setSkipConfirm(true) }, t("islandFocusSkip"))
							)
				);
			}
			const percent = Math.round(focus.ratio * 100);
			const health = focus.ratio >= 0.9 ? "red" : focus.ratio >= 0.7 ? "yellow" : "green";
			return h(
				"section",
				{ className: "lg-island-card lg-island-focus", "data-health": health },
				h(
					"div",
					{ className: "lg-island-focus-hero" },
					h(
						"div",
						{ className: "lg-island-ring", "data-health": health, style: { "--island-progress": percent + "%" }, "aria-hidden": "true" },
						h("span", null, String(percent), h("small", null, "%"))
					),
					h(
						"div",
						{ className: "lg-island-focus-copy" },
						h("span", { className: "lg-island-kicker" }, t("islandFocus")),
						h("strong", { className: "lg-island-focus-time" }, islandFormatDuration(focus.remainingMs), h("small", null, t("islandFocusRemaining"))),
						h("span", { className: "lg-island-focus-sub" }, islandFormatDuration(focus.accumulatedMs) + " / " + islandFormatDuration(focus.thresholdMs))
					)
				),
				h(
					"div",
					{ className: "lg-island-focus-foot" },
					h("span", null, t("islandFocusRounds") + " " + focus.reminders),
					focus.config.strict ? h("span", { className: "lg-island-focus-tag" }, t("islandFocusStrictOn")) : null,
					h("button", { type: "button", className: "lg-island-link", onClick: actions.restart }, t("islandFocusRestart"))
				)
			);
		}

		function IslandUsageCard(props) {
			const { state, primary, t } = props;
			const windows = (state && state.usageWindows) || {};
			const today = windows.today || {};
			const seven = windows.rolling7d || {};
			const thirty = windows.rolling30d || {};
			const totalOf = (entry) =>
				Number(entry.uncachedInputTokens || 0) +
				Number(entry.cacheReadTokens || 0) +
				Number(entry.cacheWriteTokens || 0) +
				Number(entry.outputTokens || 0);
			const cost = (entry) =>
				entry && typeof entry.estimatedCost === "number" ? entry.estimatedCost.toFixed(4) + " " + (entry.currency || "USD") : t("islandCostUnknown");
			const context = primary && primary.context ? primary.context : null;
			return h(
				"section",
				{ className: "lg-island-card" },
				h("div", { className: "lg-island-card-head" }, h("strong", null, t("islandUsage"))),
				h(
					"div",
					{ className: "lg-island-metrics" },
					h("div", { className: "lg-island-metric" }, h("span", null, t("islandToday")), h("strong", null, islandFormatTokens(totalOf(today))), h("small", null, t("islandCacheHit") + " " + Math.round((today.cacheHitRatio || 0) * 100) + "%")),
					h("div", { className: "lg-island-metric" }, h("span", null, t("island7d")), h("strong", null, islandFormatTokens(totalOf(seven))), h("small", null, t("islandTools") + " " + (seven.toolCallCount || 0))),
					h("div", { className: "lg-island-metric" }, h("span", null, t("island30d")), h("strong", null, islandFormatTokens(totalOf(thirty))), h("small", null, t("islandCost") + " " + cost(thirty)))
				),
				context && context.window
					? h(
							"div",
							{ className: "lg-island-context" },
							h(
								"div",
								{ className: "lg-island-bar", "data-health": context.health || "unknown" },
								h("span", { style: { width: Math.round(Math.min(1, Math.max(0, context.ratio || 0)) * 100) + "%" } })
							),
							h("span", { className: "lg-island-context-text" }, t("islandContext") + " " + islandFormatTokens(context.used) + " / " + islandFormatTokens(context.window))
						)
					: null,
				h("p", { className: "lg-island-note" }, t("islandUsageNote"))
			);
		}

		function IslandSystemCard(props) {
			const { system, t } = props;
			if (!system) {
				return h("section", { className: "lg-island-card" }, h("div", { className: "lg-island-card-head" }, h("strong", null, t("islandSystem"))), h("p", { className: "lg-island-note" }, t("islandUnavailable")));
			}
			const cpu = system.cpu ? Math.round(system.cpu.usagePercent || 0) : null;
			const memory = system.memory ? Math.round((system.memory.ratio || 0) * 100) : null;
			const rss = system.process ? system.process.rssBytes : null;
			return h(
				"section",
				{ className: "lg-island-card" },
				h("div", { className: "lg-island-card-head" }, h("strong", null, t("islandSystem")), h("span", { className: "lg-island-mini" }, system.enabled ? system.platform || "" : t("islandDisabled"))),
				h(
					"div",
					{ className: "lg-island-metrics" },
					h("div", { className: "lg-island-metric" }, h("span", null, t("islandCPU")), h("strong", null, cpu === null ? t("islandUnavailable") : cpu + "%")),
					h("div", { className: "lg-island-metric" }, h("span", null, t("islandMemory")), h("strong", null, memory === null ? t("islandUnavailable") : memory + "%"), h("small", null, system.memory ? islandFormatBytes(system.memory.usedBytes) + " / " + islandFormatBytes(system.memory.totalBytes) : "")),
					h("div", { className: "lg-island-metric" }, h("span", null, t("islandProcess")), h("strong", null, rss === null ? t("islandUnavailable") : islandFormatBytes(rss))),
					h("div", { className: "lg-island-metric" }, h("span", null, t("islandGPU")), h("strong", null, system.gpu ? Math.round(system.gpu.usagePercent || 0) + "%" : t("islandUnavailable"))),
					h("div", { className: "lg-island-metric" }, h("span", null, t("islandTemp")), h("strong", null, typeof system.temperatureC === "number" ? system.temperatureC + "°C" : t("islandUnavailable")))
				)
			);
		}

		function IslandCapabilitiesCard(props) {
			const { t } = props;
			const [attempt, setAttempt] = useState(0);
			const [data, setData] = useState(null);
			const [health, setHealth] = useState(null);
			const [error, setError] = useState("");
			const [loading, setLoading] = useState(false);
			useEffect(() => {
				let alive = true;
				setLoading(true);
				setError("");
				Promise.all([
					fetch(API + "/island/capabilities", { credentials: "same-origin", cache: "no-store" }).then((response) => {
						if (!response.ok) throw new Error("capabilities HTTP " + response.status);
						return response.json();
					}),
					fetch(API + "/island/health", { credentials: "same-origin", cache: "no-store" }).then((response) => {
						if (!response.ok) throw new Error("health HTTP " + response.status);
						return response.json();
					})
				])
					.then((result) => {
						if (!alive) return;
						setData(result[0]);
						setHealth(result[1]);
					})
					.catch((failure) => {
						if (alive) setError(String((failure && failure.message) || failure));
					})
					.finally(() => {
						if (alive) setLoading(false);
					});
				return () => {
					alive = false;
				};
			}, [attempt]);
			const native = data && Array.isArray(data.native) ? data.native : [];
			const plugins = data && Array.isArray(data.plugins) ? data.plugins : [];
			return h(
				"section",
				{ className: "lg-island-card" },
				h(
					"div",
					{ className: "lg-island-card-head" },
					h("strong", null, t("islandCapabilities")),
					h("button", { type: "button", className: "lg-island-link", onClick: () => setAttempt((value) => value + 1), disabled: loading }, loading ? "…" : t("islandRefresh"))
				),
				error ? h("p", { className: "lg-island-error" }, error) : null,
				health
					? h(
							"div",
							{ className: "lg-island-cap-line" },
							h("span", null, "heartbeat " + health.heartbeatLagMs + "ms"),
							h("span", null, "approvals " + health.pendingApprovals),
							h("span", null, "questions " + health.pendingQuestions),
							health.degradedReasons && health.degradedReasons.length ? h("span", { className: "lg-island-warn" }, health.degradedReasons.join(" · ")) : null
						)
					: null,
				h(
					"div",
					{ className: "lg-island-cap" },
					h("div", { className: "lg-island-cap-title" }, t("islandNative")),
					native.slice(0, 12).map((item) =>
						h(
							"div",
							{ key: item.id, className: "lg-island-cap-item" },
							h(IslandDot, { tone: item.status === "running" ? "active" : item.status === "degraded" ? "warning" : "muted" }),
							h("span", null, item.id),
							h("span", { className: "lg-island-mini" }, item.version || "")
						)
					)
				),
				h(
					"div",
					{ className: "lg-island-cap" },
					h("div", { className: "lg-island-cap-title" }, t("islandPlugins")),
					plugins.length
						? plugins.slice(0, 10).map((plugin) =>
								h(
									"div",
									{ key: plugin.id, className: "lg-island-cap-item" },
									h(IslandDot, { tone: plugin.status === "running" ? "active" : plugin.status === "stopped" ? "error" : "warning" }),
									h("span", { className: "lg-island-cap-name" }, plugin.name || plugin.id),
									h("span", { className: "lg-island-mini" }, plugin.status + (plugin.enabled === false ? " · off" : ""))
								)
							)
						: h("p", { className: "lg-island-note" }, t("islandNoPlugins"))
				),
				h("p", { className: "lg-island-note" }, t("islandCapNote"))
			);
		}

		function islandV2Ratio(context) {
			if (!context || !Number.isFinite(context.ratio)) return null;
			return Math.min(1, Math.max(0, context.ratio));
		}

		function islandV2LastTool(row) {
			return row.recentTools && row.recentTools.length ? row.recentTools[row.recentTools.length - 1] : null;
		}

		function IslandV2NowCard(props) {
			const { row, t, onOpen } = props;
			const lastTool = islandV2LastTool(row);
			const stepLabel = row.currentStep && row.currentStep.label ? row.currentStep.label : "";
			const showStep = Boolean(stepLabel) && stepLabel !== (lastTool && lastTool.name);
			const ratio = islandV2Ratio(row.context);
			return h(
				"button",
				{
					type: "button",
					className: "li2-now",
					"data-status": row.status,
					"data-current": row.isCurrent ? "true" : "false",
					onClick: () => onOpen(row.id)
				},
				h(
					"span",
					{ className: "li2-now-top" },
					h("span", { className: "li2-now-kicker" }, row.isCurrent ? t("islandCurrent") : t("islandRunning")),
					h("span", { className: "li2-now-status" }, islandStatusLabel(t, row))
				),
				h("span", { className: "li2-now-title" }, row.title),
				h(
					"span",
					{ className: "li2-now-meta" },
					h("span", null, t("islandTurn") + " " + (row.turn || 0) + (showStep ? " · " + islandShort(stepLabel, 42) : "")),
					lastTool ? h("span", { className: "li2-now-tool" }, lastTool.name) : null,
					row.subagentCount ? h("span", null, row.subagentCount + " " + t("islandSubagents")) : null
				),
				ratio === null
					? null
					: h(
							"span",
							{ className: "li2-now-context" },
							h("span", { className: "li2-now-context-bar" }, h("i", { style: { width: Math.round(ratio * 100) + "%" } })),
							h("span", null, Math.round(ratio * 100) + "% " + t("islandContext"))
						)
			);
		}

		function IslandV2FocusStrip(props) {
			const { focus, t, actions } = props;
			const percent = Math.round(Math.min(1, Math.max(0, focus.ratio || 0)) * 100);
			const health = focus.ratio >= 0.9 ? "red" : focus.ratio >= 0.7 ? "yellow" : "green";
			return h(
				"div",
				{ className: "li2-focus", "data-health": health },
				h("div", { className: "li2-focus-ring", style: { "--li2-progress": percent + "%" }, "aria-hidden": "true" }, h("span", null, percent)),
				h(
					"span",
					{ className: "li2-focus-copy" },
					h("span", { className: "li2-focus-kicker" }, t("islandFocus")),
					h("span", { className: "li2-focus-time" }, islandFormatDuration(focus.remainingMs), h("small", null, t("islandFocusRemaining"))),
					h("span", { className: "li2-focus-sub" }, islandFormatDuration(focus.accumulatedMs) + " / " + islandFormatDuration(focus.thresholdMs) + " · " + t("islandFocusRounds") + " " + focus.reminders)
				),
				h("button", { type: "button", className: "li2-focus-restart", onClick: actions.restart }, t("islandFocusRestart"))
			);
		}

		function IslandV2SessionRow(props) {
			const { row, t, onOpen } = props;
			const lastTool = islandV2LastTool(row);
			const ratio = islandV2Ratio(row.context);
			return h(
				"button",
				{
					type: "button",
					className: "li2-session",
					"data-status": row.status,
					"data-current": row.isCurrent ? "true" : "false",
					onClick: () => onOpen(row.id)
				},
				h("span", { className: "li2-session-rail", "aria-hidden": "true" }),
				h(
					"span",
					{ className: "li2-session-copy" },
					h(
						"span",
						{ className: "li2-session-line" },
						h("span", { className: "li2-session-title" }, row.title),
						row.isCurrent ? h("span", { className: "li2-tag" }, t("islandCurrent")) : null,
						row.completionUnread ? h("span", { className: "li2-tag", "data-tone": "accent" }, t("islandUnread")) : null
					),
					h(
						"span",
						{ className: "li2-session-meta" },
						h("span", { className: "li2-session-status" }, islandStatusLabel(t, row)),
						h("span", null, t("islandTurn") + " " + (row.turn || 0)),
						lastTool ? h("span", { className: "li2-session-tool" }, lastTool.name) : null,
						row.subagentCount ? h("span", null, row.subagentCount + " " + t("islandSubagents")) : null
					)
				),
				ratio === null
					? null
					: h(
							"span",
							{ className: "li2-session-ctx" },
							h("span", null, Math.round(ratio * 100) + "%"),
							h("span", { className: "li2-ctx-bar" }, h("i", { style: { width: Math.round(ratio * 100) + "%" } }))
						)
			);
		}

		const ISLAND_TOOL_ACTIONS = {
			read: "islandToolRead",
			edit: "islandToolEdit",
			write: "islandToolWrite",
			run: "islandToolRun",
			search: "islandToolSearch",
			browse: "islandToolBrowse",
			delegate: "islandToolDelegate",
			other: "islandToolOther"
		};

		/** run_code is a wrapper: the visible verb should describe what the code
		 * actually did (edit/read/search...), not always "run". */
		function islandToolInnerKind(text) {
			const code = typeof text === "string" ? text : "";
			if (!code) return "run";
			const counts = {};
			const pattern = /tools\.([a-zA-Z_][\w]*)\s*\(/g;
			let match = pattern.exec(code);
			while (match) {
				const inner = match[1].toLowerCase();
				counts[inner] = (counts[inner] || 0) + 1;
				match = pattern.exec(code);
			}
			if (counts.edit || counts.str_replace || counts.apply_patch) return "edit";
			if (counts.write || counts.create_file) return "write";
			if (counts.read || counts.read_file || counts.view) return "read";
			if (counts.grep || counts.glob || counts.search) return "search";
			if (counts.web_search || counts.web_fetch || counts.fetch || counts.browse) return "browse";
			if (counts.subagent || counts.subagent_fork || counts.delegate) return "delegate";
			return "run";
		}

		function islandToolKind(name, text) {
			const tool = typeof name === "string" ? name.toLowerCase() : "";
			if (tool === "read" || tool === "read_file" || tool === "view" || tool === "open_file") return "read";
			if (tool === "edit" || tool === "str_replace" || tool === "str-replace" || tool === "apply_patch") return "edit";
			if (tool === "write" || tool === "create_file") return "write";
			if (tool === "run_code" || tool === "execute") return islandToolInnerKind(text);
			if (tool === "pwsh" || tool === "shell" || tool === "bash" || tool === "terminal" || tool === "terminal_send") return "run";
			if (tool === "grep" || tool === "glob" || tool === "search") return "search";
			if (tool === "web_search" || tool === "web_fetch" || tool === "fetch" || tool === "browse") return "browse";
			if (tool === "subagent" || tool === "subagent_fork" || tool === "delegate") return "delegate";
			return "other";
		}

		function islandToolDetailText(tool) {
			return tool && tool.detail && typeof tool.detail.text === "string" ? tool.detail.text : "";
		}

		function islandToolFirstLine(tool) {
			return islandToolDetailText(tool).split(/\r?\n/).map((part) => part.trim()).find(Boolean) || "";
		}

		function islandToolDescription(tool) {
			const text = islandToolDetailText(tool);
			const match = text.match(/(?:^|[,{\s])description\s*:\s*["']([^"']{2,120})["']/);
			return match ? match[1].trim() : "";
		}

		function islandToolBaseName(value) {
			const clean = String(value || "").trim().replace(/^["']|["']$/g, "");
			const parts = clean.split(/[\\/]/).filter(Boolean);
			return parts.length ? parts[parts.length - 1] : clean;
		}

		/** Plain-language step text instead of the raw run_code body: a normal
		 * user should see "运行 · 构建客户端", never "const a=await tools.edit". */
		function islandToolLabel(tool, t) {
			const kind = islandToolKind(tool && tool.name, islandToolDetailText(tool));
			return t(ISLAND_TOOL_ACTIONS[kind] || "islandToolOther");
		}

		function islandToolTarget(tool) {
			if (!tool) return "";
			const kind = islandToolKind(tool.name, islandToolDetailText(tool));
			const detail = tool.detail && typeof tool.detail === "object" ? tool.detail : {};
			const text = islandToolDetailText(tool);
			const first = islandToolFirstLine(tool);
			const description = islandToolDescription(tool);
			if (description && (kind === "run" || kind === "delegate" || kind === "other")) return islandShort(description, 64);
			const pathMatch = text.match(/(?:file_path|filePath|path)\s*[:=]\s*["']([^"']+)["']/);
			if (pathMatch) return islandToolBaseName(pathMatch[1]);
			if (kind === "read" || kind === "edit" || kind === "write") {
				if (detail.kind === "path") return islandToolBaseName(first);
				if (detail.kind === "code" && first && !/\s/.test(first) && /[\\/]/.test(first)) return islandToolBaseName(first);
			}
			if (kind === "search") return first ? islandShort(first, 56) : "";
			if (kind === "browse") {
				if (detail.kind === "url" && first) {
					try { return new URL(first).hostname; } catch { return islandShort(first, 56); }
				}
				return first ? islandShort(first, 56) : "";
			}
			if (description) return islandShort(description, 64);
			if (detail.kind === "query" || detail.kind === "url") return first ? islandShort(first, 56) : "";
			return "";
		}

		function islandDeckStep(tool, t) {
			if (!tool) return { label: "—", target: "" };
			return { label: islandToolLabel(tool, t), target: islandToolTarget(tool) };
		}

		const ISLAND_LOCALE_TAGS = {
			zh: "zh-CN",
			en: "en-US",
			de: "de-DE",
			es: "es-ES",
			fr: "fr-FR",
			ja: "ja-JP",
			pt: "pt-BR",
			ru: "ru-RU"
		};

		function islandLocaleTag(lang) {
			return ISLAND_LOCALE_TAGS[lang] || "en-US";
		}

		function islandLunarText(lang, date) {
			if (lang !== "zh") return "";
			try {
				const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { month: "long", day: "numeric" }).formatToParts(date);
				const month = (parts.find((part) => part.type === "month")?.value || "").replace(/日$/, "");
				const rawDay = (parts.find((part) => part.type === "day")?.value || "").replace(/日$/, "");
				const dayValue = Number(rawDay.replace(/\D/g, ""));
				const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
				let day = "";
				if (Number.isFinite(dayValue) && dayValue > 0) {
					if (dayValue <= 10) day = dayValue === 10 ? "十" : digits[dayValue];
					else if (dayValue < 20) day = "十" + digits[dayValue - 10];
					else if (dayValue === 20) day = "二十";
					else if (dayValue < 30) day = "二十" + digits[dayValue - 20];
					else if (dayValue === 30) day = "三十";
					else day = String(dayValue);
				} else {
					day = rawDay;
				}
				return (month + day).trim();
			} catch (error) {
				return "";
			}
		}

		/** DeepSeek off-peak: 00:30-08:30 Beijing time on weekdays, plus all day
		 * Saturday and Sunday; everything else is peak. */
		function islandPeakNow(date) {
			try {
				const parts = new Intl.DateTimeFormat("en-GB", {
					timeZone: "Asia/Shanghai",
					weekday: "short",
					hour: "2-digit",
					minute: "2-digit",
					hourCycle: "h23"
				}).formatToParts(date);
				const weekday = parts.find((part) => part.type === "weekday")?.value;
				if (weekday === "Sat" || weekday === "Sun") return false;
				const hour = Number(parts.find((part) => part.type === "hour")?.value);
				const minute = Number(parts.find((part) => part.type === "minute")?.value);
				const total = hour * 60 + minute;
				return !(total >= 30 && total < 510);
			} catch (error) {
				const day = date.getDay();
				if (day === 0 || day === 6) return false;
				const total = date.getHours() * 60 + date.getMinutes();
				return !(total >= 30 && total < 510);
			}
		}

		/** 峰谷时 + 距下次切换的分钟数（按北京时间；周末全天谷时）。 */
		function islandPeakSchedule(date) {
			const at = date && typeof date.getTime === "function" ? date : new Date();
			try {
				const parts = new Intl.DateTimeFormat("en-GB", {
					timeZone: "Asia/Shanghai",
					weekday: "short",
					hour: "2-digit",
					minute: "2-digit",
					second: "2-digit",
					hourCycle: "h23"
				}).formatToParts(at);
				const pick = (type) => parts.find((part) => part.type === type)?.value || "";
				const weekday = pick("weekday");
				const index = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[weekday];
				if (index === undefined) return { peak: islandPeakNow(at), nextMinutes: 0 };
				const total = Number(pick("hour")) * 60 + Number(pick("minute")) + Number(pick("second")) / 60;
				const weekend = index >= 5;
				const offPeak = weekend || (total >= 30 && total < 510);
				let until = 0;
				if (weekend) {
					// 周末全天谷时 -> 周一 00:30 转峰时
					until = (index === 5 ? 2 : 1) * 1440 + 30 - total;
				} else if (total < 30) {
					until = 30 - total;
				} else if (total < 510) {
					until = 510 - total;
				} else if (index === 4) {
					// 周五 -> 周六 00:00 起周末全天谷时
					until = 1440 - total;
				} else {
					until = 1440 + 30 - total;
				}
				return { peak: !offPeak, nextMinutes: Math.max(1, Math.ceil(until)) };
			} catch (error) {
				return { peak: islandPeakNow(at), nextMinutes: 0 };
			}
		}

		function islandPeakWaitText(minutes) {
			const total = Math.max(0, Math.round(Number(minutes) || 0));
			if (!total) return "";
			if (total < 60) return total + "m";
			const hours = Math.floor(total / 60);
			const rest = total % 60;
			return hours + "h" + (rest ? String(rest).padStart(2, "0") + "m" : "");
		}

		function islandWeatherGlyph(code, isDay) {
			const value = Number(code);
			if (!Number.isFinite(value)) return "·";
			if (value === 0) return isDay === false ? "☾" : "☀";
			if (value <= 2) return "⛅";
			if (value === 3) return "☁";
			if (value === 45 || value === 48) return "≋";
			if ((value >= 51 && value <= 67) || (value >= 80 && value <= 82)) return "☂";
			if ((value >= 71 && value <= 77) || value === 85 || value === 86) return "❄";
			if (value >= 95) return "⚡";
			return "·";
		}

		function islandWeatherView(weather) {
			if (!weather || weather.enabled === false) return null;
			if (weather.status === "loading") return { glyph: "·", text: "…", title: "" };
			if (weather.status === "disabled" || weather.status === "error") return null;
			const temperature = Number(weather.temperatureC);
			const city = String(weather.city || "").trim();
			const high = Number(weather.highC);
			const low = Number(weather.lowC);
			const title = [
				city,
				Number.isFinite(high) && Number.isFinite(low) ? "最高 " + Math.round(high) + "° / 最低 " + Math.round(low) + "°" : ""
			].filter(Boolean).join(" · ");
			return {
				glyph: islandWeatherGlyph(weather.weatherCode, weather.isDay),
				text: (Number.isFinite(temperature) ? Math.round(temperature) + "°" : "—") + (city ? " " + city : ""),
				title
			};
		}

		/** Normalize a 7-day forecast whether it came from the host or the
		 * browser fallback. Older payloads only carried today's high/low. */
		function islandWeatherDailyList(weather) {
			if (!weather) return [];
			const source = Array.isArray(weather.daily) ? weather.daily : [];
			const days = source.slice(0, 7).map((day) => ({
				date: String(day.date || ""),
				code: Number(day.weatherCode ?? day.code),
				highC: Number.isFinite(Number(day.highC)) ? Number(day.highC) : null,
				lowC: Number.isFinite(Number(day.lowC)) ? Number(day.lowC) : null,
				precipProb: Number.isFinite(Number(day.precipProb)) ? Number(day.precipProb) : null
			}));
			if (days.length) return days;
			if (Number.isFinite(Number(weather.highC)) || Number.isFinite(Number(weather.lowC))) {
				return [{
					date: "",
					code: Number(weather.weatherCode),
					highC: Number.isFinite(Number(weather.highC)) ? Number(weather.highC) : null,
					lowC: Number.isFinite(Number(weather.lowC)) ? Number(weather.lowC) : null,
					precipProb: null
				}];
			}
			return [];
		}

		function islandWeatherDayLabel(index, dateText, lang, t) {
			if (index === 0) return t("islandToday");
			if (!dateText) return "·";
			try {
				return new Intl.DateTimeFormat(islandLocaleTag(lang), { weekday: "short" }).format(new Date(dateText + "T12:00:00"));
			} catch (error) {
				return "·";
			}
		}

		function islandChineseDay(value) {
			const dayValue = Number(value);
			const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
			if (!Number.isFinite(dayValue) || dayValue <= 0) return "";
			if (dayValue <= 10) return dayValue === 10 ? "十" : digits[dayValue];
			if (dayValue < 20) return "十" + digits[dayValue - 10];
			if (dayValue === 20) return "二十";
			if (dayValue < 30) return "二十" + digits[dayValue - 20];
			if (dayValue === 30) return "三十";
			return String(dayValue);
		}

		function islandLunarDayText(lang, date) {
			if (lang !== "zh") return "";
			try {
				const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { day: "numeric" }).formatToParts(date);
				const rawDay = (parts.find((part) => part.type === "day")?.value || "").replace(/\D/g, "");
				return islandChineseDay(rawDay);
			} catch (error) {
				return "";
			}
		}

		function islandDateKey(date) {
			return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
		}

		function islandWeekdayLabels(lang) {
			if (lang === "zh") return ["一", "二", "三", "四", "五", "六", "日"];
			try {
				const formatter = new Intl.DateTimeFormat(islandLocaleTag(lang), { weekday: "narrow" });
				return Array.from({ length: 7 }, (_, index) => formatter.format(new Date(2024, 0, 1 + index)));
			} catch (error) {
				return ["M", "T", "W", "T", "F", "S", "S"];
			}
		}

		/** Monday-first 6x7 month grid. Lunar days are only computed for the
		 * visible month, never for the hidden clock ticks. */
		function islandCalendarDays(monthDate, today, lang) {
			const year = monthDate.getFullYear();
			const month = monthDate.getMonth();
			const first = new Date(year, month, 1);
			const lead = (first.getDay() + 6) % 7;
			const start = new Date(year, month, 1 - lead);
			const todayKey = islandDateKey(today);
			return Array.from({ length: 42 }, (_, index) => {
				const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
				return {
					date,
					key: islandDateKey(date),
					inMonth: date.getMonth() === month,
					today: islandDateKey(date) === todayKey,
					weekend: date.getDay() === 0 || date.getDay() === 6,
					lunar: islandLunarDayText(lang, date)
				};
			});
		}

		function islandCalendarTitle(monthDate, lang) {
			try {
				return new Intl.DateTimeFormat(islandLocaleTag(lang), { year: "numeric", month: "long" }).format(monthDate);
			} catch (error) {
				return monthDate.getFullYear() + " / " + (monthDate.getMonth() + 1);
			}
		}

		function islandTodayTokens(hostState, primary) {
			const today = hostState && hostState.usageWindows ? hostState.usageWindows.today : null;
			if (today) {
				const total =
					(Number(today.uncachedInputTokens) || 0) +
					(Number(today.cacheReadTokens) || 0) +
					(Number(today.cacheWriteTokens) || 0) +
					(Number(today.outputTokens) || 0);
				if (total > 0) return total;
			}
			const context = primary && primary.context ? Number(primary.context.used) || 0 : 0;
			return context;
		}

		function islandMoney(value, currency, lang) {
			const number = Number(value);
			if (!Number.isFinite(number)) return "—";
			try {
				return new Intl.NumberFormat(islandLocaleTag(lang), {
					style: "currency",
					currency: currency || "CNY",
					maximumFractionDigits: 2
				}).format(number);
			} catch (error) {
				return "¥" + number.toFixed(2);
			}
		}

		function islandStepSummary(row, t, lastTool) {
			const step = islandDeckStep(lastTool, t);
			if (row.status === "tool_running" && lastTool) return step.label + (step.target ? " · " + step.target : "");
			if (row.status === "awaiting_approval" || row.status === "awaiting_input") return islandStatusLabel(t, row);
			if (row.status === "failed") return islandStatusLabel(t, row) + (row.error ? " · " + islandShort(row.error, 42) : "");
			if (row.status === "completed") return islandStatusLabel(t, row) + (row.turn ? " · " + t("islandTurn") + " " + row.turn : "");
			return islandStatusLabel(t, row);
		}

		/** 概念图一 · 思考中行: □ 思考中: <阶段> (<对话名>)
		 * 阶段词表来自手稿: 运行命令 / 编辑文件 / 查看文件 / 等待命令 / 联网搜索 /
		 * 等待审批 / 已生成. The phase is derived from the live row and its last tool. */
		function islandThinkingPhase(t, row) {
			if (!row) return { active: false, phase: t("islandPhaseIdle") };
			if (row.status === "tool_running") {
				const tools = Array.isArray(row.recentTools) ? row.recentTools : [];
				const lastTool = tools.length ? tools[tools.length - 1] : null;
				const kind = lastTool ? islandToolKind(lastTool.name, islandToolDetailText(lastTool)) : "other";
				const key =
					kind === "run"
						? "islandPhaseRun"
						: kind === "edit" || kind === "write"
							? "islandPhaseEdit"
							: kind === "read"
								? "islandPhaseRead"
								: kind === "browse" || kind === "search"
									? "islandPhaseBrowse"
									: "islandPhaseWait";
				return { active: true, phase: t(key) };
			}
			if (row.status === "awaiting_approval" || row.status === "awaiting_input") return { active: true, phase: t("islandPhaseApproval") };
			if (row.status === "thinking") return { active: true, phase: t("islandPhaseWait") };
			if (row.status === "completed" || row.status === "cancelled") return { active: false, phase: t("islandPhaseDone") };
			if (row.status === "failed") return { active: false, phase: t("islandStatusFailed") };
			return { active: false, phase: t("islandPhaseIdle") };
		}

		function islandDecodeLiteral(raw) {
			const text = String(raw || "").trim();
			if (!text) return "";
			try {
				if (text[0] === '"' || text[0] === "'") return JSON.parse(text[0] === "'" ? '"' + text.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"') + '"' : text);
				if (text[0] === "\u0060" && text[text.length - 1] === "\u0060") {
					return text.slice(1, -1).replace(/\\\u0060/g, "\u0060").replace(/\\\\/g, "\\");
				}
			} catch (error) {
				/* escape decoding is best effort */
			}
			return text.replace(/^["'\u0060]|["'\u0060]$/g, "");
		}

		/** The step detail is already in the event payload: run_code edit calls
		 * carry the exact old_string/new_string. Parse those, never synthesize. */
		function islandStepDiff(tool) {
			if (!tool) return null;
			const text = islandToolDetailText(tool);
			if (!text) return null;
			const kind = islandToolKind(tool.name, text);
			if (kind !== "edit" && kind !== "write") return null;
			const literalSource = "(\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*')";
			const oldMatch = new RegExp("old_string\\s*:\\s*" + literalSource).exec(text);
			const newMatch = new RegExp("new_string\\s*:\\s*" + literalSource).exec(text);
			const pathMatch = new RegExp("(?:file_path|filePath|path)\\s*:\\s*" + literalSource).exec(text);
			const path = pathMatch ? islandDecodeLiteral(pathMatch[1]) : "";
			if (kind === "write") {
				const contentMatch = new RegExp("content\\s*:\\s*" + literalSource).exec(text);
				if (!contentMatch) return null;
				return { kind, path, before: "", after: islandDecodeLiteral(contentMatch[1]), truncated: Boolean(tool.detail && tool.detail.truncated) };
			}
			if (!oldMatch && !newMatch) return null;
			return {
				kind,
				path,
				before: oldMatch ? islandDecodeLiteral(oldMatch[1]) : "",
				after: newMatch ? islandDecodeLiteral(newMatch[1]) : "",
				truncated: Boolean(tool.detail && tool.detail.truncated)
			};
		}

		function islandDiffLines(before, after) {
			const a = String(before || "").split("\n");
			const b = String(after || "").split("\n");
			const n = a.length;
			const m = b.length;
			const ops = [];
			if (n * m > 250000) {
				a.forEach((text) => ops.push({ type: "del", text }));
				b.forEach((text) => ops.push({ type: "add", text }));
			} else {
				const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
				for (let i = n - 1; i >= 0; i -= 1) {
					for (let j = m - 1; j >= 0; j -= 1) {
						dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
					}
				}
				let i = 0;
				let j = 0;
				while (i < n && j < m) {
					if (a[i] === b[j]) {
						ops.push({ type: "same", text: a[i] });
						i += 1;
						j += 1;
					} else if (dp[i + 1][j] >= dp[i][j + 1]) {
						ops.push({ type: "del", text: a[i] });
						i += 1;
					} else {
						ops.push({ type: "add", text: b[j] });
						j += 1;
					}
				}
				while (i < n) ops.push({ type: "del", text: a[i++] });
				while (j < m) ops.push({ type: "add", text: b[j++] });
			}
			const keep = new Set();
			ops.forEach((op, index) => {
				if (op.type === "same") return;
				for (let k = Math.max(0, index - 2); k <= Math.min(ops.length - 1, index + 2); k += 1) keep.add(k);
			});
			const lines = [];
			let skipped = 0;
			ops.forEach((op, index) => {
				if (keep.has(index)) {
					if (skipped > 0) {
						lines.push({ type: "gap", text: "…" });
						skipped = 0;
					}
					lines.push(op);
				} else {
					skipped += 1;
				}
			});
			if (skipped > 0) lines.push({ type: "gap", text: "…" });
			let added = 0;
			let removed = 0;
			ops.forEach((op) => {
				if (op.type === "add") added += 1;
				if (op.type === "del") removed += 1;
			});
			return { lines: lines.slice(0, 180), added, removed };
		}

		function IslandConsole(props) {
			const { hostState, primary, t, lang, hostSub, onCollapse, settings } = props;
			const [now, setNow] = useState(() => new Date());
			const [fallbackWeather, setFallbackWeather] = useState(null);
			const [calendarOpen, setCalendarOpen] = useState(false);
			const [forecastOpen, setForecastOpen] = useState(false);
			const [selectedDay, setSelectedDay] = useState("");
			const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
			const calendarCache = useRef({ key: "", days: [] });
			useEffect(() => {
				const timer = setInterval(() => setNow(new Date()), 1000);
				return () => clearInterval(timer);
			}, []);
			const hostWeather = hostState && hostState.weather ? hostState.weather : null;
			const citySetting = String((settings && settings.islandWeatherCity) || "").trim();
			const city = citySetting && citySetting.toLowerCase() !== "auto" ? citySetting : "";
			// A host started before the city setting (or on a different network)
			// must not win over the configured city.
			const hostCity = String((hostWeather && hostWeather.city) || "").trim();
			const hostCityMatches = !city || !hostCity || hostCity.includes(city) || city.includes(hostCity);
			const hostUsable = Boolean(hostCityMatches && hostWeather && (hostWeather.status === "ready" || hostWeather.status === "stale"));
			// Prefer the configured city: network egress geolocates to Jiaxing while
			// the user is in Hangzhou. IP is only a fallback when no city is set.
			useEffect(() => {
				if (hostUsable) return undefined;
				let cancelled = false;
				const cacheKey = "dsh-liquid-glass.island.weather.v2";
				try {
					const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
					const fresh = cached && cached.weather && Date.now() - Number(cached.at || 0) < 1800000;
					const sameCity = !city || cached.city === city;
					if (fresh && sameCity) {
						setFallbackWeather(cached.weather);
						return undefined;
					}
				} catch (error) {
					/* private mode */
				}
				setFallbackWeather((previous) => {
					if (previous && previous.status === "ready" && (!city || previous.city === city)) return previous;
					return { enabled: true, status: "loading", city, region: "", source: "client", daily: [] };
				});
				const geocode = async (name) => {
					const url = "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(name) + "&count=5&language=zh&format=json";
					const response = await fetch(url, { cache: "no-store" });
					if (!response.ok) return null;
					const data = await response.json();
					const hit = Array.isArray(data.results) ? data.results[0] : null;
					if (!hit) return null;
					const latitude = Number(hit.latitude);
					const longitude = Number(hit.longitude);
					if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
					return {
						latitude,
						longitude,
						city: hit.name || name,
						region: [hit.admin1, hit.country].filter(Boolean).join(" · "),
						source: "city"
					};
				};
				const ipPlace = async () => {
					for (const provider of [
						{ url: "https://ipwho.is/", read: (data) => ({ latitude: data.latitude, longitude: data.longitude, city: data.city, region: [data.region, data.country].filter(Boolean).join(" · ") }) },
						{ url: "https://ipapi.co/json/", read: (data) => ({ latitude: data.latitude, longitude: data.longitude, city: data.city, region: [data.region, data.country_name].filter(Boolean).join(" · ") }) }
					]) {
						try {
							const response = await fetch(provider.url, { cache: "no-store" });
							if (!response.ok) continue;
							const place = provider.read(await response.json());
							if (Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude))) {
								return { ...place, source: "ip" };
							}
						} catch (error) {
							/* try the next provider */
						}
					}
					return null;
				};
				const load = async () => {
					try {
						const place = city ? await geocode(city) : await ipPlace();
						if (!place) {
							if (!cancelled) setFallbackWeather({ enabled: true, status: "error", city, region: "", source: "client", daily: [] });
							return;
						}
						const url =
							"https://api.open-meteo.com/v1/forecast?latitude=" +
							Number(place.latitude).toFixed(4) +
							"&longitude=" +
							Number(place.longitude).toFixed(4) +
							"&current=temperature_2m,apparent_temperature,is_day,weather_code,relative_humidity_2m,wind_speed_10m,precipitation" +
							"&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max" +
							"&timezone=auto&forecast_days=7";
						const response = await fetch(url, { cache: "no-store" });
						if (!response.ok) throw new Error("forecast " + response.status);
						const data = await response.json();
						const current = data.current || {};
						const daily = data.daily || {};
						const dates = Array.isArray(daily.time) ? daily.time : [];
						const dailyList = dates.slice(0, 7).map((date, index) => ({
							date,
							weatherCode: Array.isArray(daily.weather_code) ? daily.weather_code[index] : null,
							highC: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[index] : null,
							lowC: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[index] : null,
							precipProb: Array.isArray(daily.precipitation_probability_max) ? daily.precipitation_probability_max[index] : null,
							sunrise: Array.isArray(daily.sunrise) ? daily.sunrise[index] : "",
							sunset: Array.isArray(daily.sunset) ? daily.sunset[index] : "",
							uv: Array.isArray(daily.uv_index_max) ? daily.uv_index_max[index] : null
						}));
						const weather = {
							enabled: true,
							status: "ready",
							city: place.city || city || "",
							region: place.region || "",
							source: place.source,
							latitude: Number(place.latitude),
							longitude: Number(place.longitude),
							timezone: data.timezone || "",
							temperatureC: current.temperature_2m,
							apparentC: current.apparent_temperature,
							humidity: current.relative_humidity_2m,
							windKph: current.wind_speed_10m,
							precipitationMm: current.precipitation,
							weatherCode: current.weather_code,
							isDay: current.is_day === 1,
							highC: dailyList[0] ? dailyList[0].highC : null,
							lowC: dailyList[0] ? dailyList[0].lowC : null,
							daily: dailyList,
							observedAt: current.time ? Date.parse(current.time) : Date.now(),
							fetchedAt: Date.now()
						};
						if (cancelled) return;
						setFallbackWeather(weather);
						try {
							localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), city, weather }));
						} catch (error) {
							/* private mode */
						}
					} catch (error) {
						if (!cancelled) {
							setFallbackWeather((previous) => previous && previous.status === "ready" ? previous : { enabled: true, status: "error", city, region: "", source: "client", daily: [] });
						}
					}
				};
				load();
				const timer = setInterval(load, 1800000);
				return () => {
					cancelled = true;
					clearInterval(timer);
				};
			}, [hostUsable, city]);
			const tag = islandLocaleTag(lang);
			let time = "";
			try {
				const parts = new Intl.DateTimeFormat("en-GB", {
					hour: "2-digit",
					minute: "2-digit",
					second: "2-digit",
					hourCycle: "h23"
				}).formatToParts(now);
				time = ["hour", "minute", "second"].map((type) => parts.find((part) => part.type === type)?.value || "00").join(":");
			} catch (error) {
				time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((value) => String(value).padStart(2, "0")).join(":");
			}
			const hm = time.length >= 5 ? time.slice(0, 5) : time;
			const sec = time.length >= 8 ? time.slice(6, 8) : "";
			let date = "";
			let weekday = "";
			try {
				date = new Intl.DateTimeFormat(tag, { year: "numeric", month: "long", day: "numeric" }).format(now);
				weekday = new Intl.DateTimeFormat(tag, { weekday: "long" }).format(now);
			} catch (error) {
				date = now.toLocaleDateString();
			}
			const lunar = islandLunarText(lang, now);
			const weather = hostUsable ? hostWeather : fallbackWeather;
			const weatherView = islandWeatherView(weather);
			const forecastDays = islandWeatherDailyList(weather);
			const today = islandTodayTokens(hostState, primary);
			const balanceRaw = hostState ? hostState.apiBalance : null;
			const balance =
				typeof balanceRaw === "number"
					? balanceRaw
					: balanceRaw && typeof balanceRaw === "object" && Number.isFinite(Number(balanceRaw.amount))
						? Number(balanceRaw.amount)
						: null;
			const currency = (balanceRaw && typeof balanceRaw === "object" && balanceRaw.currency) || (hostState && hostState.currency) || "CNY";
			const peakSchedule = islandPeakSchedule(now);
			const peak = peakSchedule.peak;
			const peakWait = islandPeakWaitText(peakSchedule.nextMinutes);
			const todayKey = islandDateKey(now);
			const selected = selectedDay || todayKey;
			const calendarKey = islandDateKey(calendarMonth) + "|" + lang;
			if (calendarOpen && calendarCache.current.key !== calendarKey) {
				calendarCache.current = { key: calendarKey, days: islandCalendarDays(calendarMonth, now, lang) };
			}
			const calendarDays = calendarCache.current.days;
			const selectedCell = calendarDays.find((day) => day.key === selected) || null;
			let selectedText = "";
			if (selectedCell) {
				try {
					selectedText = new Intl.DateTimeFormat(tag, { month: "long", day: "numeric", weekday: "long" }).format(selectedCell.date);
				} catch (error) {
					selectedText = selectedCell.key;
				}
			}
			const shiftMonth = (delta) => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + delta, 1));
			const toggleCalendar = () => {
				setForecastOpen(false);
				setCalendarOpen((value) => !value);
			};
			const toggleForecast = () => {
				setCalendarOpen(false);
				setForecastOpen((value) => !value);
			};
			const weatherReady = Boolean(weather && (weather.status === "ready" || weather.status === "stale"));
			const weatherBits = weather && weatherReady ? [
				Number.isFinite(Number(weather.apparentC)) ? t("islandFeels") + " " + Math.round(Number(weather.apparentC)) + "°" : "",
				Number.isFinite(Number(weather.humidity)) ? t("islandHumidity") + " " + Math.round(Number(weather.humidity)) + "%" : "",
				Number.isFinite(Number(weather.windKph)) ? t("islandWind") + " " + Math.round(Number(weather.windKph)) + " km/h" : ""
			].filter(Boolean) : [];
			const calendarPop = calendarOpen && h(
				"div",
				{ className: "li2-calendar", onClick: (event) => event.stopPropagation() },
				h(
					"div",
					{ className: "li2-cal-head" },
					h("button", { type: "button", className: "li2-cal-nav", title: "Previous month", onClick: () => shiftMonth(-1) }, "‹"),
					h("b", null, islandCalendarTitle(calendarMonth, lang)),
					h("button", { type: "button", className: "li2-cal-nav", title: "Next month", onClick: () => shiftMonth(1) }, "›")
				),
				h(
					"div",
					{ className: "li2-cal-week", "aria-hidden": "true" },
					islandWeekdayLabels(lang).map((label, index) => h("span", { key: index }, label))
				),
				h(
					"div",
					{ className: "li2-cal-grid" },
					calendarDays.map((day) =>
						h(
							"button",
							{
								key: day.key,
								type: "button",
								className: "li2-cal-day",
								"data-outside": day.inMonth ? "false" : "true",
								"data-today": day.today ? "true" : "false",
								"data-weekend": day.weekend ? "true" : "false",
								"data-selected": day.key === selected ? "true" : "false",
								"aria-label": day.key,
								onClick: () => setSelectedDay(day.key)
							},
							h("b", null, String(day.date.getDate())),
							day.lunar ? h("small", null, day.lunar) : null
						)
					)
				),
				h(
					"div",
					{ className: "li2-cal-foot" },
					h("span", null, selectedText),
					h(
						"button",
						{
							type: "button",
							className: "li2-cal-today",
							onClick: () => {
								setSelectedDay(todayKey);
								setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
							}
						},
						t("islandCalendarToday")
					)
				)
			);
			const forecastPop = forecastOpen && h(
				"div",
				{ className: "li2-forecast", onClick: (event) => event.stopPropagation() },
				h(
					"div",
					{ className: "li2-forecast-head" },
					h("div", null, h("b", null, (weather && weather.city) || city || t("islandWeather")), h("small", null, (weather && weather.region) || "")),
					h("button", { type: "button", className: "li2-cal-nav", title: t("islandCollapse"), onClick: () => setForecastOpen(false) }, "×")
				),
				weatherReady && weatherView
					? h(
							"div",
							{ className: "li2-forecast-now" },
							h("i", { "aria-hidden": "true" }, weatherView.glyph),
							h("b", null, Number.isFinite(Number(weather.temperatureC)) ? Math.round(Number(weather.temperatureC)) + "°" : "—"),
							h("div", null, weatherBits.length ? h("span", null, weatherBits.join(" · ")) : null, h("small", null, weatherView.title || ""))
						)
					: h("div", { className: "li2-forecast-empty" }, weather && weather.status === "loading" ? t("islandWeatherLoading") : t("islandWeatherEmpty")),
				forecastDays.length
					? h(
							"div",
							{ className: "li2-forecast-days" },
							forecastDays.map((day, index) => h(
								"div",
								{ key: day.date || index, className: "li2-forecast-day", "data-today": index === 0 ? "true" : "false" },
								h("span", { className: "li2-forecast-name" }, islandWeatherDayLabel(index, day.date, lang, t)),
								h("i", { "aria-hidden": "true" }, islandWeatherGlyph(day.code, true)),
								h("b", null, (Number.isFinite(Number(day.highC)) ? Math.round(Number(day.highC)) : "—") + "°"),
								h("small", null, (Number.isFinite(Number(day.lowC)) ? Math.round(Number(day.lowC)) : "—") + "°"),
								h("em", null, Number.isFinite(Number(day.precipProb)) && Number(day.precipProb) > 0 ? "☂ " + Math.round(Number(day.precipProb)) + "%" : "")
							))
						)
					: null
			);
			const thinking = islandThinkingPhase(t, primary);
			return h(
				"div",
				{ className: "li2-head li2-console li2-console--lock", "data-open": calendarOpen || forecastOpen ? "true" : "false" },
				h(
					"div",
					{ className: "li2-console-main" },
					h(
						"button",
						{
							type: "button",
							className: "li2-lock-date",
							title: t("islandCalendar"),
							"aria-expanded": calendarOpen ? "true" : "false",
							onClick: toggleCalendar
						},
						h("span", { className: "li2-cal-icon", "aria-hidden": "true" }),
						h("span", null, date),
						h("span", { className: "li2-console-week" }, weekday),
						lunar ? h("em", null, "农历 " + lunar) : null
					),
					h(
						"div",
						{ className: "li2-lock-clock", role: "timer", "aria-label": time, title: time },
						h("b", { className: "li2-lock-hm" }, hm),
						sec ? h("span", { className: "li2-lock-sec" }, sec) : null
					),
					h(
						"div",
						{ className: "li2-console-meta" },
						h(
							"span",
							{ className: "li2-chip li2-chip--peak", "data-peak": peak ? "true" : "false", title: t("islandPeakHint") },
							peak ? t("islandPeak") : t("islandOffPeak"),
							peakWait ? h("em", { className: "li2-chip-wait" }, " · " + peakWait) : null
						),
						h(
							"span",
							{ className: "li2-chip li2-chip--balance", title: t("islandApiBalanceHint") },
							t("islandApiBalance") + " " + (balance !== null ? islandMoney(balance, currency, lang) : "—")
						),
						h("span", { className: "li2-chip li2-console-used" }, t("islandDeckUsed") + " " + islandFormatTokens(today)),
						weatherView
							? h(
									"button",
									{ type: "button", className: "li2-chip li2-weather li2-chip--weather", title: weatherView.title || t("islandWeatherForecast"), "aria-expanded": forecastOpen ? "true" : "false", onClick: toggleForecast },
									h("i", { "aria-hidden": "true" }, weatherView.glyph),
									h("span", null, weatherView.text),
									h("em", { "aria-hidden": "true" }, "⌄")
								)
							: h("span", { className: "li2-chip li2-weather li2-weather--none li2-chip--weather" }, t("islandWeatherEmpty"))
					)
				),
				h(
					"div",
					{
						className: "li2-thinking",
						"data-active": thinking.active ? "true" : "false",
						"data-status": primary ? primary.status : "idle",
						title: primary ? primary.title : ""
					},
					h("span", { className: "li2-thinking-box", "aria-hidden": "true" }),
					primary ? h("span", { className: "li2-thinking-label" }, t("islandStatusThinking") + ":") : null,
					h("span", { className: "li2-thinking-phase" }, thinking.phase),
					primary ? h("span", { className: "li2-thinking-conv" }, "(" + islandShort(primary.title, 30) + ")") : null
				),
				h(
					"div",
					{ className: "li2-lock-dock" },
					h(
						"button",
						{
							type: "button",
							className: "li2-lock-orb",
							title: t("islandCalendar"),
							"aria-label": t("islandCalendar"),
							"aria-expanded": calendarOpen ? "true" : "false",
							"data-active": calendarOpen ? "true" : "false",
							onClick: toggleCalendar
						},
						h("span", { className: "li2-lock-orb-icon li2-lock-orb-icon--cal", "aria-hidden": "true" }, h("span", { className: "li2-cal-icon" }))
					),
					h(
						"button",
						{
							type: "button",
							className: "li2-lock-orb",
							title: t("islandWeatherForecast"),
							"aria-label": t("islandWeatherForecast"),
							"aria-expanded": forecastOpen ? "true" : "false",
							"data-active": forecastOpen ? "true" : "false",
							onClick: toggleForecast
						},
						h("span", { className: "li2-lock-orb-icon li2-lock-orb-icon--weather", "aria-hidden": "true" }, weatherView ? weatherView.glyph : "☁")
					)
				),
				h(
					"button",
					{ type: "button", className: "li2-close", title: t("islandCollapse"), "aria-label": t("islandCollapse"), onClick: onCollapse },
					h("span", { "aria-hidden": "true" }, "×")
				),
				calendarPop,
				forecastPop
			);
		}

		/** Scroll mode is one conversation per viewport, not another compact
		 * list: the card fills the deck height and follows the hand-drawn
		 * console (status, tokens, approval, prev/current step, context). */
		function IslandV2DeckCard(props) {
			const { row, t, onOpen, index, total, lang, offset } = props;
			const [stepDetail, setStepDetail] = useState(null);
			const usage = row.usage || {};
			const context = row.context || {};
			const tools = Array.isArray(row.recentTools) ? row.recentTools : [];
			const lastTool = tools.length ? tools[tools.length - 1] : null;
			const prevTool = tools.length > 1 ? tools[tools.length - 2] : null;
			const stepLabel = row.currentStep && row.currentStep.label ? row.currentStep.label : "";
			const input = Number(usage.inputTokens) || 0;
			const output = Number(usage.outputTokens) || 0;
			const hit = Number(usage.cacheReadTokens) || 0;
			const miss = (Number(usage.uncachedInputTokens) || 0) + (Number(usage.cacheWriteTokens) || 0);
			const window = Number(context.window) || 0;
			const used = Number(context.used) || input + output;
			const totalTokens = input + output;
			const remaining = window > 0 ? Math.max(0, window - used) : 0;
			const ratio = window > 0 ? Math.min(1, Math.max(0, used / window)) : 0;
			const pending = row.pending || null;
			const detail = islandApprovalDetail(row, pending);
			const reason = islandApprovalReason(row, pending, lang);
			const pendingApproval = Boolean(pending || row.approval);
			const approvalLine = pendingApproval
				? reason || (detail && detail.text ? detail.text.split(/\r?\n/).map((part) => part.trim()).find(Boolean) || "" : "")
				: "";
			const approvalTool = (pending && pending.toolName) || (row.approval && row.approval.toolName) || "";
			const active = row.status === "thinking" || row.status === "tool_running";
			const stepAttrs = (tool, label, extraClass) => {
				const attrs = { className: "li2-deck-step" + (extraClass ? " " + extraClass : "") };
				const diff = islandStepDiff(tool);
				if (diff && (diff.before || diff.after)) {
					attrs["data-detail"] = "true";
					attrs.role = "button";
					attrs.tabIndex = offset === 0 || offset === undefined ? 0 : -1;
					attrs.title = t("islandDiffTitle");
					attrs.onClick = (event) => {
						event.stopPropagation();
						setStepDetail({ label, diff });
					};
					attrs.onKeyDown = (event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							event.stopPropagation();
							setStepDetail({ label, diff });
						}
					};
				}
				return attrs;
			};
			const onKeyDown = (event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					onOpen(row.id);
				}
			};
			const diffView = stepDetail ? islandDiffLines(stepDetail.diff.before, stepDetail.diff.after) : null;
			return h(
				"article",
				{
					className: "li2-deck-card",
					"data-status": row.status,
					"data-current": row.isCurrent ? "true" : "false",
					role: "button",
					tabIndex: offset === 0 || offset === undefined ? 0 : -1,
					"aria-label": row.title,
					onClick: () => onOpen(row.id),
					onKeyDown
				},
				h(
					"div",
					{ className: "li2-deck-head" },
					h("span", { className: "li2-deck-index" }, String(index + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0")),
					h(IslandDot, { tone: active ? "active" : row.status }),
					h("span", { className: "li2-deck-status" }, islandStatusLabel(t, row)),
					row.isCurrent ? h("span", { className: "li2-tag" }, t("islandCurrent")) : null,
					h("span", { className: "li2-deck-head-tokens" }, t("islandDeckUsed") + " " + islandFormatTokens(used)),
					window ? h("span", { className: "li2-deck-head-left" }, t("islandDeckLeft") + " " + islandFormatTokens(remaining)) : null
				),
				h("div", { className: "li2-deck-title" }, row.title),
				h("div", { className: "li2-deck-summary" }, h("span", { className: "li2-deck-sub" }, islandStepSummary(row, t, lastTool))),
				h(
					"div",
					{ className: "li2-deck-context" },
					h("div", { className: "li2-deck-bar" }, h("i", { style: { width: Math.round(ratio * 100) + "%" } })),
					h("span", null, t("islandDeckUsed") + " " + islandFormatTokens(used) + (window ? " / " + islandFormatTokens(window) : "")),
					window ? h("span", null, t("islandDeckLeft") + " " + islandFormatTokens(Math.max(0, window - used))) : null
				),
				h(
					"div",
					{ className: "li2-deck-metrics" },
					h("span", null, h("small", null, t("islandDeckTotal")), h("b", null, islandFormatTokens(totalTokens))),
					h("span", null, h("small", null, t("islandDeckInput")), h("b", null, islandFormatTokens(input))),
					h("span", null, h("small", null, t("islandDeckOutput")), h("b", null, islandFormatTokens(output))),
					h("span", null, h("small", null, t("islandCacheHit")), h("b", null, islandFormatTokens(hit))),
					h("span", null, h("small", null, t("islandDeckCacheMiss")), h("b", null, islandFormatTokens(miss)))
				),
				h(
					"div",
					{ className: "li2-deck-steps" },
					h(
						"div",
						stepAttrs(prevTool, t("islandDeckPrev")),
						h("span", { className: "li2-deck-label" }, t("islandDeckPrev")),
						h("span", { className: "li2-deck-copy" }, h("b", null, islandDeckStep(prevTool, t).label), h("small", null, islandDeckStep(prevTool, t).target))
					),
					h(
						"div",
						stepAttrs(lastTool, t("islandDeckNow"), "li2-deck-step--now"),
						h("span", { className: "li2-deck-label" }, t("islandDeckNow")),
						h(
							"span",
							{ className: "li2-deck-copy" },
							h("b", null, lastTool ? islandDeckStep(lastTool, t).label : stepLabel || "—"),
							h("small", null, lastTool ? islandDeckStep(lastTool, t).target : "")
						)
					)
				),
				pendingApproval
					? h(
							"div",
							{ className: "li2-deck-approval", "data-pending": "true" },
							h("span", { className: "li2-deck-label" }, t("islandApprovalTitle")),
							h(
								"span",
								{ className: "li2-deck-copy" },
								h("b", null, approvalTool || "—"),
								h("small", null, approvalLine ? islandShort(approvalLine, 96) : t("islandDeckNoApproval"))
							)
						)
					: null,
				h(
					"div",
					{ className: "li2-deck-foot" },
					h("span", null, t("islandTurn") + " " + (row.turn || 0) + " · " + t("islandContext") + " " + (window ? Math.round(ratio * 100) + "%" : "—")),
					total > 1 ? h("span", { className: "li2-deck-hint" }, "↕ " + t("islandDeckScroll")) : null
				),
				stepDetail && diffView
					? h(
							"div",
							{
								className: "li2-deck-diff",
								role: "dialog",
								"aria-label": t("islandDiffTitle"),
								onClick: (event) => event.stopPropagation(),
								onKeyDown: (event) => event.stopPropagation()
							},
							h(
								"div",
								{ className: "li2-deck-diff-head" },
								h("div", null, h("b", null, stepDetail.label), h("small", null, stepDetail.diff.path || "")),
								h(
									"button",
									{
										type: "button",
										className: "li2-deck-diff-close",
										"aria-label": t("islandCollapse"),
										onClick: (event) => {
											event.stopPropagation();
										setStepDetail(null);
									}
									},
									"×"
								)
							),
							h(
								"div",
								{ className: "li2-deck-diff-body" },
								diffView.lines.length
									? diffView.lines.map((line, lineIndex) =>
										h(
											"div",
											{ key: lineIndex, className: "li2-diff-line", "data-type": line.type },
											h("span", { className: "li2-diff-mark", "aria-hidden": "true" }, line.type === "add" ? "+" : line.type === "del" ? "-" : ""),
											h("code", null, line.text || " ")
										)
									)
									: h("p", { className: "li2-empty" }, t("islandDiffEmpty"))
							),
							h(
								"div",
								{ className: "li2-deck-diff-foot" },
								h("span", { "data-type": "add" }, "+" + diffView.added + " " + t("islandDiffAdded")),
								h("span", { "data-type": "del" }, "-" + diffView.removed + " " + t("islandDiffRemoved")),
								stepDetail.diff.truncated ? h("span", null, "…") : null
							)
						)
					: null
			);
		}

		function islandDeckDistance(index, position, total) {
			if (total <= 1) return 0;
			let distance = index - position;
			distance = ((distance % total) + total) % total;
			if (distance > total / 2) distance -= total;
			else if (distance < -total / 2) distance += total;
			return distance;
		}

		/** Continuous face pose on the prism. The front face is square to the
		 * viewer; neighbours rotate away above/below and fade as they leave. */
		function islandDeckFaceStyle(distance) {
			const absolute = Math.abs(distance);
			const near = Math.min(1, absolute);
			const far = Math.max(0, absolute - 1);
			const sign = distance < 0 ? -1 : 1;
			const y = sign * (58 * near + 52 * far);
			const z = -(90 * near + 90 * far);
			const rotate = -sign * (62 * near + 18 * far);
			const scale = 1 - 0.1 * near - 0.1 * far;
			return {
				display: absolute <= 2.02 ? "block" : "none",
				transform: "translate3d(0, " + y.toFixed(2) + "%, " + z.toFixed(2) + "px) rotateX(" + rotate.toFixed(2) + "deg) scale(" + scale.toFixed(3) + ")",
				opacity: Math.max(0, 1 - 0.72 * near - 0.28 * far),
				filter: "brightness(" + Math.max(0.5, 1 - 0.28 * near - 0.2 * far).toFixed(2) + ")",
				zIndex: 10 - Math.round(absolute * 4)
			};
		}

		/** A weighted polyhedral wheel. A wheel notch is an impulse, not a step:
		 * velocity carries the prism through several faces, friction slows it, and
		 * a magnetic spring settles on the nearest face. The faces are a cycle, so
		 * the last one rotates into the first without a seam. */
		function IslandV2Deck(props) {
			const { rows, t, onOpen, lang, tall, motion } = props;
			const motionLevel = typeof motion === "string" ? motion : "full";
			const total = rows.length;
			const initialId = (rows.find((row) => row.isCurrent) || rows[0] || {}).id || "";
			const initialIndex = Math.max(0, rows.findIndex((row) => row.id === initialId));
			const [activeId, setActiveId] = useState(initialId);
			const activeRef = useRef(initialId);
			const rowsRef = useRef(rows);
			const rootRef = useRef(null);
			const faceRefs = useRef(new Map());
			const positionRef = useRef(initialIndex);
			const velocityRef = useRef(0);
			const rafRef = useRef(0);
			const lastFrameRef = useRef(0);
			const lastWheelRef = useRef(0);
			rowsRef.current = rows;
			const activeIndex = Math.max(0, rows.findIndex((row) => row.id === activeId));

			function applyFaces(position) {
				const list = rowsRef.current;
				const count = list.length;
				for (let index = 0; index < count; index += 1) {
					const node = faceRefs.current.get(list[index].id);
					if (!node) continue;
					const distance = islandDeckDistance(index, position, count);
					const style = islandDeckFaceStyle(distance);
					node.style.display = style.display;
					node.style.transform = style.transform;
					node.style.opacity = String(style.opacity);
					node.style.filter = style.filter;
					node.style.zIndex = String(style.zIndex);
					const front = Math.abs(distance) < 0.5;
					node.style.pointerEvents = front ? "auto" : "none";
					node.setAttribute("aria-hidden", front ? "false" : "true");
				}
			}

			function settleTo(position) {
				const list = rowsRef.current;
				const count = list.length;
				if (!count) return;
				const target = ((Math.round(position) % count) + count) % count;
				positionRef.current = target;
				velocityRef.current = 0;
				applyFaces(target);
				const row = list[target];
				if (row && row.id !== activeRef.current) {
					activeRef.current = row.id;
					setActiveId(row.id);
				}
			}

			function frame(now) {
				rafRef.current = 0;
				const list = rowsRef.current;
				if (list.length < 2) {
					settleTo(positionRef.current);
					return;
				}
				const previous = lastFrameRef.current;
				lastFrameRef.current = now;
				const dt = previous ? Math.min(0.05, Math.max(0.001, (now - previous) / 1000)) : 1 / 60;
				let velocity = velocityRef.current;
				let position = positionRef.current;
				const target = Math.round(position);
				const idleFor = now - lastWheelRef.current;
				if (idleFor > 90 && Math.abs(velocity) < 3.4) {
					velocity += (target - position) * 36 * dt;
					velocity *= Math.pow(0.86, dt * 60);
				} else {
					velocity *= Math.pow(0.9, dt * 60);
				}
				if (Math.abs(velocity) > 30) velocity = Math.sign(velocity) * 30;
				position += velocity * dt;
				if (!Number.isFinite(position)) position = target;
				positionRef.current = position;
				velocityRef.current = velocity;
				applyFaces(position);
				if (Math.abs(velocity) < 0.035 && Math.abs(target - position) < 0.004) {
					settleTo(target);
					return;
				}
				rafRef.current = requestAnimationFrame(frame);
			}

			function kick(amount) {
				const list = rowsRef.current;
				if (list.length < 2 || !amount) return;
				const reduced =
					typeof window !== "undefined" &&
					typeof window.matchMedia === "function" &&
					window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
					motionLevel !== "full";
				if (reduced) {
					jumpTo(Math.round(positionRef.current) + Math.sign(amount));
					return;
				}
				const now = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
				const rapid = now - lastWheelRef.current < 70;
				lastWheelRef.current = now;
				const impulse = amount * 0.075 * (rapid ? 1.18 : 1);
				velocityRef.current = Math.max(-30, Math.min(30, velocityRef.current + impulse));
				if (!rafRef.current && typeof requestAnimationFrame === "function") {
					lastFrameRef.current = 0;
					rafRef.current = requestAnimationFrame(frame);
				}
			}

			function jumpTo(index) {
				if (rafRef.current) {
					cancelAnimationFrame(rafRef.current);
					rafRef.current = 0;
				}
				const list = rowsRef.current;
				const count = list.length;
				if (!count) return;
				const target = ((Math.round(index) % count) + count) % count;
				positionRef.current = target;
				velocityRef.current = 0;
				applyFaces(target);
				const row = list[target];
				if (row && row.id !== activeRef.current) {
					activeRef.current = row.id;
					setActiveId(row.id);
				}
			}

			useEffect(() => {
				applyFaces(positionRef.current);
				return () => {
					if (rafRef.current) cancelAnimationFrame(rafRef.current);
					rafRef.current = 0;
				};
			}, []);

			useEffect(() => {
				const list = rowsRef.current;
				if (!list.length) return;
				let index = list.findIndex((row) => row.id === activeRef.current);
				if (index < 0) {
					index = 0;
					activeRef.current = list[0].id;
					setActiveId(list[0].id);
				}
				if (!rafRef.current) {
					positionRef.current = index;
					applyFaces(index);
				}
			}, [rows]);

			useEffect(() => {
				const node = rootRef.current;
				if (!node || total < 2) return undefined;
				const onWheel = (event) => {
					if (event.ctrlKey) return;
					event.preventDefault();
					const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
					if (!raw) return;
					const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1;
					kick(raw * unit);
				};
				node.addEventListener("wheel", onWheel, { passive: false });
				return () => node.removeEventListener("wheel", onWheel);
			}, [total]);

			const onKeyDown = (event) => {
				if (event.key === "ArrowDown" || event.key === "PageDown") {
					event.preventDefault();
					kick(110);
				} else if (event.key === "ArrowUp" || event.key === "PageUp") {
					event.preventDefault();
					kick(-110);
				} else if (event.key === "Home") {
					event.preventDefault();
					jumpTo(0);
				} else if (event.key === "End") {
					event.preventDefault();
					jumpTo(total - 1);
				}
			};

			return h(
				"div",
				{
					className: "li2-deck",
					role: "list",
					"aria-label": t("islandSessions"),
					"data-tall": tall ? "true" : "false",
					ref: rootRef,
					onKeyDown
				},
				h(
					"div",
					{ className: "li2-deck-stage" },
					rows.map((row, index) => {
						const distance = islandDeckDistance(index, activeIndex, total);
						const style = islandDeckFaceStyle(distance);
						const front = Math.abs(distance) < 0.5;
						return h(
							"div",
							{
								key: row.id,
								className: "li2-deck-face",
								"data-offset": Math.round(distance),
								"aria-hidden": front ? "false" : "true",
								style: {
									display: style.display,
									transform: style.transform,
									opacity: style.opacity,
									filter: style.filter,
									zIndex: style.zIndex,
									pointerEvents: front ? "auto" : "none",
									willChange: "transform, opacity, filter"
								},
								ref: (node) => {
									if (node) faceRefs.current.set(row.id, node);
									else faceRefs.current.delete(row.id);
								}
							},
							h(IslandV2DeckCard, { row, t, onOpen, index, total, lang, offset: front ? 0 : 1 })
						);
					})
				)
			);
		}

		function IslandV2Runtime(props) {
			const { tab, onTab, t, hostState, primary } = props;
			const tabs = [
				["usage", t("islandUsage")],
				["system", t("islandSystem")],
				["capabilities", t("islandCapabilities")]
			];
			return h(
				"div",
				{ className: "li2-runtime" },
				h(
					"div",
					{ className: "li2-tabs", role: "tablist", "aria-label": t("islandRuntime") },
					tabs.map((entry) =>
						h(
							"button",
							{
								key: entry[0],
								type: "button",
								role: "tab",
								"aria-selected": tab === entry[0] ? "true" : "false",
								className: "li2-tab",
								"data-active": tab === entry[0] ? "true" : "false",
								onClick: () => onTab(entry[0])
							},
							entry[1]
						)
					)
				),
				h(
					"div",
					{ className: "li2-runtime-body", role: "tabpanel" },
					tab === "usage"
						? h(IslandUsageCard, { state: hostState, primary, t })
						: tab === "system"
							? h(IslandSystemCard, { system: hostState ? hostState.system : null, t })
							: h(IslandCapabilitiesCard, { t })
				)
			);
		}

		function IslandPanel(props) {
			const { t, rows, counts, focus, actions, hostState, snapshot, now, onOpen, onCollapse, onOpenPanel, applySettings, lang, approvalTimeoutMs, settings } = props;
			const [runtimeTab, setRuntimeTab] = useState("usage");
			const [showIdle, setShowIdle] = useState(false);
			// 默认锁屏主视觉: 只挂 IslandConsole + 极简状态; quota/messages 才展开原 li2-body.
			const [panelMode, setPanelMode] = useState("lock");
			const CARD_MODE_KEY = "dsh-liquid-glass.island.cardmode.v1";
			const [cardMode, setCardMode] = useState(() => {
				try {
					const saved = typeof localStorage !== "undefined" ? localStorage.getItem(CARD_MODE_KEY) : "";
					return saved === "scroll" || saved === "group" ? saved : "all";
				} catch (error) {
					return "all";
				}
			});
			const chooseCardMode = (mode) => {
				setCardMode(mode);
				try {
					if (typeof localStorage !== "undefined") localStorage.setItem(CARD_MODE_KEY, mode);
				} catch (error) {
					/* private mode: the choice simply lasts for this mount */
				}
			};
			const pendingApprovals = rows.filter((row) => row.pending && row.pending.kind === "approval");
			const pendingQuestions = rows.filter((row) => row.pending && (row.pending.kind === "question" || row.pending.kind === "plan-review"));
			const hostOnlyApprovals = rows.filter((row) => row.status === "awaiting_approval" && !row.pending);
			// A pending decision is an action surface, not a session row. Keeping it
			// out of the list avoids the same session appearing twice while the
			// decision card is on screen.
			const decisionIds = new Set(pendingApprovals.concat(pendingQuestions, hostOnlyApprovals).map((row) => row.id));
			const sessionRows = rows.filter((row) => !decisionIds.has(row.id));
			const hero =
				sessionRows.find((row) => row.status === "tool_running" || row.status === "thinking") ||
				sessionRows.find((row) => row.isCurrent) ||
				sessionRows.find((row) => row.status === "failed" || row.completionUnread) ||
				sessionRows[0] ||
				null;
			const activeRows = sessionRows.filter(
				(row) =>
					row.id !== (hero && hero.id) &&
					(row.status === "thinking" || row.status === "tool_running" || row.status === "failed" || row.completionUnread || row.isCurrent)
			);
			const idleRows = sessionRows.filter((row) => row.id !== (hero && hero.id) && !activeRows.includes(row));
			const deckRows = sessionRows.slice(0, 12);
			const deckNeedsRoom = deckRows.some((row) => row.pending || row.approval || row.status === "awaiting_approval");
			const decisionCount = pendingApprovals.length + pendingQuestions.length + hostOnlyApprovals.length;
			const focusOn = Boolean(focus && focus.config && focus.config.enabled);
			const visibleIdle = showIdle ? idleRows.slice(0, 8) : [];
			const primary = sessionRows.find((row) => row.context) || hero || rows[0] || null;
			const hostSub = hostState
				? t("islandHost") + " " + String(hostState.hostId || "").slice(0, 8)
				: snapshot && snapshot.phase === "idle"
					? t("islandConnecting")
					: t("islandOffline");
			const lockStatus =
				(primary ? islandStatusLabel(t, primary) + " · " + islandShort(primary.title, 20) : "") +
				(decisionCount
					? (primary ? " · " : "") + decisionCount + " " + t("islandAwaiting")
					: counts.active
						? (primary ? " · " : "") + counts.active + " " + t("islandRunning")
						: counts.total
							? (primary ? " · " : "") + counts.total + " " + t("islandSessions")
							: primary
								? ""
								: t("islandIdle"));
			const runningRows = [hero].concat(activeRows).filter(Boolean);
			const renderSessionList = (items, extraClass) =>
				items && items.length
					? h(
							"div",
							{ className: "li2-session-list" + (extraClass ? " " + extraClass : "") },
							items.map((row) => h(IslandV2SessionRow, { key: row.id, row, t, onOpen }))
						)
					: null;
			const sessionHead = (label, count) =>
				h(
					"div",
					{ className: "li2-section-head" },
					h("span", { className: "li2-section-title" }, label),
					typeof count === "number" ? h("span", { className: "li2-section-count" }, count) : null
				);
			return h(
				"div",
				{ className: "lg-island-panel lg-island-panel-v2", role: "dialog", "aria-label": t("islandTitle"), "data-card-mode": cardMode, "data-panel-mode": panelMode },
				h(IslandConsole, { hostState, primary, t, lang, hostSub, onCollapse, settings }),
				panelMode === "lock"
					? h(
							"div",
							{ className: "li2-lock-minimal" },
							h(
								"div",
								{ className: "li2-lock-minimal-row" },
								h("span", {
									className: "li2-lock-status-dot",
									"data-tone": decisionCount ? "warn" : counts.active ? "active" : "idle",
									"aria-hidden": "true"
								}),
								h("span", { className: "li2-lock-minimal-text" }, lockStatus)
							),
							h(
								"div",
								{ className: "li2-lock-mini-actions" },
								h(
									"button",
									{ type: "button", className: "li2-lock-mini-btn", onClick: () => setPanelMode("quota") },
									t("islandUsage")
								),
								h(
									"button",
									{ type: "button", className: "li2-lock-mini-btn", onClick: () => setPanelMode("messages") },
									t("islandSessions")
								)
							)
						)
					: h(
							"div",
							{ className: "li2-panel-modes", role: "group", "aria-label": t("islandTitle") },
							h(
								"button",
								{ type: "button", className: "li2-panel-mode", "data-active": panelMode === "quota" ? "true" : "false", onClick: () => setPanelMode("quota") },
								t("islandUsage")
							),
							h(
								"button",
								{ type: "button", className: "li2-panel-mode", "data-active": panelMode === "messages" ? "true" : "false", onClick: () => setPanelMode("messages") },
								t("islandSessions")
							),
							h(
								"button",
								{ type: "button", className: "li2-panel-mode", title: t("islandTitle"), "aria-label": t("islandTitle"), onClick: () => setPanelMode("lock") },
								"◉"
							)
						),
				panelMode === "lock"
					? null
					: h(
					"div",
					{ className: "li2-body" },
					focusOn && focus.reminding ? h("div", { className: "li2-focus-reminder" }, h(IslandFocusCard, { focus, t, actions })) : null,
					decisionCount
						? h(
								"div",
								{ className: "li2-decisions" },
								h(
									"div",
									{ className: "li2-section-head li2-section-head--decision" },
									h("span", { className: "li2-section-title" }, t("islandAwaiting")),
									h("span", { className: "li2-section-count", "data-tone": "warn" }, decisionCount)
								),
								pendingApprovals.map((row) => h(IslandApprovalCard, { key: "approval-" + row.id, row, t, lang, timeoutMs: approvalTimeoutMs })),
								pendingQuestions.map((row) => h(IslandQuestionCard, { key: "question-" + row.id, row, t })),
								hostOnlyApprovals.map((row) => h(IslandHostApprovalCard, { key: "host-approval-" + row.id, row, t, lang, onOpen }))
							)
						: null,
					settings && settings.islandPlugins && settings.islandPlugins.perf === true
					? h(IslandPerfCard, { system: hostState ? hostState.system : null, t })
					: null,
					h(IslandPluginCards, { t, now, settings, hostState, rows, primary, applySettings }),
				cardMode === "all" && hero ? h(IslandV2NowCard, { row: hero, t, onOpen }) : null,
					focusOn && !focus.reminding ? h(IslandV2FocusStrip, { focus, t, actions }) : null,
					h(
						"div",
						{ className: "li2-modes", role: "group", "aria-label": t("islandCards") },
						h("span", { className: "li2-modes-label" }, t("islandCards")),
						[
							["all", t("islandCardsAll")],
							["scroll", t("islandCardsScroll")],
							["group", t("islandCardsGroup")]
						].map((entry) =>
							h(
								"button",
								{
									key: entry[0],
									type: "button",
									className: "li2-mode",
									"data-active": cardMode === entry[0] ? "true" : "false",
									"aria-pressed": cardMode === entry[0] ? "true" : "false",
									onClick: () => chooseCardMode(entry[0])
								},
								entry[1]
							)
						)
					),
					cardMode === "scroll"
						? h(
								"div",
								{ className: "li2-section li2-deck-section" },
								sessionHead(t("islandSessions"), counts.total),
								deckRows.length
									? h(IslandV2Deck, { rows: deckRows, t, onOpen, lang, tall: deckNeedsRoom, motion: islandLayoutConfig(settings).animation })
									: h("p", { className: "li2-empty" }, t("islandNoSessions"))
							)
						: null,
					cardMode === "group"
						? h(
								"div",
								{ className: "li2-section" },
								sessionHead(t("islandRunning"), runningRows.length),
								renderSessionList(runningRows),
								!runningRows.length ? h("p", { className: "li2-empty" }, t("islandNoSessions")) : null
							)
						: null,
					cardMode === "group" && idleRows.length
						? h(
								"div",
								{ className: "li2-section li2-section--idle" },
								sessionHead(t("islandStatusIdle"), idleRows.length),
								renderSessionList(idleRows.slice(0, 8), "li2-session-list--idle")
							)
						: null,
					cardMode === "all" && (activeRows.length || idleRows.length)
						? h(
						"div",
						{ className: "li2-section" },
						h(
							"div",
							{ className: "li2-section-head" },
							h("span", { className: "li2-section-title" }, t("islandSessions")),
							h("span", { className: "li2-section-count" }, counts.total)
						),
						activeRows.length
							? h("div", { className: "li2-session-list" }, activeRows.slice(0, 6).map((row) => h(IslandV2SessionRow, { key: row.id, row, t, onOpen })))
							: null,
						!hero && !activeRows.length && !idleRows.length ? h("p", { className: "li2-empty" }, t("islandNoSessions")) : null,
						idleRows.length
							? h(
									"button",
									{
										type: "button",
										className: "li2-idle-toggle",
										"data-open": showIdle ? "true" : "false",
										onClick: () => setShowIdle((value) => !value)
									},
									h("span", { className: "li2-idle-mark", "aria-hidden": "true" }, showIdle ? "−" : "+"),
									h("span", null, idleRows.length + " " + t("islandStatusIdle")),
									showIdle ? h("span", { className: "li2-idle-action" }, t("islandCollapse")) : null
								)
							: null,
						visibleIdle.length
							? h("div", { className: "li2-session-list li2-session-list--idle" }, visibleIdle.map((row) => h(IslandV2SessionRow, { key: row.id, row, t, onOpen })))
							: null
					)
						: null,
					h(
						"div",
						{ className: "li2-section li2-runtime-section" },
						h("div", { className: "li2-section-head" }, h("span", { className: "li2-section-title" }, t("islandRuntime"))),
						h(IslandV2Runtime, { tab: runtimeTab, onTab: setRuntimeTab, t, hostState, primary })
					)
				),
				panelMode === "lock"
					? null
					: h(
					"div",
					{ className: "li2-foot" },
					h(
						"nav",
						{ className: "li2-links", "aria-label": t("islandTitle") },
						[
							["islandLinkWeb", () => openExternalUrl("https://chat.deepseek.com/")],
							["islandLinkPlatform", () => openExternalUrl("https://platform.deepseek.com/")],
							["islandLinkPlugins", () => onOpenPanel && onOpenPanel("plugins")],
							["islandLinkTheme", () => onOpenPanel && onOpenPanel("liquid-glass")],
							["islandLinkFull", () => openExternalUrl("https://github.com/ShuoweiFu/DSH-Theme-Engine")]
						].map((entry) =>
							h("button", { key: entry[0], type: "button", className: "li2-link", onClick: entry[1] }, t(entry[0]))
						)
					),
					focusOn ? h("span", { className: "li2-foot-focus" }, t("islandFocus") + " " + (focus.active ? "●" : "○")) : null
				)
			);
		}
		function IslandStrictOverlay(props) {
			const { focus, rows, t, now, actions, exitStrict, lang, timeoutMs } = props;
			const activeRows = rows.filter(
				(row) => row.status === "thinking" || row.status === "tool_running" || row.status === "awaiting_approval" || row.status === "awaiting_input" || row.isCurrent
			);
			const pendingRows = rows.filter(
				(row) => row.pending && (row.pending.kind === "approval" || row.pending.kind === "question" || row.pending.kind === "plan-review")
			);
			const rootRef = useRef(null);
			// G2/K3: strict mode is a full-screen decision surface, so pending
			// approvals and questions remain answerable here. The dialog keeps
			// keyboard focus inside itself; Escape is intentionally not an exit.
			useEffect(() => {
				const node = rootRef.current;
				if (!node) return undefined;
				const selector = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
				const focusables = () => Array.from(node.querySelectorAll(selector)).filter((element) => element.getClientRects().length > 0);
				const preferred = node.querySelector('[data-strict-exit="true"]') || focusables()[0];
				if (preferred) preferred.focus({ preventScroll: true });
				const onKeyDown = (event) => {
					if (event.key !== "Tab") return;
					const items = focusables();
					if (!items.length) {
						event.preventDefault();
						return;
					}
					const first = items[0];
					const last = items[items.length - 1];
					const active = document.activeElement;
					if (event.shiftKey) {
						if (active === first || !node.contains(active)) {
							event.preventDefault();
							last.focus({ preventScroll: true });
						}
					} else if (active === last || !node.contains(active)) {
						event.preventDefault();
						first.focus({ preventScroll: true });
					}
				};
				node.addEventListener("keydown", onKeyDown);
				return () => node.removeEventListener("keydown", onKeyDown);
			}, []);
			return h(
				"div",
				{ ref: rootRef, className: "lg-island-strict", role: "alertdialog", "aria-modal": "true", "aria-label": t("islandFocusStrict") },
				h(
					"div",
					{ className: "lg-island-strict-inner" },
					h("div", { className: "lg-island-strict-mark", "aria-hidden": "true" }),
					h("h2", null, t("islandFocusStrictTitle")),
					h("p", { className: "lg-island-strict-body" }, islandText(t, "islandFocusStrictBody", { n: focus.config.idleMinutes })),
					h(
						"div",
						{ className: "lg-island-strict-list" },
						activeRows.length
							? activeRows.map((row) =>
									h(
										"div",
										{ key: row.id, className: "lg-island-strict-row" },
										h(IslandDot, { tone: row.status === "awaiting_approval" || row.status === "awaiting_input" ? "warning" : "active" }),
										h("span", { className: "lg-island-strict-name" }, row.title),
										h("span", { className: "lg-island-strict-status" }, islandStatusLabel(t, row)),
										h("span", { className: "lg-island-strict-time" }, islandFormatDuration(now - (row.startedAt || now)))
									)
								)
							: h("p", { className: "lg-island-note" }, t("islandNoSessions"))
					),
					pendingRows.length
						? h(
								"div",
								{ className: "lg-island-strict-pending", "aria-label": t("islandAwaiting") },
								pendingRows.map((row) =>
									row.pending.kind === "approval"
										? h(IslandApprovalCard, { key: "strict-approval-" + row.id, row, t, lang, timeoutMs })
										: h(IslandQuestionCard, { key: "strict-question-" + row.id, row, t })
								)
							)
						: null,
					h(
						"div",
						{ className: "lg-island-strict-actions" },
						h("button", { type: "button", className: "lg-island-btn", "data-variant": "danger", onClick: () => actions.skipRound(true) }, t("islandFocusSkipStrict")),
						h("button", { type: "button", className: "lg-island-btn", "data-strict-exit": "true", onClick: exitStrict }, t("islandFocusExitStrict"))
					),
					h("p", { className: "lg-island-strict-foot" }, t("islandFocusStrictFoot"))
				)
			);
		}

		function makeIslandOverlay(deps) {
			return function IslandOverlay(props) {
				const { useSessions, useSessionStatus, useWorkspaces } = props;
				const settings = deps.useSettings();
				const material = islandMaterialConfig(settings);
				const layout = islandLayoutConfig(settings);
				const dsDark = useDsDarkTheme();
				const surfaceTheme = islandThemeConfig(settings, dsDark);
				const lang = deps.useLang();
				const t = deps.makeTranslate(lang);
				const enabled = settings.island === true;
				// Re-render when the approval detail bridge publishes a resolved call.
				useSyncExternalStore(islandApprovalDetailStore.subscribe, islandApprovalDetailStore.getVersion, islandApprovalDetailStore.getVersion);
				const sessionList = typeof useSessions === "function" ? useSessions((state) => state) : null;
				const statusMap = typeof useSessionStatus === "function" ? useSessionStatus((state) => state) : null;
				const workspaceList = typeof useWorkspaces === "function" ? useWorkspaces((state) => state) : null;
				const focusState = useIslandFocus(
					enabled
						? settings
						: { ...settings, islandFocus: { ...(settings.islandFocus || {}), enabled: false } }
				);
				// Keep the clock alive for a strict overlay that outlives the module switch.
				const now = useIslandNow(enabled || focusState.strict);
				const [hostSnapshot, setHostSnapshot] = useState(() => deps.host.snapshot());
				const [pinned, setPinned] = useState(false);
				const [hover, setHover] = useState(false);
				const [dismissed, setDismissed] = useState(false);
				const [panelMounted, setPanelMounted] = useState(false);
				// /mind: 「只显示思维导图」的局部展开态。
				const [mindOnly, setMindOnly] = useState(false);
				const [panelOpen, setPanelOpen] = useState(false);
				const [alert, setAlert] = useState(null);
				const seenCompletions = useRef(null);
				const jumpHandled = useRef("");
				const hoverOpenTimer = useRef(0);
				const hoverCloseTimer = useRef(0);
				const rootRef = useRef(null);
				const lastMindRef = useRef("");

				useEffect(() => {
					const unsubscribe = deps.host.subscribe(() => setHostSnapshot(deps.host.snapshot()));
					setHostSnapshot(deps.host.snapshot());
					return () => unsubscribe();
				}, []);

				useEffect(() => {
					if (enabled) deps.host.start();
					else deps.host.stop();
					return () => deps.host.stop();
				}, [enabled]);

				// Host-sampled plugins (性能监控 + 音频监控): ask the host for hardware
				// counters / media session (perf=1 on the state poll) only while one is enabled.
				const perfPluginOn = Boolean(
					enabled &&
						settings.islandPlugins &&
						(settings.islandPlugins.perf === true || settings.islandPlugins.audio === true)
				);
				useEffect(() => {
					if (typeof deps.host.setPerf === "function") deps.host.setPerf(perfPluginOn);
					return () => {
						if (typeof deps.host.setPerf === "function") deps.host.setPerf(false);
					};
				}, [perfPluginOn]);

				// 提权至系统插件: 在设置里关掉插件时,顺便关掉仍在运行的桌面悬浮窗。
				const elevatePluginOn = Boolean(enabled && settings.islandPlugins && settings.islandPlugins.elevate === true);
				useEffect(() => {
					if (elevatePluginOn) return;
					islandApi("/island/tools/desktop-island")
						.then((r) => r.json())
						.then((d) => {
							if (d && d.running) {
								return islandApi("/island/tools/desktop-island", {
									method: "POST",
									headers: { "content-type": "application/json" },
									body: JSON.stringify({ on: false })
								});
							}
							return null;
						})
						.catch(() => {});
				}, [elevatePluginOn]);

				// 桌面灵动岛与网页岛共享设置: 整份设置(插件开关/缩放/主题等) + 已解析主题,
				// 桌面页直接用真实客户端包渲染同一套 UI, 所以同步整份设置; 变化即同步给宿主.
				const desktopSettingsKey = JSON.stringify({
					settings,
					layout: (settings && settings.islandLayout) || {},
					theme: surfaceTheme
				});
				useEffect(() => {
					if (!elevatePluginOn) return;
					islandApi("/island/tools/desktop-settings", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ settings: JSON.parse(desktopSettingsKey) })
					}).catch(() => {});
				}, [elevatePluginOn, desktopSettingsKey]);

				const hostState = hostSnapshot.state;
				const staleTimeoutMs = hostState && hostState.config ? Number(hostState.config.staleTimeoutMs) || 30000 : 30000;
				const approvalTimeoutMs =
					hostState && hostState.config && Number(hostState.config.approvalTimeoutMs) > 0
						? Math.max(5000, Math.min(300000, Number(hostState.config.approvalTimeoutMs)))
						: 30000;
				const hostStale = Boolean(hostState && hostSnapshot.receivedAt && Date.now() - hostSnapshot.receivedAt > staleTimeoutMs);
				const currentSessionId = islandCurrentSessionId(sessionList);
				const currentSummary = sessionList && currentSessionId ? sessionList.byId[currentSessionId] : null;
				const activeWorkspacePath = islandWorkspacePath(workspaceList, currentSummary);
				const statusRows = islandRows({
					hostState,
					sessionList,
					statusMap,
					now,
					currentSessionId,
					activeWorkspacePath
				});
				const counts = islandCounts(statusRows);
				const primary = statusRows[0] || null;
				// 多任务轮询: 多个任务同时执行时,收起/缩放态灵动岛不只显示当前会话,而是按
				// 优先级队列每 3 秒轮流展示每个活动会话(会话名/状态/上下文/token)。
				const activeRows = statusRows.filter(
					(row) =>
						row.status === "thinking" ||
						row.status === "tool_running" ||
						row.status === "awaiting_approval" ||
						row.status === "awaiting_input" ||
						(row.pending && row.pending.kind)
				);
				const [rotateStep, setRotateStep] = useState(0);
				useEffect(() => {
					if (activeRows.length < 2) {
						setRotateStep(0);
						return undefined;
					}
					const timer = setInterval(() => setRotateStep((value) => value + 1), 3000);
					return () => clearInterval(timer);
				}, [activeRows.length]);
				const rotating = activeRows.length > 1;
				const rotateIndex = rotating ? ((rotateStep % activeRows.length) + activeRows.length) % activeRows.length : 0;
				const shownRow = rotating ? activeRows[rotateIndex] : primary;

				useEffect(() => {
					if (!hostState) return;
					const map = new Map();
					let hit = null;
					for (const row of statusRows) {
						if (!row.completedAt) continue;
						map.set(row.id, row.completedAt);
						if (
							seenCompletions.current &&
							seenCompletions.current.has(row.id) &&
							seenCompletions.current.get(row.id) !== row.completedAt &&
							now - row.completedAt < 3000
						) {
							hit = row;
						}
					}
					seenCompletions.current = map;
					if (hit) setAlert({ id: hit.id, title: hit.title, status: hit.status, at: Date.now() });
				}, [hostState && hostState.rev]);

				useEffect(() => {
					if (!alert) return undefined;
					const timer = setTimeout(() => setAlert(null), 6000);
					return () => clearTimeout(timer);
				}, [alert]);

				useEffect(() => {
					const jump = hostState && hostState.jump;
					if (!jump || !jump.id || !jump.sessionId || jumpHandled.current === jump.id) return;
					const workspace = deps.ctx && deps.ctx.get ? deps.ctx.get("uiWorkspace") : null;
					if (workspace && typeof workspace.openSession === "function") {
						try {
							workspace.openSession(jump.sessionId);
							jumpHandled.current = jump.id;
							deps.host.ackJump(jump.id);
							setPinned(true);
						} catch (error) {
							// Keep the jump pending; a later state refresh retries.
						}
					}
				}, [hostState && hostState.jump && hostState.jump.id]);

				useEffect(() => {
					if (focusState.reminding) setPinned(true);
				}, [focusState.reminding]);

				const pendingRows = statusRows.filter(
					(row) => row.pending && (row.pending.kind === "approval" || row.pending.kind === "question" || row.pending.kind === "plan-review")
				);
				// Host-only approvals have no client PendingApproval object but still
				// need to surface once; otherwise the island stays collapsed while a
				// decision is waiting. They are not answerable here, so the panel shows
				// the host card with an Open session action.
				const hostPendingRows = statusRows.filter(
					(row) => !row.pending && row.status === "awaiting_approval" && row.approval
				);
				// Auto-open only when a session transitions from no pending decision to
				// pending. Tracking per-session presence (not every pending id) keeps
				// the host/live handoff for the same approval from reopening the island
				// after the user has collapsed it.
				const autoPendingSessions = Array.from(new Set(pendingRows.concat(hostPendingRows).map((row) => row.id))).sort();
				const pendingSignal = autoPendingSessions.join("\n");
				const seenPending = useRef(null);
				useEffect(() => {
					const current = new Set(pendingSignal ? pendingSignal.split("\n") : []);
					const previous = seenPending.current;
					seenPending.current = current;
					if (!current.size) return;
					if (previous) {
						let fresh = false;
						for (const id of current) {
							if (!previous.has(id)) {
								fresh = true;
								break;
							}
						}
						if (!fresh) return;
					}
					// A new approval/question should surface itself once, but it must
					// never pin the island open: the compact capsule and +N badge stay
					// available after the user collapses it.
					setPinned(true);
					setDismissed(false);
					setPanelMounted(true);
				}, [pendingSignal]);
				// /mind 思维导图: 取最近更新的一条导图; 新导图出现时自动展开, 但只显示思维导图。
				let mindRow = null;
				for (const row of statusRows) {
					if (!row || !row.mindmap || !row.mindmap.raw) continue;
					if (!mindRow || (Number(row.mindmap.at) || 0) > (Number(mindRow.mindmap.at) || 0)) mindRow = row;
				}
				const mindRaw = mindRow ? String(mindRow.mindmap.raw) : "";
				const mindTree = mindRaw ? islandParseMindmap(mindRaw) : null;
				useEffect(() => {
					if (!mindRaw || lastMindRef.current === mindRaw) return;
					lastMindRef.current = mindRaw;
					setMindOnly(true);
					setPinned(true);
					setDismissed(false);
				}, [mindRaw]);
				const expanded = Boolean(enabled) && Boolean(pinned || (hover && !dismissed) || focusState.reminding || mindOnly);
				// 灵动岛展开/收起动画期间让液态玻璃壁纸渲染让路(见 09-webgpu.js / 10-webgl.js),
				// 保证不管壁纸/背景多卡, 岛的动画都流畅。
				useEffect(() => {
					try {
						if (typeof window !== "undefined") window.__lgIslandBusyUntil = Date.now() + 680;
					} catch (error) {
						/* ignore */
					}
				}, [expanded, mindOnly]);
				const lowFx = useIslandLowFx(enabled, expanded);
				const offline = !hostState && Boolean(hostSnapshot.error);
				const offlineMode = hostStale || offline;
				const reconnectHost = () => {
					deps.host.stop();
					deps.host.start();
				};
				const caption = alert
					? t("islandCompleted") + " · " + islandShort(alert.title, 24)
					: shownRow
						? islandShort(shownRow.title, 26) + " · " + islandStatusLabel(t, shownRow)
						: t("islandIdle");
				const badge = counts.awaiting > 1 ? counts.awaiting - 1 : counts.active > 1 ? counts.active - 1 : 0;
				const compact = Boolean(
					primary &&
						(primary.status === "thinking" ||
							primary.status === "tool_running" ||
							primary.status === "awaiting_approval" ||
							primary.status === "awaiting_input")
				);
				const form = alert ? "alert" : expanded ? "expanded" : compact ? "compact" : "dormant";
				// While collapsed over a live decision, the capsule must name the
				// operation itself. Otherwise the only visible copy is the tool name
				// and the user has to open the panel to learn what is being asked.
				const decisionPreview = islandCollapsedDecisionPreview(shownRow, expanded);
				const approvalPreview = decisionPreview && decisionPreview.kind === "approval" ? decisionPreview.text : "";
				const questionPreview = decisionPreview && decisionPreview.kind === "question" ? decisionPreview.text : "";
				// 性能监控插件(可选):收起/展开顶栏一行简版——机型 + CPU%,胶囊宽度随文字自适应。
				const perfOn = Boolean(settings && settings.islandPlugins && settings.islandPlugins.perf === true);
				const perfView = perfOn ? islandPerfView(hostState ? hostState.system : null) : null;
				// 音频监控(可选): 只在收起胶囊里以动态音柱呈现; 展开状态(顶栏/面板)没有图形界面.
				const audioOn = Boolean(settings && settings.islandPlugins && settings.islandPlugins.audio === true);
				const audioView = audioOn ? islandAudioView(hostState ? hostState.system : null) : null;
				const audioPlaying = Boolean(audioView && audioView.playing);

				// 多任务轮询切换会话时, 胶囊宽度会随会话名长短剧烈变化。先把旧标题水平
				// 收拢到 0 宽(fade), 再让新标题从 0 弹性展开, 让胶囊宽度连续过渡而不是
				// 一跳一跳。新标题的最终宽度由 root 里的隐藏量测副本实测(含 268px 上限)。
				const liveTop = {
					eyebrow: alert ? t("islandCompleted") : approvalPreview ? t("islandApprovalTitle") : questionPreview ? t("islandQuestionTitle") : shownRow ? islandStatusLabel(t, shownRow) : t("islandIdle"),
					title: alert ? islandShort(alert.title, 26) : approvalPreview || questionPreview || (shownRow ? islandShort(shownRow.title, 30) : t("islandIdleHint")),
					rotate: rotating ? (rotateIndex + 1) + "/" + activeRows.length : ""
				};
				const liveTopKey = liveTop.eyebrow + "\u0001" + liveTop.title + "\u0001" + liveTop.rotate;
				const [shownTopCopy, setShownTopCopy] = useState(() => liveTop);
				const [topCopyPhase, setTopCopyPhase] = useState("in");
				const [topCopyWidth, setTopCopyWidth] = useState(null);
				const copyMeasureRef = useRef(null);
				const shownTopKey = shownTopCopy.eyebrow + "\u0001" + shownTopCopy.title + "\u0001" + shownTopCopy.rotate;
				const topCopyCollapseMs = layout.animation === "off" ? 0 : layout.animation === "reduced" ? 80 : 175;
				useEffect(() => {
					const measure = () => {
						const el = copyMeasureRef.current;
						if (!el) return null;
						const width = el.getBoundingClientRect().width;
						return width > 0 ? Math.ceil(width) : null;
					};
					if (liveTopKey === shownTopKey) {
						if (topCopyPhase !== "in") setTopCopyPhase("in");
						const width = measure();
						if (width !== null && width !== topCopyWidth) setTopCopyWidth(width);
						return undefined;
					}
					const targetWidth = measure();
					if (topCopyCollapseMs === 0 || targetWidth === null) {
						setShownTopCopy(liveTop);
						if (targetWidth !== null) setTopCopyWidth(targetWidth);
						setTopCopyPhase("in");
						return undefined;
					}
					setTopCopyPhase("out");
					const timer = setTimeout(() => {
						setShownTopCopy(liveTop);
						setTopCopyWidth(targetWidth);
						setTopCopyPhase("in");
					}, topCopyCollapseMs);
					return () => clearTimeout(timer);
				}, [liveTopKey]);

				const renderTopContent = () => [
					h(
						"span",
						{ className: "lg-island-live", "data-state": offline || hostStale ? "offline" : "on" },
						h(
							"span",
							{ className: "lg-island-signal", "aria-hidden": "true" },
							h("i"),
							h("i"),
							h("i")
						),
						offline || hostStale ? h("span", { className: "lg-island-offline-mark", "aria-hidden": "true" }) : null
					),
					h(
						"span",
						{
							className: "lg-island-copy lg-island-copy--anim",
							"data-phase": topCopyPhase,
							style: topCopyPhase === "out" ? { width: "0px" } : topCopyWidth !== null ? { width: topCopyWidth + "px" } : undefined
						},
						h(
							"span",
							{
								className: "lg-island-copy-clip",
								style: topCopyWidth !== null ? { width: topCopyWidth + "px" } : undefined
							},
							h("span", { className: "lg-island-eyebrow" }, shownTopCopy.eyebrow),
							h("span", { className: "lg-island-title" }, shownTopCopy.title)
						)
					),
					rotating || shownTopCopy.rotate
						? h(
								"span",
								{ className: "lg-island-rotate", "aria-label": shownTopCopy.rotate.split("/").join(" / ") },
								shownTopCopy.rotate
							)
						: null,
					badge ? h("span", { className: "lg-island-badge" }, "+" + badge) : null,
					!expanded && !perfView && shownRow && shownRow.context && shownRow.context.used
						? h(
								"span",
								{
									className: "lg-island-token",
									title: t("islandContext") + " " + islandFormatTokens(shownRow.context.used) + (shownRow.context.window ? " / " + islandFormatTokens(shownRow.context.window) : ""),
									"aria-label": t("islandContext") + " " + islandFormatTokens(shownRow.context.used)
								},
								islandFormatTokens(shownRow.context.used)
							)
						: null,
					audioPlaying && !expanded
						? h(
								"span",
								{
									className: "lg-island-audio-wave",
									title: t("marketAudio") + " · " + audioView.title + (audioView.artist ? " · " + audioView.artist : ""),
									"aria-label": t("marketAudio") + " · " + audioView.title
								},
								h("i"), h("i"), h("i"), h("i"), h("i")
							)
						: null,
					perfView
						? h(
								"span",
								{
									className: "lg-island-perf",
									title:
										t("islandPerf") + " · " + perfView.model + " · " + t("islandCPU") + " " + perfView.cpuPct + "%" + (perfView.tempC !== null ? " · " + perfView.tempC + "°C" : "")
								},
								h("span", { className: "lg-island-perf-glyph", "aria-hidden": "true" }, h(IslandChipIcon, { size: 12 })),
								h("span", { className: "lg-island-perf-model" }, perfView.model),
								h("span", { className: "lg-island-perf-val" }, perfView.cpuPct + "%"),
								perfView.tempC !== null ? h("span", { className: "lg-island-perf-temp" }, perfView.tempC + "°C") : null
							)
						: null,
					h("span", { className: "lg-island-chevron", "aria-hidden": "true" }, "⌄")
				];

				// Mount the drawer one frame before opening it so the 0fr -> 1fr
				// transition is real on the first hover. On collapse, keep it mounted
				// until the retract animation finishes, then release its hooks.
				useEffect(() => {
					let timer = 0;
					if (expanded) {
						setPanelMounted(true);
						timer = setTimeout(() => setPanelOpen(true), 20);
					} else {
						setPanelOpen(false);
						timer = setTimeout(() => setPanelMounted(false), 440);
					}
					return () => clearTimeout(timer);
				}, [expanded]);

				// 概念稿: 灵动岛长度随文字长度实时伸缩。收起胶囊宽度取实测内容宽,
				// 并回写 --island-compact-ratio,让展开皮肤从与胶囊等宽的位置开始
				// 变形(替代写死的 344/640 = 0.5375)。同一个循环也负责 dsh-claude-style
				// 顶栏带里的横向定位(空白带偏移 + 胶囊宽度上限)。
				useEffect(() => {
					const root = rootRef.current;
					if (!root) return undefined;
					const pill = root.querySelector(".lg-island-pill.lg-island-compact");
					if (!pill) return undefined;
					const update = () => {
						const rootWidth = root.clientWidth;
						const pillWidth = pill.offsetWidth;
						if (rootWidth > 0 && pillWidth > 0) {
							root.style.setProperty("--island-compact-ratio", (pillWidth / rootWidth).toFixed(4));
						}
						applyClaudeBandFit(root);
					};
					update();
					// 顶栏带的标题 / 标签会随会话切换、标签增删而变化,元素尺寸不动时
					// ResizeObserver 不会触发;低频轮询兜底(仅在皮肤在场时做 DOM 测量)。
					const timer = typeof setInterval === "function" ? setInterval(update, 600) : 0;
					let observer = null;
					if (typeof ResizeObserver === "function") {
						observer = new ResizeObserver(update);
						observer.observe(root);
						observer.observe(pill);
					}
					if (typeof window !== "undefined") window.addEventListener("resize", update);
					return () => {
						if (timer) clearInterval(timer);
						if (observer) observer.disconnect();
						if (typeof window !== "undefined") window.removeEventListener("resize", update);
					};
				}, [
					expanded,
					perfView ? perfView.model + perfView.cpuPct + (perfView.tempC === null ? "" : perfView.tempC) : "",
					primary ? primary.title : "",
					badge,
					alert ? alert.title : ""
				]);

				const clearHoverTimers = () => {
					if (hoverOpenTimer.current) {
						clearTimeout(hoverOpenTimer.current);
						hoverOpenTimer.current = 0;
					}
					if (hoverCloseTimer.current) {
						clearTimeout(hoverCloseTimer.current);
						hoverCloseTimer.current = 0;
					}
				};
				useEffect(() => () => clearHoverTimers(), []);

				const enterIsland = () => {
					clearHoverTimers();
					setDismissed(false);
					if (expanded || pinned) return;
					setPanelMounted(true);
					hoverOpenTimer.current = setTimeout(() => {
						hoverOpenTimer.current = 0;
						setHover(true);
					}, 75);
				};
				const leaveIsland = () => {
					clearHoverTimers();
					if (!hover && !pinned) return;
					hoverCloseTimer.current = setTimeout(() => {
						hoverCloseTimer.current = 0;
						setHover(false);
						setPinned(false);
						setDismissed(false);
					}, 220);
				};
				// Python-style follow-light: the pill and panel glass read these
				// two custom properties for their mouse radial (see 07-styles.js).
				// Values are root-relative; the pill sits at the root's top edge,
				// so its local frame matches closely enough for a soft glow.
				const islandGlowMove = (event) => {
					const node = event.currentTarget;
					const rect = node.getBoundingClientRect();
					node.style.setProperty("--island-mx", (event.clientX - rect.left).toFixed(1) + "px");
					node.style.setProperty("--island-my", (event.clientY - rect.top).toFixed(1) + "px");
				};
				const islandGlowReset = (event) => {
					event.currentTarget.style.setProperty("--island-mx", "-80px");
					event.currentTarget.style.setProperty("--island-my", "-80px");
				};
				const collapseIsland = () => {
					clearHoverTimers();
					setPinned(false);
					setHover(false);
					setDismissed(true);
					setMindOnly(false);
				};

				const openSession = (id) => {
					const workspace = deps.ctx && deps.ctx.get ? deps.ctx.get("uiWorkspace") : null;
					if (workspace && typeof workspace.openSession === "function") workspace.openSession(id);
				};
				// 概念图一底栏: 主题引擎 / 插件管理 切到对应的全局面板
				// (ctx.layout.selectPanel, 与侧栏点击同一入口)。
				const openPanel = (panelId) => {
					const ctx = deps.ctx;
					if (!ctx) return;
					let layout = null;
					try {
						layout = typeof ctx.get === "function" ? ctx.get("layout") : null;
					} catch (error) {
						layout = null;
					}
					if (!layout) layout = ctx.layout || null;
					if (layout && typeof layout.selectPanel === "function") {
						try {
							layout.selectPanel(panelId);
							collapseIsland();
						} catch (error) {
							/* main key 未注册时保持展开 */
						}
					}
				};
				const exitStrict = () => {
					deps.setSettings({ islandFocus: { ...focusState.config, strict: false } });
				};

				if (focusState.strict) {
					return h(IslandStrictOverlay, {
						focus: focusState,
						rows: statusRows,
						t,
						now,
						actions: focusState.actions,
						exitStrict,
						lang,
						timeoutMs: approvalTimeoutMs
					});
				}
				if (!enabled) return null;
				// 提权至系统: 桌面级悬浮窗在运行时,DSH 内的网页岛不再显示(避免双岛重叠);
				// 宿主轮询/采样仍在后台运行,悬浮窗关闭后这里自动恢复。
				if (hostState && hostState.desktopIsland === true) return null;
				if (offlineMode) {
					// M1: a lost host must not erase the island. Keep a small offline
					// capsule that says what happened and reconnects on click, instead
					// of returning null and leaving the user with no explanation.
					return h(
						"div",
						{
							className: "lg-island-root",
							"data-form": "dormant",
							"data-offline": "true",
							"data-position": layout.position,
							"data-anim": layout.animation,
							"data-lowfx": lowFx ? "true" : "false",
							"data-material": material.mode,
							"data-material-source": material.requestedMode,
							"data-theme": surfaceTheme,
							style: { ...material.vars, "--island-scale": String(layout.size) },
							"aria-live": "polite"
						},
						h(
							"button",
							{
								type: "button",
								className: "lg-island-pill",
								"data-form": "dormant",
								"data-status": "offline",
								title: t("islandOffline") + " · " + t("islandConnecting"),
								onClick: reconnectHost
							},
							h(
								"span",
								{ className: "lg-island-live", "data-state": "offline" },
								h("span", { className: "lg-island-offline-mark", "aria-hidden": "true" })
							),
							h(
								"span",
								{ className: "lg-island-copy" },
								h("span", { className: "lg-island-eyebrow" }, t("islandOffline")),
								h("span", { className: "lg-island-title" }, t("islandConnecting"))
							),
							h("span", { className: "lg-island-chevron", "aria-hidden": "true" }, "↻")
						)
					);
				}

				return h(
					"div",
					{
						ref: rootRef,
						className: "lg-island-root",
						"data-expanded": expanded ? "true" : "false",
						"data-form": form,
						"data-position": layout.position,
						"data-anim": layout.animation,
						"data-lowfx": lowFx ? "true" : "false",
						"data-material": material.mode,
						"data-material-source": material.requestedMode,
						"data-theme": surfaceTheme,
						style: { ...material.vars, "--island-scale": String(layout.size) },
						onPointerMove: islandGlowMove,
						onPointerLeave: islandGlowReset,
						onMouseEnter: enterIsland,
						onMouseLeave: leaveIsland,
						onFocusCapture: () => {
							setDismissed(false);
							if (!expanded) {
								setPanelMounted(true);
								setHover(true);
							}
						},
						onBlurCapture: (event) => {
							if (!event.currentTarget.contains(event.relatedTarget)) leaveIsland();
						}
					},
					h(IslandLiquidBackdrop, { expanded, panelMounted, settings, theme: surfaceTheme, material }),
					// 隐藏量测副本: 始终渲染「目标」标题, 供轮询切换动画实测新标题宽度.
					h(
						"span",
						{ className: "lg-island-copy lg-island-copy--measure", ref: copyMeasureRef, "aria-hidden": "true" },
						h("span", { className: "lg-island-eyebrow" }, liveTop.eyebrow),
						h("span", { className: "lg-island-title" }, liveTop.title)
					),
					h(
						"button",
						{
							type: "button",
							className: "lg-island-pill lg-island-compact",
							"data-form": form,
							"data-status": alert ? "completed" : shownRow ? shownRow.status : "idle",
							"aria-expanded": expanded ? "true" : "false",
							tabIndex: expanded ? -1 : 0,
							onClick: () => {
								if (expanded) {
									collapseIsland();
								} else {
									clearHoverTimers();
									setPinned(true);
									setDismissed(false);
									setPanelMounted(true);
								}
							},
							"aria-label": caption
						},
						...renderTopContent()
					),
					h(
						"button",
						{
							type: "button",
							className: "lg-island-expanded",
							"aria-expanded": expanded ? "true" : "false",
							tabIndex: expanded ? 0 : -1,
							"aria-label": caption,
							onClick: () => {
								collapseIsland();
							}
						},
						h("span", { className: "lg-island-pill lg-island-expanded-skin", "aria-hidden": "true" }),
						h("span", { className: "lg-island-expanded-content" }, ...renderTopContent())
					),
					panelMounted
						? h(
								"div",
								{
									className: "lg-island-drawer",
									"data-open": panelOpen ? "true" : "false",
									"aria-hidden": panelOpen ? "false" : "true",
									onMouseEnter: clearHoverTimers
								},
									h(
										"div",
										{ className: "lg-island-drawer-inner" },
										mindOnly && mindTree && mindRow
											? h(
													"section",
													{ className: "lg-island-panel lg-island-panel-v2 li2-plug li2-mindmap li2-mind-only", "aria-label": t("marketMindmap") },
													h(
														"div",
														{ className: "li2-plug-head" },
														h("span", { className: "li2-plug-title" }, "❖ " + t("marketMindmap")),
														h(
															"button",
															{
																type: "button",
																className: "li2-mind-close",
																"aria-label": t("islandCollapse"),
																title: t("islandCollapse"),
																onClick: () => {
																	setMindOnly(false);
																	collapseIsland();
																}
															},
															"×"
														)
													),
													h(IslandMindTree, { tree: mindTree })
												)
											: h(IslandPanel, {
													t,
													rows: statusRows,
													counts,
													focus: focusState,
													actions: focusState.actions,
													hostState,
													snapshot: hostSnapshot,
													now,
													onOpen: openSession,
													onCollapse: collapseIsland,
													onOpenPanel: openPanel,
													applySettings: (patch) => deps.setSettings(patch),
													settings,
													lang,
													approvalTimeoutMs
												})
									)
							)
						: null
				);
			};
		}

		function registerIsland(ctx, deps) {
			const host = createIslandHostClient();
			const Overlay = makeIslandOverlay({ ...deps, ctx, host });
			let disposeEntry = null;
			try {
				disposeEntry = ctx.slots.inject("shell.overlay", () =>
					ctx.slots.register({ name: "shell.overlay", id: "liquid-glass-island", order: 20 }, Overlay)
				);
			} catch (error) {
				host.stop();
				if (typeof console !== "undefined" && console.warn) console.warn("[liquid-glass] island overlay registration failed", error);
				return () => {};
			}
			let disposeApprovalDetail = null;
			try {
				// shell.overlay has no useChat; this session-scoped slot does. A single
				// slot picks the lowest-priority entry, and the shipped ApprovalCommand
				// registers at the default rank 0. Registering at the same rank fails,
				// so the probe registers below it to shadow the shipped root-only
				// lookup while still returning the same command text.
				disposeApprovalDetail = ctx.slots.inject("conversation.approval.detail", () =>
					ctx.slots.register(
						{ name: "conversation.approval.detail", id: "liquid-glass-island-approval-detail", priority: -10 },
						IslandApprovalDetailProbe
					)
				);
			} catch (error) {
				if (typeof console !== "undefined" && console.warn) console.warn("[liquid-glass] island approval detail bridge failed", error);
			}
			const dispose = () => {
				host.stop();
				try {
					if (disposeEntry) disposeEntry();
				} catch (error) {
					// Slot teardown is best-effort.
				}
				try {
					if (disposeApprovalDetail) disposeApprovalDetail();
				} catch (error) {
					// Slot teardown is best-effort.
				}
			};
			if (typeof ctx.effect === "function") {
				ctx.effect(() => dispose);
			}
			return dispose;
		}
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
		return { name: "live-island", inject: ["slots", "theme", "locale"], apply };
	}
});
