const { pool } = require('./db');

const COLUMNS = `id, name, status, created_at AS "createdAt",
  served_at AS "servedAt", completed_at AS "completedAt"`;

async function addCustomer(name) {
  const { rows } = await pool.query(
    `INSERT INTO customers (name) VALUES ($1) RETURNING ${COLUMNS}`,
    [name]
  );
  return rows[0];
}

async function getWaiting() {
  const { rows } = await pool.query(
    `SELECT ${COLUMNS},
            ROW_NUMBER() OVER (ORDER BY created_at, id)::int AS position
       FROM customers
      WHERE status = 'Waiting'
      ORDER BY created_at, id`
  );
  return rows;
}

async function getById(id) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNS},
            CASE WHEN c.status = 'Waiting' THEN (
              SELECT COUNT(*)::int + 1 FROM customers w
               WHERE w.status = 'Waiting'
                 AND (w.created_at, w.id) < (c.created_at, c.id)
            ) END AS position
       FROM customers c
      WHERE c.id = $1`,
    [id]
  );
  return rows[0] || null;
}

/**
 * Atomically calls the next waiting customer (Waiting -> Serving).
 * The row is locked with FOR UPDATE SKIP LOCKED, so two concurrent
 * calls can never pick the same customer: the second call skips the
 * locked row and takes the next one (or gets "queue empty").
 */
async function callNext() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT id FROM customers
        WHERE status = 'Waiting'
        ORDER BY created_at, id
        LIMIT 1
        FOR UPDATE SKIP LOCKED`
    );

    if (rows.length === 0) {
      await client.query('COMMIT');
      return null;
    }

    const updated = await client.query(
      `UPDATE customers SET status = 'Serving', served_at = NOW()
        WHERE id = $1 AND status = 'Waiting'
        RETURNING ${COLUMNS}`,
      [rows[0].id]
    );

    await client.query('COMMIT');
    return updated.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Serving -> Completed. Returns null if not found, false if not Serving. */
async function complete(id) {
  const { rows } = await pool.query(
    `UPDATE customers SET status = 'Completed', completed_at = NOW()
      WHERE id = $1 AND status = 'Serving'
      RETURNING ${COLUMNS}`,
    [id]
  );
  if (rows[0]) return rows[0];
  const exists = await pool.query('SELECT 1 FROM customers WHERE id = $1', [id]);
  return exists.rowCount ? false : null;
}

async function remove(id) {
  const { rowCount } = await pool.query('DELETE FROM customers WHERE id = $1', [id]);
  return rowCount > 0;
}

module.exports = { addCustomer, getWaiting, getById, callNext, complete, remove };
