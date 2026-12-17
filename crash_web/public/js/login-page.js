import { api } from "./api.js";
import { T, setLang, getLang, applyLang } from "./i18n.js";
import { audio } from "./audio.js";

const $ = (id) => document.getElementById(id);

let registerMode = false;

function setStatus(msg, ok) {
  const el = $("status");
  el.textContent = msg;
  el.style.color = ok ? "var(--success)" : "var(--danger)";
}

function setMode(reg) {
  registerMode = reg;
  $("confirm").classList.toggle("hidden", !reg);
  $("confirm").value = "";
  if (reg) {
    $("title").textContent = T("register");
    $("submit").textContent = T("register");
    $("toggle").textContent = T("have_account");
  } else {
    $("title").textContent = "Crash Simulator";
    $("submit").textContent = T("login");
    $("toggle").textContent = T("no_account");
  }
}

function showPwForm(show) {
  $("login-form").classList.toggle("hidden", show);
  $("pw-form").classList.toggle("hidden", !show);
}

async function onSubmit() {
  await audio.unlock();
  const u = $("username").value.trim();
  const p = $("password").value;
  setStatus("", true);
  if (!u || !p) {
    setStatus(T("enter_credentials"), false);
    return;
  }
  if (registerMode) {
    if (p !== $("confirm").value) {
      setStatus(T("passwords_mismatch"), false);
      return;
    }
    const res = await api.register(u, p, "");
    if (res.ok) {
      $("password").value = "";
      setMode(false);
      setStatus(T("account_created"), true);
      $("password").focus();
    } else {
      setStatus(res.msg || res.code || "Error", false);
    }
  } else {
    const res = await api.login(u, p, "");
    if (res.ok) {
      if (res.user && res.user.mustChangePw) {
        showPwForm(true);
        return;
      }
      redirect(res.user);
    } else {
      $("password").value = "";
      setStatus(res.msg || res.code || "Error", false);
    }
  }
}

function redirect(user) {
  if (user && user.role === "admin") {
    location.href = "/admin.html";
  } else {
    location.href = "/game.html";
  }
}

async function onSavePw() {
  const oldP = $("old-pw").value;
  const n1 = $("new-pw").value;
  const n2 = $("new-pw2").value;
  if (n1 !== n2) {
    setStatus(T("passwords_mismatch"), false);
    return;
  }
  const res = await api.changePassword(oldP, n1);
  if (res.ok) {
    const me = await api.me();
    if (me.ok && me.user) redirect(me.user);
    else location.href = "/game.html";
  } else {
    setStatus(res.msg || res.code || "Error", false);
  }
}

function updateLangBtn() {
  $("lang-btn").textContent = T("lang");
}

function init() {
  applyLang();
  updateLangBtn();
  setMode(false);

  $("toggle").addEventListener("click", () => {
    setMode(!registerMode);
    setStatus("", true);
  });
  $("submit").addEventListener("click", onSubmit);
  $("save-pw").addEventListener("click", onSavePw);
  $("lang-btn").addEventListener("click", () => {
    setLang(getLang() === "en" ? "ar" : "en");
    applyLang();
    setMode(registerMode);
    updateLangBtn();
  });
  ["username", "password", "confirm"].forEach((id) => {
    $(id).addEventListener("keydown", (e) => {
      if (e.key === "Enter") onSubmit();
    });
  });
  $("new-pw2").addEventListener("keydown", (e) => {
    if (e.key === "Enter") onSavePw();
  });

  // already logged in?
  api.me().then((res) => {
    if (res.ok && res.user) {
      if (res.user.mustChangePw) showPwForm(true);
      else redirect(res.user);
    }
  }).catch(() => {});
}

init();
