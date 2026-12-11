// Sends many parallel /next requests and checks that no customer is called twice.
const BASE = process.env.BASE_URL || 'http://localhost:3000/api/queue';
const N = 20;

(async () => {
  for (let i = 1; i <= N; i++) {
    await fetch(BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `Customer ${i}` }),
    });
  }
  const results = await Promise.all(
    Array.from({ length: N + 5 }, () => fetch(`${BASE}/next`, { method: 'POST' }))
  );
  const called = [];
  for (const r of results) if (r.ok) called.push((await r.json()).id);
  const unique = new Set(called);
  console.log(`Parallel requests: ${N + 5}, customers called: ${called.length}, unique: ${unique.size}`);
  console.log(unique.size === called.length ? 'OK: no customer was called twice' : 'FAIL: duplicates found');
  process.exit(unique.size === called.length ? 0 : 1);
})();
