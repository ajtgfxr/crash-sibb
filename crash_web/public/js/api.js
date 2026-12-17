/* REST client — same-origin, cookie session */

async function req(method, path, body) {
  const opts = {
    method,
    credentials: "same-origin",
    headers: {},
  };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  let data;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, code: "BAD_RESPONSE", msg: "Invalid response" };
  }
  return data;
}

export const api = {
  register: (username, password, turnstileToken) =>
    req("POST", "/api/auth/register", { username, password, turnstileToken }),
  login: (username, password, turnstileToken) =>
    req("POST", "/api/auth/login", { username, password, turnstileToken }),
  logout: () => req("POST", "/api/auth/logout"),
  changePassword: (oldPassword, newPassword) =>
    req("POST", "/api/auth/change-password", { oldPassword, newPassword }),
  me: () => req("GET", "/api/me"),
  roundsRecent: (limit = 12) => req("GET", `/api/rounds/recent?limit=${limit}`),
  myBets: (limit = 50) => req("GET", `/api/my/bets?limit=${limit}`),

  // admin
  overview: () => req("GET", "/api/admin/overview"),
  players: (q = "") => req("GET", `/api/admin/players?q=${encodeURIComponent(q)}`),
  createPlayer: (username, password) =>
    req("POST", "/api/admin/players", { username, password }),
  adjust: (id, deltaMilli, reason = "") =>
    req("POST", `/api/admin/players/${id}/adjust`, { deltaMilli, reason }),
  setActive: (id, active) =>
    req("POST", `/api/admin/players/${id}/active`, { active }),
  pause: (paused) => req("POST", "/api/admin/game/pause", { paused }),
  repair: (reason = "manual") =>
    req("POST", "/api/admin/integrity/repair", { reason }),
  logsRounds: (limit = 60) =>
    req("GET", `/api/admin/logs/rounds?limit=${limit}`),
  logsAudit: (limit = 60) =>
    req("GET", `/api/admin/logs/audit?limit=${limit}`),
  backup: () => req("POST", "/api/admin/backup"),
};
