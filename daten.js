// Speichern auf dem Gerät (IndexedDB) und Online-Backup in ein privates GitHub-Repository.
'use strict';
const LEER = () => ({ version: 1, company: null, customers: [], services: [], invoices: [] });
const fertig = r => r && r.status !== 'entwurf';

// ---------- Passwort ----------
// Ein zufälliger Datenschlüssel (dk) verschlüsselt alles auf dem Gerät. Er selbst liegt nur eingepackt vor:
// einmal mit dem Passwort, einmal mit dem Wiederherstellungscode. Ohne eines von beiden sind die Daten nicht lesbar.
const RUNDEN = 600000;
const Schloss = {
  info: null, dk: null,
  async _schluessel(wort, salz) {
    const k = await crypto.subtle.importKey('raw', textBytes(wort), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: RUNDEN }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  async zu(bytes, dk = this.dk) { if (!dk || !bytes) return bytes; const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dk, bytes)) }; },
  async auf(v, dk = this.dk) { return v?.ct ? new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, dk, v.ct)) : v; },
  async zuJson(o, dk = this.dk) { return dk ? this.zu(textBytes(JSON.stringify(o)), dk) : o; },
  async aufJson(v) { return v?.ct ? JSON.parse(new TextDecoder().decode(await this.auf(v))) : v; },
  async _einpacken(roh, wort) { const salz = crypto.getRandomValues(new Uint8Array(16)); return { salz, ...await this.zu(roh, await this._schluessel(wort, salz)) }; },
  async _auspacken(p, wort) { try { return await this.auf(p, await this._schluessel(wort, p.salz)); } catch { return null; } }, // null = falsch
  _dk: roh => crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['encrypt', 'decrypt']),
  passwort: t => t.normalize('NFC').trim(),
  code: t => t.toUpperCase().replace(/[^A-Z0-9]/g, ''),
  neuerCode() { const z = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(20))].map(b => z[b % 32]).join('').replace(/(.{5})(?=.)/g, '$1-'); },

  async einschalten(pw, code) {
    const roh = crypto.getRandomValues(new Uint8Array(32));
    await Daten.umstellen({ id: crypto.randomUUID(), pw: await this._einpacken(roh, this.passwort(pw)), code: await this._einpacken(roh, this.code(code)) }, await this._dk(roh));
  },
  async entsperren(pw) {
    const roh = await this._auspacken(this.info.pw, this.passwort(pw)); if (!roh) return false;
    this.dk = await this._dk(roh); await Daten._oeffnen(); return true;
  },
  async neuesPasswort(alt, neu, mitCode) { // alt = bisheriges Passwort oder Wiederherstellungscode
    const roh = await this._auspacken(mitCode ? this.info.code : this.info.pw, mitCode ? this.code(alt) : this.passwort(alt)); if (!roh) return false;
    const info = { ...this.info, pw: await this._einpacken(roh, this.passwort(neu)) };
    await new Promise((ok, no) => { const t = Daten._db.transaction('kv', 'readwrite'); t.objectStore('kv').put(info, 'schloss'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
    this.info = info; if (Daten.gesperrt) { this.dk = await this._dk(roh); await Daten._oeffnen(); } return true;
  },
  async ausschalten(pw) { if (!await this._auspacken(this.info.pw, this.passwort(pw))) return false; await Daten.umstellen(null, null); return true; },
  geraetLeeren() { return new Promise((ok, no) => { const t = Daten._db.transaction(['kv', 'pdf'], 'readwrite'); t.objectStore('kv').clear(); t.objectStore('pdf').clear(); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); },
};

const Daten = {
  doc: LEER(),
  lokal: { github: null, letzterSync: null, offen: false, fernSha: null }, // bleibt nur auf diesem Gerät
  fluechtig: false, gesperrt: false, _db: null, _pdf: new Map(), _rev: 0, _kette: Promise.resolve(),

  async laden() {
    if (window.VORSCHAU) { this.doc = window.VORSCHAU; this.fluechtig = true; return; }
    try {
      this._db = await new Promise((ok, no) => {
        const q = indexedDB.open('rechnungen', 1);
        q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('pdf'); };
        q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
      });
      Schloss.info = await this._get('kv', 'schloss') || null;
      if (Schloss.info) this.gesperrt = true; else await this._oeffnen();
      navigator.storage?.persist?.();
    } catch (e) { console.error(e); this.fluechtig = true; }
  },
  _get(st, k) { return new Promise((ok, no) => { const q = this._db.transaction(st).objectStore(st).get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); },

  // Alle Schreibvorgänge laufen nacheinander. Änderungen aus einem zweiten Fenster werden zusammengeführt.
  _schreiben(pdfs = []) { return this._reihe(() => this._schreib(pdfs)); },
  _reihe(f) { const p = this._kette.then(f); this._kette = p.catch(() => {}); return p; },
  async _schreib(pdfs) {
    if (this.gesperrt) throw new Error('Das Programm ist gesperrt.');
    if (this.fluechtig) { pdfs.forEach(([id, b]) => this._pdf.set(id, b)); return; }
    const zuPdf = await Promise.all(pdfs.map(async ([id, b]) => [id, await Schloss.zu(b)]));
    for (;;) {
      const rev = await this._get('kv', 'rev') || 0;
      if (rev !== this._rev) {
        // In einem anderen Fenster wurde das Passwort ein- oder ausgeschaltet: neu laden statt falsch zu speichern
        if ((await this._get('kv', 'schloss'))?.id !== Schloss.info?.id) { location.reload(); await new Promise(() => {}); }
        this.doc = zusammen(this.doc, await Schloss.aufJson(await this._get('kv', 'daten')));
        this._rev = rev;
      }
      const daten = await Schloss.zuJson(this.doc), lokal = await Schloss.zuJson(this.lokal);
      if (await this._tausch(rev, t => { t.objectStore('kv').put(daten, 'daten'); t.objectStore('kv').put(lokal, 'lokal'); for (const [id, b] of zuPdf) t.objectStore('pdf').put(b, id); })) return;
    }
  },
  // Schreibt nur, wenn seit "rev" niemand anderes geschrieben hat
  _tausch(rev, f) {
    return new Promise((ok, no) => {
      const t = this._db.transaction(['kv', 'pdf'], 'readwrite'), kv = t.objectStore('kv'), q = kv.get('rev'); let gut = false;
      q.onsuccess = () => { if ((q.result || 0) !== rev) return; gut = true; kv.put(rev + 1, 'rev'); f(t); };
      t.oncomplete = () => { if (gut) this._rev = rev + 1; ok(gut); }; t.onerror = t.onabort = () => no(t.error || new Error('Speichern fehlgeschlagen'));
    });
  },
  async _oeffnen() { // Daten in den Speicher holen (nach dem Entsperren oder ohne Passwort)
    this._rev = await this._get('kv', 'rev') || 0;
    this.doc = await Schloss.aufJson(await this._get('kv', 'daten')) || LEER();
    Object.assign(this.lokal, await Schloss.aufJson(await this._get('kv', 'lokal')));
    this.gesperrt = false;
  },
  // Stellt alles auf dem Gerät auf verschlüsselt (info gesetzt) oder unverschlüsselt (info null) um, in einem Schritt
  umstellen(info, dk) {
    return this._reihe(async () => {
      for (;;) {
        const rev = await this._get('kv', 'rev') || 0;
        if (rev !== this._rev) { this.doc = zusammen(this.doc, await Schloss.aufJson(await this._get('kv', 'daten'))); this._rev = rev; }
        const alle = await new Promise((ok, no) => { const l = [], q = this._db.transaction('pdf').objectStore('pdf').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return ok(l); l.push([c.key, c.value]); c.continue(); }; q.onerror = () => no(q.error); });
        const neu = await Promise.all(alle.map(async ([id, v]) => [id, await Schloss.zu(await Schloss.auf(v), dk)]));
        const daten = await Schloss.zuJson(this.doc, dk), lokal = await Schloss.zuJson(this.lokal, dk);
        if (await this._tausch(rev, t => {
          const kv = t.objectStore('kv'); info ? kv.put(info, 'schloss') : kv.delete('schloss');
          kv.put(daten, 'daten'); kv.put(lokal, 'lokal'); for (const [id, v] of neu) t.objectStore('pdf').put(v, id);
        })) { Schloss.info = info; Schloss.dk = dk; return; }
      }
    });
  },
  async speichern(pdfs) { this.lokal.offen = true; await this._schreiben(pdfs); syncBald(); },

  setzen(liste, satz) { // Datensatz anlegen oder ersetzen
    satz.updatedAt = new Date().toISOString();
    const l = this.doc[liste], i = l.findIndex(x => x.id === satz.id);
    if (i < 0) l.push(satz); else l[i] = satz;
  },
  liste(n) { return this.doc[n].filter(x => !x.deleted); },

  async pdf(r) {
    const da = this.fluechtig ? this._pdf.get(r.id) : await Schloss.auf(await this._get('pdf', r.id));
    if (da) return da;
    if (r.pdfPath && this.lokal.github) { // neues Gerät: aus dem Backup holen
      const b = new Uint8Array(await (await gh('contents/' + pfad(r.pdfPath), { raw: true })).arrayBuffer());
      if (!this.fluechtig) await this._schreiben([[r.id, b]]);
      return b;
    }
    throw new Error('Die PDF-Datei liegt nicht auf diesem Gerät.');
  },
};

// Zwei Datenstände zusammenführen: je Datensatz gewinnt der neuere, eine fertige Rechnung schlägt immer den Entwurf.
function zusammen(a, b) {
  if (!b) return a;
  const neuer = (x, y) => (y.updatedAt || '') > (x.updatedAt || '') ? y : x;
  const out = LEER();
  out.company = !a.company ? b.company : !b.company ? a.company : neuer(a.company, b.company);
  for (const n of ['customers', 'services', 'invoices']) {
    const m = new Map(a[n].map(x => [x.id, x]));
    for (const y of b[n]) {
      const x = m.get(y.id);
      if (!x) m.set(y.id, y);
      else if (n === 'invoices' && fertig(x) !== fertig(y)) m.set(y.id, fertig(x) ? x : y);
      else {
        let z = neuer(x, y);
        if (n === 'invoices' && (x.pdfPath || y.pdfPath) && !z.pdfPath) z = { ...z, pdfPath: x.pdfPath || y.pdfPath };
        if (n === 'invoices' && (x.stornoBy || y.stornoBy) && !z.stornoBy) z = { ...z, stornoBy: x.stornoBy || y.stornoBy, status: 'storniert' };
        m.set(y.id, z);
      }
    }
    out[n] = [...m.values()];
  }
  return out;
}

// ---------- GitHub ----------
const pfad = p => p.split('/').map(encodeURIComponent).join('/');
const bytesB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
class GhFehler extends Error { constructor(st, t) { super(t); this.status = st; } }
async function gh(p, { raw, body } = {}) {
  const g = Daten.lokal.github; let a;
  try {
    a = await fetch(`https://api.github.com/repos/${encodeURIComponent(g.owner)}/${encodeURIComponent(g.repo)}${p ? '/' + p : ''}`, {
      method: body ? 'PUT' : 'GET', cache: 'no-store', body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(60000),
      headers: { Authorization: 'Bearer ' + g.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
    });
  } catch { throw new GhFehler(0, 'Keine Verbindung zum Internet.'); }
  if (a.ok) return a;
  throw new GhFehler(a.status, { 401: 'Der Zugangsschlüssel ist ungültig oder abgelaufen.', 403: 'Der Zugangsschlüssel darf hier nicht schreiben (oder GitHub bremst gerade).', 404: 'Das Repository wurde nicht gefunden oder der Schlüssel gilt nicht dafür.' }[a.status] || `GitHub meldet Fehler ${a.status}.`);
}
async function blobSha(b) {
  const k = textBytes(`blob ${b.length}\0`), x = new Uint8Array(k.length + b.length); x.set(k); x.set(b, k.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', x))].map(v => v.toString(16).padStart(2, '0')).join('');
}
const pdfName = r => `${r.number} ${r.customer.name.replace(/[^\p{L}\p{N} .&-]/gu, '').trim().slice(0, 60)}.pdf`;

async function pdfHochladen(r) {
  const b = await Schloss.auf(await Daten._get('pdf', r.id)); if (!b) return false;
  const basis = `Rechnungen/${r.date.slice(0, 4)}/${pdfName(r)}`;
  for (const p of [basis, basis.replace('.pdf', ` (${r.id.slice(0, 6)}).pdf`)]) {
    try { await gh('contents/' + pfad(p), { body: { message: 'Rechnung ' + r.number, content: bytesB64(b) } }); }
    catch (e) {
      if (e.status !== 422) throw e; // 422: Datei gibt es schon. Nur gelten lassen, wenn der Inhalt gleich ist.
      const da = await (await gh('contents/' + pfad(p))).json();
      if (da.sha !== await blobSha(b)) continue;
    }
    Daten.setzen('invoices', { ...Daten.doc.invoices.find(x => x.id === r.id), pdfPath: p }); return true;
  }
  throw new Error(`PDF ${r.number} konnte nicht gesichert werden.`);
}

const Sync = { laeuft: null, fehler: null, melden: () => {} };
function sync() {
  if (!Daten.lokal.github || Daten.fluechtig || Daten.gesperrt) return Promise.resolve();
  if (Sync.laeuft) return Sync.laeuft;
  Sync.laeuft = _sync().then(() => { Sync.fehler = null; }, e => { Sync.fehler = e.message; throw e; }).finally(() => { Sync.laeuft = null; Sync.melden(); });
  Sync.melden(); return Sync.laeuft;
}
async function _sync() {
  const l = Daten.lokal;
  const repo = await (await gh('')).json();
  if (repo.private !== true) throw new Error('Das Backup-Repository ist öffentlich! Es muss auf „Private“ stehen. Es wurde nichts hochgeladen.');
  let pdfFehler = null;
  for (let versuch = 0; ; versuch++) {
    let sha = null;
    try {
      const inhalt = await (await gh('contents/')).json();
      // Das Programm-Repository ist (oder wird) öffentlich, dort dürfen nie Kundendaten landen
      if (inhalt.some(x => x.name === 'app.js')) throw new Error('In diesem Repository liegt das Programm selbst. Das Backup braucht ein eigenes, privates Repository. Es wurde nichts hochgeladen.');
      sha = inhalt.find(x => x.name === 'daten.json')?.sha || null;
    } catch (e) { if (e.status !== 404) throw e; } // 404 = noch leer
    if (sha && sha !== l.fernSha) {
      const fern = JSON.parse(await (await gh('contents/daten.json', { raw: true })).text());
      const vorher = JSON.stringify(fern);
      Daten.doc = zusammen(Daten.doc, fern);
      if (JSON.stringify(zusammen(fern, Daten.doc)) !== vorher) l.offen = true;
      l.fernSha = sha; await Daten._schreiben();
    }
    if (!sha) l.offen = true;
    for (const r of Daten.doc.invoices.filter(r => fertig(r) && !r.pdfPath)) {
      try { if (await pdfHochladen(r)) l.offen = true; } catch (e) { pdfFehler = e; if (e.status === 0 || e.status === 401) throw e; }
    }
    if (!l.offen) break;
    l.offen = false; // Änderungen während des Hochladens setzen es wieder auf true
    try {
      const a = await (await gh('contents/daten.json', { body: { message: 'Datenstand ' + new Date().toLocaleString('de-DE'), content: bytesB64(textBytes(JSON.stringify(Daten.doc, null, 1))), ...(sha && { sha }) } })).json();
      l.fernSha = a.content.sha; break;
    } catch (e) { // 409/422: ein anderes Gerät war schneller, also neu holen und zusammenführen
      l.offen = true; if (![409, 422].includes(e.status) || versuch > 2) { await Daten._schreiben(); throw e; }
    }
  }
  if (pdfFehler) { await Daten._schreiben(); throw pdfFehler; }
  l.letzterSync = new Date().toISOString(); await Daten._schreiben();
}
let _syncT;
function syncBald(ms = 4000) { clearTimeout(_syncT); if (Daten.lokal.github) _syncT = setTimeout(() => sync().then(() => Daten.lokal.offen && syncBald(), () => {}), ms); }
addEventListener('online', () => syncBald(500));
