// The operations the screens call. The same functions run in the Node server (SQLite) and in the browser demo (MemoryStore).
import { System, Rejected, ACTION_LABEL, productName, cap } from './methods.js';
import { SEED, COUNTERS, START_TIME, ASN_FEED, MANAGER } from './seed.js';
import { SCHEMA } from './schema.js';

export function seed(store) {
  for (const t of Object.keys(SCHEMA)) for (const row of SEED[t] || []) store.insert(t, row);
  store.meta('clock', START_TIME);
  for (const [k, v] of Object.entries(COUNTERS)) store.meta('counter:' + k, v);
  store.meta('trace', '[]');
  store.meta('alerts', '[]');
}

export function makeApi(store) {
  const sys = new System(store);
  const run = (fn, minutes = 2) => {
    try {
      const r = store.transaction(() => { sys.tick(minutes); return fn(); });
      return { ok: true, result: r };
    } catch (e) {
      if (e.alert) sys.notify(e.alert.text, e.alert.ref);   // the alert is kept even though the scan changed nothing else
      return { ok: false, error: e.message, rejected: e instanceof Rejected };
    }
  };
  return {
    /** Scan or select a shipment: ASN number, PO number or transfer number (Use Case 5.1). */
    scan: ({ ref }) => run(() => sys.matchShipment(ref)),
    /** Submit the counts of a receipt (Use Case 5.2, Method 2). */
    submitInspection: ({ receivingId, counts }) => run(() => sys.compareReceivingQuantities(receivingId, counts), 70),
    /** Decide one discrepancy (Use Case 5.3, Method 1). */
    resolve: ({ discrepancyId, action, claimMessage }) => run(() => sys.resolveDiscrepancy(discrepancyId, action, MANAGER, claimMessage), 26),
    /** The agent's claim drafted for a chosen action (shown before the Store Manager approves). */
    draftClaim: ({ discrepancyId, action }) => { try { return { ok: true, result: sys.draftSupplierClaim(discrepancyId, action) }; } catch (e) { return { ok: false, error: e.message }; } },
    /** Everything the screens show. */
    state: () => ({ ok: true, result: snapshot(store, sys) }),
  };
}

function snapshot(S, sys) {
  const recs = S.all('ReceivingRecord').map((r) => {
    const lines = S.find('ReceivingLine', { 'receiving-id': r['receiving-id'] });
    const discrepancies = sys.discrepanciesOf(r['receiving-id']).map(({ d, line }) => ({
      ...d, sku: line.sku, line, claim: S.get('SupplierClaim', { 'discrepancy-id': d['discrepancy-id'] }),
      allowed: sys.allowedActions(d['discrepancy-id']), risk: sys.riskFlag(d['discrepancy-id']), explanation: sys.explain(d['discrepancy-id']),
    }));
    const sup = r['supplier-id'] ? S.get('Supplier', { 'supplier-id': r['supplier-id'] }) : null;
    const transfer = S.get('InventoryTransfer', { 'receiving-id': r['receiving-id'] });
    return { ...r, lines, discrepancies, supplier: sup, transfer, summary: S.meta('summary:' + r['receiving-id']),
      release: S.get('StorageRelease', { 'receiving-id': r['receiving-id'] }) };
  });
  const pn = (sku) => cap(productName(S.get('Product', { sku })));
  const supName = (id) => (S.get('Supplier', { 'supplier-id': id }) || {})['supplier-name'] || id;
  const locName = (id) => (S.get('Location', { 'location-id': id }) || {})['location-name'] || id;
  const inbound = [
    ...ASN_FEED.filter((a) => {
      const po = S.get('PurchaseOrder', { 'po-id': a['po-id'] });
      return po && ['open', 'partially_received'].includes(po['po-status']) && !recs.some((r) => r['asn-number'] === a['asn-number']);
    }).map((a) => ({ ref: a['asn-number'], kind: 'Shipment notice', title: `${supName(a['supplier-id'])}`, codes: `Purchase order ${a['po-id']} · supplier ${a['supplier-id']}`,
      detail: a.lines.map((l) => `${l['shipped-qty']} × ${pn(l.sku)}`).join('; ') })),
    ...S.all('InventoryTransfer').filter((t) => t['transfer-status'] === 'shipped' && !t['receiving-id']).map((t) => ({
      ref: t['transfer-id'], kind: 'Store transfer', title: `Transfer from ${locName(t['source-location-id'])}`, codes: `${t['source-location-id']} → ${t['destination-location-id']}`,
      detail: S.find('TransferLine', { 'transfer-id': t['transfer-id'] }).map((l) => `${l['shipped-qty']} × ${pn(l.sku)}`).join('; ') })),
  ];
  return {
    names: { product: Object.fromEntries(S.all('Product').map((p) => [p.sku, pn(p.sku)])), supplier: Object.fromEntries(S.all('Supplier').map((x) => [x['supplier-id'], x['supplier-name']])),
      location: Object.fromEntries(S.all('Location').map((x) => [x['location-id'], x['location-name']])) },
    now: S.meta('clock'), manager: MANAGER, receipts: recs.reverse(), inbound, products: S.all('Product'),
    trace: JSON.parse(S.meta('trace') || '[]'), alerts: JSON.parse(S.meta('alerts') || '[]'),
    tables: Object.fromEntries(['ReceivingRecord', 'ReceivingLine', 'Discrepancy', 'SupplierClaim', 'Inventory', 'StockMovement', 'PurchaseOrder', 'PurchaseOrderLine',
      'Supplier', 'StorageRelease', 'StorageReleaseLine', 'InventoryTransfer', 'TransferLine', 'AuditLogEntry'].map((t) => [t, S.all(t)])),
    actionLabels: ACTION_LABEL,
  };
}
