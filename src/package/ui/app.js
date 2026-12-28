"use strict";
(function () {
  const ICON_SIZES = [16, 24, 32, 48, 64, 72, 256];
  const MAX_IMAGE = 3145728;
  const QUICK_ICONS = 3;
  const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|ico)$/i;
  const VERSION = "__VERSION__";
  const $ = (id) => document.getElementById(id);
  const TEXT = window.CATTPORT_TEXT;
  const REPORT_URL = "https://github.com/morcatt-labs/cattport/issues/new";
  // DSM's language codes. A language shows once its translation exists; until then English does.
  const DSM_LANGUAGES = { enu: "en", chs: "zh-Hans", cht: "zh-Hant", csy: "cs", dan: "da", fre: "fr", ger: "de", hun: "hu", ita: "it", jpn: "ja", krn: "ko", nld: "nl", nor: "nb", plk: "pl", ptb: "pt-BR", ptg: "pt-PT", rus: "ru", spn: "es", sve: "sv", tha: "th", trk: "tr" };
  const LANGUAGE_NAMES = { en: "English", ro: "Română", "zh-Hans": "简体中文", "zh-Hant": "繁體中文", cs: "Čeština", da: "Dansk", fr: "Français", de: "Deutsch", hu: "Magyar", it: "Italiano", ja: "日本語", ko: "한국어", nl: "Nederlands", nb: "Norsk", pl: "Polski", "pt-BR": "Português (Brasil)", "pt-PT": "Português (Portugal)", ru: "Русский", es: "Español", sv: "Svenska", th: "ไทย", tr: "Türkçe" };

  let synoToken = "";
  let state = { apps: [], settings: {}, dirty: false };
  let lang = "en";
  let host = null;
  let containers = null;
  let dockerError = null;
  let dockerSelected = new Set();
  let draft = null;
  let target = null;
  let suggestRun = 0;
  let suggestTimer = null;
  let statusTimer = null;
  let diagnostics = [];
  let accounts = null;
  let health = {};
  let selecting = false;
  let selected = new Set();
  let dragKey = null;
  let moves = [];
  let bulkDraft = null;
  let fresh = [];
  let downOnly = false;
  let found = [];

  /* Text */

  function t(key, values) {
    let text = (TEXT[lang] && TEXT[lang][key]) || TEXT.en[key] || key;
    Object.entries(values || {}).forEach(([name, value]) => { text = text.replace("{" + name + "}", () => String(value)); });
    return text;
  }

  // Only the language in use is downloaded.
  function loadLanguage() {
    const chosen = state.settings.language || "auto";
    const code = chosen === "auto" ? dsmLanguage() : chosen;
    if (TEXT[code] || !LANGUAGE_NAMES[code]) return Promise.resolve();
    return new Promise((resolve) => {
      const script = el("script", { src: "text/" + code + ".js?v=" + VERSION, onload: resolve, onerror: resolve });
      document.head.append(script);
    });
  }

  function applyLanguage() {
    const chosen = state.settings.language || "auto";
    lang = chosen === "auto" ? dsmLanguage() : chosen;
    if (!TEXT[lang]) lang = "en";
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
    document.querySelectorAll("[data-i18n-label]").forEach((node) => { node.setAttribute("aria-label", t(node.dataset.i18nLabel)); });
    $("version").textContent = t("about.version", { v: state.version || VERSION });
    document.querySelectorAll(".report-link").forEach((link) => { link.href = reportUrl(); });
  }

  // DSM's own language first; "def" means DSM itself follows the browser.
  function dsmLanguage() {
    try {
      const value = window.top._S && window.top._S("lang");
      if (DSM_LANGUAGES[value]) return DSM_LANGUAGES[value];
    } catch (ignored) { /* another origin */ }
    const browser = navigator.language || "en";
    return Object.keys(LANGUAGE_NAMES).find((code) => code.toLowerCase() === browser.toLowerCase())
      || Object.keys(LANGUAGE_NAMES).find((code) => code.split("-")[0] === browser.split("-")[0].toLowerCase()) || "en";
  }

  function reportUrl() {
    return REPORT_URL + "?" + new URLSearchParams({ body: "Cattport " + (state.version || VERSION) + "\n\n" });
  }

  function applyTheme() {
    const chosen = state.settings.theme || "auto";
    const dark = chosen === "dark" || (chosen === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }

  /* Calls */

  function el(tag, props, children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    (children || []).forEach((child) => node.append(child));
    return node;
  }

  function errorText(error) {
    if (error.message === "session") return t("blocked.sessionText");
    return TEXT.en["error." + error.message] ? t("error." + error.message) : t("error.internal");
  }

  async function loadToken() {
    try {
      const inherited = window.top.SYNO.SDS.Session.SynoToken;
      if (inherited) { synoToken = decodeURIComponent(inherited); return; }
    } catch (ignored) { /* opened on its own */ }
    const response = await fetch("/webman/login.cgi", { credentials: "same-origin" });
    const match = (await response.text()).match(/"SynoToken"\s*:\s*"([^"]+)"/);
    if (match) synoToken = match[1];
  }

  async function api(action, payload) {
    const response = await fetch("api.cgi", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-SYNO-TOKEN": synoToken },
      body: JSON.stringify(Object.assign({ action: action }, payload || {})),
    });
    let result;
    try { result = await response.json(); } catch (ignored) { throw new Error("internal"); }
    if (!result.success) throw new Error(result.error || "internal");
    return result.data;
  }

  async function webapi(params) {
    const response = await fetch("/webapi/entry.cgi", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-SYNO-TOKEN": synoToken },
      body: new URLSearchParams(params),
    });
    const result = await response.json();
    if (!result.success) {
      const failure = new Error("dsm");
      failure.code = result.error && result.error.code;
      throw failure;
    }
    return result.data;
  }

  /* Publishing: the host in the DSM page does the work, so it survives this window closing. */

  function findHost() {
    try {
      const found = window.top.labs && window.top.labs.morcatt && window.top.labs.morcatt.cattport;
      if (found && found.saveToDsm) return found;
      if (found) showStatus(t("status.outdated"), reloadAction(), true);
    } catch (ignored) { /* opened on its own */ }
    return null;
  }

  function reloadAction() {
    return { label: t("status.reloadNow"), run: () => window.top.location.reload() };
  }

  function onSave(status) {
    if (status === "saving") return showStatus(t("status.publishing"), null, true);
    if (status === "saved") return showStatus(t("status.published"));
    if (status === "reload") return showStatus(t("status.reload"), reloadAction(), true);
    if (status === "privileges") return showStatus(t("status.privileges"), { label: t("status.retry"), run: saveToDsm }, true);
    renderSaveBar();
    return showStatus(t("status.failed"), { label: t("status.retry"), run: saveToDsm }, true);
  }

  function renderSaveBar() {
    const count = state.pending || 0;
    $("save-bar").hidden = !count || selecting;
    $("unsaved").textContent = t("apps.unsaved", { n: count });
  }

  function saveToDsm() {
    $("save-bar").hidden = true;
    if (host) { host.saveToDsm(); return; }
    // Opened outside DSM: nothing here can restart the package.
    api("publish").then(() => showStatus(t("status.reload"))).catch(() => { renderSaveBar(); showStatus(t("status.failed"), null, true); });
  }

  function showStatus(text, action, sticky) {
    clearTimeout(statusTimer);
    $("status").hidden = false;
    $("status-text").textContent = text;
    const button = $("status-action");
    button.hidden = !action;
    button.textContent = action ? action.label : "";
    button.onclick = action ? action.run : null;
    if (!sticky) statusTimer = setTimeout(() => { $("status").hidden = true; }, 2400);
  }

  /* Apps */

  // The published file costs the NAS nothing; only unpublished icons go through the API.
  function iconFor(app, image) {
    image.onerror = async () => {
      image.onerror = null;
      try { image.src = (await api("icon", { key: app.key })).dataUrl; } catch (ignored) { /* the tile stays blank */ }
    };
    image.src = "images/" + encodeURIComponent(app.key) + "." + app.icon_rev + "_256.png";
  }

  const onDomain = () => !window.CATTPORT_NETWORK.isPrivate(location.hostname);

  function renderDomainWarning() {
    $("domain-warn").hidden = !onDomain() || !!$("f-external").value.trim();
  }

  function renderApps() {
    renderSaveBar();
    renderBulkBar();
    renderFresh();
    renderMoves();
    const downCount = state.apps.filter((app) => health[app.key] === false).length;
    // The notice already counts the apps whose address changed; the filter is for the others.
    const unexplained = downCount > moves.filter((move) => move.down).length;
    if (!unexplained) downOnly = false;
    $("down-filter").hidden = !unexplained;
    $("down-filter").textContent = t("apps.downFilter", { n: downCount });
    $("down-filter").setAttribute("aria-pressed", String(downOnly));
    const query = $("search").value.trim().toLowerCase();
    const apps = state.apps.filter((app) => app.name.toLowerCase().includes(query) && (!downOnly || health[app.key] === false));
    const list = $("apps");
    list.replaceChildren();
    $("empty").hidden = state.apps.length > 0;
    $("no-results").hidden = !(state.apps.length && !apps.length);
    $("select").hidden = !state.apps.length;
    // Moving tiles only makes sense with the whole list in view.
    const canMove = !selecting && !query && !downOnly && state.apps.length > 1;
    apps.forEach((app) => {
      const image = el("img", { alt: "" });
      iconFor(app, image);
      const down = health[app.key] === false;
      const noDomain = !app.hidden && !app.external && onDomain();
      const note = app.hidden ? t("apps.hidden") : noDomain ? t("apps.noDomain") : audienceNote(app);
      const parts = [image, el("b", { textContent: app.name })];
      if (health[app.key] === true) {
        const dot = el("i", { className: "health", title: t("apps.up") });
        dot.setAttribute("role", "img");
        dot.setAttribute("aria-label", t("apps.up"));
        parts.unshift(dot);
      }
      if (down) parts.push(el("small", { className: "down", textContent: t("apps.down") }));
      if (!down || app.hidden) parts.push(el("small", { textContent: note }));
      if (selecting) parts.unshift(el("span", { className: "mark" }));
      const tile = el("button", { className: "tile" + (app.hidden ? " off" : ""), type: "button", onclick: () => (selecting ? toggleSelected(app.key) : openEditor(app)) }, parts);
      if (selecting) tile.setAttribute("aria-pressed", String(selected.has(app.key)));
      const item = el("li", {}, [tile]);
      if (canMove) {
        item.draggable = true;
        tile.title = t("apps.moveHint");
        wireDrag(item, app.key);
        tile.addEventListener("keydown", (event) => {
          if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          const index = state.apps.findIndex((other) => other.key === app.key);
          const next = state.apps[index + (event.key === "ArrowLeft" ? -1 : 1)];
          if (next) moveApp(app.key, next.key, event.key === "ArrowRight", true);
        });
      }
      list.append(item);
    });
  }

  /* Order: drag a tile, or Alt + arrow keys. DSM's menu gets the same order at the next Save to DSM. */

  function clearDropMarks() {
    document.querySelectorAll(".drop-before, .drop-after").forEach((node) => node.classList.remove("drop-before", "drop-after"));
  }

  function wireDrag(item, key) {
    item.addEventListener("dragstart", (event) => {
      dragKey = key;
      item.classList.add("dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", key);
    });
    item.addEventListener("dragend", () => { dragKey = null; item.classList.remove("dragging"); clearDropMarks(); });
    item.addEventListener("dragover", (event) => {
      if (!dragKey || dragKey === key) return;
      event.preventDefault();
      const box = item.getBoundingClientRect();
      const after = event.clientX > box.left + box.width / 2;
      clearDropMarks();
      item.classList.add(after ? "drop-after" : "drop-before");
    });
    item.addEventListener("drop", (event) => {
      event.preventDefault();
      const after = item.classList.contains("drop-after");
      clearDropMarks();
      if (dragKey && dragKey !== key) moveApp(dragKey, key, after);
    });
  }

  async function moveApp(moving, beside, after, keepFocus) {
    const keys = state.apps.map((app) => app.key).filter((key) => key !== moving);
    keys.splice(keys.indexOf(beside) + (after ? 1 : 0), 0, moving);
    const before = state.apps;
    // Shown at once; the saved order follows.
    state = Object.assign({}, state, { apps: keys.map((key) => before.find((app) => app.key === key)) });
    renderApps();
    if (keepFocus) focusTile(moving);
    try {
      state = await api("reorder", { keys: keys });
      renderApps();
      if (keepFocus) focusTile(moving);
    } catch (error) {
      state = Object.assign({}, state, { apps: before });
      renderApps();
      showStatus(errorText(error), null, true);
    }
  }

  function focusTile(key) {
    const index = state.apps.findIndex((app) => app.key === key);
    const tile = $("apps").children[index] && $("apps").children[index].querySelector(".tile");
    if (tile) tile.focus();
  }

  /* Online or not: asked when Cattport opens, after a change and every minute while its window is in view; never by the NAS on its own. */

  const HEALTH_EVERY = 60000;
  let healthRunning = false;

  async function checkHealth() {
    if (!state.apps.length || healthRunning) return;
    healthRunning = true;
    try { health = (await api("status")).status || {}; } catch (ignored) { health = {}; }
    healthRunning = false;
    // A drag in progress keeps its tiles; the dots follow at the next check.
    if (!dragKey) renderApps();
    checkMoves();
  }

  function watchHealth() {
    setInterval(() => { if (document.visibilityState === "visible") checkHealth(); }, HEALTH_EVERY);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkHealth(); });
  }

  /* Several apps at once */

  function setSelecting(on) {
    selecting = on;
    selected = new Set();
    $("select").textContent = t(on ? "people.done" : "apps.select");
    renderApps();
  }

  function toggleSelected(key) {
    if (selected.has(key)) selected.delete(key); else selected.add(key);
    renderApps();
  }

  function renderBulkBar() {
    $("bulk-bar").hidden = !selecting;
    if (selecting) $("save-bar").hidden = true;
    $("bulk-count").textContent = t("bulk.count", { n: selected.size });
    ["bulk-who", "bulk-hide", "bulk-show"].forEach((id) => { $(id).disabled = !selected.size; });
  }

  function openBulk() {
    const chosen = state.apps.filter((app) => selected.has(app.key));
    const first = chosen[0];
    const same = chosen.every((app) => audienceOf(app) === audienceOf(first) && JSON.stringify(app.people || {}) === JSON.stringify(first.people || {}));
    const people = (same && first.people) || {};
    const copy = () => ({ users: (people.users || []).slice(), groups: (people.groups || []).slice() });
    const who = same ? audienceOf(first) : "admins";
    bulkDraft = { audience: who, prefix: "bulk-", only: who === "people" ? copy() : { users: [], groups: [] }, except: who === "everyone" ? copy() : { users: [], groups: [] } };
    target = bulkDraft;
    $("bulk-title").textContent = t("bulk.title", { n: chosen.length });
    $("bulk-error").hidden = true;
    setAudience(who);
    $("bulk-sheet").showModal();
  }

  async function bulkChange(change) {
    try {
      state = await api("bulk_update", { keys: Array.from(selected), change: change });
      setSelecting(false);
      showStatus(t("bulk.done"));
      return true;
    } catch (error) {
      showStatus(errorText(error), null, true);
      return false;
    }
  }

  async function applyBulk() {
    target = bulkDraft;
    if (bulkDraft.audience === "people" && !countPeople(bulkDraft.only)) {
      $("bulk-error").textContent = t("edit.needPeople");
      $("bulk-error").hidden = false;
      return;
    }
    const people = bulkDraft.audience === "admins" ? null : draftPeople();
    if (await bulkChange({ audience: bulkDraft.audience, people: people })) $("bulk-sheet").close();
  }

  /* A container's port or the NAS address changed: offer the new local address. */

  const IGNORED_MOVES = "cattport.ignoredMoves";
  const IGNORED_NEW = "cattport.ignoredNew";

  function storedSet(name) {
    try { return new Set(JSON.parse(localStorage.getItem(name) || "[]")); } catch (ignored) { return new Set(); }
  }

  function storeSet(name, set) {
    try { localStorage.setItem(name, JSON.stringify(Array.from(set))); } catch (ignored) { /* shown again next time */ }
  }

  function ignoredMoves() {
    return storedSet(IGNORED_MOVES);
  }

  function isLanIp(host) {
    return /^\d+\.\d+\.\d+\.\d+$/.test(host) && window.CATTPORT_NETWORK.isPrivate(host);
  }

  /* Tiles that may have lost their service: they don't respond, or another container took their port. */
  function movedSuspects() {
    const parsed = state.apps.map((app) => { try { return { app: app, url: new URL(app.url) }; } catch (ignored) { return null; } }).filter(Boolean);
    // Tiles added from Docker were on this NAS, so their addresses are its own, old ones included.
    const nasHosts = new Set(parsed.filter((item) => (item.app.container || item.app.follow) && isLanIp(item.url.hostname)).map((item) => item.url.hostname));
    const list = [];
    parsed.forEach(({ app, url }) => {
      // A link to another device is never touched.
      if (!(url.hostname === state.lanIp || url.hostname === location.hostname || nasHosts.has(url.hostname))) return;
      const container = (containers || []).find((item) => (app.container ? item.name === app.container : friendlyName(item.name).toLowerCase() === app.name.toLowerCase()));
      const ports = container ? container.webPorts : [];
      const port = Number(url.port) || (url.protocol === "https:" ? 443 : 80);
      const newHost = Boolean(state.lanIp) && isLanIp(url.hostname) && url.hostname !== state.lanIp;
      const down = health[app.key] === false;
      const taken = Boolean(app.container && ports.length) && !ports.includes(port) && containers.some((item) => item !== container && item.webPorts.includes(port));
      if (!down && !taken) return;
      // The old port comes first, unless Docker says the app no longer has it.
      const tried = (ports.length && !ports.includes(port) ? [] : [port]).concat(ports.filter((other) => other !== port));
      if (newHost || tried.some((other) => other !== port)) list.push({ app: app, down: down, newHost: newHost, ports: tried });
    });
    return list;
  }

  let movesRunning = false;

  // The NAS tries each address first, so only one that shows a web page is offered.
  async function checkMoves() {
    if (movesRunning) return;
    movesRunning = true;
    try {
      const suspects = movedSuspects();
      const answers = suspects.length ? (await api("web_addresses", { items: suspects.map((item) => ({ id: item.app.key, url: item.app.url, ports: item.ports })) })).addresses : {};
      const ignored = ignoredMoves();
      moves = suspects.filter((item) => answers[item.app.key] && answers[item.app.key] !== item.app.url).map((item) => ({
        key: item.app.key, name: item.app.name, from: item.app.url, to: answers[item.app.key], id: item.app.key + " " + answers[item.app.key], down: item.down, newHost: item.newHost,
      })).filter((move) => !ignored.has(move.id));
    } catch (ignored) { /* the last answer stays */ }
    movesRunning = false;
    if (!dragKey) renderApps();
  }

  function renderMoves() {
    // One that was fixed or deleted meanwhile has nothing left to offer.
    moves = moves.filter((move) => state.apps.some((app) => app.key === move.key && app.url === move.from));
    $("moved").hidden = !moves.length || selecting;
    $("moved-title").textContent = t(moves.length && moves.every((move) => move.newHost) ? "moved.nas" : "moved.title");
    $("moved-text").textContent = t("moved.down", { n: moves.length });
    $("moved-text").hidden = !moves.every((move) => move.down);
  }

  function openMoves() {
    $("moved-list").replaceChildren(...moves.map((move) => {
      const box = el("input", { type: "checkbox", checked: true });
      box.dataset.id = move.id;
      return el("li", {}, [el("label", {}, [box, el("span", { className: "grow" }, [el("b", { textContent: move.name }), el("small", { className: "change", textContent: move.from + "  →  " + move.to })])])]);
    }));
    $("moved-sheet").showModal();
  }

  async function applyMoves() {
    const chosen = Array.from($("moved-list").querySelectorAll("input:checked")).map((box) => moves.find((move) => move.id === box.dataset.id));
    if (!chosen.length) { $("moved-sheet").close(); return; }
    try {
      state = await api("update_addresses", { items: chosen.map((move) => ({ key: move.key, url: move.to })) });
      $("moved-sheet").close();
      renderApps();
      showStatus(t("moved.updated", { n: chosen.length }));
      checkHealth();
    } catch (error) {
      showStatus(errorText(error), null, true);
    }
  }

  function ignoreMoves() {
    const ignored = ignoredMoves();
    moves.forEach((move) => ignored.add(move.id));
    storeSet(IGNORED_MOVES, ignored);
    moves = [];
    $("moved-sheet").close();
    renderApps();
  }

  /* New in Docker: running services with a web port and no tile yet. Ignored ones stay quiet on this browser. */

  function renderFresh() {
    const ignored = storedSet(IGNORED_NEW);
    // With no apps yet, the empty page already offers Docker.
    fresh = containers && state.apps.length ? containers.filter((item) => item.status === "running" && item.webPorts.length
      && !ignored.has(item.name) && !state.apps.some((app) => app.container === item.name) && !isAdded(item)) : [];
    $("add-count").hidden = !fresh.length;
    $("add-count").textContent = t("fresh.badge", { n: fresh.length });
    $("fresh").hidden = !fresh.length;
    $("fresh-text").textContent = t("fresh.count", { n: fresh.length });
    $("fresh-names").textContent = fresh.map((item) => friendlyName(item.name)).join(", ");
  }

  function ignoreFresh() {
    const ignored = storedSet(IGNORED_NEW);
    fresh.forEach((item) => ignored.add(item.name));
    storeSet(IGNORED_NEW, ignored);
    renderFresh();
  }

  function audienceOf(app) {
    if (app.audience === "admins" || app.audience === "everyone" || app.audience === "people") return app.audience;
    return app.allUsers ? "everyone" : "admins";
  }

  function countPeople(people) {
    return ((people && people.users) || []).length + ((people && people.groups) || []).length;
  }

  function audienceNote(app) {
    const who = audienceOf(app);
    const count = countPeople(app.people);
    if (who === "people") return t("apps.people", { n: count });
    if (who === "everyone" && count) return t("apps.everyoneExcept");
    return t(who === "everyone" ? "apps.everyone" : "apps.admins");
  }

  function showScreen(name) {
    document.querySelectorAll(".screen").forEach((node) => { node.hidden = node.id !== "screen-" + name; });
    document.querySelectorAll(".nav").forEach((node) => {
      if (node.dataset.screen === name) node.setAttribute("aria-current", "page");
      else node.removeAttribute("aria-current");
    });
    if (name === "diagnostics") runDiagnostics($("checks"));
  }

  function renderSettings() {
    const pressed = (group, value) => $(group).querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.value === value)));
    pressed("theme", state.settings.theme);
    const select = $("language");
    select.replaceChildren(el("option", { value: "auto", textContent: t("settings.languageAuto") }),
      ...Object.keys(LANGUAGE_NAMES).map((code) => el("option", { value: code, textContent: LANGUAGE_NAMES[code] })));
    select.value = state.settings.language || "auto";
    $("online").setAttribute("aria-checked", String(state.settings.online === true));
    $("welcome-online").setAttribute("aria-checked", String(state.settings.online === true));
  }

  async function saveSettings(change) {
    state = await api("save_settings", { settings: change });
    await loadLanguage();
    applyTheme();
    applyLanguage();
    renderSettings();
    renderApps();
  }

  /* Docker: through the DSM API and the administrator's session; the package has no Docker socket access. */

  function portsOf(container) {
    const ports = new Set();
    const add = (value) => { const port = parseInt(value, 10); if (port > 0 && port < 65536) ports.add(port); };
    [container.port_bindings, container.Ports, container.ports].filter(Array.isArray).forEach((items) => items.forEach((item) => {
      if (item && typeof item === "object") add(item.host_port || item.PublicPort);
    }));
    const details = container.details || {};
    const network = details.NetworkSettings && details.NetworkSettings.Ports;
    Object.values(network || {}).forEach((items) => (items || []).forEach((item) => add(item.HostPort)));
    return Array.from(ports).sort((a, b) => a - b);
  }

  function iconLabels(container) {
    const labels = (container.details && container.details.Config && container.details.Config.Labels) || container.labels || container.Labels || {};
    const found = {};
    Object.keys(labels).forEach((key) => {
      if (/(^|[._-])(icon|logo)($|[._-])/i.test(key)) found[key] = labels[key];
    });
    return found;
  }

  function friendlyName(name) {
    const clean = String(name || "").replace(/^\//, "").replace(/[_-](server|web|app|main)$/i, "").replace(/[_-]+/g, " ");
    return clean.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function serviceUrl(port) {
    return "http://" + (state.lanIp || location.hostname) + ":" + port;
  }

  // Tells apart: missing, stopped, or an API DSM changed. Reads the package list first.
  async function dockerAvailability() {
    let packageStatus = null;
    try {
      const data = await webapi({ api: "SYNO.Core.Package", version: "1", method: "list", additional: JSON.stringify(["status"]) });
      const item = (data.packages || []).find((pkg) => pkg.id === "ContainerManager" || pkg.id === "Docker");
      if (!item) return "missing";
      const status = item.additional && item.additional.status;
      packageStatus = status;
      if (status && status !== "running") return "stopped";
    } catch (ignored) { /* keep going with the Docker API */ }
    try {
      await webapi({ api: "SYNO.Docker.Container", version: "1", method: "list", limit: "1", offset: "0", type: "all" });
      return "running";
    } catch (error) {
      return packageStatus === "running" || packageStatus === null ? "changed" : "stopped";
    }
  }

  async function loadContainers(force) {
    if (containers && !force) return containers;
    const data = await webapi({ api: "SYNO.Docker.Container", version: "1", method: "list", limit: "-1", offset: "0", type: "all" });
    // A few at a time, so a NAS with hundreds of containers isn't flooded.
    const list = data.containers || [];
    const results = new Array(list.length);
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const index = next++;
        const merged = Object.assign({}, list[index]);
        try {
          const detail = await webapi({ api: "SYNO.Docker.Container", version: "1", method: "get", name: merged.name });
          Object.assign(merged, detail.profile || {}, { details: detail.details || {} });
          merged.name = list[index].name;
          merged.status = list[index].status;
        } catch (ignored) { /* the list data stays */ }
        merged.webPorts = portsOf(merged);
        results[index] = merged;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    containers = results;
    return containers;
  }

  function dockerMessage(kind) {
    const box = $("docker-message");
    const titles = { missing: "docker.missingTitle", stopped: "docker.offTitle", changed: "docker.brokenTitle" };
    const texts = { missing: "docker.missingText", stopped: "docker.offText", changed: "docker.brokenText" };
    const buttons = [];
    if (kind !== "changed" && host) buttons.push(el("button", { className: "btn primary", type: "button", textContent: t("docker.openCenter"), onclick: () => { $("docker-sheet").close(); host.openPackageCenter(); } }));
    if (kind !== "missing") buttons.push(el("button", { className: "btn soft", type: "button", textContent: t("docker.check"), onclick: () => openDocker() }));
    buttons.push(el("button", { className: "btn soft", type: "button", textContent: t("add.link"), onclick: () => { $("docker-sheet").close(); openEditor(null); } }));
    box.replaceChildren(el("h3", { textContent: t(titles[kind]) }), el("p", { textContent: t(texts[kind]) }), el("div", { className: "row" }, buttons));
    box.hidden = false;
    $("docker-body").hidden = true;
  }

  function isAdded(container) {
    const name = friendlyName(container.name).toLowerCase();
    return state.apps.some((app) => app.name.toLowerCase() === name
      || container.webPorts.some((port) => { try { return Number(new URL(app.url).port) === port; } catch (ignored) { return false; } }));
  }

  function renderDocker() {
    const showAll = $("docker-all").checked;
    const list = $("docker-list");
    const filter = $("docker-filter").value.trim().toLowerCase();
    const rows = (containers || []).filter((item) => (showAll || item.webPorts.length) && item.name.toLowerCase().includes(filter)).sort((a, b) => a.name.localeCompare(b.name));
    list.replaceChildren();
    if (!rows.length) list.append(el("li", { className: "note", textContent: t("docker.none") }));
    rows.forEach((item) => {
      const added = isAdded(item);
      const running = item.status === "running";
      const box = el("input", { type: "checkbox", checked: added || dockerSelected.has(item.name), disabled: added });
      box.addEventListener("change", () => {
        if (box.checked) dockerSelected.add(item.name); else dockerSelected.delete(item.name);
        renderDockerButton();
      });
      const ports = item.webPorts.length ? t("docker.port", { p: item.webPorts.join(", ") }) : t("docker.noPort");
      const note = added ? t("docker.already") : t(running ? "docker.running" : "docker.stopped") + " · " + ports;
      list.append(el("li", {}, [el("label", { className: added ? "off" : "" }, [box, el("span", { className: "grow" }, [el("b", { textContent: friendlyName(item.name) }), el("small", { textContent: note })])])]));
    });
    renderDockerButton();
  }

  function renderDockerButton() {
    const count = dockerSelected.size;
    const button = $("docker-add");
    button.disabled = !count;
    button.textContent = count > 1 ? t("docker.addMany", { n: count }) : t("docker.add");
  }

  async function openDocker(preselect) {
    closeAll();
    dockerSelected = new Set(Array.isArray(preselect) ? preselect : []);
    $("docker-filter").value = "";
    $("docker-message").hidden = true;
    $("docker-body").hidden = false;
    $("docker-list").replaceChildren(el("li", { className: "note", textContent: t("docker.loading") }));
    renderDockerButton();
    $("docker-sheet").showModal();
    const availability = await dockerAvailability();
    if (availability !== "running") { dockerMessage(availability); return; }
    try {
      await loadContainers(true);
      dockerSelected.forEach((name) => { const item = containers.find((found) => found.name === name); if (!item || isAdded(item)) dockerSelected.delete(name); });
      renderDocker();
    } catch (error) {
      dockerMessage("changed");
    }
  }

  // Containers with one port and a usable icon go straight in; the rest open in the Editor.
  async function addSelected() {
    const button = $("docker-add");
    button.disabled = true;
    const chosen = containers.filter((item) => dockerSelected.has(item.name));
    let needsEditor = null;
    let addresses = {};
    try { addresses = (await api("web_addresses", { items: chosen.map((item) => ({ id: item.name, ports: item.webPorts })) })).addresses; } catch (ignored) { /* the first port, then */ }
    for (const item of chosen) {
      const icon = item.webPorts.length ? await firstDockerIcon(item) : null;
      const name = friendlyName(item.name);
      const dataUrl = icon || (await markIcon(name));
      if (!item.webPorts.length) { needsEditor = item; continue; }
      try {
        state = await api("save_app", { key: null, app: { name: name, url: addresses[item.name] || serviceUrl(item.webPorts[0]), allUsers: false, follow: true, container: item.name }, icons: await rasterize(dataUrl) });
      } catch (error) {
        showStatus(errorText(error), null, true);
      }
    }
    $("docker-sheet").close();
    renderApps();
    checkHealth();
    if (needsEditor) openEditor(null, needsEditor);
  }

  async function firstDockerIcon(container) {
    const first = (data) => (data.results.length ? data.results[0].dataUrl : null);
    const [docker, online] = await Promise.all([
      api("docker_icons", { ports: container.webPorts, labels: iconLabels(container) }).then(first).catch(() => null),
      api("internet_icons", { name: friendlyName(container.name) }).then(first).catch(() => null),
    ]);
    return docker || online;
  }

  // The fallback icon: the first letter on a colour derived from the name.
  function markIcon(name) {
    const palette = ["#0A5BD3", "#6B3FC9", "#B3261E", "#0B7A5A", "#B4540A", "#22577A"];
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    context.fillStyle = palette[hash % palette.length];
    context.beginPath();
    context.roundRect(0, 0, 256, 256, 58);
    context.fill();
    context.fillStyle = "#FFFFFF";
    context.font = "600 128px -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText((name.trim()[0] || "?").toUpperCase(), 128, 136);
    return Promise.resolve(canvas.toDataURL("image/png"));
  }

  /* Editor */

  function setPreview(dataUrl) {
    const image = $("preview-img");
    image.hidden = !dataUrl;
    $("preview-mark").hidden = !!dataUrl;
    if (dataUrl) image.src = dataUrl;
    $("preview-mark").textContent = ($("f-name").value.trim()[0] || "?").toUpperCase();
    document.querySelectorAll(".icons button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.url === dataUrl)));
  }

  function chooseIcon(dataUrl) {
    draft.icon = dataUrl;
    draft.iconChanged = true;
    draft.autoIcon = false;
    draft.touched = true;
    setPreview(dataUrl);
  }

  function fingerprint(dataUrl) {
    return new Promise((resolve) => {
      const image = new Image();
      image.onerror = () => resolve(null);
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 16;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, 16, 16);
        resolve(context.getImageData(0, 0, 16, 16).data);
      };
      image.src = dataUrl;
    });
  }

  function looksSame(a, b) {
    let difference = 0;
    for (let index = 0; index < a.length; index++) difference += Math.abs(a[index] - b[index]);
    return difference / a.length < 12;
  }

  function suggestionButton(result, onChosen) {
    const button = el("button", { type: "button", title: result.label, onclick: () => { chooseIcon(result.dataUrl); if (onChosen) onChosen(); } }, [el("img", { src: result.dataUrl, alt: result.label })]);
    button.dataset.url = result.dataUrl;
    button.setAttribute("aria-pressed", String(draft.icon === result.dataUrl));
    return button;
  }

  // The editor keeps a short row for a quick change; the pencil's panel has them all.
  async function addSuggestions(results, preferred) {
    const quick = $("suggestions");
    const all = $("icon-suggestions");
    const current = draft;
    for (const result of results) {
      const print = await fingerprint(result.dataUrl);
      if (draft !== current) return;
      // The same logo often comes back as PNG and SVG, from several providers.
      if (print && current.prints.some((known) => looksSame(known, print))) continue;
      if (print) current.prints.push(print);
      all.append(suggestionButton(result, () => $("icon-sheet").close()));
      if (quick.children.length < QUICK_ICONS) quick.append(suggestionButton(result));
    }
    // A container's own icon wins over an online one, unless the icon was already chosen by hand.
    if (results.length && draft === current && (!draft.icon || (preferred && draft.autoIcon))) {
      draft.icon = results[0].dataUrl;
      draft.iconChanged = true;
      draft.autoIcon = !draft.key;
      setPreview(draft.icon);
    }
  }

  function matchContainer(name) {
    const needle = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (needle.length < 2 || !containers) return null;
    const found = containers.filter((item) => item.name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(needle));
    found.sort((a, b) => b.webPorts.length - a.webPorts.length || a.name.length - b.name.length);
    return found[0] || null;
  }

  // Docker first, then the internet, as promised in the app map.
  async function suggest() {
    const run = ++suggestRun;
    const name = $("f-name").value.trim();
    const status = $("suggest-status");
    if (!name) { status.textContent = ""; return; }
    status.textContent = t("edit.searching");
    // Stays quiet in the editor: only the pencil shows that a search is running.
    $("preview").classList.add("searching");
    if (!containers) { try { await loadContainers(); } catch (ignored) { /* no Docker: keep going */ } }
    if (run !== suggestRun) return;
    const match = draft.container || matchContainer(name);
    let found = 0;
    let note = "";
    // Both at once, so a slow container doesn't hold up the online results.
    const fromDocker = (async () => {
      if (!match || !(match.webPorts.length || Object.keys(iconLabels(match)).length)) return;
      try {
        const data = await api("docker_icons", { ports: match.webPorts, labels: iconLabels(match) });
        if (run !== suggestRun) return;
        found += data.results.length;
        await addSuggestions(data.results, true);
      } catch (ignored) { /* optional */ }
    })();
    const fromInternet = (async () => {
      try {
        const data = await api("internet_icons", { name: name, url: $("f-url").value.trim() });
        if (run !== suggestRun) return;
        found += data.results.length;
        await addSuggestions(data.results);
        if (data.disabled) note = t("edit.onlineOff");
      } catch (ignored) {
        note = t("edit.offline");
      }
    })();
    await Promise.all([fromDocker, fromInternet]);
    if (run !== suggestRun) return;
    if (!draft.icon) {
      draft.icon = await markIcon(name);
      draft.iconChanged = true;
      setPreview(draft.icon);
    }
    status.textContent = note || (found ? "" : t("edit.noIcons"));
    $("preview").classList.remove("searching");
  }

  function scheduleSuggest() {
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(suggest, 500);
  }

  // The editor and the change for several apps share these; "target" is whichever is open.
  function setAudience(value) {
    target.audience = value;
    $(target.prefix + "audience").querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.value === value)));
    renderPeople();
  }

  /* People: "Everyone" can leave some out, "Chosen people" lists who sees the app. */

  function draftPeople() {
    return target.audience === "people" ? target.only : target.except;
  }

  function renderPeople() {
    const line = $(target.prefix + "people-line");
    line.hidden = target.audience === "admins";
    if (line.hidden) return;
    $(target.prefix + "people-label").textContent = t(target.audience === "people" ? "people.only" : "people.except");
    const people = draftPeople();
    const chip = (name, kind) => {
      const label = kind === "groups" ? t("people.group", { name: name }) : name;
      const button = el("button", { type: "button", textContent: label, title: t("people.remove", { name: label }), onclick: () => {
        people[kind] = people[kind].filter((item) => item !== name);
        target.touched = true;
        renderPeople();
      } });
      button.setAttribute("aria-label", t("people.remove", { name: label }));
      button.setAttribute("role", "listitem");
      return button;
    };
    $(target.prefix + "people").replaceChildren(...people.users.map((name) => chip(name, "users")), ...people.groups.map((name) => chip(name, "groups")));
    $(target.prefix + "people-add").textContent = t(countPeople(people) ? "people.change" : "people.choose");
  }

  async function loadAccounts() {
    if (accounts) return accounts;
    const names = (data, field) => (data[field] || []).map((item) => item.name).filter((name) => typeof name === "string" && name);
    const [users, groups] = await Promise.all([
      webapi({ api: "SYNO.Core.User", version: "1", method: "list", type: "local", offset: "0", limit: "-1" }).then((data) => names(data, "users")).catch(() => null),
      webapi({ api: "SYNO.Core.Group", version: "1", method: "list", type: "local", offset: "0", limit: "-1" }).then((data) => names(data, "groups")).catch(() => null),
    ]);
    // Administrators always see every app, so their group can't be chosen.
    const result = { users: users, groups: groups && groups.filter((name) => name !== "administrators") };
    if (users && groups) accounts = result;
    return result;
  }

  function togglePerson(kind, name, on) {
    const people = draftPeople();
    const list = people[kind].filter((item) => item !== name);
    if (on) list.push(name);
    list.sort((a, b) => a.localeCompare(b));
    people[kind] = list;
    target.touched = true;
    renderPeople();
  }

  function renderPeopleList(found) {
    const list = $("people-list");
    const filter = $("people-filter").value.trim().toLowerCase();
    const people = draftPeople();
    const rows = [];
    [["users", "people.users"], ["groups", "people.groups"]].forEach(([kind, title]) => {
      // Names added by hand stay listed, so they can be unticked here too.
      const names = Array.from(new Set((found[kind] || []).concat(people[kind]))).filter((name) => name.toLowerCase().includes(filter)).sort((a, b) => a.localeCompare(b));
      if (!names.length) return;
      rows.push(el("li", { className: "section", textContent: t(title) }));
      names.forEach((name) => {
        const box = el("input", { type: "checkbox", checked: people[kind].includes(name) });
        box.addEventListener("change", () => togglePerson(kind, name, box.checked));
        rows.push(el("li", {}, [el("label", {}, [box, el("span", { className: "grow" }, [el("b", { textContent: name })])])]));
      });
    });
    if (!rows.length) rows.push(el("li", { className: "note", textContent: t(found.users || found.groups ? "people.none" : "people.unreadable") }));
    list.replaceChildren(...rows);
  }

  async function openPeople() {
    $("people-title").textContent = t(target.audience === "people" ? "people.titleOnly" : "people.titleExcept");
    $("people-filter").value = "";
    $("people-name").value = "";
    $("people-list").replaceChildren(el("li", { className: "note", textContent: t("files.loading") }));
    $("people-sheet").showModal();
    const found = await loadAccounts();
    $("people-filter").oninput = () => renderPeopleList(found);
    renderPeopleList(found);
  }

  function addPersonByName() {
    const name = $("people-name").value.trim();
    if (!name) return;
    $("people-name").value = "";
    togglePerson("users", name, true);
    renderPeopleList(accounts || { users: [], groups: [] });
  }

  function iconError(text) {
    $("icon-error").textContent = text || "";
    $("icon-error").hidden = !text;
  }

  function editError(text) {
    $("edit-error").textContent = text || "";
    $("edit-error").hidden = !text;
  }

  async function openEditor(app, container) {
    closeAll();
    suggestRun++;
    const url = app ? app.url : container && container.webPorts.length ? serviceUrl(container.webPorts[0]) : "";
    const people = (app && app.people) || {};
    const copy = () => ({ users: (people.users || []).slice(), groups: (people.groups || []).slice() });
    const who = app ? audienceOf(app) : "admins";
    draft = { key: app ? app.key : null, container: container || null, icon: null, iconChanged: false, touched: false, follow: app ? !!app.follow : !!container, originalUrl: url, audience: who, prints: [],
      only: who === "people" ? copy() : { users: [], groups: [] }, except: who === "everyone" ? copy() : { users: [], groups: [] }, prefix: "" };
    target = draft;
    $("edit-title").textContent = t(app ? "edit.titleEdit" : "edit.titleNew");
    $("f-name").value = app ? app.name : container ? friendlyName(container.name) : "";
    $("f-url").value = url;
    $("f-external").value = app ? app.external || "" : "";
    $("f-hidden").checked = !!(app && app.hidden);
    renderDomainWarning();
    $("icon-url").value = "";
    $("delete-app").hidden = !app;
    $("open-app").hidden = !app;
    if (app) $("open-app").href = app.url;
    $("suggestions").replaceChildren();
    $("icon-suggestions").replaceChildren();
    iconError("");
    $("suggest-status").textContent = "";
    $("preview").classList.remove("searching");
    $("edit-warn").hidden = true;
    editError("");
    setAudience(who);
    const ports = $("ports");
    ports.replaceChildren();
    ((container && container.webPorts.length > 1 && container.webPorts) || []).forEach((port) => {
      ports.append(el("button", { type: "button", textContent: t("edit.port", { p: port }), onclick: () => { $("f-url").value = serviceUrl(port); } }));
    });
    setPreview(null);
    $("edit-sheet").showModal();
    $("f-name").focus();
    if (app) {
      draft.icon = (await api("icon", { key: app.key })).dataUrl;
      setPreview(draft.icon);
    }
    if (app || container) suggest();
  }

  function rasterize(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onerror = () => reject(new Error("bad_image"));
      image.onload = () => {
        const width = image.naturalWidth || 256;
        const height = image.naturalHeight || 256;
        const icons = {};
        ICON_SIZES.forEach((size) => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const context = canvas.getContext("2d");
          context.imageSmoothingQuality = "high";
          // The same transparent margin as DSM's own icons (about 88%); at 16 px every pixel counts.
          const area = size < 24 ? size : Math.round(size * 0.88);
          const scale = Math.min(area / width, area / height);
          context.drawImage(image, (size - width * scale) / 2, (size - height * scale) / 2, width * scale, height * scale);
          icons[size] = canvas.toDataURL("image/png").split(",")[1];
        });
        resolve({ icons: icons, small: Math.max(width, height) < 64 && !/^data:image\/svg/.test(dataUrl) });
      };
      image.src = dataUrl;
    }).then((result) => {
      lastRasterSmall = result.small;
      return result.icons;
    });
  }
  let lastRasterSmall = false;

  function readAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("bad_image"));
      reader.readAsDataURL(blob);
    });
  }

  async function useImage(dataUrl) {
    try {
      await rasterize(dataUrl);
    } catch (error) {
      iconError(t("edit.badFile"));
      return;
    }
    iconError("");
    chooseIcon(dataUrl);
    if ($("icon-sheet").open) $("icon-sheet").close();
    $("edit-warn").textContent = lastRasterSmall ? t("edit.lowRes") : "";
    $("edit-warn").hidden = !lastRasterSmall;
  }

  // Fills in a missing scheme. Anything already naming one, even a bad one, is left for the server to refuse.
  function withScheme(value, scheme) {
    const address = value.trim();
    if (!address || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(address)) return address;
    return scheme + "://" + address;
  }

  function normalizeField(field, scheme) {
    field.value = withScheme(field.value, scheme);
  }

  // Warns only: a service that is down right now can still be saved.
  async function checkAddress() {
    const url = $("f-url").value.trim();
    $("edit-warn").hidden = true;
    if (!/^https?:\/\/./.test(url)) return;
    let reachable = true;
    try { reachable = (await api("check_address", { url: url })).reachable; } catch (ignored) { /* no warning without an answer */ }
    if (!reachable && $("f-url").value.trim() === url) {
      $("edit-warn").textContent = t("edit.unreachable");
      $("edit-warn").hidden = false;
    }
  }

  async function saveEditor(event) {
    event.preventDefault();
    editError("");
    const name = $("f-name").value.trim();
    if (!name) { editError(t("edit.needName")); return; }
    if (draft.audience === "people" && !countPeople(draft.only)) { editError(t("edit.needPeople")); return; }
    const save = $("save-app");
    save.disabled = true;
    try {
      if (!draft.icon) { draft.icon = await markIcon(name); draft.iconChanged = true; }
      normalizeField($("f-url"), "http");
      normalizeField($("f-external"), "https");
      // A typed address on another host stays exactly as typed.
      const url = $("f-url").value;
      let follow = false;
      try { follow = draft.follow && (url === draft.originalUrl || new URL(url).hostname === location.hostname); } catch (ignored) { /* the server reports the bad address */ }
      state = await api("save_app", {
        key: draft.key,
        app: { name: name, url: url, external: $("f-external").value.trim(), audience: draft.audience, allUsers: draft.audience !== "admins", people: draft.audience === "admins" ? null : draftPeople(), hidden: $("f-hidden").checked, follow: follow, container: draft.container ? draft.container.name : undefined },
        icons: draft.iconChanged ? await rasterize(draft.icon) : null,
      });
      suggestRun++;
      draft.touched = false;
      $("edit-sheet").close();
      renderApps();
      checkHealth();
    } catch (error) {
      editError(errorText(error));
    } finally {
      save.disabled = false;
    }
  }

  async function deleteApp() {
    try {
      state = await api("delete_app", { key: draft.key });
    } catch (error) {
      editError(errorText(error));
      return;
    }
    draft.touched = false;
    $("edit-sheet").close();
    renderApps();
    showStatus(t("status.deleted"), { label: t("status.undo"), run: undoDelete }, true);
    statusTimer = setTimeout(() => { $("status").hidden = true; }, 5000);
  }

  async function undoDelete() {
    try {
      state = await api("undo_delete");
      renderApps();
      $("status").hidden = true;
    } catch (error) {
      showStatus(errorText(error), null, true);
    }
  }

  /* File Station */

  const LAST_FOLDER = "cattport.lastFolder";
  let fsRun = 0;
  let fsFolder = "";
  let fsShares = [];
  let fsSearchTimer = null;

  function thumbnail(path) {
    const query = new URLSearchParams({ api: "SYNO.FileStation.Thumb", version: "2", method: "get", path: JSON.stringify(path), size: "small", SynoToken: synoToken });
    return "/webapi/entry.cgi?" + query;
  }

  function fsNote(text) {
    $("fs-list").replaceChildren(el("p", { className: "note", textContent: text }));
  }

  function fsItem(row) {
    const label = el("span", { textContent: row.name, title: row.name });
    if (row.isdir) return el("button", { className: "pick", type: "button", onclick: () => listFolder(row.path) }, [el("i", { className: "folder" }), label]);
    const image = el("img", { alt: "", loading: "lazy", src: thumbnail(row.path) });
    image.onerror = () => { image.replaceWith(el("i")); };
    return el("button", { className: "pick", type: "button", onclick: () => pickFile(row.path) }, [image, label]);
  }

  function fsShow(rows) {
    const shown = rows.filter((row) => row.isdir || IMAGE_FILE.test(row.name));
    if (!shown.length) { fsNote(t("files.none")); return; }
    $("fs-list").replaceChildren(...shown.map(fsItem));
  }

  function renderCrumbs(path) {
    const box = $("fs-path");
    const crumbs = [el("button", { type: "button", textContent: t("files.shared"), onclick: () => listFolder("") })];
    let current = "";
    path.split("/").filter(Boolean).forEach((part) => {
      current += "/" + part;
      const target = current;
      crumbs.push(el("button", { type: "button", textContent: part, onclick: () => listFolder(target) }));
    });
    box.replaceChildren(...crumbs);
  }

  async function listFolder(path) {
    const run = ++fsRun;
    fsFolder = path;
    $("fs-search").value = "";
    renderCrumbs(path);
    fsNote(t("files.loading"));
    try {
      let rows;
      if (path) {
        rows = (await webapi({ api: "SYNO.FileStation.List", version: "2", method: "list", folder_path: path, sort_by: "name", limit: "2000", offset: "0" })).files;
      } else {
        fsShares = (await webapi({ api: "SYNO.FileStation.List", version: "2", method: "list_share", sort_by: "name", limit: "1000", offset: "0" })).shares;
        rows = fsShares.map((share) => Object.assign(share, { isdir: true }));
      }
      if (run !== fsRun) return;
      // Folders first, so a folder full of pictures doesn't bury the way onward.
      rows.sort((a, b) => Number(!!b.isdir) - Number(!!a.isdir));
      fsShow(rows);
      try { localStorage.setItem(LAST_FOLDER, path); } catch (ignored) { /* a convenience only */ }
    } catch (error) {
      if (run !== fsRun) return;
      if (path) listFolder(""); else fsNote(errorText(error));
    }
  }

  // Looks through this folder and everything below it; on the top level, through every share.
  async function searchFiles(pattern) {
    const run = ++fsRun;
    fsNote(t("files.loading"));
    let taskid = null;
    try {
      if (!fsFolder && !fsShares.length) {
        fsShares = (await webapi({ api: "SYNO.FileStation.List", version: "2", method: "list_share", sort_by: "name", limit: "1000", offset: "0" })).shares;
      }
      const roots = fsFolder ? [fsFolder] : fsShares.map((share) => share.path);
      taskid = (await webapi({ api: "SYNO.FileStation.Search", version: "2", method: "start", folder_path: JSON.stringify(roots), recursive: "true", pattern: JSON.stringify(pattern), extension: JSON.stringify("png,jpg,jpeg,gif,webp,svg,ico") })).taskid;
      for (let attempt = 0; attempt < 40; attempt++) {
        const data = await webapi({ api: "SYNO.FileStation.Search", version: "2", method: "list", taskid: JSON.stringify(taskid), offset: "0", limit: "200" });
        if (run !== fsRun) return;
        fsShow(data.files || []);
        if (data.finished) return;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    } catch (error) {
      if (run === fsRun) fsNote(errorText(error));
    } finally {
      if (taskid) webapi({ api: "SYNO.FileStation.Search", version: "2", method: "clean", taskid: JSON.stringify(taskid) }).catch(() => {});
    }
  }

  function openFiles() {
    let last = "";
    try { last = localStorage.getItem(LAST_FOLDER) || ""; } catch (ignored) { /* start at the top */ }
    $("fs-sheet").showModal();
    listFolder(last);
  }

  async function pickFile(path) {
    const query = new URLSearchParams({ api: "SYNO.FileStation.Download", version: "2", method: "download", mode: "download", path: JSON.stringify([path]), SynoToken: synoToken });
    const note = (text) => $("fs-list").prepend(el("p", { className: "note", textContent: text }));
    try {
      const response = await fetch("/webapi/entry.cgi?" + query, { credentials: "same-origin" });
      if (!response.ok) throw new Error("dsm");
      const blob = await response.blob();
      if (blob.size > MAX_IMAGE) { note(t("edit.tooLarge")); return; }
      const typed = path.toLowerCase().endsWith(".svg") ? new Blob([blob], { type: "image/svg+xml" }) : blob;
      const dataUrl = await readAsDataUrl(typed);
      await rasterize(dataUrl);
      $("fs-sheet").close();
      await useImage(dataUrl);
    } catch (error) {
      note(error.message === "bad_image" ? t("edit.badFile") : errorText(error));
    }
  }

  /* Diagnostics */

  async function runDiagnostics(box) {
    const show = (rows) => {
      box.replaceChildren(...rows.map((row) => el("div", { className: "check-line" }, [
        el("span", { className: "dot " + row.level }), el("b", { textContent: row.name }), el("span", { textContent: row.value }),
      ])));
    };
    const pending = ["diag.dsm", "diag.publishing", "diag.docker", "diag.internet", "diag.data"].map((key) => ({ name: t(key), value: t("diag.checking"), level: "" }));
    show(pending);
    let dsm = "?";
    try {
      const info = await webapi({ api: "SYNO.Core.System", version: "1", method: "info" });
      dsm = String(info.firmware_ver || "?").replace(/^DSM\s*/, "");
    } catch (ignored) { /* keep the unknown mark */ }
    let reloadable = false;
    try { reloadable = typeof window.top.SYNO.SDS.reloadJSConfig === "function"; } catch (ignored) { /* opened on its own */ }
    const docker = await dockerAvailability().catch(() => "changed");
    const dockerRow = { running: ["diag.running", "ok"], missing: ["diag.missing", "warn"], stopped: ["diag.stopped", "warn"], changed: ["diag.changed", "bad"] }[docker];
    let internet = false;
    if (state.settings.online === true) {
      try { internet = (await api("check_address", { url: "https://cdn.jsdelivr.net/" })).reachable; } catch (ignored) { /* not connected */ }
    }
    diagnostics = [
      { id: "dsm", name: t("diag.dsm"), value: String(dsm), level: "ok" },
      { id: "publishing", name: t("diag.publishing"), value: t(reloadable ? "diag.ok" : host ? "diag.limited" : "diag.needsReload"), level: reloadable ? "ok" : "warn" },
      { id: "docker", name: t("diag.docker"), value: t(dockerRow[0]), level: dockerRow[1] },
      { id: "internet", name: t("diag.internet"), value: state.settings.online === true ? t(internet ? "diag.connected" : "diag.offline") : t("edit.onlineOff"), level: state.settings.online === true && !internet ? "warn" : "ok" },
      { id: "data", name: t("diag.data"), value: t("diag.healthy", { n: state.apps.length }), level: "ok" },
    ];
    show(diagnostics);
  }

  function copyReport() {
    const lines = ["Cattport " + (state.version || VERSION)].concat(diagnostics.map((row) => row.id + ": " + row.level + " (" + row.value + ")"));
    const area = el("textarea", { value: lines.join("\n") });
    document.body.append(area);
    area.select();
    // navigator.clipboard needs HTTPS, which many DSM addresses don't use.
    document.execCommand("copy");
    area.remove();
    showStatus(t("diag.copied"));
  }

  /* Backup */

  async function exportBackup() {
    try {
      const data = await api("export");
      const link = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })), download: "cattport-backup.json" });
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      showStatus(errorText(error), null, true);
    }
  }

  async function importBackup(file) {
    try {
      const backup = JSON.parse(await file.text());
      state = await api("import", { backup: backup });
      renderApps();
      checkHealth();
      showStatus(t("status.imported"));
    } catch (error) {
      showStatus(error instanceof SyntaxError ? t("error.invalid_backup") : errorText(error), null, true);
    }
  }

  /* Import from another dashboard: Homepage, Homarr, Dashy, Homer or browser bookmarks.
     The file is read here; only names, addresses and icon addresses reach the NAS. */

  const NAME_KEYS = ["name", "title", "label", "displayName"];
  const URL_KEYS = ["url", "href", "link", "appUrl", "externalUrl"];
  const ICON_KEYS = ["iconUrl", "icon", "logo"];
  const LIST_WORDS = /^(items|links|services|bookmarks|apps|sections|widget|widgets|settings|providers|layout|config|pageInfo)$/i;
  const WEB_ADDRESS = /^https?:\/\/[^\s]+$/i;

  function cleanName(name) {
    return String(name || "").replace(/[<>"`]/g, "").replace(/\s+/g, " ").trim().slice(0, 48);
  }

  function webAddress(value) {
    const text = typeof value === "string" ? value.trim() : "";
    return WEB_ADDRESS.test(text) ? text : "";
  }

  function linksFromJson(data) {
    const links = [];
    const walk = (value, depth) => {
      if (depth > 16 || !value || typeof value !== "object") return;
      if (Array.isArray(value)) { value.forEach((item) => walk(item, depth + 1)); return; }
      const url = URL_KEYS.map((key) => webAddress(value[key])).find(Boolean);
      const name = NAME_KEYS.map((key) => value[key]).find((item) => typeof item === "string" && item.trim());
      if (url && name) {
        const look = value.appearance || {};
        links.push({ name: name, url: url, icon: ICON_KEYS.map((key) => webAddress(value[key]) || webAddress(look[key])).find(Boolean) || "" });
      }
      Object.values(value).forEach((item) => walk(item, depth + 1));
    };
    walk(data, 0);
    return links;
  }

  function yamlValue(raw) {
    const text = raw.trim();
    const quoted = text.match(/^(["'])(.*?)\1(?:\s+#.*)?$/);
    if (quoted) return quoted[2];
    return text.replace(/\s+#.*$/, "");
  }

  // Not a full YAML reader: each address is paired with the name beside it, or with the heading above it.
  function linksFromYaml(text) {
    const lines = text.split(/\r?\n/).map((raw) => {
      const match = raw.match(/^(\s*)(-\s+)?([^#:\s][^:]*?)\s*:(?:\s+(.*)|\s*)$/);
      if (!match) return null;
      return { indent: match[1].length + (match[2] ? match[2].length : 0), item: !!match[2], key: yamlValue(match[3]), value: yamlValue(match[4] || "") };
    });
    const field = (from, to, indent, keys) => {
      for (let index = from; index < to; index++) {
        const line = lines[index];
        if (line && line.indent === indent && keys.includes(line.key) && line.value) return line.value;
      }
      return "";
    };
    const links = [];
    lines.forEach((line, index) => {
      if (!line || !URL_KEYS.includes(line.key) || !webAddress(line.value)) return;
      // The item reaches up to its "- " line and down to the next item or a line less indented.
      let start = index;
      while (!lines[start] || !lines[start].item || lines[start].indent !== line.indent) {
        if (start === 0 || (lines[start] && lines[start].indent < line.indent)) break;
        start--;
      }
      if (lines[start] && lines[start].indent < line.indent) start++;
      let end = index + 1;
      while (end < lines.length && !(lines[end] && (lines[end].indent < line.indent || (lines[end].item && lines[end].indent === line.indent)))) end++;
      let name = field(start, end, line.indent, NAME_KEYS);
      if (!name) {
        let parent = start - 1;
        while (parent >= 0 && !(lines[parent] && lines[parent].indent < line.indent)) parent--;
        const heading = lines[parent];
        if (heading && !heading.value && !LIST_WORDS.test(heading.key)) name = heading.key;
      }
      if (name) links.push({ name: name, url: line.value, icon: webAddress(field(start, end, line.indent, ICON_KEYS)) });
    });
    return links;
  }

  function linksFromHtml(text) {
    const page = new DOMParser().parseFromString(text, "text/html");
    return Array.from(page.querySelectorAll("a[href]")).map((link) => ({ name: link.textContent, url: webAddress(link.getAttribute("href")), icon: "" })).filter((link) => link.url && link.name.trim());
  }

  function readLinks(text) {
    const start = text.trimStart();
    let links;
    if (/^[[{]/.test(start)) links = linksFromJson(JSON.parse(start));
    else if (/<a\s/i.test(text)) links = linksFromHtml(text);
    else links = linksFromYaml(text);
    const seen = new Set();
    return links.map((link) => Object.assign(link, { name: cleanName(link.name) })).filter((link) => {
      const id = link.url.toLowerCase().replace(/\/$/, "");
      if (!link.name || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  function alreadyHere(link) {
    const id = link.url.toLowerCase().replace(/\/$/, "");
    return state.apps.some((app) => app.name.toLowerCase() === link.name.toLowerCase() || app.url.toLowerCase().replace(/\/$/, "") === id);
  }

  async function importOther(file) {
    closeAll();
    let text;
    try { text = await file.text(); } catch (ignored) { showStatus(t("found.read"), null, true); return; }
    // A Cattport backup goes the usual way.
    try {
      const data = JSON.parse(text);
      if (data && data.format === "cattport-backup") { importBackup(file); return; }
    } catch (ignored) { /* not JSON: YAML or bookmarks */ }
    let links;
    try { links = readLinks(text); } catch (ignored) { showStatus(t("found.read"), null, true); return; }
    found = links.filter((link) => !alreadyHere(link));
    if (!found.length) { showStatus(t(links.length ? "found.nothingNew" : "found.none"), null, true); return; }
    $("found-list").replaceChildren(...found.map((link, index) => {
      const box = el("input", { type: "checkbox", checked: true });
      box.dataset.index = String(index);
      box.addEventListener("change", renderFoundButton);
      return el("li", {}, [el("label", {}, [box, el("span", { className: "grow" }, [el("b", { textContent: link.name }), el("small", { className: "change", textContent: link.url })])])]);
    }));
    renderFoundButton();
    $("found-sheet").showModal();
  }

  function chosenLinks() {
    return Array.from($("found-list").querySelectorAll("input:checked")).map((box) => found[Number(box.dataset.index)]);
  }

  function renderFoundButton() {
    const count = chosenLinks().length;
    $("found-add").disabled = !count;
    $("found-add").textContent = count > 1 ? t("docker.addMany", { n: count }) : t("docker.add");
  }

  async function linkIcon(link) {
    const first = (data) => (data.results.length ? data.results[0].dataUrl : null);
    if (link.icon) { try { return (await api("fetch_image", { url: link.icon })).dataUrl; } catch (ignored) { /* the usual search */ } }
    return (await api("internet_icons", { name: link.name, url: link.url }).then(first).catch(() => null)) || markIcon(link.name);
  }

  async function addFound() {
    const chosen = chosenLinks();
    if (!chosen.length) return;
    $("found-add").disabled = true;
    $("found-sheet").close();
    // Icons a few at a time; the apps are saved one after another.
    const icons = new Array(chosen.length);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < chosen.length) {
        const index = next++;
        try { icons[index] = await rasterize(await linkIcon(chosen[index])); } catch (ignored) { icons[index] = await rasterize(await markIcon(chosen[index].name)); }
        showStatus(t("found.adding", { n: ++done, total: chosen.length }), null, true);
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    let added = 0;
    for (let index = 0; index < chosen.length; index++) {
      try {
        state = await api("save_app", { key: null, app: { name: chosen[index].name, url: chosen[index].url, allUsers: false }, icons: icons[index] });
        added++;
      } catch (error) {
        renderApps();
        showStatus(errorText(error), null, true);
        if (error.message === "too_many_apps") break;
      }
    }
    renderApps();
    checkHealth();
    if (added) showStatus(t("found.added", { n: added }));
  }

  /* Wiring */

  function closeAll() {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  }

  function finishWelcome() {
    if (!state.settings.welcomed) saveSettings({ welcomed: true }).catch(() => {});
    $("welcome").close();
  }

  function closeSheet(sheet) {
    if (sheet.id === "edit-sheet" && draft && draft.touched && !window.confirm(t("edit.discard"))) return;
    suggestRun++;
    sheet.close();
  }

  function wire() {
    document.querySelectorAll(".nav").forEach((node) => node.addEventListener("click", () => showScreen(node.dataset.screen)));
    document.querySelectorAll("[data-close]").forEach((node) => node.addEventListener("click", () => closeSheet(node.closest("dialog"))));
    document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("cancel", (event) => {
      // A file picker's own cancel bubbles up here too; only Esc on the dialog should close it.
      if (event.target !== dialog) return;
      event.preventDefault();
      if (dialog.id === "welcome") finishWelcome(); else closeSheet(dialog);
    }));
    document.querySelectorAll("[data-open]").forEach((node) => node.addEventListener("click", () => (node.dataset.open === "docker" ? openDocker() : openEditor(null))));
    document.querySelectorAll("[data-welcome]").forEach((node) => node.addEventListener("click", () => {
      finishWelcome();
      if (node.dataset.welcome === "docker") openDocker(); else openEditor(null);
    }));
    $("save-dsm").addEventListener("click", saveToDsm);
    $("add").addEventListener("click", () => $("add-sheet").showModal());
    $("search").addEventListener("input", renderApps);
    $("docker-all").addEventListener("change", renderDocker);
    $("docker-filter").addEventListener("input", renderDocker);
    $("docker-add").addEventListener("click", addSelected);
    $("f-name").addEventListener("input", () => { draft.touched = true; setPreview(draft.icon); scheduleSuggest(); });
    $("f-url").addEventListener("input", () => { draft.touched = true; });
    $("f-external").addEventListener("input", () => { draft.touched = true; renderDomainWarning(); });
    $("f-url").addEventListener("change", () => { normalizeField($("f-url"), "http"); checkAddress(); scheduleSuggest(); });
    $("f-external").addEventListener("change", () => normalizeField($("f-external"), "https"));
    $("icon-url").addEventListener("change", () => normalizeField($("icon-url"), "https"));
    $("edit-form").addEventListener("submit", saveEditor);
    $("delete-app").addEventListener("click", deleteApp);
    $("audience").querySelectorAll("button").forEach((button) => button.addEventListener("click", () => { target = draft; draft.touched = true; setAudience(button.dataset.value); }));
    $("preview").addEventListener("click", () => { iconError(""); $("icon-sheet").showModal(); });
    $("people-add").addEventListener("click", () => { target = draft; openPeople(); });
    $("select").addEventListener("click", () => setSelecting(!selecting));
    $("bulk-done").addEventListener("click", () => setSelecting(false));
    $("bulk-who").addEventListener("click", openBulk);
    $("bulk-hide").addEventListener("click", () => bulkChange({ hidden: true }));
    $("bulk-show").addEventListener("click", () => bulkChange({ hidden: false }));
    $("bulk-apply").addEventListener("click", applyBulk);
    $("bulk-audience").querySelectorAll("button").forEach((button) => button.addEventListener("click", () => { target = bulkDraft; setAudience(button.dataset.value); }));
    $("bulk-people-add").addEventListener("click", () => { target = bulkDraft; openPeople(); });
    $("moved-review").addEventListener("click", openMoves);
    $("moved-apply").addEventListener("click", applyMoves);
    $("moved-ignore").addEventListener("click", ignoreMoves);
    $("fresh-add").addEventListener("click", () => openDocker(fresh.map((item) => item.name)));
    $("fresh-ignore").addEventListener("click", () => { ignoreFresh(); $("add-docker").focus(); });
    $("down-filter").addEventListener("click", () => { downOnly = !downOnly; renderApps(); });
    $("import-other").addEventListener("click", () => $("other-file").click());
    $("other-file").addEventListener("change", () => {
      const file = $("other-file").files[0];
      $("other-file").value = "";
      if (file) importOther(file);
    });
    $("found-add").addEventListener("click", addFound);
    $("people-name-add").addEventListener("click", addPersonByName);
    $("people-name").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); addPersonByName(); } });
    $("pick-pc").addEventListener("click", () => $("pc-file").click());
    $("pc-file").addEventListener("change", async () => {
      const file = $("pc-file").files[0];
      $("pc-file").value = "";
      if (!file) return;
      if (file.size > MAX_IMAGE) { iconError(t("edit.tooLarge")); return; }
      await useImage(await readAsDataUrl(file));
    });
    $("pick-fs").addEventListener("click", openFiles);
    $("fs-search").addEventListener("input", () => {
      clearTimeout(fsSearchTimer);
      const pattern = $("fs-search").value.trim();
      fsSearchTimer = setTimeout(() => (pattern ? searchFiles(pattern) : listFolder(fsFolder)), 400);
    });
    $("icon-url-go").addEventListener("click", async () => {
      try {
        normalizeField($("icon-url"), "https");
        await useImage((await api("fetch_image", { url: $("icon-url").value })).dataUrl);
      } catch (error) {
        iconError(errorText(error));
      }
    });
    $("theme").querySelectorAll("button").forEach((button) => button.addEventListener("click", () => saveSettings({ theme: button.dataset.value })));
    $("language").addEventListener("change", () => saveSettings({ language: $("language").value }));
    const toggleOnline = async () => {
      await saveSettings({ online: state.settings.online !== true });
      if ($("welcome").open) runDiagnostics($("welcome-checks"));
      if (!$("screen-diagnostics").hidden) runDiagnostics($("checks"));
    };
    $("online").addEventListener("click", toggleOnline);
    $("welcome-online").addEventListener("click", toggleOnline);
    $("recheck").addEventListener("click", () => runDiagnostics($("checks")));
    $("copy-report").addEventListener("click", copyReport);
    $("export").addEventListener("click", exportBackup);
    $("import").addEventListener("click", () => $("import-file").click());
    $("import-file").addEventListener("change", () => {
      const file = $("import-file").files[0];
      $("import-file").value = "";
      if (file) importBackup(file);
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  }

  function block(kind) {
    applyLanguage();
    $("shell").hidden = true;
    $("blocked").hidden = false;
    $("blocked-title").textContent = t("blocked." + kind + "Title");
    $("blocked-text").textContent = t("blocked." + kind + "Text");
  }

  (async function start() {
    applyTheme();
    wire();
    try {
      await loadToken();
      state = await api("state");
    } catch (error) {
      await loadLanguage();
      const kinds = { not_admin: "admin", session: "session", data_damaged: "data", newer_data: "newer" };
      block(kinds[error.message] || "session");
      return;
    }
    await loadLanguage();
    applyTheme();
    applyLanguage();
    renderSettings();
    renderApps();
    $("shell").hidden = false;
    host = findHost();
    if (host) host.listen(onSave);
    showScreen("apps");
    if (state.restored) showStatus(t("status.restored"), null, true);
    checkHealth();
    watchHealth();
    // Quietly, after the window is up: without Docker there is simply nothing to offer.
    loadContainers().then(() => { renderFresh(); checkMoves(); }).catch(() => {});
    if (!state.settings.welcomed) {
      $("welcome").showModal();
      runDiagnostics($("welcome-checks"));
    }
  })();
})();
