// A clean, real Brave window for the demo: throwaway profile, no extra toolbar buttons,
// no first-run prompts, driven over CDP by Playwright. Windows only (win.ps1).
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(new URL("../../apps/web/package.json", import.meta.url));
export const { chromium } = require("@playwright/test");

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const WORK = path.join(HERE, "work").split(path.sep).join("/") + "/";
mkdirSync(WORK, { recursive: true });
/** ffmpeg 6+ with ddagrab, libass and (optionally) NVENC, e.g. a gyan.dev "essentials" build. */
export const FF = process.env.FFMPEG ?? "ffmpeg";
const BRAVE = process.env.BRAVE ?? "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe";
const PROFILE = WORK + "brave-profile";
const PORT = 9333;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Toolbar extras switched off so only Brave's own basics and the REPLATE AI tab show.
const CLEAN_PREFS = {
  "brave.ai_chat.show_toolbar_button": false,
  "brave.brave_vpn.show_button": false,
  "brave.rewards.show_brave_rewards_button_in_location_bar": false,
  "brave.wallet.show_wallet_icon_on_toolbar": false,
  "brave.show_bookmarks_button": false,
  "brave.show_side_panel_button": false,
  "brave.today.should_show_toolbar_button": false,
  "brave.shields.stats_badge_visible": false,
  "toolbar.pinned_actions": [],
  "tab_search.pinned_to_tabstrip": false,
  "everything_menu.pinned_to_tabstrip": false,
  "glic.pinned_to_tabstrip": false,
  "organizer_panel.pinned_to_tabstrip": false,
  "tab_scroll_buttons.pinned_to_tabstrip": false,
  // Open on a plain new tab page instead of restoring the last session.
  "session.restore_on_startup": 5,
  "brave.new_tab_page.show_background_image": false,
  "brave.new_tab_page.show_stats": false,
  "brave.new_tab_page.show_rewards": false,
  "brave.new_tab_page.show_brave_vpn": false,
  "brave.new_tab_page.show_together": false,
  "brave.new_tab_page.show_clock": false,
  "ntp.shortcust_visible": false,
  // No "save password?" bubble after the demo sign-ins.
  "credentials_enable_service": false,
  "profile.password_manager_enabled": false,
};

function launch(url, dsf) {
  return spawn(
    BRAVE,
    [
      `--user-data-dir=${PROFILE}`,
      `--remote-debugging-port=${PORT}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--start-maximized",
      "--disable-features=CalculateNativeWinOcclusion,PasswordManagerOnboarding",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--disable-background-timer-throttling",
      "--hide-crash-restore-bubble",
      "--hide-scrollbars",
      // Other programs (e.g. antivirus suites) register extensions with every Chromium browser;
      // a fresh profile then shows an "extension added" bubble mid-take. The demo needs none.
      "--disable-extensions",
      "--lang=en-GB",
      `--force-device-scale-factor=${dsf}`,
      ...(url ? [url] : []),
    ],
    { stdio: "ignore" },
  );
}

async function connect() {
  for (let i = 0; i < 75; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) break;
    } catch {}
    await sleep(200);
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0];
  for (let i = 0; i < 50 && context.pages().length === 0; i++) await sleep(100);
  return { browser, context, page: context.pages()[0] };
}

export async function closeBrave(b) {
  try {
    const cdp = await b.browser.newBrowserCDPSession();
    await cdp.send("Browser.close");
  } catch {}
  for (let i = 0; i < 50 && b.proc.exitCode === null; i++) await sleep(100);
  try { b.proc.kill(); } catch {}
}

/** Fresh profile with the clean toolbar and Brave's analytics notice already acknowledged. */
export async function prepareProfile() {
  rmSync(PROFILE, { recursive: true, force: true });
  const proc = launch("about:blank", 1);
  const b = { proc, ...(await connect()) };
  await b.page.goto("brave://settings/appearance");
  await sleep(1200);
  for (const [k, v] of Object.entries(CLEAN_PREFS)) {
    const ok = await b.page.evaluate(([k, v]) => new Promise((r) => chrome.settingsPrivate.setPref(k, v, "", r)), [k, v]);
    if (!ok) console.warn("pref not set:", k);
  }
  await b.page.goto("about:blank");
  await sleep(500);
  await closeBrave(b);
  await sleep(800);
  const ls = PROFILE + "/Local State";
  const state = existsSync(ls) ? JSON.parse(readFileSync(ls, "utf8")) : {};
  state.brave ??= {};
  state.brave.p3a = { ...(state.brave.p3a ?? {}), notice_acknowledged: true, enabled: false };
  writeFileSync(ls, JSON.stringify(state));
  // Prefs the settings API doesn't expose: no bookmarks bar, no Brave News card, no password manager.
  const pf = PROFILE + "/Default/Preferences";
  const prefs = JSON.parse(readFileSync(pf, "utf8"));
  prefs.bookmark_bar = { ...(prefs.bookmark_bar ?? {}), visibility_state: 2, show_on_all_tabs: false };
  prefs.brave ??= {};
  prefs.brave.always_show_bookmark_bar_on_ntp = false;
  prefs.brave.new_tab_page = { ...(prefs.brave.new_tab_page ?? {}), show_brave_news: false, hide_all_widgets: true };
  prefs.brave.today = { ...(prefs.brave.today ?? {}), opted_in: false, should_show_toolbar_button: false };
  prefs.credentials_enable_service = false;
  prefs.profile = { ...(prefs.profile ?? {}), password_manager_enabled: false };
  writeFileSync(pf, JSON.stringify(prefs));
  rmSync(PROFILE + "/Default/Sessions", { recursive: true, force: true });
}

/** Open Brave on `url`; returns { proc, browser, context, page, win }. */
export async function openBrave(url, dsf = 1) {
  const proc = launch(url, dsf);
  const b = { proc, ...(await connect()) };
  b.win = (action, extra = []) =>
    execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(HERE, "win.ps1"), "-Action", action, "-ProcId", String(proc.pid), ...extra], { encoding: "utf8" }).trim();
  return b;
}

/** One screen frame of the window area, as PNG (for checking the setup). */
export function grab(file, size = "1920x1032") {
  execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-y", "-filter_complex", `ddagrab=output_idx=0:draw_mouse=0:framerate=10:offset_x=0:offset_y=0:video_size=${size},hwdownload,format=bgra`, "-frames:v", "1", file]);
}
