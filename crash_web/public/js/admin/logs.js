import { api } from "../api.js";
import { T, fmt, signedColor } from "../i18n.js";

function shortTime(t) {
  const s = String(t || "");
  return s.length >= 16 ? s.slice(5, 16) : s;
}

export async function renderLogs(root, toast) {
  const rRes = await api.logsRounds(60);
  const aRes = await api.logsAudit(60);

  // rounds
  const rc = document.createElement("div");
  rc.className = "card";
  rc.innerHTML = `<div class="title h3">${T("real_player_rounds")}</div>`;
  const rw = table(rRes.ok ? rRes.rounds || rRes.list || [] : [], "rounds", rRes);
  rc.appendChild(rw);
  root.appendChild(rc);

  // audit
  const ac = document.createElement("div");
  ac.className = "card";
  ac.style.marginTop = "14px";
  ac.innerHTML = `<div class="title h3">${T("admin_balance_changes")}</div>`;
  const aw = table(aRes.ok ? aRes.logs || aRes.list || [] : [], "audit", aRes);
  ac.appendChild(aw);
  root.appendChild(ac);
}

function table(rows, kind, res) {
  const wrap = document.createElement("div");
  wrap.className = "table-wrap";
  wrap.style.marginTop = "10px";
  if (!res.ok) {
    wrap.innerHTML = `<div class="muted">${res.msg || res.code}</div>`;
    return wrap;
  }
  if (!rows.length) {
    wrap.innerHTML = `<div class="muted">${kind === "rounds" ? T("no_rounds") : T("no_balance_changes")}</div>`;
    return wrap;
  }
  const table = document.createElement("table");
  table.className = "data";
  if (kind === "rounds") {
    table.innerHTML = `<thead><tr>
      <th>Crash</th><th>Bets</th><th>Payouts</th><th>House</th><th>Time</th>
    </tr></thead>`;
    const tb = document.createElement("tbody");
    for (const r of rows) {
      const crash = (r.crash_point_milli ?? r.crashPointMilli ?? 0) / 1000;
      const net = r.net_profit_milli ?? r.netProfitMilli ?? 0;
      const col = crash < 2 ? "var(--danger)" : crash < 10 ? "var(--info)" : "var(--success)";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td style="color:${col};font-weight:700">${crash.toFixed(2)}x</td>
        <td>${fmt(r.total_bets_milli ?? r.totalBetsMilli ?? 0)}</td>
        <td>${fmt(r.total_payouts_milli ?? r.totalPayoutsMilli ?? 0)}</td>
        <td style="color:${signedColor(net)}">${fmt(net)}</td>
        <td class="muted">${shortTime(r.created_at ?? r.createdAt ?? r.timestamp)}</td>`;
      tb.appendChild(tr);
    }
    table.appendChild(tb);
  } else {
    table.innerHTML = `<thead><tr>
      <th>Player</th><th>Change</th><th>New balance</th><th>Time</th>
    </tr></thead>`;
    const tb = document.createElement("tbody");
    for (const r of rows) {
      const ch = r.change_amount_milli ?? r.changeMilli ?? 0;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r.target_username ?? r.targetUsername ?? ""} <span class="muted">(by ${r.admin_username ?? r.adminUsername ?? ""})</span></td>
        <td style="color:${signedColor(ch)};font-weight:700">${fmt(ch)}</td>
        <td>${fmt(r.balance_after_milli ?? r.afterMilli ?? 0)}</td>
        <td class="muted">${shortTime(r.created_at ?? r.createdAt ?? r.timestamp)}</td>`;
      tb.appendChild(tr);
    }
    table.appendChild(tb);
  }
  wrap.appendChild(table);
  return wrap;
}
