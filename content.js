(() => {
  // src/shared.js
  var LANG_PREFIXES = [
    "en",
    "th",
    "vi",
    "id",
    "ja",
    "zh-Hant",
    "zh-Hans",
    "ar",
    "pt",
    "es",
    "tr",
    "ru",
    "ms"
  ];
  var LANG_MAP = Object.fromEntries(LANG_PREFIXES.map((lang) => [lang.toLowerCase(), lang]));
  var MAIN_HOSTS = /* @__PURE__ */ new Set(["www.bilibili.com", "bilibili.com"]);
  var PAGE_HOSTS = /* @__PURE__ */ new Set([
    ...MAIN_HOSTS,
    "space.bilibili.com",
    "t.bilibili.com",
    "search.bilibili.com",
    "message.bilibili.com",
    "member.bilibili.com",
    "show.bilibili.com"
  ]);
  function analyzeUrl(urlStr) {
    let u;
    try {
      u = new URL(urlStr);
    } catch {
      return null;
    }
    const host = u.hostname.toLowerCase();
    if (!PAGE_HOSTS.has(host)) return null;
    const mainHost = MAIN_HOSTS.has(host);
    const segments = u.pathname.split("/").filter(Boolean);
    let lang = null;
    if (segments.length) {
      const first = segments[0].toLowerCase();
      if (Object.prototype.hasOwnProperty.call(LANG_MAP, first)) {
        lang = LANG_MAP[first];
        segments.shift();
      }
    }
    const restPath = "/" + segments.join("/");
    const siteParam = (u.searchParams.get("site") || "").trim().toUpperCase();
    const isHome = mainHost && (restPath === "/" || restPath === "/index.html");
    const isOverseas = Boolean(lang) || siteParam === "OVERSEAS";
    return {
      url: u,
      host,
      mainHost,
      lang,
      restPath,
      isHome,
      isOverseas,
      href: u.href
    };
  }
  function buildDesiredUrl(urlStr, desired, preferredLang = "zh-Hans") {
    const info = analyzeUrl(urlStr);
    if (!info) return null;
    const u = new URL(urlStr);
    const search = new URLSearchParams(u.search);
    let changed = false;
    if (search.has("site")) {
      search.delete("site");
      changed = true;
    }
    if (desired === "overseas") {
      if (info.lang) {
      } else if (info.isOverseas) {
        const rest = info.isHome ? "" : info.restPath;
        u.pathname = "/" + preferredLang + (rest === "/" ? "" : rest);
        if (search.has("lang")) search.delete("lang");
        changed = true;
      } else {
        const rest = info.isHome ? "" : info.restPath;
        u.pathname = "/" + preferredLang + (rest === "/" ? "" : rest);
        if (search.has("lang")) search.delete("lang");
        changed = true;
      }
    } else if (desired === "cn") {
      if (info.lang) {
        u.pathname = info.isHome ? "/" : info.restPath;
        if (search.has("lang")) search.delete("lang");
        changed = true;
      } else if (info.isOverseas) {
        u.pathname = info.isHome ? "/" : info.restPath;
        if (search.has("lang")) search.delete("lang");
        changed = true;
      }
    }
    if (changed) {
      const qs = search.toString();
      u.search = qs ? "?" + qs : "";
    }
    return u.href;
  }
  var CONFIG_COOKIE = "__bili_switch_cfg";

  // src/content.js
  var COOKIE_ATTRS = "; domain=.bilibili.com; path=/; max-age=31536000; SameSite=Lax";
  var GUARD_KEY = "__bili_site_switch_guard__";
  var ROUTE_CACHE_PREFIX = "__bili_route_";
  var ROUTE_CACHE_TTL = 6 * 60 * 60 * 1e3;
  function readCookie(name) {
    const match = document.cookie.match(
      new RegExp("(?:^|;\\s*)" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)")
    );
    return match ? match[1] : null;
  }
  function syncCookies(desired) {
    const userSite = desired === "overseas" ? "OVERSEAS" : "CN";
    const defaultSites = desired === "overseas" ? '["OVERSEAS"]' : '["CN"]';
    if (readCookie("user_site") !== userSite) {
      document.cookie = "user_site=" + userSite + COOKIE_ATTRS;
    }
    const rawDefault = readCookie("default_sites");
    let currentNormalized = "";
    if (rawDefault) {
      try {
        currentNormalized = JSON.stringify(JSON.parse(decodeURIComponent(rawDefault)));
      } catch {
        currentNormalized = "";
      }
    }
    if (currentNormalized !== defaultSites) {
      document.cookie = "default_sites=" + encodeURIComponent(defaultSites) + COOKIE_ATTRS;
    }
  }
  function clearGuard() {
    try {
      sessionStorage.removeItem(GUARD_KEY);
    } catch {
    }
  }
  function guardedReplace(target) {
    try {
      const now = Date.now();
      let record = null;
      try {
        record = JSON.parse(sessionStorage.getItem(GUARD_KEY) || "null");
      } catch {
        record = null;
      }
      if (record && record.target === target && now - record.ts < 5e3) {
        record.count += 1;
        if (record.count > 4) return;
      } else {
        record = { target, ts: now, count: 1 };
      }
      sessionStorage.setItem(GUARD_KEY, JSON.stringify(record));
    } catch {
    }
    window.location.replace(target);
  }
  function readConfig() {
    const raw = readCookie(CONFIG_COOKIE);
    if (!raw) return null;
    try {
      return JSON.parse(decodeURIComponent(raw));
    } catch {
      return null;
    }
  }
  function routeKey(info) {
    const segments = info.restPath.split("/").filter(Boolean);
    if (!segments.length) return "__root__";
    if (/^\d+$/.test(segments[0])) return ":numeric" + (segments[1] ? "/" + segments[1] : "");
    if (segments[0] === "v" && segments[1]) return "v/" + segments[1];
    return segments[0];
  }
  function cacheKey(info) {
    return ROUTE_CACHE_PREFIX + info.host + "_" + routeKey(info);
  }
  function getCachedSupport(info) {
    try {
      const raw = sessionStorage.getItem(cacheKey(info));
      if (!raw) return null;
      const record = JSON.parse(raw);
      if (!record || Date.now() - record.ts > ROUTE_CACHE_TTL) return null;
      return Boolean(record.supported);
    } catch {
      return null;
    }
  }
  function cacheSupport(info, supported) {
    try {
      sessionStorage.setItem(cacheKey(info), JSON.stringify({ supported, ts: Date.now() }));
    } catch {
    }
  }
  async function probeSupport(url) {
    try {
      const response = await fetch(url, {
        method: "HEAD",
        credentials: "include",
        redirect: "manual",
        cache: "no-store"
      });
      if (response.type === "opaqueredirect" || response.status === 0 || response.status >= 200 && response.status < 400) {
        return true;
      }
      if (response.status === 404 || response.status === 410) return false;
      return null;
    } catch {
      return null;
    }
  }
  async function handleOverseas(info) {
    const startHref = window.location.href;
    if (info.lang) {
      let supported2 = getCachedSupport(info);
      if (supported2 == null) {
        supported2 = await probeSupport(startHref);
        if (supported2 == null) {
          clearGuard();
          return;
        }
        cacheSupport(info, supported2);
      }
      if (supported2) {
        clearGuard();
        return;
      }
      if (window.location.href !== startHref) return;
      const fallback = buildDesiredUrl(startHref, "cn");
      if (fallback && fallback !== startHref) {
        guardedReplace(fallback);
      }
      return;
    }
    if (info.isOverseas) {
      clearGuard();
      return;
    }
    let supported = getCachedSupport(info);
    const target = buildDesiredUrl(startHref, "overseas");
    if (!target || target === startHref) {
      clearGuard();
      return;
    }
    if (supported == null) {
      supported = await probeSupport(target);
      if (supported == null) {
        clearGuard();
        return;
      }
      cacheSupport(info, supported);
    }
    if (!supported) {
      clearGuard();
      return;
    }
    if (window.location.href !== startHref) return;
    guardedReplace(target);
  }
  function applyDesired(desired, info) {
    syncCookies(desired);
    if (desired === "cn") {
      const matches = !info.isOverseas;
      if (matches) {
        clearGuard();
        return;
      }
      const target = buildDesiredUrl(window.location.href, "cn");
      if (target && target !== window.location.href) {
        guardedReplace(target);
      }
      return;
    }
    handleOverseas(info);
  }
  function applySync() {
    const config = readConfig();
    if (!config || config.scope !== "global") return false;
    const info = analyzeUrl(window.location.href);
    if (!info) return true;
    const desired = info.isHome ? config.homeMode : config.nonHomeMode;
    applyDesired(desired, info);
    return true;
  }
  async function enforce() {
    if (applySync()) return;
    let policy;
    try {
      policy = await chrome.runtime.sendMessage({ type: "getPolicy", url: window.location.href });
    } catch {
      return;
    }
    if (!policy || !policy.desired) return;
    const info = analyzeUrl(window.location.href);
    if (!info) return;
    applyDesired(policy.desired, info);
  }
  if (analyzeUrl(window.location.href)) {
    let lastHref = window.location.href;
    const checkLocationChange = () => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        enforce();
      }
    };
    enforce();
    window.addEventListener("popstate", checkLocationChange);
    window.addEventListener("hashchange", checkLocationChange);
    setInterval(checkLocationChange, 600);
    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === "enforce") {
        lastHref = window.location.href;
        enforce();
      }
    });
  }
})();
