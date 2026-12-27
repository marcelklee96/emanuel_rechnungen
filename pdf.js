// Kleiner eigener PDF-Schreiber (PDF/A-3b mit eingebetteter E-Rechnung). Braucht keine fremde Bibliothek.
'use strict';
const PDF_W = 595.28, PDF_H = 841.89;
const b64zuBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const textBytes = s => new TextEncoder().encode(s);
async function packen(b) {
  if (typeof CompressionStream === 'undefined') return null;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
const glyph = (f, ch) => { const c = ch.codePointAt(0); return f.cmap[c] ?? f.cmap[ch.normalize('NFD').codePointAt(0)] ?? f.cmap[63]; };
const druckbar = ch => window.FONTS.regular.cmap[ch.codePointAt(0)] !== undefined;
const breite = (t, gr, f) => { let w = 0; for (const ch of t) w += f.w[glyph(f, ch)]; return w * gr / 1000; };
function umbrechen(text, max, gr, f) {
  const out = [];
  for (const absatz of String(text).normalize('NFC').split('\n')) {
    let z = '';
    for (let w of absatz.split(/[ \t]+/)) {
      while (breite(w, gr, f) > max) { // sehr lange Wörter hart trennen
        let n = 1; while (breite(w.slice(0, n + 1), gr, f) <= max) n++;
        if (z) { out.push(z); z = ''; }
        out.push(w.slice(0, n)); w = w.slice(n);
      }
      const v = z ? z + ' ' + w : w;
      if (breite(v, gr, f) > max) { out.push(z); z = w; } else z = v;
    }
    out.push(z);
  }
  return out;
}

async function rechnungPdf(r) {
  const F = window.FONTS, R = F.regular, B = F.bold, f = r.company, k = r.customer, s = summen(r);
  const L = 57, RE = PDF_W - 48, seiten = [];
  let ops, y;
  const n = x => +x.toFixed(2);
  const T = (t, x, yy, gr = 10, font = R, farbe = 0.1, rechts) => {
    t = String(t).normalize('NFC'); if (!t) return;
    if (rechts) x -= breite(t, gr, font);
    let hex = ''; for (const ch of t) hex += glyph(font, ch).toString(16).padStart(4, '0');
    ops.push(`BT ${farbe} g /${font === B ? 'F2' : 'F1'} ${gr} Tf ${n(x)} ${n(PDF_H - yy)} Td <${hex}> Tj ET`);
  };
  const linie = (x1, x2, yy, st = .6, g = .6) => ops.push(`${st} w ${g} G ${n(x1)} ${n(PDF_H - yy)} m ${n(x2)} ${n(PDF_H - yy)} l S`);
  const feld = (x, yy, w, h, g) => ops.push(`${g} g ${n(x)} ${n(PDF_H - yy - h)} ${n(w)} ${n(h)} re f`);
  const UNTEN = 742;
  const neueSeite = () => { ops = []; seiten.push(ops); y = 60; };
  const kopfzeile = () => {
    feld(L - 5, y - 13, RE - L + 10, 20, .92);
    T('Pos.', L, y, 9, B); T('Leistung', L + 30, y, 9, B); T('Menge', 372, y, 9, B, .1, 1);
    T('Einheit', 380, y, 9, B); T('Preis', 477, y, 9, B, .1, 1); T('Gesamt', RE, y, 9, B, .1, 1); y += 22;
  };
  const platz = (h, tabelle) => { if (y + h > UNTEN) { neueSeite(); T(`${r.stornoOf ? 'Stornorechnung' : 'Rechnung'} ${r.number}, Fortsetzung`, L, y, 9, R, .35); y += 28; if (tabelle) kopfzeile(); } };

  neueSeite();
  // Kopf mit Firma oder Logo
  let logo = null;
  if (f.logo) {
    logo = f.logo; const m = Math.min(190 / logo.w, 62 / logo.h), w = logo.w * m, h = logo.h * m;
    ops.push(`q ${n(w)} 0 0 ${n(h)} ${n(RE - w)} ${n(PDF_H - 40 - h)} cm /Im1 Do Q`);
  } else umbrechen(f.name, 330, 17, B).forEach((z, i) => T(z, RE, 58 + i * 20, 17, B, .1, 1));
  // Anschriftfeld für Fensterumschlag
  T(umbrechen([f.name, f.street, `${f.zip} ${f.city}`].join(' · '), 245, 7, R)[0], L, 137, 7, R, .35);
  let ay = 155;
  const an = [...umbrechen(k.name, 240, 11, B).map(z => [z, B]), ...(k.contact ? [[k.contact, R]] : []), [k.street, R], [`${k.zip} ${k.city}`, R]];
  for (const [z, fo] of an) { T(z, L, ay, 11, fo); ay += 15; }
  // Angaben rechts
  const info = [['Rechnungsnummer', r.number, B], ['Rechnungsdatum', datum(r.date)], [r.from === r.to || !r.to ? 'Leistungsdatum' : 'Leistungszeitraum', zeitraum(r)]];
  if (r.order) info.push(['Ihr Auftrag', r.order]);
  if (k.ustid) info.push(['Ihre USt-IdNr.', k.ustid]);
  let iy = 155;
  for (const [a, b, fo] of info) { T(a, 335, iy, 9, R, .35); for (const z of umbrechen(b, RE - 425, 9, fo || R)) { T(z, 425, iy, 9, fo || R); iy += 14; } }
  y = Math.max(ay, iy, 240) + 22;
  T(r.stornoOf ? 'Stornorechnung' : 'Rechnung', L, y, 20, B); y += 20;
  if (r.stornoOf) { T(`zur Rechnung ${r.stornoOf} vom ${datum(r.stornoDate)}`, L, y, 10.5); y += 16; }
  if (r.site) for (const z of umbrechen('Baustelle: ' + r.site, RE - L, 10.5, R)) { T(z, L, y, 10.5); y += 15; }
  y += 18; kopfzeile();
  r.items.forEach((p, i) => {
    const zz = umbrechen(p.text, 238, 10, R); platz(Math.min(zz.length * 13 + 10, 400), true);
    T(i + 1, L, y); T(zahl(p.qty), 372, y, 10, R, .1, 1); T(p.unit, 380, y);
    T(euro(Math.round(p.price * 100)), 477, y, 10, R, .1, 1); T(euro(zeileCent(p)), RE, y, 10, R, .1, 1);
    for (const z of zz) { platz(13, true); T(z, L + 30, y); y += 13; }
    y -= 5; linie(L - 5, RE + 5, y, .4, .8); y += 15;
  });
  // Summen
  platz(80); y += 6;
  const zeile = (a, b, fo = R, gr = 10.5) => { T(a, 335, y, gr, fo); T(b, RE, y, gr, fo, .1, 1); y += 17; };
  if (r.tax === 'S') { zeile('Nettobetrag', euro(s.netto)); zeile(`zzgl. ${zahl(s.satz)} % MwSt.`, euro(s.mwst)); }
  linie(335, RE, y - 9, 1, .1); y += 8; zeile('Rechnungsbetrag', euro(s.brutto), B, 12.5);
  y += 16;
  const unten = [[zahlungstext(r), r.stornoOf ? R : B], ...hinweise(r).filter(t => !t.startsWith('Baustelle: ')).map(t => [t, R])];
  for (const [t, fo] of unten) { const zz = umbrechen(t, RE - L, 10, fo); for (const z of zz) { platz(14); T(z, L, y, 10, fo); y += 14; } y += 5; }
  if (f.dank && !r.stornoOf) { // bleibt als Block zusammen
    const zz = umbrechen(f.dank, RE - L, 10.5, R); platz(8 + zz.length * 15); y += 8;
    for (const z of zz) { T(z, L, y, 10.5); y += 15; }
  }
  // Fußzeile auf jeder Seite
  const fuss = [[f.name, f.owner && f.owner !== f.name ? 'Inhaber: ' + f.owner : '', f.street, `${f.zip} ${f.city}`], [f.phone && 'Tel. ' + f.phone, f.email, f.taxno && 'Steuernummer ' + f.taxno, f.ustid && 'USt-IdNr. ' + f.ustid], [f.bank, 'IBAN ' + f.iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 '), f.bic && 'BIC ' + f.bic]];
  seiten.forEach((o, i) => {
    ops = o; linie(L, RE, 768);
    fuss.forEach((sp, j) => sp.filter(Boolean).forEach((z, q) => T(umbrechen(z, [165, 150, 172][j], 7.5, R)[0], [L, 226, 380][j], 780 + q * 10.5, 7.5, R, .3)));
    if (seiten.length > 1) T(`Seite ${i + 1} von ${seiten.length}`, RE, 762, 7.5, R, .35, 1);
  });

  // ---- Datei zusammensetzen ----
  const obj = [null], neu = () => obj.push(null) - 1;
  const strom = async (id, dict, daten, zu = true) => { const z = zu && await packen(daten); obj[id] = [`<<${dict}${z ? '/Filter/FlateDecode' : ''}/Length ${(z || daten).length}>>\nstream\n`, z || daten, '\nendstream']; };
  const jetzt = new Date(), iso = jetzt.toISOString().slice(0, 19) + 'Z', pd = `(D:${iso.replace(/\D/g, '')}Z)`;
  const hexText = t => { let h = 'FEFF'; for (let i = 0; i < t.length; i++) h += t.charCodeAt(i).toString(16).padStart(4, '0'); return `<${h}>`; };
  const kat = neu(), baum = neu(), infoId = neu(), meta = neu(), icc = neu();
  const fontObj = async (q, tagName) => {
    const [a, c, d, ff, u] = [neu(), neu(), neu(), neu(), neu()], name = tagName + '+' + q.name;
    obj[a] = [`<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H/DescendantFonts[${c} 0 R]/ToUnicode ${u} 0 R>>`];
    obj[c] = [`<</Type/Font/Subtype/CIDFontType2/BaseFont/${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${d} 0 R/CIDToGIDMap/Identity/W[0[${q.w.join(' ')}]]>>`];
    obj[d] = [`<</Type/FontDescriptor/FontName/${name}/Flags 4/FontBBox[${q.bbox.join(' ')}]/ItalicAngle 0/Ascent ${q.asc}/Descent ${q.desc}/CapHeight ${q.cap}/StemV ${q === B ? 140 : 80}/FontFile2 ${ff} 0 R>>`];
    const ttf = b64zuBytes(q.ttf); await strom(ff, `/Length1 ${ttf.length}`, ttf);
    const h4 = x => (+x).toString(16).padStart(4, '0'), seen = new Set(), paare = Object.entries(q.cmap).filter(([, g]) => !seen.has(g) && seen.add(g)).map(([c2, g]) => `<${h4(g)}> <${h4(c2)}>`), bl = [];
    for (let i = 0; i < paare.length; i += 100) { const t = paare.slice(i, i + 100); bl.push(`${t.length} beginbfchar\n${t.join('\n')}\nendbfchar`); }
    await strom(u, '', textBytes(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo <</Registry(Adobe)/Ordering(UCS)/Supplement 0>> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n${bl.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`));
    return a;
  };
  const f1 = await fontObj(R, 'RECHNA'), f2 = await fontObj(B, 'RECHNB');
  let im = 0;
  if (logo) { im = neu(); await strom(im, `/Type/XObject/Subtype/Image/Width ${logo.w}/Height ${logo.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, b64zuBytes(logo.jpg), false); }
  const kinder = [];
  for (const o of seiten) {
    const p = neu(), c = neu(); kinder.push(`${p} 0 R`);
    obj[p] = [`<</Type/Page/Parent ${baum} 0 R/MediaBox[0 0 ${PDF_W} ${PDF_H}]/Contents ${c} 0 R/Resources<</Font<</F1 ${f1} 0 R/F2 ${f2} 0 R>>${im ? `/XObject<</Im1 ${im} 0 R>>` : ''}>>>>`];
    await strom(c, '', textBytes(o.join('\n')));
  }
  obj[baum] = [`<</Type/Pages/Kids[${kinder.join(' ')}]/Count ${kinder.length}>>`];
  const titel = `${r.stornoOf ? 'Stornorechnung' : 'Rechnung'} ${r.number}`, werk = 'Rechnungsprogramm';
  obj[infoId] = [`<</Title${hexText(titel)}/Producer(${werk})/Creator(${werk})/CreationDate${pd}/ModDate${pd}>>`];
  await strom(icc, '/N 3', b64zuBytes(F.icc));
  let anhang = '';
  const mitXml = eRechnungMoeglich(r);
  if (mitXml) {
    const ef = neu(), fs = neu(), xml = textBytes(rechnungXml(r));
    await strom(ef, `/Type/EmbeddedFile/Subtype/text#2Fxml/Params<</Size ${xml.length}/ModDate${pd}>>`, xml);
    obj[fs] = [`<</Type/Filespec/F(factur-x.xml)/UF(factur-x.xml)/Desc(E-Rechnung)/AFRelationship/Alternative/EF<</F ${ef} 0 R/UF ${ef} 0 R>>>>`];
    anhang = `/AF[${fs} 0 R]/Names<</EmbeddedFiles<</Names[(factur-x.xml) ${fs} 0 R]>>>>`;
  }
  const prop = (a, b) => `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${a}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${b}</pdfaProperty:description></rdf:li>`;
  const fx = mitXml ? `<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>factur-x.xml</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>EN 16931</fx:ConformanceLevel></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#"><pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema><pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>${prop('DocumentFileName', 'name of the embedded XML invoice file')}${prop('DocumentType', 'INVOICE')}${prop('Version', 'The actual version of the Factur-X XML schema')}${prop('ConformanceLevel', 'The conformance level of the embedded Factur-X data')}</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>` : '';
  await strom(meta, '/Type/Metadata/Subtype/XML', textBytes(`<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${titel}</rdf:li></rdf:Alt></dc:title><pdf:Producer>${werk}</pdf:Producer><xmp:CreatorTool>${werk}</xmp:CreatorTool><xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate></rdf:Description>
${fx}</rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`), false);
  obj[kat] = [`<</Type/Catalog/Version/1.7/Pages ${baum} 0 R/Metadata ${meta} 0 R/Lang(de-DE)/OutputIntents[<</Type/OutputIntent/S/GTS_PDFA1/OutputConditionIdentifier(sRGB)/Info(sRGB)/DestOutputProfile ${icc} 0 R>>]${anhang}>>`];

  const teile = []; let pos = 0; const add = t => { const b = typeof t === 'string' ? textBytes(t) : t; teile.push(b); pos += b.length; };
  add('%PDF-1.7\n%'); add(new Uint8Array([226, 227, 207, 211, 10]));
  const ab = [];
  for (let i = 1; i < obj.length; i++) { ab[i] = pos; add(`${i} 0 obj\n`); obj[i].forEach(add); add('\nendobj\n'); }
  const xref = pos, id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  add(`xref\n0 ${obj.length}\n0000000000 65535 f \n${ab.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${obj.length}/Root ${kat} 0 R/Info ${infoId} 0 R/ID[<${id}><${id}>]>>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(pos); let o = 0; for (const t of teile) { out.set(t, o); o += t.length; }
  return out;
}
