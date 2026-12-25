// ==UserScript==
// @name         MagrailBot
// @namespace    magrailbot
// @version      1.0
// @description  为小圣杯添加 MagrailBot 授权入口
// @match        https://bgm.tv/rakuen/home*
// @match        https://bangumi.tv/rakuen/home*
// @match        https://chii.in/rakuen/home*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const magrailbotUrl = 'https://fuyuake.top/xsb/account/authorize';
  const magrailbotOrigin = new URL(magrailbotUrl).origin;
  const officialOrigins = ['https://bgm.tv', 'https://bangumi.tv', 'https://chii.in'];
  const actionRowSelector =
      '#tg-rakuen-home-user-card #tg-rakuen-home-user-actions > .tg-action-row:not(.tg-magic-actions)';
  const buttonId = 'magrailbot-authorize-button';
  let handoff = null;
  let consentHost = null;
  let parentDockStyle = null;

  if (
      !officialOrigins.includes(window.location.origin) ||
      !/^\/rakuen\/home\/?$/.test(window.location.pathname)
  ) {
    return;
  }

  /** 让重绘后的入口继续反映当前交接状态 */
  function updateButton() {
    const button = document.getElementById(buttonId);
    if (button) {
      button.disabled = handoff !== null;
      button.textContent = handoff ? '正在连接…' : 'MagrailBot';
    }
  }

  /**
   * 结束本次交接并释放消息订阅和计时器
   * @param {string} message 失败原因，空字符串表示正常清理
   */
  function finishHandoff(message = '') {
    if (!handoff) {
      return;
    }
    window.removeEventListener('message', handoff.onMessage);
    window.clearTimeout(handoff.timeout);
    window.clearInterval(handoff.connect);
    window.clearInterval(handoff.closedCheck);
    handoff = null;
    updateButton();
    if (message) {
      window.alert(message);
    }
  }

  /** 用户点击授权按钮时直接打开接收页，避免异步等待导致弹窗被拦截 */
  function startHandoff() {
    if (handoff) {
      return;
    }

    let token = null;
    try {
      const stored = window.localStorage.getItem('tinygrail:access-token');
      if (typeof stored === 'string' && stored.trim() && !/[\r\n]/.test(stored)) {
        token = stored.trim();
      }
    } catch {
      window.alert('暂时无法获取小圣杯授权，请重新进入小圣杯后重试。');
      return;
    }
    if (!token) {
      window.alert('请先在小圣杯完成授权，再授权 MagrailBot。');
      return;
    }

    // 保留 opener 供接收页核对发起窗口
    let popup = null;
    try {
      popup = window.open(magrailbotUrl, '_blank');
    } catch {
      token = null;
      window.alert('授权窗口未能打开，请允许本站弹出窗口后重试。');
      return;
    }
    if (!popup) {
      window.alert('授权窗口未能打开，请允许本站弹出窗口后重试。');
      return;
    }
    let nonce = null;

    /**
     * 只向本次窗口的精确来源发送一次 token，接收确认后立即结束握手
     * @param {MessageEvent} event 接收页发出的握手消息
     */
    function onMessage(event) {
      if (event.origin !== magrailbotOrigin || event.source !== popup) {
        return;
      }
      const data = event.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return;
      }
      if (
          data.type === 'magrailbot-ready' &&
          nonce === null &&
          typeof data.nonce === 'string' &&
          /^[a-f0-9]{64}$/.test(data.nonce)
      ) {
        nonce = data.nonce;
        window.clearInterval(handoff.connect);
        popup.postMessage({ type: 'magrailbot-authorize', nonce, token }, magrailbotOrigin);
        token = null;
      } else if (data.type === 'magrailbot-received' && nonce !== null && data.nonce === nonce) {
        finishHandoff();
      }
    }

    window.addEventListener('message', onMessage);
    handoff = {
      onMessage,
      connect: window.setInterval(() => {
        popup.postMessage({ type: 'magrailbot-connect' }, magrailbotOrigin);
      }, 500),
      timeout: window.setTimeout(() => {
        token = null;
        finishHandoff('暂时无法连接 MagrailBot，请稍后重新授权。');
      }, 35_000),
      closedCheck: window.setInterval(() => {
        if (popup.closed) {
          token = null;
          finishHandoff();
        }
      }, 500),
    };
    updateButton();
  }

  /** 仅在同源 /rakuen 的 iframe#right 内返回父文档，顶层或跨源安全跳过 */
  function getParentRakuenDocument() {
    try {
      if (window.parent === window) {
        return null;
      }
      const parentWindow = window.parent;
      const frame = window.frameElement;
      if (
          !frame ||
          frame.tagName !== 'IFRAME' ||
          frame.id !== 'right' ||
          parentWindow.location.origin !== window.location.origin ||
          !/^\/rakuen\/?$/.test(parentWindow.location.pathname)
      ) {
        return null;
      }
      return parentWindow.document;
    } catch {
      return null;
    }
  }

  /** 通过本次创建的临时样式隐藏父文档 #dock，避免改写其原有样式或影响其他节点 */
  function hideParentDock() {
    if (parentDockStyle) {
      return;
    }
    const parentDoc = getParentRakuenDocument();
    const container = parentDoc?.head || parentDoc?.documentElement;
    if (!parentDoc || !container) {
      return;
    }
    let style = null;
    try {
      style = parentDoc.createElement('style');
      style.textContent = '#dock { display: none !important; }';
      container.append(style);
      parentDockStyle = style;
    } catch {
      try {
        style?.remove();
      } catch {
        // 父文档不可访问或已卸载时忽略回滚异常
      }
    }
  }

  /** 移除本次创建的临时样式，恢复父文档 #dock 显示 */
  function restoreParentDock() {
    const style = parentDockStyle;
    parentDockStyle = null;
    try {
      style?.remove();
    } catch {
      // 父文档不可访问或已卸载时忽略清理异常
    }
  }

  /**
   * 清理指定或当前授权弹窗宿主并恢复父文档 #dock 显示
   * @param {HTMLElement | null} [targetHost=consentHost] 本次弹窗宿主，缺省时清理当前宿主
   */
  function closeConsent(targetHost = consentHost) {
    if (!targetHost || consentHost !== targetHost) {
      return;
    }
    consentHost = null;
    restoreParentDock();
    targetHost.remove();
  }

  /** 复用 TinyGrail 的按钮及弹窗样式，授权确认保留浏览器点击手势 */
  function showConsent() {
    if (handoff || consentHost) {
      return;
    }
    if (typeof HTMLDialogElement === 'undefined') {
      if (window.confirm('允许 MagrailBot 使用当前小圣杯账户，按你保存的配置执行托管任务？')) {
        startHandoff();
      }
      return;
    }

    const host = document.createElement('div');
    host.className = 'tinygrail';
    const dialog = document.createElement('dialog');
    dialog.className = 'modal modal-bottom sm:modal-middle overflow-hidden';
    dialog.setAttribute('aria-labelledby', 'magrailbot-authorize-title');
    dialog.setAttribute('aria-describedby', 'magrailbot-authorize-description');

    const box = document.createElement('div');
    box.className = 'modal-box max-w-full sm:max-w-sm';
    const title = document.createElement('h3');
    title.id = 'magrailbot-authorize-title';
    title.className = 'text-lg font-bold';
    title.textContent = '授权 MagrailBot';
    const description = document.createElement('p');
    description.id = 'magrailbot-authorize-description';
    description.className = 'mt-4 text-sm';
    description.textContent =
        '允许 MagrailBot 使用当前小圣杯账户，按你保存的配置执行托管任务。关闭页面不影响已开启的托管。';

    const actions = document.createElement('div');
    actions.className = 'mt-4 flex justify-end gap-2';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-sm btn-ghost';
    cancel.textContent = '取消';
    cancel.addEventListener('click', () => {
      dialog.close();
    });
    const authorize = document.createElement('button');
    authorize.type = 'button';
    authorize.className = 'btn-bgm btn btn-sm';
    authorize.textContent = '授权';
    authorize.addEventListener('click', () => {
      dialog.close();
      startHandoff();
    });
    dialog.addEventListener('close', () => {
      closeConsent(host);
    });
    actions.append(cancel, authorize);
    box.append(title, description, actions);
    dialog.append(box);
    host.append(dialog);
    consentHost = host;
    try {
      document.body.append(host);
      dialog.showModal();
    } catch {
      closeConsent(host);
      return;
    }
    hideParentDock();
  }

  /** 在小圣杯首页的普通操作排添加授权入口 */
  function ensureButton() {
    const actionRow = document.querySelector(actionRowSelector);
    if (!actionRow || actionRow.querySelector(`#${buttonId}`)) {
      return;
    }
    const button = document.createElement('button');
    button.id = buttonId;
    button.type = 'button';
    button.className = 'btn btn-xs';
    button.style.setProperty('--action-colors', '#ffcc43, #ffa539');
    button.addEventListener('click', showConsent);
    actionRow.append(button);
    updateButton();
  }

  const observer = new MutationObserver(ensureButton);

  /** 页面就绪或从前进后退缓存恢复时，添加入口并监听用户区域变化 */
  function observeActions() {
    observer.observe(document.body, { childList: true, subtree: true });
    ensureButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observeActions, {
      once: true,
    });
  } else {
    observeActions();
  }

  /** 离开页面时释放入口监听、弹窗和授权交接资源 */
  window.addEventListener('pagehide', () => {
    document.removeEventListener('DOMContentLoaded', observeActions);
    observer.disconnect();
    finishHandoff();
    closeConsent();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      observeActions();
    }
  });
})();
