const MODES = {
  cn: {
    label: '大陆版',
    status: '当前：大陆版',
    userSite: 'CN',
    defaultSites: '["CN"]'
  },
  overseas: {
    label: '国际版',
    status: '当前：国际版 · 无广告',
    userSite: 'OVERSEAS',
    defaultSites: '["OVERSEAS"]'
  }
};

const EXPIRY_SECONDS = 365 * 24 * 60 * 60;
const BILI_TAB_PATTERNS = ['*://*.bilibili.com/*', '*://bilibili.com/*'];

const segmented = document.getElementById('segmented');
const statusEl = document.querySelector('.status');
const statusText = document.getElementById('statusText');
const buttons = [...document.querySelectorAll('.segment')];

let currentMode = null;
let busy = false;

function parseSites(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item === 'CN' || item === 'OVERSEAS');
  } catch {
    return [];
  }
}

async function getCookieValue(name) {
  const cookies = await chrome.cookies.getAll({ domain: 'bilibili.com', name });
  if (!cookies.length) return null;
  const preferred =
    cookies.find((c) => c.domain === '.bilibili.com' && c.path === '/') || cookies[cookies.length - 1];
  return preferred ? preferred.value : null;
}

function render(mode) {
  currentMode = mode;
  segmented.dataset.active = mode || '';
  segmented.classList.toggle('has-mode', Boolean(mode));
  for (const button of buttons) {
    const active = button.dataset.mode === mode;
    button.setAttribute('aria-checked', active ? 'true' : 'false');
    button.tabIndex = active || (!mode && button.dataset.mode === 'cn') ? 0 : -1;
  }
}

function setStatus(text, kind = 'normal') {
  statusText.textContent = text;
  statusEl.classList.toggle('is-active', kind === 'active');
  statusEl.classList.toggle('is-error', kind === 'error');
}

async function readState() {
  const [userSite, defaultSitesRaw] = await Promise.all([
    getCookieValue('user_site'),
    getCookieValue('default_sites')
  ]);
  return { userSite, defaultSitesRaw, sites: parseSites(defaultSitesRaw) };
}

async function detectMode() {
  const { userSite, sites } = await readState();
  if (sites.length === 1) {
    return sites[0] === 'OVERSEAS' ? 'overseas' : 'cn';
  }
  if (userSite === 'OVERSEAS' || userSite === 'CN') {
    return userSite === 'OVERSEAS' ? 'overseas' : 'cn';
  }
  return 'cn';
}

async function removeCookieVariants(name) {
  const existing = await chrome.cookies.getAll({ domain: 'bilibili.com', name });
  await Promise.all(
    existing.map((cookie) => {
      const host = cookie.domain.replace(/^\./, '');
      const url = `https://${host}${cookie.path || '/'}`;
      return chrome.cookies.remove({ url, name: cookie.name, storeId: cookie.storeId }).catch(() => null);
    })
  );
}

async function writeMode(mode) {
  const config = MODES[mode];
  const expirationDate = Math.floor(Date.now() / 1000) + EXPIRY_SECONDS;
  const base = {
    url: 'https://www.bilibili.com/',
    domain: '.bilibili.com',
    path: '/',
    secure: true,
    sameSite: 'lax',
    expirationDate
  };

  await removeCookieVariants('user_site');
  await removeCookieVariants('default_sites');

  await chrome.cookies.set({ ...base, name: 'user_site', value: config.userSite });
  await chrome.cookies.set({
    ...base,
    name: 'default_sites',
    value: encodeURIComponent(config.defaultSites)
  });
}

async function reloadBiliTabs() {
  const tabs = await chrome.tabs.query({ url: BILI_TAB_PATTERNS });
  const reloadable = tabs.filter((tab) => typeof tab.id === 'number');
  await Promise.all(reloadable.map((tab) => chrome.tabs.reload(tab.id).catch(() => null)));
  return reloadable.length;
}

async function switchMode(mode) {
  if (busy || !MODES[mode]) return;
  const config = MODES[mode];
  const expectedSite = mode === 'overseas' ? 'OVERSEAS' : 'CN';
  busy = true;

  try {
    const { userSite, sites } = await readState();
    const alreadySet =
      userSite === config.userSite && sites.length === 1 && sites[0] === expectedSite;

    if (alreadySet) {
      render(mode);
      setStatus(config.status, 'active');
      return;
    }

    segmented.classList.add('is-busy');
    setStatus('正在切换…');

    await writeMode(mode);
    const count = await reloadBiliTabs();
    render(mode);
    if (count > 0) {
      setStatus(`已切换到${config.label}，已刷新 ${count} 个 B 站标签页`, 'active');
      setTimeout(() => {
        if (!busy && currentMode === mode) setStatus(config.status, 'active');
      }, 1600);
    } else {
      setStatus(config.status, 'active');
    }
  } catch (error) {
    setStatus(`切换失败：${error && error.message ? error.message : '未知错误'}`, 'error');
  } finally {
    busy = false;
    segmented.classList.remove('is-busy');
  }
}

async function init() {
  try {
    const mode = await detectMode();
    render(mode);
    setStatus(MODES[mode].status, 'active');
  } catch (error) {
    render(null);
    setStatus(`读取失败：${error && error.message ? error.message : '未知错误'}`, 'error');
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => switchMode(button.dataset.mode));
  button.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const nextMode = button.dataset.mode === 'cn' ? 'overseas' : 'cn';
    const nextButton = buttons.find((item) => item.dataset.mode === nextMode);
    nextButton.focus();
    switchMode(nextMode);
  });
}

init();
