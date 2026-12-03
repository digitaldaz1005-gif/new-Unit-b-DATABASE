import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateWeeklyPosition, canDispatchQuantity, canReceiveQuantity, validPriceTier, weekStartFor } from '../src/pages/pccFranceLogic.ts'

test('weekStartFor maps dates to Monday', () => {
  assert.equal(weekStartFor('2026-12-02'), '2026-11-30')
  assert.equal(weekStartFor('2026-11-30'), '2026-11-30')
  assert.equal(weekStartFor('2026-12-06'), '2026-11-30')
})

test('weekly plan accounts for shipped quantity, open POs and extra sales', () => {
  const result = calculateWeeklyPosition({ stock: 40, standardPo: 30, extraPo: 20, weekly: 100, plannedExtra: 20, shipped: 30 })
  assert.equal(result.target, 120)
  assert.equal(result.openPo, 50)
  assert.equal(result.remainingThisWeek, 90)
  assert.equal(result.make, 100)
  assert.equal(result.progress, 25)
})

test('weekly plan never recommends negative production', () => {
  const result = calculateWeeklyPosition({ stock: 500, standardPo: 100, extraPo: 0, weekly: 100, plannedExtra: 0, shipped: 100 })
  assert.equal(result.make, 0)
  assert.equal(result.progress, 100)
})

test('zero weekly requirement produces zero progress without division errors', () => {
  const result = calculateWeeklyPosition({ stock: 0, standardPo: 0, extraPo: 0, weekly: 0, plannedExtra: 0, shipped: 0 })
  assert.equal(result.target, 0)
  assert.equal(result.progress, 0)
  assert.equal(result.make, 0)
})

test('Supabase client signs in, sends the user token to REST and signs out', async () => {
  const { createRestClient } = await import('../src/supabaseClient.ts')
  const storage = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value) },
    removeItem: (key: string) => { storage.delete(key) },
  } })
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); calls.push({ url, init })
    if (url.includes('/auth/v1/token?grant_type=password')) return new Response(JSON.stringify({ access_token: 'user-access-token', refresh_token: 'refresh-token', expires_in: 3600, user: { id: 'user-1' } }), { status: 200 })
    if (url.includes('/rest/v1/pcc_france_state')) return new Response(JSON.stringify([{ id: 'main' }]), { status: 200 })
    if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 })
    return new Response('{}', { status: 200 })
  }
  try {
    const client = createRestClient('https://example.supabase.co', 'public-anon-key')
    const signedIn = await client.auth.signInWithPassword({ email: 'operator@example.com', password: 'test-password' })
    assert.equal(signedIn.error, null)
    assert.equal((await client.auth.getSession()).data.session?.access_token, 'user-access-token')
    const result = await client.from('pcc_france_state').select('data').eq('id', 'main')
    assert.equal(result.error, null)
    assert.equal(calls.find(call => call.url.includes('/rest/v1/'))?.init?.headers && (calls.find(call => call.url.includes('/rest/v1/'))!.init!.headers as Record<string, string>).Authorization, 'Bearer user-access-token')
    await client.auth.signOut()
    assert.equal(await client.auth.getSession().then(x => x.data.session), null)
    assert.ok(calls.some(call => call.url.includes('/auth/v1/logout') && call.init?.method === 'POST'))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('receipts cannot exceed the outstanding PO or accept zero/fractional quantities', () => {
  assert.equal(canReceiveQuantity(10, 10), true)
  assert.equal(canReceiveQuantity(11, 10), false)
  assert.equal(canReceiveQuantity(0, 10), false)
  assert.equal(canReceiveQuantity(1.5, 10), false)
})

test('dispatches cannot exceed physical stock or accept zero/fractional quantities', () => {
  assert.equal(canDispatchQuantity(8, 8), true)
  assert.equal(canDispatchQuantity(9, 8), false)
  assert.equal(canDispatchQuantity(0, 8), false)
  assert.equal(canDispatchQuantity(2.5, 8), false)
})

test("extra cores must be priced above standard cores", () => {
  assert.equal(validPriceTier("Extra", 10, 10), false)
  assert.equal(validPriceTier("Extra", 10, 10.01), true)
  assert.equal(validPriceTier("Extra", 0, 10), true)
  assert.equal(validPriceTier("Standard", 10, 9.99), true)
  assert.equal(validPriceTier("Extra", 10, -1), false)
})
