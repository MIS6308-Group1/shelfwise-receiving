// Screens of Use Case 5 (Section 12.2 Receiving and 12.3 Discrepancy). Runs against the Node server (SQLite) when there
// is one, and otherwise entirely in the browser (live demo), with the same methods and the same tables.
import { MemoryStore } from './src/db.js';
import { seed, makeApi } from './src/api.js';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => '$' + Number(v).toFixed(2);
const when = (ts) => { const d = new Date(ts); return d.toLocaleString('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Chicago' }); };
const KEY = 'shelfwise-receiving-demo-v1';
const HINTS = {
  'ASN-LSD-77812': 'Report example: count 21, enter 1 damaged, then choose Request credit.',
  'ASN-DVD-30418': 'Sample inspection supplier: try damage in the sample, or more units than ordered.',
  'IT-2026-001857': 'A transfer between two H&S stores has no supplier, so only Accept is offered.',
};
const pname = (sku) => (state.names.product[sku] || 'Item not in the product list');
const item = (sku) => `<b class="nm">${esc(pname(sku))}</b><span class="code">${esc(sku)}</span>`;
const TYPE_LABEL = { damaged: 'Damaged', short: 'Short', over: 'Over', wrong_item: 'Wrong item' };
const STATUS = { awaiting_inspection: ['Awaiting inspection', 'y'], in_inspection: ['In inspection', 'y'], discrepancy_open: ['Discrepancy open', 'r'], completed: ['Completed', 'g'] };
const RESULT = { accepted: 'g', short: 'r', over: 'y', damaged: 'r', wrong_item: 'r' };

let call, mode, state, selected = null, tab = 'trace', dbTable = 'ReceivingRecord', draft = {};

async function connect() {
  try {
    if (document.documentElement.dataset.mode === 'demo') throw new Error('demo build');
    const r = await fetch('api/ping', { method: 'POST' });
    if (r.ok && (await r.json()).mode === 'server') {
      mode = 'server';
      call = async (op, args = {}) => (await fetch('api/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) })).json();
      return;
    }
  } catch (e) { /* no server: run in the browser */ }
  mode = 'demo';
  let store;
  try { const saved = localStorage.getItem(KEY); if (saved) store = new MemoryStore(JSON.parse(saved)); } catch (e) { store = null; }
  if (!store) { store = new MemoryStore(); seed(store); }
  let api = makeApi(store);
  const save = () => { try { localStorage.setItem(KEY, store.dump()); } catch (e) { /* storage unavailable: keep in memory */ } };
  call = async (op, args = {}) => {
    if (op === 'reset') { store = new MemoryStore(); seed(store); api = makeApi(store); save(); return { ok: true }; }
    const r = api[op](args); save(); return r;
  };
}

async function refresh() {
  const r = await call('state');
  state = r.result;
  if (!selected && state.receipts[0]) selected = state.receipts[0]['receiving-id'];
  render();
}

function render() {
  $('#clock').textContent = when(state.now);
  $('#mode').textContent = mode === 'server' ? 'Running on the server with the SQLite database.' : 'Live demo: runs in your browser; your changes stay on this device.';
  $('#inbound').innerHTML = state.inbound.length ? state.inbound.map((i) => `
    <div class="inb"><div><b>${esc(i.title)}</b> <span class="pill b">${esc(i.kind)} ${esc(i.ref)}</span><small>${esc(i.detail)}</small><small class="code">${esc(i.codes)}</small>${HINTS[i.ref] ? `<div class="hint">${esc(HINTS[i.ref])}</div>` : ''}</div>
    <button class="btn" data-scan="${esc(i.ref)}">Receive</button></div>`).join('') : '<p class="empty">No more shipments on the way. Reset the sample data to start again.</p>';
  $('#receipts').innerHTML = state.receipts.map(receiptCard).join('');
  renderPanel();
}

function receiptCard(r) {
  const [label, cls] = STATUS[r['receiving-status']];
  const open = r['receiving-id'] === selected;
  const src = !r['po-id'] && !r.transfer ? 'Unmatched shipment' : r.transfer ? `Transfer ${r.transfer['transfer-id']} from ${state.names.location[r.transfer['source-location-id']]} (${r.transfer['source-location-id']})`
    : `${state.names.supplier[r['supplier-id']]} · purchase order ${r['po-id']}${r['asn-number'] ? ' · shipment notice ' + r['asn-number'] : ''}`;
  let body = '';
  const unmatched = !r['po-id'] && !r.transfer;
  if (open) body = unmatched ? '<div class="banner">Unmatched shipment: no open purchase order matches it, and an alert was raised. Identify the order with the supplier before the goods are counted (Use Case 5.1).</div>'
    : r['receiving-status'] === 'awaiting_inspection' ? inspectView(r) : r['receiving-status'] === 'completed' ? doneView(r) : discrepancyView(r);
  return `<div class="card"><div class="head"><div><h2>${open && r['receiving-status'] !== 'completed' ? 'Receive and inspect' : 'Receipt'} ${esc(r['receiving-id'])}</h2><div class="sub">${esc(src)} · arrived ${esc(when(r['arrival-date-time']))}</div></div>
    <div><span class="pill ${cls}">${label}</span> ${open ? '' : `<button class="link" data-open="${esc(r['receiving-id'])}">Open</button>`}</div></div>${body}</div>`;
}

function inspectView(r) {
  const sample = r.supplier && r.supplier['inspection-mode'] === 'sample';
  const rule = r.transfer ? 'Transfer from another store: inspected in full.' : sample
    ? `Supplier inspection rule: sample of ${r.supplier['sample-size']} units per line for damage; count every unit. Damage in the sample means the whole line is opened (tick Full check).`
    : 'Supplier inspection rule: full inspection. Expected lines come from the purchase order.';
  const rows = r.lines.map((l) => {
    const d = draft[l.sku] || {};
    return `<tr><td>${item(l.sku)}</td><td class="n">${l['expected-qty']}</td>
      <td><input type="number" min="0" step="1" inputmode="numeric" data-f="counted" data-sku="${esc(l.sku)}" value="${esc(d.counted ?? '')}" aria-label="Counted ${esc(l.sku)}"></td>
      <td><input type="number" min="0" step="1" inputmode="numeric" data-f="damaged" data-sku="${esc(l.sku)}" value="${esc(d.damaged ?? '0')}" aria-label="Damaged ${esc(l.sku)}"></td>
      ${sample ? `<td><input type="checkbox" data-f="full" data-sku="${esc(l.sku)}" ${d.full ? 'checked' : ''} aria-label="Full check ${esc(l.sku)}" style="width:auto"></td>` : ''}
      <td><input class="wide" data-f="notes" data-sku="${esc(l.sku)}" value="${esc(d.notes ?? '')}" placeholder="Notes" aria-label="Notes ${esc(l.sku)}">${l['expected-qty'] === 0 ? ` <button class="link" data-remove="${esc(l.sku)}">Remove</button>` : ''}</td></tr>`;
  }).join('');
  const others = state.products.filter((p) => !r.lines.some((l) => l.sku === p.sku));
  return `<div class="banner">${esc(rule)}</div>
    <div class="scroll"><table><tr><th>Item</th><th class="n">Expected</th><th>Counted</th><th>Damaged</th>${sample ? '<th>Full check</th>' : ''}<th>Notes</th></tr>${rows}</table></div>
    <details style="margin-top:10px"><summary class="sub" style="cursor:pointer">An item in the box is not on the order</summary>
      <div class="scan" style="margin-top:8px"><select id="extraSku" aria-label="Item">${others.map((p) => `<option value="${esc(p.sku)}">${esc(pname(p.sku))} (${esc(p.sku)})</option>`).join('')}<option value="UNKNOWN-ITEM">An item with no product code (UNKNOWN-ITEM)</option></select>
      <input id="extraQty" type="number" min="1" step="1" placeholder="Counted" style="max-width:120px" aria-label="Counted"><button class="btn" id="addExtra">Add line</button></div></details>
    <div class="msg" id="inspMsg" role="status"></div>
    <div class="right"><span class="sub">The system sets the accepted quantity and result (Method 2)</span><button class="btn p" data-submit="${esc(r['receiving-id'])}">Submit inspection</button></div>`;
}

function linesTable(r) {
  return `<div class="scroll"><table><tr><th>Item</th><th class="n">Expected</th><th class="n">Counted</th><th class="n">Damaged</th><th class="n">Accepted</th><th>Result</th><th>Notes</th></tr>
    ${r.lines.map((l) => `<tr><td>${item(l.sku)}</td><td class="n">${l['expected-qty']}</td><td class="n">${l['counted-qty'] ?? '–'}</td><td class="n">${l['damaged-qty'] ?? '–'}</td>
    <td class="n"><b>${l['accepted-qty'] ?? '–'}</b></td><td>${l['inspection-result'] ? `<span class="pill ${RESULT[l['inspection-result']]}">${esc(l['inspection-result'].replace('_', ' '))}</span>` : ''}</td><td class="sub">${esc(l['inspection-notes'] || '')}</td></tr>`).join('')}</table></div>`;
}

function discrepancyView(r) {
  const cards = r.discrepancies.map((d) => {
    const decided = d['approved-action'] != null;
    const rate = r.supplier ? (r.supplier['discrepancy-rate'] * 100).toFixed(1) + '%' : '–';
    const chosen = draft['act:' + d['discrepancy-id']] || d['recommended-action'];
    return `<div class="box"><div class="head"><div><h3>${TYPE_LABEL[d['discrepancy-type']]} · ${esc(pname(d.sku))}</h3><span class="code">${esc(d.sku)} · ${esc(d['discrepancy-id'])}</span></div>
      <span class="pill ${decided ? 'g' : 'r'}">${decided ? esc(state.actionLabels[d['approved-action']]) + ' · ' + esc(d['discrepancy-status'].replace('_', ' ')) : 'Waiting for your decision'}</span></div>
      <div class="grid2"><div><div class="lbl">What was found</div><table class="kv">
        <tr><td>Quantity affected</td><td>${d['quantity-affected']} of ${d.line['counted-qty']} counted (${d.line['expected-qty']} expected)</td></tr>
        <tr><td>Value at stake</td><td>${money(d['value-at-stake'])}</td></tr><tr><td>Supplier discrepancy rate</td><td>${rate}</td></tr>
        <tr><td>Risk</td><td>${r.supplier ? `<span class="pill ${d.risk.high ? 'r' : 'g'}">${d.risk.high ? 'High' : 'Normal'}</span> ` : ''}<span class="sub">${esc(d.risk.text)}</span></td></tr></table>
        <div class="lbl" style="margin-top:10px">Recommended action · agent's explanation</div><b>${esc(state.actionLabels[d['recommended-action']])}</b><div class="sub">${esc(d.explanation)}</div></div>
      <div>${d.claim ? `<div class="lbl">Drafted supplier claim</div><textarea data-claim="${esc(d['discrepancy-id'])}" ${decided ? 'readonly' : ''} aria-label="Supplier claim">${esc(draft['claim:' + d['discrepancy-id']] ?? d.claim['claim-message'])}</textarea>
          ${d.claim['sent-date-time'] ? `<div class="sub">Sent ${esc(when(d.claim['sent-date-time']))}</div>` : ''}` : '<div class="lbl">Supplier claim</div><p class="sub">No claim: the shipment is a transfer between H&amp;S stores.</p>'}
        ${decided ? '' : `<div class="lbl" style="margin-top:10px">Your decision</div><div class="radios">${Object.entries(state.actionLabels).map(([k, v]) => {
          const ok = d.allowed.includes(k);
          return `<label class="${ok ? '' : 'off'}" title="${ok ? '' : 'Not allowed for this discrepancy'}"><input type="radio" name="a-${esc(d['discrepancy-id'])}" value="${k}" ${ok ? '' : 'disabled'} ${k === chosen && ok ? 'checked' : ''} data-act="${esc(d['discrepancy-id'])}">${esc(v)}</label>`; }).join('')}</div>
          <div class="right"><span class="sub">${d.claim ? 'The claim is sent unless you choose Accept' : 'Only Accept is allowed for a transfer'}</span><button class="btn p" data-resolve="${esc(d['discrepancy-id'])}">Approve action</button></div>`}
      </div></div></div>`;
  }).join('');
  return `${linesTable(r)}${r.summary ? `<div class="banner"><b>Receiving Agent summary.</b> ${esc(r.summary)}</div>` : ''}<div class="msg" id="resMsg" role="status"></div>${cards}
    <p class="sub">The receipt is posted when every discrepancy has a decision (Method 1, step 8).</p>`;
}

function doneView(r) {
  const inv = state.tables.Inventory.filter((i) => r.lines.some((l) => l.sku === i.sku) && i['location-id'] === r['location-id']);
  const mv = state.tables.StockMovement.filter((m) => m['source-ref'] === r['receiving-id']);
  const po = r['po-id'] ? state.tables.PurchaseOrder.find((p) => p['po-id'] === r['po-id']) : null;
  const relLines = r.release ? state.tables.StorageReleaseLine.filter((x) => x['release-id'] === r.release['release-id']) : [];
  return `${linesTable(r)}
    ${r.discrepancies.length ? `<div class="banner">${r.discrepancies.map((d) => `${TYPE_LABEL[d['discrepancy-type']]} ${esc(pname(d.sku))}: ${esc(state.actionLabels[d['approved-action']])}${d.claim && d.claim['sent-date-time'] ? ', claim ' + esc(d.claim['claim-id']) + ' sent' : ''}`).join(' · ')}</div>` : ''}
    <div class="grid2"><div class="box"><div class="lbl">Posted to stock (Use Case 1.1)</div><table class="kv">${mv.map((m) => `<tr><td>Stock movement ${esc(m['movement-id'])} (${esc(m['movement-type'].replace('_', ' '))})</td><td>+${m['movement-qty']} ${esc(pname(m.sku))}</td></tr>`).join('')}
      ${inv.map((i) => `<tr><td>${esc(pname(i.sku))} now</td><td>on hand ${i['on-hand-qty']} · in transit ${i['in-transit-qty']}</td></tr>`).join('')}</table></div>
    <div class="box"><div class="lbl">Closed and handed on</div><table class="kv">${po ? `<tr><td>Purchase order ${esc(po['po-id'])}</td><td>${esc(po['po-status'].replace('_', ' '))}</td></tr>` : ''}
      ${r.transfer ? `<tr><td>Transfer ${esc(r.transfer['transfer-id'])}</td><td>${esc(r.transfer['transfer-status'])}</td></tr>` : ''}
      ${r.release ? `<tr><td>Storage release ${esc(r.release['release-id'])}</td><td>${relLines.map((x) => `${x['accepted-qty']} × ${esc(pname(x.sku))}`).join(', ') || 'nothing to store'} · ${esc(r.release['release-status'])}</td></tr>` : ''}</table>
      <p class="sub">The Storage process (Use Case 6.1) assigns the put-away from here.</p></div></div>`;
}

function renderPanel() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === tab));
  const p = $('#panel');
  if (tab === 'trace') {
    if (!state.trace.length) { p.innerHTML = '<p class="empty">Each step you take calls the methods of the sequence diagram (Section 11, Figure 11). They appear here with their message numbers.</p>'; return; }
    let last = '';
    p.innerHTML = '<p class="sub">Messages as numbered in Figure 11. Gold: an AI agent receives the call. Dashed: a return.</p>' + state.trace.slice().reverse().map((t) => {
      const g = when(t.at) !== last ? `<div class="group">${esc(when(t.at))}</div>` : ''; last = when(t.at);
      const cls = t.kind === 'return' ? 'ret' : /Agent$/.test(t.to) ? 'ag' : '';
      return `${g}<div class="tr"><div class="no ${cls}">${t.no}</div><div><code>${esc(t.label)}</code><div class="sub">${esc(t.from)} → ${esc(t.to)}</div></div></div>`;
    }).join('');
  } else if (tab === 'audit') {
    const rows = state.tables.AuditLogEntry.slice().reverse();
    p.innerHTML = rows.length ? `<div class="scroll"><table class="db"><tr><th>log-id</th><th>actor</th><th>action</th><th>entity-ref</th><th>timestamp</th></tr>${rows.map((a) => `<tr><td>${esc(a['log-id'])}</td><td>${esc(a.actor)}</td><td style="white-space:normal">${esc(a.action)}</td><td>${esc(a['entity-ref'])}</td><td>${esc(when(a.timestamp))}</td></tr>`).join('')}</table></div>` : '<p class="empty">Nothing logged yet.</p>';
  } else if (tab === 'db') {
    const rows = state.tables[dbTable] || [];
    const cols = rows[0] ? Object.keys(rows[0]) : [];
    p.innerHTML = `<p class="sub">The Section 13 tables, as stored now. Column names are the data dictionary names.</p>
      <select id="dbSel" aria-label="Table">${Object.keys(state.tables).map((t) => `<option ${t === dbTable ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="scroll" style="margin-top:8px">${rows.length ? `<table class="db"><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c] === null ? 'null' : r[c])}</td>`).join('')}</tr>`).join('')}</table>` : '<p class="empty">No rows yet.</p>'}</div>`;
  } else {
    p.innerHTML = state.alerts.length ? state.alerts.map((a) => `<div class="tr"><div class="no ag">!</div><div>${esc(a.text)}<div class="sub">${esc(when(a.at))}</div></div></div>`).join('') : '<p class="empty">No alerts for the Store Manager.</p>';
  }
}

async function scan(ref) {
  const r = await call('scan', { ref });
  const m = $('#scanMsg');
  if (r.ok) { selected = r.result['receiving-id']; draft = {}; m.className = 'msg ok'; m.textContent = `Matched: receiving record ${r.result['receiving-id']} is waiting for your counts.`; $('#scanInput').value = ''; }
  else { m.className = 'msg err'; m.textContent = r.error; }
  await refresh();
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button,[data-open]'); if (!t) return;
  if (t.dataset.scan) return scan(t.dataset.scan);
  if (t.dataset.open) { selected = t.dataset.open; draft = {}; return render(); }
  if (t.dataset.remove) { const r = state.receipts.find((x) => x['receiving-id'] === selected); r.lines = r.lines.filter((l) => !(l.sku === t.dataset.remove && l['expected-qty'] === 0)); delete draft[t.dataset.remove]; return render(); }
  if (t.classList.contains('tab')) { tab = t.dataset.tab; return renderPanel(); }
  if (t.id === 'reset') { const rr = await call('reset'); if (!rr.ok) { $('#scanMsg').className = 'msg err'; $('#scanMsg').textContent = rr.error || 'Reset failed'; return; } selected = null; draft = {}; $('#scanMsg').textContent = ''; return refresh(); }
  if (t.id === 'addExtra') {
    const sku = $('#extraSku').value, n = parseInt($('#extraQty').value, 10);
    const r = state.receipts.find((x) => x['receiving-id'] === selected);
    if (!Number.isInteger(n) || n < 1) { $('#inspMsg').className = 'msg err'; $('#inspMsg').textContent = 'Enter how many units of the extra item you counted.'; return; }
    draft['extra:' + sku] = n; r.lines.push({ sku, 'expected-qty': 0, 'receiving-line-id': null }); draft[sku] = { counted: n, damaged: 0 };
    return render();
  }
  if (t.dataset.submit) {
    const r = state.receipts.find((x) => x['receiving-id'] === t.dataset.submit);
    const counts = r.lines.map((l) => {
      const d = draft[l.sku] || {};
      return { sku: l.sku, 'counted-qty': d.counted === '' || d.counted == null ? NaN : Number(d.counted), 'damaged-qty': Number(d.damaged ?? 0), 'full-check': !!d.full, 'inspection-notes': d.notes || null };
    });
    const bad = counts.find((c) => !Number.isInteger(c['counted-qty']));
    if (bad) { $('#inspMsg').className = 'msg err'; $('#inspMsg').textContent = `Enter the counted quantity for ${bad.sku}.`; return; }
    const zero = r.lines.find((l) => l['expected-qty'] === 0 && counts.find((c) => c.sku === l.sku)['counted-qty'] < 1);
    if (zero) { $('#inspMsg').className = 'msg err'; $('#inspMsg').textContent = `${zero.sku} is not on the order: count at least 1 unit, or remove the line.`; return; }
    t.disabled = true;
    const res = await call('submitInspection', { receivingId: r['receiving-id'], counts });
    if (!res.ok) { t.disabled = false; $('#inspMsg').className = 'msg err'; $('#inspMsg').textContent = res.error; return; }
    draft = {}; return refresh();
  }
  if (t.dataset.resolve) {
    const id = t.dataset.resolve;
    const act = document.querySelector(`input[name="a-${CSS.escape(id)}"]:checked`);
    if (!act) { $('#resMsg').className = 'msg err'; $('#resMsg').textContent = 'Choose an action first.'; return; }
    const claim = document.querySelector(`textarea[data-claim="${CSS.escape(id)}"]`);
    t.disabled = true;
    const res = await call('resolve', { discrepancyId: id, action: act.value, claimMessage: claim ? claim.value : null });
    if (!res.ok) { t.disabled = false; $('#resMsg').className = 'msg err'; $('#resMsg').textContent = res.error; return; }
    return refresh();
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.f) { const d = (draft[t.dataset.sku] ||= {}); d[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value; }
  if (t.dataset.claim) draft['claim:' + t.dataset.claim] = t.value;
  if (t.dataset.act) draft['act:' + t.dataset.act] = t.value;
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'dbSel') { dbTable = e.target.value; renderPanel(); }
  const id = e.target.dataset.act;
  if (id) {
    draft['act:' + id] = e.target.value;
    // the agent drafts the claim again for the chosen action, unless the Store Manager has edited it
    const box = document.querySelector(`textarea[data-claim="${CSS.escape(id)}"]`);
    if (box && draft['claim:' + id] === undefined) { const r = await call('draftClaim', { discrepancyId: id, action: e.target.value }); if (r.ok) box.value = r.result; }
  }
});
$('#scanForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#scanInput').value.trim(); if (v) scan(v); });

await connect();
await refresh();
