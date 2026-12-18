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
  function analyzeUrl(urlStr) {
    let u;
    try {
      u = new URL(urlStr);
    } catch {
      return null;
    }
    if (!MAIN_HOSTS.has(u.hostname.toLowerCase())) return null;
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
    const isHome = restPath === "/" || restPath === "/index.html";
    const isOverseas = Boolean(lang) || siteParam === "OVERSEAS";
    return {
      url: u,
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
  function applySync() {
    const config = readConfig();
    if (!config || config.scope !== "global") return false;
    const info = analyzeUrl(window.location.href);
    if (!info) return false;
    const desired = info.isHome ? config.homeMode : config.nonHomeMode;
    syncCookies(desired);
    const matches = desired === "overseas" ? info.isOverseas : !info.isOverseas;
    if (matches) {
      clearGuard();
      return true;
    }
    const target = buildDesiredUrl(window.location.href, desired);
    if (target && target !== window.location.href) {
      guardedReplace(target);
    }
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
    const desired = policy.desired;
    const info = analyzeUrl(window.location.href);
    if (!info) return;
    syncCookies(desired);
    const matches = desired === "overseas" ? info.isOverseas : !info.isOverseas;
    if (matches) {
      clearGuard();
      return;
    }
    const target = buildDesiredUrl(window.location.href, desired);
    if (target && target !== window.location.href) {
      guardedReplace(target);
    }
  }
  var lastHref = window.location.href;
  function checkLocationChange() {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      enforce();
    }
  }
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
})();
