/**
 * Standalone page served to the desktop Dynamic Island window (WebView2).
 *
 * The desktop island is not a redraw: this page loads the real client bundle
 * (client/client.js) and the real island stylesheet (client/island-desktop.css)
 * with a tiny React-compatible runtime and a fake host context, then mounts the
 * exact same IslandOverlay component the in-app island uses. The host's
 * loopback server feeds it /state (the same snapshot the web island polls) and
 * the page reports its rendered size back via /size so the native window can
 * hug the island.
 *
 * Keep this file free of backticks and "${" (it lives inside String.raw).
 */
export const ISLAND_DESKTOP_PAGE = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Dynamic Island</title>
<link rel="stylesheet" href="/island.css">
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    background: transparent !important;
    overflow: hidden;
  }
  body {
    color: #f6f8fc;
    font-family: "Microsoft YaHei UI", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #root { position: fixed; inset: 0; }
  :root {
    color-scheme: dark;
    --dsw-alias-label-primary: rgba(246, 248, 252, 0.96);
    --dsw-alias-label-secondary: rgba(246, 248, 252, 0.82);
    --dsw-alias-label-tertiary: rgba(246, 248, 252, 0.62);
    --dsw-alias-brand-primary: #6e9bff;
    --dsw-alias-border-l2: rgba(255, 255, 255, 0.16);
    --dsw-alias-bg-layer-2: rgba(34, 38, 48, 0.86);
    --dsw-alias-bg-overlay: rgba(28, 32, 42, 0.9);
    --dsw-alias-bg-base: #0b0d12;
  }
  /* The standalone page has no DSH shell: pin the island 40px from the window
     edge (so a stable wider window keeps left/right anchors aligned) and give
     it the real app's expanded width instead of viewport units. */
  body .lg-island-root {
    position: fixed !important;
    top: 10px !important;
    left: 40px !important;
    right: auto !important;
    transform: none !important;
    -webkit-user-select: none;
    user-select: none;
  }
  body .lg-island-root[data-position="center"] {
    left: 50% !important;
    transform: translateX(-50%) !important;
  }
  body .lg-island-root[data-position="right"] {
    left: auto !important;
    right: 40px !important;
  }
  body .lg-island-root[data-position="left"] > .lg-island-pill.lg-island-compact {
    margin-left: 0 !important;
    margin-right: 0 !important;
  }
  body .lg-island-root[data-position="right"] > .lg-island-pill.lg-island-compact {
    margin-left: 0 !important;
    margin-right: 0 !important;
  }
  body .lg-island-root:not([data-offline="true"]) {
    --island-compact-max: 560px !important;
    width: var(--island-expanded-w, 640px) !important;
    max-width: none !important;
  }
  body .lg-island-root .lg-island-panel,
  body .lg-island-root:not([data-offline="true"]) .lg-island-panel {
    max-height: var(--island-panel-max-h, 620px) !important;
  }
  /* Transparent scrollbar gutter would clip rounded glass; keep the native one thin. */
  body .lg-island-root .lg-island-panel::-webkit-scrollbar { width: 6px; }
  body .lg-island-root .lg-island-panel::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.22); border-radius: 3px; }
  /* 桌面 WebView2 透明窗性能: 透明窗口后面没有可模糊的页面内容, backdrop-filter 只会白付合成代价;
     同时停掉逐帧重绘 box-shadow 的呼吸动画, 只保留 transform / opacity 类合成动画。 */
  body .lg-island-root .lg-island-pill,
  body .lg-island-root .lg-island-expanded-skin,
  body .lg-island-root .lg-island-panel,
  body .lg-island-root .lg-island-drawer-inner {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
  body .lg-island-root .lg-island-live,
  body .lg-island-root .lg-island-dot,
  body .lg-island-root .lg-island-pill[data-status="thinking"] .lg-island-signal i,
  body .lg-island-root .lg-island-pill[data-status="tool_running"] .lg-island-signal i {
    animation: none !important;
  }
  body .lg-island-root .lg-island-chevron {
    font-family: "Segoe UI Symbol", "Segoe UI", "Microsoft YaHei UI", sans-serif;
  }
  /* 首次展开预热: 启动后先把展开面板以几乎不可见的方式挂载/绘制一次, 缓存图层光栅与字体,
     这样用户第一次悬停就能直接播放顺滑的弹簧动画。 */
  html[data-island-booting="true"] .lg-island-root {
    opacity: 0.01 !important;
  }
  /* 思考脉冲在透明 WebView2 里会持续合成闪烁, 桌面端停掉它, 静态显示即可。 */
  body .lg-island-root .li2-thinking-box,
  body .lg-island-root .li2-thinking-box * {
    animation: none !important;
  }
</style>
</head>
<body>
<div id="root"></div>
<script>
(function () {
  "use strict";

  try { document.documentElement.setAttribute("data-island-booting", "true"); } catch (error) {}
  function sendLog(kind, message) {
    try {
      fetch("/log", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: kind, message: String(message).slice(0, 700) })
      }).catch(function () {});
    } catch (error) {}
  }
  window.addEventListener("error", function (event) {
    sendLog("error", (event && event.message) + " @ " + (event && event.filename) + ":" + (event && event.lineno));
  });
  window.addEventListener("unhandledrejection", function (event) {
    sendLog("rejection", String(event && event.reason && (event.reason.stack || event.reason)));
  });
  var rawConsoleError = console.error;
  console.error = function () {
    try { sendLog("console", Array.prototype.slice.call(arguments).map(function (a) { return a && a.stack ? a.stack : String(a); }).join(" ")); } catch (error) {}
    return rawConsoleError.apply(console, arguments);
  };

  /* ------------------------------- mini React ------------------------------- */
  var MiniReact = (function () {
    var current = null;
    var hookIndex = 0;
    var pendingEffects = [];
    var scheduled = false;
    var rootComp = null;
    var Fragment = Symbol("Fragment");

    function createElement(type, props) {
      var p = {};
      if (props) for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) p[k] = props[k];
      if (arguments.length > 2) {
        if (arguments.length === 3) p.children = arguments[2];
        else {
          var kids = [];
          for (var i = 2; i < arguments.length; i++) kids.push(arguments[i]);
          p.children = kids;
        }
      }
      return { type: type, props: p, key: props && props.key !== undefined && props.key !== null ? String(props.key) : null };
    }

    function depsChanged(a, b) {
      if (!a || !b || a.length !== b.length) return true;
      for (var i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return true;
      return false;
    }

    function useState(initial) {
      var inst = current;
      var i = hookIndex++;
      if (!(i in inst.hooks)) inst.hooks[i] = { value: typeof initial === "function" ? initial() : initial };
      var hook = inst.hooks[i];
      if (!hook.set) {
        hook.set = function (next) {
          var value = typeof next === "function" ? next(hook.value) : next;
          if (Object.is(value, hook.value)) return;
          hook.value = value;
          schedule();
        };
      }
      return [hook.value, hook.set];
    }

    function useRef(initial) {
      var inst = current;
      var i = hookIndex++;
      if (!(i in inst.hooks)) inst.hooks[i] = { current: initial };
      return inst.hooks[i];
    }

    function useCallback(fn, deps) {
      var inst = current;
      var i = hookIndex++;
      var prev = inst.hooks[i];
      if (prev && !depsChanged(prev.deps, deps)) return prev.fn;
      inst.hooks[i] = { fn: fn, deps: deps };
      return fn;
    }

    function useMemo(factory, deps) {
      var inst = current;
      var i = hookIndex++;
      var prev = inst.hooks[i];
      if (prev && !depsChanged(prev.deps, deps)) return prev.value;
      var value = factory();
      inst.hooks[i] = { value: value, deps: deps };
      return value;
    }

    function useEffect(fn, deps) {
      var inst = current;
      var i = hookIndex++;
      var prev = inst.hooks[i];
      var fresh = false;
      if (!prev) {
        prev = inst.hooks[i] = { deps: deps, fn: fn, cleanup: null, fresh: 0 };
        fresh = true;
      } else if (deps === undefined || depsChanged(prev.deps, deps)) {
        prev.deps = deps;
        prev.fn = fn;
        fresh = true;
      }
      if (fresh) {
        prev.fresh = (prev.fresh || 0) + 1;
        pendingEffects.push([inst, i]);
      }
    }

    function useSyncExternalStore(subscribe, getSnapshot) {
      var inst = current;
      var i = hookIndex++;
      var hook = inst.hooks[i];
      var value = getSnapshot();
      if (!hook) {
        hook = inst.hooks[i] = { value: value, unsubscribe: null, getSnapshot: getSnapshot, subscribe: subscribe };
        try {
          hook.unsubscribe = subscribe(function () {
            var next = hook.getSnapshot();
            if (!Object.is(next, hook.value)) {
              hook.value = next;
              schedule();
            }
          });
        } catch (error) {
          console.error("[island-desktop] subscribe failed", error);
        }
      } else {
        hook.value = value;
        hook.getSnapshot = getSnapshot;
      }
      return hook.value;
    }

    function flushEffects() {
      var guard = 0;
      while (pendingEffects.length && guard++ < 80) {
        var item = pendingEffects.shift();
        var inst = item[0];
        var hook = inst.hooks[item[1]];
        if (!hook || !hook.fresh || inst.dead) continue;
        hook.fresh = 0;
        if (typeof hook.cleanup === "function") {
          try { hook.cleanup(); } catch (error) { console.error(error); }
          hook.cleanup = null;
        }
        try {
          var out = hook.fn();
          hook.cleanup = typeof out === "function" ? out : null;
        } catch (error) {
          console.error("[island-desktop] effect failed", error);
        }
      }
    }

    /* ----------------------------- DOM reconciler ---------------------------- */
    var SVG_NS = "http://www.w3.org/2000/svg";
    var SVG_KEEP = {
      viewBox: 1, preserveAspectRatio: 1, patternUnits: 1, gradientUnits: 1, gradientTransform: 1,
      clipPathUnits: 1, maskUnits: 1, filterUnits: 1, markerUnits: 1, baseFrequency: 1,
      numOctaves: 1, stdDeviation: 1, stitchTiles: 1, xChannelSelector: 1, yChannelSelector: 1,
      lengthAdjust: 1, textLength: 1, pathLength: 1
    };
    var UNITLESS = {
      opacity: 1, zIndex: 1, fontWeight: 1, lineHeight: 1, flex: 1, flexGrow: 1, flexShrink: 1,
      order: 1, zoom: 1, scale: 1, gridArea: 1, gridRow: 1, gridColumn: 1, columnCount: 1,
      fillOpacity: 1, strokeOpacity: 1, strokeWidth: 1, animationIterationCount: 1, tabSize: 1
    };

    function setStyle(dom, oldStyle, newStyle) {
      var k;
      if (typeof newStyle === "string") { dom.style.cssText = newStyle; return; }
      if (!oldStyle || typeof oldStyle !== "object") oldStyle = {};
      if (!newStyle || typeof newStyle !== "object") newStyle = {};
      if (oldStyle === newStyle) return;
      for (k in oldStyle) {
        if (!(k in newStyle)) {
          if (k.indexOf("--") === 0) dom.style.removeProperty(k);
          else dom.style[k] = "";
        }
      }
      for (k in newStyle) {
        var v = newStyle[k];
        if (oldStyle[k] === v) continue;
        if (v === null || v === undefined || v === false) {
          if (k.indexOf("--") === 0) dom.style.removeProperty(k);
          else dom.style[k] = "";
          continue;
        }
        if (k.indexOf("--") === 0) dom.style.setProperty(k, String(v));
        else dom.style[k] = typeof v === "number" && !UNITLESS[k] ? v + "px" : String(v);
      }
    }

    function bindEvent(dom, name, value) {
      var capture = name.length > 7 && name.slice(-7) === "Capture";
      var base = name.slice(2, capture ? -7 : undefined);
      var ev;
      if (base === "DoubleClick") ev = "dblclick";
      else if (base === "Focus") ev = "focusin";
      else if (base === "Blur") ev = "focusout";
      else if (base === "Change") ev = "input";
      else ev = base.toLowerCase();
      dom.__lgH = dom.__lgH || {};
      dom.__lgL = dom.__lgL || {};
      var slotKey = ev + (capture ? ":c" : "");
      if (value === null || value === undefined || value === false) {
        dom.__lgH[slotKey] = null;
        return;
      }
      dom.__lgH[slotKey] = value;
      if (!dom.__lgL[slotKey]) {
        var wrapper = function (event) {
          var fn = dom.__lgH[slotKey];
          if (typeof fn === "function") fn.call(dom, event);
        };
        dom.__lgL[slotKey] = wrapper;
        dom.addEventListener(ev, wrapper, capture);
      }
    }

    var HTML_CAMEL = {
      contentEditable: 1, autoComplete: 1, spellCheck: 1, inputMode: 1, autoCapitalize: 1, enterKeyHint: 1,
      crossOrigin: 1, acceptCharset: 1, dateTime: 1, noValidate: 1, formNoValidate: 1, autoPlay: 1,
      playsInline: 1, srcDoc: 1, allowFullScreen: 1, cellPadding: 1, cellSpacing: 1, frameBorder: 1,
      srcSet: 1, useMap: 1, autoCorrect: 1, autoSave: 1, referrerPolicy: 1, loading: 1, decoding: 1
    };
    var BOOL_PROPS = { checked: 1, disabled: 1, selected: 1, readOnly: 1, required: 1, hidden: 1, multiple: 1 };

    function setProp(dom, name, value, oldValue) {
      if (name === "ref") {
        if (oldValue && typeof oldValue === "object" && "current" in oldValue) oldValue.current = null;
        if (value) {
          if (typeof value === "function") { try { value(dom); } catch (error) {} }
          else if (typeof value === "object" && "current" in value) value.current = dom;
        }
        return;
      }
      if (name === "style") { setStyle(dom, oldValue, value); return; }
      if (name.length > 2 && name.charAt(0) === "o" && name.charAt(1) === "n" && name.charAt(2) >= "A" && name.charAt(2) <= "Z") {
        bindEvent(dom, name, value);
        return;
      }
      if (name === "children" || name === "key" || name === "dangerouslySetInnerHTML") return;
      if (name === "suppressContentEditableWarning" || name === "suppressHydrationWarning" || name === "autoFocus") return;
      if (name === "className") { dom.setAttribute("class", value === null || value === undefined ? "" : String(value)); return; }
      if (name === "value") {
        var next = value === null || value === undefined ? "" : String(value);
        if (dom.tagName === "SELECT" || dom.tagName === "INPUT" || dom.tagName === "TEXTAREA") {
          if (dom.value !== next) dom.value = next;
          return;
        }
        if (value === null || value === undefined) dom.removeAttribute("value");
        else dom.setAttribute("value", next);
        return;
      }
      if (name === "defaultValue") { dom.setAttribute("value", value === null || value === undefined ? "" : String(value)); return; }
      if (BOOL_PROPS[name]) {
        var prop = name;
        try { dom[prop] = Boolean(value); } catch (error) {}
        var attr = name === "readOnly" ? "readonly" : name.toLowerCase();
        if (value) dom.setAttribute(attr, "");
        else dom.removeAttribute(attr);
        return;
      }
      if (HTML_CAMEL[name]) {
        var hname = name.toLowerCase();
        if (value === true) { dom.setAttribute(hname, ""); return; }
        if (value === false || value === null || value === undefined) { dom.removeAttribute(hname); return; }
        dom.setAttribute(hname, String(value));
        return;
      }
      if (name === "htmlFor") { dom.setAttribute("for", value === null || value === undefined ? "" : String(value)); return; }
      if (name === "tabIndex") { dom.setAttribute("tabindex", String(value)); return; }
      if (name === "maxLength") { dom.setAttribute("maxlength", String(value)); return; }
      if (name === "minLength") { dom.setAttribute("minlength", String(value)); return; }
      if (name === "colSpan") { dom.setAttribute("colspan", String(value)); return; }
      if (name === "rowSpan") { dom.setAttribute("rowspan", String(value)); return; }
      if (name === "open") {
        if (value) dom.setAttribute("open", "");
        else dom.removeAttribute("open");
        return;
      }
      var attrName = name;
      if (dom.namespaceURI === SVG_NS && /[A-Z]/.test(attrName) && !SVG_KEEP[attrName]) {
        attrName = attrName.replace(/[A-Z]/g, function (m) { return "-" + m.toLowerCase(); });
      }
      if (value === true) { dom.setAttribute(attrName, ""); return; }
      if (value === false || value === null || value === undefined) { dom.removeAttribute(attrName); return; }
      if (typeof value === "function" || typeof value === "object") return;
      dom.setAttribute(attrName, String(value));
    }

    function patchProps(dom, oldProps, newProps) {
      var name;
      for (name in oldProps) {
        if (name === "children" || name === "key" || name === "ref") continue;
        if (!(name in newProps)) setProp(dom, name, null, oldProps[name]);
      }
      if (oldProps.ref !== newProps.ref) setProp(dom, "ref", newProps.ref || null, oldProps.ref);
      for (name in newProps) {
        if (name === "children" || name === "key" || name === "ref") continue;
        if (oldProps[name] !== newProps[name]) setProp(dom, name, newProps[name], oldProps[name]);
      }
    }

    function topDoms(fiber, out) {
      out = out || [];
      if (!fiber) return out;
      if (fiber.kind === "host" || fiber.kind === "text") { out.push(fiber.dom); return out; }
      if (fiber.kind === "comp") return topDoms(fiber.out, out);
      if (fiber.kind === "frag") {
        for (var i = 0; i < fiber.kids.length; i++) topDoms(fiber.kids[i], out);
        return out;
      }
      return out;
    }

    function orderChildren(parentDom, fibers) {
      var ref = parentDom.firstChild;
      for (var i = 0; i < fibers.length; i++) {
        var nodes = topDoms(fibers[i], []);
        for (var j = 0; j < nodes.length; j++) {
          var node = nodes[j];
          if (node === ref) ref = ref.nextSibling;
          else parentDom.insertBefore(node, ref);
        }
      }
    }

    function unmountFiber(fiber) {
      if (!fiber) return;
      if (fiber.kind === "comp") {
        fiber.dead = true;
        var hooks = fiber.hooks || [];
        for (var i = 0; i < hooks.length; i++) {
          var hook = hooks[i];
          if (!hook) continue;
          if (typeof hook.cleanup === "function") { try { hook.cleanup(); } catch (error) {} hook.cleanup = null; }
          if (typeof hook.unsubscribe === "function") { try { hook.unsubscribe(); } catch (error) {} hook.unsubscribe = null; }
        }
        unmountFiber(fiber.out);
        return;
      }
      if (fiber.kind === "frag") {
        for (var j = 0; j < fiber.kids.length; j++) unmountFiber(fiber.kids[j]);
        return;
      }
      if (fiber.kind === "host") {
        if (fiber.dom && fiber.dom.parentNode) { try { fiber.dom.parentNode.removeChild(fiber.dom); } catch (error) {} }
        for (var k = 0; k < fiber.kids.length; k++) unmountFiber(fiber.kids[k]);
        return;
      }
      if (fiber.kind === "text") {
        if (fiber.dom && fiber.dom.parentNode) { try { fiber.dom.parentNode.removeChild(fiber.dom); } catch (error) {} }
      }
    }

    function flatten(value, out) {
      if (value === undefined) return out;
      if (Array.isArray(value)) {
        for (var i = 0; i < value.length; i++) flatten(value[i], out);
        return out;
      }
      out.push(value);
      return out;
    }

    function reconcileChildren(owner, childValue, parentDom) {
      var list = flatten(childValue, []);
      var oldKids = owner.kids || [];
      var next = [];
      for (var i = 0; i < list.length; i++) next.push(reconcile(oldKids[i] || null, list[i], parentDom));
      for (var j = list.length; j < oldKids.length; j++) unmountFiber(oldKids[j]);
      owner.kids = next;
      orderChildren(parentDom, next);
    }

    function renderComp(fiber) {
      var prev = current;
      current = fiber;
      hookIndex = 0;
      var out = null;
      try {
        out = fiber.type(fiber.props);
      } catch (error) {
        console.error("[island-desktop] render failed", error);
        out = null;
      }
      current = prev;
      fiber.out = reconcile(fiber.out, out, fiber.parentDom);
      return fiber;
    }

    function reconcile(oldFiber, vnode, parentDom) {
      if (vnode === null || vnode === undefined || vnode === false || vnode === true) {
        if (oldFiber) unmountFiber(oldFiber);
        return { kind: "empty", parentDom: parentDom };
      }
      if (typeof vnode === "string" || typeof vnode === "number") {
        vnode = { type: "#text", props: { text: String(vnode) }, key: null };
      }
      if (Array.isArray(vnode)) vnode = { type: Fragment, props: { children: vnode }, key: null };
      var type = vnode.type;
      var key = vnode.key === undefined ? null : vnode.key;

      if (type === Fragment) {
        var frag;
        if (oldFiber && oldFiber.kind === "frag") {
          frag = oldFiber;
          frag.vnode = vnode;
        } else {
          if (oldFiber) unmountFiber(oldFiber);
          frag = { kind: "frag", vnode: vnode, kids: [], parentDom: parentDom };
        }
        reconcileChildren(frag, vnode.props && vnode.props.children, parentDom);
        return frag;
      }

      if (typeof type === "function") {
        if (oldFiber && oldFiber.kind === "comp" && oldFiber.type === type && oldFiber.key === key) {
          oldFiber.props = vnode.props || {};
          oldFiber.vnode = vnode;
          return renderComp(oldFiber);
        }
        if (oldFiber) unmountFiber(oldFiber);
        var comp = { kind: "comp", type: type, key: key, props: vnode.props || {}, vnode: vnode, hooks: [], out: null, parentDom: parentDom, dead: false };
        return renderComp(comp);
      }

      if (type === "#text") {
        var text = vnode.props.text;
        if (oldFiber && oldFiber.kind === "text") {
          if (oldFiber.dom.nodeValue !== text) oldFiber.dom.nodeValue = text;
          oldFiber.vnode = vnode;
          return oldFiber;
        }
        if (oldFiber) unmountFiber(oldFiber);
        var textNode = document.createTextNode(text);
        if (parentDom) parentDom.appendChild(textNode);
        return { kind: "text", dom: textNode, vnode: vnode, parentDom: parentDom };
      }

      if (oldFiber && oldFiber.kind === "host" && oldFiber.type === type) {
        var nextProps = vnode.props || {};
        patchProps(oldFiber.dom, oldFiber.props || {}, nextProps);
        oldFiber.props = nextProps;
        oldFiber.vnode = vnode;
        reconcileChildren(oldFiber, nextProps.children, oldFiber.dom);
        return oldFiber;
      }
      if (oldFiber) unmountFiber(oldFiber);
      var useSvgNs = type === "svg" || (parentDom && parentDom.namespaceURI === SVG_NS);
      var dom = useSvgNs ? document.createElementNS(SVG_NS, type) : document.createElement(type);
      var host = { kind: "host", type: type, dom: dom, props: {}, kids: [], parentDom: parentDom, vnode: vnode };
      var props = vnode.props || {};
      patchProps(dom, {}, props);
      host.props = props;
      if (parentDom) parentDom.appendChild(dom);
      reconcileChildren(host, props.children, dom);
      return host;
    }

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(function () {
        scheduled = false;
        flush();
      });
    }

    function flush() {
      if (!rootComp) return;
      renderComp(rootComp);
      flushEffects();
      report();
    }

    function mount(vnode, container) {
      rootComp = reconcile(null, vnode, container);
      flushEffects();
      report();
    }

    /* ------------------------ size reporting to the host ---------------------- */
    // 桌面外壳是固定大小(720×724 DIP)的透明窗口, 页面不再要求 resize(WebView2 resize 会造成约 300ms 的
    // 整页重排卡顿, 展开动画必然掉帧); 改为上报「灵动岛当前可见矩形」, 外壳用 SetWindowRgn 把窗口形状/命中
    // 裁剪到该矩形, 矩形之外的透明区域点击穿透到后面的桌面。展开/收起动画全程零 resize。
    var lastRegionKey = "";
    var lastExpanded = null;
    var collapseHoldUntil = 0;

    function computeRegion() {
      var root = document.querySelector(".lg-island-root");
      if (!root) return null;
      var expanded = root.getAttribute("data-expanded") === "true";
      if (expanded) {
        var rr = root.getBoundingClientRect();
        var panel = root.querySelector(".lg-island-drawer .lg-island-panel");
        var panelH = panel ? panel.offsetHeight : 0;
        if (!panelH || rr.width < 2) return null;
        return {
          expanded: true,
          rect: { x: Math.round(rr.left), y: Math.round(rr.top), w: Math.round(rr.width), h: Math.round(46 + panelH) }
        };
      }
      var pill = root.querySelector(".lg-island-pill.lg-island-compact");
      if (!pill) return null;
      var r = pill.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return {
        expanded: false,
        rect: { x: Math.floor(r.left), y: Math.floor(r.top), w: Math.ceil(r.width), h: Math.ceil(r.height) }
      };
    }

    function postToHost(message) {
      try {
        if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === "function") {
          window.chrome.webview.postMessage(message);
          return true;
        }
      } catch (error) {}
      return false;
    }

    function report() {
      var info = computeRegion();
      if (!info) return;
      var now = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
      var expanded = info.expanded;
      var prev = lastExpanded;
      lastExpanded = expanded;
      if (prev === true && !expanded) {
        // 收起: 先让收回/淡出动画播完, 560ms 后再把窗口区域缩回胶囊矩形(避免动画被区域裁掉)。
        collapseHoldUntil = now + 560;
      } else if (expanded && collapseHoldUntil) {
        collapseHoldUntil = 0;
      }
      if (!expanded && now < collapseHoldUntil) return;
      var pad = 2;
      var rect = { x: info.rect.x - pad, y: info.rect.y - pad, w: info.rect.w + pad * 2, h: info.rect.h + pad * 2 };
      var key = rect.x + "," + rect.y + "," + rect.w + "," + rect.h;
      if (key === lastRegionKey) return;
      lastRegionKey = key;
      postToHost({ type: "island-region", rect: rect });
    }

    setInterval(report, 250);

    /* Class components are never mounted by this page, but the bundle defines
       guard/boundary classes that extend React.Component at module load. */
    function Component(props) {
      this.props = props || {};
      this.state = {};
    }
    Component.prototype.isReactComponent = {};
    Component.prototype.setState = function (patch) {
      if (patch && typeof patch === "object") this.state = Object.assign({}, this.state, patch);
    };
    Component.prototype.forceUpdate = function () {};
    Component.prototype.render = function () { return null; };

    return {
      Component: Component,
      createElement: createElement,
      Fragment: Fragment,
      useState: useState,
      useRef: useRef,
      useCallback: useCallback,
      useMemo: useMemo,
      useEffect: useEffect,
      useLayoutEffect: useEffect,
      useSyncExternalStore: useSyncExternalStore,
      mount: mount,
      report: report
    };
  })();

  /* --------------------------------- bootstrap -------------------------------- */
  var STORAGE_KEY = "dsh-liquid-glass.settings.v3";
  var envelope = {};
  var lastEnvelope = "";
  var pushing = false;

  function detectLang() {
    var lang = String((navigator && navigator.language) || "zh-CN");
    return lang;
  }

  function applyThemeMarker(theme) {
    try {
      if (theme === "dark") document.body.setAttribute("data-ds-dark-theme", "");
      else document.body.removeAttribute("data-ds-dark-theme");
    } catch (error) {}
  }

  function resolveTheme(settings, fallback) {
    var raw = settings && typeof settings.islandTheme === "string" ? settings.islandTheme : "auto";
    if (raw === "light" || raw === "dark") return raw;
    if (fallback === "light" || fallback === "dark") return fallback;
    return "dark";
  }

  function fullSettingsFrom(env) {
    if (env && env.settings && typeof env.settings === "object") return JSON.parse(JSON.stringify(env.settings));
    if (env && (env.plugins || env.layout || env.theme)) {
      return {
        island: true,
        islandPlugins: env.plugins || {},
        islandLayout: env.layout || {},
        islandTheme: env.theme === "light" ? "light" : env.theme === "dark" ? "dark" : "auto"
      };
    }
    return null;
  }

  function pushSettings(settings) {
    if (pushing) return;
    pushing = true;
    try {
      var next = { settings: settings, layout: settings.islandLayout || {}, theme: resolveTheme(settings, envelope && envelope.theme) };
      lastEnvelope = JSON.stringify(next);
      envelope = next;
      fetch("/liquid-glass/island/tools/desktop-settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next)
      }).catch(function () {});
    } catch (error) {}
    pushing = false;
  }

  function postToHost(message) {
    try {
      if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === "function") {
        window.chrome.webview.postMessage(message);
        return true;
      }
    } catch (error) {}
    return false;
  }

  // 外壳按光标是否在岛矩形内切换点击穿透, 进出时同步一次合成 mouseenter/mouseleave,
  // 保证悬停展开不受窗口交互开关切换的影响。
  function dispatchRootMouse(type) {
    try {
      var root = document.querySelector(".lg-island-root");
      if (root) root.dispatchEvent(new MouseEvent(type, { bubbles: false, cancelable: false }));
    } catch (error) {}
  }
  try {
    if (window.chrome && window.chrome.webview && typeof window.chrome.webview.addEventListener === "function") {
      window.chrome.webview.addEventListener("message", function (event) {
        var data = event && event.data;
        if (!data) return;
        if (data.type === "island-pointer-in") dispatchRootMouse("mouseenter");
        else if (data.type === "island-pointer-out") dispatchRootMouse("mouseleave");
      });
    }
  } catch (error) {}

  function postAnchor(settings, env) {
    var layout = settings && settings.islandLayout && typeof settings.islandLayout === "object" ? settings.islandLayout : null;
    var pos = layout && (layout.position === "left" || layout.position === "right" || layout.position === "center")
      ? layout.position
      : env && env.layout && (env.layout.position === "left" || env.layout.position === "right" || env.layout.position === "center")
        ? env.layout.position
        : "center";
    postToHost({ type: "island-anchor", position: pos });
  }

  function startEnvelopeWatch() {
    setInterval(function () {
      fetch("/state", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          var env = s && s.settings && typeof s.settings === "object" ? s.settings : {};
          var key = JSON.stringify(env);
          if (lastEnvelope && key && key !== "{}" && key !== lastEnvelope) {
            lastEnvelope = key;
            location.reload();
          }
        })
        .catch(function () {});
    }, 1500);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement("script");
      el.src = src;
      el.onload = function () { resolve(); };
      el.onerror = function () { reject(new Error("failed to load " + src)); };
      document.head.appendChild(el);
    });
  }

  function applyPlugin(plugin) {
    var captured = null;
    var localeService = {
      getSnapshot: function () { return { active: detectLang() }; },
      subscribe: function () { return function () {}; }
    };
    var themeService = {
      getTheme: function () {
        return { active: { colorScheme: document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light" } };
      }
    };
    var services = { locale: localeService, theme: themeService };
    var ctx = {
      get: function (name) { return Object.prototype.hasOwnProperty.call(services, name) ? services[name] : null; },
      on: function () { return function () {}; },
      effect: function (fn) {
        try {
          var dispose = fn();
          return typeof dispose === "function" ? dispose : function () {};
        } catch (error) {
          return function () {};
        }
      },
      slots: {
        inject: function (slot, fn) {
          try {
            var dispose = fn();
            return typeof dispose === "function" ? dispose : function () {};
          } catch (error) {
            console.error("[island-desktop] slot inject failed", slot, error);
            return function () {};
          }
        },
        register: function (entry, component) {
          if (entry && entry.name === "shell.overlay" && entry.id === "liquid-glass-island") captured = component;
          return function () {};
        },
        entriesOfSlot: function () { return []; },
        subscribe: function () { return function () {}; }
      },
      theme: themeService,
      layout: null
    };
    try {
      plugin.apply(ctx);
    } catch (error) {
      console.error("[island-desktop] apply failed", error);
    }
    if (!captured) {
      console.error("[island-desktop] island overlay was not registered");
      return;
    }
    var emptyList = { ids: [], byId: {} };
    var emptyStatus = new Map();
    var emptyWorkspaces = { items: [] };
    var rootVNode = MiniReact.createElement(captured, {
      useSessions: function (sel) { return typeof sel === "function" ? sel(emptyList) : emptyList; },
      useSessionStatus: function (sel) { return typeof sel === "function" ? sel(emptyStatus) : emptyStatus; },
      useWorkspaces: function (sel) { return typeof sel === "function" ? sel(emptyWorkspaces) : emptyWorkspaces; }
    });
    MiniReact.mount(rootVNode, document.getElementById("root"));
  }

  // 启动后预热一次展开动画(隐藏绘制), 避免首次悬停才首次光栅化面板造成 ~200ms 长帧。
  // 预热期间用 html[data-island-booting] 把岛设为几乎不可见, 完成后恢复显示。
  var prewarmStarted = false;
  function finishBooting() {
    try { document.documentElement.removeAttribute("data-island-booting"); } catch (error) {}
  }
  function prewarmIsland() {
    if (prewarmStarted) return;
    var root = document.querySelector(".lg-island-root");
    if (!root) {
      setTimeout(prewarmIsland, 200);
      return;
    }
    if (root.getAttribute("data-expanded") === "true") {
      finishBooting();
      return;
    }
    prewarmStarted = true;
    try { root.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false, cancelable: false })); } catch (error) {}
    setTimeout(function () {
      try { root.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false, cancelable: false })); } catch (error) {}
      setTimeout(finishBooting, 560);
    }, 560);
  }

  async function boot() {
    window.__islandDesktop = true;
    sendLog("info", "boot");
    var state = null;
    try {
      var res = await fetch("/state", { cache: "no-store" });
      state = await res.json();
    } catch (error) {}
    sendLog("info", "state fetched");
    envelope = state && state.settings && typeof state.settings === "object" ? state.settings : {};
    lastEnvelope = JSON.stringify(envelope);
    var full = fullSettingsFrom(envelope) || {};
    full.island = true;
    if (!full.islandLayout && envelope.layout) full.islandLayout = envelope.layout;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(full)); } catch (error) {}
    applyThemeMarker(resolveTheme(full, envelope.theme));
    postAnchor(full, envelope);

    var rawSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      var out = rawSetItem.call(this, key, value);
      try {
        if (key === STORAGE_KEY) {
          var parsed = JSON.parse(String(value));
          if (parsed && typeof parsed === "object") pushSettings(parsed);
        }
      } catch (error) {}
      return out;
    };

    window.__ModuleLoader__ = {
      load: function (mod) { window.__lgModule = mod; }
    };
    try {
      await loadScript("/bundle.js");
    } catch (error) {
      console.error("[island-desktop] bundle failed to load", error);
      return;
    }
    var mod = window.__lgModule;
    if (!mod || typeof mod.factory !== "function") {
      console.error("[island-desktop] bundle did not register");
      return;
    }
    var plugin = mod.factory(function (name) {
      if (name === "react") return MiniReact;
      return {};
    });
    sendLog("info", "bundle loaded");
    applyPlugin(plugin);
    sendLog("info", "mounted");
    startEnvelopeWatch();
    setTimeout(prewarmIsland, 60);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
</script>
</body>
</html>`;
