// Speichern auf dem Gerät (IndexedDB), Anmeldung und Online-Speicher über Firebase (Konten + Firestore).
// Es wird keine fremde Bibliothek geladen, alles läuft über die offenen Schnittstellen von Firebase.
'use strict';
const LEER = () => ({ version: 1, company: null, customers: [], services: [], invoices: [], receipts: [] });
const fertig = r => r && r.status !== 'entwurf';
// Eine fertige Rechnung ändert sich nie wieder. Nur diese Angaben dürfen danach noch wechseln (bezahlt, storniert).
const WANDELBAR = ['status', 'paidAt', 'stornoBy', 'updatedAt'];
const festVon = r => JSON.stringify(Object.fromEntries(Object.keys(r).sort().filter(k => !WANDELBAR.includes(k)).map(k => [k, r[k]])));
const mitFest = (fest, lose) => { const o = {}; for (const k in fest) if (!WANDELBAR.includes(k)) o[k] = fest[k]; for (const k of WANDELBAR) if (lose[k] !== undefined) o[k] = lose[k]; if (!fertig(o) || !o.status) o.status = 'offen'; return o; };
const CFG = window.FIREBASE || {};
const eingerichtet = () => !!(CFG.apiKey && CFG.projectId);
const neuLokal = (konto, kontoName) => ({ konto: konto || null, kontoName: kontoName || '', cursor: null, schmutzig: {}, pdfOffen: [], belegOffen: [], belegWeg: [], letzterSync: null, fest: {}, festV: 1 });
const ART = { c: 'customers', s: 'services', i: 'invoices', r: 'receipts' };
const TEIL = 900000; // ein Dokument im Online-Speicher fasst knapp 1 MB, größere Belege werden in Teile zerlegt
const bytesB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };

// ---------- Netz ----------
const FEHLERTEXT = {
  EMAIL_NOT_FOUND: 'E-Mail oder Passwort stimmt nicht.', INVALID_PASSWORD: 'E-Mail oder Passwort stimmt nicht.', INVALID_LOGIN_CREDENTIALS: 'E-Mail oder Passwort stimmt nicht.',
  MISSING_PASSWORD: 'Bitte das Passwort eintragen.', INVALID_EMAIL: 'Die E-Mail-Adresse sieht nicht richtig aus.', MISSING_EMAIL: 'Bitte die E-Mail-Adresse eintragen.',
  USER_DISABLED: 'Dieses Konto ist gesperrt.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Zu viele Versuche. Bitte später noch einmal probieren.',
  EMAIL_EXISTS: 'Für diese E-Mail-Adresse gibt es schon ein Konto.', WEAK_PASSWORD: 'Das Passwort braucht mindestens 6 Zeichen.',
  OPERATION_NOT_ALLOWED: 'In Firebase ist die Anmeldung mit E-Mail und Passwort nicht eingeschaltet.', ADMIN_ONLY_OPERATION: 'In Firebase ist das Anlegen neuer Konten ausgeschaltet.',
  KEIN_SCHLUESSEL: 'Für dieses Konto kann das Passwort gerade nicht direkt gesetzt werden. Das geht erst, nachdem sich der Benutzer einmal mit der aktuellen Fassung angemeldet hat. Bis dahin hilft die E-Mail für ein neues Passwort.',
  PERMISSION_DENIED: 'Kein Zugriff. Das Konto ist gesperrt oder noch nicht freigeschaltet.', RESOURCE_EXHAUSTED: 'Das kostenlose Tageskontingent ist aufgebraucht. Morgen geht es wieder.',
};
class NetzFehler extends Error { constructor(status, code, text) { super(text); this.status = status; this.code = code; } }
async function netz(url, body, token, form) {
  let a;
  try {
    a = await fetch(url, { method: body ? 'POST' : 'GET', cache: 'no-store', body: form ? new URLSearchParams(body) : body && JSON.stringify(body), signal: AbortSignal.timeout?.(60000),
      headers: { ...(body && !form && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) } });
  } catch { throw new NetzFehler(0, 'OFFLINE', 'Keine Verbindung zum Internet.'); }
  let j = null; try { j = await a.json(); } catch { /* leer */ }
  const f = (Array.isArray(j) ? j.find(x => x.error) : j)?.error;
  if (a.ok && !f) return j;
  const code = f?.status && f.status !== 'INVALID_ARGUMENT' ? f.status : String(f?.message || '').split(/[ :]/)[0];
  throw new NetzFehler(a.status, code, FEHLERTEXT[code] || `Der Online-Dienst meldet einen Fehler (${f?.message || a.status}).`);
}
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:';
const FS = () => `https://firestore.googleapis.com/v1/projects/${CFG.projectId}/databases/(default)/documents`;
const fsName = p => `projects/${CFG.projectId}/databases/(default)/documents/${p}`;
const fs = async (p, body) => netz(FS() + p, body, await Konto.token());
const schreibe = writes => fs(':commit', { writes });

// ---------- Anmeldung ----------
const Konto = {
  _neu: null,
  // Bei Firebase liegt nie das getippte Passwort, sondern ein daraus errechneter Schlüssel. Den kann der Benutzer für den Admin
  // hinterlegen, damit der ein neues Passwort setzen kann, ohne dass irgendwo ein lesbares Passwort steht.
  async schluessel(email, pw) {
    const t = new TextEncoder(), roh = await crypto.subtle.importKey('raw', t.encode(pw), 'PBKDF2', false, ['deriveBits']);
    return 'k1.' + bytesB64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: t.encode('rechnungen|' + email.trim().toLowerCase()), iterations: 100000 }, roh, 256)));
  },
  async _an(email, pw) {
    const a = await netz(`${AUTH}signInWithPassword?key=${CFG.apiKey}`, { email: email.trim(), password: pw, returnSecureToken: true });
    return { uid: a.localId, email: a.email, token: a.idToken, refresh: a.refreshToken, bis: Date.now() + a.expiresIn * 1000 };
  },
  async _setzen(token, k) { // geht nur kurz nach einer Anmeldung
    const a = await netz(`${AUTH}update?key=${CFG.apiKey}`, { idToken: token, password: k, returnSecureToken: true });
    return { token: a.idToken, refresh: a.refreshToken, bis: Date.now() + a.expiresIn * 1000 };
  },
  async pruefen(email, pw) { // gibt eine frische Sitzung zurück, speichert aber nichts
    const k = await this.schluessel(email, pw); let s;
    try { s = await this._an(email, k); }
    catch (e) { // Passwort stammt noch aus der Zeit vor dem Schlüssel oder aus einer Passwort-E-Mail: einmal umstellen
      if (e.code !== 'INVALID_LOGIN_CREDENTIALS' && e.code !== 'INVALID_PASSWORD') throw e;
      s = await this._an(email, pw);
      try { Object.assign(s, await this._setzen(s.token, k)); } catch { /* dann beim nächsten Mal */ }
    }
    return { s, k };
  },
  async freigeben() { // Schlüssel für den Admin hinterlegen und die Pflicht zum neuen Passwort abhaken
    const s = Daten.sitzung; if (!s || s.admin || !(s.offen || s.pwErledigt)) return;
    const w = [];
    if (s.offen) w.push({ update: { name: fsName('schluessel/' + s.uid), fields: { k: { stringValue: s.offen } } } });
    if (s.pwErledigt) w.push({ update: { name: fsName('nutzer/' + s.uid), fields: { pwNeu: { booleanValue: false } } }, updateMask: { fieldPaths: ['pwNeu'] }, currentDocument: { exists: true } });
    await schreibe(w);
    if (s.pwErledigt) s.pwNeu = false;
    delete s.offen; delete s.pwErledigt; await Daten._sitzungSpeichern();
  },
  token() { // gültiges Zugangs-Token, wird bei Bedarf still erneuert
    const s = Daten.sitzung;
    if (!s || s.abgelaufen) return Promise.reject(new NetzFehler(401, 'ABGELAUFEN', 'Bitte neu anmelden.'));
    if (s.bis - 60000 > Date.now()) return Promise.resolve(s.token);
    return this._neu ||= (async () => {
      try {
        const a = await netz(`https://securetoken.googleapis.com/v1/token?key=${CFG.apiKey}`, { grant_type: 'refresh_token', refresh_token: s.refresh }, null, true);
        Object.assign(s, { token: a.id_token, refresh: a.refresh_token, bis: Date.now() + a.expires_in * 1000 });
        await Daten._sitzungSpeichern(); return s.token;
      } catch (e) {
        if (e.status !== 400 && e.status !== 403) throw e;
        s.abgelaufen = true; await Daten._sitzungSpeichern(); Sync.abgemeldet();
        throw new NetzFehler(401, 'ABGELAUFEN', 'Bitte neu anmelden.');
      }
    })().finally(() => { this._neu = null; });
  },
  // Hat der Admin inzwischen einen Schlüssel für das automatische Lesen von Belegen hinterlegt oder entfernt?
  async kiHolen() {
    const s = Daten.sitzung; if (!s || s.admin || s.abgelaufen || Daten.fluechtig) return;
    const ki = (await fs('/nutzer/' + s.uid)).fields?.ki?.stringValue || '';
    if (Daten.sitzung === s && ki !== (s.ki || '')) { s.ki = ki; await Daten._sitzungSpeichern(); }
  },
  passwortMail: email => netz(`${AUTH}sendOobCode?key=${CFG.apiKey}`, { requestType: 'PASSWORD_RESET', email: email.trim() }),
  async passwortAendern(alt, neu) {
    const d = Daten.sitzung;
    if (alt === neu) throw new Error('Das neue Passwort muss ein anderes sein als das bisherige.');
    const { s } = await this.pruefen(d.email, alt), k = await this.schluessel(d.email, neu);
    Object.assign(d, await this._setzen(s.token, k));
    if (!d.admin) { d.offen = k; if (d.pwNeu) d.pwErledigt = true; }
    await Daten._sitzungSpeichern();
    try { await this.freigeben(); } catch (e) { if (d.pwNeu) throw e; } // sonst holt der nächste Abgleich das nach
  },
};

// ---------- Benutzerverwaltung (nur für den Admin, die Regeln in Firebase setzen das durch) ----------
const Verwaltung = {
  async liste() {
    const a = await fs('/nutzer?pageSize=300');
    return (a.documents || []).map(d => ({ uid: d.name.split('/').pop(), email: d.fields?.email?.stringValue || '', name: d.fields?.name?.stringValue || '', aktiv: d.fields?.aktiv?.booleanValue === true, pwNeu: d.fields?.pwNeu?.booleanValue === true, ki: d.fields?.ki?.stringValue || '' }));
  },
  _doc: n => ({ update: { name: fsName('nutzer/' + n.uid), fields: { email: { stringValue: n.email }, name: { stringValue: n.name }, aktiv: { booleanValue: !!n.aktiv }, pwNeu: { booleanValue: !!n.pwNeu }, ...(n.ki && { ki: { stringValue: n.ki } }) } } }),
  _schluessel: (uid, k, k2) => ({ update: { name: fsName('schluessel/' + uid), fields: { k: { stringValue: k }, ...(k2 && { k2: { stringValue: k2 } }) } } }),
  setzen(n) { return schreibe([this._doc(n)]); },
  async anlegen(name, email, pw) { // der Benutzer muss das Startpasswort bei der ersten Anmeldung ersetzen
    const k = await Konto.schluessel(email, pw); let uid;
    try { uid = (await netz(`${AUTH}signUp?key=${CFG.apiKey}`, { email: email.trim(), password: k, returnSecureToken: true })).localId; }
    catch (e) { if (e.code !== 'EMAIL_EXISTS') throw e; try { uid = (await Konto.pruefen(email, pw)).s.uid; } catch { throw e; } } // halb angelegtes Konto fertig machen
    const n = { uid, email: email.trim().toLowerCase(), name, aktiv: true, pwNeu: true }; await schreibe([this._doc(n), this._schluessel(uid, k)]); return n;
  },
  async passwortSetzen(n, pw) { // meldet sich mit dem hinterlegten Schlüssel kurz als der Benutzer an und setzt das neue Passwort
    const neu = await Konto.schluessel(n.email, pw); let d = null, s = null, alt;
    try { d = await fs('/schluessel/' + n.uid); } catch (e) { if (e.status !== 404) throw e; }
    for (alt of [d?.fields?.k?.stringValue, d?.fields?.k2?.stringValue]) {
      if (!alt) continue;
      try { s = await Konto._an(n.email, alt); break; } catch (e) { if (e.code !== 'INVALID_LOGIN_CREDENTIALS' && e.code !== 'INVALID_PASSWORD') throw e; }
    }
    if (!s || s.uid !== n.uid) throw new NetzFehler(409, 'KEIN_SCHLUESSEL', FEHLERTEXT.KEIN_SCHLUESSEL);
    await schreibe([this._schluessel(n.uid, alt, neu)]); // falls zwischen den nächsten beiden Schritten das Netz ausfällt
    await Konto._setzen(s.token, neu);
    n.pwNeu = true; await schreibe([this._doc(n), this._schluessel(n.uid, neu)]);
  },
};

// ---------- Daten auf dem Gerät ----------
const Daten = {
  doc: LEER(), sitzung: null, lokal: neuLokal(),
  fluechtig: false, _db: null, _pdf: new Map(), _rev: 0, _kette: Promise.resolve(),

  async laden() {
    if (window.VORSCHAU) { this.doc = { ...LEER(), ...window.VORSCHAU }; this.fluechtig = true; this.sitzung = { uid: 'vorschau', email: 'vorschau@example.de' }; this.lokal = neuLokal('vorschau'); return; }
    try {
      indexedDB.deleteDatabase('rechnungen'); // Testdaten der ersten Fassung ohne Konten
      this._db = await new Promise((ok, no) => {
        const q = indexedDB.open('rechnungen-konto', 1);
        q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('pdf'); };
        q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
      });
      this.sitzung = await this._get('kv', 'sitzung') || null;
      this._rev = await this._get('kv', 'rev') || 0;
      this.doc = { ...LEER(), ...await this._get('kv', 'daten') };
      this.lokal = { ...neuLokal(), festV: 0, ...await this._get('kv', 'lokal') };
      navigator.storage?.persist?.();
    } catch (e) { console.error(e); this.fluechtig = true; }
  },
  _get(st, k) { return new Promise((ok, no) => { const q = this._db.transaction(st).objectStore(st).get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); },
  _sitzungSpeichern() { return new Promise((ok, no) => { const t = this._db.transaction('kv', 'readwrite'); t.objectStore('kv').put(this.sitzung, 'sitzung'); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); },

  // Alle Schreibvorgänge laufen nacheinander. Änderungen aus einem zweiten Fenster werden zusammengeführt.
  _schreiben(pdfs = []) { const p = this._kette.then(() => this._schreib(pdfs)); this._kette = p.catch(() => {}); return p; },
  async _schreib(pdfs) {
    if (this.fluechtig) { pdfs.forEach(([id, b]) => b ? this._pdf.set(id, b) : this._pdf.delete(id)); return; }
    for (;;) {
      const rev = await this._get('kv', 'rev') || 0;
      if (rev !== this._rev) {
        const s = await this._get('kv', 'sitzung'), l = await this._get('kv', 'lokal');
        // Im anderen Fenster wurde ab- oder umgemeldet: neu laden statt fremde Daten zu mischen
        if (s?.uid !== this.sitzung?.uid || l?.konto !== this.lokal.konto) { location.reload(); await new Promise(() => {}); }
        this.doc = zusammen(this.doc, await this._get('kv', 'daten'));
        Object.assign(this.lokal.schmutzig, l.schmutzig); this.lokal.pdfOffen = [...new Set([...this.lokal.pdfOffen, ...l.pdfOffen])];
        this.lokal.belegOffen = [...new Set([...this.lokal.belegOffen, ...(l.belegOffen || [])])];
        for (const w of l.belegWeg || []) if (!this.lokal.belegWeg.some(x => x.id === w.id)) this.lokal.belegWeg.push(w);
        if (!l.cursor || l.cursor < this.lokal.cursor) this.lokal.cursor = l.cursor;
        this._rev = rev;
      }
      if (await this._tausch(rev, t => { t.objectStore('kv').put(this.doc, 'daten'); t.objectStore('kv').put(this.lokal, 'lokal'); for (const [id, b] of pdfs) b ? t.objectStore('pdf').put(b, id) : t.objectStore('pdf').delete(id); })) return;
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
  // Gerät für ein (anderes) Konto leeren. Die Anmeldung selbst bleibt.
  async _kontoSetzen(lokal) {
    await this._kette;
    const rev = await this._get('kv', 'rev') || 0;
    this.doc = LEER(); this.lokal = lokal; this._pdf.clear();
    await this._tausch(rev, t => { t.objectStore('pdf').clear(); t.objectStore('kv').put(this.doc, 'daten'); t.objectStore('kv').put(this.lokal, 'lokal'); });
  },

  async speichern(pdfs = []) { for (const [id] of pdfs) if (!this.lokal.pdfOffen.includes(id)) this.lokal.pdfOffen.push(id); await this._schreiben(pdfs); syncBald(); },
  setzen(liste, satz) { // Datensatz anlegen oder ersetzen
    satz.updatedAt = new Date().toISOString();
    const l = this.doc[liste], i = l.findIndex(x => x.id === satz.id);
    if (i < 0) l.push(satz); else l[i] = liste === 'invoices' && fertig(l[i]) ? mitFest(l[i], satz) : satz;
    this.lokal.schmutzig[`${liste[0]}_${satz.id}`] = 1;
  },
  firma(f) { f.updatedAt = new Date().toISOString(); this.doc.company = f; this.lokal.schmutzig.firma = 1; },
  allesGeaendert() { if (this.doc.company) this.lokal.schmutzig.firma = 1; for (const a in ART) for (const x of this.doc[ART[a]]) this.lokal.schmutzig[`${a}_${x.id}`] = 1; },
  satz(key) { return key === 'firma' ? this.doc.company || undefined : this.doc[ART[key[0]]]?.find(x => x.id === key.slice(2)); },
  liste(n) { return this.doc[n].filter(x => !x.deleted); },
  ungesichert() { return Object.keys(this.lokal.schmutzig).length + this.lokal.pdfOffen.length + this.lokal.belegOffen.length + this.lokal.belegWeg.length; },
  fremdesKonto() { return !!this.sitzung?.admin && this.lokal.konto !== this.sitzung.uid; },

  // Belege (Ausgaben): Die Angaben sind ein normaler Datensatz, die Fotos und PDFs liegen daneben und ändern sich nie.
  async belegSpeichern(b, neu = [], weg = []) { // neu: [[Datei-ID, Bytes]], weg: [{ id, n }]
    this.setzen('receipts', b); const l = this.lokal;
    for (const [fid] of neu) if (!l.belegOffen.includes(fid)) l.belegOffen.push(fid);
    for (const f of weg) { l.belegOffen = l.belegOffen.filter(x => x !== f.id); if (!l.belegWeg.some(x => x.id === f.id)) l.belegWeg.push({ id: f.id, n: f.n }); }
    await this._schreiben([...neu.map(([fid, by]) => ['b:' + fid, by]), ...weg.map(f => ['b:' + f.id, null])]); syncBald();
  },
  async belegDatei(f) {
    const da = this.fluechtig ? this._pdf.get('b:' + f.id) : await this._get('pdf', 'b:' + f.id);
    if (da) return da;
    if (!this.fluechtig && !this.lokal.belegOffen.includes(f.id)) { // anderes Gerät: aus dem Online-Speicher holen
      const teile = []; for (let i = 0; i < f.n; i++) teile.push(b64zuBytes((await fs(`/konten/${this.lokal.konto}/belege/${teilName(f.id, i)}`)).fields.b.bytesValue));
      const b = new Uint8Array(teile.reduce((s, t) => s + t.length, 0)); let o = 0; for (const t of teile) { b.set(t, o); o += t.length; }
      await this._schreiben([['b:' + f.id, b]]); return b;
    }
    throw new Error('Diese Datei liegt nicht auf diesem Gerät.');
  },

  async pdf(r) {
    const da = this.fluechtig ? this._pdf.get(r.id) : await this._get('pdf', r.id);
    if (da) return da;
    if (!this.fluechtig && !this.lokal.pdfOffen.includes(r.id)) { // anderes Gerät: aus dem Online-Speicher holen
      const d = await fs(`/konten/${this.lokal.konto}/pdfs/${r.id}`), b = b64zuBytes(d.fields.b.bytesValue);
      await this._schreiben([[r.id, b]]); return b;
    }
    throw new Error('Die PDF-Datei liegt nicht auf diesem Gerät.');
  },

  async anmelden(email, pw) {
    const { s, k } = await Konto.pruefen(email, pw);
    // Admin ist, wer die Benutzerliste lesen darf. Alle anderen brauchen eine Freischaltung durch den Admin.
    try { await netz(FS() + '/nutzer?pageSize=1', null, s.token); s.admin = true; s.name = 'Admin'; }
    catch (e) {
      if (e.code !== 'PERMISSION_DENIED') throw e;
      let n = null; try { n = await netz(`${FS()}/nutzer/${s.uid}`, null, s.token); } catch (e2) { if (e2.status !== 404 && e2.code !== 'PERMISSION_DENIED') throw e2; }
      if (n?.fields?.aktiv?.booleanValue !== true) throw new Error('Dieses Konto ist gesperrt oder noch nicht freigeschaltet.');
      s.name = n.fields.name?.stringValue || ''; s.pwNeu = n.fields.pwNeu?.booleanValue === true; s.ki = n.fields.ki?.stringValue || ''; s.offen = k;
    }
    await this._kette;
    if (this.sitzung?.uid !== s.uid || this.lokal.konto !== s.uid) {
      if (this.sitzung && this.sitzung.uid !== s.uid && this.ungesichert()) throw new Error(`Auf diesem Gerät liegen noch ungesicherte Daten von ${this.sitzung.email}. Bitte zuerst mit diesem Konto anmelden.`);
      if (!(this.sitzung?.uid === s.uid && this.ungesichert())) await this._kontoSetzen(neuLokal(s.uid));
    }
    this.sitzung = s; await this._sitzungSpeichern();
    await Konto.freigeben().catch(() => {});
  },
  abmelden() { // löscht alles von diesem Gerät
    return new Promise((ok, no) => { const t = this._db.transaction(['kv', 'pdf'], 'readwrite'), kv = t.objectStore('kv'), q = kv.get('rev'); q.onsuccess = () => { kv.clear(); kv.put((q.result || 0) + 1, 'rev'); t.objectStore('pdf').clear(); }; t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
  },
  async kontoWechseln(uid, name) { // Admin: Daten eines Benutzers auf dieses Gerät holen
    if (this.ungesichert()) await sync();
    if (this.ungesichert()) throw new Error('Es ist noch nicht alles online gesichert. Bitte zuerst „Jetzt sichern“.');
    await this._kontoSetzen(neuLokal(uid, uid === this.sitzung.uid ? '' : name)); await sync();
  },
};

// Zwei Datenstände zusammenführen: je Datensatz gewinnt der neuere, eine fertige Rechnung schlägt immer den Entwurf.
function zusammen(a, b, fernGilt) { // fernGilt: b kommt aus dem Online-Speicher, dort ist der Inhalt fertiger Rechnungen gesperrt
  if (!b) return a;
  const neuer = (x, y) => (y.updatedAt || '') > (x.updatedAt || '') ? y : x;
  const out = LEER();
  out.company = !a.company ? b.company : !b.company ? a.company : neuer(a.company, b.company);
  for (const n of Object.values(ART)) {
    const m = new Map((a[n] || []).map(x => [x.id, x]));
    for (const y of b[n] || []) {
      const x = m.get(y.id);
      if (!x) m.set(y.id, y);
      else if (n === 'invoices' && fertig(x) !== fertig(y)) m.set(y.id, fertig(x) ? x : y);
      else {
        let z = neuer(x, y);
        if (n === 'invoices' && fertig(x)) z = mitFest(fernGilt ? y : x, z);
        if (n === 'invoices' && (x.stornoBy || y.stornoBy) && !z.stornoBy) z = { ...z, stornoBy: x.stornoBy || y.stornoBy, status: 'storniert' };
        m.set(y.id, z);
      }
    }
    out[n] = [...m.values()];
  }
  return out;
}

// ---------- Abgleich mit dem Online-Speicher ----------
// Jeder Datensatz ist ein Dokument unter konten/<Benutzer>/saetze, jedes PDF eines unter konten/<Benutzer>/pdfs,
// jede Datei eines Belegs eines (oder bei großen Dateien mehrere) unter konten/<Benutzer>/belege.
const teilName = (fid, i) => i ? `${fid}-${i}` : fid;
const pdfName = r => `${r.number} ${r.customer.name.replace(/[^\p{L}\p{N} .&-]/gu, '').trim().slice(0, 60)}.pdf`;
const Sync = { laeuft: null, fehler: null, melden: () => {}, abgemeldet: () => {} };
function sync() {
  if (!Daten.sitzung || Daten.sitzung.abgelaufen || Daten.sitzung.pwNeu || Daten.fluechtig || !Daten.lokal.konto) return Promise.resolve();
  if (Sync.laeuft) return Sync.laeuft;
  Sync.laeuft = Konto.freigeben().catch(() => {}).then(_sync).then(() => { Sync.fehler = null; }, e => { Sync.fehler = e.message; throw e; }).finally(() => { Sync.laeuft = null; Sync.melden(); });
  Sync.melden(); return Sync.laeuft;
}
async function _sync() {
  const l = Daten.lokal, konto = l.konto, pfad = `konten/${konto}`;
  if (!l.festV) { l.cursor = null; l.fest = {}; l.festV = 1; } // einmal alles holen, damit ältere Rechnungen nachträglich gesperrt werden
  const gleichesKonto = () => { if (Daten.lokal !== l) throw new Error('Das Konto wurde gewechselt.'); };
  for (let runde = 0; runde < 4; runde++) {
    // 1. Holen, was sich online seit dem letzten Mal geändert hat
    const fern = LEER(), roh = {}, nachsperren = []; let ab = null;
    for (;;) {
      const q = { from: [{ collectionId: 'saetze' }], orderBy: [{ field: { fieldPath: 't' } }, { field: { fieldPath: '__name__' } }], limit: 200 };
      if (ab) q.startAt = { values: [{ timestampValue: ab.t }, { referenceValue: ab.name }], before: false };
      else if (l.cursor) q.where = { fieldFilter: { field: { fieldPath: 't' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: l.cursor } } };
      const docs = (await fs(`/${pfad}:runQuery`, { structuredQuery: q })).filter(x => x.document).map(x => x.document);
      for (const d of docs) {
        const key = d.name.split('/').pop(), j = d.fields.j.stringValue, f = d.fields.fest?.stringValue; let satz = JSON.parse(j);
        if (f) { satz = mitFest(JSON.parse(f), satz); l.fest[key] = 1; } else if (key[0] === 'i' && fertig(satz)) nachsperren.push(key);
        roh[key] = f ? JSON.stringify(satz) : j; if (key === 'firma') fern.company = satz; else fern[ART[key[0]]].push(satz);
        ab = { t: d.fields.t.timestampValue, name: d.name };
      }
      if (docs.length < 200) break;
    }
    gleichesKonto();
    if (ab) {
      Daten.doc = zusammen(Daten.doc, fern, true);
      for (const key in roh) if (JSON.stringify(Daten.satz(key)) === roh[key]) delete l.schmutzig[key]; else l.schmutzig[key] = 1;
      for (const key of nachsperren) l.schmutzig[key] = 1;
      l.cursor = ab.t; await Daten._schreiben();
    }
    // 2. PDFs hochladen (sie ändern sich nie wieder)
    for (const id of [...l.pdfOffen]) {
      const b = await Daten._get('pdf', id);
      if (b) try { await schreibe([{ update: { name: fsName(`${pfad}/pdfs/${id}`), fields: { b: { bytesValue: bytesB64(b) } } } }]); }
        catch (e) { // online liegt schon ein anderes PDF zu dieser Rechnung, das gilt
          if (e.code !== 'PERMISSION_DENIED') throw e;
          await Daten._schreiben([[id, b64zuBytes((await fs(`/${pfad}/pdfs/${id}`)).fields.b.bytesValue)]]);
        }
      gleichesKonto(); l.pdfOffen = l.pdfOffen.filter(x => x !== id);
    }
    // 3. Eigene Änderungen hochladen
    const keys = Object.keys(l.schmutzig);
    for (let i = 0; i < keys.length; i += 20) {
      const teil = keys.slice(i, i + 20).map(k => [k, JSON.stringify(Daten.satz(k))]);
      const da = teil.filter(([, j]) => j !== undefined);
      const sperren = da.filter(([k]) => k[0] === 'i' && fertig(Daten.satz(k)) && !l.fest[k]).map(([k]) => k);
      if (da.length) await schreibe(da.map(([k, j]) => ({ update: { name: fsName(`${pfad}/saetze/${k}`), fields: { j: { stringValue: j }, ...(sperren.includes(k) && { fest: { stringValue: festVon(JSON.parse(j)) } }) } },
        ...(l.fest[k] && { updateMask: { fieldPaths: ['j'] } }), updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }] })));
      gleichesKonto(); for (const k of sperren) l.fest[k] = 1;
      for (const [k, j] of teil) if (JSON.stringify(Daten.satz(k)) === j) delete l.schmutzig[k]; // inzwischen wieder geändert? Dann bleibt es vorgemerkt
    }
    await Daten._schreiben();
    if (!Object.keys(l.schmutzig).length && !l.pdfOffen.length) break;
  }
  // 4. Dateien der Belege hochladen und entfernte Dateien online löschen
  try {
    for (const fid of [...l.belegOffen]) {
      const b = await Daten._get('pdf', 'b:' + fid);
      if (b) for (let i = 0; i * TEIL < b.length; i++) await schreibe([{ update: { name: fsName(`${pfad}/belege/${teilName(fid, i)}`), fields: { b: { bytesValue: bytesB64(b.subarray(i * TEIL, (i + 1) * TEIL)) } } } }]);
      gleichesKonto(); l.belegOffen = l.belegOffen.filter(x => x !== fid); await Daten._schreiben();
    }
    for (const w of [...l.belegWeg]) {
      await schreibe(Array.from({ length: w.n }, (_, i) => ({ delete: fsName(`${pfad}/belege/${teilName(w.id, i)}`) })));
      gleichesKonto(); l.belegWeg = l.belegWeg.filter(x => x.id !== w.id);
    }
  } catch (e) {
    if (e.code === 'PERMISSION_DENIED') throw new Error('Die Fotos der Belege sind noch nicht online gesichert, weil in Firebase die Regel für Belege fehlt. Alles andere ist gesichert.');
    throw e;
  }
  l.letzterSync = new Date().toISOString(); await Daten._schreiben();
}
let _syncT;
function syncBald(ms = 4000) { clearTimeout(_syncT); if (Daten.sitzung && !Daten.sitzung.abgelaufen) _syncT = setTimeout(() => sync().then(() => Daten.ungesichert() && syncBald(), () => {}), ms); }
addEventListener('online', () => syncBald(500));
