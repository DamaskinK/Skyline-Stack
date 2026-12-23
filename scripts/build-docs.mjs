// S0018, S0043: builds the course documentation: scripts/docs/*.html (the texts) -> docs/dokumentacia/*.docx (Word) -> *.pdf, saved by Word, so both look the same.
//   node scripts/build-docs.mjs [name ...]      (npm run docs; default: all three documents)
// Chrome reads the pages (scripts/docs/doc.js numbers the figures), measures pictures and columns as printed and draws the SVG diagrams; this file writes them as WordprocessingML
// in the form of the course's sample (Calibri, FEI | KPI above, page number below, contents and list of figures as Word fields). Microsoft Word for Mac then fills the
// fields (page numbers), saves the .docx and exports the PDF. Without Word the .docx is still written, with empty contents (in Word: select all, F9).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const SRC = resolve('scripts/docs'), OUT = resolve('docs/dokumentacia'), DOCS = ['pouzivatelska-prirucka', 'systemova-prirucka', 'zdrojove-texty'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : DOCS;
const TEXT_MM = 163, MARGIN = { top: 25, bottom: 23, left: 25, right: 22 }, tw = (mm) => Math.round(mm * 56.6929), TEXT = tw(TEXT_MM);

// ── reading a page: a list of blocks, each with its runs of text ──
function readPage() {
  const runs = (el, f = {}) => {
    const out = [];
    for (const n of el.childNodes) {
      if (n.nodeType === 3) { out.push({ ...f, t: n.data }); continue; }
      if (n.nodeType !== 1 || /^(UL|OL|TABLE|FIGURE|PRE|SCRIPT)$/.test(n.tagName)) continue;
      const g = { ...f }, T = n.tagName;
      if (T === 'BR') { out.push({ br: 1 }); continue; }
      if (T === 'B' || T === 'STRONG') g.b = 1; else if (T === 'I' || T === 'EM') g.i = 1; else if (T === 'CODE') g.code = 1; else if (T === 'KBD') g.kbd = 1; else if (T === 'SUB') g.sub = 1; else if (T === 'SUP') g.sup = 1;
      if (n.dataset.fig) g.to = n.dataset.fig; else if (T === 'A' && n.getAttribute('href')?.startsWith('#')) g.to = n.getAttribute('href').slice(1);
      if (n.classList.contains('n')) g.right = 1;
      out.push(...runs(n, g));
    }
    return out;
  };
  // white space as HTML shows it: one blank between words, none at the ends of a line
  const tidy = (rs) => {
    let gap = true; const out = [];
    for (const r of rs) { if (r.br) { if (out.length && out.at(-1).t) out.at(-1).t = out.at(-1).t.replace(/ $/, ''); out.push(r); gap = true; continue; } let t = r.t.replace(/[ \t\r\n]+/g, ' '); if (gap) t = t.replace(/^ /, ''); if (!t) continue; gap = t.endsWith(' '); out.push({ ...r, t }); }
    if (out.at(-1)?.t) out.at(-1).t = out.at(-1).t.replace(/ $/, ''); return out.filter((r) => r.br || r.t);
  };
  const blocks = [];
  const list = (el, lvl) => {
    const kind = el.classList.contains('bib') ? 'bib' : el.tagName === 'OL' ? 'ol' : 'ul', id = (window.__lists = (window.__lists ?? 0) + 1);
    for (const li of el.children) { blocks.push({ k: 'li', kind, lvl, list: id, runs: tidy(runs(li)) }); for (const s of li.children) if (/^(UL|OL)$/.test(s.tagName)) list(s, lvl + 1); }
  };
  for (const el of document.body.children) {
    const T = el.tagName, c = el.classList;
    if (T === 'SCRIPT' || c.contains('doctitle')) continue;
    if (c.contains('title-page')) { const q = (s) => el.querySelector(s).textContent.trim(), foot = [...el.querySelectorAll('.foot span')].map((s) => s.textContent.trim()); blocks.push({ k: 'title', school: el.querySelector('.school').innerHTML.split(/<br>/).map((s) => s.trim()), project: q('.project'), subject: q('.subject'), kind: q('.kind'), foot }); continue; }
    if (el.id === 'toc' || el.id === 'lof') { blocks.push({ k: el.id }); continue; }
    if (/^H[1-4]$/.test(T)) blocks.push({ k: 'h', lvl: +T[1], id: el.id, toc: el.dataset.notoc === undefined, brk: T === 'H1' && getComputedStyle(el).breakBefore === 'page', runs: tidy(runs(el)) });
    else if (T === 'P') blocks.push({ k: 'p', runs: tidy(runs(el)) });
    else if (T === 'UL' || T === 'OL') list(el, 0);
    else if (T === 'FIGURE') blocks.push({ k: 'fig', id: el.id, cap: el.querySelector('figcaption').textContent.replace(/^Obr\. \d+ /, ''), imgs: [...el.querySelectorAll('img')].map((m) => { const r = m.getBoundingClientRect(); return { src: m.getAttribute('src'), w: r.width, h: r.height }; }) });
    else if (T === 'TABLE') {
      const rows = [...el.rows], W = el.getBoundingClientRect().width;
      blocks.push({ k: 'table', cap: el.caption ? tidy(runs(el.caption)) : null, cols: [...rows[0].cells].map((d) => d.getBoundingClientRect().width / W), rows: rows.map((r) => [...r.cells].map((d) => ({ th: d.tagName === 'TH', span: d.colSpan, runs: tidy(runs(d)) }))) });
    } else if (c.contains('formula')) blocks.push({ k: 'formula', runs: tidy(runs(el)) });
    else if (T === 'PRE') {
      const rows = [...el.querySelectorAll('.row')];
      blocks.push({ k: 'code', lines: rows.length ? rows.map((r) => ({ n: r.querySelector('.ln').textContent, c: !!r.querySelector('.c'), t: [...r.childNodes].filter((n) => !n.classList?.contains('ln')).map((n) => n.textContent).join('') })) : el.textContent.replace(/\n$/, '').split('\n').map((t) => ({ t })) });
    } else throw new Error(`no rule for <${T.toLowerCase()} class="${el.className}">`);
  }
  return { title: document.title, blocks };
}

// ── writing WordprocessingML ──
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (t) => `<w:t xml:space="preserve">${esc(t)}</w:t>`;
const run = (t, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${text(t)}</w:r>`;
const field = (instr, shown, pr = '') => { const R = pr ? `<w:rPr>${pr}</w:rPr>` : ''; return `<w:r>${R}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${R}<w:instrText xml:space="preserve"> ${esc(instr)} </w:instrText></w:r><w:r>${R}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${R}<w:t>${shown}</w:t></w:r><w:r>${R}<w:fldChar w:fldCharType="end"/></w:r>`; };
const runXml = (r) => {
  if (r.br) return '<w:r><w:br/></w:r>';
  const pr = `${r.code ? '<w:rStyle w:val="Kod"/>' : r.kbd ? '<w:rStyle w:val="Klaves"/>' : ''}${r.b ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}${r.sub ? '<w:vertAlign w:val="subscript"/>' : r.sup ? '<w:vertAlign w:val="superscript"/>' : ''}`;
  const x = run(r.to ? r.t.replace('Obr. ', 'Obr.\u00a0') : r.t, pr); return r.to ? `<w:hyperlink w:anchor="${mark(r.to)}" w:history="1">${x}</w:hyperlink>` : x;
};
const mark = (id) => `m_${id.replace(/[^A-Za-z0-9]/g, '_')}`.slice(0, 40);
const para = (style, inner, pr = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${pr}</w:pPr>${inner}</w:p>`;
let markId = 0;
const marked = (id, inner) => { if (!id) return inner; const n = ++markId; return `<w:bookmarkStart w:id="${n}" w:name="${mark(id)}"/>${inner}<w:bookmarkEnd w:id="${n}"/>`; };

function body(blocks, pics) {
  const out = [], nums = new Map(); let fig = 0, tab = 0, pic = 0, prev = '';
  const num = (b) => { if (b.kind === 'ul') return 1; if (b.kind === 'bib') return 2; if (!nums.has(b.list)) nums.set(b.list, 3 + nums.size); return nums.get(b.list); };
  for (const b of blocks) {
    if (b.k === 'title') {
      const [year, , , name, teacher] = b.foot;
      out.push(...b.school.map((s) => para('Titul', run(s))), para('Titul', run(b.project, '<w:sz w:val="36"/>'), `<w:spacing w:before="${tw(88)}" w:after="60"/>`), para('Titul', run(b.subject)), para('Titul', run(b.kind), '<w:spacing w:before="480"/>'),
        para('TitulPata', `${run(year)}<w:r><w:tab/></w:r>${run(`Autor: ${name}`)}`, `<w:spacing w:before="${tw(84)}"/>`), para('TitulPata', run(teacher)),
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:sectPr>${PAGE}</w:sectPr></w:pPr></w:p>`);
    } else if (b.k === 'toc') out.push(para('Obsah1', field('TOC \\o "1-3" \\h \\z', '…')));
    else if (b.k === 'lof') out.push(para('Zoznamobrzkov', field('TOC \\h \\z \\c "Obr"', '…')));
    else if (b.k === 'h') out.push(para(b.toc ? `Nadpis${b.lvl}` : 'NadpisObsah', marked(b.id, b.runs.map(runXml).join('')), b.lvl === 1 && b.toc && !b.brk ? '<w:pageBreakBefore w:val="0"/><w:spacing w:before="360"/>' : ''));
    else if (b.k === 'p') out.push(para(prev === 'formula' || /^(kde|a|pričom)\b/.test(b.runs[0]?.t ?? '') ? 'TextBez' : 'Text', b.runs.map(runXml).join('')));
    else if (b.k === 'li') out.push(para(b.kind === 'bib' ? 'Literatura' : 'Odrazka', b.runs.map(runXml).join(''), `<w:numPr><w:ilvl w:val="${b.lvl}"/><w:numId w:val="${num(b)}"/></w:numPr>`));
    else if (b.k === 'fig') {
      fig++;
      const draw = b.imgs.map((m) => { const p = pics.get(m.src), cx = Math.round(m.w * 9525), cy = Math.round(m.h * 9525); pic++; return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pic}" name="Obrazok ${pic}" descr="${esc(b.cap)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pic}" name="${p.file}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${p.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`; });
      out.push(para('Obrazok', draw.join(run(' '))), para('Popis', marked(b.id, `${run('Obr. ')}${field('SEQ Obr \\* ARABIC', fig)}`) + run(` ${b.cap}`)));
    } else if (b.k === 'table') {
      if (b.cap) { tab++; const c = b.cap.map((r) => ({ ...r })); c[0].t = c[0].t.replace(/^Tab\.[\s\u00a0]*\d+\s*/, ''); out.push(para('PopisTab', `${run('Tab. ')}${field('SEQ Tab \\* ARABIC', tab)}${run(' ')}${c.map(runXml).join('')}`)); }
      const w = b.cols.map((c) => Math.round(c * TEXT)); w[w.length - 1] += TEXT - w.reduce((a, v) => a + v, 0);
      const cell = (d, i) => `<w:tc><w:tcPr><w:tcW w:w="${w.slice(i, i + d.span).reduce((a, v) => a + v, 0)}" w:type="dxa"/>${d.span > 1 ? `<w:gridSpan w:val="${d.span}"/>` : ''}${d.th ? '<w:shd w:val="clear" w:color="auto" w:fill="E8ECF4"/>' : ''}</w:tcPr>${para('Tabulka', d.runs.map((r) => runXml(d.th ? { ...r, b: 1 } : r)).join(''), d.th ? '<w:keepNext/>' : '')}</w:tc>`;
      out.push(`<w:tbl><w:tblPr><w:tblW w:w="${TEXT}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((v) => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>${b.rows.map((r) => `<w:tr><w:trPr><w:cantSplit/>${r.every((d) => d.th) ? '<w:tblHeader/>' : ''}</w:trPr>${r.map(cell).join('')}</w:tr>`).join('')}</w:tbl>`, para('Medzera', ''));
    } else if (b.k === 'formula') {
      const lines = [[]]; for (const r of b.runs) if (r.br) lines.push([]); else lines.at(-1).push(r);
      lines.forEach((l, i) => out.push(para('Vzorec', l.map((r) => (r.right ? `<w:r><w:tab/></w:r>${run(r.t)}` : runXml(r))).join(''), `${i < lines.length - 1 ? '<w:keepNext/>' : ''}<w:spacing w:before="${i ? 0 : 60}" w:after="${i < lines.length - 1 ? 0 : 140}"/>`)));
    } else if (b.k === 'code') for (const [i, l] of b.lines.entries()) out.push(para(l.n ? 'Vypis' : 'Prikaz', l.n ? `${run(l.n, '<w:color w:val="8A93A8"/>')}<w:r><w:tab/></w:r>${run(l.t, l.c ? '<w:color w:val="2E6B2E"/>' : '')}` : run(l.t), i < (l.n ? Math.min(4, b.lines.length - 1) : b.lines.length - 1) ? '<w:keepNext/>' : ''));
    if (b.k === 'code') out.push(para('Medzera', ''));
    prev = b.k;
  }
  return { xml: out.join(''), orders: nums.size };
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const PAGE = `<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${tw(MARGIN.top)}" w:right="${tw(MARGIN.right)}" w:bottom="${tw(MARGIN.bottom)}" w:left="${tw(MARGIN.left)}" w:header="${tw(13)}" w:footer="${tw(11)}" w:gutter="0"/>`;
const font = (f) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>`;
const line = (side, color = '000000') => `<w:pBdr><w:${side} w:val="single" w:sz="6" w:space="4" w:color="${color}"/></w:pBdr>`;
const style = (id, name, ppr = '', rpr = '', { base = 'Normal', next = '', type = 'paragraph', ui = '' } = {}) => `<w:style w:type="${type}" ${/^(Nadpis|Obsah\d|Zoznamobrzkov|Popis$)/.test(id) ? '' : 'w:customStyle="1" '}w:styleId="${id}"><w:name w:val="${name}"/>${base ? `<w:basedOn w:val="${base}"/>` : ''}${next ? `<w:next w:val="${next}"/>` : ''}${ui}<w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}</w:style>`;
const box = (fill, c) => `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="${s === 'left' || s === 'right' ? 4 : 2}" w:color="${c}"/>`).join('')}</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`;
const NOHYPH = '<w:suppressAutoHyphens/>', heading = (n, size, before, after) => style(`Nadpis${n}`, `heading ${n}`, `<w:keepNext/><w:keepLines/>${n === 1 ? '<w:pageBreakBefore/>' : ''}${NOHYPH}<w:spacing w:before="${before}" w:after="${after}" w:line="240" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/><w:sz w:val="${size}"/>`, { next: 'Text' });
const toc = (n, ind) => style(`Obsah${n}`, `toc ${n}`, `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT}"/></w:tabs>${NOHYPH}<w:spacing w:before="0" w:after="30" w:line="240" w:lineRule="auto"/><w:ind w:left="${ind}" w:right="400"/>`, '');
const STYLES = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${font('Calibri')}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="sk-SK" w:eastAsia="sk-SK" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="Standard"><w:name w:val="Default Paragraph Font"/></w:style><w:style w:type="table" w:default="1" w:styleId="Normlnatabuka"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
  + style('Text', 'Text dokumentu', '<w:spacing w:after="120" w:line="288" w:lineRule="auto"/><w:ind w:firstLine="425"/><w:jc w:val="both"/>') + style('TextBez', 'Text bez odsadenia', '<w:ind w:firstLine="0"/>', '', { base: 'Text' })
  + heading(1, 32, 0, 200) + heading(2, 26, 280, 100) + heading(3, 23, 220, 80) + heading(4, 22, 160, 60) + style('NadpisObsah', 'Nadpis obsahu', `<w:keepNext/>${NOHYPH}<w:spacing w:before="0" w:after="200"/>`, '<w:b/><w:sz w:val="32"/>')
  + toc(1, 0) + toc(2, 240) + toc(3, 480) + style('Zoznamobrzkov', 'table of figures', `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT}"/></w:tabs>${NOHYPH}<w:spacing w:before="0" w:after="30" w:line="240" w:lineRule="auto"/><w:ind w:right="400"/>`)
  + style('Titul', 'Titulna strana', `${NOHYPH}<w:spacing w:before="0" w:after="60" w:line="264" w:lineRule="auto"/><w:jc w:val="center"/>`, '<w:b/><w:sz w:val="28"/>') + style('TitulPata', 'Titulna strana udaje', `<w:tabs><w:tab w:val="right" w:pos="${TEXT}"/></w:tabs>${NOHYPH}<w:spacing w:before="0" w:after="60" w:line="264" w:lineRule="auto"/>`, '<w:b/><w:sz w:val="24"/>')
  + style('Odrazka', 'Odrazka', '<w:spacing w:after="50" w:line="276" w:lineRule="auto"/>') + style('Literatura', 'Literatura', `${NOHYPH}<w:spacing w:after="110" w:line="264" w:lineRule="auto"/>`)
  + style('Obrazok', 'Obrazok', '<w:keepNext/><w:spacing w:before="160" w:after="60"/><w:jc w:val="center"/>') + style('Popis', 'caption', `<w:keepLines/>${NOHYPH}<w:spacing w:after="200"/><w:jc w:val="center"/>`, '<w:sz w:val="20"/>', { next: 'Text' }) + style('PopisTab', 'Popis tabulky', `<w:keepNext/>${NOHYPH}<w:spacing w:before="120" w:after="60"/>`, '<w:sz w:val="20"/>')
  + style('Tabulka', 'Text tabulky', NOHYPH, '<w:sz w:val="20"/>') + style('Medzera', 'Medzera', '<w:spacing w:after="0" w:line="160" w:lineRule="exact"/>', '<w:sz w:val="8"/>')
  + style('Vzorec', 'Vzorec', `<w:keepLines/><w:pBdr><w:left w:val="single" w:sz="16" w:space="8" w:color="3A5BA8"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F6F7FA"/><w:tabs><w:tab w:val="right" w:pos="${TEXT - 60}"/></w:tabs>${NOHYPH}<w:spacing w:after="0" w:line="320" w:lineRule="atLeast"/><w:ind w:left="200"/>`, `${font('Cambria')}<w:noProof/><w:sz w:val="21"/>`)
  + style('Vypis', 'Vypis kodu', `${box('F7F8FA', 'C8CCD6')}<w:tabs><w:tab w:val="left" w:pos="560"/></w:tabs>${NOHYPH}<w:ind w:left="560" w:right="100" w:hanging="460"/>`, `${font('Consolas')}<w:noProof/><w:sz w:val="15"/><w:lang w:val="en-US"/>`) + style('Prikaz', 'Prikaz', `<w:keepLines/>${box('F7F8FA', 'C8CCD6')}${NOHYPH}<w:ind w:left="100" w:right="100"/>`, `${font('Consolas')}<w:noProof/><w:sz w:val="17"/>`)
  + style('Kod', 'Kod', '', `${font('Consolas')}<w:noProof/><w:sz w:val="19"/><w:shd w:val="clear" w:color="auto" w:fill="F1F3F7"/>`, { base: '', type: 'character' }) + style('Klaves', 'Klaves', '', `${font('Consolas')}<w:noProof/><w:sz w:val="19"/><w:bdr w:val="single" w:sz="4" w:space="0" w:color="888888"/>`, { base: '', type: 'character' })
  + '</w:styles>';
const lvl = (i, fmt, txt, left, hang, rpr = '') => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${txt}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${hang}"/></w:pPr>${rpr}</w:lvl>`;
const numbering = (orders) => `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, 'bullet', '•', 640, 300)}${lvl(1, 'bullet', '–', 1000, 300)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${lvl(0, 'decimal', '[%1]', 560, 560)}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, 'decimal', '%1.', 680, 340)}${lvl(1, 'lowerLetter', '%2)', 1040, 340)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>${Array.from({ length: orders }, (_, i) => `<w:num w:numId="${3 + i}"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;

/** A zip file: what a .docx is. */
function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data), z = deflateRawSync(raw), nm = Buffer.from(name), h = Buffer.alloc(30), d = Buffer.alloc(46), crc = crc32(raw);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(8, 10); d.writeUInt16LE(0x21, 14); d.writeUInt32LE(crc, 16); d.writeUInt32LE(z.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(nm.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, nm, z); dir.push(d, nm); at += h.length + nm.length + z.length;
  }
  const e = Buffer.alloc(22), D = Buffer.concat(dir); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(D.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, D, e]);
}

const browser = await chromium.launch({ channel: 'chrome' }); mkdirSync(OUT, { recursive: true });
/** An SVG diagram as a PNG with three pixels for every pixel of the page. */
async function png(file, w, h) { const p = await browser.newPage({ viewport: { width: Math.ceil(w), height: Math.ceil(h) }, deviceScaleFactor: 3 }); await p.goto(pathToFileURL(join(SRC, 'doc.css')).href); await p.setContent(`<style>body{margin:0}img{display:block;width:${w}px;height:${h}px}</style><img src="data:image/svg+xml;base64,${readFileSync(file).toString('base64')}">`); await p.waitForTimeout(150); const b = await p.screenshot({ clip: { x: 0, y: 0, width: w, height: h } }); await p.close(); return b; }

for (const name of names) {
  const page = await browser.newPage({ viewport: { width: Math.round(TEXT_MM / 25.4 * 96), height: 1000 } }); await page.emulateMedia({ media: 'print' });
  await page.goto(pathToFileURL(join(SRC, `${name}.html`)).href, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready);
  const { title, blocks } = await page.evaluate(readPage); await page.close();
  const pics = new Map(), media = [];
  for (const m of blocks.flatMap((b) => b.imgs ?? [])) if (!pics.has(m.src)) { const svg = m.src.endsWith('.svg'), n = pics.size + 1, file = `image${n}.${svg ? 'png' : 'jpg'}`; pics.set(m.src, { file, rid: `rIdImg${n}` }); media.push([`word/media/${file}`, svg ? await png(join(SRC, m.src), m.w, m.h) : readFileSync(join(SRC, m.src))]); }
  const doc = body(blocks, pics), author = 'Bc. Kostiantyn Damaskin', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg = 'http://schemas.openxmlformats.org/package/2006', ct = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const now = `${new Date().toISOString().slice(0, 19)}Z`, file = join(OUT, `${name}.docx`), pdf = join(OUT, `${name}.pdf`);
  writeFileSync(file, zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${ct}.document.main+xml"/>${['styles', 'numbering', 'settings'].map((p) => `<Override PartName="/word/${p}.xml" ContentType="${ct}.${p}+xml"/>`).join('')}<Override PartName="/word/header1.xml" ContentType="${ct}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${ct}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${pkg}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `${HEAD}<cp:coreProperties xmlns:cp="${pkg}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>${author}</dc:creator><dc:language>sk-SK</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`],
    ['word/document.xml', `${HEAD}<w:document ${NS}><w:body>${doc.xml}<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/>${PAGE}</w:sectPr></w:body></w:document>`],
    ['word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="${pkg}/relationships">${[['rIdS', 'styles', 'styles.xml'], ['rIdN', 'numbering', 'numbering.xml'], ['rIdT', 'settings', 'settings.xml'], ['rIdH', 'header', 'header1.xml'], ['rIdF', 'footer', 'footer1.xml'], ...[...pics.values()].map((p) => [p.rid, 'image', `media/${p.file}`])].map(([i, t, f]) => `<Relationship Id="${i}" Type="${rel}/${t}" Target="${f}"/>`).join('')}</Relationships>`],
    ['word/styles.xml', STYLES], ['word/numbering.xml', numbering(doc.orders)],
    ['word/settings.xml', `${HEAD}<w:settings ${NS}><w:autoHyphenation/><w:hyphenationZone w:val="360"/><w:doNotHyphenateCaps/><w:defaultTabStop w:val="708"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="sk-SK"/><w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/></w:settings>`],
    ['word/header1.xml', `${HEAD}<w:hdr ${NS}><w:p><w:pPr>${line('bottom')}<w:tabs><w:tab w:val="right" w:pos="${TEXT}"/></w:tabs></w:pPr>${run('FEI', '<w:sz w:val="20"/>')}<w:r><w:tab/></w:r>${run('KPI', '<w:sz w:val="20"/>')}</w:p></w:hdr>`],
    ['word/footer1.xml', `${HEAD}<w:ftr ${NS}><w:p><w:pPr>${line('top')}<w:jc w:val="center"/></w:pPr>${field('PAGE', '2', '<w:sz w:val="20"/>')}</w:p></w:ftr>`],
    ...media,
  ]));
  // Word: page numbers into the contents, then the PDF. The page numbers are filled twice: the filled contents may move the text.
  const script = `on run {f, p}
  tell application "Microsoft Word"
    set shown to visible of application "Microsoft Word"
    open POSIX file f
    set d to active document
    if (posix full name of d) is not f then error "another document came to the front: " & (posix full name of d)
    repeat 2 times
      repeat with t in (get tables of contents of d)
        update t
      end repeat
      repeat with t in (get tables of figures of d)
        update t
      end repeat
      repaginate d
    end repeat
    save d
    save as d file name p file format format PDF
    close d saving no
  end tell
end run`;
  try { execFileSync('osascript', ['-e', script, file, pdf], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 180000 }); console.log(`${name}: docx ${(statSync(file).size / 1e6).toFixed(1)} MB, pdf ${(statSync(pdf).size / 1e6).toFixed(1)} MB`); }
  catch (e) { console.log(`${name}: docx written, Word did not finish: ${String(e.stderr || e.message).trim().slice(0, 400)}`); process.exitCode = 1; }
}
await browser.close();
