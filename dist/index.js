"use client";
// src/react/CookieBanner.tsx
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

// src/consent/constants.ts
var SIGNAL_CONSENT_VERSION = 1;
var DEFAULT_STORAGE_KEY = "lemon-signal-consent";
var DEFAULT_COOKIE_NAME = "lemon_signal_consent";
var SIGNAL_CONSENT_CHANGED_EVENT = "lemon-signal:consent-changed";
var SIGNAL_CONSENT_OPEN_EVENT = "lemon-signal:consent-open";
var SIGNAL_SCROLL_LOCK_EVENT = "lemon-signal:scroll-lock";
var CONSENT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

// src/consent/cookie-domain.ts
function resolveCookieDomain(cookieDomain, hostname) {
  if (!cookieDomain) {
    return;
  }
  const domain = cookieDomain.trim().toLowerCase().replace(/^\./, "");
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!(domain && host) || !domain.includes(".")) {
    return;
  }
  if (isBlockedHost(domain) || isBlockedHost(host)) {
    return;
  }
  if (host !== domain && !host.endsWith(`.${domain}`)) {
    return;
  }
  return domain;
}
function isBlockedHost(host) {
  return host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "::1" || host === "[::1]" || host === "vercel.app" || host.endsWith(".vercel.app");
}

// src/consent/map.ts
function consentToGoogleState(consent) {
  const analytics = consent.analytics ? "granted" : "denied";
  const marketing = consent.marketing ? "granted" : "denied";
  return {
    security_storage: "granted",
    functionality_storage: "granted",
    analytics_storage: analytics,
    personalization_storage: analytics,
    ad_storage: marketing,
    ad_user_data: marketing,
    ad_personalization: marketing
  };
}
function consentToCookiePayload(consent) {
  return {
    securityConsentGranted: true,
    functionalityConsentGranted: true,
    analyticsConsentGranted: consent.analytics,
    personalizationConsentGranted: consent.analytics,
    adConsentGranted: consent.marketing,
    adUserDataConsentGranted: consent.marketing,
    adPersonalizationConsentGranted: consent.marketing
  };
}
var DENIED_OPTIONAL = {
  ad_personalization: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  analytics_storage: "denied",
  personalization_storage: "denied",
  functionality_storage: "granted",
  security_storage: "granted"
};
var GRANTED_ALL = {
  ad_personalization: "granted",
  ad_storage: "granted",
  ad_user_data: "granted",
  analytics_storage: "granted",
  personalization_storage: "granted",
  functionality_storage: "granted",
  security_storage: "granted"
};

// src/consent/storage.ts
function keys(config = {}) {
  return {
    storageKey: config.storageKey ?? DEFAULT_STORAGE_KEY,
    cookieName: config.cookieName ?? DEFAULT_COOKIE_NAME,
    version: config.version ?? SIGNAL_CONSENT_VERSION,
    cookieDomain: resolveCookieDomain(config.cookieDomain, typeof window === "undefined" ? "" : window.location.hostname)
  };
}
function defaultConsent(options = {}, config = {}) {
  const { version } = keys(config);
  return {
    essential: true,
    analytics: options.analytics ?? false,
    marketing: options.marketing ?? false,
    updatedAt: new Date().toISOString(),
    version
  };
}
function cookieAttribute(domain) {
  return domain ? `; Domain=${domain}` : "";
}
function writeCookie(name, value, domain) {
  if (typeof document === "undefined") {
    return;
  }
  const encoded = encodeURIComponent(value);
  document.cookie = `${name}=${encoded}; path=/; max-age=${CONSENT_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${cookieAttribute(domain)}`;
}
function clearCookie(name, domain) {
  if (typeof document === "undefined") {
    return;
  }
  const base = `${name}=; path=/; max-age=0; SameSite=Lax`;
  document.cookie = base;
  if (domain) {
    document.cookie = `${base}${cookieAttribute(domain)}`;
  }
}
function readCookie(name) {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}
function consentFromStorageJson(raw, version) {
  const parsed = JSON.parse(raw);
  if (parsed.version !== version) {
    return null;
  }
  const hasAnalytics = parsed.analytics === true || parsed.analytics === false || parsed.optionalAnalytics === true;
  if (!hasAnalytics) {
    return null;
  }
  const analytics = parsed.analytics === true || parsed.optionalAnalytics === true;
  return {
    essential: true,
    analytics,
    marketing: parsed.marketing === true,
    updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    version
  };
}
function consentFromCookieJson(raw, version) {
  const parsed = JSON.parse(raw);
  if (parsed.version !== version) {
    return null;
  }
  if (typeof parsed.analyticsConsentGranted !== "boolean") {
    return null;
  }
  return {
    essential: true,
    analytics: parsed.analyticsConsentGranted,
    marketing: parsed.adConsentGranted === true,
    updatedAt: new Date().toISOString(),
    version
  };
}
function mirrorLocal(storageKey, consent) {
  window.localStorage.setItem(storageKey, JSON.stringify(consent));
}
function storedCookieValue(consent) {
  const payload = {
    ...consentToCookiePayload(consent),
    version: consent.version
  };
  return JSON.stringify(payload);
}
function readConsent(config = {}) {
  if (typeof window === "undefined") {
    return null;
  }
  const { storageKey, cookieName, version, cookieDomain } = keys(config);
  try {
    const cookieRaw = readCookie(cookieName);
    if (cookieRaw) {
      const fromCookie = consentFromCookieJson(cookieRaw, version);
      if (fromCookie) {
        mirrorLocal(storageKey, fromCookie);
        return fromCookie;
      }
    }
  } catch {}
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return null;
    }
    const fromStorage = consentFromStorageJson(raw, version);
    if (!fromStorage) {
      return null;
    }
    writeCookie(cookieName, storedCookieValue(fromStorage), cookieDomain);
    return fromStorage;
  } catch {
    return null;
  }
}
function writeConsent(consent, config = {}) {
  if (typeof window === "undefined") {
    return;
  }
  const { storageKey, cookieName, cookieDomain } = keys(config);
  mirrorLocal(storageKey, consent);
  writeCookie(cookieName, storedCookieValue(consent), cookieDomain);
  window.dispatchEvent(new CustomEvent(SIGNAL_CONSENT_CHANGED_EVENT, { detail: consent }));
}
function clearConsent(config = {}) {
  if (typeof window === "undefined") {
    return;
  }
  const { storageKey, cookieName, cookieDomain } = keys(config);
  window.localStorage.removeItem(storageKey);
  clearCookie(cookieName, cookieDomain);
  window.dispatchEvent(new CustomEvent(SIGNAL_CONSENT_CHANGED_EVENT, { detail: null }));
}
function openConsentPreferences() {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new CustomEvent("lemon-signal:consent-open"));
}

// src/react/CookieBanner.tsx
import { jsx, jsxs } from "react/jsx-runtime";

var FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
var DEFAULT_OVERLAY = "fixed inset-0 z-[100] flex items-center justify-center bg-ink/75 p-4 backdrop-blur-sm";
var DEFAULT_CARD = "w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-ink shadow-[0_32px_90px_-24px_rgb(0_0_0/0.65)] outline-none sm:p-8";
var DEFAULT_ACCEPT = "w-full rounded-full bg-accent px-4 py-3 font-semibold text-sm text-white transition-colors hover:bg-accent-hover";
var DEFAULT_ESSENTIAL = "w-full rounded-full border border-line px-4 py-3 font-semibold text-ink text-sm transition-colors hover:bg-canvas";
function CookieBanner({
  copy,
  enabled = true,
  storage,
  className,
  overlayClassName,
  acceptClassName,
  essentialClassName,
  acceptFirstOnMobile = true
}) {
  const [visible, setVisible] = useState(false);
  const portalRef = useRef(null);
  const dialogRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }
    const sync = () => {
      setVisible(readConsent(storage) === null);
    };
    sync();
    const onOpen = () => setVisible(true);
    window.addEventListener(SIGNAL_CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(SIGNAL_CONSENT_OPEN_EVENT, onOpen);
  }, [enabled, storage]);
  useEffect(() => {
    if (!visible) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.dispatchEvent(new CustomEvent(SIGNAL_SCROLL_LOCK_EVENT, { detail: true }));
    const portal = portalRef.current;
    const inert = [];
    const children = document.body.children;
    for (let index = 0;index < children.length; index++) {
      const child = children.item(index);
      if (!child || child === portal || portal && child.contains(portal)) {
        continue;
      }
      if (child.hasAttribute("inert")) {
        continue;
      }
      child.setAttribute("inert", "");
      inert.push(child);
    }
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.dispatchEvent(new CustomEvent(SIGNAL_SCROLL_LOCK_EVENT, { detail: false }));
      for (const element of inert) {
        element.removeAttribute("inert");
      }
    };
  }, [visible]);
  if (!visible) {
    return null;
  }
  const acceptAll = () => {
    writeConsent(defaultConsent({ analytics: true, marketing: true }, storage), storage);
    setVisible(false);
  };
  const essentialOnly = () => {
    writeConsent(defaultConsent({ analytics: false, marketing: false }, storage), storage);
    setVisible(false);
  };
  const acceptOrder = acceptFirstOnMobile ? "order-1" : "order-2";
  const essentialOrder = acceptFirstOnMobile ? "order-2" : "order-1";
  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const root = dialogRef.current;
    if (!root) {
      return;
    }
    const nodes = root.querySelectorAll(FOCUSABLE);
    const focusable = [];
    for (let index = 0;index < nodes.length; index++) {
      const node = nodes.item(index);
      if (node) {
        focusable.push(node);
      }
    }
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return createPortal(/* @__PURE__ */ jsx("div", {
    className: overlayClassName ?? DEFAULT_OVERLAY,
    ref: portalRef,
    children: /* @__PURE__ */ jsxs("div", {
      "aria-describedby": descriptionId,
      "aria-labelledby": titleId,
      "aria-modal": "true",
      className: className ?? DEFAULT_CARD,
      onKeyDown,
      ref: dialogRef,
      role: "dialog",
      tabIndex: -1,
      children: [
        /* @__PURE__ */ jsx("p", {
          className: "font-display font-semibold text-xl",
          id: titleId,
          children: copy.title
        }),
        /* @__PURE__ */ jsx("div", {
          className: "mt-3 text-mute text-sm leading-relaxed",
          id: descriptionId,
          children: copy.description
        }),
        /* @__PURE__ */ jsxs("div", {
          className: "mt-6 flex flex-col gap-3",
          children: [
            /* @__PURE__ */ jsx("button", {
              className: `${acceptOrder} ${acceptClassName ?? DEFAULT_ACCEPT}`,
              onClick: acceptAll,
              type: "button",
              children: copy.acceptAll
            }),
            /* @__PURE__ */ jsx("button", {
              className: `${essentialOrder} ${essentialClassName ?? DEFAULT_ESSENTIAL}`,
              onClick: essentialOnly,
              type: "button",
              children: copy.essentialOnly
            })
          ]
        })
      ]
    })
  }), document.body);
}
// src/react/SignalProvider.tsx
import {
  createContext,
  useContext,
  useEffect as useEffect2,
  useMemo
} from "react";

// src/bridge.ts
function listenerBucket() {
  if (typeof window === "undefined") {
    return [];
  }
  if (!window.__lemonSignalConsentListeners) {
    window.__lemonSignalConsentListeners = [];
  }
  return window.__lemonSignalConsentListeners;
}
function notify(consent) {
  if (!consent) {
    return;
  }
  const payload = consentToCookiePayload(consent);
  listenerBucket().forEach((cb) => {
    try {
      cb(payload);
    } catch {}
  });
}
function installLemonSignalBridge(config = {}) {
  if (typeof window === "undefined") {
    return {
      addConsentListener: () => {
        return;
      },
      getConsent: () => null
    };
  }
  const addConsentListener = (callback) => {
    listenerBucket().push(callback);
    const existing = readConsent(config);
    if (existing) {
      callback(consentToCookiePayload(existing));
    }
  };
  const bridge = {
    addConsentListener,
    getConsent: () => readConsent(config)
  };
  window.LemonSignalAddConsentListener = addConsentListener;
  window.LemonSignal = bridge;
  window.addEventListener(SIGNAL_CONSENT_CHANGED_EVENT, (event) => {
    const custom = event;
    notify(custom.detail ?? null);
  });
  window.addEventListener(SIGNAL_CONSENT_CHANGED_EVENT, (event) => {
    const custom = event;
    const consent = custom.detail;
    if (typeof window.gtag !== "function") {
      return;
    }
    if (!consent) {
      window.gtag("consent", "update", {
        ad_personalization: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        analytics_storage: "denied",
        personalization_storage: "denied"
      });
      return;
    }
    const analytics = consent.analytics ? "granted" : "denied";
    const marketing = consent.marketing ? "granted" : "denied";
    window.gtag("consent", "update", {
      ad_personalization: marketing,
      ad_storage: marketing,
      ad_user_data: marketing,
      analytics_storage: analytics,
      personalization_storage: analytics,
      functionality_storage: "granted",
      security_storage: "granted"
    });
  });
  return bridge;
}

// src/react/SignalProvider.tsx
import { jsx as jsx2 } from "react/jsx-runtime";

var SignalContext = createContext({});
function SignalProvider({
  children,
  storage
}) {
  const value = useMemo(() => storage ?? {}, [storage]);
  useEffect2(() => {
    installLemonSignalBridge(value);
  }, [value]);
  return /* @__PURE__ */ jsx2(SignalContext.Provider, {
    value,
    children
  });
}
function useSignalStorage() {
  return useContext(SignalContext);
}
// src/consent/regions.ts
var CONSENT_DENIED_REGIONS = [
  "GB",
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IS",
  "IT",
  "LV",
  "LI",
  "LT",
  "LU",
  "MT",
  "NL",
  "NO",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE"
];
var REGION_DENIED_TYPES = [
  "ad_storage",
  "ad_user_data",
  "ad_personalization",
  "analytics_storage",
  "personalization_storage"
];

// src/consent/bootstrap.ts
function buildConsentBootstrapScript(config = {}, tag = {}) {
  const storageKey = config.storageKey ?? DEFAULT_STORAGE_KEY;
  const cookieName = config.cookieName ?? DEFAULT_COOKIE_NAME;
  const version = config.version ?? SIGNAL_CONSENT_VERSION;
  const regions = JSON.stringify([...CONSENT_DENIED_REGIONS]);
  const tagCookieDomain = JSON.stringify((tag.cookieDomain ?? "").trim().replace(/^\./, ""));
  const contentGroup = JSON.stringify((tag.contentGroup ?? "").trim());
  return `
(function(){
  var listeners = window.__lemonSignalConsentListeners = window.__lemonSignalConsentListeners || [];
  function addConsentListener(cb) {
    if (typeof cb === 'function') {
      listeners.push(cb);
    }
  }
  window.LemonSignalAddConsentListener = addConsentListener;
  window.LemonSignal = window.LemonSignal || {
    addConsentListener: addConsentListener,
    getConsent: function(){ return null; }
  };

  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  window.gtag = window.gtag || gtag;

  var tagCookieDomain = ${tagCookieDomain};
  var contentGroup = ${contentGroup};
  if (contentGroup) {
    gtag('set', 'content_group', contentGroup);
    window.dataLayer.push({ content_group: contentGroup });
  }
  if (tagCookieDomain && tagCookieDomain.indexOf('.') !== -1) {
    var host = String(location.hostname || '').replace(/\\.$/, '').toLowerCase();
    var parent = tagCookieDomain.toLowerCase();
    var blocked = host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === 'vercel.app' || host.endsWith('.vercel.app') || parent === 'localhost' || parent.endsWith('.vercel.app');
    var onParent = host === parent || host.endsWith('.' + parent);
    if (!blocked && onParent) {
      gtag('set', 'cookie_domain', parent);
      window.dataLayer.push({ cookie_domain: parent });
    }
  }

  gtag('consent', 'default', {
    ad_personalization: 'granted',
    ad_storage: 'granted',
    ad_user_data: 'granted',
    analytics_storage: 'granted',
    personalization_storage: 'granted',
    functionality_storage: 'granted',
    security_storage: 'granted'
  });
  gtag('consent', 'default', {
    ad_personalization: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    analytics_storage: 'denied',
    personalization_storage: 'denied',
    functionality_storage: 'granted',
    security_storage: 'granted',
    region: ${regions},
    wait_for_update: 500
  });

  function applyChoice(analytics, marketing) {
    gtag('consent', 'update', {
      ad_personalization: marketing ? 'granted' : 'denied',
      ad_storage: marketing ? 'granted' : 'denied',
      ad_user_data: marketing ? 'granted' : 'denied',
      analytics_storage: analytics ? 'granted' : 'denied',
      personalization_storage: analytics ? 'granted' : 'denied',
      functionality_storage: 'granted',
      security_storage: 'granted'
    });
  }

  function readCookie(name) {
    var parts = document.cookie ? document.cookie.split(';') : [];
    var prefix = name + '=';
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].replace(/^\\s+/, '');
      if (part.indexOf(prefix) === 0) {
        try { return decodeURIComponent(part.slice(prefix.length)); } catch (e) { return null; }
      }
    }
    return null;
  }

  try {
    var applied = false;
    var cookieRaw = readCookie(${JSON.stringify(cookieName)});
    if (cookieRaw) {
      var cookie = JSON.parse(cookieRaw);
      if (cookie && cookie.version === ${version} && typeof cookie.analyticsConsentGranted === 'boolean') {
        var cookieAnalytics = cookie.analyticsConsentGranted === true;
        var cookieMarketing = cookie.adConsentGranted === true;
        applyChoice(cookieAnalytics, cookieMarketing);
        localStorage.setItem(${JSON.stringify(storageKey)}, JSON.stringify({
          essential: true,
          analytics: cookieAnalytics,
          marketing: cookieMarketing,
          updatedAt: new Date().toISOString(),
          version: ${version}
        }));
        applied = true;
      }
    }
    if (!applied) {
      var raw = localStorage.getItem(${JSON.stringify(storageKey)});
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.version === ${version}) {
          var analytics = parsed.analytics === true || parsed.optionalAnalytics === true;
          var marketing = parsed.marketing === true;
          applyChoice(analytics, marketing);
        }
      }
    }
  } catch (e) {}
})();
`.trim();
}
// src/gtm/resolve.ts
var DEFAULT_GTM_SCRIPT_URL = "https://www.googletagmanager.com/gtm.js";
function resolveGtmConfig(input) {
  const gtmId = input.gtmId?.trim() || "";
  const gtmScriptUrl = input.gtmScriptUrl?.trim() || undefined;
  if (!(gtmId || gtmScriptUrl)) {
    return null;
  }
  return {
    gtmId: gtmId || "",
    gtmScriptUrl: gtmScriptUrl && gtmScriptUrl !== DEFAULT_GTM_SCRIPT_URL ? gtmScriptUrl : undefined
  };
}
function hasGtmConfigured(input) {
  return resolveGtmConfig(input) !== null;
}
function runtimeEnv(name) {
  return process.env[name];
}
function shouldLoadGtm() {
  const vercelEnv = runtimeEnv("VERCEL_ENV");
  if (vercelEnv === "preview" || vercelEnv === "development") {
    return false;
  }
  return runtimeEnv("NODE_ENV") !== "development";
}
export {
  writeConsent,
  useSignalStorage,
  shouldLoadGtm,
  resolveGtmConfig,
  resolveCookieDomain,
  readConsent,
  openConsentPreferences,
  installLemonSignalBridge,
  hasGtmConfigured,
  defaultConsent,
  consentToGoogleState,
  consentToCookiePayload,
  clearConsent,
  buildConsentBootstrapScript,
  SignalProvider,
  SIGNAL_SCROLL_LOCK_EVENT,
  SIGNAL_CONSENT_VERSION,
  SIGNAL_CONSENT_OPEN_EVENT,
  SIGNAL_CONSENT_CHANGED_EVENT,
  REGION_DENIED_TYPES,
  GRANTED_ALL,
  DENIED_OPTIONAL,
  DEFAULT_STORAGE_KEY,
  DEFAULT_GTM_SCRIPT_URL,
  DEFAULT_COOKIE_NAME,
  CookieBanner,
  CONSENT_DENIED_REGIONS,
  CONSENT_COOKIE_MAX_AGE_SECONDS
};
