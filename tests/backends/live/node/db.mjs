// SQLite on its own thread, so every query is a real asynchronous round trip, as with MySQL or PostgreSQL.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

if (!isMainThread) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(workerData.schema);
  parentPort.on('message', ({ id, sql, params }) => {
    try {
      const statement = db.prepare(sql);
      const result = /^\s*SELECT/i.test(sql) ? statement.all(...params) : { changes: Number(statement.run(...params).changes) };
      parentPort.postMessage({ id, result });
    } catch (err) {
      parentPort.postMessage({ id, error: err.message });
    }
  });
}

export function open(schema) {
  const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { schema } });
  const waiting = new Map();
  let next = 0;
  worker.on('message', ({ id, result, error }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error));
    else resolve(result);
  });
  return {
    query: (sql, params = []) => new Promise((resolve, reject) => {
      next += 1;
      waiting.set(next, { resolve, reject });
      worker.postMessage({ id: next, sql, params });
    }),
  };
}
