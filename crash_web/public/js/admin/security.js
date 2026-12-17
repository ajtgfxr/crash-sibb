import { api } from "../api.js";
import { T } from "../i18n.js";

export async function renderSecurity(root, toast) {
  const pc = document.createElement("div");
  pc.className = "card flex-col gap-10";
  pc.innerHTML = `
    <div class="title h3">${T("change_admin_password")}</div>
    <div class="muted" id="pw-warn">${T("must_change_pw")}</div>
    <input class="input" id="s-old" type="password" data-i18n-placeholder="current_password" placeholder="Current password" />
    <input class="input" id="s-new" type="password" data-i18n-placeholder="new_password" placeholder="New password (6+ characters)" />
    <input class="input" id="s-confirm" type="password" data-i18n-placeholder="confirm_password" placeholder="Confirm password" />
    <button class="btn btn-accent" id="s-save" type="button" style="max-width:220px">${T("save_password")}</button>`;
  root.appendChild(pc);

  document.getElementById("s-save").addEventListener("click", async () => {
    const n1 = document.getElementById("s-new").value;
    const n2 = document.getElementById("s-confirm").value;
    if (n1 !== n2) {
      toast(T("passwords_mismatch"), false);
      return;
    }
    const r = await api.changePassword(document.getElementById("s-old").value, n1);
    toast(r.ok ? "OK" : r.msg || r.code, r.ok);
    if (r.ok) {
      document.getElementById("s-old").value = "";
      document.getElementById("s-new").value = "";
      document.getElementById("s-confirm").value = "";
    }
  });

  const bc = document.createElement("div");
  bc.className = "card flex-col gap-10";
  bc.style.marginTop = "14px";
  bc.innerHTML = `
    <div class="title h3">${T("database_backup")}</div>
    <div class="muted">Copies the whole database to R2 storage.</div>
    <button class="btn btn-success" id="s-backup" type="button" style="max-width:220px">${T("create_backup")}</button>`;
  root.appendChild(bc);

  document.getElementById("s-backup").addEventListener("click", async () => {
    const r = await api.backup();
    toast(r.ok ? r.msg || "Backup created" : r.msg || r.code, r.ok);
  });
}
