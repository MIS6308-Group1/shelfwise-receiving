// Use Case 5: Receive and Inspect Shipment.
// Each function is a method of a class in the Complete Class Diagram (Section 14). The numbers in trace() are the
// messages of the sequence diagram (Section 11, Figure 11). Methods 1 and 2 follow the Structured English of
// Section 15 step by step; the step numbers are repeated in the comments.
import { ASN_FEED, SUPPLIER_HISTORY, MANAGER, UNIT_COST } from './seed.js';

export class Rejected extends Error {}   // REJECT in the Structured English: stop, change nothing more

const ALLOWED = {                        // Method 1, design note 1 (supplier shipments)
  short: ['accept', 'accept_and_backorder', 'request_credit'],
  over: ['accept', 'return'],
  damaged: ['accept', 'accept_and_backorder', 'return', 'request_credit'],
  wrong_item: ['accept', 'return'],
};
const RECOMMEND = { damaged: 'request_credit', short: 'accept_and_backorder', over: 'return', wrong_item: 'return' };
export const ACTION_LABEL = { accept: 'Accept', accept_and_backorder: 'Accept and backorder', return: 'Return', request_credit: 'Request credit' };

const money = (v) => '$' + v.toFixed(2);
const NOUN = { Denim: ['pair of jeans', 'pairs of jeans', 'jeans'], Knitwear: ['knit sweater', 'knit sweaters', 'knit sweater'] };

export const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Plain-language name of a product, built from the Product row: "indigo slim jeans, size 32". */
export function productName(p, form = 2) {
  if (!p) return 'an item that is not in the product list';
  const n = (NOUN[p.category] || ['item', 'items', 'item'])[form];
  return `${p.color} ${p.fit === 'regular' ? '' : p.fit + ' '}${n}, size ${p.size}`;
}
const day = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'America/Chicago' });

export class System {
  constructor(store) { this.store = store; this.traceLog = []; }

  // ---- infrastructure: demo clock, ids, sequence trace, audit log ----
  now() { return this.store.meta('clock'); }
  tick(minutes = 1) {
    const t = new Date(new Date(this.now()).getTime() + minutes * 60000);
    const local = new Date(t.getTime() - 6 * 3600000).toISOString().slice(0, 19);   // Central time (UTC-6 in December)
    this.store.meta('clock', local + '-06:00');
  }
  nextId(kind, fmt) {
    const n = +this.store.meta('counter:' + kind);
    this.store.meta('counter:' + kind, n + 1);
    return fmt(n);
  }
  trace(no, from, to, label, kind = 'call') {
    this.traceLog.push({ no, from, to, label, kind, at: this.now() });
    const all = JSON.parse(this.store.meta('trace') || '[]');
    all.push({ no, from, to, label, kind, at: this.now() });
    this.store.meta('trace', JSON.stringify(all.slice(-200)));
  }
  audit(actor, action, ref) {
    this.store.insert('AuditLogEntry', { 'log-id': this.nextId('log', (n) => `AL-${n}`), actor, action, timestamp: this.now(), 'entity-ref': ref });
  }
  notify(text, ref) {
    const all = JSON.parse(this.store.meta('alerts') || '[]');
    all.unshift({ text, ref, at: this.now() });
    this.store.meta('alerts', JSON.stringify(all.slice(0, 50)));
  }

  // ======================= ReceivingAgent «agent» =======================

  /** ReceivingAgent.matchShipment(shipment-ref): message 1 (Use Case 5.1). */
  matchShipment(ref) {
    ref = String(ref || '').trim().toUpperCase();
    this.trace(1, 'Store Manager', 'ReceivingAgent', `matchShipment(${ref})`);
    const S = this.store;
    // a transfer from another store, matched by transfer-id
    const tr = S.get('InventoryTransfer', { 'transfer-id': ref });
    if (tr) {
      if (tr['destination-location-id'] !== MANAGER_LOCATION(S)) throw new Rejected(`${ref} is not addressed to this store`);
      if (tr['receiving-id']) return this._existing(tr['receiving-id']);
      if (tr['transfer-status'] !== 'shipped') throw new Rejected(`${ref} has transfer-status ${tr['transfer-status']}, not shipped`);
      const rec = this.createReceivingRecord({ po: null, asn: null, transfer: tr });
      this.audit('Receiving Agent', `matched transfer ${ref}; receiving record awaiting_inspection`, rec['receiving-id']);
      this.trace(5, 'ReceivingAgent', 'Store Manager', 'expected lines', 'return');
      return rec;
    }
    // a supplier shipment, matched by ASN or by PO
    const used = new Set(S.all('ReceivingRecord').map((r) => r['asn-number']).filter(Boolean));
    let asn = ASN_FEED.find((a) => a['asn-number'] === ref) || null;
    const poId = asn ? asn['po-id'] : ref;
    if (!asn) asn = ASN_FEED.find((a) => a['po-id'] === poId && !used.has(a['asn-number'])) || null;   // a PO scan picks up its recorded ASN
    const po = S.get('PurchaseOrder', { 'po-id': poId });
    if (!po || !['open', 'partially_received'].includes(po['po-status']) || po['location-id'] !== MANAGER_LOCATION(S)) {
      // Use Case 5.1, task 6: create the receiving-record without a po-id and raise an unmatched-shipment-alert
      const rec = this.createReceivingRecord({ po: null, asn: null, transfer: null });
      this.notify(`Unmatched shipment ${ref}: no open purchase order matches it. Receiving record ${rec['receiving-id']} waits until you identify the order.`, rec['receiving-id']);
      this.audit('Receiving Agent', `no open PO matches ${ref}; unmatched-shipment-alert raised`, rec['receiving-id']);
      this.trace(5, 'ReceivingAgent', 'Store Manager', 'unmatched-shipment-alert', 'return');
      return { ...rec, unmatched: true };
    }
    if (asn && asn['supplier-id'] !== po['supplier-id']) throw new Rejected(`${ref} is from ${asn['supplier-id']}, but ${po['po-id']} is with ${po['supplier-id']}`);
    // elimination rule: update the open receiving-record of the same ASN or PO instead of creating another
    const open = S.find('ReceivingRecord', { 'po-id': po['po-id'] }).find((r) => r['receiving-status'] !== 'completed');
    if (open) return this._existing(open['receiving-id']);
    const rec = this.createReceivingRecord({ po, asn, transfer: null });
    this.audit('Receiving Agent', `matched ${asn ? 'ASN' : 'shipment'} to PO; receiving record awaiting_inspection`, rec['receiving-id']);
    this.trace(5, 'ReceivingAgent', 'Store Manager', 'expected lines', 'return');
    return rec;
  }
  _existing(id) { this.trace(5, 'ReceivingAgent', 'Store Manager', 'expected lines (existing receipt)', 'return'); return this.store.get('ReceivingRecord', { 'receiving-id': id }); }

  /** ReceivingAgent.summarizeExceptions(receiving-id): message 10 (Use Case 5.3, AI step; template stand-in). */
  summarizeExceptions(rid) {
    this.trace(10, 'ReceivingRecord', 'ReceivingAgent', `summarizeExceptions(${rid})`);
    const items = this.discrepanciesOf(rid);
    const text = items.map(({ d, line }) => `${cap(productName(this.store.get('Product', { sku: line.sku })))} (${line.sku}): ${d['quantity-affected']} ${d['discrepancy-type'].replace('_', ' ')}, ${money(d['value-at-stake'])} at stake; recommended ${ACTION_LABEL[d['recommended-action']].toLowerCase()}.`).join(' ');
    this.store.meta('summary:' + rid, text);
    return text;
  }

  /** Messages 12 to 14: draft one claim per discrepancy of a supplier shipment, then ask the Store Manager. */
  draftClaims(rid) {
    const rec = this.store.get('ReceivingRecord', { 'receiving-id': rid });
    if (rec['supplier-id']) {
      for (const { d } of this.discrepanciesOf(rid)) {
        this.trace(12, 'ReceivingAgent', 'ReceivingAgent', 'draftSupplierClaim()', 'self');
        const msg = this.draftSupplierClaim(d['discrepancy-id']);
        this.createClaim(d['discrepancy-id'], msg);
      }
    }
    this.trace(14, 'ReceivingAgent', 'Store Manager', 'approval request', 'notify');
    this.notify(`Receipt ${rid}: ${this.discrepanciesOf(rid).length} discrepanc${this.discrepanciesOf(rid).length === 1 ? 'y' : 'ies'} waiting for your decision.`, rid);
  }

  /** ReceivingAgent.draftSupplierClaim(): the LLM-Discrepancy-Prompt step, here a fixed template. */
  draftSupplierClaim(did, action) {
    const { d, line, rec } = this.discrepancyContext(did);
    action = action || d['recommended-action'];
    const S = this.store;
    const p = S.get('Product', { sku: line.sku });
    const item = `${productName(p, 2)} (item ${line.sku})`;
    const q = d['quantity-affected'];
    const what = {
      damaged: `${q} of the ${line['counted-qty']} units of ${item} ${q === 1 ? 'was' : 'were'} damaged${line['inspection-notes'] ? ` (${line['inspection-notes'].toLowerCase()})` : ''}`,
      short: `only ${line['counted-qty']} of the ${line['expected-qty']} units of ${item} arrived, so ${q} ${q === 1 ? 'is' : 'are'} missing`,
      over: `${line['counted-qty']} units of ${item} arrived, ${q} more than the ${line['expected-qty']} we ordered`,
      wrong_item: `the box also held ${line['counted-qty']} units of ${item}, which we did not order`,
    }[d['discrepancy-type']];
    const ask = {
      request_credit: `Please issue a credit of ${money(d['value-at-stake'])}.`,
      accept_and_backorder: `Please ship the missing ${d['quantity-affected']} units as a backorder.`,
      return: 'Please arrange collection of the units for return.',
      accept: 'We will keep the units; no action is needed.',
    }[action];
    const sup = S.get('Supplier', { 'supplier-id': rec['supplier-id'] });
    const store = S.get('Location', { 'location-id': rec['location-id'] })['location-name'];
    const ref = `purchase order ${rec['po-id']}${rec['asn-number'] ? `, shipment notice ${rec['asn-number']}` : ''}`;
    return `Dear ${sup['supplier-name']},\n\nYour delivery for ${ref}, arrived at ${store} on ${day(rec['arrival-date-time'])}. On inspection, ${what}. ${ask}\n\nKind regards,\nStore Manager, ${store}`;
  }

  /** ReceivingAgent.postReceipt(receiving-id): message 18 (Use Case 5.4). */
  postReceipt(rid, from = 'Discrepancy') {
    if (from) this.trace(18, from, 'ReceivingAgent', `postReceipt(${rid})`);
    const S = this.store;
    const rec = S.get('ReceivingRecord', { 'receiving-id': rid });
    if (rec['receiving-status'] === 'discrepancy_open') throw new Rejected('"Post" is eliminated: a discrepancy has no approved action');
    if (rec['receiving-status'] === 'completed') throw new Rejected('The receipt is already posted');
    const lines = S.find('ReceivingLine', { 'receiving-id': rid });
    const transfer = S.get('InventoryTransfer', { 'receiving-id': rid });
    const asn = ASN_FEED.find((a) => a['asn-number'] === rec['asn-number']);
    // one stock-event per sku with accepted units; Use Case 1.1 applies the posting table (message 19)
    for (const l of lines) {
      if (l['po-line-id'] == null && !transfer && l['accepted-qty'] === 0) continue;
      let shipped = 0;
      if (transfer) shipped = (S.get('TransferLine', { 'transfer-id': transfer['transfer-id'], sku: l.sku }) || {})['shipped-qty'] || 0;
      else if (asn) shipped = (asn.lines.find((x) => x.sku === l.sku) || {})['shipped-qty'] || 0;
      if (l['accepted-qty'] > 0 || shipped > 0) {
        this.monitorInventory({ 'event-id': this.nextId('event', (n) => `EV-SW-${n}`), 'source-system': 'shelfwise', 'event-type': transfer ? 'transfer_received' : 'receipt',
          sku: l.sku, 'location-id': rec['location-id'], quantity: l['accepted-qty'], 'shipped-qty': shipped, 'event-date-time': this.now(), 'source-ref': rid });
      }
    }
    // purchase order lines and po-status
    if (rec['po-id']) {
      const poLines = S.find('PurchaseOrderLine', { 'po-id': rec['po-id'] });
      let allClosed = true;
      for (const pl of poLines) {
        const myLine = lines.find((l) => l['po-line-id'] === pl['po-line-id']);
        const received = this.qtyReceived(pl['po-line-id']) + (myLine ? myLine['accepted-qty'] : 0);
        const ds = myLine ? S.find('Discrepancy', { 'receiving-line-id': myLine['receiving-line-id'] }) : [];
        const closed = received >= pl['ordered-qty'] || (myLine && !ds.some((d) => d['approved-action'] === 'accept_and_backorder'));
        if (!closed) allClosed = false;
      }
      const status = allClosed ? 'received' : 'partially_received';
      S.update('PurchaseOrder', { 'po-id': rec['po-id'] }, { 'po-status': status });
      this.audit('Receiving Agent', `set po-status = ${status}`, rec['po-id']);
    }
    if (transfer) {
      for (const l of lines) {
        const tl = S.get('TransferLine', { 'transfer-id': transfer['transfer-id'], sku: l.sku });
        if (tl) S.update('TransferLine', { 'transfer-line-id': tl['transfer-line-id'] }, { 'received-qty': l['accepted-qty'] });
      }
      S.update('InventoryTransfer', { 'transfer-id': transfer['transfer-id'] }, { 'transfer-status': 'received' });
      this.audit('Receiving Agent', 'transfer received; Use Case 7.4 checks it against the shipped quantity', transfer['transfer-id']);
    }
    this.closeReceiving(rid);
    const rel = this.createRelease(rid);
    this.trace(22, 'ReceivingAgent', 'Store Manager', 'receipt confirmation', 'return');
    return rel;
  }

  // =================== InventoryMonitoringAgent «agent» ===================

  /** InventoryMonitoringAgent.monitorInventory(stock-event): message 19; posting table of Use Case 1.1. */
  monitorInventory(ev) {
    this.trace(19, 'ReceivingAgent', 'InventoryMonitoringAgent', `monitorInventory(${ev['event-type']}, ${ev.sku}, ${ev.quantity})`);
    const S = this.store;
    const key = { sku: ev.sku, 'location-id': ev['location-id'] };
    const inv = S.get('Inventory', key) || S.insert('Inventory', { ...key, 'on-hand-qty': 0, 'in-transit-qty': 0, 'reserved-qty': 0 });
    // receipt / transfer_received: on-hand +q, in-transit -s (s = shipped-qty of the ASN or transfer line)
    let inTransit = inv['in-transit-qty'] - ev['shipped-qty'];
    if (inTransit < 0) { inTransit = 0; this.notify(`In-transit quantity of ${ev.sku} would fall below 0; set to 0.`, ev['source-ref']); }
    S.update('Inventory', key, { 'on-hand-qty': inv['on-hand-qty'] + ev.quantity, 'in-transit-qty': inTransit, 'last-movement-date-time': ev['event-date-time'] });
    const mv = S.insert('StockMovement', { 'movement-id': this.nextId('movement', (n) => `MV-2026-00${n}`), 'event-id': ev['event-id'], sku: ev.sku, 'location-id': ev['location-id'],
      'movement-type': ev['event-type'], 'movement-qty': ev.quantity, 'sales-channel': null, 'source-ref': ev['source-ref'], 'movement-date-time': ev['event-date-time'], 'posting-status': 'posted' });
    this.audit('Inventory Monitoring Agent', `posted ${ev['event-type']} of ${ev.quantity} units`, mv['movement-id']);
    return mv;
  }

  // ============================ ReceivingRecord ============================

  /** ReceivingRecord.createReceivingRecord(po-id, asn-number): message 2. */
  createReceivingRecord({ po, asn, transfer }) {
    this.trace(2, 'ReceivingAgent', 'ReceivingRecord', `createReceivingRecord(${po ? po['po-id'] : '-'}, ${asn ? asn['asn-number'] : '-'})`);
    const S = this.store;
    const rid = this.nextId('receiving', (n) => `RC-2026-0${n}`);
    const rec = S.insert('ReceivingRecord', { 'receiving-id': rid, 'po-id': po ? po['po-id'] : null, 'supplier-id': po ? po['supplier-id'] : null,
      'location-id': MANAGER_LOCATION(S), 'asn-number': asn ? asn['asn-number'] : null, 'arrival-date-time': this.now(), 'received-by': MANAGER, 'receiving-status': 'awaiting_inspection' });
    if (transfer) S.update('InventoryTransfer', { 'transfer-id': transfer['transfer-id'] }, { 'receiving-id': rid });
    this.validateShipment(rid, po, transfer, asn);
    this.trace(4, 'ReceivingRecord', 'ReceivingAgent', 'expected lines', 'return');
    return rec;
  }

  /** ReceivingRecord.validateShipment(): message 3; one receiving-line per order line still open, or per transfer line. */
  validateShipment(rid, po, transfer, asn) {
    this.trace(3, 'ReceivingRecord', 'ReceivingRecord', 'validateShipment()', 'self');
    const S = this.store;
    let k = 1;
    const add = (row) => S.insert('ReceivingLine', { 'receiving-line-id': `${rid}-${String(k++).padStart(2, '0')}`, 'receiving-id': rid, ...row });
    if (transfer) {
      for (const tl of S.find('TransferLine', { 'transfer-id': transfer['transfer-id'] })) add({ 'po-line-id': null, sku: tl.sku, 'expected-qty': tl['shipped-qty'] });
    } else if (po) {
      // expected-qty = the ASN shipped-qty when an ASN line exists for the sku; otherwise ordered-qty - qty-already-received
      for (const pl of S.find('PurchaseOrderLine', { 'po-id': po['po-id'] })) {
        const open = pl['ordered-qty'] - this.qtyReceived(pl['po-line-id']);
        if (open <= 0) continue;
        const al = asn ? asn.lines.find((x) => x.sku === pl.sku) : null;
        add({ 'po-line-id': pl['po-line-id'], sku: pl.sku, 'expected-qty': al ? al['shipped-qty'] : open });
      }
    }
  }

  /**
   * ReceivingRecord.compareReceivingQuantities(receiving-id, counts): Method 2 of Section 15, message 6.
   * counts: [{ sku, 'counted-qty', 'damaged-qty', 'full-check', 'inspection-notes', 'photo-ref' }], one entry per sku.
   */
  compareReceivingQuantities(rid, counts) {
    this.trace(6, 'Store Manager', 'ReceivingRecord', `compareReceivingQuantities(${rid}, counts)`);
    const S = this.store;
    // 1. GET the receiving-record, its receiving-lines and the inspection-rule of its supplier
    const rec = S.get('ReceivingRecord', { 'receiving-id': rid });
    if (!rec) throw new Rejected(`No receiving record ${rid}`);
    const sup = rec['supplier-id'] ? S.get('Supplier', { 'supplier-id': rec['supplier-id'] }) : null;
    const mode = sup ? sup['inspection-mode'] : 'full';            // a transfer is always inspected in full
    // 2. check everything before changing anything
    if (rec['receiving-status'] !== 'awaiting_inspection') throw new Rejected('Inspection already submitted');
    if (!rec['po-id'] && !S.get('InventoryTransfer', { 'receiving-id': rid })) throw new Rejected('Unmatched shipment: identify its purchase order before counting');
    for (const c of counts) {
      if (!S.get('Product', { sku: c.sku })) throw new Rejected(`${c.sku} is not a known product; set it aside and report it`);
      for (const f of ['counted-qty', 'damaged-qty']) if (!Number.isInteger(c[f]) || c[f] < 0) throw new Rejected(`${c.sku}: ${f} must be a whole number of 0 or more`);
      if (c['damaged-qty'] > c['counted-qty']) throw new Rejected(`${c.sku}: damaged-qty is greater than counted-qty`);
      if (mode === 'sample' && c['damaged-qty'] > 0 && !c['full-check']) throw new Rejected(`Damage found in the sample: inspect ${c.sku} in full`);
    }
    if (new Set(counts.map((c) => c.sku)).size !== counts.length) throw new Rejected('Enter one count per item');
    const lines = S.find('ReceivingLine', { 'receiving-id': rid });
    for (const l of lines) if (!counts.some((c) => c.sku === l.sku)) throw new Rejected(`Line ${l.sku} not counted`);
    // 3.
    S.update('ReceivingRecord', { 'receiving-id': rid }, { 'receiving-status': 'in_inspection' });
    // 4. record the counts; an item that is not on the order gets its own line
    for (const c of counts) {
      let l = S.find('ReceivingLine', { 'receiving-id': rid }).find((x) => x.sku === c.sku);
      if (!l) {
        const n = S.find('ReceivingLine', { 'receiving-id': rid }).length + 1;
        l = S.insert('ReceivingLine', { 'receiving-line-id': `${rid}-${String(n).padStart(2, '0')}`, 'receiving-id': rid, 'po-line-id': null, sku: c.sku, 'expected-qty': 0 });
      }
      this.recordInspection(l['receiving-line-id'], c['counted-qty'], c['damaged-qty']);
      S.update('ReceivingLine', { 'receiving-line-id': l['receiving-line-id'] }, { 'inspection-notes': c['inspection-notes'] || null, 'photo-ref': c['photo-ref'] || null });
    }
    // 5. classify every line and open one discrepancy per gap
    let opened = 0;
    for (const l of S.find('ReceivingLine', { 'receiving-id': rid })) {
      const { 'counted-qty': cq, 'damaged-qty': dq, 'expected-qty': eq } = l;
      const id = l['receiving-line-id'];
      if (eq === 0) {
        S.update('ReceivingLine', { 'receiving-line-id': id }, { 'accepted-qty': 0, 'inspection-result': 'wrong_item' });
        this.identifyDiscrepancy(id, 'wrong_item', cq); opened++;
        continue;
      }
      const accepted = Math.max(0, Math.min(cq, eq) - dq);
      if (dq > 0) { this.identifyDiscrepancy(id, 'damaged', dq); opened++; }
      if (cq < eq) { this.identifyDiscrepancy(id, 'short', eq - cq); opened++; }
      else if (cq > eq) { this.identifyDiscrepancy(id, 'over', cq - eq); opened++; }
      const result = dq > 0 ? 'damaged' : cq < eq ? 'short' : cq > eq ? 'over' : 'accepted';
      S.update('ReceivingLine', { 'receiving-line-id': id }, { 'accepted-qty': accepted, 'inspection-result': result });
    }
    // 6.
    if (opened > 0) {
      S.update('ReceivingRecord', { 'receiving-id': rid }, { 'receiving-status': 'discrepancy_open' });
      this.summarizeExceptions(rid);
    } else {
      this.postReceipt(rid, 'ReceivingRecord');
    }
    // 7.
    this.audit(MANAGER, 'inspection recorded', rid);
    this.trace(11, 'ReceivingRecord', 'Store Manager', 'inspection results', 'return');
    if (opened > 0) this.draftClaims(rid);            // the agent's work after the hand-off (messages 12 to 14)
    // 8.
    return S.find('ReceivingLine', { 'receiving-id': rid }).map((l) => ({ 'receiving-line-id': l['receiving-line-id'], 'accepted-qty': l['accepted-qty'], 'inspection-result': l['inspection-result'] }));
  }

  /** ReceivingRecord.closeReceiving(): message 20. */
  closeReceiving(rid) {
    this.trace(20, 'ReceivingAgent', 'ReceivingRecord', 'closeReceiving()');
    this.store.update('ReceivingRecord', { 'receiving-id': rid }, { 'receiving-status': 'completed' });
    this.audit('Receiving Agent', 'receipt posted; receiving-status = completed', rid);
  }

  // ============================= ReceivingLine =============================

  /** ReceivingLine.recordInspection(counted-qty, damaged-qty): message 7. */
  recordInspection(lineId, counted, damaged) {
    this.trace(7, 'ReceivingRecord', 'ReceivingLine', `recordInspection(${counted}, ${damaged})`);
    this.store.update('ReceivingLine', { 'receiving-line-id': lineId }, { 'counted-qty': counted, 'damaged-qty': damaged });
  }

  // ============================== Discrepancy ==============================

  /** Discrepancy.identifyDiscrepancy(receiving-line-id, discrepancy-type, quantity-affected): message 8, with message 9 in the same step. */
  identifyDiscrepancy(lineId, type, qty) {
    this.trace(8, 'ReceivingRecord', 'Discrepancy', `identifyDiscrepancy(${lineId}, ${type}, ${qty})`);
    const S = this.store;
    const line = S.get('ReceivingLine', { 'receiving-line-id': lineId });
    const rec = S.get('ReceivingRecord', { 'receiving-id': line['receiving-id'] });
    const did = this.nextId('discrepancy', (n) => `DS-2026-00${n}`);
    const d = S.insert('Discrepancy', { 'discrepancy-id': did, 'receiving-line-id': lineId, 'discrepancy-type': type, 'quantity-affected': qty,
      'value-at-stake': Math.round(qty * this.unitCost(line.sku, line['po-line-id']) * 100) / 100, 'recommended-action': this.recommendAction(type, rec),
      'approved-action': null, 'approved-by': null, 'discrepancy-status': 'open' });
    this.audit('Receiving Agent', `opened ${type} discrepancy of ${qty} units`, did);
    return d;
  }

  /** Discrepancy.recommendAction(): message 9; rule-based (the agent explains it, the Store Manager decides). */
  recommendAction(type, rec) {
    this.trace(9, 'Discrepancy', 'Discrepancy', 'recommendAction()', 'self');
    return rec['supplier-id'] ? RECOMMEND[type] : 'accept';
  }

  /** Method 1 of Section 15: Discrepancy.resolveDiscrepancy(approved-action, approved-by, claim-message); message 15. */
  resolveDiscrepancy(did, action, approvedBy, claimMessage) {
    this.trace(15, 'Store Manager', 'Discrepancy', `resolveDiscrepancy(${action}, ${approvedBy}, claim-message)`);
    const S = this.store;
    // 1. GET the discrepancy, its receiving-line, its receiving-record and, for a supplier receipt, its supplier-claim
    const { d, line, rec } = this.discrepancyContext(did);
    const claim = rec['supplier-id'] ? S.get('SupplierClaim', { 'discrepancy-id': did }) : null;
    if (rec['supplier-id'] && !claim) throw new Rejected('No supplier claim has been drafted for this discrepancy yet');
    // pre-condition: approved-by is the Store Manager of the receiving-record's location
    const sm = S.get('StoreManager', { 'manager-id': approvedBy });
    if (!sm || sm['location-id'] !== rec['location-id']) throw new Rejected('Only the Store Manager of this store can decide');
    // 2.
    if (rec['receiving-status'] !== 'discrepancy_open') throw new Rejected('The receipt is posted; the decision can no longer change');
    if (['resolved', 'disputed'].includes(d['discrepancy-status'])) return d['discrepancy-status'];
    if (d['discrepancy-status'] === 'claim_sent' && action === 'accept') throw new Rejected('A sent claim cannot be withdrawn; choose another action');
    // 3.
    const allowed = rec['supplier-id'] ? ALLOWED[d['discrepancy-type']] : ['accept'];
    if (!allowed.includes(action)) throw new Rejected(`${ACTION_LABEL[action] || action} is not allowed for this discrepancy`);
    // 4.
    if (action === 'accept') {
      if (['over', 'damaged'].includes(d['discrepancy-type'])) {
        S.update('ReceivingLine', { 'receiving-line-id': line['receiving-line-id'] }, { 'accepted-qty': Math.min(line['counted-qty'], line['accepted-qty'] + d['quantity-affected']) });
      } else if (d['discrepancy-type'] === 'wrong_item') {
        S.update('ReceivingLine', { 'receiving-line-id': line['receiving-line-id'] }, { 'accepted-qty': line['counted-qty'] - line['damaged-qty'] });
      }
    }
    // 5.
    S.update('Discrepancy', { 'discrepancy-id': did }, { 'approved-action': action, 'approved-by': approvedBy });
    // 6.
    let status;
    if (action === 'accept') status = 'resolved';
    else {
      // the Store Manager's edited claim, or the agent's claim drafted again for the approved action
      const text = claimMessage && claimMessage.trim() && claimMessage.trim() !== claim['claim-message'] ? claimMessage.trim() : this.draftSupplierClaim(did, action);
      S.update('SupplierClaim', { 'claim-id': claim['claim-id'] }, { 'claim-message': text });
      this.sendClaim(claim['claim-id']);
      status = 'claim_sent';
    }
    S.update('Discrepancy', { 'discrepancy-id': did }, { 'discrepancy-status': status });
    // 7.
    if (rec['supplier-id']) this.updatePerformanceScore(rec['supplier-id']);
    // 8.
    const undecided = this.discrepanciesOf(rec['receiving-id']).some(({ d: x }) => x['approved-action'] == null);
    if (!undecided) {
      S.update('ReceivingRecord', { 'receiving-id': rec['receiving-id'] }, { 'receiving-status': 'in_inspection' });
      this.postReceipt(rec['receiving-id'], 'Discrepancy');
    }
    // 9.
    this.audit(approvedBy, `discrepancy decided: ${action}`, did);
    if (status === 'claim_sent') this.audit('Receiving Agent', 'supplier claim sent', claim['claim-id']);
    // 10.
    return status;
  }

  // ============================= SupplierClaim =============================

  /** SupplierClaim.createClaim(claim-message): message 13. */
  createClaim(did, message) {
    this.trace(13, 'ReceivingAgent', 'SupplierClaim', 'createClaim(claim-message)');
    const { rec } = this.discrepancyContext(did);
    return this.store.insert('SupplierClaim', { 'claim-id': this.nextId('claim', (n) => `CL-2026-00${n}`), 'discrepancy-id': did, 'supplier-id': rec['supplier-id'],
      'po-id': rec['po-id'], 'claim-message': message, 'sent-date-time': null });
  }

  /** SupplierClaim.sendClaim(): message 16. Sending is simulated: the claim is time-stamped as sent. */
  sendClaim(claimId) {
    this.trace(16, 'Discrepancy', 'SupplierClaim', 'sendClaim()');
    this.store.update('SupplierClaim', { 'claim-id': claimId }, { 'sent-date-time': this.now() });
  }

  // =============================== Supplier ===============================

  /** Supplier.updatePerformanceScore(): message 17; discrepancy-rate over the last 12 months. */
  updatePerformanceScore(supplierId) {
    this.trace(17, 'Discrepancy', 'Supplier', 'updatePerformanceScore()');
    const S = this.store;
    const h = SUPPLIER_HISTORY[supplierId] || { lines: 0, linesWithDiscrepancy: 0 };
    let lines = h.lines, withD = h.linesWithDiscrepancy;
    for (const r of S.find('ReceivingRecord', { 'supplier-id': supplierId })) {
      for (const l of S.find('ReceivingLine', { 'receiving-id': r['receiving-id'] })) {
        if (l['counted-qty'] == null) continue;
        lines++;
        if (S.find('Discrepancy', { 'receiving-line-id': l['receiving-line-id'] }).length) withD++;
      }
    }
    const rate = lines ? Math.round((withD / lines) * 10000) / 10000 : 0;
    S.update('Supplier', { 'supplier-id': supplierId }, { 'discrepancy-rate': rate });
    return rate;
  }

  // ============================ StorageRelease ============================

  /** StorageRelease.createRelease(): message 21; starts the Storage process (Use Case 6.1). */
  createRelease(rid) {
    this.trace(21, 'ReceivingAgent', 'StorageRelease', 'createRelease()');
    const S = this.store;
    const rel = S.insert('StorageRelease', { 'release-id': this.nextId('release', (n) => `SR-2026-0${n}`), 'receiving-id': rid, 'release-date-time': this.now(), 'release-status': 'open' });
    const rec = S.get('ReceivingRecord', { 'receiving-id': rid });
    for (const l of S.find('ReceivingLine', { 'receiving-id': rid })) {
      if (l['accepted-qty'] > 0) S.insert('StorageReleaseLine', { 'release-id': rel['release-id'], sku: l.sku, 'location-id': rec['location-id'], 'accepted-qty': l['accepted-qty'] });
    }
    this.audit('Receiving Agent', 'created storage-release for the Storage process', rel['release-id']);
    return rel;
  }

  // ================================ helpers ================================
  qtyReceived(poLineId) {
    const S = this.store;
    return S.find('ReceivingLine', { 'po-line-id': poLineId })
      .filter((l) => (S.get('ReceivingRecord', { 'receiving-id': l['receiving-id'] }) || {})['receiving-status'] === 'completed')
      .reduce((a, l) => a + (l['accepted-qty'] || 0), 0);
  }
  unitCost(sku, poLineId) {
    const S = this.store;
    if (poLineId) return S.get('PurchaseOrderLine', { 'po-line-id': poLineId })['unit-cost'];
    const any = S.find('PurchaseOrderLine', { sku });                  // most recent purchase-order-line for the sku
    if (any.length) return any[any.length - 1]['unit-cost'];
    const style = (S.get('Product', { sku }) || {})['style-code'];     // otherwise the same style in another size
    const same = S.all('PurchaseOrderLine').filter((l) => (S.get('Product', { sku: l.sku }) || {})['style-code'] === style);
    return same.length ? same[same.length - 1]['unit-cost'] : (UNIT_COST[sku] ?? 0);
  }
  discrepancyContext(did) {
    const S = this.store;
    const d = S.get('Discrepancy', { 'discrepancy-id': did });
    if (!d) throw new Rejected(`No discrepancy ${did}`);
    const line = S.get('ReceivingLine', { 'receiving-line-id': d['receiving-line-id'] });
    const rec = S.get('ReceivingRecord', { 'receiving-id': line['receiving-id'] });
    return { d, line, rec };
  }
  discrepanciesOf(rid) {
    const S = this.store;
    return S.find('ReceivingLine', { 'receiving-id': rid }).flatMap((line) => S.find('Discrepancy', { 'receiving-line-id': line['receiving-line-id'] }).map((d) => ({ d, line })));
  }
  allowedActions(did) {
    const { d, rec } = this.discrepancyContext(did);
    return rec['supplier-id'] ? ALLOWED[d['discrepancy-type']] : ['accept'];
  }
  riskFlag(did) {
    const { d, rec } = this.discrepancyContext(did);
    const rule = this.store.find('ApprovalRule', { 'rule-type': 'discrepancy' })[0];
    if (!rule || !rec['supplier-id']) return { high: false, text: rec['supplier-id'] ? 'No discrepancy rule' : 'Transfer between stores' };
    const rate = this.store.get('Supplier', { 'supplier-id': rec['supplier-id'] })['discrepancy-rate'];
    const high = d['value-at-stake'] > rule['value-limit'] || rate > rule['max-supplier-discrepancy-rate'];
    return { high, text: `${high ? 'above' : 'below'} ${money(rule['value-limit'])} and ${Math.round(rule['max-supplier-discrepancy-rate'] * 100)}%` };
  }
  explain(did) {   // the agent's plain-language explanation of the recommended action (template stand-in)
    const { d, line, rec } = this.discrepancyContext(did);
    const v = money(d['value-at-stake']), q = d['quantity-affected'];
    if (!rec['supplier-id']) return `A transfer between two H&S stores has no supplier to claim from, so the gap is accepted; Use Case 7.4 flags the shortfall for the source store.`;
    return {
      damaged: `${q} damaged unit${q > 1 ? 's' : ''} worth ${v}: a credit note is quicker than a return, and the ${line['accepted-qty']} good units are posted as soon as you decide.`,
      short: `${q} unit${q > 1 ? 's' : ''} did not arrive (${v}). A backorder keeps the order open so the supplier ships the rest; choose request credit to close it instead.`,
      over: `${q} unit${q > 1 ? 's' : ''} more than ordered (${v}). Returning them keeps stock at the planned level; accept them if the store can sell them.`,
      wrong_item: `${line['counted-qty']} unit${line['counted-qty'] > 1 ? 's' : ''} of ${line.sku} were not on ${rec['po-id']}. Returning them is the default; accept only if the store wants the item.`,
    }[d['discrepancy-type']];
  }
}

function MANAGER_LOCATION(S) { return S.get('StoreManager', { 'manager-id': MANAGER })['location-id']; }
