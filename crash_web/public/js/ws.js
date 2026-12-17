/* WebSocket client — reconnect, sync, local mult, ack/err by id */

const GROWTH_RATE = 0.14;
const MAX_MULT_MILLI = 25000;

export class GameSocket {
  constructor() {
    this.ws = null;
    this.url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
    this.handlers = {};
    this._pending = new Map(); // id -> {resolve, reject, t}
    this._idSeq = 1;
    this._reconnectAttempt = 0;
    this._closed = false;
    this._syncTimer = null;
    this._clockOffset = 0; // serverNow - clientNow approx
    this._hello = null;
    this._phase = "STOPPED";
    this._flightStartAt = 0;
    this._bettingEndsAt = 0;
    this._resultEndsAt = 0;
    this._crashPointMilli = 0;
    this._roundId = 0;
    this._paused = false;
    this._myBet = null;
    this._history = [];
    this._config = {
      minBetMilli: 5000,
      maxBetMilli: 5000000,
      maxMultMilli: MAX_MULT_MILLI,
      growthRate: GROWTH_RATE,
    };
    this._me = null;
  }

  on(type, fn) {
    if (!this.handlers[type]) this.handlers[type] = [];
    this.handlers[type].push(fn);
  }

  off(type, fn) {
    if (!this.handlers[type]) return;
    this.handlers[type] = this.handlers[type].filter((f) => f !== fn);
  }

  _emit(type, data) {
    (this.handlers[type] || []).forEach((fn) => {
      try {
        fn(data);
      } catch (e) {
        console.error(e);
      }
    });
  }

  connect() {
    this._closed = false;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this._reconnectAttempt = 0;
      this._sendSync();
      this._syncTimer = setInterval(() => this._sendSync(), 30000);
      this._emit("open");
    };
    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this._handle(msg);
    };
    ws.onclose = (ev) => {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
      this._emit("close", { code: ev.code });
      if (!this._closed) this._scheduleReconnect();
    };
    ws.onerror = () => {
      /* close will fire */
    };
  }

  close() {
    this._closed = true;
    clearInterval(this._syncTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch (_) {}
    }
  }

  _scheduleReconnect() {
    const delay = Math.min(10000, 1000 * Math.pow(1.5, this._reconnectAttempt));
    this._reconnectAttempt++;
    setTimeout(() => {
      if (!this._closed) this.connect();
    }, delay);
  }

  _send(obj) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(obj));
    return true;
  }

  _nextId() {
    return "c" + this._idSeq++ + "_" + Date.now().toString(36);
  }

  _request(t, fields = {}) {
    const id = this._nextId();
    const msg = { t, id, ...fields };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject({ code: "TIMEOUT", msg: "Request timed out" });
      }, 8000);
      this._pending.set(id, {
        resolve: (d) => {
          clearTimeout(timer);
          resolve(d);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      if (!this._send(msg)) {
        this._pending.delete(id);
        clearTimeout(timer);
        reject({ code: "NOT_CONNECTED", msg: "Not connected" });
      }
    });
  }

  bet(amountMilli, autoMultMilli = 0) {
    return this._request("bet", { amountMilli, autoMultMilli });
  }

  cashout() {
    return this._request("cashout");
  }

  _sendSync() {
    this._send({ t: "sync", c: Date.now() });
  }

  _handle(msg) {
    const t = msg.t;
    if (t === "ack" || t === "err") {
      const p = this._pending.get(msg.id);
      if (p) {
        this._pending.delete(msg.id);
        if (t === "ack") p.resolve(msg);
        else p.reject(msg);
      }
      this._emit(t, msg);
      return;
    }
    if (t === "hello") {
      this._hello = msg;
      this._me = msg.me;
      this._config = msg.config || this._config;
      this._history = msg.history || [];
      this._paused = !!msg.paused;
      if (msg.round) this._applyRound(msg.round);
      if (msg.serverNow) this._clockOffset = msg.serverNow - Date.now();
      this._emit("hello", msg);
      return;
    }
    if (t === "phase") {
      this._applyRound(msg);
      this._emit("phase", msg);
      return;
    }
    if (t === "participants") {
      this._emit("participants", msg);
      return;
    }
    if (t === "cashed_out") {
      this._emit("cashed_out", msg);
      return;
    }
    if (t === "balance") {
      if (this._me) this._me.balanceMilli = msg.balanceMilli;
      this._emit("balance", msg);
      return;
    }
    if (t === "sync") {
      // msg.c client time, msg.s server time
      if (msg.s && msg.c) {
        const rtt = Date.now() - msg.c;
        this._clockOffset = msg.s + rtt / 2 - Date.now();
      }
      this._emit("sync", msg);
      return;
    }
    this._emit(t, msg);
  }

  _applyRound(r) {
    if (r.roundId != null) this._roundId = r.roundId;
    if (r.id != null) this._roundId = r.id;
    if (r.phase) this._phase = r.phase;
    if (r.bettingEndsAt != null) this._bettingEndsAt = r.bettingEndsAt;
    if (r.flightStartAt != null) this._flightStartAt = r.flightStartAt;
    if (r.resultEndsAt != null) this._resultEndsAt = r.resultEndsAt;
    if (r.crashPointMilli != null) this._crashPointMilli = r.crashPointMilli;
    if (r.myBet !== undefined) this._myBet = r.myBet;
    if (r.paused != null) this._paused = r.paused;
  }

  serverNow() {
    return Date.now() + this._clockOffset;
  }

  /** Local multiplier while FLYING (contract §5) */
  localMultMilli() {
    if (this._phase !== "FLYING" || !this._flightStartAt) return 1000;
    const t = Math.max(0, (this.serverNow() - this._flightStartAt) / 1000);
    const m = Math.floor(Math.exp(this._config.growthRate * t) * 1000);
    return Math.min(m, this._config.maxMultMilli);
  }

  localMult() {
    return this.localMultMilli() / 1000;
  }

  get phase() {
    return this._phase;
  }
  get me() {
    return this._me;
  }
  get config() {
    return this._config;
  }
  get history() {
    return this._history;
  }
  get myBet() {
    return this._myBet;
  }
  get paused() {
    return this._paused;
  }
  get roundId() {
    return this._roundId;
  }
  get crashPointMilli() {
    return this._crashPointMilli;
  }
  get bettingEndsAt() {
    return this._bettingEndsAt;
  }
  get flightStartAt() {
    return this._flightStartAt;
  }
  get resultEndsAt() {
    return this._resultEndsAt;
  }
}
