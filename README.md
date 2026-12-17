# Bilibili 站点切换

一个精简的 Chrome / Edge (Manifest V3) 扩展，一键在 B 站大陆版与国际版（多语言，无广告）之间切换。

## 安装

1. 点击上面绿色的 `Code` 按钮，选择 `Download ZIP` 下载到本地
2. 打开 `chrome://extensions`（Edge 打开 `edge://extensions`）
3. 打开右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择本目录 `bilibili-site-switch`
5. （可选）将扩展图标固定到工具栏

## 使用

点击工具栏图标，所有设置都在同一个弹窗里完成：

- **站点版本**：选择「大陆版」或「国际版」。
- **作用档位**：
  - **浏览器全局**（默认）：所有 B 站页面强制使用所选版本；即使 B 站把页面重路由到大陆版/国际版，也会自动拽回所选版本。
  - **仅首页**：只有 B 站首页随所选版本切换，其余页面保持大陆版。
  - **仅当前页**：只把所选版本绑定到当前 B 站标签页，其他标签页不受影响。
  - **首页国际版，其他大陆版**：固定档位，首页强制国际版、其余页面强制大陆版（选择该档位时版本开关由档位固定）。
- **弹出窗口外观**：跟随设备（默认）/ 浅色 / 深色；界面组件使用 Fluent UI React v9。
- 切换会写入两个 Cookie（域 `.bilibili.com`，路径 `/`，有效期一年）：
  - 国际版：`user_site=OVERSEAS`，`default_sites=["OVERSEAS"]`（URL 编码存储）
  - 大陆版：`user_site=CN`，`default_sites=["CN"]`
- 已打开的 B 站标签页会自动跳转/刷新，使新设置生效。
- 重新登录 B 站后，登录流程可能把 `default_sites` 改回账号默认值，在弹窗里重新点一次对应版本即可。扩展只读写上述两个 Cookie，不会读取或修改登录 Cookie。

## 原理

之前可以通过访问 bilibili.com/zh-Hans 或其他语言路径打开无广告、支持翻译的国际版页面，现在访问 bilibili.com/zh-Hans 会 302 跳回主站。

实测把站点偏好 Cookie user_site 设为 OVERSEAS 后，可以访问海外版。登录状态下，B 站选择 CN 还是 OVERSEAS，只看 default_sites，不再看 user_site；而登录返回时会把 default_sites 重新覆盖成账号默认值（大陆账号通常只包含 CN）。所以只改 user_site 对已登录的浏览器不起作用。

### 稳定使用海外版的设置方法（以 Chrome 为例，作为插件功能的参考，无需自己执行）

需要两个 Cookie（作用域都是 `.bilibili.com`、path=/）：

| Cookie | 值 | 说明 |
|---|---|---|
| `user_site` | `OVERSEAS` | 登录前/未登录、服务端跳转以及页面脚本回写用 |
| `default_sites` | `["OVERSEAS"]` | 登录态下决定站点；只放 OVERSEAS |

注意不要写成 `["CN","OVERSEAS"]`：passport 相关页面的逻辑是“只要 default_sites 包含 CN，在海外路径 /zh-Hans 上就会跳回 CN”，所以只保留 OVERSEAS 才不会来回跳。

操作时机：先完成登录并等页面跳转结束，再在任意 bilibili.com 页面打开 DevTools Console 执行：

```js
(() => {
  const attrs = '; domain=.bilibili.com; path=/; max-age=31536000; SameSite=Lax';
  document.cookie = 'user_site=OVERSEAS' + attrs;
  document.cookie = 'default_sites=' + encodeURIComponent('["OVERSEAS"]') + attrs;
  console.log('user_site=', document.cookie.match(/(?:^|; )user_site=([^;]+)/)?.[1]);
  console.log('default_sites=',
    decodeURIComponent(document.cookie.match(/(?:^|; )default_sites=([^;]+)/)?.[1] || ''));
})()
```

然后刷新页面，或直接打开 https://www.bilibili.com/zh-Hans 。（如果 Console 提示不允许粘贴，先输入 `allow pasting` 回车再粘贴。）

也可以手动改：DevTools → Application → Storage → Cookies → https://www.bilibili.com ，把 `user_site` 改为 `OVERSEAS`，把 `default_sites` 改为 `["OVERSEAS"]`（没有就新增一条，Domain 填 `.bilibili.com`，Path 填 `/`，有效期设一年）。

避免被登录流程覆盖：

- `default_sites` 会在重新登录时被登录响应覆盖回账号默认值，`user_site` 也会被页面脚本按当前站点回写。因此每次重新登录后都要再执行一次上面的代码，再刷新。
- 想一劳永逸，可以装 Tampermonkey 并添加下面这个用户脚本，在每次页面加载时（包括登录完成后的跳转）自动把两个 Cookie 改回来：

```js
// ==UserScript==
// @name         Bilibili 固定海外版
// @namespace    local
// @version      1
// @match        *://*.bilibili.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
(() => {
  const ATTR = '; domain=.bilibili.com; path=/; max-age=31536000; SameSite=Lax';
  const fix = () => {
    if (!/(?:^|; )user_site=OVERSEAS(?:;|$)/.test(document.cookie)) {
      document.cookie = 'user_site=OVERSEAS' + ATTR;
    }
    const raw = document.cookie.match(/(?:^|; )default_sites=([^;]*)/)?.[1] || '';
    let ok = false;
    try { ok = JSON.stringify(JSON.parse(decodeURIComponent(raw))) === '["OVERSEAS"]'; } catch (e) {}
    if (!ok) {
      document.cookie = 'default_sites=' + encodeURIComponent('["OVERSEAS"]') + ATTR;
    }
  };
  fix();
  const timer = setInterval(fix, 1000);
  setTimeout(() => clearInterval(timer), 15000);
})();
```

另外别清理 bilibili.com 的站点数据或退出登录，否则 Cookie 会被清掉，需要重新设置。

验证修复生效：

在 https://www.bilibili.com/zh-Hans 页面运行：

```js
(async () => {
  const get = n => document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)'))?.[1] ?? null;
  const ds = get('default_sites');
  const r = await fetch('/zh-Hans?_=' + Date.now(), { redirect: 'manual', credentials: 'include' });
  const ads = [...document.querySelectorAll('*')].filter(el => el.children.length === 0 && el.textContent.trim() === '广告');
  const firstScreenAds = ads.filter(el => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && b.top < innerHeight && b.bottom > 0;
  });
  return {
    url: location.href,
    title: document.title,
    user_site: get('user_site'),
    default_sites: ds ? decodeURIComponent(ds) : null,
    zhHans: { type: r.type, status: r.status }, // 需要 type: "basic", status: 200
    firstScreenAdLabels: firstScreenAds.length   // 需要 0
  };
})()
```
