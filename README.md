# Bilibili 站点切换

一个精简的 Chrome / Edge (Manifest V3) 扩展，一键在 B 站大陆版与国际版（无广告）之间切换。

## 安装

1. 打开 `chrome://extensions`（Edge 打开 `edge://extensions`）
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」，选择本目录 `bilibili-site-switch`
4. 将扩展图标固定到工具栏

## 使用

- 点击工具栏图标，选择「大陆版」或「国际版」即可。
- 切换会写入两个 Cookie（域 `.bilibili.com`，路径 `/`，有效期一年）：
  - 国际版：`user_site=OVERSEAS`，`default_sites=["OVERSEAS"]`（URL 编码存储）
  - 大陆版：`user_site=CN`，`default_sites=["CN"]`
- 已打开的 B 站标签页会自动刷新，使新设置生效。
- 重新登录 B 站后，登录流程可能把 `default_sites` 改回账号默认值，再点一次对应版本即可。扩展只读写上述两个 Cookie，不会读取或修改登录 Cookie。
