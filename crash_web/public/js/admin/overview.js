import { api } from "../api.js";
import { T, fmt, signedColor } from "../i18n.js";

function statCard(title, value, color, sub) {
  const d = document.createElement("div");
  d.className = "stat-card";
  d.innerHTML = `
    <div class="stat-title">${title}</div>
    <div class="stat-value" style="color:${color || "var(--text)"}">${value}</div>
    <div class="stat-sub">${sub || ""}</div>`;
  return d;
}

export async function renderOverview(root, toast) {
  const res = await api.overview();
  if (!res.ok) {
    root.innerHTML = `<div class="muted">${res.msg || res.code || "Failed"}</div>`;
    return;
  }
  const d = res;

  const grid = document.createElement("div");
  grid.className = "stat-grid";
  grid.append(
    statCard(T("real_vault"), fmt(d.vaultMilli ?? 0), "var(--accent)", "Pool that funds real players"),
    statCard(T("integrity"), d.integrityOk ? "OK" : "MISMATCH", d.integrityOk ? "var(--success)" : "var(--danger)", "Players + vault = issued coins"),
    statCard(T("real_players"), String(d.playersTotal ?? d.players ?? "—"), "var(--text)", `${d.playersActive ?? "—"} active`),
    statCard(T("game"), d.state || "—", "var(--info)", d.paused ? "paused" : "")
  );
  root.appendChild(grid);

  const grid2 = document.createElement("div");
  grid2.className = "stat-grid";
  grid2.style.marginTop = "14px";
  const pl = d.houseProfitMilli ?? d.netProfitMilli ?? 0;
  grid2.append(
    statCard(T("house_pl"), fmt(pl), signedColor(pl), ""),
    statCard(T("rounds_played"), String(d.roundsCount ?? "—"), "var(--text)", ""),
    statCard(T("last_crash"), d.lastCrashMilli ? (d.lastCrashMilli / 1000).toFixed(2) + "x" : "—", "var(--text)", d.expectedHouseEdgePct != null ? `Expected edge: ${d.expectedHouseEdgePct}%` : "")
  );
  root.appendChild(grid2);

  // round control
  const ctl = document.createElement("div");
  ctl.className = "card";
  ctl.style.marginTop = "14px";
  const paused = !!d.paused;
  ctl.innerHTML = `<div class="title h3">${T("round_control")}</div>`;
  const hb = document.createElement("div");
  hb.className = "flex gap-12 items-center";
  hb.style.marginTop = "10px";
  const btn = document.createElement("button");
  btn.className = "btn " + (paused ? "btn-success" : "btn-warning");
  btn.textContent = paused ? T("resume_game") : T("stop_after_round");
  btn.addEventListener("click", async () => {
    const r = await api.pause(!paused);
    toast(r.ok ? "OK" : r.msg || r.code, r.ok);
    if (r.ok) renderOverview(root, toast);
  });
  hb.appendChild(btn);
  ctl.appendChild(hb);
  root.appendChild(ctl);

  // integrity repair
  const intg = document.createElement("div");
  intg.className = "card";
  intg.style.marginTop = "14px";
  intg.innerHTML = `<div class="title h3">${T("integrity_repair")}</div>`;
  const hb2 = document.createElement("div");
  hb2.className = "flex gap-12 items-center";
  hb2.style.marginTop = "10px";
  const rb = document.createElement("button");
  rb.className = "btn btn-warning";
  rb.textContent = T("repair_integrity");
  rb.addEventListener("click", async () => {
    const r = await api.repair("admin panel");
    toast(r.ok ? r.msg || "Repaired" : r.msg || r.code, r.ok);
    if (r.ok) renderOverview(root, toast);
  });
  hb2.appendChild(rb);
  intg.appendChild(hb2);
  root.appendChild(intg);
}
