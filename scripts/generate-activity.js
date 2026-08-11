#!/usr/bin/env node
// Generates realistic traffic against a running MiniBank deployment —
// customer logins, an employee login, and deposit/withdraw/transfer
// transactions — so there's something to see in APIM analytics, App
// Service logs, and the Transactions/Recent Activity views. Requires
// Node 18+ (built-in fetch, no dependencies to install).
//
// Usage:
//   node scripts/generate-activity.js [baseUrl] [iterations]
//   API_BASE_URL=... ITERATIONS=... node scripts/generate-activity.js
//
// baseUrl defaults to the APIM gateway. Point it at the frontend's own
// domain + /api instead if you want the traffic to flow through the
// full frontend proxy chain rather than hitting APIM directly.

const BASE_URL = process.argv[2] || process.env.API_BASE_URL || 'https://apim-dev-petcare-cus-01.azure-api.net/api';
const ITERATIONS = parseInt(process.argv[3] || process.env.ITERATIONS || '30', 10);
const DELAY_MS = parseInt(process.env.DELAY_MS || '250', 10);

// Matches database/azure-sql/seed.sql
const CUSTOMERS = [
  'alice.morgan@example.com',
  'bob.chen@example.com',
  'carol.davis@example.com',
  'david.kim@example.com',
  'emma.wilson@example.com',
];
const CUSTOMER_PASSWORD = 'password1234';
const EMPLOYEE_EMAIL = 'admin@minibank.com';
const EMPLOYEE_PASSWORD = 'admin123456';

const DEPOSIT_DESCRIPTIONS = ['Payroll deposit', 'Freelance payment', 'Interest payment', 'Refund', 'Bonus deposit', 'Gift received'];
const WITHDRAW_DESCRIPTIONS = ['ATM withdrawal', 'Utility bill', 'Grocery withdrawal', 'Rent payment', 'Subscription payment', 'Internet bill'];
const TRANSFER_DESCRIPTIONS = ['Savings transfer', 'Rent split', 'Loan repayment', 'Shared expense', 'Family transfer'];

const stats = { customerLogins: 0, employeeLogins: 0, deposits: 0, withdrawals: 0, transfers: 0, failures: 0 };

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const money = (min, max) => Math.round((Math.random() * (max - min) + min) * 100) / 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body / not JSON */ }
  return { status: res.status, ok: res.ok, data };
}

async function login(email, password, role) {
  const { status, ok } = await api('POST', '/auth/login', { email, password, role });
  if (ok) stats[role === 'customer' ? 'customerLogins' : 'employeeLogins']++;
  else stats.failures++;
  console.log(`  login  ${role.padEnd(8)} ${email.padEnd(28)} -> HTTP ${status}`);
}

async function runTransaction(accounts) {
  const active = accounts.filter((a) => a.status === 'active');
  if (active.length === 0) {
    console.log('  (no active accounts to transact against)');
    return;
  }

  const kind = pick(['deposit', 'withdraw', 'transfer']);

  if (kind === 'deposit') {
    const acc = pick(active);
    const amount = money(20, 500);
    const { status } = await api('POST', '/transactions/deposit', {
      accountId: acc.id, amount, description: pick(DEPOSIT_DESCRIPTIONS),
    });
    if (status === 201) stats.deposits++; else stats.failures++;
    console.log(`  deposit   ${acc.accountNumber}  $${amount.toFixed(2)} -> HTTP ${status}`);
    return;
  }

  if (kind === 'withdraw') {
    const candidates = active.filter((a) => a.balance > 20);
    if (candidates.length === 0) { console.log('  (no account with enough balance to withdraw from)'); return; }
    const acc = pick(candidates);
    const amount = money(10, Math.min(300, acc.balance * 0.4));
    const { status } = await api('POST', '/transactions/withdraw', {
      accountId: acc.id, amount, description: pick(WITHDRAW_DESCRIPTIONS),
    });
    if (status === 201) stats.withdrawals++; else stats.failures++;
    console.log(`  withdraw  ${acc.accountNumber}  $${amount.toFixed(2)} -> HTTP ${status}`);
    return;
  }

  // transfer
  const candidates = active.filter((a) => a.balance > 20);
  if (candidates.length < 2) { console.log('  (not enough eligible accounts to transfer between)'); return; }
  const from = pick(candidates);
  let to = pick(candidates);
  while (to.id === from.id) to = pick(candidates);
  const amount = money(10, Math.min(200, from.balance * 0.3));
  const { status } = await api('POST', '/transactions/transfer', {
    fromAccountId: from.id, toAccountId: to.id, amount, description: pick(TRANSFER_DESCRIPTIONS),
  });
  if (status === 201) stats.transfers++; else stats.failures++;
  console.log(`  transfer  ${from.accountNumber} -> ${to.accountNumber}  $${amount.toFixed(2)} -> HTTP ${status}`);
}

async function main() {
  console.log(`Target: ${BASE_URL}`);
  console.log(`Iterations: ${ITERATIONS}\n`);

  for (let i = 1; i <= ITERATIONS; i++) {
    console.log(`[${i}/${ITERATIONS}]`);

    await login(pick(CUSTOMERS), CUSTOMER_PASSWORD, 'customer');
    if (Math.random() < 0.25) {
      await login(EMPLOYEE_EMAIL, EMPLOYEE_PASSWORD, 'employee');
    }

    const { ok, data, status } = await api('GET', '/accounts');
    if (!ok) {
      console.log(`  could not fetch accounts (HTTP ${status}), skipping transaction this round`);
      stats.failures++;
    } else {
      await runTransaction(data);
    }

    await sleep(DELAY_MS);
  }

  console.log('\nDone.');
  console.log(stats);
}

main().catch((err) => {
  console.error('Script failed:', err);
  process.exit(1);
});
