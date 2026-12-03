type Result = { data: any; error: any }
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
type Session = { access_token: string; refresh_token: string; expires_at?: number; expires_in?: number; token_type?: string; user?: unknown }
const SESSION_KEY = 'cicSupabaseSession'

class RestQuery implements PromiseLike<Result> {
  private method: Method = 'GET'
  private payload: unknown
  private params = new URLSearchParams()
  private prefer: string[] = []
  private singleMode: 'single' | 'maybeSingle' | null = null
  private base: string; private key: string; private table: string; private accessToken: () => Promise<string>
  constructor(base: string, key: string, table: string, accessToken: () => Promise<string>) { this.base=base; this.key=key; this.table=table; this.accessToken=accessToken }
  select(columns = '*') { this.params.set('select', columns); if (this.method !== 'GET') this.prefer.push('return=representation'); return this }
  insert(value: unknown) { this.method = 'POST'; this.payload = value; return this }
  upsert(value: unknown, options?: { onConflict?: string }) { this.method = 'POST'; this.payload = value; this.prefer.push('resolution=merge-duplicates'); if (options?.onConflict) this.params.set('on_conflict', options.onConflict); return this }
  update(value: unknown) { this.method = 'PATCH'; this.payload = value; return this }
  delete() { this.method = 'DELETE'; return this }
  eq(column: string, value: unknown) { this.params.append(column, `eq.${String(value)}`); return this }
  order(column: string, options?: { ascending?: boolean }) { this.params.append('order', `${column}.${options?.ascending === false ? 'desc' : 'asc'}`); return this }
  single() { this.singleMode = 'single'; return this }
  maybeSingle() { this.singleMode = 'maybeSingle'; return this }
  async then<TResult1 = Result, TResult2 = never>(onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult1 | TResult2> {
    try {
      const query = this.params.toString()
      const url = `${this.base}/rest/v1/${encodeURIComponent(this.table)}${query ? `?${query}` : ''}`
      const token = await this.accessToken()
      const headers: Record<string, string> = { apikey: this.key, Authorization: `Bearer ${token}`, Accept: this.singleMode === 'single' ? 'application/vnd.pgrst.object+json' : 'application/json' }
      if (this.payload !== undefined) headers['Content-Type'] = 'application/json'
      if (this.prefer.length) headers.Prefer = [...new Set(this.prefer)].join(',')
      const response = await fetch(url, { method: this.method, headers, body: this.payload === undefined ? undefined : JSON.stringify(this.payload) })
      const text = await response.text()
      let data: any = null
      if (text) { try { data = JSON.parse(text) } catch { data = text } }
      if (!response.ok) {
        if (this.singleMode === 'maybeSingle' && response.status === 406) data = null
        else return onfulfilled ? onfulfilled({ data: null, error: data }) : { data: null, error: data } as TResult1
      }
      if (this.singleMode === 'maybeSingle' && Array.isArray(data)) data = data[0] ?? null
      const result = { data, error: null }
      return onfulfilled ? onfulfilled(result) : result as TResult1
    } catch (error) {
      if (onrejected) return onrejected(error)
      const result = { data: null, error }
      return onfulfilled ? onfulfilled(result) : result as TResult1
    }
  }
}

export function createRestClient(url: string, key: string) {
  const base = url.replace(/\/+$/, '')
  const readSession = (): Session | null => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as Session | null } catch { return null }
  }
  const writeSession = (session: Session | null) => session ? localStorage.setItem(SESSION_KEY, JSON.stringify(session)) : localStorage.removeItem(SESSION_KEY)
  const authRequest = async (path: string, body?: unknown, token?: string, method: 'GET' | 'POST' = 'POST') => {
    const response = await fetch(`${base}/auth/v1/${path}`, { method, headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(payload.msg || payload.message || payload.error_description || payload.error || `Authentication failed (${response.status})`)
    return payload
  }
  const refreshSession = async (): Promise<Session | null> => {
    const current = readSession()
    if (!current) return null
    if (current.expires_at && current.expires_at > Math.floor(Date.now() / 1000) + 60) return current
    try {
      const refreshed = await authRequest('token?grant_type=refresh_token', { refresh_token: current.refresh_token })
      const session: Session = { ...refreshed, expires_at: Math.floor(Date.now() / 1000) + Number(refreshed.expires_in || 3600) }
      writeSession(session)
      return session
    } catch (error) { writeSession(null); throw error }
  }
  const getAccessToken = async () => (await refreshSession())?.access_token || key
  return {
    from: (table: string) => new RestQuery(base, key, table, getAccessToken),
    auth: {
      getSession: async () => ({ data: { session: await refreshSession() }, error: null as unknown }),
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        try {
          const result = await authRequest('token?grant_type=password', { email, password })
          const session: Session = { ...result, expires_at: Math.floor(Date.now() / 1000) + Number(result.expires_in || 3600) }
          writeSession(session)
          return { data: { session, user: result.user }, error: null }
        } catch (error) { return { data: { session: null, user: null }, error } }
      },
      signOut: async () => {
        try { const session = readSession(); if (session) await authRequest('logout', {}, session.access_token, 'POST') }
        finally { writeSession(null) }
        return { error: null }
      }
    }
  }
}
