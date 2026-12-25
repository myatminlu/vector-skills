// expo-sqlite on the SQLite of Node (22.16 or newer), in memory. Loaded only when the app asks for it.
const { DatabaseSync } = require('node:sqlite');
class NativeDatabase {
  constructor(path) { this.db = globalThis.phone.files[path] ??= new DatabaseSync(':memory:'); } // one per name
  initSync() {}
  closeSync() {}
  execSync(sql) { this.db.exec(sql); }
  isInTransactionSync() { return this.db.isTransaction; }
  prepareSync(statement, sql) { statement.sql = this.db.prepare(sql); statement.sql.setReturnArrays(true); }
}
class NativeStatement {
  runSync(_db, params, blobs, asArray) {
    const all = { ...params, ...blobs }, given = asArray ? Object.values(all) : [all], reads = this.sql.columns().length > 0;
    this.rows = reads ? this.sql.all(...given) : [];
    const done = reads ? {} : this.sql.run(...given);
    return { changes: done.changes ?? 0, lastInsertRowId: Number(done.lastInsertRowid ?? 0), firstRowValues: this.rows.shift() ?? [] };
  }
  stepSync() { return this.rows.shift() ?? null; }
  getAllSync() { return this.rows.splice(0); }
  getColumnNamesSync() { return this.sql.columns().map((column) => column.name); }
  resetSync() {}
  finalizeSync() {}
}
for (const { prototype } of [NativeDatabase, NativeStatement]) for (const name of Object.getOwnPropertyNames(prototype))
  if (name.endsWith('Sync')) prototype[name.replace(/Sync$/, 'Async')] = async function (...given) { return this[name](...given); };
module.exports = { NativeDatabase, NativeStatement };
