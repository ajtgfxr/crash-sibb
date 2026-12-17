import { api } from "./api.js";
import { T, Tf, fmt, setLang, getLang, applyLang } from "./i18n.js";
import { audio } from "./audio.js";
import { GameSocket } from "./ws.js";
import { FlightStage } from "./flight-stage.js";

const $ = (id) => document.getElementById(id);
const MAX_VISIBLE = 35;

let sock = null;
let plane = null;
let reducedMotion = localStorage.getItem("reduced_motion") === "1";
let myBet = null;
let lastParticipants = [];
let animBal = 0;
let balTarget = 0;
let lastTs = performance.now();

function msg(text, color) {
  const el = $("msg");
  el.textContent = text;
  el.style.color = color || "var(--text-muted)";
}

function parseMilli(text) {
  const t = String(text).trim();
  if (!t || Number.isNaN(Number(t))) return -1;
  return Math.round(Number(t) * 1000);
}

function phaseIndex(phase) {
  return { PREPARING: 0, BETTING: 1, FLYING: 2, CRASHED: 3, STOPPED: 4 }[phase] ?? 0;
}

function setBalance(milli) {
  balTarget = milli;
  if (!animBal) animBal = milli;
  $("balance").textContent = `${T("balance")}: ${fmt(Math.round(animBal))}`;
}

function unlockAudio() {
  audio.unlock();
  document.removeEventListener("pointerdown", unlockAudio);
  document.removeEventListener("keydown", unlockAudio);
}

async function init() {
  applyLang();
  $("lang-btn").textContent = T("lang");
  $("motion-btn").classList.toggle("active", reducedMotion);

  const meRes = await api.me().catch(() => ({ ok: false }));
  if (!meRes.ok || !meRes.user) {
    location.href = "/";
    return;
  }
  if (meRes.user.mustChangePw) {
    location.href = "/";
    return;
  }
  $("header-name").textContent = meRes.user.username || meRes.user.displayId || "";
  if (meRes.user.role === "admin") $("admin-btn").classList.remove("hidden");
  if (meRes.balanceMilli != null) setBalance(meRes.balanceMilli);
  else if (meRes.user.balanceMilli != null) setBalance(meRes.user.balanceMilli);

  plane = new FlightStage($("flight-canvas"));
  plane.reducedMotion = reducedMotion;
  plane.onMilestone = (i) => audio.milestone(i);

  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.addEventListener("keydown", unlockAudio, { once: true });

  sock = new GameSocket();
  wireSocket();
  sock.connect();
  audio.enterGame();

  wireUi();
  requestAnimationFrame(loop);
}

function wireSocket() {
  sock.on("hello", (h) => {
    if (h.me) {
      $("header-name").textContent = h.me.displayId || h.me.userId;
      setBalance(h.me.balanceMilli);
      if (h.me.role === "admin") $("admin-btn").classList.remove("hidden");
    }
    myBet = h.round?.myBet || null;
    applyPhase(h.round?.phase || sock.phase);
    if (h.history) renderHistory(h.history);
  });
  sock.on("phase", (p) => {
    applyPhase(p.phase);
    if (p.phase === "CRASHED" && p.crashPointMilli) {
      plane.setMult(p.crashPointMilli / 1000, true);
      audio.crash();
    }
    if (p.phase === "BETTING" || p.phase === "PREPARING") {
      plane.reset();
      myBet = p.myBet || null;
    }
  });
  sock.on("participants", (m) => {
    lastParticipants = m.list || [];
    $("round-bets").textContent = `${T("total_bets")}: ${fmt(m.totalBetMilli || 0)}`;
    const ret = m.returnedMilli || 0;
    $("round-returned").textContent =
      ret > 0 ? `${T("returned")}: +${fmt(ret)}` : `${T("returned")}: ${fmt(ret)}`;
    $("round-returned").style.color = ret > 0 ? "var(--success)" : "var(--text-muted)";
    renderParticipants(lastParticipants);
  });
  sock.on("balance", (m) => setBalance(m.balanceMilli));
  sock.on("cashed_out", (m) => {
    myBet = { ...(myBet || {}), cashed_out: true };
    plane.markCashout((m.multMilli || 0) / 1000);
    audio.cashout();
    msg(Tf("cashed_at", (m.multMilli || 0) / 1000, fmt(m.payoutMilli || 0)), "var(--success)");
    $("cashout-btn").disabled = true;
    if (m.payoutMilli) setBalance((sock.me?.balanceMilli ?? balTarget));
  });
  sock.on("ack", (m) => {
    if (m.balanceMilli != null) setBalance(m.balanceMilli);
    if (m.multMilli != null) {
      plane.markCashout(m.multMilli / 1000);
      audio.cashout();
      msg(Tf("cashed_at", m.multMilli / 1000, fmt(m.payoutMilli || 0)), "var(--success)");
      $("cashout-btn").disabled = true;
      myBet = { ...(myBet || {}), cashed_out: true };
    }
  });
  sock.on("close", () => {
    $("status").textContent = "…";
  });
}

function applyPhase(phase) {
  const p = phase || sock.phase;
  plane.setPhase(phaseIndex(p));
  audio.setPhase(phaseIndex(p));
  const st = $("status");
  $("bet-btn").disabled = true;
  $("cashout-btn").disabled = true;
  $("timer").textContent = "";

  if (p === "PREPARING") {
    st.textContent = T("preparing");
    st.style.color = "var(--text-muted)";
    plane.reset();
    msg("", null);
  } else if (p === "BETTING") {
    st.textContent = T("place_your_bet");
    st.style.color = "var(--success)";
    plane.reset();
    $("bet-btn").disabled = !!myBet;
  } else if (p === "FLYING") {
    st.textContent = T("flying");
    st.style.color = "var(--info)";
    $("cashout-btn").disabled = !myBet || myBet.cashed_out || myBet.cashedOut;
  } else if (p === "CRASHED") {
    st.textContent = T("crashed");
    st.style.color = "var(--crash-text)";
    if (myBet && !myBet.cashed_out && !myBet.cashedOut) {
      msg(Tf("lost_bet", fmt(myBet.betMilli || myBet.amountMilli || 0)), "var(--crash-text)");
      audio.lose();
    }
  } else if (p === "STOPPED") {
    st.textContent = T("stopped");
    st.style.color = "var(--warning)";
  }
}

function renderHistory(hist) {
  /* history strip hidden in original; keep data only */
}

function renderParticipants(list) {
  const box = $("live-list");
  const meId = sock.me?.userId;
  $("live-title").textContent = `${T("live_bets")}  (${list.length})`;
  const visible = list.slice(0, MAX_VISIBLE);
  // ensure me is visible
  const mine = list.find((p) => p.me || p.userId === meId);
  if (mine && !visible.includes(mine)) {
    visible.pop();
    visible.unshift(mine);
  }
  box.innerHTML = "";
  const crashed = sock.phase === "CRASHED";
  for (const p of visible) {
    const row = document.createElement("div");
    row.className = "live-row";
    const isMe = p.me || p.userId === meId;
    const name = document.createElement("span");
    name.className = "name" + (isMe ? " me" : "");
    name.textContent = `${p.displayId || ""}${isMe ? " " + T("you") : ""}`;
    const bet = document.createElement("span");
    bet.className = "bet";
    bet.textContent = fmt(p.betMilli || 0);
    const res = document.createElement("span");
    res.className = "res";
    if (p.cashedOut || p.cashed_out) {
      res.textContent = ((p.cashoutMultMilli || 0) / 1000).toFixed(2) + "x";
      res.style.color = "var(--cash-green)";
      name.style.color = "var(--cash-green)";
    } else if (crashed) {
      res.textContent = T("lost");
      res.style.color = "var(--status-text-lost)";
    }
    row.append(name, bet, res);
    box.appendChild(row);
  }
}

function wireUi() {
  $("bet-btn").addEventListener("click", onBet);
  $("cashout-btn").addEventListener("click", onCashout);
  $("bet-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") onBet();
  });
  $("bet-min").addEventListener("click", () => quick("min"));
  $("bet-half").addEventListener("click", () => quick("half"));
  $("bet-double").addEventListener("click", () => quick("double"));
  $("bet-max").addEventListener("click", () => quick("max"));
  document.querySelectorAll(".auto-preset").forEach((b) => {
    b.addEventListener("click", () => {
      $("auto-input").value = b.getAttribute("data-v");
    });
  });
  $("sound-btn").addEventListener("click", () => {
    const on = !(audio.isMusicEnabled() || audio.isSfxEnabled());
    audio.setMusicEnabled(on);
    audio.setSfxEnabled(on);
    $("sound-btn").textContent = on ? T("sound") : T("muted");
    audio.click();
  });
  $("motion-btn").addEventListener("click", () => {
    reducedMotion = !reducedMotion;
    localStorage.setItem("reduced_motion", reducedMotion ? "1" : "0");
    if (plane) plane.reducedMotion = reducedMotion;
    $("motion-btn").classList.toggle("active", reducedMotion);
  });
  $("lang-btn").addEventListener("click", () => {
    setLang(getLang() === "en" ? "ar" : "en");
    applyLang();
    $("lang-btn").textContent = T("lang");
    applyPhase(sock?.phase);
  });
  $("logout-btn").addEventListener("click", async () => {
    if (hasLiveBet()) {
      msg(T("no_logout"), "var(--warning)");
      return;
    }
    await api.logout();
    sock?.close();
    location.href = "/";
  });
  $("admin-btn").addEventListener("click", (e) => {
    if (hasLiveBet()) {
      e.preventDefault();
      msg(T("finish_bet"), "var(--warning)");
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "Space" || e.code === "Enter") {
      if (!$("cashout-btn").disabled) {
        e.preventDefault();
        onCashout();
      } else if (!$("bet-btn").disabled) {
        e.preventDefault();
        onBet();
      }
    } else if (e.code === "KeyM") {
      $("sound-btn").click();
    }
  });
}

function hasLiveBet() {
  const live = sock?.phase === "BETTING" || sock?.phase === "FLYING";
  return myBet && !myBet.cashed_out && !myBet.cashedOut && live;
}

function quick(kind) {
  const cfg = sock?.config || {};
  const minB = cfg.minBetMilli || 5000;
  const maxB = cfg.maxBetMilli || 5000000;
  let cur = parseMilli($("bet-input").value);
  if (cur <= 0) cur = minB;
  let v = cur;
  if (kind === "min") v = minB;
  else if (kind === "half") v = Math.floor(cur * 0.5);
  else if (kind === "double") v = cur * 2;
  else if (kind === "max") v = Math.min(balTarget, maxB);
  v = Math.max(minB, Math.min(maxB, v));
  $("bet-input").value = (v / 1000).toFixed(2);
}

async function onBet() {
  await audio.unlock();
  const betMilli = parseMilli($("bet-input").value);
  if (betMilli <= 0) {
    msg(T("invalid_bet"), "var(--warning)");
    return;
  }
  let autoM = 0;
  const at = $("auto-input").value.trim().replace("x", "");
  if (at && !Number.isNaN(Number(at))) {
    autoM = Math.round(Math.max(1.01, Math.min(1000, Number(at))) * 1000);
  }
  try {
    const res = await sock.bet(betMilli, autoM);
    myBet = { betMilli, autoMultMilli: autoM, cashed_out: false };
    $("bet-btn").disabled = true;
    msg(Tf("bet_placed", fmt(betMilli)), "var(--success)");
    audio.bet();
    if (res.balanceMilli != null) setBalance(res.balanceMilli);
  } catch (e) {
    msg(e.msg || e.code || "Error", "var(--warning)");
  }
}

async function onCashout() {
  try {
    const res = await sock.cashout();
    // ack handler covers UI
    if (res.multMilli != null) {
      /* already handled */
    }
  } catch (e) {
    msg(e.msg || e.code || "Error", "var(--warning)");
  }
}

function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  // balance lerp
  if (Math.abs(balTarget - animBal) > 0.5) {
    animBal += (balTarget - animBal) * Math.min(1, dt * 7);
    $("balance").textContent = `${T("balance")}: ${fmt(Math.round(animBal))}`;
  }

  // local mult while flying
  if (sock && sock.phase === "FLYING" && !plane.crashed) {
    const m = sock.localMult();
    plane.setMult(m, false);
    audio.setMultiplier(m);
  }

  // countdown
  if (sock && (sock.phase === "BETTING" || sock.phase === "PREPARING")) {
    const end = sock.phase === "BETTING" ? sock.bettingEndsAt : sock.bettingEndsAt;
    if (end) {
      const left = Math.max(0, (end - sock.serverNow()) / 1000);
      const max = sock.phase === "BETTING" ? 6.3 : 2.5;
      plane.setCountdown(left / max, left);
      $("timer").textContent =
        sock.phase === "BETTING" ? Tf("closes_in", left) : Tf("next_round", left);
      audio.countdown(left);
    }
  }

  if (plane) plane.tick(dt);
  audio.tick(dt);
  requestAnimationFrame(loop);
}

init();
