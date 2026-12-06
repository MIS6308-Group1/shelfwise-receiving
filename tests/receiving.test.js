// Checks the app against the project report: the worked example of Sections 10 to 12, the rules of Methods 1 and 2
// (Section 15) and the constraints of Section 13. Every test runs on both stores, SQLite and in-browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteStore, MemoryStore, ConstraintError } from '../src/db.js';
import { seed, makeApi } from '../src/api.js';
import { System } from '../src/methods.js';

const stores = { sqlite: () => new SqliteStore(DatabaseSync), memory: () => new MemoryStore() };

function setup(kind) {
  const store = stores[kind]();
  seed(store);
  return { store, api: makeApi(store), sys: new System(store) };
}
const ok = (r) => { assert.equal(r.ok, true, r.error); return r.result; };
const inv = (store, sku) => store.get('Inventory', { sku, 'location-id': 'STR-0147' });

for (const kind of Object.keys(stores)) {
  test(`[${kind}] report example: 21 expected, 1 damaged, request credit, 20 posted`, () => {
    const { store, api } = setup(kind);
    const rec = ok(api.scan({ ref: 'ASN-LSD-77812' }));
    assert.equal(rec['receiving-id'], 'RC-2026-020551');                  // Use Case 5.1 example
    assert.equal(rec['receiving-status'], 'awaiting_inspection');
    const lines = store.find('ReceivingLine', { 'receiving-id': rec['receiving-id'] });
    assert.deepEqual(lines.map((l) => [l['receiving-line-id'], l['po-line-id'], l['expected-qty']]), [['RC-2026-020551-01', 'PO-2026-044817-01', 21]]);

    const res = ok(api.submitInspection({ receivingId: rec['receiving-id'], counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 1, 'inspection-notes': 'Torn seam, 1 unit' }] }));
    assert.deepEqual(res, [{ 'receiving-line-id': 'RC-2026-020551-01', 'accepted-qty': 20, 'inspection-result': 'damaged' }]);   // Section 12.2
    const [d] = store.all('Discrepancy');
    assert.equal(d['discrepancy-type'], 'damaged');
    assert.equal(d['quantity-affected'], 1);
    assert.equal(d['value-at-stake'], 18.4);                              // Section 12.3
    assert.equal(d['recommended-action'], 'request_credit');
    assert.equal(store.get('ReceivingRecord', { 'receiving-id': rec['receiving-id'] })['receiving-status'], 'discrepancy_open');
    const claim = store.get('SupplierClaim', { 'discrepancy-id': d['discrepancy-id'] });
    assert.match(claim['claim-message'], /credit of \$18\.40/);
    assert.equal(claim['sent-date-time'], null);
    assert.equal(inv(store, 'DNM-1042-IND-32-SLM')['on-hand-qty'], 1);      // nothing posted before the decision

    assert.equal(ok(api.resolve({ discrepancyId: d['discrepancy-id'], action: 'request_credit' })), 'claim_sent');
    const after = store.get('ReceivingRecord', { 'receiving-id': rec['receiving-id'] });
    assert.equal(after['receiving-status'], 'completed');
    assert.equal(store.get('ReceivingLine', { 'receiving-line-id': 'RC-2026-020551-01' })['accepted-qty'], 20);
    assert.notEqual(store.get('SupplierClaim', { 'claim-id': claim['claim-id'] })['sent-date-time'], null);
    const i = inv(store, 'DNM-1042-IND-32-SLM');
    assert.equal(i['on-hand-qty'], 21);                                    // 1 + 20
    assert.equal(i['in-transit-qty'], 0);                                  // in-transit -21: the ASN shipped-qty clears
    const [mv] = store.find('StockMovement', { 'source-ref': 'RC-2026-020551' });
    assert.equal(mv['movement-type'], 'receipt');
    assert.equal(mv['movement-qty'], 20);
    assert.equal(mv['event-id'], 'EV-SW-90233');                            // Use Case 5.4 example
    assert.equal(store.get('PurchaseOrder', { 'po-id': 'PO-2026-044817' })['po-status'], 'received');
    const rel = store.get('StorageRelease', { 'receiving-id': rec['receiving-id'] });
    assert.equal(rel['release-id'], 'SR-2026-015530');                      // Use Case 5.4 example
    assert.equal(store.get('StorageReleaseLine', { 'release-id': rel['release-id'] })['accepted-qty'], 20);
    assert.equal(store.get('Supplier', { 'supplier-id': 'SUP-DEN-01' })['discrepancy-rate'], 0.0357);   // 2 of 56 lines
  });

  test(`[${kind}] sequence diagram: messages fire in the order of Figure 11`, () => {
    const { store, api } = setup(kind);
    const rec = ok(api.scan({ ref: 'ASN-LSD-77812' }));
    ok(api.submitInspection({ receivingId: rec['receiving-id'], counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 1 }] }));
    ok(api.resolve({ discrepancyId: store.all('Discrepancy')[0]['discrepancy-id'], action: 'request_credit' }));
    const order = JSON.parse(store.meta('trace')).map((t) => t.no);
    assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
    // a clean receipt: messages 8 to 10 and 12 to 17 do not occur, and Method 2 posts the receipt itself
    const s2 = setup(kind);
    const r2 = ok(s2.api.scan({ ref: 'ASN-LSD-77812' }));
    ok(s2.api.submitInspection({ receivingId: r2['receiving-id'], counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 0 }] }));
    assert.deepEqual(JSON.parse(s2.store.meta('trace')).map((t) => t.no), [1, 2, 3, 4, 5, 6, 7, 18, 19, 20, 21, 22, 11]);
  });

  test(`[${kind}] Method 2 validates before changing anything`, () => {
    const { store, api } = setup(kind);
    const rid = ok(api.scan({ ref: 'PO-2026-044817' }))['receiving-id'];
    let r = api.submitInspection({ receivingId: rid, counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 2, 'damaged-qty': 3 }] });
    assert.equal(r.ok, false); assert.match(r.error, /damaged-qty is greater than counted-qty/);
    r = api.submitInspection({ receivingId: rid, counts: [{ sku: 'ZZZ-0000', 'counted-qty': 1, 'damaged-qty': 0 }, { sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 0 }] });
    assert.match(r.error, /not a known product/);
    r = api.submitInspection({ receivingId: rid, counts: [] });
    assert.match(r.error, /not counted/);
    assert.equal(store.get('ReceivingRecord', { 'receiving-id': rid })['receiving-status'], 'awaiting_inspection');   // unchanged
    ok(api.submitInspection({ receivingId: rid, counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 0 }] }));
    assert.equal(store.get('ReceivingRecord', { 'receiving-id': rid })['receiving-status'], 'completed');   // clean receipt posts at once
    r = api.submitInspection({ receivingId: rid, counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 0 }] });
    assert.match(r.error, /already submitted/);
  });

  test(`[${kind}] one line with damage and a short count opens two discrepancies`, () => {
    const { store, api } = setup(kind);
    const rid = ok(api.scan({ ref: 'ASN-LSD-77812' }))['receiving-id'];
    ok(api.submitInspection({ receivingId: rid, counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 18, 'damaged-qty': 1 }] }));
    const line = store.get('ReceivingLine', { 'receiving-id': rid });
    assert.equal(line['accepted-qty'], 17);
    assert.equal(line['inspection-result'], 'damaged');
    const ds = store.all('Discrepancy').map((d) => [d['discrepancy-type'], d['quantity-affected']]).sort();
    assert.deepEqual(ds, [['damaged', 1], ['short', 3]]);
    const [dmg, short] = ['damaged', 'short'].map((t) => store.get('Discrepancy', { 'discrepancy-type': t }));
    // Method 1, step 3: returning goods that never arrived is not allowed
    assert.match(api.resolve({ discrepancyId: short['discrepancy-id'], action: 'return' }).error, /not allowed/);
    ok(api.resolve({ discrepancyId: dmg['discrepancy-id'], action: 'accept' }));            // accept adds the damaged unit
    assert.equal(store.get('ReceivingLine', { 'receiving-id': rid })['accepted-qty'], 18);
    assert.equal(store.get('ReceivingRecord', { 'receiving-id': rid })['receiving-status'], 'discrepancy_open');   // still one undecided
    ok(api.resolve({ discrepancyId: short['discrepancy-id'], action: 'accept_and_backorder' }));
    assert.equal(store.get('PurchaseOrder', { 'po-id': 'PO-2026-044817' })['po-status'], 'partially_received');   // backorder keeps it open
    assert.equal(inv(store, 'DNM-1042-IND-32-SLM')['on-hand-qty'], 19);
    assert.equal(inv(store, 'DNM-1042-IND-32-SLM')['in-transit-qty'], 0);
  });

  test(`[${kind}] sample inspection: damage in the sample needs a full check`, () => {
    const { store, api } = setup(kind);
    const rid = ok(api.scan({ ref: 'ASN-DVD-30418' }))['receiving-id'];
    const counts = [{ sku: 'DNM-1042-IND-34-SLM', 'counted-qty': 20, 'damaged-qty': 2 }, { sku: 'DNM-1042-IND-30-SLM', 'counted-qty': 12, 'damaged-qty': 0 }];
    assert.match(api.submitInspection({ receivingId: rid, counts }).error, /inspect DNM-1042-IND-34-SLM in full/);
    counts[0]['full-check'] = true;
    ok(api.submitInspection({ receivingId: rid, counts }));
    const ds = store.all('Discrepancy').map((d) => [d['discrepancy-type'], d['quantity-affected'], d['recommended-action']]).sort();
    assert.deepEqual(ds, [['damaged', 2, 'request_credit'], ['over', 2, 'return']]);
    const over = store.get('Discrepancy', { 'discrepancy-type': 'over' });
    ok(api.resolve({ discrepancyId: over['discrepancy-id'], action: 'accept' }));
    const dmg = store.get('Discrepancy', { 'discrepancy-type': 'damaged' });
    ok(api.resolve({ discrepancyId: dmg['discrepancy-id'], action: 'return' }));
    assert.equal(store.get('ReceivingLine', { sku: 'DNM-1042-IND-34-SLM' })['accepted-qty'], 18);   // 16 good + 2 over accepted
    assert.equal(store.get('PurchaseOrder', { 'po-id': 'PO-2026-044906' })['po-status'], 'received');
  });

  test(`[${kind}] transfer from another store: no supplier, accept only, no claim`, () => {
    const { store, api } = setup(kind);
    const rec = ok(api.scan({ ref: 'IT-2026-001857' }));
    assert.equal(rec['supplier-id'], null);
    assert.equal(store.get('InventoryTransfer', { 'transfer-id': 'IT-2026-001857' })['receiving-id'], rec['receiving-id']);
    ok(api.submitInspection({ receivingId: rec['receiving-id'], counts: [{ sku: 'KNT-2210-OAT-L', 'counted-qty': 5, 'damaged-qty': 0 }] }));
    const d = store.all('Discrepancy')[0];
    assert.equal(d['recommended-action'], 'accept');
    assert.equal(store.all('SupplierClaim').length, 0);
    assert.match(api.resolve({ discrepancyId: d['discrepancy-id'], action: 'request_credit' }).error, /not allowed/);
    ok(api.resolve({ discrepancyId: d['discrepancy-id'], action: 'accept' }));
    const i = inv(store, 'KNT-2210-OAT-L');
    assert.equal(i['on-hand-qty'], 8);                                     // 3 + 5
    assert.equal(i['in-transit-qty'], 0);                                  // in-transit -6: the shipped-qty of the transfer line
    assert.equal(store.find('StockMovement', { 'movement-type': 'transfer_received' }).length, 1);
    assert.equal(store.get('TransferLine', { 'transfer-line-id': 'IT-2026-001857-01' })['received-qty'], 5);
  });

  test(`[${kind}] matching rules: duplicates and unmatched shipments`, () => {
    const { store, api } = setup(kind);
    const a = ok(api.scan({ ref: 'ASN-LSD-77812' }));
    const b = ok(api.scan({ ref: 'PO-2026-044817' }));
    assert.equal(a['receiving-id'], b['receiving-id']);                    // no second record for the same shipment
    assert.equal(store.all('ReceivingRecord').length, 1);
    // Use Case 5.1, task 6: no open PO matches, so a record without a po-id is created and the Store Manager is alerted
    const u = ok(api.scan({ ref: 'PO-1999-000001' }));
    assert.equal(u.unmatched, true);
    assert.equal(u['po-id'], null);
    assert.match(JSON.parse(store.meta('alerts'))[0].text, /Unmatched shipment PO-1999-000001/);
    assert.match(api.submitInspection({ receivingId: u['receiving-id'], counts: [] }).error, /identify its purchase order/);
  });

  test(`[${kind}] scanning the PO number picks up its ASN, so in-transit still clears`, () => {
    const { store, api } = setup(kind);
    const rec = ok(api.scan({ ref: 'PO-2026-044817' }));
    assert.equal(rec['asn-number'], 'ASN-LSD-77812');
    ok(api.submitInspection({ receivingId: rec['receiving-id'], counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 0 }] }));
    assert.equal(inv(store, 'DNM-1042-IND-32-SLM')['on-hand-qty'], 22);
    assert.equal(inv(store, 'DNM-1042-IND-32-SLM')['in-transit-qty'], 0);
  });

  test(`[${kind}] the claim sent matches the approved action`, () => {
    const { store, api } = setup(kind);
    const rid = ok(api.scan({ ref: 'ASN-LSD-77812' }))['receiving-id'];
    ok(api.submitInspection({ receivingId: rid, counts: [{ sku: 'DNM-1042-IND-32-SLM', 'counted-qty': 21, 'damaged-qty': 1 }] }));
    const d = store.all('Discrepancy')[0];
    const draft = store.get('SupplierClaim', { 'discrepancy-id': d['discrepancy-id'] })['claim-message'];
    ok(api.resolve({ discrepancyId: d['discrepancy-id'], action: 'return', claimMessage: draft }));   // unedited draft
    const sent = store.get('SupplierClaim', { 'discrepancy-id': d['discrepancy-id'] })['claim-message'];
    assert.match(sent, /collection of the units for return/);
    assert.doesNotMatch(sent, /credit/);
  });

  test(`[${kind}] Section 13 constraints are enforced by the database`, () => {
    const { store } = setup(kind);
    assert.throws(() => store.insert('Discrepancy', { 'discrepancy-id': 'X', 'receiving-line-id': 'NOPE', 'discrepancy-type': 'short', 'quantity-affected': 1, 'value-at-stake': 1, 'recommended-action': 'accept', 'discrepancy-status': 'open' }), ConstraintError);   // foreign key
    assert.throws(() => store.update('Supplier', { 'supplier-id': 'SUP-DEN-01' }, { 'discrepancy-rate': 1.5 }), ConstraintError);   // 0 to 1
    assert.throws(() => store.update('PurchaseOrder', { 'po-id': 'PO-2026-044817' }, { 'po-status': 'lost' }), ConstraintError);    // value list
  });
}

test('[sqlite] the SQL schema itself rejects bad rows (CHECK, NOT NULL, FOREIGN KEY)', () => {
  const { store } = setup('sqlite');
  assert.throws(() => store.db.exec(`UPDATE "PurchaseOrder" SET "po-status" = 'lost'`));
  assert.throws(() => store.db.exec(`INSERT INTO "ReceivingLine" ("receiving-line-id", "receiving-id", "sku", "expected-qty") VALUES ('X', 'NO-SUCH-RECEIPT', 'DNM-1042-IND-32-SLM', 1)`));
  assert.throws(() => store.db.exec(`INSERT INTO "Supplier" ("supplier-id", "supplier-name", "discrepancy-rate", "inspection-mode") VALUES ('S', NULL, 0.1, 'full')`));
});
