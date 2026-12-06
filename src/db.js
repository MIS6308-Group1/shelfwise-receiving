// Shared database layer: the SQL schema (DDL), row validation and two stores with the same interface.
//  - SqliteStore: a real SQLite database (Node's built-in node:sqlite), used by the server and the tests.
//  - MemoryStore: the same tables held in the browser, used by the live demo page, which has no server.
// Both check every write against the Section 13 constraints, so they behave the same way.
import { SCHEMA } from './schema.js';

const q = (n) => `"${n}"`;

/** CREATE TABLE statements generated from the Section 13 design. */
export function ddl() {
  const out = [];
  for (const [t, def] of Object.entries(SCHEMA)) {
    const lines = def.columns.map((c) => {
      let s = `  ${q(c.name)} ${c.type}${c.notNull ? ' NOT NULL' : ''}`;
      const checks = [];
      if (c.enum) checks.push(`${q(c.name)} IN (${c.enum.map((v) => `'${v}'`).join(', ')})`);
      if (c.min !== undefined) checks.push(`${q(c.name)} >= ${c.min}`);
      if (c.max !== undefined) checks.push(`${q(c.name)} <= ${c.max}`);
      if (checks.length) s += ` CHECK (${checks.join(' AND ')})`;
      return s;
    });
    lines.push(`  PRIMARY KEY (${def.pk.map(q).join(', ')})`);
    for (const u of def.unique || []) lines.push(`  UNIQUE (${u.map(q).join(', ')})`);
    for (const [a, op, b] of def.checks || []) lines.push(`  CHECK (${q(a)} IS NULL OR ${q(b)} IS NULL OR ${q(a)} ${op} ${q(b)})`);
    for (const [col, tgt] of Object.entries(def.fk)) {
      const tpk = SCHEMA[tgt].pk;
      // composite keys (Inventory) are referenced by both of their columns
      if (tpk.length === 1) lines.push(`  FOREIGN KEY (${q(col)}) REFERENCES ${q(tgt)} (${q(tpk[0])})`);
    }
    if (t === 'StockMovement') lines.push(`  FOREIGN KEY ("sku", "location-id") REFERENCES "Inventory" ("sku", "location-id")`);
    out.push(`CREATE TABLE ${q(t)} (\n${lines.join(',\n')}\n);`);
  }
  out.push('CREATE TABLE "_meta" ("key" TEXT PRIMARY KEY, "value" TEXT);  -- demo clock and id counters, not part of Section 13');
  return out.join('\n\n');
}

export class ConstraintError extends Error {}

/** Check one row against the Section 13 constraints (same rules as the DDL). */
export function validate(table, row) {
  const def = SCHEMA[table];
  if (!def) throw new ConstraintError(`Unknown table ${table}`);
  for (const c of def.columns) {
    const v = row[c.name];
    if (v === null || v === undefined) {
      if (c.notNull) throw new ConstraintError(`${table}.${c.name} must not be null`);
      continue;
    }
    if (c.type === 'INTEGER' && !Number.isInteger(v)) throw new ConstraintError(`${table}.${c.name} must be a whole number`);
    if (c.type.startsWith('DECIMAL') && typeof v !== 'number') throw new ConstraintError(`${table}.${c.name} must be a number`);
    if (c.type === 'BOOLEAN' && typeof v !== 'boolean' && v !== 0 && v !== 1) throw new ConstraintError(`${table}.${c.name} must be true or false`);
    if (c.enum && !c.enum.includes(v)) throw new ConstraintError(`${table}.${c.name} must be one of ${c.enum.join(', ')}`);
    if (c.min !== undefined && v < c.min) throw new ConstraintError(`${table}.${c.name} must be at least ${c.min}`);
    if (c.max !== undefined && v > c.max) throw new ConstraintError(`${table}.${c.name} must be at most ${c.max}`);
    const m = /VARCHAR\((\d+)\)/.exec(c.type);
    if (m && String(v).length > +m[1]) throw new ConstraintError(`${table}.${c.name} is longer than ${m[1]} characters`);
  }
  for (const k of Object.keys(row)) if (!def.columns.some((c) => c.name === k)) throw new ConstraintError(`${table} has no column ${k}`);
  for (const [a, op, b] of def.checks || []) {
    if (row[a] != null && row[b] != null && !(op === '<=' ? row[a] <= row[b] : true)) throw new ConstraintError(`${table}: ${a} must be at most ${b}`);
  }
}

const keyOf = (table, row) => SCHEMA[table].pk.map((k) => row[k]).join('\u0001');

/** In-browser store: plain arrays, same checks as SQLite (keys, foreign keys, uniqueness). */
export class MemoryStore {
  constructor(data) { this.data = data || Object.fromEntries([...Object.keys(SCHEMA), '_meta'].map((t) => [t, []])); }
  all(table) { return this.data[table].map((r) => ({ ...r })); }
  find(table, where = {}) { return this.all(table).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v)); }
  get(table, where) { return this.find(table, where)[0] || null; }
  _check(table, row, skipIndex = -1) {
    validate(table, row);
    const def = SCHEMA[table], rows = this.data[table];
    if (rows.some((r, i) => i !== skipIndex && keyOf(table, r) === keyOf(table, row))) throw new ConstraintError(`${table}: duplicate key ${keyOf(table, row)}`);
    for (const u of def.unique || []) {
      if (rows.some((r, i) => i !== skipIndex && u.every((c) => r[c] === row[c] && row[c] != null))) throw new ConstraintError(`${table}: ${u.join(' + ')} must be unique`);
    }
    for (const [col, tgt] of Object.entries(def.fk)) {
      if (row[col] == null || SCHEMA[tgt].pk.length !== 1) continue;
      if (!this.data[tgt].some((r) => r[SCHEMA[tgt].pk[0]] === row[col])) throw new ConstraintError(`${table}.${col} = ${row[col]} has no ${tgt}`);
    }
    if (table === 'StockMovement' && !this.data.Inventory.some((r) => r.sku === row.sku && r['location-id'] === row['location-id'])) throw new ConstraintError('StockMovement has no Inventory row');
  }
  insert(table, row) {
    const full = Object.fromEntries(SCHEMA[table].columns.map((c) => [c.name, row[c.name] ?? null]));
    for (const k of Object.keys(row)) if (!(k in full)) throw new ConstraintError(`${table} has no column ${k}`);
    this._check(table, full);
    this.data[table].push(full);
    return { ...full };
  }
  update(table, where, changes) {
    const rows = this.data[table];
    const i = rows.findIndex((r) => Object.entries(where).every(([k, v]) => r[k] === v));
    if (i < 0) throw new ConstraintError(`${table}: no row to update`);
    const next = { ...rows[i], ...changes };
    this._check(table, next, i);
    rows[i] = next;
    return { ...next };
  }
  meta(key, value) {
    const m = this.data._meta.find((r) => r.key === key);
    if (value === undefined) return m ? m.value : null;
    if (m) m.value = String(value); else this.data._meta.push({ key, value: String(value) });
    return String(value);
  }
  transaction(fn) {
    const snapshot = JSON.stringify(this.data);
    try { return fn(); } catch (e) { this.data = JSON.parse(snapshot); throw e; }
  }
  dump() { return JSON.stringify(this.data); }
}

/** Real SQLite database (Node 22.5 or later, built-in node:sqlite). */
export class SqliteStore {
  constructor(DatabaseSync, file = ':memory:') {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA foreign_keys = ON;');
    const exists = this.db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Location'`).get();
    if (!exists) this.db.exec(ddl());
  }
  _row(table, r) {
    if (!r) return null;
    const o = { ...r };
    for (const c of SCHEMA[table]?.columns || []) if (c.type === 'BOOLEAN' && o[c.name] != null) o[c.name] = !!o[c.name];
    return o;
  }
  all(table) { return this.db.prepare(`SELECT * FROM ${q(table)}`).all().map((r) => this._row(table, r)); }
  find(table, where = {}) {
    const ks = Object.keys(where);
    const sql = `SELECT * FROM ${q(table)}${ks.length ? ' WHERE ' + ks.map((k) => `${q(k)} IS ?`).join(' AND ') : ''}`;
    return this.db.prepare(sql).all(...ks.map((k) => where[k])).map((r) => this._row(table, r));
  }
  get(table, where) { return this.find(table, where)[0] || null; }
  _wrap(fn) { try { return fn(); } catch (e) { if (e instanceof ConstraintError) throw e; throw new ConstraintError(e.message); } }
  insert(table, row) {
    const full = Object.fromEntries(SCHEMA[table].columns.map((c) => [c.name, row[c.name] ?? null]));
    validate(table, full);
    const ks = Object.keys(full);
    this._wrap(() => this.db.prepare(`INSERT INTO ${q(table)} (${ks.map(q).join(', ')}) VALUES (${ks.map(() => '?').join(', ')})`)
      .run(...ks.map((k) => (typeof full[k] === 'boolean' ? (full[k] ? 1 : 0) : full[k]))));
    return { ...full };
  }
  update(table, where, changes) {
    const cur = this.get(table, where);
    if (!cur) throw new ConstraintError(`${table}: no row to update`);
    const next = { ...cur, ...changes };
    validate(table, next);
    const cs = Object.keys(changes), ws = Object.keys(where);
    this._wrap(() => this.db.prepare(`UPDATE ${q(table)} SET ${cs.map((k) => `${q(k)} = ?`).join(', ')} WHERE ${ws.map((k) => `${q(k)} = ?`).join(' AND ')}`)
      .run(...cs.map((k) => (typeof changes[k] === 'boolean' ? (changes[k] ? 1 : 0) : changes[k])), ...ws.map((k) => where[k])));
    return next;
  }
  meta(key, value) {
    if (value === undefined) { const r = this.db.prepare('SELECT value FROM "_meta" WHERE key = ?').get(key); return r ? r.value : null; }
    this.db.prepare('INSERT INTO "_meta" (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
    return String(value);
  }
  transaction(fn) {
    this.db.exec('BEGIN');
    try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  reset() { for (const t of [...Object.keys(SCHEMA)].reverse()) this.db.exec(`DELETE FROM ${q(t)}`); this.db.exec('DELETE FROM "_meta"'); }
}
