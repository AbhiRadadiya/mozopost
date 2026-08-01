'use client';

import { useEffect, useState, useCallback } from 'react';
import { api, apiErrorMessage } from '@/lib/api';
import { Btn, Card, CardHead } from '@/components/ui';
import { PageHeader, Toast, ErrorBar } from '../_shared';

/**
 * Settings that must be picked from a list instead of typed freehand. Anything
 * not listed here keeps the plain text input. The API validates the same list,
 * so a bad value cannot reach the KYC modal.
 */
const SETTING_OPTIONS: Record<string, { value: string; label: string }[]> = {
  default_payment_cycle: [
    { value: 'D1', label: 'D+1' },
    { value: 'D2', label: 'D+2' },
    { value: 'D3', label: 'D+3' },
    { value: 'D4', label: 'D+4' },
    { value: 'D5', label: 'D+5' },
    { value: 'D6', label: 'D+6' },
    { value: 'D7', label: 'D+7' },
    { value: 'weekly', label: 'Weekly' },
  ],
};

/** Short explainer shown under keys whose effect is not obvious. */
const SETTING_HINTS: Record<string, string> = {
  default_payment_cycle:
    'Applies to every seller who has not been given a specific cycle during KYC Onboard & Approve.',
  gst_rate:
    'GST % contained INSIDE every configured rate. Rates are GST-inclusive — the ' +
    'figure you set on Base/Global Rate is the final price charged; this % is only ' +
    'used to split out the tax for invoices. It is never added on top.',
};

export default function GlobalSettingsPage() {
  const [settings, setSettings] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3500); };

  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await api.get('/super-admin/global-settings'); setSettings(data.settings || []); }
    catch (e) { setErr(apiErrorMessage(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(key: string) {
    setBusy(key);
    let value: any = drafts[key];
    try { value = JSON.parse(drafts[key]); } catch { /* keep as string */ }
    try { await api.patch(`/super-admin/global-settings/${key}`, { value }); flash(`Setting "${key}" saved`); load(); }
    catch (e) { setErr(apiErrorMessage(e)); } finally { setBusy(''); }
  }

  return (
    <div>
      <PageHeader title="Global Settings" subtitle="Platform-wide configuration keys" />
      <Toast msg={toast} onClose={() => setToast('')} />
      <ErrorBar msg={err} onClose={() => setErr('')} />

      <Card>
        <CardHead><span className="font-bold text-[#0F172A]">Settings ({settings.length})</span></CardHead>
        <div className="divide-y divide-[#F1F5F9]">
          {loading && <div className="px-5 py-8 text-center text-sm text-[#94A3B8]">Loading…</div>}
          {!loading && settings.length === 0 && <div className="px-5 py-8 text-center text-sm text-[#94A3B8]">No global settings</div>}
          {settings.map((s: any) => {
            const current = typeof s.value === 'object' ? JSON.stringify(s.value) : String(s.value ?? '');
            const draft = drafts[s.key] ?? current;
            const options = SETTING_OPTIONS[s.key];
            const hint = s.description || SETTING_HINTS[s.key];
            return (
              <div key={s.key} className="flex flex-col gap-2 px-5 py-4 md:flex-row md:items-center">
                <div className="md:w-1/3">
                  <div className="font-semibold text-[#2F3A22]">{s.key}</div>
                  {hint && <div className="mt-0.5 text-[11px] leading-snug text-[#8A9270]">{hint}</div>}
                </div>
                <div className="flex flex-1 items-start gap-2">
                  {options ? (
                    <select
                      value={draft}
                      onChange={e => setDrafts({ ...drafts, [s.key]: e.target.value })}
                      className="nb-input flex-1 cursor-pointer text-xs"
                    >
                      {/* Keep an unrecognised stored value visible instead of silently
                          showing the first option as if it were saved. */}
                      {!options.some(o => o.value === draft) && (
                        <option value={draft}>{draft || '(not set)'} — unrecognised</option>
                      )}
                      {options.map(o => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={draft}
                      onChange={e => setDrafts({ ...drafts, [s.key]: e.target.value })}
                      className="nb-input flex-1 font-mono-nb text-xs"
                    />
                  )}
                  <Btn variant="primary" disabled={busy === s.key || draft === current} onClick={() => save(s.key)}>
                    {busy === s.key ? 'Saving…' : 'Save'}
                  </Btn>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
