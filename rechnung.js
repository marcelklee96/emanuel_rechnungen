// Rechenregeln und E-Rechnung (ZUGFeRD / Factur-X, Profil EN 16931).
// Beträge werden immer in Cent gerechnet, damit keine Rundungsfehler entstehen.
'use strict';
const EINHEITEN = { 'm²': 'MTK', 'lfm': 'MTR', 'Std.': 'HUR', 'Tag': 'DAY', 'Stück': 'H87', 'pauschal': 'LS', 'kg': 'KGM', 'Liter': 'LTR', 'Sack': 'SA' };
const TEXT_13B = 'Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)';
const TEXT_19 = 'Umsatzsteuerfrei aufgrund der Kleinunternehmerregelung (§ 19 UStG)';

const zeileCent = p => {
  const x = Math.round((p.qty || 0) * 1000) * Math.round((p.price || 0) * 100) / 1000;
  return Math.sign(x) * Math.round(Math.abs(x)) || 0;
};
// S = normale MwSt., AE = § 13b, E = Kleinunternehmer
const steuerart = (firma, kunde) => firma.klein ? 'E' : kunde && kunde.art === 'bau' ? 'AE' : 'S';
function summen(r) {
  const satz = r.tax === 'S' ? r.rate : 0;
  const netto = r.items.reduce((s, p) => s + zeileCent(p), 0);
  const mwst = Math.sign(netto) * Math.round(Math.abs(netto) * satz / 100) || 0;
  return { satz, netto, mwst, brutto: netto + mwst };
}
const euro = cent => (cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const zahl = n => (n || 0).toLocaleString('de-DE', { maximumFractionDigits: 3 });
const datum = iso => iso ? iso.split('-').reverse().join('.') : '';
const zeitraum = r => r.from === r.to || !r.to ? datum(r.from) : `${datum(r.from)} bis ${datum(r.to)}`;

// Bei § 13b verlangt die E-Rechnung die USt-IdNr. des Kunden. Fehlt sie, entsteht eine normale PDF-Rechnung.
const eRechnungMoeglich = r => r.tax !== 'AE' || !!r.customer.ustid;

function rechnungXml(r) {
  const e = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const c = cent => (cent / 100).toFixed(2), d = iso => iso.replace(/-/g, '');
  const f = r.company, k = r.customer, s = summen(r), satz = s.satz.toFixed(2);
  const tag = (n, v) => v ? `<ram:${n}>${e(v)}</ram:${n}>` : '';
  const zeit = (n, iso) => `<ram:${n}><udt:DateTimeString format="102">${d(iso)}</udt:DateTimeString></ram:${n}>`;
  const adresse = a => `<ram:PostalTradeAddress>${tag('PostcodeCode', a.zip)}${tag('LineOne', a.street)}${tag('CityName', a.city)}<ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress>`;
  const grund = r.tax === 'AE' ? tag('ExemptionReason', TEXT_13B) : r.tax === 'E' ? tag('ExemptionReason', TEXT_19) : '';
  const ohne = x => x.replace(/\s/g, '');
  const zeilen = r.items.map((p, i) => `<ram:IncludedSupplyChainTradeLineItem>
<ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>
<ram:SpecifiedTradeProduct>${tag('Name', p.text)}</ram:SpecifiedTradeProduct>
<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${p.price.toFixed(2)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${EINHEITEN[p.unit] || 'C62'}">${+p.qty.toFixed(3)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
<ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${r.tax}</ram:CategoryCode><ram:RateApplicablePercent>${satz}</ram:RateApplicablePercent></ram:ApplicableTradeTax>
<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${c(zeileCent(p))}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>
</ram:IncludedSupplyChainTradeLineItem>`).join('\n');
  const notizen = hinweise(r).map(t => `<ram:IncludedNote>${tag('Content', t)}</ram:IncludedNote>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
<rsm:ExchangedDocument><ram:ID>${e(r.number)}</ram:ID><ram:TypeCode>${r.stornoOf ? 384 : 380}</ram:TypeCode>${zeit('IssueDateTime', r.date)}${notizen}</rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction>
${zeilen}
<ram:ApplicableHeaderTradeAgreement>
<ram:SellerTradeParty>${f.ustid ? '' : tag('ID', f.taxno)}${tag('Name', f.name)}<ram:DefinedTradeContact>${tag('PersonName', f.owner || f.name)}${f.phone ? `<ram:TelephoneUniversalCommunication>${tag('CompleteNumber', f.phone)}</ram:TelephoneUniversalCommunication>` : ''}${f.email ? `<ram:EmailURIUniversalCommunication>${tag('URIID', f.email)}</ram:EmailURIUniversalCommunication>` : ''}</ram:DefinedTradeContact>${adresse(f)}${f.taxno ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${e(f.taxno)}</ram:ID></ram:SpecifiedTaxRegistration>` : ''}${f.ustid ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${e(ohne(f.ustid))}</ram:ID></ram:SpecifiedTaxRegistration>` : ''}</ram:SellerTradeParty>
<ram:BuyerTradeParty>${tag('Name', k.name)}${k.contact ? `<ram:DefinedTradeContact>${tag('PersonName', k.contact)}</ram:DefinedTradeContact>` : ''}${adresse(k)}${k.ustid ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${e(ohne(k.ustid))}</ram:ID></ram:SpecifiedTaxRegistration>` : ''}</ram:BuyerTradeParty>
${r.order ? `<ram:BuyerOrderReferencedDocument>${tag('IssuerAssignedID', r.order)}</ram:BuyerOrderReferencedDocument>` : ''}
</ram:ApplicableHeaderTradeAgreement>
<ram:ApplicableHeaderTradeDelivery><ram:ActualDeliverySupplyChainEvent>${zeit('OccurrenceDateTime', r.to || r.from)}</ram:ActualDeliverySupplyChainEvent></ram:ApplicableHeaderTradeDelivery>
<ram:ApplicableHeaderTradeSettlement>
${tag('PaymentReference', r.number)}<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${e(ohne(f.iban))}</ram:IBANID>${tag('AccountName', f.owner || f.name)}</ram:PayeePartyCreditorFinancialAccount></ram:SpecifiedTradeSettlementPaymentMeans>
<ram:ApplicableTradeTax><ram:CalculatedAmount>${c(s.mwst)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>${grund}<ram:BasisAmount>${c(s.netto)}</ram:BasisAmount><ram:CategoryCode>${r.tax}</ram:CategoryCode><ram:RateApplicablePercent>${satz}</ram:RateApplicablePercent></ram:ApplicableTradeTax>
<ram:BillingSpecifiedPeriod>${zeit('StartDateTime', r.from)}${zeit('EndDateTime', r.to || r.from)}</ram:BillingSpecifiedPeriod>
<ram:SpecifiedTradePaymentTerms>${tag('Description', zahlungstext(r))}${r.stornoOf ? '' : zeit('DueDateDateTime', r.due)}</ram:SpecifiedTradePaymentTerms>
<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${c(s.netto)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${c(s.netto)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${c(s.mwst)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${c(s.brutto)}</ram:GrandTotalAmount><ram:DuePayableAmount>${c(s.brutto)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>
${r.stornoOf ? `<ram:InvoiceReferencedDocument>${tag('IssuerAssignedID', r.stornoOf)}<ram:FormattedIssueDateTime><qdt:DateTimeString xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" format="102">${d(r.stornoDate)}</qdt:DateTimeString></ram:FormattedIssueDateTime></ram:InvoiceReferencedDocument>` : ''}
</ram:ApplicableHeaderTradeSettlement>
</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;
}

const zahlungstext = r => r.stornoOf ? `Storno zur Rechnung ${r.stornoOf} vom ${datum(r.stornoDate)}. Der Betrag ist nicht zu zahlen.`
  : `Zahlbar bis ${datum(r.due)} ohne Abzug. Bitte die Rechnungsnummer ${r.number} angeben.`;

// Dankesspruch unter der Rechnung, änderbar unter „Meine Firma“. Leer heißt: keiner.
const DANK = 'Vielen Dank für Ihr Vertrauen und die gute Zusammenarbeit!';

// Pflichthinweise, die unter den Summen stehen
function hinweise(r) {
  const t = [], f = r.company;
  if (r.site) t.push('Baustelle: ' + r.site);
  if (r.tax === 'AE') t.push(TEXT_13B + '.');
  if (r.tax === 'E') t.push(TEXT_19 + '.');
  if (r.stornoOf) return t;
  if (r.labor > 0) t.push(`Im Gesamtbetrag sind ${euro(Math.round(r.labor * 100))} Arbeitskosten${r.tax === 'S' ? ' einschließlich Mehrwertsteuer' : ''} enthalten (§ 35a EStG).`);
  if (r.customer.art === 'privat') t.push('Diese Rechnung ist nach § 14b UStG zwei Jahre lang aufzubewahren.');
  if (f.freistellung && r.customer.art !== 'privat') t.push('Freistellungsbescheinigung nach § 48b EStG liegt vor: ' + f.freistellung);
  if (r.note) t.push(r.note);
  return t;
}
