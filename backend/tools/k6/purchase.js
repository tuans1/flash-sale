import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter } from 'k6/metrics';

// 1,000 seeded buyers (loadtest-0001..1000@flash-sale.test) race for the
// seeded "Active sale" (100 units, limit 2 per user), one purchase each.
// Prepare with `pnpm run loadtest:reset`; see README "Phase 4".
const BASE_URL = __ENV.BASE_URL;
const BUYERS = Number(__ENV.BUYERS ?? 1000);
const STOCK = Number(__ENV.STOCK ?? 100);
const FLASH_SALE_ID =
  __ENV.FLASH_SALE_ID ?? '30000000-0000-4000-8000-000000000001';
const PASSWORD = __ENV.PASSWORD ?? 'Password123!';
// Opening 1,000 TCP connections in the same instant overflows the host accept
// backlog (connection refused on Docker Desktop for Windows), which measures
// the OS rather than the application. Each buyer therefore opens its
// keep-alive connection during a staggered warm-up, then all buyers fire at
// the same instant. Keep warm-up plus wait below the server keep-alive (5 s).
const WARMUP_WINDOW_MS = Number(__ENV.WARMUP_WINDOW_MS ?? 2000);
const BURST_DELAY_MS = WARMUP_WINDOW_MS + 1000;
const PURCHASE_P95_MS = Number(__ENV.PURCHASE_P95_MS ?? 10000);
const LOGIN_BATCH = 50;
const RUN_ID = `${Date.now()}`;

const purchased = new Counter('purchase_created');
const rejected = new Counter('purchase_rejected');
const unexpected = new Counter('purchase_unexpected');
const invariantViolations = new Counter('inventory_invariant_violations');
const duplicateViolations = new Counter('idempotency_violations');

// 409 (sold out / limit) is an expected outcome, not a failed request.
http.setResponseCallback(http.expectedStatuses(200, 201, 409));

export const options = {
  setupTimeout: '10m',
  teardownTimeout: '1m',
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    buyers: {
      executor: 'per-vu-iterations',
      vus: BUYERS,
      iterations: 1,
      maxDuration: '2m',
    },
  },
  thresholds: {
    // Correctness: never more successful purchases than stock, no 5xx/429,
    // and consistent inventory counters afterwards.
    purchase_created: [`count<=${STOCK}`],
    purchase_unexpected: ['count==0'],
    inventory_invariant_violations: ['count==0'],
    idempotency_violations: ['count==0'],
    checks: ['rate==1'],
    // Regression guard, not an SLA: stay well inside the 10 s purchase
    // transaction timeout (503 beyond it). Measured numbers are in the README.
    'http_req_duration{name:purchase}': [`p(95)<${PURCHASE_P95_MS}`],
  },
};

const json = { headers: { 'Content-Type': 'application/json' } };

export function setup() {
  const tokens = [];
  for (let start = 1; start <= BUYERS; start += LOGIN_BATCH) {
    const batch = [];
    for (let n = start; n < Math.min(start + LOGIN_BATCH, BUYERS + 1); n++) {
      const email = `loadtest-${String(n).padStart(4, '0')}@flash-sale.test`;
      batch.push([
        'POST',
        `${BASE_URL}/auth/login`,
        JSON.stringify({ email, password: PASSWORD }),
        { ...json, tags: { name: 'login' }, timeout: '60s' },
      ]);
    }
    for (const response of http.batch(batch)) {
      if (response.status === 429) {
        fail(
          'Login was rate limited: start the backend with RATE_LIMIT_AUTH_LIMIT and RATE_LIMIT_GLOBAL_LIMIT raised (see README).',
        );
      }
      if (response.status !== 200) {
        fail(`Login failed with HTTP ${response.status}: run pnpm db:seed.`);
      }
      tokens.push(response.json('accessToken'));
    }
  }

  const sale = http.get(`${BASE_URL}/flash-sales/${FLASH_SALE_ID}`, {
    headers: { Authorization: `Bearer ${tokens[0]}` },
    tags: { name: 'campaign' },
  });
  if (sale.status !== 200) fail(`Campaign read failed: HTTP ${sale.status}`);
  const available = sale.json('inventory.availableQuantity');
  if (available !== STOCK) {
    fail(
      `Campaign has ${available} units, expected ${STOCK}: run pnpm run loadtest:reset first.`,
    );
  }
  return { tokens, burstAt: Date.now() + BURST_DELAY_MS };
}

function purchase(token, name) {
  return http.post(
    `${BASE_URL}/flash-sales/${FLASH_SALE_ID}/purchase`,
    JSON.stringify({ quantity: 1 }),
    {
      headers: {
        ...json.headers,
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': `loadtest-${RUN_ID}-${__VU}`,
      },
      tags: { name },
      timeout: '60s',
    },
  );
}

export default function ({ tokens, burstAt }) {
  const token = tokens[__VU - 1];
  sleep((Math.random() * WARMUP_WINDOW_MS) / 1000);
  http.get(`${BASE_URL}/`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { name: 'warmup' },
  });
  sleep(Math.max(0, burstAt - Date.now()) / 1000);

  const response = purchase(token, 'purchase');
  if (response.status === 201) purchased.add(1);
  else if (response.status === 409) rejected.add(1);
  else unexpected.add(1, { status: String(response.status) });
  check(response, {
    'purchase answers 201 or 409': (res) =>
      res.status === 201 || res.status === 409,
  });

  // A client retry with the same Idempotency-Key must replay the outcome:
  // the same order for a success, another rejection for a sold-out attempt.
  const retry = purchase(token, 'purchase_retry');
  const replayed =
    retry.status === response.status &&
    (response.status !== 201 || retry.json('id') === response.json('id'));
  if (!replayed) duplicateViolations.add(1);
  check(retry, { 'retry replays the first outcome': () => replayed });
}

export function teardown({ tokens }) {
  // Campaign reads are cached for FLASH_SALE_CACHE_TTL_MS (2 s by default).
  sleep(Number(__ENV.CACHE_WAIT_SECONDS ?? 3));
  const sale = http.get(`${BASE_URL}/flash-sales/${FLASH_SALE_ID}`, {
    headers: { Authorization: `Bearer ${tokens[0]}` },
    tags: { name: 'campaign' },
  });
  const inventory = sale.json('inventory');
  const consistent =
    inventory.availableQuantity >= 0 &&
    inventory.availableQuantity +
      inventory.reservedQuantity +
      inventory.soldQuantity ===
      inventory.totalQuantity &&
    (BUYERS < STOCK || inventory.availableQuantity === 0);
  if (!consistent) invariantViolations.add(1);
  check(inventory, {
    'inventory stays consistent and sells out': () => consistent,
  });
  console.log(`Final inventory: ${JSON.stringify(inventory)}`);
}
