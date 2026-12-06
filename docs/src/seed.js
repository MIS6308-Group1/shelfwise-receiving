// Sample data. The first shipment is the worked example of the project report (Sections 10 to 12):
// PO-2026-044817, 21 units of DNM-1042-IND-32-SLM from SUP-DEN-01 against ASN-LSD-77812, arriving 9 December 2026.
// The second supplier shipment and the transfer are extra sample data for the demo, in the same style.

export const START_TIME = '2026-12-09T08:40:00-06:00';
export const STORE = 'STR-0147';
export const MANAGER = 'SM-0147';

// Advance shipment notices recorded by the Procurement process (Use Case 4.4). They are messages from the
// Supplier, not a Section 13 table, so the demo keeps them here as the "incoming feed".
export const ASN_FEED = [
  { 'asn-number': 'ASN-LSD-77812', 'po-id': 'PO-2026-044817', 'supplier-id': 'SUP-DEN-01', lines: [{ sku: 'DNM-1042-IND-32-SLM', 'shipped-qty': 21 }] },
  { 'asn-number': 'ASN-DVD-30418', 'po-id': 'PO-2026-044906', 'supplier-id': 'SUP-DEN-04',
    lines: [{ sku: 'DNM-1042-IND-34-SLM', 'shipped-qty': 18 }, { sku: 'DNM-1042-IND-30-SLM', 'shipped-qty': 12 }] },
];

// Receiving lines of the previous 12 months, summarized, for the supplier discrepancy rate (Method 1, step 7).
export const SUPPLIER_HISTORY = {
  'SUP-DEN-01': { lines: 55, linesWithDiscrepancy: 1 },   // 1.8%, as on the Discrepancy screen
  'SUP-DEN-04': { lines: 64, linesWithDiscrepancy: 2 },   // 3.1%
};

export const SEED = {
  Location: [
    { 'location-id': 'STR-0147', 'location-name': 'H&S Store 0147', 'location-type': 'store', region: 'Dallas-Fort Worth' },
    { 'location-id': 'STR-0211', 'location-name': 'H&S Store 0211', 'location-type': 'store', region: 'Dallas-Fort Worth' },
    { 'location-id': 'STR-0402', 'location-name': 'H&S Store 0402', 'location-type': 'store', region: 'Austin' },
  ],
  StoreManager: [{ 'manager-id': 'SM-0147', 'manager-name': 'Store Manager, STR-0147', 'contact-email': null, 'location-id': 'STR-0147' }],
  Product: [
    { sku: 'DNM-1042-IND-30-SLM', 'style-code': 'DNM-1042', size: '30', color: 'indigo', fit: 'slim', category: 'Denim', 'item-class': 'core' },
    { sku: 'DNM-1042-IND-32-SLM', 'style-code': 'DNM-1042', size: '32', color: 'indigo', fit: 'slim', category: 'Denim', 'item-class': 'core' },
    { sku: 'DNM-1042-IND-34-SLM', 'style-code': 'DNM-1042', size: '34', color: 'indigo', fit: 'slim', category: 'Denim', 'item-class': 'core' },
    { sku: 'DNM-1042-IND-36-SLM', 'style-code': 'DNM-1042', size: '36', color: 'indigo', fit: 'slim', category: 'Denim', 'item-class': 'core' },
    { sku: 'KNT-2210-OAT-L', 'style-code': 'KNT-2210', size: 'L', color: 'oatmeal', fit: 'regular', category: 'Knitwear', 'item-class': 'seasonal' },
  ],
  Supplier: [
    { 'supplier-id': 'SUP-DEN-01', 'supplier-name': 'Lone Star Denim Co.', 'contact-email': null, 'supplier-score': 0.88, 'lead-time-days': 10, 'discrepancy-rate': 0.018, 'inspection-mode': 'full', 'sample-size': null },
    { 'supplier-id': 'SUP-DEN-04', 'supplier-name': 'Desert Valley Denim', 'contact-email': null, 'supplier-score': 0.79, 'lead-time-days': 12, 'discrepancy-rate': 0.031, 'inspection-mode': 'sample', 'sample-size': 5 },
  ],
  Inventory: [
    // as of the morning of 9 December; in-transit-qty already holds the shipped quantities (asn_shipped, transfer_shipped)
    { sku: 'DNM-1042-IND-30-SLM', 'location-id': 'STR-0147', 'on-hand-qty': 4, 'in-transit-qty': 12, 'reserved-qty': 0, 'last-movement-date-time': '2026-12-08T18:12:00-06:00', 'last-count-date': '2026-11-02' },
    { sku: 'DNM-1042-IND-32-SLM', 'location-id': 'STR-0147', 'on-hand-qty': 1, 'in-transit-qty': 21, 'reserved-qty': 0, 'last-movement-date-time': '2026-12-08T16:47:00-06:00', 'last-count-date': '2026-11-02' },
    { sku: 'DNM-1042-IND-34-SLM', 'location-id': 'STR-0147', 'on-hand-qty': 6, 'in-transit-qty': 18, 'reserved-qty': 1, 'last-movement-date-time': '2026-12-08T17:30:00-06:00', 'last-count-date': '2026-11-02' },
    { sku: 'DNM-1042-IND-36-SLM', 'location-id': 'STR-0147', 'on-hand-qty': 9, 'in-transit-qty': 0, 'reserved-qty': 0, 'last-movement-date-time': '2026-12-07T12:05:00-06:00', 'last-count-date': '2026-11-02' },
    { sku: 'KNT-2210-OAT-L', 'location-id': 'STR-0147', 'on-hand-qty': 3, 'in-transit-qty': 6, 'reserved-qty': 0, 'last-movement-date-time': '2026-12-08T11:20:00-06:00', 'last-count-date': '2026-11-16' },
  ],
  PurchaseOrder: [
    { 'po-id': 'PO-2026-044817', 'request-id': 'PR-2026-011930', 'supplier-id': 'SUP-DEN-01', 'location-id': 'STR-0147', 'order-date': '2026-11-30', 'expected-delivery-date': '2026-12-10', 'po-status': 'open', 'approval-status': 'approved', 'approved-by': null, 'decision-reason': null },
    { 'po-id': 'PO-2026-044906', 'request-id': 'PR-2026-011941', 'supplier-id': 'SUP-DEN-04', 'location-id': 'STR-0147', 'order-date': '2026-12-01', 'expected-delivery-date': '2026-12-09', 'po-status': 'open', 'approval-status': 'approved', 'approved-by': null, 'decision-reason': null },
  ],
  PurchaseOrderLine: [
    { 'po-line-id': 'PO-2026-044817-01', 'po-id': 'PO-2026-044817', sku: 'DNM-1042-IND-32-SLM', 'ordered-qty': 21, 'unit-cost': 18.4 },
    { 'po-line-id': 'PO-2026-044906-01', 'po-id': 'PO-2026-044906', sku: 'DNM-1042-IND-34-SLM', 'ordered-qty': 18, 'unit-cost': 18.4 },
    { 'po-line-id': 'PO-2026-044906-02', 'po-id': 'PO-2026-044906', sku: 'DNM-1042-IND-30-SLM', 'ordered-qty': 12, 'unit-cost': 18.4 },
  ],
  InventoryTransfer: [
    { 'transfer-id': 'IT-2026-001857', 'recommendation-id': 'TR-2026-002911', 'source-location-id': 'STR-0402', 'destination-location-id': 'STR-0147', 'transfer-status': 'shipped', 'ship-date': '2026-12-08', 'expected-arrival-date': '2026-12-09', 'receiving-id': null },
  ],
  TransferLine: [
    { 'transfer-line-id': 'IT-2026-001857-01', 'transfer-id': 'IT-2026-001857', sku: 'KNT-2210-OAT-L', 'approved-qty': 6, 'shipped-qty': 6, 'received-qty': null },
  ],
  ApprovalRule: [
    // Discrepancy rule of the Rules screen (Section 12.6): a risk flag only; the Store Manager always decides.
    { 'rule-id': 'AR-DSC-0147', 'rule-type': 'discrepancy', 'manager-id': 'SM-0147', 'value-limit': 250, 'min-confidence-score': null, 'max-variance-qty': null, 'max-change-pct': null, 'supplier-risk-limit': null, 'max-supplier-discrepancy-rate': 0.05 },
  ],
};

// Unit cost of items with no purchase-order line at this store (from the report: 12 knit sweaters = $270).
export const UNIT_COST = { 'KNT-2210-OAT-L': 22.5 };

export const COUNTERS = { receiving: 20551, discrepancy: 4410, claim: 1872, movement: 89017, log: 8901244, release: 15530, event: 90233 };
