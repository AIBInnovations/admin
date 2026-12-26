import { useEffect, useState } from 'react'
import Badge from '../components/Badge.jsx'
import Modal from '../components/Modal.jsx'
import { api } from '../services/api.js'

const EMPTY = {
  name: '',
  slug: '',
  description: '',
  priceInr: 0,
  durationDays: 30,
  billingType: 'recurring',
  razorpayPlanId: '',
  perksText: '',
  isPopular: false,
  isActive: true,
  sortOrder: 0,
}

// Plan doc → editable form shape (paise → rupees, perks[] → textarea lines).
const toForm = (p) => ({
  name: p.name || '',
  slug: p.slug || '',
  description: p.description || '',
  priceInr: (p.pricePaise || 0) / 100,
  durationDays: p.durationDays ?? 30,
  billingType: p.billingType || 'recurring',
  razorpayPlanId: p.razorpayPlanId || '',
  perksText: (p.perks || []).join('\n'),
  isPopular: !!p.isPopular,
  isActive: p.isActive !== false,
  sortOrder: p.sortOrder || 0,
})

// Form → API body (rupees → priceInr, textarea → perks[]).
const toBody = (f) => ({
  name: f.name,
  slug: f.slug || undefined,
  description: f.description,
  priceInr: Number(f.priceInr) || 0,
  durationDays: Number(f.durationDays) || 0,
  billingType: f.billingType,
  razorpayPlanId: f.razorpayPlanId || null,
  perks: f.perksText.split('\n').map((s) => s.trim()).filter(Boolean),
  isPopular: f.isPopular,
  isActive: f.isActive,
  sortOrder: Number(f.sortOrder) || 0,
})

export default function Plans() {
  const [plans, setPlans] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null) // { id?, form }
  const [saving, setSaving] = useState(false)
  // New-user offer: % off a never-paid creator's first ONE-TIME purchase.
  const [offerPct, setOfferPct] = useState(40)
  const [offerInput, setOfferInput] = useState('40')
  const [offerSaving, setOfferSaving] = useState(false)
  const [offerMsg, setOfferMsg] = useState('')
  // A plan is MONTHLY (30 days), ANNUAL (365 days) or LIFETIME (free). The filter
  // lists one period at a time; free/lifetime plans show in both.
  const [view, setView] = useState('monthly')
  const periodOf = (d) => (!d ? 'lifetime' : d >= 360 ? 'annual' : 'monthly')
  const shown = plans.filter((p) => periodOf(p.durationDays) === 'lifetime' || periodOf(p.durationDays) === view)

  // What a new user is charged at checkout (rupees). Same maths as the backend:
  // round in paise, never below Razorpay's ₹1 minimum.
  const offerPrice = (inr, pct = offerPct) => Math.max(1, Math.round(inr * (100 - pct)) / 100)
  const inr = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })

  const load = () => {
    setLoading(true)
    api
      .plans()
      .then((res) => setPlans(res.plans || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(load, [])
  useEffect(() => {
    api.getSettings().then((r) => {
      const v = r.settings?.newUserDiscountPercent ?? 40
      setOfferPct(v)
      setOfferInput(String(v))
    }).catch(() => {})
  }, [])

  async function saveOffer() {
    const v = Math.min(100, Math.max(0, Math.round(Number(offerInput))))
    if (!Number.isFinite(v)) { setOfferMsg('Enter a number from 0 to 100.'); return }
    setOfferSaving(true); setOfferMsg('')
    try {
      const r = await api.updateSettings({ newUserDiscountPercent: v })
      const saved = r.settings?.newUserDiscountPercent ?? v
      setOfferPct(saved); setOfferInput(String(saved))
      setOfferMsg(saved === 0 ? 'Offer is OFF.' : 'Saved — live on the pricing page and checkout.')
    } catch (e) {
      setOfferMsg(e.message)
    } finally {
      setOfferSaving(false)
    }
  }

  const openNew = () => setEditing({ id: null, form: { ...EMPTY, durationDays: view === 'annual' ? 365 : 30 } })
  const openEdit = (p) => setEditing({ id: p._id, form: toForm(p) })

  async function save() {
    if (!editing) return
    setSaving(true)
    setError('')
    try {
      const body = toBody(editing.form)
      if (editing.id) await api.updatePlan(editing.id, body)
      else await api.createPlan(body)
      const per = periodOf(body.durationDays)
      if (per !== 'lifetime') setView(per)
      setEditing(null)
      load()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(p) {
    if (!window.confirm(`Delete the "${p.name}" plan? This can't be undone.`)) return
    try {
      await api.deletePlan(p._id)
      load()
    } catch (e) {
      setError(e.message)
    }
  }

  const set = (k, v) => setEditing((e) => ({ ...e, form: { ...e.form, [k]: v } }))

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Plans</h1>
          <p>{plans.length} plans · manage subscription pricing & perks.</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}>+ New plan</button>
      </div>

      {error && <div className="badge badge-red" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="row items-center gap-12" style={{ flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div className="fw-600">New-user offer</div>
            <div className="text-xs muted">
              Creators who have never paid get this % off their first one-time purchase (never stacked with
              a referral discount, not applied to recurring plans or upgrades). 0 turns it off.
            </div>
          </div>
          <div className="row items-center gap-8">
            <input
              className="input"
              type="number"
              min={0}
              max={100}
              style={{ width: 90 }}
              value={offerInput}
              onChange={(e) => setOfferInput(e.target.value)}
            />
            <span className="muted">% off</span>
            <button className="btn btn-primary" onClick={saveOffer} disabled={offerSaving || String(offerPct) === offerInput}>
              {offerSaving ? 'Saving…' : 'Save offer'}
            </button>
          </div>
        </div>
        {offerMsg && <div className="text-xs muted" style={{ marginTop: 8 }}>{offerMsg}</div>}
      </div>

      <div className="row items-center gap-8" style={{ marginBottom: 12 }}>
        <span className="text-sm muted">Show prices:</span>
        {[['monthly', 'Monthly'], ['annual', 'Annual']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`btn btn-sm${view === key ? ' btn-primary' : ''}`}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Price</th>
              <th>New-user price</th>
              <th>Duration</th>
              <th>Billing</th>
              <th>Perks</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p._id}>
                <td>
                  <div className="fw-600 row items-center gap-8">
                    {p.name}
                    {p.isPopular && <Badge tone="blue">Popular</Badge>}
                  </div>
                  <div className="text-xs muted">{p.slug}</div>
                </td>
                <td>
                  {p.pricePaise === 0 ? (
                    <span className="fw-600">₹0</span>
                  ) : (
                    <>
                      <span className="fw-600">{inr(p.pricePaise / 100)}</span>{' '}
                      <span className="muted text-xs">
                        {periodOf(p.durationDays) === 'annual' ? '/ year' : periodOf(p.durationDays) === 'monthly' ? '/ month' : ''}
                      </span>
                    </>
                  )}
                </td>
                <td>
                  {p.pricePaise === 0 ? (
                    <span className="muted text-xs">Free</span>
                  ) : p.billingType === 'one_time' && offerPct > 0 ? (
                    <>
                      <div className="fw-600">{inr(offerPrice(p.pricePaise / 100))}</div>
                      <div className="text-xs muted">{offerPct}% off · charged at checkout</div>
                    </>
                  ) : (
                    <span className="muted text-xs">{p.billingType === 'recurring' ? 'Not on recurring' : 'Offer off'}</span>
                  )}
                </td>
                <td className="muted">{p.durationDays ? `${p.durationDays} days` : 'Lifetime'}</td>
                <td>
                  <Badge tone="neutral">{p.billingType === 'recurring' ? 'Recurring' : 'One-time'}</Badge>
                </td>
                <td className="muted text-sm">{(p.perks || []).length} perks</td>
                <td>
                  {p.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <button className="btn btn-sm" onClick={() => openEdit(p)}>Edit</button>{' '}
                  <button className="btn btn-sm btn-danger" onClick={() => remove(p)}>Delete</button>
                </td>
              </tr>
            ))}
            {!loading && shown.length === 0 && (
              <tr><td colSpan={8}><div className="empty">No {view} plans yet. Create one to get started.</div></td></tr>
            )}
            {loading && (
              <tr><td colSpan={8}><div className="empty">Loading…</div></td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / edit modal */}
      <Modal
        open={!!editing}
        title={editing?.id ? 'Edit plan' : 'New plan'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save plan'}
            </button>
          </>
        }
      >
        {editing && (
          <div className="col gap-12">
            <div className="row gap-12">
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label>Name</label>
                <input className="input" value={editing.form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Starter" />
              </div>
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label>Slug (optional)</label>
                <input className="input" value={editing.form.slug} onChange={(e) => set('slug', e.target.value)} placeholder="auto from name" />
              </div>
            </div>

            <div className="field mb-0">
              <label>Description</label>
              <input className="input" value={editing.form.description} onChange={(e) => set('description', e.target.value)} placeholder="Short line shown on the plan card" />
            </div>

            <div className="row gap-12">
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label>Price (₹ {Number(editing.form.durationDays) === 0 ? 'once' : Number(editing.form.durationDays) >= 360 ? 'per year' : 'per month'})</label>
                <input className="input" type="number" min={0} value={editing.form.priceInr} onChange={(e) => set('priceInr', e.target.value)} />
                {Number(editing.form.priceInr) > 0 && editing.form.billingType === 'one_time' && offerPct > 0 && (
                  <span className="text-xs faint">
                    New user pays {inr(offerPrice(Number(editing.form.priceInr)))} ({offerPct}% off)
                  </span>
                )}
              </div>
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label>Billing period</label>
                <select className="select" value={String(editing.form.durationDays)} onChange={(e) => set('durationDays', Number(e.target.value))}>
                  <option value="30">Monthly (30 days)</option>
                  <option value="365">Annual (365 days)</option>
                  <option value="0">Lifetime (free)</option>
                  {![0, 30, 365].includes(Number(editing.form.durationDays)) && (
                    <option value={String(editing.form.durationDays)}>Custom ({editing.form.durationDays} days)</option>
                  )}
                </select>
              </div>
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label>Billing</label>
                <select className="select" value={editing.form.billingType} onChange={(e) => set('billingType', e.target.value)}>
                  <option value="recurring">Recurring</option>
                  <option value="one_time">One-time</option>
                </select>
              </div>
            </div>

            {Number(editing.form.durationDays) >= 360 && (
              <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
                <label>Annual version of</label>
                <select
                  className="select"
                  value={(plans.find((b) => `${b.slug}-annual` === editing.form.slug) || {}).slug || ''}
                  onChange={(e) => {
                    const base = plans.find((b) => b.slug === e.target.value)
                    if (!base) return
                    setEditing((ed) => ({
                      ...ed,
                      form: { ...ed.form, slug: `${base.slug}-annual`, name: ed.form.name || `${base.name} Annual` },
                    }))
                  }}
                >
                  <option value="">— not paired —</option>
                  {plans
                    .filter((b) => periodOf(b.durationDays) === 'monthly' && b._id !== editing.id)
                    .map((b) => (
                      <option key={b._id} value={b.slug}>{b.name} ({b.slug})</option>
                    ))}
                </select>
                <span className="text-xs faint">
                  Pairs this with a monthly plan so the pricing page&apos;s Annual toggle shows it (the slug becomes “&lt;plan&gt;-annual”).
                  {!(plans.find((b) => `${b.slug}-annual` === editing.form.slug)) && ' Not paired yet — it will NOT appear on the toggle.'}
                </span>
              </div>
            )}
            {editing.form.billingType === 'recurring' && (
              <div className="field mb-0">
                <label>Razorpay Plan ID (recurring)</label>
                <input className="input" value={editing.form.razorpayPlanId} onChange={(e) => set('razorpayPlanId', e.target.value)} placeholder="plan_XXXXXXXX (from Razorpay dashboard)" />
              </div>
            )}

            <div className="field mb-0">
              <label>Perks (one per line)</label>
              <textarea className="input" rows={5} value={editing.form.perksText} onChange={(e) => set('perksText', e.target.value)} placeholder={'Full analytics\nAudience insights\nPriority support'} style={{ resize: 'vertical' }} />
            </div>

            <div className="row gap-24 items-center">
              <label className="row items-center gap-8 text-sm">
                <input type="checkbox" checked={editing.form.isPopular} onChange={(e) => set('isPopular', e.target.checked)} />
                Most popular
              </label>
              <label className="row items-center gap-8 text-sm">
                <input type="checkbox" checked={editing.form.isActive} onChange={(e) => set('isActive', e.target.checked)} />
                Active (visible to creators)
              </label>
              <div className="field mb-0" style={{ width: 120 }}>
                <label>Sort order</label>
                <input className="input" type="number" value={editing.form.sortOrder} onChange={(e) => set('sortOrder', e.target.value)} />
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
