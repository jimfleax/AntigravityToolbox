/**
 * Checks whether a table exists in SQLite.
 * Compatible with both SqliteDatabaseWrapper (.get) and raw better-sqlite3 / node:sqlite (.prepare().get()).
 * @param {object} db
 * @param {string} tableName
 * @returns {boolean}
 */
export function tableExists(db, tableName) {
  if (!db || !tableName) {
    return false;
  }
  try {
    const sql = "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?";
    const row =
      typeof db.get === "function"
        ? db.get(sql, tableName)
        : db.prepare(sql).get(tableName);
    return Boolean(row);
  } catch {
    return false;
  }
}
