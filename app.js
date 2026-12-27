// Oberfläche: Start, Rechnung schreiben (3 Schritte), Rechnungen, Kunden, Einstellungen.
'use strict';
const $ = s => document.querySelector(s);
// Baut HTML-Elemente. Texte landen immer als Text im Dokument, nie als HTML.
function h(tag, attr, ...kinder) {
  const [name, ...kl] = tag.split('.'), el = document.createElement(name || 'div');
  if (kl.length) el.className = kl.join(' ');
  for (const [k, v] of Object.entries(attr || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kinder.flat(3).filter(x => x != null && x !== false));
  return el;
}
// Kleine Strichsymbole für Menü und Knöpfe
const SYMBOLE = { start: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z', rechnungen: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6', kunden: 'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1a4 4 0 0 0-3-3.87M16 4.13a3.5 3.5 0 0 1 0 6.75', mehr: 'M4 7h16M4 12h16M4 17h16', plus: 'M12 5v14M5 12h14', ausgaben: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', kamera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', haken: 'M5 12.5l4.5 4.5L19 7.5', pfeil: 'M9 6l6 6-6 6' };
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  p.setAttribute('d', SYMBOLE[name]); s.append(p); return s;
}
const id = () => (crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '');
const isoTag = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusTage = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoTag(new Date(y, m - 1, d + n)); };
// "1.234,50", "1234.5" und "1234,5" werden alle richtig gelesen
function liesZahl(t) {
  t = String(t).replace(/[\s€]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return t === '' ? 0 : /^\d*\.?\d*$/.test(t) && t !== '.' ? +t : NaN;
}
const alsEingabe = n => n ? String(n).replace('.', ',') : '';
let toastT;
const toast = t => { const e = $('#toast'); e.textContent = t; e.className = 'an'; clearTimeout(toastT); toastT = setTimeout(() => { e.className = ''; }, 5000); };
function fragen(titel, text, ja, art = 'haupt', nein = 'Abbrechen') {
  return new Promise(ok => {
    const d = $('#dlg'), zu = v => { d.close(); ok(v); };
    d.replaceChildren(h('h2', null, titel), h('p', null, text), h('button.breit.' + art, { onclick: () => zu(true) }, ja), nein && h('button.breit.leise', { onclick: () => zu(false) }, nein));
    d.oncancel = () => ok(false); d.showModal();
  });
}
const abfangen = f => async ev => {
  const b = ev?.currentTarget; if (b?.disabled) return; if (b) b.disabled = true;
  try { await f(ev); } catch (e) { console.error(e); fragen('Das hat nicht geklappt', e.message || String(e), 'OK', 'haupt', null); } finally { if (b) b.disabled = false; }
};

// ---------- Navigation (die Zurück-Taste des Handys funktioniert mit) ----------
const SEITEN = {}; let jetzt = ['start'], sichern = null;
async function zeige(name, arg, ersetzen) {
  await sichern?.(); sichern = null;
  jetzt = [name, arg];
  try { history[ersetzen ? 'replaceState' : 'pushState']({ s: jetzt }, ''); } catch { /* in der Vorschau nicht erlaubt */ }
  malen(true);
}
addEventListener('popstate', async e => { await sichern?.(); sichern = null; $('#dlg').open && $('#dlg').close(); jetzt = e.state?.s || ['start']; malen(true); });
// Nach einem Umzug zeigt die alte Adresse nur noch den Weg zur neuen (neueAdresse in config.js)
const umgezogen = () => { try { return !window.VORSCHAU && !!CFG.neueAdresse && new URL(CFG.neueAdresse).origin !== location.origin; } catch { return false; } };
SEITEN.umzug = () => ({ titel: 'Neue Adresse', ohneMenue: true, inhalt: [h('div.marke', null, h('img', { src: 'icon-192.png', alt: '', width: 84, height: 84 }), h('p', null, 'Das Programm ist umgezogen')),
  angemeldet() && Daten.ungesichert() > 0 && h('div.hinweis.rot', null, 'Auf diesem Gerät liegt noch etwas, das nicht online gesichert ist. Bitte erst mit Internet auf „Jetzt sichern“ tippen.', backupZeile()),
  h('p', null, 'Die Rechnungen sind alle noch da. Bitte ab jetzt die neue Adresse benutzen und sich dort einmal mit E-Mail und Passwort anmelden.'),
  h('a.knopf.haupt.breit', { href: CFG.neueAdresse }, 'Zur neuen Adresse'), h('p.leisetext', null, CFG.neueAdresse),
  h('p', null, 'Danach das alte Symbol vom Startbildschirm löschen und die neue Seite dort ablegen.')] });
function malen(oben) {
  if (umgezogen()) jetzt = ['umzug']; else
  if (jetzt[0] === 'datenschutz' && betreiber() || jetzt[0] === 'impressum' && mitImpressum()) { /* ohne Anmeldung lesbar */ } else
  if (!angemeldet()) jetzt = ['login']; else
  if (Daten.sitzung.pwNeu) jetzt = ['pwPflicht'];
  const s = SEITEN[jetzt[0]](jetzt[1]);
  $('#kopf').replaceChildren(h('div', null, s.zurueck && h('button', { onclick: () => zeige(...s.zurueck) }, '‹ Zurück'), h('h1', null, s.titel), angemeldet() && !window.VORSCHAU && ['start', 'mehr'].includes(jetzt[0]) && h('button', { onclick: abfangen(abmelden) }, 'Abmelden')));
  $('#app').replaceChildren(...s.inhalt.flat(3).filter(Boolean));
  $('#menue').replaceChildren(...(s.ohneMenue ? [] : [['start', 'Start'], ['rechnungen', 'Rechnungen'], ['ausgaben', 'Ausgaben'], ['kunden', 'Kunden'], ['mehr', 'Mehr']].map(([n, t]) => h('button', { onclick: () => zeige(n), 'aria-current': (s.menue || jetzt[0]) === n && 'page' }, icon(n), h('span', null, t)))));
  if (oben) scrollTo(0, 0);
}

// ---------- Gemeinsame Bausteine ----------
function feld(o, k, name, { hilfe, typ = 'text', zahl: z, ...attr } = {}) {
  const el = h(typ === 'textarea' ? 'textarea' : 'input', { type: typ === 'textarea' ? null : typ, value: z ? alsEingabe(o[k]) : o[k] ?? '', inputmode: z ? 'decimal' : null, autocomplete: 'off', id: 'f-' + k, ...attr });
  el.addEventListener('input', () => { if (z) { const n = liesZahl(el.value); el.setCustomValidity(isNaN(n) ? 'x' : ''); el.style.borderColor = isNaN(n) ? 'var(--rot)' : ''; o[k] = isNaN(n) ? 0 : n; } else o[k] = typ === 'text' ? el.value.trim() : el.value; });
  return h('label', null, name, hilfe && h('small', null, hilfe), el);
}
const statusText = r => r.status === 'offen' ? r.due < isoTag() ? ['spaet', 'überfällig'] : ['offen', 'offen'] : [r.status, { bezahlt: 'bezahlt', storniert: 'storniert', storno: 'Storno', entwurf: 'Entwurf' }[r.status]];
function rechnungKarte(r) {
  const [k, t] = statusText(r);
  return h('button.wahl', { onclick: () => zeige(r.status === 'entwurf' ? 'schreiben' : 'rechnung', r.id) },
    h('span', null, h('b', null, r.customer?.name || Daten.doc.customers.find(x => x.id === r.customerId)?.name || 'Noch kein Kunde'), h('small', null, r.number ? `Nr. ${r.number} · ${datum(r.date)}` : 'Noch nicht fertig')),
    h('span.betrag', null, r.number ? euro(summen(r).brutto) : '', h('small.pille.status-' + k, null, t)));
}
const neueste = (a, b) => (b.date + b.number).localeCompare(a.date + a.number, 'de', { numeric: true });
const fertige = () => Daten.liste('invoices').filter(fertig).sort(neueste);
const kundenNachHaeufigkeit = () => { const n = {}; fertige().forEach(r => { n[r.customerId] = (n[r.customerId] || 0) + 1; }); return Daten.liste('customers').sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || a.name.localeCompare(b.name, 'de')); };

function backupZeile() {
  const l = Daten.lokal, e = h('div.sicher', { id: 'backup' });
  const knopf = h('button.leise', { onclick: abfangen(async () => { await sync(); toast('Alles ist online gesichert.'); }) }, 'Jetzt sichern');
  if (window.VORSCHAU) e.append(h('span', null, 'Vorschau mit erfundenen Daten. Es wird nichts gespeichert.'));
  else if (Sync.laeuft) e.append(h('span', null, 'Wird gerade online gesichert …'));
  else if (Sync.fehler) e.append(h('span.fehler', null, 'Noch nicht online gesichert: ' + Sync.fehler), knopf);
  else e.append(h('span', null, Daten.ungesichert() || !l.letzterSync ? 'Noch nicht alles online gesichert.' : '✓ Online gesichert am ' + new Date(l.letzterSync).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })), knopf);
  return e;
}
const pdfStand = rid => Daten.lokal.pdfOffen.includes(rid) ? 'Das PDF ist noch nicht online gesichert.' : '✓ Das PDF ist online gesichert.';
Sync.melden = () => { const e = $('#backup'), p = $('#pdfstand'); if (e) e.replaceWith(backupZeile()); if (p) p.textContent = pdfStand(p.dataset.id); };
Sync.abgemeldet = () => malen(true);
function warnungen() {
  const w = [], nr = {};
  if (Daten.fremdesKonto()) w.push(h('span', null, `Du siehst gerade das Konto von ${Daten.lokal.kontoName || 'einem Benutzer'}. Änderungen landen bei ihm. `, h('button.breit', { onclick: abfangen(async () => { await Daten.kontoWechseln(Daten.sitzung.uid); zeige('start'); }) }, 'Zurück zu meinem Konto')));
  if (Daten.fluechtig && !window.VORSCHAU) w.push('Dieser Browser kann nichts speichern (vielleicht ein privates Fenster). Bitte normal öffnen.');
  fertige().forEach(r => { nr[r.number] = (nr[r.number] || 0) + 1; });
  const doppelt = Object.keys(nr).filter(n => nr[n] > 1);
  if (doppelt.length) w.push(`Die Rechnungsnummer ${doppelt.join(', ')} gibt es doppelt. Das passiert, wenn zwei Geräte ohne Internet benutzt werden. Bitte eine davon stornieren und neu schreiben.`);
  return w.map(t => h('div.hinweis.rot', null, t));
}

// ---------- Impressum und Datenschutz (ohne Anmeldung lesbar, Angaben aus config.js) ----------
const betreiber = () => { const b = CFG.betreiber; return b && b.name && b.email ? b : null; };
const mitImpressum = () => { const b = betreiber(); return !!(b && b.strasse && b.ort); }; // ein Impressum braucht eine echte Anschrift
const rechtFuss = () => betreiber() && h('p.fuss', null, mitImpressum() && h('button.link', { onclick: () => zeige('impressum') }, 'Impressum'), mitImpressum() && ' · ', h('button.link', { onclick: () => zeige('datenschutz') }, 'Datenschutz'));
const rechtSeite = (titel, teile) => ({ titel, zurueck: [angemeldet() ? 'mehr' : 'login'], ohneMenue: !angemeldet(), menue: 'mehr', inhalt: [h('div.karte.recht', null, teile)] });
const anschrift = b => h('p', null, b.name, b.strasse && h('br'), b.strasse, b.ort && h('br'), b.ort);
SEITEN.impressum = () => { const b = betreiber(); return rechtSeite('Impressum', [h('h2', null, 'Angaben gemäß § 5 DDG'), anschrift(b),
  h('h2', null, 'Kontakt'), h('p', null, 'E-Mail: ', h('a', { href: 'mailto:' + b.email }, b.email), b.telefon && h('br'), b.telefon && 'Telefon: ' + b.telefon), b.zusatz && h('p', null, b.zusatz),
  h('p', null, 'Diese Seite ist ein Rechnungsprogramm für angemeldete Benutzer. Ein Konto gibt es nur auf Einladung.')]); };
SEITEN.datenschutz = () => { const b = betreiber(), t = (u, ...a) => [h('h2', null, u), a.map(x => h('p', null, x))]; return rechtSeite('Datenschutz', [
  t('Wer ist verantwortlich?', 'Verantwortlich für diese Seite im Sinne der Datenschutz-Grundverordnung (DSGVO) ist:'), anschrift(b), h('p', null, 'E-Mail: ', h('a', { href: 'mailto:' + b.email }, b.email)),
  t('Kurz gesagt', 'Diese Seite ist ein Rechnungsprogramm für angemeldete Benutzer. Es gibt keine Werbung, keine Auswertung des Nutzungsverhaltens und keine Cookies. Es werden keine Inhalte von fremden Seiten nachgeladen, auch keine Schriften.'),
  t('Aufruf der Seite', 'Die Seite liegt bei Firebase Hosting, einem Dienst von Google (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland). Bei jedem Aufruf verarbeitet Google technisch nötige Angaben, vor allem die IP-Adresse, den Zeitpunkt, die abgerufene Datei und Angaben zum Browser. Google speichert diese Protokolle nach eigenen Angaben für einige Monate, um den Dienst sicher zu betreiben. Rechtsgrundlage ist das berechtigte Interesse an einem sicheren und zuverlässigen Betrieb (Art. 6 Abs. 1 Buchst. f DSGVO).'),
  t('Anmeldung', 'Für die Anmeldung wird Firebase Authentication von Google genutzt. Gespeichert werden die E-Mail-Adresse, ein nicht lesbarer Abdruck des Passworts, der Zeitpunkt der Anmeldungen und für einige Wochen die dabei verwendete IP-Adresse. Auf Wunsch wird eine E-Mail zum Zurücksetzen des Passworts verschickt. Rechtsgrundlage ist die Bereitstellung des Programms für die Benutzer (Art. 6 Abs. 1 Buchst. b DSGVO).'),
  t('Daten im Programm', 'Angemeldete Benutzer speichern ihre Firmendaten, Kunden, Leistungen und Rechnungen samt PDF-Dateien, außerdem Belege für ihre Ausgaben als Foto oder PDF-Datei. Diese Daten liegen in der Datenbank Cloud Firestore von Google und zusätzlich auf dem eigenen Gerät. Die Datenbank steht in einem Rechenzentrum in Frankfurt am Main (Standort europe-west3). Jeder Benutzer sieht nur seine eigenen Daten. Der Betreiber dieser Seite kann als Verwalter zur Hilfe und Wartung darauf zugreifen.', 'Für die Daten der Kunden, die ein Benutzer in seine Rechnungen einträgt, ist dieser Benutzer selbst verantwortlich. Der Betreiber verarbeitet sie nur in dessen Auftrag.'),
  t('Speicher auf dem Gerät', 'Damit das Programm auch ohne Internet startet, legt der Browser die Programmdateien und die eigenen Daten auf dem Gerät ab (Cache und IndexedDB). Das ist für die Funktion nötig, deshalb braucht es keine Einwilligung (§ 25 Abs. 2 Nr. 2 TDDDG). Beim Abmelden werden die Daten vom Gerät gelöscht.'),
  t('Belege automatisch lesen', 'Nur wenn der Betreiber es für ein Konto eingeschaltet hat: Ein neu aufgenommener Beleg wird als Bild an einen KI-Dienst übermittelt, damit Datum, Betrag und Aussteller automatisch gelesen werden. Das ist derzeit Groq, Inc. (Mountain View, Kalifornien, USA). Der Beleg wird dabei in den USA verarbeitet. Ohne diese Einschaltung geht kein Beleg an einen KI-Dienst.'),
  t('Empfänger und Übermittlung in andere Länder', 'Google verarbeitet die Daten als Auftragsverarbeiter. Dabei kann auch Google LLC in den USA Zugriff haben, insbesondere bei der Anmeldung. Google LLC ist nach dem Datenschutzrahmen zwischen der EU und den USA zertifiziert, zusätzlich gelten die Standardvertragsklauseln der EU-Kommission. Sonst gibt der Betreiber keine Daten weiter.'),
  t('Wie lange wird gespeichert?', 'Ein Konto und seine Daten bleiben gespeichert, bis das Konto gelöscht wird. Rechnungen und Belege müssen nach dem Steuerrecht acht Jahre aufbewahrt werden. Dafür ist der jeweilige Benutzer verantwortlich.'),
  t('Ihre Rechte', 'Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit. Einer Verarbeitung auf Grundlage berechtigter Interessen können Sie widersprechen. Dafür genügt eine E-Mail an die oben genannte Adresse. Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der Ihres Bundeslandes.'),
  h('p.leisetext', null, 'Stand: Dezember 2026')]); };

// ---------- Anmeldung und Konto ----------
const angemeldet = () => !!Daten.sitzung && !Daten.sitzung.abgelaufen;
const passwortOk = (a, b) => { const f = (a || '').length < 6 ? 'Das Passwort braucht mindestens 6 Zeichen.' : a !== b ? 'Die beiden Passwörter sind nicht gleich.' : ''; if (f) toast(f); return !f; };
const formular = (f, ...k) => { const fo = h('form', { onsubmit: e => { e.preventDefault(); const b = fo.querySelector('[type=submit]'); if (!b.disabled) abfangen(f)({ currentTarget: b }); } }, k); return fo; };
const zeigHaken = () => h('label.haken', null, h('input', { type: 'checkbox', id: 'pw-zeigen', onchange: e => document.querySelectorAll('.pw').forEach(x => { x.type = e.target.checked ? 'text' : 'password'; }) }), 'Passwort anzeigen');
const pwFeld = (o, k, t, ac) => { const l = feld(o, k, t, { typ: 'password', class: 'pw', autocomplete: ac }); l.querySelector('input').addEventListener('input', e => { o[k] = e.target.value; }); return l; };
SEITEN.login = () => {
  if (!eingerichtet()) return { titel: 'Rechnungen', ohneMenue: true, inhalt: [h('div.hinweis', null, 'Das Programm ist noch nicht mit dem Online-Dienst verbunden. In der Datei config.js fehlen die Angaben zum Firebase-Projekt (siehe Anleitung).')] };
  const o = { email: Daten.sitzung?.email || '' }, meld = h('p.fehler', { role: 'alert' });
  return { titel: 'Rechnungen', ohneMenue: true, inhalt: [h('div.marke', null, h('img', { src: 'icon-192.png', alt: '', width: 84, height: 84 }), h('p', null, 'Bitte anmelden')), warnungen(), Daten.sitzung?.abgelaufen && h('div.hinweis', null, 'Bitte neu anmelden. Die Daten auf diesem Gerät sind noch da.'),
    formular(async () => {
      meld.textContent = '';
      try { await Daten.anmelden(o.email || '', o.pw || ''); } catch (e) { meld.textContent = e.message; return; }
      SEITEN.pwPflicht.alt = o.pw; await sync().catch(() => {}); jetzt = ['start']; malen(true);
    }, h('div.karte', null, feld(o, 'email', 'E-Mail-Adresse', { typ: 'email', autocomplete: 'username', autocapitalize: 'none' }), pwFeld(o, 'pw', 'Passwort', 'current-password'), zeigHaken(), meld), h('button.haupt.riesig', { type: 'submit' }, 'Anmelden')),
    h('button.breit.leise', { onclick: abfangen(async () => {
      if (!o.email) return toast('Bitte oben zuerst die E-Mail-Adresse eintragen.');
      if (!await fragen('Passwort vergessen?', `An ${o.email} wird eine E-Mail geschickt. Darin ist ein Link, mit dem man ein neues Passwort festlegt.`, 'E-Mail schicken')) return;
      try { await Konto.passwortMail(o.email); } catch (e) { if (e.code !== 'EMAIL_NOT_FOUND') throw e; }
      toast('Die E-Mail ist unterwegs, falls es das Konto gibt. Bitte auch im Spam-Ordner nachsehen.');
    }) }, 'Passwort vergessen?'), rechtFuss()] };
};
// Nach einem Start- oder Ersatzpasswort vom Admin geht es erst mit einem eigenen Passwort weiter (die Regeln in Firebase sperren bis dahin die Daten)
SEITEN.pwPflicht = () => {
  const o = {}, s = Daten.sitzung, alt = SEITEN.pwPflicht.alt, meld = h('p.fehler', { role: 'alert' });
  const weiter = async f => { meld.textContent = ''; try { await f(); } catch (e) { meld.textContent = e.code === 'PERMISSION_DENIED' ? 'Das Passwort ist geändert, aber die Freigabe hat nicht geklappt. Bitte dem Admin Bescheid geben.' : e.message; if (s.pwErledigt) malen(); return; } SEITEN.pwPflicht.alt = null; toast('Das neue Passwort gilt ab jetzt.'); await sync().catch(() => {}); jetzt = ['start']; malen(true); };
  return { titel: 'Eigenes Passwort', ohneMenue: true, inhalt: [h('div.marke', null, h('img', { src: 'icon-192.png', alt: '', width: 84, height: 84 }), h('p', null, 'Bitte ein eigenes Passwort festlegen')),
    s.pwErledigt ? [h('p', null, 'Das neue Passwort ist gespeichert. Es fehlt nur noch die Freigabe.'), meld, h('button.haupt.riesig', { onclick: abfangen(() => weiter(() => Konto.freigeben())) }, 'Weiter')]
      : [h('p', null, 'Das bisherige Passwort war nur für den Anfang gedacht. Bitte jetzt ein eigenes aussuchen, das sonst niemand kennt. Danach geht es normal weiter.'),
        formular(async () => { if (!passwortOk(o.neu, o.neu2)) return; await weiter(() => Konto.passwortAendern(alt || o.alt || '', o.neu)); },
          h('div.karte', null, !alt && pwFeld(o, 'alt', 'Bisheriges Passwort', 'current-password'), pwFeld(o, 'neu', 'Neues Passwort', 'new-password'), pwFeld(o, 'neu2', 'Neues Passwort wiederholen', 'new-password'), zeigHaken(), meld), h('button.haupt.riesig', { type: 'submit' }, 'Passwort speichern'))],
    h('button.breit.leise', { onclick: abfangen(abmelden) }, 'Abmelden')] };
};
async function abmelden() {
  await sichern?.(); sichern = null;
  if (Daten.ungesichert()) await sync().catch(() => {});
  if (Daten.ungesichert() ? !await fragen('Noch nicht alles online gesichert!', 'Beim Abmelden wird dieses Gerät geleert. Was noch nicht online gesichert ist, geht dabei verloren. Besser erst mit Internet „Jetzt sichern“.', 'Trotzdem abmelden', 'rot')
    : !await fragen('Abmelden?', 'Die Rechnungen bleiben online gespeichert. Auf diesem Gerät werden sie gelöscht, bis sich wieder jemand anmeldet.', 'Ja, abmelden')) return;
  await Daten.abmelden(); location.reload();
}
SEITEN.konto = () => {
  const o = {}, s = Daten.sitzung;
  return { titel: 'Mein Konto', zurueck: ['mehr'], menue: 'mehr', inhalt: [h('div.karte', null, h('b', null, s.admin ? 'Admin' : s.name || 'Benutzer'), h('p', null, s.email)),
    h('h2', null, 'Passwort ändern'),
    formular(async () => { if (!passwortOk(o.neu, o.neu2)) return; await Konto.passwortAendern(o.alt || '', o.neu); toast('Das Passwort ist geändert.'); zeige('mehr'); },
      h('div.karte', null, pwFeld(o, 'alt', 'Bisheriges Passwort', 'current-password'), pwFeld(o, 'neu', 'Neues Passwort', 'new-password'), pwFeld(o, 'neu2', 'Neues Passwort wiederholen', 'new-password'), zeigHaken()), h('button.breit', { type: 'submit' }, 'Passwort ändern')),
    h('button.breit.rot', { onclick: abfangen(abmelden) }, 'Abmelden')] };
};

// ---------- Benutzer verwalten (nur Admin) ----------
SEITEN.benutzer = () => {
  const box = h('div', null, h('p', null, 'Wird geladen …'));
  Verwaltung.liste().then(l => { SEITEN.benutzer.liste = l; box.replaceChildren(...(l.length ? l.sort((a, b) => a.name.localeCompare(b.name, 'de')).map(n => h('button.wahl', { onclick: () => zeige('benutzerEins', n.uid) }, h('span', null, h('b', null, n.name || n.email), h('small', null, n.email)), h('span.betrag', null, h('small.pille.' + (n.aktiv ? 'status-bezahlt' : 'status-spaet'), null, n.aktiv ? 'aktiv' : 'gesperrt')))) : [h('p', null, 'Noch keine Benutzer angelegt.')])); },
    e => box.replaceChildren(h('p.fehler', null, e.message)));
  return { titel: 'Benutzer', zurueck: ['mehr'], menue: 'mehr', inhalt: [h('button.haupt.breit', { onclick: () => zeige('benutzerNeu') }, '+ Neuer Benutzer'), h('br'), box] };
};
SEITEN.benutzerNeu = () => {
  const o = {};
  return { titel: 'Neuer Benutzer', zurueck: ['benutzer'], menue: 'mehr', inhalt: [h('p', null, 'Der Benutzer bekommt ein eigenes Konto mit eigenen Kunden und Rechnungen. Das Startpasswort gibst du ihm persönlich. Bei der ersten Anmeldung muss er es durch ein eigenes ersetzen.'),
    formular(async () => {
      if (!o.name || !o.email) return toast('Bitte Name und E-Mail-Adresse eintragen.');
      if ((o.pw || '').length < 6) return toast('Das Startpasswort braucht mindestens 6 Zeichen.');
      await Verwaltung.anlegen(o.name, o.email, o.pw); toast('Der Benutzer ist angelegt.'); zeige('benutzer');
    }, h('div.karte', null, feld(o, 'name', 'Name'), feld(o, 'email', 'E-Mail-Adresse', { typ: 'email', autocapitalize: 'none' }), feld(o, 'pw', 'Startpasswort', { autocapitalize: 'none', autocomplete: 'off' })), h('button.haupt.riesig', { type: 'submit' }, 'Benutzer anlegen'))] };
};
SEITEN.benutzerEins = uid => {
  const n = SEITEN.benutzer.liste?.find(x => x.uid === uid); if (!n) return SEITEN.benutzer();
  return { titel: n.name || n.email, zurueck: ['benutzer'], menue: 'mehr', inhalt: [h('div.karte', null, h('b', null, n.name), h('p', null, n.email), h('p', null, h('b.pille.' + (n.aktiv ? 'status-bezahlt' : 'status-spaet'), null, n.aktiv ? 'aktiv' : 'gesperrt'), n.pwNeu && ' ', n.pwNeu && h('b.pille.status-offen', null, 'muss noch ein eigenes Passwort festlegen'))),
    h('button.haupt.breit', { onclick: abfangen(async () => { await Daten.kontoWechseln(uid, n.name || n.email); zeige('start'); }) }, 'Seine Rechnungen ansehen'),
    h('button.breit', { onclick: () => zeige('benutzerPw', uid) }, 'Neues Passwort setzen'),
    h('button.breit', { onclick: abfangen(async () => { await Konto.passwortMail(n.email); toast('E-Mail zum Ändern des Passworts ist unterwegs.'); }) }, 'E-Mail für neues Passwort schicken'),
    h('button.breit' + (n.aktiv ? '.rot' : ''), { onclick: abfangen(async () => {
      if (n.aktiv && !await fragen('Benutzer sperren?', 'Er kommt dann nicht mehr an seine Online-Daten. Gelöscht wird nichts, und es lässt sich jederzeit wieder freigeben.', 'Ja, sperren', 'rot')) return;
      n.aktiv = !n.aktiv; await Verwaltung.setzen(n); malen();
    }) }, n.aktiv ? 'Benutzer sperren' : 'Wieder freigeben'),
    h('div.karte', null, h('h2', null, 'Belege automatisch lesen'),
      h('p', null, n.ki ? `✓ Eingeschaltet über ${n.ki.startsWith('gsk_') ? 'Groq' : 'Mistral (dort inzwischen nicht mehr kostenlos)'}. Der hinterlegte Schlüssel endet auf …${n.ki.slice(-4)}.` : 'Ausgeschaltet. Mit einem kostenlosen Schlüssel von Groq (console.groq.com) liest das Programm Datum, Betrag und Händler von einem Foto ab. Das Foto geht dafür an Groq in den USA.'),
      h('label', null, n.ki ? 'Anderen Schlüssel hinterlegen' : 'Schlüssel von Groq (beginnt mit gsk_)', h('input', { type: 'text', id: 'f-ki', autocomplete: 'off', spellcheck: 'false' })),
      h('button.breit', { onclick: abfangen(async () => { const k = $('#f-ki').value.trim(); if (!/^[A-Za-z0-9_-]{20,100}$/.test(k)) return toast('Das sieht nicht wie ein Schlüssel aus.'); n.ki = k; await Verwaltung.setzen(n); toast('Gespeichert. Es gilt, sobald der Benutzer das Programm neu öffnet.'); malen(); }) }, 'Schlüssel speichern'),
      n.ki && h('button.breit.leise', { onclick: abfangen(async () => { n.ki = ''; await Verwaltung.setzen(n); toast('Ausgeschaltet.'); malen(); }) }, 'Ausschalten und Schlüssel entfernen')),
    h('p.leisetext', null, 'Ganz löschen lässt sich ein Konto nur in der Firebase-Konsole.')] };
};

SEITEN.benutzerPw = uid => {
  const n = SEITEN.benutzer.liste?.find(x => x.uid === uid); if (!n) return SEITEN.benutzer();
  const o = {};
  return { titel: 'Neues Passwort', zurueck: ['benutzerEins', uid], menue: 'mehr', inhalt: [h('p', null, `Du legst ein neues Passwort für ${n.name || n.email} fest und gibst es persönlich weiter. Das alte gilt dann nicht mehr. Bei der nächsten Anmeldung muss es durch ein eigenes ersetzt werden.`),
    formular(async () => {
      if ((o.pw || '').length < 6) return toast('Das Passwort braucht mindestens 6 Zeichen.');
      await Verwaltung.passwortSetzen(n, o.pw); toast('Das neue Passwort ist gesetzt.'); zeige('benutzerEins', uid);
    }, h('div.karte', null, feld(o, 'pw', 'Neues Passwort', { autocapitalize: 'none', autocomplete: 'off' })), h('button.haupt.riesig', { type: 'submit' }, 'Passwort setzen'))] };
};

// ---------- Start ----------
SEITEN.start = () => {
  if (!Daten.doc.company) return { titel: 'Willkommen', ohneMenue: true, inhalt: [...warnungen(), Sync.fehler && h('div.hinweis.rot', null, 'Die Daten konnten nicht aus dem Online-Speicher geholt werden: ' + Sync.fehler), h('p', null, 'Zuerst brauchen wir einmal die Firmendaten. Danach kann es losgehen.'),
    h('button.haupt.riesig', { onclick: () => zeige('firma') }, 'Firmendaten eintragen'), Daten.sitzung.admin && h('button.breit', { onclick: () => zeige('benutzer') }, 'Benutzer verwalten'), h('button.breit.leise', { onclick: abfangen(abmelden) }, 'Abmelden'), backupZeile()] };
  const offen = fertige().filter(r => r.status === 'offen').reverse(), entw = Daten.liste('invoices').filter(r => !fertig(r));
  return { titel: Daten.doc.company.name, inhalt: [warnungen(),
    h('div.blick', null, h('span', null, !fertige().length ? 'Noch keine Rechnungen' : offen.length ? 'Noch nicht bezahlt' : 'Alle Rechnungen sind bezahlt'),
      offen.length > 0 && h('b', null, euro(offen.reduce((s, r) => s + summen(r).brutto, 0))), offen.length > 0 && h('small', null, offen.length === 1 ? '1 offene Rechnung' : `${offen.length} offene Rechnungen`)),
    h('button.haupt.riesig', { onclick: abfangen(neueRechnung) }, icon('plus'), 'Neue Rechnung'),
    amHandy() ? belegKnopf('breit', [icon('kamera'), 'Beleg fotografieren'], true) : belegKnopf('breit', [icon('ausgaben'), 'Beleg für eine Ausgabe hochladen'], false),
    entw.length > 0 && [h('h2', null, 'Angefangen'), entw.map(rechnungKarte)],
    offen.length > 0 && h('h2', null, 'Offene Rechnungen'), offen.map(rechnungKarte), backupZeile()] };
};
async function neueRechnung(vorlage) {
  const heute = isoTag(), r = { id: id(), status: 'entwurf', customerId: vorlage?.customerId || null, items: vorlage?.items ? structuredClone(vorlage.items) : [], from: heute, to: heute, site: vorlage?.site || '', order: vorlage?.order || '', note: '', labor: 0 };
  // Erst speichern, wenn wirklich etwas eingegeben wurde, sonst sammeln sich leere Entwürfe
  entwurf = r; schritt = r.customerId ? 2 : 1; await zeige('schreiben', r.id);
}

// ---------- Rechnung schreiben ----------
let entwurf = null, schritt = 1;
SEITEN.schreiben = rid => {
  const da = Daten.doc.invoices.find(x => x.id === rid);
  if (da?.deleted || fertig(da)) return SEITEN.start();
  if (entwurf?.id !== rid) { if (!da) return SEITEN.start(); entwurf = structuredClone(da); schritt = entwurf.customerId ? 2 : 1; }
  const r = entwurf, kunde = Daten.doc.customers.find(x => x.id === r.customerId);
  if (!kunde || kunde.deleted) schritt = 1;
  const speichere = async () => {
    const alt = Daten.doc.invoices.find(x => x.id === r.id);
    if (!r.customerId || fertig(alt) || alt?.deleted) return;
    const ohne = x => JSON.stringify({ ...x, updatedAt: 0 }); if (alt && ohne(alt) === ohne(r)) return;
    Daten.setzen('invoices', structuredClone(r)); await Daten.speichern();
  };
  sichern = speichere;
  let t; const merken = () => { clearTimeout(t); t = setTimeout(() => sichern === speichere && speichere(), 800); };
  const geh = async n => { await speichere(); schritt = n; malen(true); };
  const leiste = h('ol.schritte', null, ['Kunde', 'Arbeiten', 'Prüfen'].map((x, i) => h(i + 1 <= schritt ? 'li.an' : 'li', null, `${i + 1}. ${x}`)));
  const basis = { titel: 'Neue Rechnung', zurueck: ['start'], ohneMenue: true };

  if (schritt === 1) return { ...basis, inhalt: [leiste, h('h2', null, 'Für wen ist die Rechnung?'),
    kundenNachHaeufigkeit().map(k => h('button.wahl', { 'aria-pressed': String(k.id === r.customerId), onclick: () => { r.customerId = k.id; geh(2); } }, h('span', null, h('b', null, k.name), h('small', null, `${k.zip} ${k.city}`)), h('span', null, '›'))),
    h('button.breit', { onclick: () => zeige('kunde', { neu: true, rechnung: r.id }) }, '+ Neuer Kunde')] };

  if (schritt === 2) {
    const letzte = fertige().find(x => x.customerId === r.customerId && x.status !== 'storno' && x.status !== 'storniert');
    const liste = h('div'), wieLetzte = h('div'), summe = h('div.summe.gross');
    const rechne = () => { summe.replaceChildren(h('span', null, 'Summe netto'), h('span', null, euro(summen({ ...r, tax: 'E' }).netto))); };
    const zeichne = () => { wieLetzte.hidden = r.items.length > 0; liste.replaceChildren(...r.items.map((p, i) => {
      const b = h('b', null, euro(zeileCent(p)));
      return h('div.karte.pos', { oninput: () => { b.textContent = euro(zeileCent(p)); rechne(); } },
        feld(p, 'text', 'Arbeit', { id: `p${i}t` }),
        h('div.reihe.drei', null, feld(p, 'qty', 'Menge', { zahl: true, id: `p${i}m` }),
          h('label', null, 'Einheit', h('select', { id: `p${i}e`, onchange: e => { p.unit = e.target.value; merken(); } }, Object.keys(EINHEITEN).map(u => h('option', { selected: u === p.unit }, u)))),
          feld(p, 'price', 'Preis in €', { zahl: true, id: `p${i}p` })),
        h('footer', null, h('button.rot', { onclick: () => { r.items.splice(i, 1); zeichne(); merken(); } }, 'Entfernen'), b));
    })); rechne(); };
    const dazu = s => {
      // Preis merken: zuletzt bei diesem Kunden, sonst aus der Leistungsliste
      const war = fertige().filter(x => x.customerId === r.customerId && !x.stornoOf).flatMap(x => x.items).find(p => p.text === s.text && p.unit === s.unit);
      r.items.push({ text: s.text, unit: s.unit, price: war?.price || s.price || 0, qty: s.unit === 'pauschal' ? 1 : 0 }); zeichne(); merken();
      const el = $(`#p${r.items.length - 1}${s.text ? 'm' : 't'}`); el.focus(); el.scrollIntoView({ block: 'center' });
    };
    if (letzte) wieLetzte.append(
      h('button.breit.haupt', { onclick: () => { r.items = structuredClone(letzte.items); if (!r.site) r.site = letzte.site || ''; geh(2); } }, 'Wie letzte Rechnung übernehmen'),
      h('p.leisetext', null, `Nr. ${letzte.number}: ${letzte.items.map(p => p.text).join(', ')}. Danach nur noch die Mengen ändern.`));
    zeichne();
    return { ...basis, inhalt: [leiste, h('div', { oninput: merken },
      h('div.karte', null, h('b', null, kunde.name), feld(r, 'site', 'Baustelle', { hilfe: 'Adresse oder Name, wenn gewünscht' }),
        h('div.reihe', null, feld(r, 'from', 'Gearbeitet von', { typ: 'date' }), feld(r, 'to', 'bis', { typ: 'date' }))),
      h('h2', null, 'Was wurde gemacht?'),
      wieLetzte, liste, h('p', null, r.items.length ? 'Noch etwas dazu:' : 'Antippen, was gemacht wurde:'),
      h('div.chips', null, Daten.liste('services').map(s => h('button', { onclick: () => dazu(s) }, '+ ' + s.text)), h('button.leise', { onclick: () => dazu({ text: '', unit: 'm²' }) }, '+ Etwas anderes')),
      summe),
      h('div.weiter', null, h('button.leise', { onclick: () => geh(1) }, 'Zurück'), h('button.haupt', { onclick: () => {
        const f = !r.items.length ? 'Bitte mindestens eine Arbeit antippen.' : r.items.some(p => !p.text) ? 'Bei einer Arbeit fehlt die Bezeichnung.' : r.items.some(p => !(p.qty > 0)) ? 'Bei einer Arbeit fehlt die Menge oder sie ist keine Zahl.' : r.items.some(p => !(p.price > 0)) ? 'Bei einer Arbeit fehlt der Preis oder er ist keine Zahl.' : !r.from || !r.to ? 'Bitte eintragen, wann gearbeitet wurde.' : r.to < r.from ? 'Das Enddatum liegt vor dem Anfang.' : '';
        f ? toast(f) : geh(3);
      } }, 'Weiter'))] };
  }

  const probe = vorbereitet(r, kunde), s = summen(probe);
  return { ...basis, inhalt: [leiste, h('h2', null, 'Stimmt alles?'),
    h('div.karte', null, h('b', null, kunde.name), h('p', null, `${kunde.street}, ${kunde.zip} ${kunde.city}`), r.site && h('p', null, 'Baustelle: ' + r.site), h('p', null, 'Gearbeitet: ' + zeitraum(r)),
      r.items.map(p => h('div.zeile', null, h('span', null, p.text, h('br'), h('small.leisetext', null, `${zahl(p.qty)} ${p.unit} × ${euro(Math.round(p.price * 100))}`)), h('span', null, euro(zeileCent(p))))),
      probe.tax === 'S' && [h('div.summe', null, h('span', null, 'Netto'), h('span', null, euro(s.netto))), h('div.summe', null, h('span', null, `MwSt. ${zahl(s.satz)} %`), h('span', null, euro(s.mwst)))],
      h('div.summe.gross', null, h('span', null, 'Gesamt'), h('span', null, euro(s.brutto))),
      probe.tax === 'AE' && h('p', null, 'Ohne MwSt., weil der Kunde eine Baufirma ist (§ 13b).'), probe.tax === 'E' && h('p', null, 'Ohne MwSt. (Kleinunternehmer, § 19).'), probe.company.dank && h('p.leisetext', null, probe.company.dank)),
    eRechnungMoeglich(probe) && h('p.erechnung', null, icon('haken'), 'Wird als E-Rechnung erstellt. Das PDF enthält die Daten für die Buchhaltung des Kunden.'),
    probe.tax === 'AE' && !kunde.ustid && h('div.hinweis', null, 'Beim Kunden fehlt die USt-IdNr. Die Rechnung wird deshalb ein normales PDF und keine E-Rechnung. ', h('button.breit', { onclick: () => zeige('kunde', { id: kunde.id, rechnung: r.id }) }, 'USt-IdNr. eintragen')),
    h('div.karte', { oninput: merken }, kunde.art === 'privat' && feld(r, 'labor', 'Davon Arbeitskosten in € (freiwillig)', { zahl: true, hilfe: 'Mit MwSt. Der Kunde kann sie von der Steuer absetzen.' }),
      feld(r, 'order', 'Auftragsnummer des Kunden (freiwillig)'), feld(r, 'note', 'Bemerkung (freiwillig)', { typ: 'textarea', rows: 2 })),
    h('button.haupt.riesig', { onclick: abfangen(async () => {
      if (r.labor * 100 > s.brutto) return toast('Die Arbeitskosten sind höher als der Gesamtbetrag.');
      if (!await fragen('Rechnung jetzt fertig machen?', `${kunde.name}, ${euro(s.brutto)}. Danach kann sie nicht mehr geändert werden, nur noch storniert.`, 'Ja, fertig machen')) return;
      clearTimeout(t); await speichere(); sichern = null;
      const neu = await fertigstellen(r, kunde); entwurf = null; zeige('rechnung', { id: neu.id, frisch: true }, true);
    }) }, 'Rechnung fertig machen'),
    h('div.weiter', null, h('button.leise', { onclick: () => geh(2) }, 'Zurück'), h('button.rot', { onclick: abfangen(async () => {
      if (!await fragen('Entwurf löschen?', 'Die angefangene Rechnung wird gelöscht.', 'Ja, löschen', 'rot')) return;
      clearTimeout(t); sichern = null; if (Daten.doc.invoices.some(x => x.id === r.id)) { Daten.setzen('invoices', { id: r.id, status: 'entwurf', deleted: true }); await Daten.speichern(); } entwurf = null; zeige('start', null, true);
    }) }, 'Entwurf löschen'))] };
};

const vorbereitet = (r, kunde) => { const f = Daten.doc.company; return { ...r, customer: structuredClone(kunde), company: { ...structuredClone(f), dank: f.dank ?? DANK }, tax: steuerart(f, kunde), rate: f.rate ?? 19, date: isoTag(), due: plusTage(isoTag(), f.dueDays ?? 14) }; };
function naechsteNummer(jahr) {
  const f = Daten.doc.company, max = Math.max(f.startYear === +jahr ? (f.startNr || 1) - 1 : 0, ...fertige().map(r => { const m = /(\d{4})-(\d+)$/.exec(r.number); return m && m[1] === jahr ? +m[2] : 0; }));
  return `${f.prefix ? f.prefix + '-' : ''}${jahr}-${String(max + 1).padStart(3, '0')}`; // gezählt wird je Jahr, egal mit welchem Vorsatz
}
async function frischerStand() { // vor der Nummernvergabe den Stand anderer Geräte holen, aber höchstens 8 Sekunden warten
  if (navigator.onLine) await Promise.race([sync().catch(() => {}), new Promise(ok => setTimeout(ok, 8000))]);
  else await Daten._schreiben();
}
async function festschreiben(r) {
  r.number = naechsteNummer(r.date.slice(0, 4));
  const pdf = await rechnungPdf(r); // erst wenn das PDF gelungen ist, gilt die Rechnung als geschrieben
  return pdf;
}
async function fertigstellen(r, kunde) {
  await frischerStand();
  const neu = { ...vorbereitet(r, kunde), status: 'offen' }, pdf = await festschreiben(neu);
  Daten.setzen('invoices', neu); await Daten.speichern([[neu.id, pdf]]); return neu;
}
async function stornieren(r) {
  await frischerStand();
  const st = { ...structuredClone(r), id: id(), status: 'storno', stornoOf: r.number, stornoDate: r.date, date: isoTag(), due: null, paidAt: null, note: '', labor: 0, items: r.items.map(p => ({ ...p, qty: -p.qty })) };
  const pdf = await festschreiben(st);
  Daten.setzen('invoices', st); Daten.setzen('invoices', { ...Daten.doc.invoices.find(x => x.id === r.id), status: 'storniert', stornoBy: st.number });
  await Daten.speichern([[st.id, pdf]]); return st;
}

// ---------- Fertige Rechnung ----------
SEITEN.rechnung = arg => {
  const rid = arg.id || arg, r = Daten.doc.invoices.find(x => x.id === rid), s = summen(r), [sk, st] = statusText(r), k = r.customer;
  let bytes = null; const holen = Daten.pdf(r).then(b => { bytes = b; }, () => {});
  const datei = async () => { await holen; bytes ||= await Daten.pdf(r); return new File([bytes], pdfName(r), { type: 'application/pdf' }); };
  const laden = f => { const u = URL.createObjectURL(f); h('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  const nurEcht = f => abfangen(async () => window.VORSCHAU ? toast('Das geht nur im echten Programm, nicht in der Vorschau.') : f());
  const betreff = `${r.stornoOf ? 'Stornorechnung' : 'Rechnung'} ${r.number}`;
  const text = `Guten Tag,\n\nanbei erhalten Sie die ${betreff}${r.stornoOf ? '' : ` über ${euro(s.brutto)}, zahlbar bis ${datum(r.due)}`}.\n\nMit freundlichen Grüßen\n${r.company.owner || r.company.name}`;
  const handy = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] });
  const setze = async o => { Daten.setzen('invoices', { ...Daten.doc.invoices.find(x => x.id === rid), ...o }); await Daten.speichern(); malen(); };
  return { titel: betreff, zurueck: ['start'], menue: 'rechnungen', inhalt: [
    arg.frisch && h('div.hinweis.gut', null, h('b', null, 'Fertig! '), 'Jetzt nur noch an den Kunden schicken.'),
    h('div.karte', null, h('b', null, k.name), h('div.summe.gross', null, h('span', null, 'Gesamt'), h('span', null, euro(s.brutto))),
      h('p', null, h('b.pille.status-' + sk, null, st), r.status === 'offen' ? ` zahlbar bis ${datum(r.due)}` : r.paidAt ? ` am ${datum(r.paidAt)}` : r.stornoBy ? ` mit Nr. ${r.stornoBy}` : r.stornoOf ? ` zu Nr. ${r.stornoOf}` : '')),
    h('button.haupt.riesig', { onclick: nurEcht(async () => {
      const f = await datei();
      if (handy) { try { await navigator.share({ files: [f], title: betreff, text }); } catch (e) { if (e.name !== 'AbortError') throw e; } return; }
      laden(f);
      // Am PC kann eine Webseite keinen Anhang in die E-Mail legen. Also: Datei speichern, E-Mail vorbereitet öffnen, Datei hineinziehen.
      const an = k.email || '', q = t => encodeURIComponent(t), d = $('#dlg'), zu = () => d.close();
      const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${q(an)}&su=${q(betreff)}&body=${q(text)}`, mailto = `mailto:${q(an).replace('%40', '@')}?subject=${q(betreff)}&body=${q(text)}`;
      d.replaceChildren(h('h2', null, 'Das PDF ist gespeichert'),
        h('ol.schrittliste', null, h('li', null, 'Unten auf ', h('b', null, 'Gmail öffnen'), ' klicken. Die E-Mail ist schon vorbereitet.'),
          h('li', null, 'Die Datei ', h('b', null, f.name), ' aus dem Ordner Downloads in die E-Mail ziehen. Oder in Gmail auf die Büroklammer klicken und sie dort auswählen.'),
          h('li', null, !an && 'Die E-Mail-Adresse des Kunden eintragen und ', 'Auf Senden klicken.')),
        h('a.knopf.haupt.breit', { href: gmail, target: '_blank', rel: 'noopener', onclick: zu }, 'Gmail öffnen'),
        h('a.knopf.breit', { href: mailto, onclick: zu }, 'Anderes Mailprogramm öffnen'), h('button.breit.leise', { onclick: zu }, 'Schließen'));
      d.oncancel = null; d.showModal();
    }) }, 'An Kunden schicken'),
    h('button.breit', { onclick: nurEcht(async () => { const f = await datei(); if (handy) { const u = URL.createObjectURL(f); if (!window.open(u, '_blank')) laden(f); } else laden(f); }) }, 'PDF ansehen und drucken'),
    !eRechnungMoeglich(r) && h('div.hinweis', null, 'Diese Rechnung ist ein normales PDF ohne E-Rechnung, weil beim Kunden die USt-IdNr. fehlte.'),
    r.status === 'offen' && h('button.breit', { onclick: abfangen(async () => { await setze({ status: 'bezahlt', paidAt: isoTag() }); toast('Als bezahlt eingetragen.'); }) }, icon('haken'), 'Ist bezahlt'),
    r.status === 'bezahlt' && h('button.breit.leise', { onclick: abfangen(() => setze({ status: 'offen', paidAt: null })) }, 'Doch noch nicht bezahlt'),
    h('div.karte', null, h('h2', null, 'Arbeiten'), r.site && h('p', null, 'Baustelle: ' + r.site), r.items.map(p => h('div.zeile', null, h('span', null, `${p.text} (${zahl(p.qty)} ${p.unit})`), h('span', null, euro(zeileCent(p)))))),
    !r.stornoOf && h('button.breit.leise', { onclick: abfangen(() => neueRechnung(r)) }, 'Neue Rechnung mit diesen Angaben'),
    ['offen', 'bezahlt'].includes(r.status) && h('button.breit.rot', { onclick: abfangen(async () => {
      if (!await fragen('Rechnung stornieren?', 'Es wird eine Stornorechnung geschrieben, die der Kunde auch bekommen muss. Danach kann man die Rechnung richtig neu schreiben.', 'Ja, stornieren', 'rot')) return;
      zeige('rechnung', { id: (await stornieren(r)).id, frisch: true });
    }) }, 'Fehler in der Rechnung? Stornieren'),
    !window.VORSCHAU && h('p.leisetext', { id: 'pdfstand', 'data-id': r.id }, pdfStand(r.id))] };
};

// ---------- Alle Rechnungen ----------
SEITEN.rechnungen = jahr => {
  const alle = fertige(), jahre = [...new Set(alle.map(r => r.date.slice(0, 4)))]; jahr ||= jahre[0];
  const l = alle.filter(r => r.date.startsWith(jahr)), netto = l.reduce((s, r) => s + summen(r).netto, 0);
  const box = h('div', null, l.map(rechnungKarte));
  return { titel: 'Rechnungen', menue: 'rechnungen', inhalt: [alle.length ? [
    jahre.length > 1 && h('div.chips', null, jahre.map(j => h(j === jahr ? 'button.haupt' : 'button', { onclick: () => zeige('rechnungen', j, true) }, j))),
    h('div.karte', null, h('div.summe', null, h('span', null, `Umsatz ${jahr} netto`), h('b', null, euro(netto)))),
    h('label', null, 'Suchen', h('input', { type: 'search', id: 'suche', placeholder: 'Name, Nummer oder Baustelle', oninput: e => { const q = e.target.value.toLowerCase(); box.replaceChildren(...l.filter(r => `${r.customer.name} ${r.number} ${r.site || ''}`.toLowerCase().includes(q)).map(rechnungKarte)); } })), box,
    h('button.breit.leise', { onclick: () => csv(jahr, l) }, `Liste ${jahr} für den Steuerberater speichern`)] : h('p', null, 'Noch keine Rechnungen geschrieben.')] };
};
function herunterladen(name, inhalt, typ) {
  if (window.VORSCHAU) return toast('Das geht nur im echten Programm, nicht in der Vorschau.');
  const u = URL.createObjectURL(new Blob([inhalt], { type: typ })); h('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast(`„${name}“ liegt im Ordner Downloads.`);
}
function csv(jahr, l) {
  const q = v => { v = String(v ?? ''); if (/^[=+@\t]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }, z = c => (c / 100).toFixed(2).replace('.', ',');
  const kopf = ['Nummer', 'Datum', 'Leistung von', 'Leistung bis', 'Kunde', 'Netto', 'MwSt.-Satz', 'MwSt.', 'Brutto', 'Steuerart', 'Status', 'Bezahlt am'];
  const zeilen = [...l].reverse().map(r => { const s = summen(r); return [r.number, datum(r.date), datum(r.from), datum(r.to), r.customer.name, z(s.netto), s.satz, z(s.mwst), z(s.brutto), { S: 'normal', AE: '§ 13b', E: '§ 19' }[r.tax], statusText(r)[1], datum(r.paidAt)]; });
  herunterladen(`Rechnungen-${jahr}.csv`, '\uFEFF' + [kopf, ...zeilen].map(a => a.map(q).join(';')).join('\r\n'), 'text/csv');
}

// ---------- Ausgaben und Belege (siehe belege.js) ----------
SEITEN.ausgaben = seiteAusgaben; SEITEN.beleg = seiteBeleg; SEITEN.belegeSenden = seiteBelegeSenden;

// ---------- Kunden ----------
SEITEN.kunden = () => ({ titel: 'Kunden', inhalt: [h('button.haupt.breit', { onclick: () => zeige('kunde', { neu: true }) }, '+ Neuer Kunde'), h('br'),
  kundenNachHaeufigkeit().map(k => h('button.wahl', { onclick: () => zeige('kunde', { id: k.id }) }, h('span', null, h('b', null, k.name), h('small', null, `${k.street}, ${k.zip} ${k.city}`)), h('span', null, '›')))] });
SEITEN.kunde = ({ id: kid, rechnung }) => {
  const k = kid ? structuredClone(Daten.doc.customers.find(x => x.id === kid)) : { id: id(), art: 'firma' }, zurueck = rechnung ? ['schreiben', rechnung] : ['kunden'];
  const ust = h('div', null, feld(k, 'ustid', 'USt-IdNr. des Kunden', { hilfe: 'Zum Beispiel DE123456789. Bei Baufirmen wichtig.' }));
  const arten = h('div'), zeichne = () => { arten.replaceChildren(...[['privat', 'Privatperson', ''], ['firma', 'Firma', 'Hausverwaltung, Laden, Büro und so weiter'], ['bau', 'Baufirma', 'Rechnung ohne MwSt. nach § 13b']].map(([w, t, u]) => h('button.wahl', { 'aria-pressed': String(k.art === w), onclick: () => { k.art = w; zeichne(); } }, h('span', null, h('b', null, t), u && h('small', null, u))))); ust.hidden = k.art === 'privat'; };
  zeichne();
  return { titel: kid ? 'Kunde ändern' : 'Neuer Kunde', zurueck, menue: 'kunden', ohneMenue: !!rechnung, inhalt: [
    h('b', null, 'Was für ein Kunde ist es?'), arten, h('div.karte', null, feld(k, 'name', 'Name oder Firma'), feld(k, 'contact', 'Ansprechpartner (freiwillig)'), feld(k, 'street', 'Straße und Hausnummer'),
      h('div.reihe.ort', null, feld(k, 'zip', 'PLZ', { inputmode: 'numeric' }), feld(k, 'city', 'Ort')), feld(k, 'email', 'E-Mail (freiwillig)', { inputmode: 'email' }), ust),
    h('button.haupt.breit', { onclick: abfangen(async () => {
      if (!k.name || !k.street || !k.zip || !k.city) return toast('Name, Straße, PLZ und Ort werden für die Rechnung gebraucht.');
      if (k.art === 'privat') k.ustid = '';
      k.ustid = (k.ustid || '').replace(/\s/g, '').toUpperCase();
      if (k.ustid && !/^[A-Z]{2}[A-Z0-9]{6,12}$/.test(k.ustid)) return toast('Die USt-IdNr. sieht nicht richtig aus. Sie beginnt mit DE und hat 9 Ziffern.');
      Daten.setzen('customers', k); await Daten.speichern();
      if (rechnung && entwurf) { entwurf.customerId = k.id; if (schritt === 1) schritt = 2; }
      zeige(...zurueck);
    }) }, 'Speichern'),
    kid && !rechnung && h('button.breit.rot', { onclick: abfangen(async () => { if (await fragen('Kunde löschen?', 'Fertige Rechnungen bleiben erhalten.', 'Ja, löschen', 'rot')) { Daten.setzen('customers', { ...k, deleted: true }); await Daten.speichern(); zeige('kunden'); } }) }, 'Kunde löschen')] };
};

// ---------- Einstellungen ----------
SEITEN.mehr = () => ({ titel: 'Einstellungen', inhalt: [[['firma', 'Meine Firma', 'Adresse, Bank, Steuer, Logo'], ['leistungen', 'Meine Arbeiten und Preise', 'Die Knöpfe beim Rechnungschreiben'], ['konto', 'Mein Konto', 'Passwort ändern, abmelden'], ...(Daten.sitzung?.admin ? [['benutzer', 'Benutzer', 'Konten anlegen, sperren, ansehen']] : []), ['datei', 'Sicherungsdatei', 'Alles in einer Datei speichern oder zurückholen']]
  .map(([s, t, u]) => h('button.wahl', { onclick: () => zeige(s) }, h('span', null, h('b', null, t), h('small', null, u)), h('span', null, '›'))), backupZeile(), rechtFuss()] });

const ibanOk = i => /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(i) && [...(i.slice(4) + i.slice(0, 4)).replace(/[A-Z]/g, c => c.charCodeAt(0) - 55)].reduce((r, z) => (r * 10 + +z) % 97, 0) === 1;
SEITEN.firma = () => {
  const neu = !Daten.doc.company, jahr = new Date().getFullYear(), f = structuredClone(Daten.doc.company) || { rate: 19, dueDays: 14, startYear: jahr, startNr: 1 };
  if (f.startYear !== jahr) { f.startYear = jahr; f.startNr = 1; }
  f.dank ??= DANK;
  const bild = h('div'), zeigeLogo = () => bild.replaceChildren(...(f.logo ? [h('img', { id: 'logo', alt: 'Logo', src: 'data:image/jpeg;base64,' + f.logo.jpg }), h('button.rot', { onclick: () => { f.logo = null; zeigeLogo(); } }, 'Logo entfernen')] : [])); zeigeLogo();
  const klein = h('input', { type: 'checkbox', id: 'f-klein', checked: f.klein, onchange: e => { f.klein = e.target.checked; } });
  return { titel: 'Meine Firma', zurueck: [neu ? 'start' : 'mehr'], menue: 'mehr', ohneMenue: neu, inhalt: [
    h('div.karte', null, feld(f, 'name', 'Name der Firma'), feld(f, 'owner', 'Vor- und Nachname'), feld(f, 'street', 'Straße und Hausnummer'), h('div.reihe.ort', null, feld(f, 'zip', 'PLZ', { inputmode: 'numeric' }), feld(f, 'city', 'Ort')), feld(f, 'phone', 'Telefon', { inputmode: 'tel' }), feld(f, 'email', 'E-Mail', { inputmode: 'email' })),
    h('h2', null, 'Bank'), h('div.karte', null, feld(f, 'iban', 'IBAN'), feld(f, 'bank', 'Name der Bank'), feld(f, 'bic', 'BIC (freiwillig)'), feld(f, 'dueDays', 'Zahlungsziel in Tagen', { zahl: true })),
    h('h2', null, 'Steuer'), h('div.karte', null, feld(f, 'taxno', 'Steuernummer'), feld(f, 'ustid', 'USt-IdNr. (falls vorhanden)'), h('label.haken', null, klein, h('span', null, 'Kleinunternehmer (§ 19)', h('small', null, 'Dann steht nie MwSt. auf der Rechnung. Im Zweifel den Steuerberater fragen.'))), feld(f, 'freistellung', 'Freistellungsbescheinigung § 48b (falls vorhanden)', { hilfe: 'Nummer und „gültig bis“, so wie es auf der Rechnung stehen soll' })),
    h('h2', null, 'Rechnung'), h('div.karte', null, feld(f, 'startNr', `Mit welcher Nummer geht es ${jahr} los?`, { zahl: true, hilfe: `1 ergibt ${jahr}-001. Eine höhere Zahl nehmen, wenn dieses Jahr schon Rechnungen geschrieben wurden.` }),
      feld(f, 'prefix', 'Vorsatz vor der Rechnungsnummer (freiwillig)', { hilfe: `Meist leer lassen. Mit TEST heißt die nächste Rechnung zum Beispiel TEST-${jahr}-001.`, autocapitalize: 'characters' }),
      feld(f, 'dank', 'Dankesspruch unter der Rechnung', { typ: 'textarea', rows: 2, maxlength: 300, hilfe: 'Steht unten auf jeder neuen Rechnung. Leer lassen, wenn keiner gewünscht ist.' }),
      h('label', null, 'Logo (freiwillig)', h('input', { type: 'file', accept: 'image/*', id: 'f-logo', onchange: abfangen(async e => { const d = e.target.files[0]; if (d) { f.logo = await logoLesen(d); zeigeLogo(); } }) })), bild),
    h('button.haupt.riesig', { onclick: abfangen(async () => {
      f.iban = (f.iban || '').replace(/\s/g, '').toUpperCase(); f.ustid = (f.ustid || '').replace(/\s/g, '').toUpperCase();
      const m = !f.name ? 'Der Firmenname fehlt.' : !f.street || !f.zip || !f.city ? 'Die Adresse ist nicht vollständig.' : !f.taxno && !f.ustid ? 'Steuernummer oder USt-IdNr. muss auf jeder Rechnung stehen.' : !ibanOk(f.iban) ? 'Die IBAN stimmt nicht. Bitte noch einmal vergleichen.' : '';
      if (m) return toast(m);
      f.dank = (f.dank || '').trim();
      const fremd = [...f.dank.normalize('NFC')].find(c => c !== '\n' && !druckbar(c)); if (fremd) return toast(`Das Zeichen ${fremd} im Dankesspruch kann nicht gedruckt werden. Bitte herausnehmen.`);
      f.prefix = (f.prefix || '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 10);
      f.startNr = Math.max(1, Math.floor(f.startNr || 1)); f.dueDays = Math.floor(f.dueDays || 0); Daten.firma(f);
      if (!Daten.liste('services').length) [['Innenputz', 'm²'], ['Außenputz', 'm²'], ['Gipsputz glätten', 'm²'], ['Armierungsgewebe einspachteln', 'm²'], ['Eckschienen setzen', 'lfm'], ['Steinteppich verlegen', 'm²'], ['Steinteppich Treppenstufe', 'Stück'], ['Untergrund vorbereiten', 'm²'], ['Arbeitsstunden', 'Std.'], ['Material', 'pauschal'], ['Anfahrt', 'pauschal']].forEach(([text, unit]) => Daten.setzen('services', { id: 'start-' + text, text, unit, price: 0 }));
      await Daten.speichern(); toast('Gespeichert.'); zeige(neu ? 'start' : 'mehr');
    }) }, 'Speichern')] };
};
async function logoLesen(d) { // verkleinern und als JPEG auf weißem Grund ablegen
  const b = await createImageBitmap(d), m = Math.min(1, 600 / b.width, 300 / b.height), c = h('canvas', { width: Math.round(b.width * m), height: Math.round(b.height * m) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
  return { w: c.width, h: c.height, jpg: c.toDataURL('image/jpeg', .9).split(',')[1] };
}
SEITEN.leistungen = () => ({ titel: 'Arbeiten und Preise', zurueck: ['mehr'], menue: 'mehr', inhalt: [h('p', null, 'Der Preis ist nur ein Vorschlag. Beim Schreiben wird der letzte Preis des Kunden genommen.'),
  h('button.haupt.breit', { onclick: () => zeige('leistung') }, '+ Neue Arbeit'), h('br'),
  Daten.liste('services').map(s => h('button.wahl', { onclick: () => zeige('leistung', s.id) }, h('span', null, h('b', null, s.text)), h('span.betrag', null, s.price ? euro(Math.round(s.price * 100)) : 'ohne Preis', h('small', null, s.unit))))] });
SEITEN.leistung = sid => {
  const s = sid ? structuredClone(Daten.doc.services.find(x => x.id === sid)) : { id: id(), text: '', unit: 'm²', price: 0 };
  return { titel: sid ? 'Arbeit ändern' : 'Neue Arbeit', zurueck: ['leistungen'], menue: 'mehr', inhalt: [h('div.karte', null, feld(s, 'text', 'Bezeichnung'), h('label', null, 'Einheit', h('select', { id: 'f-unit', onchange: e => { s.unit = e.target.value; } }, Object.keys(EINHEITEN).map(u => h('option', { selected: u === s.unit }, u)))), feld(s, 'price', 'Preis in € (ohne MwSt.)', { zahl: true })),
    h('button.haupt.breit', { onclick: abfangen(async () => { if (!s.text) return toast('Bitte eine Bezeichnung eintragen.'); Daten.setzen('services', s); await Daten.speichern(); zeige('leistungen'); }) }, 'Speichern'),
    sid && h('button.breit.rot', { onclick: abfangen(async () => { Daten.setzen('services', { ...s, deleted: true }); await Daten.speichern(); zeige('leistungen'); }) }, 'Löschen')] };
};

SEITEN.datei = () => ({ titel: 'Sicherungsdatei', zurueck: ['mehr'], menue: 'mehr', inhalt: [h('p', null, 'Zusätzlich zum Online-Speicher kann man alles in einer Datei speichern, zum Beispiel für einen USB-Stick. Diese Datei ist nicht mit dem Passwort geschützt, also gut aufheben. Die Fotos der Belege sind nicht darin, dafür gibt es unter „Ausgaben“ die Datei für den Steuerberater.'),
  h('button.haupt.breit', { onclick: abfangen(async () => { const pdfs = {}; let fehlt = 0; for (const r of fertige()) try { pdfs[r.id] = bytesB64(await Daten.pdf(r)); } catch { fehlt++; } herunterladen(`Rechnungen-Sicherung-${isoTag()}.json`, JSON.stringify({ doc: Daten.doc, pdfs }), 'application/json'); if (fehlt) toast(`Gespeichert, aber ${fehlt} PDF-Dateien fehlen auf diesem Gerät.`); }) }, 'Sicherungsdatei speichern'),
  h('h2', null, 'Zurückholen'), h('p', null, 'Vorhandene Rechnungen gehen dabei nicht verloren, beides wird zusammengeführt.'),
  h('input', { type: 'file', accept: '.json,application/json', id: 'f-datei', 'aria-label': 'Sicherungsdatei auswählen', onchange: abfangen(async e => {
    const d = e.target.files[0]; if (!d) return; let j; try { j = JSON.parse(await d.text()); } catch { /* unten */ }
    if (!Array.isArray(j?.doc?.invoices)) throw new Error('Das ist keine Sicherungsdatei von diesem Programm.');
    Daten.doc = zusammen(Daten.doc, { ...LEER(), ...j.doc }); Daten.allesGeaendert(); await Daten.speichern(Object.entries(j.pdfs || {}).map(([k, v]) => [k, b64zuBytes(v)])); toast('Daten wurden zurückgeholt.'); zeige('start');
  }) })] });

// ---------- Neue Fassung ----------
// Bleibt das Programm tagelang offen, liefe es sonst mit einer alten Fassung weiter. Deshalb wird ab und zu nachgesehen, ob es eine
// neue gibt, und dann neu geladen. Nur auf Übersichtsseiten, damit nichts Eingetipptes verloren geht.
const Fassung = {
  bekannt: null, letzte: 0,
  async lesen() { return (await Promise.all(['app.js', 'belege.js', 'daten.js', 'rechnung.js', 'pdf.js', 'style.css'].map(async d => { const a = await fetch(d, { method: 'HEAD', cache: 'no-store' }); if (!a.ok) throw new Error(d); return a.headers.get('etag') || a.headers.get('last-modified') || ''; }))).join('|'); },
  stoert: () => !['start', 'rechnungen', 'ausgaben', 'kunden', 'mehr'].includes(jetzt[0]) || !!sichern || !!belegEntwurf || kiLaufend > 0 || kiHoltNach || $('#dlg').open || !!document.activeElement?.matches?.('input, textarea, select'),
  async pruefen(sofort) {
    if (window.VORSCHAU || !navigator.onLine || !sofort && Date.now() - this.letzte < 60000) return;
    this.letzte = Date.now(); const neu = await this.lesen();
    if (this.bekannt === null) this.bekannt = neu; else if (neu !== this.bekannt && !this.stoert()) location.reload();
  },
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) Fassung.pruefen().catch(() => {}); });
setInterval(() => Fassung.pruefen().catch(() => {}), 10 * 60000);

// ---------- Los geht's ----------
(async () => {
  await Daten.laden();
  try { history.replaceState({ s: ['start'] }, ''); } catch { /* egal */ }
  Daten.sitzung?.abgelaufen || await Promise.race([Daten.doc.company ? null : sync().catch(() => {}), new Promise(ok => setTimeout(ok, 6000))]);
  malen(); syncBald(500); Konto.kiHolen().catch(() => {}).then(kiNachholen).catch(console.warn); Fassung.pruefen(true).catch(() => {});
  if (!window.VORSCHAU && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(console.error);
})();
// Beim Wegklicken oder Bildschirm-Aus den angefangenen Entwurf sichern
document.addEventListener('visibilitychange', () => { if (document.hidden) sichern?.(); else syncBald(1000); });
