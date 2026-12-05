const categories = ["Fashion", "Electronics", "Home & Living", "Beauty", "Food & Groceries", "Sports"];

export default function HomePage() {
  return (
    <main>
      <header style={{ background: "#fff", borderBottom: "1px solid #e5e7eb" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20 }}>
          <a href="/" style={{ fontSize: 24, fontWeight: 800, color: "#14532d" }}>Digital Market</a>
          <nav style={{ display: "flex", gap: 20, alignItems: "center" }}>
            <a href="/trader/register">Become a Trader</a>
            <a href="/trader/login">Trader Login</a>
          </nav>
        </div>
      </header>
      <section style={{ background: "#14532d", color: "white", padding: "76px 24px" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto" }}>
          <p style={{ textTransform: "uppercase", letterSpacing: 2, fontSize: 13, fontWeight: 700 }}>One marketplace. Many independent businesses.</p>
          <h1 style={{ maxWidth: 760, fontSize: "clamp(38px, 6vw, 64px)", lineHeight: 1.05, margin: "18px 0" }}>Discover products from traders across the marketplace.</h1>
          <p style={{ maxWidth: 620, fontSize: 18, lineHeight: 1.7, color: "#dcfce7" }}>Explore products and shop as a guest. No customer account is required to browse or buy.</p>
          <form action="/products" style={{ display: "flex", maxWidth: 620, marginTop: 28, background: "white", borderRadius: 10, padding: 6 }}>
            <input name="q" aria-label="Search products" placeholder="What are you looking for?" style={{ flex: 1, minWidth: 0, border: 0, padding: 14, outline: 0, color: "#172033" }} />
            <button style={{ border: 0, borderRadius: 7, background: "#facc15", padding: "0 22px", fontWeight: 700, cursor: "pointer" }}>Search</button>
          </form>
        </div>
      </section>
      <section style={{ maxWidth: 1180, margin: "0 auto", padding: "48px 24px" }}>
        <h2 style={{ fontSize: 28 }}>Shop by category</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, marginTop: 22 }}>
          {categories.map((category) => <a key={category} href={"/products?category=" + encodeURIComponent(category)} style={{ background: "white", border: "1px solid #e5e7eb", borderRadius: 12, padding: 22, fontWeight: 700 }}>{category}</a>)}
        </div>
      </section>
      <section style={{ maxWidth: 1180, margin: "0 auto", padding: "0 24px 64px" }}>
        <div style={{ background: "white", border: "1px solid #e5e7eb", borderRadius: 14, padding: 28 }}>
          <h2 style={{ marginTop: 0 }}>Are you a trader?</h2>
          <p>Open your shop, list your products, and reach customers through Digital Market.</p>
          <p>New traders receive a three-month free grace period. Thereafter, the subscription is US$20 for each three-month period.</p>
          <a href="/trader/register" style={{ display: "inline-block", background: "#14532d", color: "white", padding: "12px 18px", borderRadius: 8, fontWeight: 700 }}>Register as a trader</a>
        </div>
      </section>
    </main>
  );
}
