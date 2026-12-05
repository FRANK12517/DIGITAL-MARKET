"use client";

import { useEffect, useState } from "react";

type Settings = {
  subscription_price_usd_cents: number;
  usd_to_ghs_rate: number | null;
  rate_updated_at: string | null;
  product_publish_fee_mode: "free" | "per_product";
  product_publish_fee_minor: number;
  product_publish_fee_currency: "GHS";
  require_product_moderation: boolean;
  updated_at: string;
};

export default function AdminSettingsForm() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [price, setPrice] = useState("20");
  const [rate, setRate] = useState("");
  const [feeMode, setFeeMode] = useState<"free" | "per_product">("free");
  const [fee, setFee] = useState("0");
  const [moderation, setModeration] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Could not load settings.");
        const value = body.settings as Settings;
        setSettings(value);
        setPrice((value.subscription_price_usd_cents / 100).toFixed(2));
        setRate(value.usd_to_ghs_rate?.toString() ?? "");
        setFeeMode(value.product_publish_fee_mode);
        setFee((value.product_publish_fee_minor / 100).toFixed(2));
        setModeration(value.require_product_moderation);
      })
      .catch(error => setMessage(error instanceof Error ? error.message : "Could not load settings."))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const subscriptionUsd = Number(price);
    const fx = Number(rate);
    const publishingFee = Number(fee);
    if (!Number.isFinite(subscriptionUsd) || subscriptionUsd <= 0 ||
        !Number.isFinite(fx) || fx <= 0 ||
        !Number.isFinite(publishingFee) || publishingFee < 0) {
      setMessage("Enter valid positive subscription and exchange values, and a non-negative publishing fee.");
      setSaving(false);
      return;
    }
    if (feeMode === "per_product" && publishingFee <= 0) {
      setMessage("The per-product publishing fee must be greater than zero.");
      setSaving(false);
      return;
    }

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          subscription_price_usd_cents: Math.round(subscriptionUsd * 100),
          usd_to_ghs_rate: fx,
          product_publish_fee_mode: feeMode,
          product_publish_fee_minor: feeMode === "free" ? 0 : Math.round(publishingFee * 100),
          product_publish_fee_currency: "GHS",
          require_product_moderation: moderation
        })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Settings could not be saved.");
      setSettings(body.settings as Settings);
      setMessage("Marketplace settings saved and recorded in the audit log.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p>Loading marketplace settings…</p>;

  return (
    <form onSubmit={save} style={{ display: "grid", gap: 20, maxWidth: 720 }}>
      <section style={card}>
        <h2 style={heading}>Trader subscription</h2>
        <label style={label}>Subscription price (USD per three-month period)
          <input style={input} type="number" min="0.01" step="0.01" value={price} onChange={e => setPrice(e.target.value)} required />
        </label>
        <label style={label}>USD to GHS exchange rate
          <input style={input} type="number" min="0.000001" step="0.000001" value={rate} onChange={e => setRate(e.target.value)} required />
        </label>
        <p style={hint}>New checkouts use the current rate. Existing payment records retain their original exchange-rate snapshot.</p>
        {settings?.rate_updated_at && <p style={hint}>Last rate update: {new Date(settings.rate_updated_at).toLocaleString()}</p>}
      </section>

      <section style={card}>
        <h2 style={heading}>Product publishing</h2>
        <label style={label}>Publishing fee model
          <select style={input} value={feeMode} onChange={e => setFeeMode(e.target.value as "free" | "per_product")}>
            <option value="free">Free publishing</option>
            <option value="per_product">Fee per product</option>
          </select>
        </label>
        <label style={label}>Publishing fee (GHS)
          <input style={input} type="number" min="0" step="0.01" value={fee} onChange={e => setFee(e.target.value)} disabled={feeMode === "free"} required />
        </label>
        <label style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 16 }}>
          <input type="checkbox" checked={moderation} onChange={e => setModeration(e.target.checked)} />
          Require Super Admin approval before products are published
        </label>
      </section>

      <button type="submit" disabled={saving} style={button}>{saving ? "Saving…" : "Save marketplace settings"}</button>
      {message && <p role="status" aria-live="polite">{message}</p>}
    </form>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 24 };
const heading: React.CSSProperties = { margin: "0 0 18px", fontSize: 20 };
const label: React.CSSProperties = { display: "grid", gap: 8, marginTop: 14, fontWeight: 600 };
const input: React.CSSProperties = { width: "100%", padding: 12, border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", color: "#172033" };
const hint: React.CSSProperties = { color: "#64748b", fontSize: 13, lineHeight: 1.5 };
const button: React.CSSProperties = { padding: "13px 18px", border: 0, borderRadius: 8, background: "#14532d", color: "white", fontWeight: 700, cursor: "pointer" };
