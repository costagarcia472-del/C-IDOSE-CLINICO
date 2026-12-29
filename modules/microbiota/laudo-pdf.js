'use strict';
// Gerador mínimo de PDF (A4, Helvetica, WinAnsi) — offline, sem bibliotecas. Só texto e rectângulos; sem emojis.
const W = 595, H = 842, M = 40;
const clean = s => String(s == null ? '' : s).replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, '...').replace(/\u203A/g, '>').replace(/\u00B7/g, '.').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
const esc = s => clean(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const COL = { S: [0.12, 0.48, 0.30], I: [0.91, 0.63, 0.04], R: [0.78, 0.16, 0.23] };
class Doc {
  constructor() { this.pages = []; this.newPage(); }
  newPage() { this.cur = []; this.pages.push(this.cur); this.y = H - M; }
  need(h) { if (this.y - h < M + 24) this.newPage(); }
  text(x, y, s, size, bold, rgb) { this.cur.push((rgb ? rgb.join(' ') + ' rg ' : '0.12 0.16 0.2 rg ') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + x + ' ' + y + ' Td (' + esc(s) + ') Tj ET'); }
  rect(x, y, w, h, rgb, stroke) { this.cur.push(rgb.join(' ') + (stroke ? ' RG ' + x + ' ' + y + ' ' + w + ' ' + h + ' re S' : ' rg ' + x + ' ' + y + ' ' + w + ' ' + h + ' re f')); }
  line(s, size, bold, indent) { this.need(size + 5); this.y -= size + 3; this.text(M + (indent || 0), this.y, s, size, bold); }
  wrap(s, size, bold, indent, maxChars) { const words = clean(s).split(/\s+/), max = maxChars || 95; let l = ''; words.forEach(w => { if ((l + ' ' + w).trim().length > max) { this.line(l, size, bold, indent); l = w; } else l = (l + ' ' + w).trim(); }); if (l) this.line(l, size, bold, indent); }
  gap(n) { this.y -= n; }
  build() {
    const objs = []; const add = b => { objs.push(b); return objs.length; };
    const cat = add(''), pgs = add(''), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); const kids = [];
    this.pages.forEach((c, i) => { const body = c.join('\n') + '\n0.4 0.45 0.5 rg BT /F1 9 Tf ' + (W - M - 60) + ' 24 Td (Página ' + (i + 1) + ' de ' + this.pages.length + ') Tj ET'; const cs = add('<< /Length ' + Buffer.byteLength(body, 'latin1') + ' >>\nstream\n' + body + '\nendstream'); kids.push(add('<< /Type /Page /Parent ' + pgs + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> >> /Contents ' + cs + ' 0 R >>')); });
    objs[cat - 1] = '<< /Type /Catalog /Pages ' + pgs + ' 0 R >>'; objs[pgs - 1] = '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.map(k => k + ' 0 R').join(' ') + '] >>';
    const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')], off = []; let pos = parts[0].length;
    objs.forEach((o, i) => { const b = Buffer.from((i + 1) + ' 0 obj\n' + o + '\nendobj\n', 'latin1'); off.push(pos); pos += b.length; parts.push(b); });
    let x = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''); x += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + cat + ' 0 R >>\nstartxref\n' + pos + '\n%%EOF\n'; parts.push(Buffer.from(x, 'latin1')); return Buffer.concat(parts);
  }
}
// laudo: { hospital, patient:{name,process,ageLabel,sex,service,bed}, culture, idents:[{organism,method,ufc,growth,markers,obs,abg:[{antibiotic,result,mic,unit}]}], alerts:[], validatedBy, validatedAt }
function laudoPdf(L) {
  const d = new Doc(), c = L.culture, P = L.patient || {}, fd = s => s ? String(s).replace('T', ' ').slice(0, 16) : '-';
  d.rect(M, H - M - 4, W - 2 * M, 2, [0.08, 0.40, 0.66]); d.gap(6); d.line(L.hospital || 'CÉIDOSE', 15, true); d.line('LAUDO DE CULTURA E ANTIBIOGRAMA', 12, true); d.gap(4);
  d.line('Doente: ' + P.name + '   Processo: ' + (P.process || '-') + '   Idade: ' + (P.ageLabel || '-') + (P.sex ? '   Sexo: ' + P.sex : ''), 10); d.line('Serviço: ' + (c.service || '-') + '   Cama: ' + (c.bed || '-'), 10); d.gap(4);
  d.line('Amostra: ' + c.sampleType + (c.site ? ' (' + c.site + ')' : '') + '   Colheita: ' + fd(c.collectedAt), 10); d.line('Sementeira: ' + fd(c.seededAt) + ' por ' + (c.seededBy || '-') + '   Meios: ' + (c.meios || []).join(', '), 10); d.line('Incubação prevista: ' + (c.incubH || '-') + ' h', 10); d.gap(6);
  if (L.alerts && L.alerts.length) { d.need(30); d.rect(M, d.y - 22, W - 2 * M, 20, [0.99, 0.92, 0.93]); d.y -= 15; d.text(M + 6, d.y, 'ALERTAS: ' + L.alerts.map(a => a.type).join(', '), 10, true, [0.78, 0.16, 0.23]); d.gap(10); }
  L.idents.forEach((it, n) => {
    d.gap(6); d.need(60);
    if (it.growth === 'sem_crescimento') { d.line((n + 1) + '. SEM CRESCIMENTO bacteriano no(s) meio(s) semeado(s).', 11, true); if (it.obs) d.wrap('Obs.: ' + it.obs, 9, false, 10); return; }
    d.line((n + 1) + '. ' + (it.growth === 'contaminacao' ? 'Provável contaminação: ' : '') + it.organism, 11, true); d.line('Método: ' + (it.method || '-') + (it.ufc != null ? '   UFC/mL: ' + it.ufc : '') + (it.markers && it.markers.length ? '   Marcadores: ' + it.markers.join(', ') : ''), 9, false, 10); if (it.obs) d.wrap('Obs.: ' + it.obs, 9, false, 10, 90);
    if (!it.abg.length) { d.line(it.abgNa ? 'Antibiograma não aplicável.' : 'Sem antibiograma.', 9, false, 10); return; }
    d.gap(3); d.need(18); d.y -= 12; d.rect(M, d.y - 3, W - 2 * M, 14, [0.93, 0.95, 0.97]); d.text(M + 6, d.y, 'Antibiótico', 9, true); d.text(M + 250, d.y, 'Resultado', 9, true); d.text(M + 330, d.y, 'CIM', 9, true); d.gap(3);
    it.abg.forEach(a => { d.need(16); d.y -= 15; d.text(M + 6, d.y, a.antibiotic + (a.class ? '' : ''), 9); const col = COL[a.result]; d.rect(M + 250, d.y - 3, 22, 12, col); d.text(M + 257, d.y, a.result, 9, true, a.result === 'I' ? [0.1, 0.1, 0.1] : [1, 1, 1]); d.text(M + 330, d.y, a.mic ? a.mic + (a.unit ? ' ' + a.unit : '') : '-', 9); });
  });
  d.gap(12); d.need(60); d.line('S = sensível   I = intermédio / sensível com exposicao aumentada   R = resistente', 8); d.line('Interpretação S/I/R registada pelo laboratorio (norma de referencia definida pelo laboratorio).', 8); d.gap(6);
  d.line('Validado por: ' + (L.validatedBy || '-') + '   em ' + fd(L.validatedAt), 10, true); d.line('Documento gerado pelo CÉIDOSE. Não substitui a avaliação clínica.', 8);
  return d.build();
}
module.exports = { laudoPdf, Doc };
