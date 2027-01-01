// Zusammen spielen: Das Gerät mit dem Raum (Spielleiter) hält Spiel und Punkte, alle anderen
// verbinden sich damit: direkt (WebRTC, vermittelt von PeerJS) oder über einen Vermittler (relais.js).
// Beide Wege werden gleichzeitig versucht, der schnellere gewinnt.
const PREFIX = "filmquiz-raum-";
const PEER = window.PEER_OPTIONS || {}; // nur für Tests überschrieben
const NACHFRIST = 900; // ms nach Ablauf, damit noch abgeschickte Antworten ankommen
const neuerCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const geladen = {};
const script = src => geladen[src] ||= new Promise((ok, no) => {
  const s = Object.assign(document.createElement("script"), { src, onload: ok, onerror: () => { s.remove(); delete geladen[src]; no(); } });
  document.head.append(s);
});
const el = id => document.getElementById(id);
async function wachBleiben() {
  try { if (document.visibilityState === "visible") await navigator.wakeLock?.request("screen"); } catch {}
}

function listHTML(list, buttons) {
  return list.map(p => {
    const inner = `<span>${esc(p.name)}${p.guess ? ` <small>„${esc(p.guess)}“</small>` : ""}</span><b>${p.da ? "<small>Antwort da</small> " : ""}${p.ok ? "✓ " : ""}${p.pts}</b>`;
    const cls = `player${p.on ? "" : " off"}${p.me ? " me" : ""}`;
    return buttons ? `<button class="${cls}" data-do="punkt" data-id="${esc(p.id)}" aria-pressed="${p.ok}">${inner}</button>`
      : `<div class="${cls}">${inner}</div>`;
  }).join("");
}
const WARTEN = "Abgeschickt. Warten auf die anderen …";
const answerForm = `<form id="guess"><input id="answer" aria-label="Deine Antwort" placeholder="Welcher Film?" maxlength="80"
  autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"><button class="main">OK</button></form>
  <p id="msg" class="soft" role="status"></p>`;

// ---------------------------------------------------------------- Spielleiter
const raum = {
  peer: null, status: "", conns: new Map(), deadline: 0, retry: 0,

  async open() {
    db.room = { code: neuerCode(), players: {}, lobby: true };
    save(); render(); this.connect(); this.relais();
  },
  close() {
    this.broadcast("zu");
    this.relaisZu?.(); this.relaisZu = null;
    const peer = this.peer;
    this.peer = null; this.conns.clear(); this.relaisOffen = false; db.room = null;
    setTimeout(() => peer?.destroy(), 500);
  },
  async relais() {
    this.relaisZu?.(); this.relaisZu = null;
    const code = db.room.code;
    try {
      const zu = await relaisHost(code, () => { if (db.room?.code === code) { this.relaisOffen = true; this.setStatus("Raum ist offen."); } }, (c, m) => this.data(c, m));
      if (db.room?.code === code) this.relaisZu = zu; else zu();
    } catch { setTimeout(() => { if (db.room?.code === code && !this.relaisZu) this.relais(); }, 5000); }
  },
  setStatus(t) {
    if (this.relaisOffen && db.room) t = "Raum ist offen."; // ein Weg reicht
    this.status = t; if (el("status")) el("status").textContent = t;
  },
  again() {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      if (!db.room) return;
      if (this.peer && !this.peer.destroyed && this.peer.disconnected && this.war) this.peer.reconnect();
      else if (!this.peer?.open) { this.peer?.destroy(); this.connect(); }
    }, 3000);
  },
  async connect() {
    this.setStatus("Raum wird geöffnet …");
    wachBleiben();
    try { await script("lib/peerjs.min.js"); } catch { this.setStatus("Keine Internetverbindung."); return this.again(); }
    if (!db.room) return;
    const peer = this.peer = new Peer(PREFIX + db.room.code, PEER);
    this.war = false;
    peer.on("open", () => { this.war = true; this.setStatus("Raum ist offen."); });
    peer.on("connection", c => {
      c.on("data", m => this.data(c, m));
      c.on("close", () => this.gone(c));
      c.on("error", () => this.gone(c));
    });
    peer.on("disconnected", () => { if (this.peer === peer) this.again(); });
    peer.on("error", e => {
      if (this.peer !== peer) return;
      if (e.type !== "peer-unavailable" && e.type !== "webrtc") { this.setStatus("Verbindung wird neu versucht …"); this.again(); }
    });
  },
  gone(c) {
    if (c.pid && this.conns.get(c.pid) === c) { this.conns.delete(c.pid); this.update(); this.alleDa(); }
  },
  data(c, m) {
    if (!db.room || !m || typeof m !== "object") return;
    c.live = Date.now();
    if (m.t === "ping") {
      if (!c.pid) return c.send({ t: "wer" }); // Spielleiter hat neu geladen: Mitspieler meldet sich neu an
      if (!this.conns.has(c.pid) && db.room.players[c.pid]) { this.conns.set(c.pid, c); this.update(); }
      c.send({ t: "pong" });
      if (m.key !== this.key()) this.broadcast(); // Mitspieler hat etwas verpasst
    }
    else if (m.t === "join") this.join(c, m);
    else if (m.t === "guess" && c.pid) this.guess(c.pid, m.text, m.pos);
  },
  join(c, m) {
    const players = db.room.players, id = String(m.id).slice(0, 40);
    let name = String(m.name ?? "").trim().slice(0, 20) || "Gast";
    if (!/^[a-z0-9]{8,}$/.test(id)) return;
    if (!players[id]) {
      const same = Object.keys(players).find(k => players[k].name.toLowerCase() === name.toLowerCase());
      if (same && same !== "host" && !this.conns.has(same)) { players[id] = players[same]; delete players[same]; } // Rückkehrer behält seine Punkte
      else {
        if (Object.keys(players).length >= 30) return;
        const names = Object.values(players).map(p => p.name.toLowerCase()), base = name;
        for (let n = 2; names.includes(name.toLowerCase()); n++) name = `${base} ${n}`;
        players[id] = { name, won: {}, guess: "" };
      }
    }
    const before = this.conns.get(id);
    c.pid = id; this.conns.set(id, c);
    if (before && before !== c) before.close();
    save(); this.update();
  },
  frage() { const g = db.game; return !!g && !db.room.lobby && g.pos < g.films.length && !g.shown; },
  guess(id, text, pos) {
    const g = db.game, p = db.room.players[id];
    text = String(text ?? "").trim().slice(0, 80);
    if (!p || !text || !this.frage() || pos !== g.pos || p.guess) return; // eine Antwort pro Film
    p.guess = text;
    if (richtig(text, g.films[pos][0])) p.won[pos] = 1; else delete p.won[pos];
    save();
    if (id === "host") this.hostFertig();
    this.update(); this.alleDa();
  },
  // Sobald alle Verbundenen geantwortet haben, wird aufgelöst.
  alleDa() {
    if (!db.room || !this.frage()) return;
    const da = Object.keys(db.room.players).filter(k => k === "host" || this.conns.has(k));
    if (da.length && da.every(k => db.room.players[k].guess)) autoShow();
  },
  hostFertig() {
    el("guess").classList.add("done");
    el("msg").textContent = WARTEN;
    el("answer").blur();
  },
  list(me) {
    const g = db.game, frage = this.frage(), zeigen = !db.room.lobby && !!g && !frage;
    // Während der Frage nur zeigen, wer geantwortet hat, nicht ob es stimmt.
    const l = Object.entries(db.room.players).map(([id, p]) => ({ id, name: p.name,
      pts: Object.keys(p.won).filter(i => !frage || +i !== g.pos).length, da: frage && !!p.guess,
      ok: zeigen && !!p.won[g.pos], guess: zeigen ? p.guess : "", on: id === "host" || this.conns.has(id), me: id === me }));
    return this.frage() ? l : l.sort((a, b) => b.pts - a.pts);
  },
  // Spielerliste hier und auf allen Handys auffrischen, ohne die eigene Eingabe zu stören
  update() {
    if (!db.room) return;
    if (el("list")) el("list").innerHTML = listHTML(this.list("host"), !!db.game?.shown && !db.room.lobby);
    this.broadcast();
  },
  phase() {
    const g = db.game;
    return db.room.lobby || !g ? "lobby" : g.pos >= g.films.length ? "ende" : g.shown ? "antwort" : "frage";
  },
  key() { const p = this.phase(); return p + (p === "frage" || p === "antwort" ? db.game.pos : "") + (p === "frage" && db.game.pause ? "p" : ""); },
  broadcast(phase = this.phase()) {
    const g = db.game;
    const m = { t: "state", phase };
    if (phase === "frage" || phase === "antwort") {
      Object.assign(m, { pos: g.pos, total: g.films.length, text: g.films[g.pos][1] });
      if (phase === "antwort") m.title = g.films[g.pos][0]; else { m.left = g.pause || this.deadline - Date.now(); m.pause = !!g.pause; }
    }
    for (const [id, c] of this.conns) if (c.open) c.send({ ...m, list: this.list(id).map(({ id, ...p }) => p) });
  },
  neueFrage() { for (const p of Object.values(db.room.players)) { p.guess = ""; delete p.won[db.game.pos]; } },
  punkt(id) {
    const p = db.room.players[id], pos = db.game.pos;
    if (p?.won[pos]) delete p.won[pos]; else if (p) p.won[pos] = 1;
  },
  hostName(name) {
    const P = db.room.players;
    name = name.trim().slice(0, 20);
    if (!name) delete P.host; else if (P.host) P.host.name = name; else P.host = { name, won: {}, guess: "" };
  }
};
setInterval(() => { for (const c of raum.conns.values()) if (Date.now() - c.live > 12000) { raum.gone(c); c.close(); } }, 3000);

const adresse = () => location.href.split(/[?#]/)[0];
function viewLobby() {
  const r = db.room;
  return `<div class="bar"><span class="soft">Raum <b>${r.code}</b></span><button data-do="zu">Raum schließen</button></div>
    <div class="stage lobby"><div id="qr"></div>
      <p>Code scannen oder öffnen:<br><b class="link">${esc(adresse().replace(/^https?:\/\//, ""))}#${r.code}</b></p>
      <p id="status" class="soft" role="status">${esc(raum.status)}</p>
      <form id="lobby"><label for="hostname">Dein Name (leer lassen, wenn du nur leitest)</label>
        <input id="hostname" maxlength="20" autocomplete="off" value="${esc(r.players.host?.name || "")}"></form>
      <div id="list">${listHTML(raum.list("host"))}</div></div>
    <div class="bar"><span></span><button class="main" id="go" data-do="los">${db.game ? "Weiterspielen" : "Los geht’s"}</button></div>`;
}
function malQR() {
  script("lib/qrcode.js").then(() => {
    if (!el("qr") || !db.room) return;
    const q = qrcode(0, "M");
    q.addData(adresse() + "#" + db.room.code); q.make();
    el("qr").innerHTML = q.createSvgTag({ cellSize: 5, margin: 15, scalable: true });
  }).catch(() => {});
}

// ---------------------------------------------------------------- Mitspieler
const gast = {
  aktiv: false, code: "", name: "", peer: null, conn: null, wege: [], versuch: 0, live: 0, key: "", end: 0, state: null, fertig: false,

  start(code) {
    this.aktiv = true; this.code = code;
    try { this.name = localStorage.getItem("filmquiz-name") || ""; } catch {}
    let id;
    try { id = sessionStorage.getItem("filmquiz-id"); } catch {}
    this.id = id || Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, "0")).join("");
    try { sessionStorage.setItem("filmquiz-id", this.id); } catch {}
    if (id && this.name && this.code) return this.los(); // Seite neu geladen: direkt wieder rein
    app.innerHTML = `<div class="stage"><h1>Filmquiz</h1><form id="join">
      ${code ? `<p class="soft">Raum ${esc(code)}</p>` : `<label for="code">Raum-Code</label>
        <input id="code" maxlength="6" required autocomplete="off" autocapitalize="characters" spellcheck="false">`}
      <label for="name">Dein Name</label><input id="name" maxlength="20" required autocomplete="off" value="${esc(this.name)}">
      <button class="main">Beitreten</button></form></div>`;
  },
  los() {
    app.innerHTML = `<div class="gast"><div class="bar"><span class="soft" id="wo">Raum ${esc(this.code)}</span><span id="time" class="time"></span></div>
      <div id="stage" aria-live="polite"><p class="soft">Verbinde …</p></div><div id="eingabe" hidden>${answerForm}</div><div id="list"></div></div>`;
    wachBleiben(); this.connect();
    setInterval(() => this.tick(), 200);
    setInterval(() => {
      if (this.vorbei) return;
      const still = Date.now() - this.live;
      if (this.conn) {
        if (still > 10000) this.connect(); else this.conn.send({ t: "ping", key: this.key + (this.state?.pause ? "p" : "") });
      } else {
        if (still > 8000) this.hinweis(`Raum ${this.code} nicht erreichbar. Neuer Versuch …`);
        if (still > 25000) this.connect();
      }
    }, 3000);
  },
  hinweis(t) { el("wo").textContent = t; },
  async connect() {
    const n = ++this.versuch;
    this.live = Date.now();
    this.schliessen();
    if (this.state) this.hinweis("Verbinde neu …");
    // Der erste Weg, der steht, wird benutzt. Alle anderen werden geschlossen.
    const offen = c => {
      if (n !== this.versuch || this.conn) return c.close();
      this.conn = c; this.live = Date.now();
      this.wege.forEach(w => { if (w !== c) w.close(); });
      this.wege = [c];
      this.join();
    };
    const data = (c, m) => { if (c === this.conn) { this.live = Date.now(); this.data(m); } };
    relaisGast(this.code, offen, data).then(l => l.forEach(c => {
      if (n !== this.versuch || (this.conn && this.conn !== c)) c.close(); else if (c !== this.conn) this.wege.push(c);
    })).catch(() => {});
    try { await script("lib/peerjs.min.js"); } catch { return; }
    if (n !== this.versuch || this.conn) return;
    const peer = new Peer(undefined, PEER), weg = { close: () => peer.destroy(), send: m => { if (dc?.open) dc.send(m); } };
    let dc;
    this.wege.push(weg);
    peer.on("open", () => {
      dc = peer.connect(PREFIX + this.code, { reliable: true, serialization: "json" });
      dc.on("open", () => offen(weg));
      dc.on("data", m => data(weg, m));
      dc.on("close", () => { if (this.conn === weg && !this.vorbei) this.connect(); });
    });
    peer.on("error", () => {}); // der andere Weg läuft weiter, sonst greift der nächste Versuch
  },
  schliessen() { this.wege.forEach(w => w.close()); this.wege = []; this.conn = null; },
  join() { this.conn.send({ t: "join", id: this.id, name: this.name }); },
  data(m) {
    if (m.t === "wer") this.join();
    if (m.t !== "state") return;
    this.state = m;
    if (m.phase === "frage") this.end = Date.now() + m.left;
    const ich = m.list.find(p => p.me), key = m.phase + (m.pos ?? "");
    this.hinweis(m.total ? `Film ${m.pos + 1} von ${m.total}` : `Raum ${this.code}`);
    el("list").innerHTML = listHTML(m.list);
    if (key !== this.key) {
      this.key = key;
      const spiel = m.phase === "frage" || m.phase === "antwort";
      el("eingabe").hidden = !spiel;
      if (m.phase === "frage") {
        this.fertig = false;
        el("answer").value = ""; el("msg").textContent = "";
        el("guess").classList.remove("done");
      }
      el("stage").innerHTML = m.phase === "lobby" ? `<p class="text">Du bist dabei, ${esc(ich?.name || this.name)}!</p><p class="soft">Gleich geht’s los.</p>`
        : m.phase === "ende" ? `<p class="text">Geschafft!</p>`
        : m.phase === "zu" ? `<p class="text">Der Raum wurde geschlossen.</p><p class="soft">Danke fürs Mitspielen!</p>`
        : `<p class="text">${esc(m.text)}</p>${m.title ? `<p class="film">${esc(m.title)}</p>` : ""}`;
    }
    if (m.phase === "frage" && ich?.da && !this.fertig) {
      this.fertig = true;
      el("guess").classList.add("done"); el("msg").textContent = WARTEN;
    }
    if (m.phase === "antwort") {
      el("guess").classList.add("done");
      el("msg").textContent = ich?.ok ? "Punkt für dich!" : "Diesmal kein Punkt.";
    }
    if (m.phase === "zu") { this.vorbei = true; this.schliessen(); }
  },
  tick() {
    const f = this.state?.phase === "frage", pause = f && this.state.pause;
    const ms = pause ? this.state.left : this.end - Date.now(), left = Math.max(0, Math.ceil(ms / 1000));
    el("time").textContent = f ? zeit(Math.max(0, ms), pause) : "";
    el("time").classList.toggle("low", left <= 5);
    if (f && !left) this.send(); // angefangene Antwort beim Ablauf mitnehmen
  },
  send() {
    const text = el("answer").value.trim();
    if (!text || this.fertig || this.state?.phase !== "frage" || !this.conn) return;
    this.conn.send({ t: "guess", pos: this.state.pos, text });
  }
};

function hostSend() { raum.guess("host", el("answer")?.value, db.game?.pos); }

document.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "lobby") el("go").click();
  if (e.target.id === "guess") gast.aktiv ? gast.send() : hostSend();
  if (e.target.id === "join") {
    gast.name = el("name").value.trim();
    if (el("code")) gast.code = el("code").value.trim().toUpperCase();
    if (!gast.name || !gast.code) return;
    try { localStorage.setItem("filmquiz-name", gast.name); } catch {}
    history.replaceState(null, "", "#" + gast.code);
    gast.los();
  }
});
// Bei offener Handytastatur bleibt nur ein kleiner Bereich sichtbar. Die Seite wird genau darauf eingepasst,
// damit Beschreibung und Textfeld zusammen zu sehen sind.
function einpassen() {
  const v = window.visualViewport, eng = !!v && v.scale < 1.05 && v.height < 480 && document.activeElement?.id === "answer";
  document.body.classList.toggle("eng", eng);
  app.style.height = eng ? v.height + "px" : "";
  app.style.top = eng ? v.offsetTop + "px" : "";
}
for (const e of ["resize", "scroll"]) window.visualViewport?.addEventListener(e, einpassen);
for (const e of ["focusin", "focusout"]) document.addEventListener(e, () => setTimeout(einpassen));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !(gast.aktiv ? gast.versuch : db.room)) return;
  wachBleiben();
  if (gast.aktiv && !gast.vorbei && (!gast.conn || Date.now() - gast.live > 5000)) gast.connect();
});
// Tippen auf OK lässt die Handytastatur offen.
document.addEventListener("pointerdown", e => { if (e.target.closest("#guess button")) e.preventDefault(); });
addEventListener("hashchange", () => location.reload());
