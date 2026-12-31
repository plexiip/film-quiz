// Zweiter Verbindungsweg über öffentliche MQTT-Vermittler. Er funktioniert auch dort, wo sich Geräte
// nicht direkt erreichen. Alle Nachrichten sind mit einem Schlüssel aus dem Raum-Code verschlüsselt.
const RELAIS = window.RELAIS_URLS || ["wss://public:public@public.cloud.shiftr.io:443", "wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];

async function kanal(code) {
  const hash = async t => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  const topic = "filmquiz/" + [...(await hash("raum:" + code)).slice(0, 12)].map(b => b.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", await hash("schluessel:" + code), "AES-GCM", false, ["encrypt", "decrypt"]);
  return {
    topic,
    async zu(m) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(m))));
      const out = new Uint8Array(12 + data.length);
      out.set(iv); out.set(data, 12);
      return out;
    },
    async auf(bytes) {
      bytes = new Uint8Array(bytes);
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12))));
    }
  };
}
// Ver- und Entschlüsseln läuft asynchron. Die Kette hält die Reihenfolge der Nachrichten ein.
function kette() {
  let last = Promise.resolve();
  return job => (last = last.then(job).catch(() => {}));
}
const mqttOptionen = () => ({ clientId: "fq" + Math.random().toString(36).slice(2, 14), keepalive: 20, reconnectPeriod: 3000, connectTimeout: 8000, queueQoSZero: false });

// Spielleiter: nimmt Mitspieler über alle Vermittler an. Liefert eine Funktion zum Schließen.
async function relaisHost(code, onOpen, onData) {
  await script("lib/mqtt.min.js");
  const k = await kanal(code);
  const clients = RELAIS.map(url => {
    const client = mqtt.connect(url, mqttOptionen()), conns = new Map(), rein = kette(), raus = kette();
    client.on("connect", () => client.subscribe(k.topic + "/h/+", err => { if (!err) onOpen(); }));
    client.on("error", () => {});
    client.on("message", (topic, bytes) => rein(async () => {
      const cid = topic.split("/").pop(), m = await k.auf(bytes);
      if (!conns.has(cid)) {
        if (conns.size > 200) return;
        conns.set(cid, { open: true, close() { conns.delete(cid); },
          send: m => raus(async () => { client.publish(`${k.topic}/c/${cid}`, await k.zu(m)); }) });
      }
      const c = conns.get(cid);
      if (m.t === "hi") c.send({ t: "da" }); else onData(c, m);
    }));
    return { client, raus };
  });
  return () => clients.forEach(({ client, raus }) => raus(() => client.end()));
}

// Mitspieler: fragt bei allen Vermittlern nach dem Raum. onOpen bekommt die erste Verbindung, die antwortet.
async function relaisGast(code, onOpen, onData) {
  await script("lib/mqtt.min.js");
  const k = await kanal(code), cid = Math.random().toString(36).slice(2, 14);
  const clients = RELAIS.map(url => {
    const client = mqtt.connect(url, mqttOptionen()), rein = kette(), raus = kette();
    const conn = { open: false, send: m => raus(async () => { client.publish(`${k.topic}/h/${cid}`, await k.zu(m)); }),
      close() { conn.open = false; clearInterval(suche); raus(() => client.end()); } };
    const hi = () => { if (client.connected && !conn.open) conn.send({ t: "hi" }); };
    const suche = setInterval(hi, 2000);
    client.on("connect", () => client.subscribe(`${k.topic}/c/${cid}`, hi));
    client.on("error", () => {});
    client.on("message", (_, bytes) => rein(async () => {
      const m = await k.auf(bytes);
      if (m.t !== "da") onData(conn, m);
      else if (!conn.open) { conn.open = true; clearInterval(suche); onOpen(conn); }
    }));
    return conn;
  });
  return clients;
}
