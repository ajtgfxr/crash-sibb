import { api } from "../api.js";
import { T, fmt } from "../i18n.js";

export async function renderPlayers(root, toast) {
  const tools = document.createElement("div");
  tools.className = "card flex-col gap-10";
  tools.innerHTML = `
    <div class="flex gap-10 items-center" style="flex-wrap:wrap">
      <input class="input flex-1" id="p-search" type="search" data-i18n-placeholder="search_username" placeholder="Search by username..." />
      <span class="label" data-i18n="amount">Amount</span>
      <input class="input" id="p-amount" type="text" value="1000" style="max-width:130px" />
    </div>
    <div class="flex gap-10 items-center" style="flex-wrap:wrap">
      <span class="label" data-i18n="new_player">New player</span>
      <input class="input flex-1" id="p-user" type="text" placeholder="Username" />
      <input class="input flex-1" id="p-pass" type="password" placeholder="Password (6+)" />
      <button class="btn btn-accent" id="p-create" type="button" data-i18n="create">Create</button>
    </div>`;
  root.appendChild(tools);

  const listCard = document.createElement("div");
  listCard.className = "card";
  listCard.style.marginTop = "14px";
  const title = document.createElement("div");
  title.className = "title h3";
  title.id = "p-count";
  title.textContent = T("players");
  listCard.appendChild(title);
  const wrap = document.createElement("div");
  wrap.className = "table-wrap";
  wrap.style.marginTop = "10px";
  listCard.appendChild(wrap);
  root.appendChild(listCard);

  async function load() {
    const q = document.getElementById("p-search").value.trim();
    const res = await api.players(q);
    if (!res.ok) {
      wrap.innerHTML = `<div class="muted">${res.msg || res.code}</div>`;
      return;
    }
    const rows = res.players || res.list || [];
    title.textContent = `${T("players")}  (${rows.length})`;
    if (!rows.length) {
      wrap.innerHTML = `<div class="muted">${T("no_players")}</div>`;
      return;
    }
    const table = document.createElement("table");
    table.className = "data";
    table.innerHTML = `<thead><tr>
      <th>Username</th><th>Display ID</th><th>Balance</th><th>Status</th><th>Actions</th>
    </tr></thead>`;
    const tb = document.createElement("tbody");
    for (const u of rows) {
      const tr = document.createElement("tr");
      const active = u.isActive !== 0 && u.is_active !== 0 && u.active !== false;
      tr.innerHTML = `
        <td style="color:${active ? "var(--text)" : "var(--danger)"}">${u.username || ""}</td>
        <td class="muted">${u.displayId || u.display_id || ""}</td>
        <td>${fmt(u.balanceMilli ?? u.balance_milli ?? 0)}</td>
        <td style="color:${active ? "var(--success)" : "var(--danger)"}">${active ? T("active") : T("banned")}</td>
        <td></td>`;
      const actions = tr.lastElementChild;
      actions.className = "flex gap-8";
      const add = btn(T("add"), "btn-sm btn-success");
      const rem = btn(T("remove"), "btn-sm");
      const ban = btn(active ? T("ban") : T("unban"), "btn-sm " + (active ? "btn-danger" : "btn-success"));
      add.addEventListener("click", () => adjust(u.id, 1));
      rem.addEventListener("click", () => adjust(u.id, -1));
      ban.addEventListener("click", async () => {
        const r = await api.setActive(u.id, !active);
        toast(r.ok ? "OK" : r.msg || r.code, r.ok);
        if (r.ok) load();
      });
      actions.append(add, rem, ban);
      tb.appendChild(tr);
    }
    table.appendChild(tb);
    wrap.innerHTML = "";
    wrap.appendChild(table);
  }

  function btn(text, cls) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + cls;
    b.textContent = text;
    return b;
  }

  async function adjust(id, dir) {
    const t = document.getElementById("p-amount").value.trim();
    const amt = Math.round(Number(t) * 1000);
    if (!amt || amt <= 0) {
      toast("Enter a valid amount", false);
      return;
    }
    const r = await api.adjust(id, amt * dir, "admin adjust");
    toast(r.ok ? "OK" : r.msg || r.code, r.ok);
    if (r.ok) load();
  }

  document.getElementById("p-search").addEventListener("input", () => load());
  document.getElementById("p-create").addEventListener("click", async () => {
    const u = document.getElementById("p-user").value.trim();
    const p = document.getElementById("p-pass").value;
    const r = await api.createPlayer(u, p);
    toast(r.ok ? "Created" : r.msg || r.code, r.ok);
    if (r.ok) {
      document.getElementById("p-user").value = "";
      document.getElementById("p-pass").value = "";
      load();
    }
  });

  await load();
}
