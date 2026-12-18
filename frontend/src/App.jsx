import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/* AccountPulse — Gmail & Amazon Account Monitor
   Statuses are never faked: Gmail Connected only via Google OAuth,
   Amazon/Prime Confirmed only via a recorded manual authorized check. */

const PLATFORMS = {
  gmail:  { label: 'Gmail',       color: '#0e9f6e', soft: '#ecfdf5' },
  amazon: { label: 'Amazon',      color: '#d97706', soft: '#fffbeb' },
  prime:  { label: 'Prime Video', color: '#2563eb', soft: '#eff6ff' },
}
const STATUS_STYLE = {
  'Connected':             ['#0b7a55', '#d1fae5'],
  'Account Confirmed':     ['#0b7a55', '#d1fae5'],
  'Not Confirmed':         ['#b45309', '#fef3c7'],
  'Disconnected':          ['#475569', '#e2e8f0'],
  'Authorization Expired': ['#b91c1c', '#fee2e2'],
  'Verification Required': ['#b45309', '#fef3c7'],
  'Unknown':               ['#64748b', '#f1f5f9'],
  'Active':                ['#0b7a55', '#d1fae5'],
  'Inactive':              ['#475569', '#e2e8f0'],
  'Not Checked':           ['#64748b', '#f1f5f9'],
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string'
      ? JSON.stringify(opts.body) : opts.body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`)
  return data
}

const fmtDate = (iso) => iso ? new Date(iso).toLocaleString([], {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

function Icon({ d, size = 18 }) {
  return (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>)
}
const ICONS = {
  overview: 'M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10',
  mail: 'M4 6h16v12H4z M4 7l8 6 8-6',
  cart: 'M3 4h2l2.4 12.4A2 2 0 0 0 9.4 18h8.2a2 2 0 0 0 2-1.6L21 8H6 M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM18 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  play: 'M5 4l14 8-14 8z',
  upload: 'M12 16V4m0 0l-4 4m4-4l4 4M4 20h16',
  report: 'M6 2h9l5 5v15H6z M14 2v6h6 M9 13h6M9 17h6',
  log: 'M4 6h16M4 12h16M4 18h10',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  check: 'M4 12.5l5 5L20 6.5',
  alert: 'M12 3l10 18H2z M12 10v5 M12 18.5v.5',
  help: 'M9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.8.3-.9 1-.9 1.7 M12 17.5v.5 M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
}

function Badge({ status }) {
  const [fg, bg] = STATUS_STYLE[status] || STATUS_STYLE.Unknown
  return <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
    style={{ color: fg, background: bg }}>
    <span className="h-1.5 w-1.5 rounded-full" style={{ background: fg }} />{status}</span>
}

function PlatformTag({ platform }) {
  const p = PLATFORMS[platform]
  return <span className="inline-flex rounded-md px-2 py-0.5 text-xs font-bold"
    style={{ color: p.color, background: p.soft }}>{p.label}</span>
}

function Card({ title, sub, children, action }) {
  return (<section className="rise rounded-2xl bg-white p-5 shadow-card ring-1 ring-black/5">
    {(title || action) && <div className="mb-4 flex items-start justify-between gap-3">
      <div>{title && <h3 className="font-bold text-ink">{title}</h3>}
        {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}</div>{action}</div>}
    {children}</section>)
}

function Donut({ data }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  let acc = 0
  const R = 52, C = 2 * Math.PI * R
  return (<div className="flex items-center gap-5">
    <svg width="140" height="140" viewBox="0 0 140 140" className="-rotate-90 shrink-0">
      <circle cx="70" cy="70" r={R} fill="none" stroke="#eef2f0" strokeWidth="16" />
      {total > 0 && data.map((d) => {
        const frac = d.value / total
        const el = <circle key={d.label} cx="70" cy="70" r={R} fill="none" stroke={d.color}
          strokeWidth="16" strokeDasharray={`${frac * C} ${C}`}
          strokeDashoffset={-acc * C} />
        acc += frac; return el
      })}
    </svg>
    <ul className="space-y-2 text-sm">
      {data.map((d) => <li key={d.label} className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded" style={{ background: d.color }} />
        <span className="text-muted">{d.label}</span>
        <b className="ml-auto pl-4">{d.value}</b></li>)}
      {!total && <li className="text-muted">No records yet</li>}
    </ul></div>)
}

function Bars({ data }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (<ul className="space-y-3">
    {data.map((d) => <li key={d.label}>
      <div className="mb-1 flex justify-between text-sm">
        <span className="text-muted">{d.label}</span><b>{d.value}</b></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full transition-all" style={{ width: `${d.value / max * 100}%`, background: d.color }} />
      </div></li>)}
  </ul>)
}

const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50'
const btnPrimary = `${btn} bg-brand-600 text-white hover:bg-brand-700`
const btnGhost = `${btn} bg-white text-ink ring-1 ring-slate-200 hover:bg-slate-50`
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

function Overview({ go, toast }) {
  const [data, setData] = useState(null)
  const [progress, setProgress] = useState(null)
  const load = useCallback(() => api('/api/overview').then(setData).catch((e) => toast(e.message, true)), [toast])
  useEffect(() => { load() }, [load])

  async function verifyAllGmail() {
    const { accounts } = await api('/api/accounts?platform=gmail')
    if (!accounts.length) return toast('No Gmail records to verify yet', true)
    let done = 0
    setProgress({ done, total: accounts.length })
    for (const a of accounts) {
      await api(`/api/accounts/${a.id}/verify`, { method: 'POST' }).catch(() => {})
      done += 1; setProgress({ done, total: accounts.length })
    }
    toast(`Gmail verification finished for ${accounts.length} account(s)`)
    setTimeout(() => setProgress(null), 1500); load()
  }

  if (!data) return <p className="p-8 text-muted">Loading dashboard…</p>
  const c = data.cards
  const cards = [
    ['Total Email Records', c.total, 'mail', '#14201b'],
    ['Gmail Connected', c.gmail_connected, 'check', '#0b7a55'],
    ['Amazon Confirmed', c.amazon_confirmed, 'cart', '#d97706'],
    ['Prime Video Confirmed', c.prime_confirmed, 'play', '#2563eb'],
    ['Verification Required', c.verification_required, 'alert', '#b45309'],
    ['Unknown Status', c.unknown, 'help', '#64748b'],
  ]
  return (<div className="space-y-5">
    {data.sample_count > 0 && <div className="rounded-2xl bg-amber-50 px-5 py-3.5 text-sm text-amber-900 ring-1 ring-amber-200">
      <b>Sample data is loaded</b> ({data.sample_count} demo records, clearly labeled).
      Remove it from Settings before adding real accounts.</div>}
    {!data.oauth_configured && <div className="rounded-2xl bg-blue-50 px-5 py-3.5 text-sm text-blue-900 ring-1 ring-blue-200">
      Google OAuth is not configured yet, so Gmail accounts cannot be connected.
      Add your Google client ID/secret in <code>.env</code> — steps are in Settings and the README.
      Until then Gmail records stay <b>Unknown / Verification Required</b>, never guessed.</div>}

    <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
      {cards.map(([label, value, icon, color]) => (
        <div key={label} className="rise rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl"
            style={{ color, background: '#f1f5f4' }}><Icon d={ICONS[icon]} /></div>
          <div className="text-3xl font-extrabold tracking-tight">{value}</div>
          <div className="mt-1 text-[13px] font-medium leading-tight text-muted">{label}</div>
        </div>))}
    </div>

    <div className="grid gap-5 xl:grid-cols-3">
      <Card title="Platform distribution" sub="Records per module">
        <Donut data={Object.entries(PLATFORMS).map(([k, p]) => ({
          label: p.label, value: data.by_platform[k] || 0, color: p.color }))} />
      </Card>
      <Card title="Status distribution" sub="Across all three modules">
        <Bars data={Object.entries(data.by_status).map(([label, value]) => ({
          label, value, color: (STATUS_STYLE[label] || [])[0] || '#94a3b8' }))} />
      </Card>
      <Card title="Live verification" sub="Re-check every Gmail record via its OAuth grant"
        action={<span className="live-dot mt-1 h-2.5 w-2.5 rounded-full bg-brand-500" />}>
        {progress ? (<div>
          <div className="mb-2 flex justify-between text-sm">
            <span className="text-muted">Verifying Gmail accounts…</span>
            <b>{progress.done} / {progress.total}</b></div>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-500 transition-all"
              style={{ width: `${progress.done / progress.total * 100}%` }} /></div>
        </div>) : (<div className="space-y-3">
          <p className="text-sm leading-relaxed text-muted">
            Only accounts the owner connected through Google OAuth can become
            <b className="text-ink"> Connected</b>. Everything else stays honestly
            unverified — no passwords, no OTPs, no guessing.</p>
          <button className={btnPrimary} onClick={verifyAllGmail}>Verify all Gmail accounts</button>
          <button className={`${btnGhost} ml-2`} onClick={() => go('import')}>Import accounts</button>
        </div>)}
      </Card>
    </div>

    <div className="grid gap-5 xl:grid-cols-2">
      <Card title="Recent activity">
        <ActivityList items={data.recent_activity} empty="No activity yet. Import accounts to get started." />
      </Card>
      <Card title="Verification history" sub="Latest recorded checks">
        {data.verification_history.length ? <ul className="divide-y divide-slate-100">
          {data.verification_history.map((h) => <li key={h.id} className="flex items-center gap-3 py-2.5 text-sm">
            <PlatformTag platform={h.platform} />
            <span className="min-w-0 flex-1 truncate font-medium">{h.email}</span>
            <Badge status={h.status} />
            <span className="hidden text-xs text-muted md:block">{fmtDate(h.created_at)}</span>
          </li>)}</ul>
          : <p className="text-sm text-muted">No verification has been recorded yet.</p>}
      </Card>
    </div>
  </div>)
}

function ActivityList({ items, empty }) {
  if (!items?.length) return <p className="text-sm text-muted">{empty}</p>
  return <ul className="divide-y divide-slate-100">
    {items.map((l) => <li key={l.id} className="flex items-start gap-3 py-2.5 text-sm">
      <span className="mt-0.5 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">{l.event_type}</span>
      <span className="min-w-0 flex-1">{l.message}</span>
      <span className="shrink-0 text-xs text-muted">{fmtDate(l.created_at)}</span>
    </li>)}</ul>
}

function VerifyModal({ account, onClose, onDone, toast }) {
  const [status, setStatus] = useState('Verification Required')
  const [notes, setNotes] = useState('')
  const [sub, setSub] = useState(account.subscription_status || 'Not Checked')
  const [busy, setBusy] = useState(false)
  const options = ['Account Confirmed', 'Not Confirmed', 'Verification Required', 'Unknown']
  async function save() {
    setBusy(true)
    try {
      await api(`/api/accounts/${account.id}/manual-verify`,
        { method: 'POST', body: { status, notes, subscription_status: sub } })
      toast(`${account.email} marked ${status}`); onDone()
    } catch (e) { toast(e.message, true) } finally { setBusy(false) }
  }
  return (<div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-6"
    onClick={onClose}>
    <div className="rise w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
      onClick={(e) => e.stopPropagation()}>
      <div className="mb-1 flex items-center gap-2">
        <PlatformTag platform={account.platform} />
        <h3 className="font-bold">Manual authorized verification</h3></div>
      <p className="mb-4 break-all text-sm text-muted">{account.email}</p>
      <p className="mb-4 rounded-xl bg-slate-50 p-3 text-[13px] leading-relaxed text-muted">
        Check this account yourself through an authorized route (for example, signed in
        as the owner), then record the result here. AccountPulse never logs in for you,
        never asks for a password or OTP, and an inconclusive check must stay
        <b className="text-ink"> Verification Required</b> or <b className="text-ink">Unknown</b> —
        it does not prove the account does not exist.</p>
      <label className="mb-1 block text-sm font-semibold">Verification result</label>
      <select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
        {options.map((o) => <option key={o}>{o}</option>)}</select>
      {account.platform === 'prime' && <>
        <label className="mb-1 mt-4 block text-sm font-semibold">Prime Video subscription</label>
        <select className={input} value={sub} onChange={(e) => setSub(e.target.value)}>
          {['Active', 'Inactive', 'Unknown', 'Not Checked'].map((o) => <option key={o}>{o}</option>)}
        </select>
        <p className="mt-1 text-xs text-muted">Kept independent from the Amazon account status.</p></>}
      <label className="mb-1 mt-4 block text-sm font-semibold">
        Verification notes {status === 'Account Confirmed' && <span className="text-red-600">(required to confirm)</span>}</label>
      <textarea className={input} rows="3" value={notes} onChange={(e) => setNotes(e.target.value)}
        placeholder="e.g. Owner signed in on primevideo.com, account page loaded, plan visible." />
      <div className="mt-5 flex gap-2">
        <button className={`${btnPrimary} flex-1`} disabled={busy} onClick={save}>Save result</button>
        <button className={btnGhost} onClick={onClose}>Cancel</button>
      </div>
    </div></div>)
}

function AccountsPage({ platform, toast, oauthConfigured }) {
  const [accounts, setAccounts] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [verifying, setVerifying] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const p = PLATFORMS[platform]

  const load = useCallback(() => {
    const q = new URLSearchParams({ platform, search, status })
    api(`/api/accounts?${q}`).then((d) => setAccounts(d.accounts)).catch((e) => toast(e.message, true))
  }, [platform, search, status, toast])
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t) }, [load])

  async function act(a, fn, msg) {
    setBusyId(a.id)
    try { await fn(); if (msg) toast(msg); load() }
    catch (e) { toast(e.message, true) } finally { setBusyId(null) }
  }
  const connect = (a) => act(a, async () => {
    const { auth_url } = await api(`/api/oauth/start?email=${encodeURIComponent(a.email)}`)
    window.location.href = auth_url
  })
  const verify = (a) => act(a, async () => {
    const r = await api(`/api/accounts/${a.id}/verify`, { method: 'POST' })
    toast(`${a.email}: ${r.status}${r.error_details ? ' — ' + r.error_details : ''}`,
      r.status !== 'Connected')
  })

  const statusOptions = platform === 'gmail'
    ? ['Connected', 'Disconnected', 'Authorization Expired', 'Verification Required', 'Unknown']
    : ['Account Confirmed', 'Not Confirmed', 'Verification Required', 'Unknown']

  return (<div className="space-y-5">
    <Card title={`${p.label} accounts`}
      sub={platform === 'gmail'
        ? 'Connected only through the owner’s Google OAuth consent. No passwords are ever collected.'
        : `Manual authorized verification only. ${platform === 'prime' ? 'Subscription status is tracked separately from Amazon.' : 'Inconclusive checks never mean “account does not exist”.'}`}
      action={platform === 'gmail' && <button className={btnPrimary} disabled={!oauthConfigured}
        title={oauthConfigured ? '' : 'Configure Google OAuth in .env first'}
        onClick={() => connect({ id: 0, email: '' })}>Connect a Gmail account</button>}>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <input className={input} placeholder={`Search ${p.label} emails…`} value={search}
          onChange={(e) => setSearch(e.target.value)} />
        <select className={`${input} sm:w-60`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {statusOptions.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead><tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-muted">
            <th className="py-2.5 pr-3">Email</th><th className="py-2.5 pr-3">Status</th>
            {platform === 'prime' && <th className="py-2.5 pr-3">Subscription</th>}
            <th className="py-2.5 pr-3">Last checked</th>
            <th className="py-2.5 pr-3">Notes</th><th className="py-2.5 text-right">Actions</th>
          </tr></thead>
          <tbody>{accounts.map((a) => <tr key={a.id} className="border-b border-slate-50 align-top">
            <td className="py-3 pr-3 font-semibold">{a.email}
              {a.is_sample && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">SAMPLE</span>}
              {a.error_details && <div className="mt-1 max-w-sm text-xs font-normal text-red-600">{a.error_details}</div>}</td>
            <td className="py-3 pr-3"><Badge status={a.status} /></td>
            {platform === 'prime' && <td className="py-3 pr-3"><Badge status={a.subscription_status} /></td>}
            <td className="whitespace-nowrap py-3 pr-3 text-muted">{fmtDate(a.last_checked)}</td>
            <td className="max-w-[220px] py-3 pr-3 text-muted">{a.verification_notes || a.notes || '—'}</td>
            <td className="whitespace-nowrap py-3 text-right">
              {platform === 'gmail' ? <>
                <button className={`${btnGhost} !px-3 !py-1.5`} disabled={busyId === a.id}
                  onClick={() => verify(a)}>Verify</button>
                {a.has_oauth_token
                  ? <button className={`${btnGhost} ml-1.5 !px-3 !py-1.5`} disabled={busyId === a.id}
                      onClick={() => act(a, () => api(`/api/accounts/${a.id}/disconnect`, { method: 'POST' }), 'Disconnected')}>Disconnect</button>
                  : <button className={`${btnPrimary} ml-1.5 !px-3 !py-1.5`} disabled={!oauthConfigured || busyId === a.id}
                      onClick={() => connect(a)}>Connect</button>}
              </> : <button className={`${btnPrimary} !px-3 !py-1.5`} onClick={() => setVerifying(a)}>Verify manually</button>}
              <button className="ml-1.5 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                disabled={busyId === a.id}
                onClick={() => confirm(`Remove ${a.email} from ${p.label}?`) &&
                  act(a, () => api(`/api/accounts/${a.id}`, { method: 'DELETE' }), 'Record removed')}>
                Delete</button>
            </td></tr>)}
          </tbody></table>
        {!accounts.length && <p className="py-10 text-center text-sm text-muted">
          No {p.label} records{search || status ? ' match this filter' : ' yet — import some from the Import page'}.</p>}
      </div>
    </Card>
    {verifying && <VerifyModal account={verifying} toast={toast}
      onClose={() => setVerifying(null)}
      onDone={() => { setVerifying(null); load() }} />}
  </div>)
}

function ImportPage({ toast, go }) {
  const [preview, setPreview] = useState(null)
  const [manual, setManual] = useState('')
  const [platform, setPlatform] = useState('gmail')
  const [history, setHistory] = useState([])
  const fileRef = useRef(null)
  const loadHistory = useCallback(() =>
    api('/api/imports').then((d) => setHistory(d.imports)).catch(() => {}), [])
  useEffect(() => { loadHistory() }, [loadHistory])

  async function onFile(e) {
    const file = e.target.files[0]; if (!file) return
    const fd = new FormData(); fd.append('file', file)
    try { setPreview(await api('/api/accounts/import/file', { method: 'POST', body: fd })) }
    catch (err) { toast(err.message, true) }
    e.target.value = ''
  }
  async function previewManual() {
    const rows = manual.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean)
      .map((email) => ({ email, platform, notes: '' }))
    if (!rows.length) return toast('Paste at least one email address', true)
    try { setPreview({ ...(await api('/api/accounts/import/preview',
      { method: 'POST', body: { rows, source: 'manual' } })), source: 'manual entry' }) }
    catch (err) { toast(err.message, true) }
  }
  async function confirmImport() {
    try {
      const r = await api('/api/accounts/import',
        { method: 'POST', body: { rows: preview.valid, source: preview.source || 'import' } })
      toast(`Imported ${r.added} account(s) — ${r.duplicates} duplicate, ${r.invalid} invalid skipped`)
      setPreview(null); setManual(''); loadHistory()
    } catch (err) { toast(err.message, true) }
  }

  return (<div className="space-y-5">
    <div className="grid gap-5 xl:grid-cols-2">
      <Card title="Upload CSV or Excel" sub="Columns: email, platform, notes — platform is gmail, amazon or prime">
        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <Icon d={ICONS.upload} size={22} /></div>
          <p className="mb-1 font-semibold">Drop in a .csv or .xlsx file</p>
          <p className="mb-4 text-sm text-muted">You will see a preview with duplicates and
            invalid rows marked before anything is saved. Never put passwords or OTPs in the file.</p>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xlsm" className="hidden" onChange={onFile} />
          <button className={btnPrimary} onClick={() => fileRef.current.click()}>Choose file</button>
          <a className={`${btnGhost} ml-2`} href="data:text/csv,email%2Cplatform%2Cnotes%0Ademo%40gmail.com%2Cgmail%2Cmain%20inbox%0Ademo%40gmail.com%2Camazon%2C%0Aviewer%40example.com%2Cprime%2C"
            download="accountpulse-sample-import.csv">Sample CSV</a>
        </div>
      </Card>
      <Card title="Manual entry" sub="One email per line — duplicates are detected automatically">
        <label className="mb-1 block text-sm font-semibold">Platform</label>
        <select className={input} value={platform} onChange={(e) => setPlatform(e.target.value)}>
          {Object.entries(PLATFORMS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
        <label className="mb-1 mt-4 block text-sm font-semibold">Email addresses</label>
        <textarea className={input} rows="5" value={manual} onChange={(e) => setManual(e.target.value)}
          placeholder={'seller.one@gmail.com\nseller.two@gmail.com'} />
        <button className={`${btnPrimary} mt-4`} onClick={previewManual}>Preview import</button>
      </Card>
    </div>

    {preview && <Card title="Import preview" sub={`Source: ${preview.source || 'file'}`}
      action={<div className="flex gap-2">
        <button className={btnPrimary} disabled={!preview.valid.length} onClick={confirmImport}>
          Import {preview.valid.length} record(s)</button>
        <button className={btnGhost} onClick={() => setPreview(null)}>Cancel</button></div>}>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-700">{preview.valid.length} new</span>
        <span className="rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-800">{preview.duplicates} duplicate</span>
        <span className="rounded-full bg-red-50 px-3 py-1 font-semibold text-red-700">{preview.invalid} invalid</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">{preview.total} total rows</span>
      </div>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-left text-sm"><tbody>
          {preview.valid.map((r, i) => <tr key={i} className="border-b border-slate-50">
            <td className="py-2 pr-3 font-medium">{r.email}</td>
            <td className="py-2 pr-3"><PlatformTag platform={r.platform} /></td>
            <td className="py-2 text-muted">{r.notes || '—'}</td></tr>)}
        </tbody></table>
        {!preview.valid.length && <p className="py-6 text-center text-sm text-muted">
          Nothing new to import — every row was a duplicate or invalid.</p>}
      </div>
    </Card>}

    <Card title="Import history">
      {history.length ? <ul className="divide-y divide-slate-100">
        {history.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
          <b>{h.source}</b>
          <span className="text-muted">{h.added} added · {h.duplicates} duplicate · {h.invalid} invalid of {h.total}</span>
          <span className="ml-auto text-xs text-muted">{fmtDate(h.created_at)}</span></li>)}
      </ul> : <p className="text-sm text-muted">No imports yet.</p>}
    </Card>
  </div>)
}

function ReportsPage({ toast }) {
  const [report, setReport] = useState('gmail')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState({ rows: [], groups: {} })
  const query = useMemo(() => new URLSearchParams(
    { report, search, status, date_from: from, date_to: to }).toString(),
    [report, search, status, from, to])
  useEffect(() => {
    const t = setTimeout(() => api(`/api/reports/preview?${query}`)
      .then(setData).catch((e) => toast(e.message, true)), 200)
    return () => clearTimeout(t)
  }, [query, toast])

  const tabs = [['gmail', 'Gmail Report'], ['amazon', 'Amazon Report'],
                ['prime', 'Prime Video Report'], ['combined', 'Combined']]
  return (<div className="space-y-5">
    <div className="flex flex-wrap gap-2">
      {tabs.map(([k, label]) => <button key={k} onClick={() => { setReport(k); setStatus('') }}
        className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${report === k
          ? 'bg-brand-900 text-white' : 'bg-white text-ink ring-1 ring-slate-200 hover:bg-slate-50'}`}>
        {label}</button>)}
    </div>
    <Card title={tabs.find(([k]) => k === report)[1]}
      sub={`${data.rows.length} record(s) match the current filters`}
      action={<div className="flex gap-2">
        <a className={btnPrimary} href={`/api/reports/export?${query}&format=xlsx`}>Export Excel</a>
        <a className={btnGhost} href={`/api/reports/export?${query}&format=csv`}>Export CSV</a></div>}>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <input className={input} placeholder="Search email…" value={search}
          onChange={(e) => setSearch(e.target.value)} />
        <select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {Object.keys(STATUS_STYLE).slice(0, 7).map((s) => <option key={s}>{s}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-muted">From
          <input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm text-muted">To
          <input type="date" className={input} value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(data.groups).map(([s, n]) =>
          <button key={s} onClick={() => setStatus(status === s ? '' : s)}
            className="rounded-full ring-1 ring-slate-200 transition hover:ring-brand-500">
            <Badge status={s} /><span className="pr-2.5 text-xs font-bold">{n}</span></button>)}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead><tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-muted">
            <th className="py-2.5 pr-3">Email</th>
            {report === 'combined' && <th className="py-2.5 pr-3">Platform</th>}
            <th className="py-2.5 pr-3">{report === 'amazon' ? 'Verification Status' : 'Status'}</th>
            {report !== 'gmail' && report !== 'amazon' && <th className="py-2.5 pr-3">Subscription</th>}
            <th className="py-2.5 pr-3">Last checked</th>
            <th className="py-2.5">{report === 'gmail' ? 'Error details' : 'Notes'}</th>
          </tr></thead>
          <tbody>{data.rows.map((r) => <tr key={r.id} className="border-b border-slate-50">
            <td className="py-2.5 pr-3 font-medium">{r.email}</td>
            {report === 'combined' && <td className="py-2.5 pr-3"><PlatformTag platform={r.platform} /></td>}
            <td className="py-2.5 pr-3"><Badge status={r.status} /></td>
            {report !== 'gmail' && report !== 'amazon' &&
              <td className="py-2.5 pr-3"><Badge status={r.subscription_status} /></td>}
            <td className="whitespace-nowrap py-2.5 pr-3 text-muted">{fmtDate(r.last_checked)}</td>
            <td className="py-2.5 text-muted">
              {(report === 'gmail' ? r.error_details : r.verification_notes || r.notes) || '—'}</td>
          </tr>)}</tbody></table>
        {!data.rows.length && <p className="py-10 text-center text-sm text-muted">
          No records match these filters.</p>}
      </div>
    </Card>
  </div>)
}

function LogsPage({ toast }) {
  const [data, setData] = useState({ logs: [], history: [] })
  useEffect(() => { api('/api/logs').then(setData).catch((e) => toast(e.message, true)) }, [toast])
  return (<div className="grid gap-5 xl:grid-cols-2">
    <Card title="Activity logs" sub="Imports, verifications, connections, exports, errors">
      <ActivityList items={data.logs} empty="No activity recorded yet." /></Card>
    <Card title="Verification history" sub="Every recorded check, newest first">
      {data.history.length ? <ul className="divide-y divide-slate-100">
        {data.history.map((h) => <li key={h.id} className="py-2.5 text-sm">
          <div className="flex items-center gap-2">
            <PlatformTag platform={h.platform} />
            <span className="min-w-0 flex-1 truncate font-medium">{h.email}</span>
            <Badge status={h.status} /></div>
          {h.notes && <p className="mt-1 text-muted">{h.notes}</p>}
          <p className="mt-0.5 text-xs text-muted">{fmtDate(h.created_at)}</p></li>)}
      </ul> : <p className="text-sm text-muted">No verification recorded yet.</p>}
    </Card>
  </div>)
}

function SettingsPage({ toast }) {
  const [s, setS] = useState(null)
  const load = useCallback(() => api('/api/settings').then(setS).catch((e) => toast(e.message, true)), [toast])
  useEffect(() => { load() }, [load])
  async function sample(path, msg) {
    try { const r = await api(path, { method: 'POST' }); toast(`${msg}: ${r.added ?? r.removed}`); load() }
    catch (e) { toast(e.message, true) }
  }
  if (!s) return <p className="p-8 text-muted">Loading settings…</p>
  return (<div className="grid gap-5 xl:grid-cols-2">
    <Card title="Google OAuth (Gmail module)"
      sub={s.oauth_configured ? 'Configured — Gmail accounts can connect.' : 'Not configured yet.'}>
      <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted">
        <li>In Google Cloud Console, create a project and enable the <b className="text-ink">Gmail API</b>.</li>
        <li>Create an OAuth 2.0 Web client and add this redirect URI:
          <code className="mt-1 block break-all rounded-lg bg-slate-50 p-2 text-ink">{s.redirect_uri}</code></li>
        <li>Put <code className="text-ink">GOOGLE_CLIENT_ID</code> and
          <code className="text-ink"> GOOGLE_CLIENT_SECRET</code> into the <code className="text-ink">.env</code> file,
          then restart AccountPulse.</li>
        <li>Each Gmail owner then clicks <b className="text-ink">Connect</b> and approves on Google’s own screen.
          Scope is read-only Gmail metadata — message bodies are never read.</li>
      </ol>
    </Card>
    <div className="space-y-5">
      <Card title="Security">
        <ul className="space-y-2 text-sm leading-relaxed text-muted">
          <li>• Passwords and OTPs are <b className="text-ink">never</b> asked for or stored.</li>
          <li>• OAuth tokens are encrypted at rest; disconnecting revokes them with Google.</li>
          <li>• No CAPTCHA bypass, no bulk password submission, no account enumeration.</li>
          <li>• Change <code className="text-ink">ADMIN_PASSWORD</code> and
            <code className="text-ink"> SECRET_KEY</code> in <code className="text-ink">.env</code> before real use
            (signed in as <b className="text-ink">{s.admin_username}</b>, database: {s.database}).</li>
        </ul>
      </Card>
      <Card title="Sample data" sub="Clearly labeled demo records for exploring the dashboard">
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} onClick={() => sample('/api/sample/load', 'Sample records added')}>
            Load sample data</button>
          <button className={btnGhost} onClick={() => sample('/api/sample/clear', 'Sample records removed')}>
            Remove sample data</button>
        </div>
      </Card>
    </div>
  </div>)
}

function Login({ onDone }) {
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    try { await api('/api/auth/login', { method: 'POST', body: { username, password } }); onDone() }
    catch (err) { setError(err.message) }
  }
  return (<div className="flex min-h-screen items-center justify-center bg-[#0c1f18] p-4"
    style={{ backgroundImage: 'radial-gradient(720px 420px at 18% 8%, rgba(14,159,110,.32), transparent 60%), radial-gradient(640px 420px at 88% 92%, rgba(37,99,235,.20), transparent 60%)' }}>
    <form onSubmit={submit} className="rise w-full max-w-sm rounded-3xl bg-white p-8 shadow-2xl">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-900 text-emerald-300">
          <Icon d={ICONS.pulse} size={22} /></div>
        <div><h1 className="text-xl font-extrabold tracking-tight">AccountPulse</h1>
          <p className="text-sm text-muted">Gmail &amp; Amazon Account Monitor</p></div>
      </div>
      <label className="mb-1 block text-sm font-semibold">Username</label>
      <input className={input} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
      <label className="mb-1 mt-4 block text-sm font-semibold">Password</label>
      <input className={input} type="password" value={password} autoFocus
        onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
      <button className={`${btnPrimary} mt-5 w-full !py-3`}>Sign in</button>
      <p className="mt-4 text-center text-xs leading-relaxed text-muted">
        Default login is <b>admin / admin123</b> — change it in <code>.env</code> before real use.</p>
    </form></div>)
}

const NAV = [
  ['overview', 'Overview', 'overview'],
  ['gmail', 'Gmail Accounts', 'mail'],
  ['amazon', 'Amazon Accounts', 'cart'],
  ['prime', 'Prime Video Accounts', 'play'],
  ['import', 'Import Accounts', 'upload'],
  ['reports', 'Reports', 'report'],
  ['logs', 'Activity Logs', 'log'],
  ['settings', 'Settings', 'gear'],
]
const TITLES = Object.fromEntries(NAV.map(([k, label]) => [k, label]))

export default function App() {
  const [user, setUser] = useState(undefined)
  const [oauthConfigured, setOauthConfigured] = useState(false)
  const [page, setPage] = useState('overview')
  const [menu, setMenu] = useState(false)
  const [toastMsg, setToastMsg] = useState(null)
  const toast = useCallback((msg, isError = false) => {
    setToastMsg({ msg, isError, id: Date.now() })
    setTimeout(() => setToastMsg(null), 5200)
  }, [])
  const checkMe = useCallback(() => api('/api/auth/me')
    .then((d) => { setUser(d.username); setOauthConfigured(d.oauth_configured) })
    .catch(() => setUser(null)), [])
  useEffect(() => { checkMe() }, [checkMe])
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('oauth')
    if (q === 'connected') toast('Gmail account connected through Google OAuth')
    if (q === 'failed') toast('Google OAuth did not complete — nothing was connected', true)
    if (q) window.history.replaceState({}, '', '/')
  }, [toast])

  if (user === undefined) return <div className="flex min-h-screen items-center justify-center text-muted">Loading AccountPulse…</div>
  if (!user) return <Login onDone={checkMe} />

  const go = (p) => { setPage(p); setMenu(false); window.scrollTo({ top: 0 }) }
  return (<div className="min-h-screen lg:flex">
    {menu && <div className="fixed inset-0 z-30 bg-black/45 lg:hidden" onClick={() => setMenu(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col text-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menu ? '' : '-translate-x-full'}`}
      style={{ background: 'linear-gradient(180deg,#0c1f18 0%,#0a1712 55%,#08120e 100%)' }}>
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-300/25">
          <Icon d={ICONS.pulse} size={22} /></div>
        <div><div className="text-lg font-extrabold leading-tight tracking-tight">AccountPulse</div>
          <div className="text-xs text-emerald-100/60">Gmail &amp; Amazon Monitor</div></div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {NAV.map(([key, label, icon]) => <button key={key} onClick={() => go(key)}
          className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition ${page === key
            ? 'bg-emerald-400/15 text-white ring-1 ring-emerald-300/25'
            : 'text-emerald-50/65 hover:bg-white/5 hover:text-white'}`}>
          <Icon d={ICONS[icon]} />{label}</button>)}
      </nav>
      <div className="m-3 rounded-2xl bg-white/5 p-4 text-xs leading-relaxed text-emerald-50/70 ring-1 ring-white/10">
        <div className="mb-1 flex items-center gap-2 font-bold text-emerald-200">
          <span className="live-dot h-2 w-2 rounded-full bg-emerald-400" /> Honest statuses only</div>
        No passwords, no OTPs, no guessed account states.
      </div>
      <div className="flex items-center gap-3 border-t border-white/10 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400/20 font-bold text-emerald-200">
          {user.slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{user}</div>
          <div className="text-xs text-emerald-50/55">Administrator</div></div>
        <button className="text-sm font-semibold text-emerald-50/70 hover:text-white"
          onClick={async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null) }}>
          Sign out</button>
      </div>
    </aside>

    <main className="min-w-0 flex-1">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 py-3.5 backdrop-blur sm:px-6 lg:px-8">
        <button className="rounded-xl p-2 ring-1 ring-slate-200 lg:hidden" onClick={() => setMenu(true)}>
          <Icon d={ICONS.log} /></button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-extrabold tracking-tight sm:text-xl">{TITLES[page]}</h2>
          <p className="hidden text-sm text-muted sm:block">
            {page === 'overview' ? 'All three account modules at a glance'
              : 'AccountPulse · authorized monitoring only'}</p>
        </div>
        <span className={`hidden items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold sm:inline-flex ${oauthConfigured
          ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-800'}`}>
          <span className={`h-2 w-2 rounded-full ${oauthConfigured ? 'bg-brand-500' : 'bg-amber-500'}`} />
          Google OAuth {oauthConfigured ? 'configured' : 'not configured'}</span>
      </header>
      <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
        {page === 'overview' && <Overview go={go} toast={toast} />}
        {['gmail', 'amazon', 'prime'].includes(page) &&
          <AccountsPage key={page} platform={page} toast={toast} oauthConfigured={oauthConfigured} />}
        {page === 'import' && <ImportPage toast={toast} go={go} />}
        {page === 'reports' && <ReportsPage toast={toast} />}
        {page === 'logs' && <LogsPage toast={toast} />}
        {page === 'settings' && <SettingsPage toast={toast} />}
      </div>
    </main>

    {toastMsg && <div key={toastMsg.id}
      className={`rise fixed bottom-5 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl px-5 py-3.5 text-sm font-semibold text-white shadow-2xl ${toastMsg.isError ? 'bg-red-700' : 'bg-brand-900'}`}>
      {toastMsg.msg}</div>}
  </div>)
}
