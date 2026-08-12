"use client";

/**
 * Label settings.
 *
 * One paper size, one template, and a handful of switches that each control a
 * block the printed label actually has. Everything on this screen is read by
 * the generator — the previous version offered a drag-and-drop studio that was
 * never saved, three print buttons that only raised an alert, a per-courier
 * override the generator ignored, and six checkboxes of which three did nothing
 * and three did something other than what they said.
 *
 * The previews are the same eleven designs the PDF draws, so what is selected
 * here is what comes off the printer.
 */

import { useEffect, useMemo, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { CANVAS, LabelPaper, LabelPreview, PreviewOptions, TemplateDef } from "./preview";

const PAPERS: { value: LabelPaper; label: string; hint: string }[] = [
  { value: "A4", label: "A4", hint: "Office printer, several labels per sheet" },
  { value: "4x6", label: "4 × 6 in", hint: "Standard thermal label roll" },
  { value: "4x4", label: "4 × 4 in", hint: "Smaller thermal label" },
];

/**
 * The switches, in the order they appear on screen.
 *
 * `invert` marks the one stored the other way round: the checkbox reads "Hide
 * product name", so ticking it sets `hide_product_name` true.
 */
const SWITCHES: { key: string; column: string; label: string; hint: string; invert?: boolean }[] = [
  {
    key: "showOrderValue",
    column: "show_order_value",
    label: "Display order value in COD and Prepaid label",
    hint: "When off, a COD label still says to collect on delivery — it just does not print the amount.",
  },
  {
    key: "showMobile",
    column: "show_mobile",
    label: "Display Customer's Mobile Number in Label",
    hint: "The courier uses this to call before delivery. Turning it off raises failed deliveries.",
  },
  {
    key: "showCustomerAddress",
    column: "show_customer_address",
    label: "Display Customer's Address in Label",
    hint: "When off, the street lines are hidden and only the town, state and pincode print.",
  },
  {
    key: "showReturnAddr",
    column: "show_return_addr",
    label: "Display Shipper Address",
    hint: "Where the parcel goes back to if it cannot be delivered.",
  },
  {
    key: "hideProductName",
    column: "hide_product_name",
    label: "Hide Product Name in Label",
    hint: "Removes the contents list. Useful when the packaging should not reveal what is inside.",
    invert: true,
  },
  {
    key: "showQr",
    column: "show_qr",
    label: "Display QR code",
    hint: "Scans to the AWB, alongside the barcode.",
  },
  {
    key: "showRouting",
    column: "show_routing",
    label: "Display routing and sort codes",
    hint: "The destination pincode and town, printed large for manual sorting.",
  },
  {
    key: "showBadges",
    column: "show_badges",
    label: "Display seller badges",
    hint: "Eco-friendly, Cruelty-free, Fragile and Made in India marks.",
  },
  {
    key: "showBrandName",
    column: "show_brand_name",
    label: "Use custom brand name",
    hint: "Prints the brand name below instead of your registered business name.",
  },
];

type Settings = Record<string, unknown>;

export default function LabelsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [templates, setTemplates] = useState<TemplateDef[]>([]);
  /** The registered name, printed as the sender when the brand switch is off. */
  const [businessName, setBusinessName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    api
      .get("/labels/settings")
      .then(({ data }) => {
        setSettings(data.settings);
        setTemplates(data.templates ?? []);
        setBusinessName(data.businessName ?? "");
      })
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const paper = (settings?.label_format as LabelPaper) ?? "4x6";
  const templateId = Number(settings?.template_id ?? 1);
  const forPaper = useMemo(() => templates.filter((t) => t.paper === paper), [templates, paper]);
  const selected = templates.find((t) => t.id === templateId);

  /** The switch states, in the shape the previews want. */
  const opts: PreviewOptions = useMemo(
    () => ({
      showOrderValue: settings?.show_order_value !== false,
      showMobile: settings?.show_mobile !== false,
      showCustomerAddress: settings?.show_customer_address !== false,
      showReturnAddress: settings?.show_return_addr !== false,
      showProductName: settings?.hide_product_name !== true,
      showQr: settings?.show_qr !== false,
      showRouting: settings?.show_routing !== false,
      showBadges: settings?.show_badges !== false,
    }),
    [settings],
  );

  /**
   * Who the label names as the sender — the same rule the generator applies, so
   * switching the brand name off shows the registered name here too instead of
   * quietly falling back to the sample one.
   */
  const senderName =
    settings?.show_brand_name !== false && settings?.brand_name
      ? String(settings.brand_name)
      : businessName;
  const returnAddress = String(settings?.return_address ?? "");

  const set = (patch: Settings) => setSettings((p) => ({ ...(p ?? {}), ...patch }));

  /**
   * Changing paper also moves the template when the current one is not drawn
   * for it. Every template belongs to exactly one size, and the API rejects a
   * mismatched pair rather than quietly correcting it.
   */
  function choosePaper(next: LabelPaper) {
    const stillValid = templates.find((t) => t.id === templateId)?.paper === next;
    const first = templates.find((t) => t.paper === next);
    set({ label_format: next, template_id: stillValid ? templateId : first?.id ?? 1 });
  }

  async function save() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const { data } = await api.patch("/labels/settings", {
        labelFormat: paper,
        a4PerSheet: Number(settings?.a4_per_sheet) === 4 ? 4 : 2,
        templateId,
        brandName: String(settings?.brand_name ?? ""),
        returnAddress: String(settings?.return_address ?? ""),
        showOrderValue: settings?.show_order_value !== false,
        showMobile: settings?.show_mobile !== false,
        showCustomerAddress: settings?.show_customer_address !== false,
        showReturnAddr: settings?.show_return_addr !== false,
        hideProductName: settings?.hide_product_name === true,
        showQr: settings?.show_qr !== false,
        showRouting: settings?.show_routing !== false,
        showBadges: settings?.show_badges !== false,
        showBrandName: settings?.show_brand_name !== false,
      });
      // The saved row comes back, so the screen shows what was stored rather
      // than what was typed.
      setSettings(data.settings);
      setSuccess("Label settings saved — new labels will print with this template.");
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-sm text-[#8A9270] font-medium">Loading settings...</div>;
  }

  const canvas = CANVAS[paper];
  const thumbScale = 150 / canvas.w;
  const liveScale = Math.min(1, 430 / canvas.w);

  return (
    <div className="mx-auto animate-fade-up pb-[100px]">
      <div className="flex items-center justify-between">
        <h1 className="text-[24px] font-bold text-[#2F3A22] tracking-[-0.4px]">Label Settings</h1>
        <button
          disabled={saving}
          onClick={save}
          className="bg-[#546B41] text-[#FFF8EC] rounded-[8px] px-[16px] py-[8px] text-[13px] font-semibold cursor-pointer hover:bg-[#63794E] transition-colors disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>

      {error && (
        <div className="p-4 mt-4 rounded-[12px] bg-[#FEF2F2] border border-[#FECACA] text-sm font-medium text-[#991B1B] flex items-center gap-3">
          <span>⚠️</span> {error}
        </div>
      )}
      {success && (
        <div className="p-4 mt-4 rounded-[12px] bg-[#EDF0E4] border border-[#CBD7B5] text-sm font-medium text-[#546B41] flex items-center gap-3">
          <span>✓</span> {success}
        </div>
      )}

      {/* ── Format ─────────────────────────────────────────── */}
      <fieldset className="mt-[22px]">
        <legend className="text-[16px] font-semibold text-[#2F3A22]">Format</legend>
        <div className="text-[13px] text-[#8A9270] mt-[4px] leading-[1.5]">
          The paper your labels print on. Each template is drawn for one size, so the choices below change with it.
        </div>
        <div className="flex flex-wrap gap-[10px] mt-[12px]">
          {PAPERS.map((p) => {
            const active = paper === p.value;
            return (
              <label
                key={p.value}
                className={`flex items-start gap-[10px] px-[14px] py-[10px] rounded-[10px] border cursor-pointer transition-colors ${
                  active ? "border-[#546B41] bg-[#EDF0E4]" : "border-[#E2D4B8] bg-white hover:border-[#CBD7B5]"
                }`}
              >
                <input
                  type="radio"
                  name="label-format"
                  checked={active}
                  onChange={() => choosePaper(p.value)}
                  className="mt-[3px] accent-[#546B41]"
                />
                <span>
                  <span className={`block text-[14px] font-semibold ${active ? "text-[#546B41]" : "text-[#2F3A22]"}`}>
                    {p.label}
                  </span>
                  <span className="block text-[12px] text-[#8A9270] mt-[2px]">{p.hint}</span>
                </span>
              </label>
            );
          })}
        </div>

        {paper === "A4" && (
          <div className="flex items-center gap-[16px] mt-[12px] ml-[2px]">
            <span className="text-[13px] font-semibold text-[#6B7556]">Labels per sheet</span>
            {[2, 4].map((n) => (
              <label key={n} className="flex items-center gap-[7px] cursor-pointer text-[13px] text-[#2F3A22]">
                <input
                  type="radio"
                  name="a4-per-sheet"
                  checked={(Number(settings?.a4_per_sheet) === 4 ? 4 : 2) === n}
                  onChange={() => set({ a4_per_sheet: n })}
                  className="accent-[#546B41]"
                />
                {n} per sheet
              </label>
            ))}
          </div>
        )}
      </fieldset>

      {/* ── Template ───────────────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-[auto_1fr] gap-[26px] mt-[26px]">
        <fieldset>
          <legend className="text-[16px] font-semibold text-[#2F3A22]">Choose a template</legend>
          <div className="text-[13px] text-[#8A9270] mt-[4px] mb-[14px] leading-[1.5]">
            {forPaper.length} design{forPaper.length === 1 ? "" : "s"} for {canvas.label}. Every label you print uses the
            one selected here.
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-[16px]">
            {forPaper.map((t) => {
              const active = t.id === templateId;
              return (
                <label key={t.id} className="cursor-pointer group flex flex-col">
                  <div
                    className={`rounded-[8px] overflow-hidden bg-white border-2 transition-all ${
                      active
                        ? "border-[#546B41] shadow-md ring-2 ring-[#546B41]/20"
                        : "border-[#E2D4B8] group-hover:border-[#CBD7B5]"
                    }`}
                    style={{ width: 150, height: canvas.h * thumbScale }}
                  >
                    <div
                      className="origin-top-left pointer-events-none"
                      style={{ transform: `scale(${thumbScale})`, width: canvas.w, height: canvas.h }}
                    >
                      <LabelPreview
                        templateId={t.id}
                        senderName={senderName}
                        returnAddress={returnAddress}
                        opts={opts}
                      />
                    </div>
                  </div>
                  <div className="flex items-start gap-[8px] mt-[9px]">
                    <input
                      type="radio"
                      name="label-template"
                      checked={active}
                      onChange={() => set({ template_id: t.id })}
                      className="mt-[2px] accent-[#546B41] shrink-0"
                    />
                    <span className="min-w-0">
                      <span
                        className={`block text-[12.5px] font-semibold ${active ? "text-[#546B41]" : "text-[#2F3A22]"}`}
                      >
                        {t.id}. {t.name}
                      </span>
                      <span className="block text-[11.5px] text-[#8A9270] leading-[1.4] mt-[2px]">{t.desc}</span>
                      {t.colour && (
                        <span className="inline-block mt-[4px] text-[10.5px] font-semibold text-[#B4623F]">
                          Needs a colour printer
                        </span>
                      )}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* ── Live preview ─────────────────────────────────── */}
        <div>
          <div className="text-[16px] font-semibold text-[#2F3A22]">
            Preview · {selected ? `${selected.id}. ${selected.name}` : "—"}
          </div>
          <div className="text-[13px] text-[#8A9270] mt-[4px] leading-[1.5]">
            Sample shipment. Your real orders print with their own values.
          </div>
          <div className="mt-[14px] bg-[#FFF8EC] border border-[#E2D4B8] rounded-[12px] p-[20px] flex justify-center overflow-auto">
            <div
              className="shadow-[0_6px_24px_rgba(0,0,0,0.25)] shrink-0 origin-top"
              style={{ width: canvas.w * liveScale, height: canvas.h * liveScale }}
            >
              <div
                className="origin-top-left"
                style={{ transform: `scale(${liveScale})`, width: canvas.w, height: canvas.h }}
              >
                <LabelPreview
                  templateId={templateId}
                  senderName={senderName}
                  returnAddress={returnAddress}
                  opts={opts}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Switches ───────────────────────────────────────── */}
      <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[24px] mt-[26px]">
        <div className="text-[16px] font-semibold text-[#2F3A22]">Details to show on label</div>
        <div className="text-[13px] text-[#8A9270] mt-[5px] leading-[1.5]">
          Each of these changes the preview above and the printed label.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-[22px] mt-[18px]">
          {SWITCHES.map((s) => {
            const stored = settings?.[s.column];
            const checked = s.invert ? stored === true : stored !== false;
            return (
              <label key={s.key} className="flex gap-[12px] cursor-pointer group">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => set({ [s.column]: s.invert ? e.target.checked : e.target.checked })}
                  className="mt-[3px] w-[17px] h-[17px] shrink-0 accent-[#546B41] cursor-pointer"
                />
                <span>
                  <span
                    className={`block text-[14px] font-semibold transition-colors ${
                      checked ? "text-[#2F3A22]" : "text-[#8A9270]"
                    }`}
                  >
                    {s.label}
                  </span>
                  <span className="block text-[12.5px] text-[#8A9270] mt-[4px] leading-[1.5]">{s.hint}</span>
                </span>
              </label>
            );
          })}
        </div>

        {/* ── Brand and address ──────────────────────────── */}
        <div className="mt-[24px] pt-[24px] border-t border-[#E2D4B8]">
          <div className="text-[16px] font-semibold text-[#2F3A22]">Brand &amp; Address Details</div>
          <div className="text-[13px] text-[#8A9270] mt-[5px] leading-[1.5]">
            What prints as the sender. Both update the preview as you type.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[22px] mt-[14px]">
            <div>
              <label className="block text-[13px] font-semibold text-[#6B7556] mb-[6px] uppercase tracking-wide">
                Brand Name
              </label>
              <input
                maxLength={100}
                value={String(settings?.brand_name ?? "")}
                onChange={(e) => set({ brand_name: e.target.value })}
                placeholder="Little Acre Goods"
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] text-[#2F3A22] outline-none focus:border-[#546B41] transition-colors"
              />
              <div className="text-[11.5px] text-[#8A9270] mt-[5px]">
                {settings?.show_brand_name === false
                  ? "Not printed — “Use custom brand name” is off, so your registered business name is used."
                  : "Printed in place of your registered business name."}
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-[#6B7556] mb-[6px] uppercase tracking-wide">
                Return Address
              </label>
              <input
                maxLength={500}
                value={String(settings?.return_address ?? "")}
                onChange={(e) => set({ return_address: e.target.value })}
                placeholder="Plot 22, Sarjapur Industrial Estate, Bengaluru 560099"
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] text-[#2F3A22] outline-none focus:border-[#546B41] transition-colors"
              />
              <div className="text-[11.5px] text-[#8A9270] mt-[5px]">
                {settings?.show_return_addr === false
                  ? "Not printed — “Display Shipper Address” is off."
                  : "Left blank, the pickup warehouse address is used."}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
