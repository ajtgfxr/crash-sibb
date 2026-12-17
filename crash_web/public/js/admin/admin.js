import { api } from "../api.js";
import { T, fmt, setLang, getLang, applyLang, signedColor } from "../i18n.js";
import { renderOverview } from "./overview.js";
import { renderPlayers } from "./players.js";
import { renderLogs } from "./logs.js";
import { renderSecurity } from "./security.js";

const SUBS = {
  overview: "Live status of the vault, players and rounds",
  players: "Manage player accounts",
  logs: "Round and activity history",
  security: "Access and protection",
};

let current = "overview";
let refreshTimer = null;

function toast(msg, ok) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = "toast show" + (ok ? "" : " err");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 3200);
}

window.__adminToast = toast;

async function switchTab(key) {
  current = key;
  document.querySelectorAll(".admin-nav .btn").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-tab") === key);
  });
  document.getElementById("tab-title").textContent = T(key);
  document.getElementById("tab-sub").textContent = SUBS[key] || "";
  const body = document.getElementById("tab-body");
  body.innerHTML = "";
  if (key === "overview") await renderOverview(body, toast);
  else if (key === "players") await renderPlayers(body, toast);
  else if (key === "logs") await renderLogs(body, toast);
  else if (key === "security") await renderSecurity(body, toast);
}

async function init() {
  applyLang();
  const me = await api.me().catch(() => ({ ok: false }));
  if (!me.ok || !me.user || me.user.role !== "admin") {
    location.href = "/";
    return;
  }
  if (me.user.mustChangePw) {
    location.href = "/";
    return;
  }
  document.getElementById("side-user").textContent = me.user.username || "Admin";

  document.querySelectorAll(".admin-nav .btn").forEach((b) => {
    b.addEventListener("click", () => switchTab(b.getAttribute("data-tab")));
  });
  document.getElementById("logout-btn").addEventListener("click", async () => {
    await api.logout();
    location.href = "/";
  });

  await switchTab("overview");
  refreshTimer = setInterval(() => {
    if (current === "overview") switchTab("overview");
  }, 5000);
}

init();
