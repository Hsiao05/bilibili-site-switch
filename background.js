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
var SCOPES = ["global", "home", "current", "homeOverseasOtherCn"];
var MODES = ["cn", "overseas"];
var THEMES = ["system", "light", "dark"];
function isMainBiliUrl(urlStr) {
  if (!urlStr) return false;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return MAIN_HOSTS.has(u.hostname.toLowerCase());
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
function desiredFor(urlStr, settings, tabId) {
  const info = analyzeUrl(urlStr);
  if (!info) return null;
  switch (settings.scope) {
    case "global":
      return settings.mode;
    case "home":
      return info.isHome ? settings.mode : "cn";
    case "homeOverseasOtherCn":
      return info.isHome ? "overseas" : "cn";
    case "current":
      return settings.boundTabId != null && tabId === settings.boundTabId ? settings.mode : null;
    default:
      return null;
  }
}
var COOKIE_TARGETS = {
  cn: { userSite: "CN", defaultSites: '["CN"]' },
  overseas: { userSite: "OVERSEAS", defaultSites: '["OVERSEAS"]' }
};

// src/background.js
var BILI_TAB_PATTERNS = ["*://www.bilibili.com/*", "*://bilibili.com/*"];
var EXPIRY_SECONDS = 365 * 24 * 60 * 60;
var DEFAULT_SETTINGS = {
  mode: "overseas",
  scope: "global",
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
async function detectCookieMode() {
  const cookies = await chrome.cookies.getAll({ domain: "bilibili.com" });
  const pick = (name) => {
    const list = cookies.filter((c) => c.name === name);
    if (!list.length) return null;
    const preferred = list.find((c) => c.domain === ".bilibili.com" && c.path === "/") || list[list.length - 1];
    return preferred.value;
  };
  const userSite = pick("user_site");
  const rawSites = pick("default_sites");
  let sites = [];
  if (rawSites) {
    try {
      const parsed = JSON.parse(decodeURIComponent(rawSites));
      if (Array.isArray(parsed)) {
        sites = parsed.filter((s) => s === "CN" || s === "OVERSEAS");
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
async function initStorage() {
  const stored = await chrome.storage.local.get("settings");
  let settings = stored.settings;
  if (!settings) {
    settings = { ...DEFAULT_SETTINGS, mode: await detectCookieMode() };
  } else {
    settings = { ...DEFAULT_SETTINGS, ...settings };
    if (!MODES.includes(settings.mode)) settings.mode = "cn";
    if (!SCOPES.includes(settings.scope)) settings.scope = "global";
    if (!THEMES.includes(settings.theme)) settings.theme = "system";
    if (settings.scope !== "current") settings.boundTabId = null;
  }
  await chrome.storage.local.set({ settings });
  return settings;
}
async function getSettings() {
  const stored = await chrome.storage.local.get("settings");
  if (stored.settings) {
    const settings = { ...DEFAULT_SETTINGS, ...stored.settings };
    if (settings.scope !== "current") settings.boundTabId = null;
    return settings;
  }
  return initStorage();
}
async function saveSettings(settings) {
  await chrome.storage.local.set({ settings });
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
  } else {
    const target = buildDesiredUrl(tab.url, desired);
    if (target && target !== tab.url) {
      await chrome.tabs.update(tab.id, { url: target }).catch(() => null);
    }
  }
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
  return {
    ok: true,
    settings,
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
  const requestedMode = patch.mode && MODES.includes(patch.mode) && settings.scope !== "homeOverseasOtherCn";
  if (requestedMode) {
    settings.mode = patch.mode;
  }
  const requestedScope = patch.scope && SCOPES.includes(patch.scope);
  if (requestedScope) {
    settings.scope = patch.scope;
  }
  if (settings.scope === "current" && (requestedScope || requestedMode)) {
    const active = await getActiveTab();
    if (active && isMainBiliUrl(active.url)) {
      settings.boundTabId = active.id;
    } else if (requestedScope || settings.boundTabId == null) {
      const picked = await pickCurrentTab(settings);
      settings.boundTabId = picked ? picked.id : null;
    }
  } else if (settings.scope !== "current" && requestedScope) {
    settings.boundTabId = null;
  }
  await saveSettings(settings);
  const scopeChanged = settings.scope !== prev.scope;
  const modeChanged = settings.mode !== prev.mode;
  if (settings.scope === "global") {
    if (scopeChanged || modeChanged || requestedMode) {
      await setPreferenceCookies(settings.mode);
      const tabs = await getBiliTabs();
      await Promise.all(tabs.map((tab) => applyToTab(tab, settings.mode)));
    }
  } else if (settings.scope === "home") {
    if (scopeChanged || modeChanged || requestedMode) {
      await setPreferenceCookies(settings.mode);
      const tabs = await getBiliTabs();
      for (const tab of tabs) {
        const info = analyzeUrl(tab.url);
        if (!info) continue;
        await applyToTab(tab, info.isHome ? settings.mode : "cn");
      }
    }
  } else if (settings.scope === "current") {
    if ((scopeChanged || modeChanged || requestedMode) && settings.boundTabId != null) {
      const tab = await chrome.tabs.get(settings.boundTabId).catch(() => null);
      if (tab && isMainBiliUrl(tab.url)) {
        await setPreferenceCookies(settings.mode);
        await applyToTab(tab, settings.mode);
      }
    }
  } else if (settings.scope === "homeOverseasOtherCn") {
    if (scopeChanged) {
      await setPreferenceCookies("cn");
      const tabs = await getBiliTabs();
      for (const tab of tabs) {
        const info = analyzeUrl(tab.url);
        if (!info) continue;
        const desired = info.isHome ? "overseas" : "cn";
        await applyToTab(tab, desired);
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
        mode: settings.mode,
        scope: settings.scope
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
