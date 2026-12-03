(function (root) {
  'use strict';

  if (root.formisBridge) {
    return;
  }

  const nativeHandler =
    root.webkit &&
    root.webkit.messageHandlers &&
    root.webkit.messageHandlers.formisNative;

  if (!nativeHandler) {
    return;
  }

  const focusListeners = new Set();
  const expiryListeners = new Set();

  root.__formisNativeDispatch = function (eventName, detail) {
    if (eventName === 'window:focus') {
      focusListeners.forEach(function (fn) {
        fn(Boolean(detail));
      });
    } else if (eventName === 'session:expired') {
      expiryListeners.forEach(function (fn) {
        fn();
      });
    }
  };

  function sendNative(cmd, args) {
    return nativeHandler.postMessage(Object.assign({ cmd: cmd }, args || {}));
  }

  function triggerHaptic(style) {
    try {
      nativeHandler.postMessage({ cmd: 'haptic', style: style || 'light' });
    } catch {
      return;
    }
  }

  document.addEventListener('click', function (ev) {
    const target = ev.target instanceof Element
      ? ev.target.closest('button, .checkbox-toggle, .tile-card, .pay-tile, .ticket-item')
      : null;
    if (target) {
      triggerHaptic('light');
    }
  }, { passive: true });

  root.formisBridge = Object.freeze({
    isIOS: true,
    bootstrap: function () {
      return sendNative('bootstrap', {});
    },
    saveWebAppUrl: function (url) {
      return sendNative('saveWebAppUrl', { url: String(url || '') });
    },
    invoke: function (action, payload) {
      return sendNative('invoke', {
        action: String(action || ''),
        payload: payload || {}
      });
    },
    openExternal: function (url) {
      return sendNative('openExternal', { url: String(url || '') });
    },
    copyText: function (text) {
      triggerHaptic('medium');
      return sendNative('copyText', { text: String(text || '') });
    },
    onWindowFocus: function (callback) {
      if (typeof callback !== 'function') {
        return function () {};
      }
      focusListeners.add(callback);
      return function () {
        focusListeners.delete(callback);
      };
    },
    onSessionExpired: function (callback) {
      if (typeof callback !== 'function') {
        return function () {};
      }
      expiryListeners.add(callback);
      return function () {
        expiryListeners.delete(callback);
      };
    }
  });
})(window);
