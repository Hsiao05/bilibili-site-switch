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
var SCOPES = ["global", "current"];
var MODES = ["cn", "overseas"];
var THEMES = ["system", "light", "dark"];
function isMainBiliUrl(urlStr) {
  if (!urlStr) return false;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return PAGE_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}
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
function desiredFor(urlStr, settings, tabId) {
  const info = analyzeUrl(urlStr);
  if (!info) return null;
  if (settings.scope === "global") {
    return info.isHome ? settings.homeMode : settings.nonHomeMode;
  }
  if (settings.scope === "current") {
    if (settings.boundTabId != null && tabId === settings.boundTabId) {
      return info.isHome ? settings.homeMode : settings.nonHomeMode;
    }
    return null;
  }
  return null;
}
var CONFIG_COOKIE = "__bili_switch_cfg";
var COOKIE_TARGETS = {
  cn: { userSite: "CN", defaultSites: '["CN"]' },
  overseas: { userSite: "OVERSEAS", defaultSites: '["OVERSEAS"]' }
};

// src/background.js
var BILI_TAB_PATTERNS = ["*://*.bilibili.com/*", "*://bilibili.com/*"];
var EXPIRY_SECONDS = 365 * 24 * 60 * 60;
var DEFAULT_SETTINGS = {
  scope: "global",
  homeMode: "cn",
  nonHomeMode: "cn",
  theme: "system",
  boundTabId: null
};
var queue = Promise.resolve();
function enqueue(task) {
  const next = queue.then(task, task);
  queue = next.catch(() => {
  });
  return next;
}
function normalizeMode(value, fallback = "cn") {
  return MODES.includes(value) ? value : fallback;
}
function migrateSettings(raw, cookieMode = "cn") {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SETTINGS, homeMode: cookieMode, nonHomeMode: cookieMode };
  }
  const settings = { ...raw };
  const legacyMode = normalizeMode(settings.mode, normalizeMode(settings.homeMode, cookieMode));
  const hasNewModes = MODES.includes(settings.homeMode) && MODES.includes(settings.nonHomeMode);
  if (!hasNewModes) {
    if (settings.scope === "home") {
      settings.homeMode = legacyMode;
      settings.nonHomeMode = "cn";
      settings.scope = "global";
    } else if (settings.scope === "homeOverseasOtherCn") {
      settings.homeMode = "overseas";
      settings.nonHomeMode = "cn";
      settings.scope = "global";
    } else {
      settings.homeMode = normalizeMode(settings.homeMode, legacyMode);
      settings.nonHomeMode = normalizeMode(settings.nonHomeMode, legacyMode);
    }
  } else {
    settings.homeMode = normalizeMode(settings.homeMode);
    settings.nonHomeMode = normalizeMode(settings.nonHomeMode);
  }
  if (!SCOPES.includes(settings.scope)) settings.scope = "global";
  if (!THEMES.includes(settings.theme)) settings.theme = "system";
  if (settings.scope !== "current" || typeof settings.boundTabId !== "number") {
    settings.boundTabId = null;
  }
  delete settings.mode;
  return { ...DEFAULT_SETTINGS, ...settings };
}
async function detectCookieMode() {
  const cookies = await chrome.cookies.getAll({ domain: "bilibili.com" });
  const pick = (name) => {
    const list = cookies.filter((cookie) => cookie.name === name);
    if (!list.length) return null;
    const preferred = list.find((cookie) => cookie.domain === ".bilibili.com" && cookie.path === "/") || list[list.length - 1];
    return preferred.value;
  };
  const userSite = pick("user_site");
  const rawSites = pick("default_sites");
  let sites = [];
  if (rawSites) {
    try {
      const parsed = JSON.parse(decodeURIComponent(rawSites));
      if (Array.isArray(parsed)) {
        sites = parsed.filter((site) => site === "CN" || site === "OVERSEAS");
      }
    } catch {
      sites = [];
    }
  }
  if (sites.length === 1) return sites[0] === "OVERSEAS" ? "overseas" : "cn";
  if (userSite === "OVERSEAS" || userSite === "CN") {
    return userSite === "OVERSEAS" ? "overseas" : "cn";
  }
  return "cn";
}
async function setConfigCookie(settings) {
  const payload = {
    scope: settings.scope,
    homeMode: settings.homeMode,
    nonHomeMode: settings.nonHomeMode,
    boundTabId: settings.boundTabId
  };
  try {
    await chrome.cookies.set({
      url: "https://www.bilibili.com/",
      domain: ".bilibili.com",
      path: "/",
      secure: true,
      sameSite: "lax",
      expirationDate: Math.floor(Date.now() / 1e3) + EXPIRY_SECONDS,
      name: CONFIG_COOKIE,
      value: encodeURIComponent(JSON.stringify(payload))
    });
  } catch {
  }
}
async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
  await setConfigCookie(settings);
  return settings;
}
async function initStorage() {
  const stored = await chrome.storage.local.get("settings");
  const cookieMode = await detectCookieMode();
  const settings = stored.settings ? migrateSettings(stored.settings, cookieMode) : { ...DEFAULT_SETTINGS, homeMode: cookieMode, nonHomeMode: cookieMode };
  return saveSettings(settings);
}
async function getSettings() {
  const stored = await chrome.storage.local.get("settings");
  if (!stored.settings) return initStorage();
  const settings = migrateSettings(stored.settings);
  if (JSON.stringify(settings) !== JSON.stringify(stored.settings)) {
    return saveSettings(settings);
  }
  return settings;
}
async function removeCookieVariants(name) {
  const existing = await chrome.cookies.getAll({ domain: "bilibili.com", name });
  await Promise.all(
    existing.map((cookie) => {
      const host = cookie.domain.replace(/^\./, "");
      const url = `https://${host}${cookie.path || "/"}`;
      return chrome.cookies.remove({ url, name: cookie.name, storeId: cookie.storeId }).catch(() => null);
    })
  );
}
async function setPreferenceCookies(mode) {
  const target = COOKIE_TARGETS[mode];
  if (!target) return;
  const expirationDate = Math.floor(Date.now() / 1e3) + EXPIRY_SECONDS;
  const base = {
    url: "https://www.bilibili.com/",
    domain: ".bilibili.com",
    path: "/",
    secure: true,
    sameSite: "lax",
    expirationDate
  };
  await removeCookieVariants("user_site");
  await removeCookieVariants("default_sites");
  await chrome.cookies.set({ ...base, name: "user_site", value: target.userSite });
  await chrome.cookies.set({
    ...base,
    name: "default_sites",
    value: encodeURIComponent(target.defaultSites)
  });
}
async function getBiliTabs() {
  return chrome.tabs.query({ url: BILI_TAB_PATTERNS });
}
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return null;
  let url = tab.url;
  if (!url) {
    try {
      const full = await chrome.tabs.get(tab.id);
      url = full.url;
    } catch {
      url = void 0;
    }
  }
  return { ...tab, url };
}
async function pickCurrentTab(settings) {
  const active = await getActiveTab();
  if (active && isMainBiliUrl(active.url)) return active;
  if (settings.boundTabId != null) {
    const bound = await chrome.tabs.get(settings.boundTabId).catch(() => null);
    if (bound && isMainBiliUrl(bound.url)) return bound;
  }
  const stored = await chrome.storage.local.get("lastBiliTabId");
  if (stored.lastBiliTabId != null) {
    const last = await chrome.tabs.get(stored.lastBiliTabId).catch(() => null);
    if (last && isMainBiliUrl(last.url)) return last;
  }
  return null;
}
async function applyToTab(tab, desired) {
  if (!tab || typeof tab.id !== "number" || !isMainBiliUrl(tab.url)) return;
  const info = analyzeUrl(tab.url);
  if (!info) return;
  const matches = desired === "overseas" ? info.isOverseas : !info.isOverseas;
  if (matches) {
    await chrome.tabs.reload(tab.id).catch(() => null);
    return;
  }
  if (desired === "cn") {
    const target = buildDesiredUrl(tab.url, desired);
    if (target && target !== tab.url) {
      await chrome.tabs.update(tab.id, { url: target }).catch(() => null);
    }
    return;
  }
  if (info.isHome || !info.mainHost) {
    const target = buildDesiredUrl(tab.url, desired);
    if (target && target !== tab.url) {
      await chrome.tabs.update(tab.id, { url: target }).catch(() => null);
      return;
    }
  }
  await chrome.tabs.reload(tab.id).catch(() => null);
}
async function buildState() {
  const settings = await getSettings();
  const active = await getActiveTab();
  let boundTab = null;
  if (settings.scope === "current" && settings.boundTabId != null) {
    const tab = await chrome.tabs.get(settings.boundTabId).catch(() => null);
    if (tab) {
      boundTab = {
        id: tab.id,
        url: tab.url || null,
        isBili: isMainBiliUrl(tab.url)
      };
    }
  }
  let topMode = null;
  if (settings.scope === "global") {
    topMode = settings.homeMode === settings.nonHomeMode ? settings.homeMode : null;
  } else {
    const target = boundTab && boundTab.isBili ? boundTab : active && isMainBiliUrl(active.url) ? active : null;
    if (target) {
      const info = analyzeUrl(target.url);
      if (info) topMode = info.isHome ? settings.homeMode : settings.nonHomeMode;
    }
  }
  return {
    ok: true,
    settings,
    topMode,
    activeTab: active ? {
      id: active.id,
      url: active.url || null,
      isBili: isMainBiliUrl(active.url),
      windowId: active.windowId
    } : null,
    boundTab
  };
}
async function updateSettings(patch = {}) {
  const prev = await getSettings();
  const settings = { ...prev };
  if (patch.theme && THEMES.includes(patch.theme)) {
    settings.theme = patch.theme;
  }
  let requestedScope = null;
  if (patch.scope && SCOPES.includes(patch.scope)) {
    requestedScope = patch.scope;
    settings.scope = patch.scope;
  }
  const active = await getActiveTab();
  const activeIsBili = Boolean(active && isMainBiliUrl(active.url));
  if (settings.scope === "current") {
    if (requestedScope || patch.mode || settings.boundTabId == null) {
      let target = null;
      if (activeIsBili) {
        target = active;
      } else if (settings.boundTabId != null) {
        const bound = await chrome.tabs.get(settings.boundTabId).catch(() => null);
        if (bound && isMainBiliUrl(bound.url)) target = bound;
      }
      if (!target) target = await pickCurrentTab(settings);
      if (requestedScope || patch.mode) {
        settings.boundTabId = activeIsBili ? active.id : target ? target.id : null;
      } else if (settings.boundTabId == null && target) {
        settings.boundTabId = target.id;
      }
    }
  } else if (requestedScope) {
    settings.boundTabId = null;
  }
  const homeRequested = patch.homeMode && MODES.includes(patch.homeMode);
  const nonHomeRequested = patch.nonHomeMode && MODES.includes(patch.nonHomeMode);
  if (homeRequested) settings.homeMode = patch.homeMode;
  if (nonHomeRequested) settings.nonHomeMode = patch.nonHomeMode;
  if (patch.mode && MODES.includes(patch.mode)) {
    if (settings.scope === "global") {
      settings.homeMode = patch.mode;
      settings.nonHomeMode = patch.mode;
    } else {
      let target = null;
      if (settings.boundTabId != null) {
        target = await chrome.tabs.get(settings.boundTabId).catch(() => null);
      }
      if (!target || !isMainBiliUrl(target.url)) {
        target = activeIsBili ? active : await pickCurrentTab(settings);
      }
      if (target) {
        if (settings.boundTabId == null) settings.boundTabId = target.id;
        const info = analyzeUrl(target.url);
        if (info && info.isHome) {
          settings.homeMode = patch.mode;
        } else if (info) {
          settings.nonHomeMode = patch.mode;
        } else {
          settings.homeMode = patch.mode;
          settings.nonHomeMode = patch.mode;
        }
      } else {
        settings.homeMode = patch.mode;
        settings.nonHomeMode = patch.mode;
      }
    }
  }
  await saveSettings(settings);
  const scopeChanged = settings.scope !== prev.scope;
  const homeModeChanged = settings.homeMode !== prev.homeMode;
  const nonHomeModeChanged = settings.nonHomeMode !== prev.nonHomeMode;
  const modeRequested = Boolean(patch.mode && MODES.includes(patch.mode));
  if (settings.scope === "global") {
    if (scopeChanged || modeRequested || homeModeChanged || nonHomeModeChanged) {
      let jarMode = settings.homeMode;
      if (activeIsBili) {
        const activeInfo = analyzeUrl(active.url);
        if (activeInfo) {
          jarMode = activeInfo.isHome ? settings.homeMode : settings.nonHomeMode;
        }
      }
      await setPreferenceCookies(jarMode);
      const tabs = await getBiliTabs();
      for (const tab of tabs) {
        const info = analyzeUrl(tab.url);
        if (!info) continue;
        if (scopeChanged || modeRequested || info.isHome && homeModeChanged || !info.isHome && nonHomeModeChanged) {
          await applyToTab(tab, info.isHome ? settings.homeMode : settings.nonHomeMode);
        }
      }
    }
  } else if (settings.scope === "current" && settings.boundTabId != null) {
    const tab = await chrome.tabs.get(settings.boundTabId).catch(() => null);
    if (tab && isMainBiliUrl(tab.url)) {
      const info = analyzeUrl(tab.url);
      if (info) {
        const relevant = scopeChanged || modeRequested || info.isHome && homeModeChanged || !info.isHome && nonHomeModeChanged;
        if (relevant) {
          const desired = info.isHome ? settings.homeMode : settings.nonHomeMode;
          await setPreferenceCookies(desired);
          await applyToTab(tab, desired);
        }
      }
    }
  }
  return buildState();
}
chrome.runtime.onInstalled.addListener(() => {
  enqueue(() => initStorage());
});
chrome.runtime.onStartup.addListener(() => {
  enqueue(() => initStorage());
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId).then((tab) => {
    if (isMainBiliUrl(tab.url)) {
      return chrome.storage.local.set({ lastBiliTabId: tabId });
    }
    return null;
  }).catch(() => null);
});
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (isMainBiliUrl(tab.url)) {
    chrome.storage.local.set({ lastBiliTabId: tabId }).catch(() => null);
  }
});
chrome.tabs.onRemoved.addListener((tabId) => {
  enqueue(async () => {
    const settings = await getSettings();
    if (settings.boundTabId === tabId) {
      settings.boundTabId = null;
      await saveSettings(settings);
    }
    const stored = await chrome.storage.local.get("lastBiliTabId");
    if (stored.lastBiliTabId === tabId) {
      await chrome.storage.local.remove("lastBiliTabId");
    }
  });
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;
  if (message.type === "getPolicy") {
    (async () => {
      const settings = await getSettings();
      const url = typeof message.url === "string" ? message.url : sender.tab?.url || "";
      const desired = desiredFor(url, settings, sender.tab?.id);
      return {
        desired,
        scope: settings.scope,
        homeMode: settings.homeMode,
        nonHomeMode: settings.nonHomeMode
      };
    })().then(sendResponse).catch(() => sendResponse({ desired: null }));
    return true;
  }
  if (message.type === "getState") {
    buildState().then(sendResponse).catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  if (message.type === "updateSettings") {
    enqueue(() => updateSettings(message.patch || {})).then(sendResponse).catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  return false;
});
