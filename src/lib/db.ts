export function generateId(): string {
  return crypto.randomUUID();
}

export async function queryAll<T>(db: D1Database, sql: string, params: any[] = []): Promise<T[]> {
  const stmt = db.prepare(sql);
  const result = await (params.length ? stmt.bind(...params) : stmt).all<T>();
  return result.results;
}

export async function queryOne<T>(db: D1Database, sql: string, params: any[] = []): Promise<T | null> {
  const stmt = db.prepare(sql);
  const result = await (params.length ? stmt.bind(...params) : stmt).first<T>();
  return result;
}

export async function execute(db: D1Database, sql: string, params: any[] = []): Promise<D1Result> {
  const stmt = db.prepare(sql);
  return params.length ? stmt.bind(...params).run() : stmt.run();
}
