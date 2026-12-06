// Generated from the Section 13 database design (gen_app_schema.py). Do not edit by hand.
export const SCHEMA = {
 "Location": {
  "columns": [
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "location-name",
    "type": "VARCHAR(100)",
    "notNull": true
   },
   {
    "name": "location-type",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "store",
     "distribution_center"
    ]
   },
   {
    "name": "region",
    "type": "VARCHAR(50)",
    "notNull": false
   }
  ],
  "pk": [
   "location-id"
  ],
  "fk": {}
 },
 "StoreManager": {
  "columns": [
   {
    "name": "manager-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "manager-name",
    "type": "VARCHAR(100)",
    "notNull": true
   },
   {
    "name": "contact-email",
    "type": "VARCHAR(254)",
    "notNull": false
   },
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   }
  ],
  "pk": [
   "manager-id"
  ],
  "fk": {
   "location-id": "Location"
  }
 },
 "Product": {
  "columns": [
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "style-code",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "size",
    "type": "VARCHAR(10)",
    "notNull": true
   },
   {
    "name": "color",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "fit",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "category",
    "type": "VARCHAR(50)",
    "notNull": false
   },
   {
    "name": "item-class",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "core",
     "seasonal",
     "trend"
    ]
   }
  ],
  "pk": [
   "sku"
  ],
  "fk": {}
 },
 "Supplier": {
  "columns": [
   {
    "name": "supplier-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "supplier-name",
    "type": "VARCHAR(100)",
    "notNull": true
   },
   {
    "name": "contact-email",
    "type": "VARCHAR(254)",
    "notNull": false
   },
   {
    "name": "supplier-score",
    "type": "DECIMAL(5,4)",
    "notNull": false,
    "min": 0,
    "max": 1
   },
   {
    "name": "lead-time-days",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   },
   {
    "name": "discrepancy-rate",
    "type": "DECIMAL(5,4)",
    "notNull": true,
    "min": 0,
    "max": 1
   },
   {
    "name": "inspection-mode",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "full",
     "sample"
    ]
   },
   {
    "name": "sample-size",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   }
  ],
  "pk": [
   "supplier-id"
  ],
  "fk": {}
 },
 "Inventory": {
  "columns": [
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "on-hand-qty",
    "type": "INTEGER",
    "notNull": true
   },
   {
    "name": "in-transit-qty",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   },
   {
    "name": "reserved-qty",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   },
   {
    "name": "last-movement-date-time",
    "type": "TIMESTAMP",
    "notNull": false
   },
   {
    "name": "last-count-date",
    "type": "DATE",
    "notNull": false
   }
  ],
  "pk": [
   "sku",
   "location-id"
  ],
  "fk": {
   "sku": "Product",
   "location-id": "Location"
  }
 },
 "PurchaseOrder": {
  "columns": [
   {
    "name": "po-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "request-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "supplier-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "order-date",
    "type": "DATE",
    "notNull": true
   },
   {
    "name": "expected-delivery-date",
    "type": "DATE",
    "notNull": true
   },
   {
    "name": "po-status",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "draft",
     "open",
     "partially_received",
     "received",
     "closed",
     "cancelled"
    ]
   },
   {
    "name": "approval-status",
    "type": "VARCHAR(30)",
    "notNull": false,
    "enum": [
     "pending",
     "approved",
     "modified",
     "rejected"
    ]
   },
   {
    "name": "approved-by",
    "type": "VARCHAR(20)",
    "notNull": false
   },
   {
    "name": "decision-reason",
    "type": "VARCHAR(500)",
    "notNull": false
   }
  ],
  "pk": [
   "po-id"
  ],
  "fk": {
   "supplier-id": "Supplier",
   "location-id": "Location",
   "approved-by": "StoreManager"
  }
 },
 "PurchaseOrderLine": {
  "columns": [
   {
    "name": "po-line-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "po-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "ordered-qty",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   },
   {
    "name": "unit-cost",
    "type": "DECIMAL(12,2)",
    "notNull": true,
    "min": 0
   }
  ],
  "pk": [
   "po-line-id"
  ],
  "fk": {
   "po-id": "PurchaseOrder",
   "sku": "Product"
  }
 },
 "ReceivingRecord": {
  "columns": [
   {
    "name": "receiving-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "po-id",
    "type": "VARCHAR(20)",
    "notNull": false
   },
   {
    "name": "supplier-id",
    "type": "VARCHAR(20)",
    "notNull": false
   },
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "asn-number",
    "type": "VARCHAR(30)",
    "notNull": false
   },
   {
    "name": "arrival-date-time",
    "type": "TIMESTAMP",
    "notNull": true
   },
   {
    "name": "received-by",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "receiving-status",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "awaiting_inspection",
     "in_inspection",
     "discrepancy_open",
     "completed"
    ]
   }
  ],
  "pk": [
   "receiving-id"
  ],
  "fk": {
   "po-id": "PurchaseOrder",
   "supplier-id": "Supplier",
   "location-id": "Location",
   "received-by": "StoreManager"
  }
 },
 "ReceivingLine": {
  "columns": [
   {
    "name": "receiving-line-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "receiving-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "po-line-id",
    "type": "VARCHAR(20)",
    "notNull": false
   },
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "expected-qty",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   },
   {
    "name": "counted-qty",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   },
   {
    "name": "accepted-qty",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   },
   {
    "name": "damaged-qty",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   },
   {
    "name": "inspection-result",
    "type": "VARCHAR(30)",
    "notNull": false,
    "enum": [
     "accepted",
     "short",
     "over",
     "damaged",
     "wrong_item"
    ]
   },
   {
    "name": "inspection-notes",
    "type": "TEXT",
    "notNull": false
   },
   {
    "name": "photo-ref",
    "type": "VARCHAR(255)",
    "notNull": false
   }
  ],
  "pk": [
   "receiving-line-id"
  ],
  "fk": {
   "receiving-id": "ReceivingRecord",
   "po-line-id": "PurchaseOrderLine",
   "sku": "Product"
  },
  "checks": [
   [
    "accepted-qty",
    "<=",
    "counted-qty"
   ],
   [
    "damaged-qty",
    "<=",
    "counted-qty"
   ]
  ]
 },
 "Discrepancy": {
  "columns": [
   {
    "name": "discrepancy-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "receiving-line-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "discrepancy-type",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "short",
     "over",
     "damaged",
     "wrong_item"
    ]
   },
   {
    "name": "quantity-affected",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   },
   {
    "name": "value-at-stake",
    "type": "DECIMAL(12,2)",
    "notNull": true,
    "min": 0
   },
   {
    "name": "recommended-action",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "accept",
     "accept_and_backorder",
     "return",
     "request_credit"
    ]
   },
   {
    "name": "approved-action",
    "type": "VARCHAR(30)",
    "notNull": false,
    "enum": [
     "accept",
     "accept_and_backorder",
     "return",
     "request_credit"
    ]
   },
   {
    "name": "approved-by",
    "type": "VARCHAR(20)",
    "notNull": false
   },
   {
    "name": "discrepancy-status",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "open",
     "claim_sent",
     "resolved",
     "disputed"
    ]
   }
  ],
  "pk": [
   "discrepancy-id"
  ],
  "fk": {
   "receiving-line-id": "ReceivingLine",
   "approved-by": "StoreManager"
  },
  "unique": [
   [
    "receiving-line-id",
    "discrepancy-type"
   ]
  ]
 },
 "SupplierClaim": {
  "columns": [
   {
    "name": "claim-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "discrepancy-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "supplier-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "po-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "claim-message",
    "type": "TEXT",
    "notNull": true
   },
   {
    "name": "sent-date-time",
    "type": "TIMESTAMP",
    "notNull": false
   }
  ],
  "pk": [
   "claim-id"
  ],
  "fk": {
   "discrepancy-id": "Discrepancy",
   "supplier-id": "Supplier",
   "po-id": "PurchaseOrder"
  },
  "unique": [
   [
    "discrepancy-id"
   ]
  ]
 },
 "StorageRelease": {
  "columns": [
   {
    "name": "release-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "receiving-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "release-date-time",
    "type": "TIMESTAMP",
    "notNull": true
   },
   {
    "name": "release-status",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "open",
     "in_progress",
     "completed"
    ]
   }
  ],
  "pk": [
   "release-id"
  ],
  "fk": {
   "receiving-id": "ReceivingRecord"
  },
  "unique": [
   [
    "receiving-id"
   ]
  ]
 },
 "StorageReleaseLine": {
  "columns": [
   {
    "name": "release-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "accepted-qty",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   }
  ],
  "pk": [
   "release-id",
   "sku"
  ],
  "fk": {
   "release-id": "StorageRelease",
   "sku": "Product",
   "location-id": "Location"
  }
 },
 "StockMovement": {
  "columns": [
   {
    "name": "movement-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "event-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "movement-type",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "store_sale",
     "online_reserve",
     "online_ship",
     "customer_return",
     "asn_shipped",
     "receipt",
     "transfer_shipped",
     "transfer_received",
     "adjustment"
    ]
   },
   {
    "name": "movement-qty",
    "type": "INTEGER",
    "notNull": true
   },
   {
    "name": "sales-channel",
    "type": "VARCHAR(30)",
    "notNull": false,
    "enum": [
     "store",
     "online"
    ]
   },
   {
    "name": "source-ref",
    "type": "VARCHAR(60)",
    "notNull": false
   },
   {
    "name": "movement-date-time",
    "type": "TIMESTAMP",
    "notNull": true
   },
   {
    "name": "posting-status",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "pending",
     "posted",
     "failed"
    ]
   }
  ],
  "pk": [
   "movement-id"
  ],
  "fk": {
   "sku": "Inventory",
   "location-id": "Inventory"
  }
 },
 "AuditLogEntry": {
  "columns": [
   {
    "name": "log-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "actor",
    "type": "VARCHAR(60)",
    "notNull": true
   },
   {
    "name": "action",
    "type": "VARCHAR(500)",
    "notNull": true
   },
   {
    "name": "timestamp",
    "type": "TIMESTAMP",
    "notNull": true
   },
   {
    "name": "entity-ref",
    "type": "VARCHAR(60)",
    "notNull": true
   }
  ],
  "pk": [
   "log-id"
  ],
  "fk": {}
 },
 "InventoryTransfer": {
  "columns": [
   {
    "name": "transfer-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "recommendation-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "source-location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "destination-location-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "transfer-status",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "created",
     "shipped",
     "received",
     "closed",
     "cancelled",
     "flagged"
    ]
   },
   {
    "name": "ship-date",
    "type": "DATE",
    "notNull": false
   },
   {
    "name": "expected-arrival-date",
    "type": "DATE",
    "notNull": false
   },
   {
    "name": "receiving-id",
    "type": "VARCHAR(20)",
    "notNull": false
   }
  ],
  "pk": [
   "transfer-id"
  ],
  "fk": {
   "source-location-id": "Location",
   "destination-location-id": "Location",
   "receiving-id": "ReceivingRecord"
  }
 },
 "TransferLine": {
  "columns": [
   {
    "name": "transfer-line-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "transfer-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "sku",
    "type": "VARCHAR(30)",
    "notNull": true
   },
   {
    "name": "approved-qty",
    "type": "INTEGER",
    "notNull": true,
    "min": 0
   },
   {
    "name": "shipped-qty",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   },
   {
    "name": "received-qty",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   }
  ],
  "pk": [
   "transfer-line-id"
  ],
  "fk": {
   "transfer-id": "InventoryTransfer",
   "sku": "Product"
  }
 },
 "ApprovalRule": {
  "columns": [
   {
    "name": "rule-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "rule-type",
    "type": "VARCHAR(30)",
    "notNull": true,
    "enum": [
     "adjustment",
     "forecast",
     "purchase_request",
     "purchase_order",
     "discrepancy",
     "storage",
     "transfer"
    ]
   },
   {
    "name": "manager-id",
    "type": "VARCHAR(20)",
    "notNull": true
   },
   {
    "name": "value-limit",
    "type": "DECIMAL(12,2)",
    "notNull": true,
    "min": 0
   },
   {
    "name": "min-confidence-score",
    "type": "DECIMAL(5,4)",
    "notNull": false,
    "min": 0,
    "max": 1
   },
   {
    "name": "max-variance-qty",
    "type": "INTEGER",
    "notNull": false,
    "min": 0
   },
   {
    "name": "max-change-pct",
    "type": "DECIMAL(5,4)",
    "notNull": false,
    "min": 0
   },
   {
    "name": "supplier-risk-limit",
    "type": "DECIMAL(5,4)",
    "notNull": false,
    "min": 0,
    "max": 1
   },
   {
    "name": "max-supplier-discrepancy-rate",
    "type": "DECIMAL(5,4)",
    "notNull": false,
    "min": 0,
    "max": 1
   }
  ],
  "pk": [
   "rule-id"
  ],
  "fk": {
   "manager-id": "StoreManager"
  },
  "unique": [
   [
    "manager-id",
    "rule-type"
   ]
  ]
 }
};
