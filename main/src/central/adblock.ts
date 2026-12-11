import { app, session, type WebContents } from "electron";
import { promises as fsp } from "fs";
import path from "path";
import { FiltersEngine, Request } from "@ghostery/adblocker";

/**
 * Ad blocking for the sites shown inside the Central (Maxroll, Mobalytics...).
 * Uses Ghostery's engine with EasyList + EasyPrivacy: ad requests are cancelled,
 * and the empty ad boxes left on the page are hidden with CSS.
 * The compiled lists are cached on disk and refreshed once a day.
 */

/** Boxes some game sites keep for ads even when the ad itself is blocked. */
const EXTRA_CSS = `
ins.adsbygoogle, [id^="google_ads"], [id^="div-gpt-ad"], [class*="adsbygoogle"],
[id*="venatus" i], [class*="venatus" i], [class*="vm-placement" i], [id*="vm-av" i],
[data-ad-slot], [data-ad], [data-advertisement], [class*="AdSlot" i], [class*="ad-slot" i],
[class*="AdContainer"], [class*="ad-container" i], [class*="AdBanner"], [id*="ad-banner" i],
iframe[src*="doubleclick"], iframe[src*="googlesyndication"], iframe[src*="amazon-adsystem"],
[class*="sticky-ad" i], [class*="StickyAd"], [class*="bottom-ad" i], [class*="AdsWrapper"]
{ display: none !important; }
`;

let engine: FiltersEngine | undefined;

const cachePath = () => path.join(app.getPath("userData"), "adblock-engine.bin");

async function load(): Promise<FiltersEngine> {
  const file = cachePath();
  try {
    const stat = await fsp.stat(file);
    if (Date.now() - stat.mtimeMs < 24 * 3600_000) return FiltersEngine.deserialize(new Uint8Array(await fsp.readFile(file)));
  } catch {
    /* no cache yet */
  }
  const e = await FiltersEngine.fromPrebuiltAdsAndTracking(fetch);
  fsp.writeFile(file, e.serialize()).catch(() => undefined);
  return e;
}

const domainOf = (host: string) => host.split(".").slice(-2).join(".");

/** Start blocking in the session the site panels use. Safe to call once. */
export function enableAdblock(partition: string) {
  const ses = session.fromPartition(partition);
  load()
    .then((e) => (engine = e))
    .catch(() => undefined);

  ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (details, callback) => {
    if (!engine || details.resourceType === "mainFrame") return callback({});
    try {
      const req = Request.fromRawDetails({
        url: details.url,
        sourceUrl: details.referrer || details.frame?.url || "",
        type: details.resourceType as never,
      });
      const { match, redirect } = engine.match(req);
      if (redirect && redirect.dataUrl) return callback({ redirectURL: redirect.dataUrl });
      return callback({ cancel: match });
    } catch {
      return callback({});
    }
  });
}

/** Hide the leftover ad boxes in one site panel. */
export function hideAdBoxes(wc: WebContents) {
  const inject = () => {
    const url = wc.getURL();
    let css = EXTRA_CSS;
    try {
      const host = new URL(url).hostname;
      if (engine) {
        const { styles } = engine.getCosmeticsFilters({
          url,
          hostname: host,
          domain: domainOf(host),
          getBaseRules: true,
          getInjectionRules: false,
          getExtendedRules: false,
          getRulesFromDOM: false,
          getRulesFromHostname: true,
        });
        css += styles;
      }
    } catch {
      /* keep the basic rules */
    }
    wc.insertCSS(css).catch(() => undefined);
    wc.executeJavaScript(COLLAPSE_JS, false).catch(() => undefined);
  };
  wc.on("dom-ready", inject);
}

/**
 * Some sites leave an empty frame titled "Advertisement" / "Remove Ads" after the
 * ad itself is blocked. Their class names are generated, so find them by text and
 * hide the whole box (also boxes that appear later).
 */
const COLLAPSE_JS = `(() => {
  if (window.__centralAds) return; window.__centralAds = true;
  const LABEL = /^(advertisement|advertisements|remove ads|remove all ads|ad|sponsored|publicidade|anúncio)$/i;
  const sweep = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!LABEL.test(n.data.trim())) continue;
      let el = n.parentElement, box = null;
      for (let i = 0; el && el !== document.body && i < 8; i++, el = el.parentElement) {
        const r = el.getBoundingClientRect();
        if (r.width > 900 || r.height > 900) break;
        const cs = getComputedStyle(el);
        if (el.tagName === "HEADER") { box = el.parentElement; continue; }
        if (cs.position === "fixed" || cs.position === "sticky") { box = el; break; }
        if (r.height >= 90 && !box) box = el;
      }
      if (box && !box.dataset.centralHidden) { box.dataset.centralHidden = "1"; box.style.setProperty("display", "none", "important"); }
    }
  };
  sweep();
  let t; new MutationObserver(() => { clearTimeout(t); t = setTimeout(sweep, 400); }).observe(document.body, { childList: true, subtree: true });
})();`;