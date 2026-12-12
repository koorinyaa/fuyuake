// ==UserScript==
// @name         MagrailBot
// @namespace    magrailbot
// @version      1.0
// @description  加载 MagrailBot 授权脚本
// @match        https://bgm.tv/rakuen/home*
// @match        https://bangumi.tv/rakuen/home*
// @match        https://chii.in/rakuen/home*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const origins = ['https://bgm.tv', 'https://bangumi.tv', 'https://chii.in'];
  if (
    !origins.includes(window.location.origin) ||
    !/^\/rakuen\/home\/?$/.test(window.location.pathname)
  ) {
    return;
  }

  // 超合金组件也可能在普通页面脚本环境运行，按元素 ID 防止重复加载。
  const scriptId = 'magrailbot-authorize-script';
  if (document.getElementById(scriptId)) {
    return;
  }
  const script = document.createElement('script');
  script.id = scriptId;
  script.src = 'https://cdn.jsdelivr.net/gh/koorinyaa/fuyuake@master/userscript.user.js';
  script.async = true;
  document.head.append(script);
})();
