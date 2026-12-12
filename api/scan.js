// Free accessibility quick-scan for one public page (Vercel serverless, no dependencies).
// GET /api/scan?url=https://store.com  ->  { url, issues:[{id,title,impact,count,examples,fix}], passed:[...] }
// Static HTML checks only: catches common WCAG failures, not all of them (we say so on the page).
const dns = require('dns').promises;
const net = require('net');

const MAX_BYTES = 2_000_000, TIMEOUT_MS = 9000, MAX_REDIRECTS = 3;

function privateIp(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
  }
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
}

async function safeUrl(raw) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { throw new Error('That does not look like a web address.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses work.');
  if (u.username || u.password) throw new Error('Addresses with logins are not allowed.');
  if (u.port && !['80', '443'].includes(u.port)) throw new Error('Only standard web ports are allowed.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host.includes('.') || /\.(local|internal|localhost)$/i.test(host)) throw new Error('Use a public website address.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('Use a public website address.');
  return u;
}

async function fetchPage(raw) {
  let u = await safeUrl(raw);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let r;
    try {
      r = await fetch(u, { redirect: 'manual', signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; IkiloopAccessScan/1.0)', accept: 'text/html' } });
    } finally { clearTimeout(t); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = await safeUrl(new URL(r.headers.get('location'), u).href); continue; }
    if (!r.ok) throw new Error(`The site answered ${r.status}. Try the homepage address.`);
    if (!/html/i.test(r.headers.get('content-type') || '')) throw new Error('That address is not a web page.');
    const reader = r.body.getReader(); const chunks = []; let n = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > MAX_BYTES) { reader.cancel(); break; } chunks.push(value); }
    return { url: u.href, html: Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8') };
  }
  throw new Error('Too many redirects.');
}

const attr = (tag, name) => { const m = tag.match(new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')); return m ? (m[2] ?? m[3] ?? m[4] ?? '') : null; };
const has = (tag, name) => new RegExp('\\s' + name + '(\\s|=|>|/)', 'i').test(tag);
const text = s => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').trim();
const snip = s => s.replace(/\s+/g, ' ').slice(0, 140);

function check(html) {
  const body = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<template[\s\S]*?<\/template>/gi, '');
  const issues = [], passed = [];
  const add = (id, title, impact, list, fix) => { if (list.length) issues.push({ id, title, impact, count: list.length, examples: list.slice(0, 3).map(snip), fix }); else passed.push(title); };

  const htmlTag = (body.match(/<html\b[^>]*>/i) || [''])[0];
  add('lang', 'Page language is set', 'serious', attr(htmlTag, 'lang') ? [] : [htmlTag || '<html>'], 'Add lang="en" (or your language) to the <html> tag so screen readers pronounce text correctly.');

  const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  add('title', 'Page has a title', 'serious', title && title.trim() ? [] : ['<title> missing or empty'], 'Give every page a unique, descriptive <title>.');

  const vp = (body.match(/<meta[^>]+name=["']?viewport[^>]*>/i) || [''])[0];
  add('zoom', 'Visitors can zoom', 'critical', /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(vp) ? [vp] : [], 'Remove user-scalable=no and maximum-scale=1 from the viewport tag so low-vision visitors can zoom.');

  const imgs = body.match(/<img\b[^>]*>/gi) || [];
  add('img-alt', 'Images have alt text', 'critical', imgs.filter(t => !has(t, 'alt') && attr(t, 'role') !== 'presentation' && attr(t, 'aria-hidden') !== 'true'), 'Add alt text that says what the image shows (product name + colour), or alt="" if it is decoration.');

  const links = [...body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  add('link-name', 'Links have names', 'serious', links.filter(m => {
    const tag = '<a' + m[1] + '>'; if (!has(tag, 'href') || attr(tag, 'aria-hidden') === 'true') return false;
    if (attr(tag, 'aria-label') || attr(tag, 'aria-labelledby') || attr(tag, 'title')) return false;
    if (text(m[2])) return false; if (/<img\b[^>]*\salt\s*=\s*["'][^"']+["']/i.test(m[2])) return false;
    if (/<svg[\s\S]*?<title>[^<]+<\/title>/i.test(m[2]) || /aria-label\s*=\s*["'][^"']+/i.test(m[2])) return false;
    return true; }).map(m => m[0]), 'Icon-only links (cart, search, social) need aria-label="Cart" or visually hidden text.');

  const buttons = [...body.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)];
  add('button-name', 'Buttons have names', 'critical', buttons.filter(m => {
    const tag = '<button' + m[1] + '>'; if (attr(tag, 'aria-label') || attr(tag, 'aria-labelledby') || attr(tag, 'title') || attr(tag, 'aria-hidden') === 'true') return false;
    if (text(m[2])) return false; if (/alt\s*=\s*["'][^"']+|aria-label\s*=\s*["'][^"']+|<title>[^<]+</i.test(m[2])) return false; return true;
  }).map(m => m[0]), 'Buttons like close, menu and quantity +/- need a name: aria-label="Close menu".');

  const labelFor = new Set([...body.matchAll(/<label\b[^>]*\sfor\s*=\s*["']?([^"'\s>]+)/gi)].map(m => m[1]));
  const wrapped = [...body.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)].map(m => m[1]).join(' ');
  const fields = (body.match(/<(input|select|textarea)\b[^>]*>/gi) || []).filter(t => !/type\s*=\s*["']?(hidden|submit|button|reset|image)/i.test(t));
  add('label', 'Form fields have labels', 'critical', fields.filter(t => {
    if (attr(t, 'aria-label') || attr(t, 'aria-labelledby') || attr(t, 'title') || attr(t, 'aria-hidden') === 'true') return false;
    const id = attr(t, 'id'); if (id && labelFor.has(id)) return false; if (wrapped.includes(t)) return false; return true;
  }), 'Every field (email signup, search, quantity) needs a <label> or aria-label. Placeholder text is not a label.');

  const iframes = body.match(/<iframe\b[^>]*>/gi) || [];
  add('frame-title', 'Embedded frames have titles', 'serious', iframes.filter(t => !attr(t, 'title') && !attr(t, 'aria-label') && attr(t, 'aria-hidden') !== 'true'), 'Add title="Product video" (or similar) to each iframe.');

  const hs = [...body.matchAll(/<h([1-6])\b/gi)].map(m => +m[1]);
  const skips = []; hs.forEach((h, i) => { if (i && h > hs[i - 1] + 1) skips.push(`h${hs[i - 1]} → h${h}`); });
  add('h1', 'Page has one main heading', 'moderate', hs.includes(1) ? [] : ['no <h1> found'], 'Give each page one <h1> that names it (e.g. the product name).');
  add('heading-order', 'Headings go in order', 'moderate', skips, 'Do not skip heading levels (h2 then h4). Pick heading tags by structure, not size.');

  const ids = [...body.matchAll(/\sid\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]); const seen = {}, dup = new Set();
  ids.forEach(i => { if (seen[i]) dup.add(i); seen[i] = 1; });
  add('dup-id', 'IDs are unique', 'moderate', [...dup].map(i => `id="${i}"`), 'Duplicate IDs break labels and ARIA. Make each id unique (common in repeated product cards).');

  add('tabindex', 'No forced tab order', 'serious', (body.match(/<[^>]+\stabindex\s*=\s*["']?[1-9][^>]*>/gi) || []), 'Remove positive tabindex values. Let keyboard users move through the page in reading order.');
  add('autoplay', 'No autoplaying media', 'serious', (body.match(/<(video|audio)\b[^>]*\sautoplay[^>]*>/gi) || []).filter(t => !has(t, 'muted')), 'Autoplaying sound must be muted or have a pause button.');
  add('skip', 'Has a skip-to-content link', 'moderate', (/<a\b[^>]*href=["']#(main|maincontent|main-content|content|MainContent|start-of-content)["']/i.test(body) || /<a\b[^>]*href=["']#[^"']+["'][^>]*>\s*(<[^>]+>\s*)*(skip|jump) to/i.test(body)) ? [] : ['no skip link found'], 'Add a "Skip to content" link as the first item so keyboard users can jump past the menu.');
  const overlay = /accessibe|acsbapp|userway|audioeye|equalweb|maxaccess/i.test(html);
  return { issues: issues.sort((a, b) => ['critical', 'serious', 'moderate'].indexOf(a.impact) - ['critical', 'serious', 'moderate'].indexOf(b.impact)), passed, overlay };
}

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const url = (req.query && req.query.url) || new URL(req.url, 'http://x').searchParams.get('url');
  if (!url || url.length > 300) return res.status(400).json({ error: 'Add a store address, like yourstore.com' });
  try {
    const page = await fetchPage(url.trim());
    res.status(200).json({ url: page.url, ...check(page.html), checkedAt: new Date().toISOString() });
  } catch (e) {
    res.status(422).json({ error: e.name === 'AbortError' ? 'The site took too long to answer.' : (e.message || 'Could not scan that page.') });
  }
};
module.exports.check = check;
