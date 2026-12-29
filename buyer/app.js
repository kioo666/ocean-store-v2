/* ============================================================
   Ocean Store — /buyer (halaman publik, terpisah total dari admin)
   Tidak ada satu pun rute, tombol, atau data yang mengarah ke admin
   di file ini. Semua validasi & pengurangan kuota terjadi di backend
   (fungsi verify_token / redeem_access, lihat schema.sql) — halaman
   ini hanya menampilkan apa yang backend kembalikan.
   Kode token TIDAK pernah disimpan di localStorage/sessionStorage;
   satu-satunya salinan ada di memori tab ini selama dibuka, atau
   di parameter ?token= pada link yang dibagikan admin.
   ============================================================ */
(() => {
  "use strict";
  const U = window.OceanUI;
  const { $, el, toast, fmtClock } = U;

  const CFG = window.OCEAN_CONFIG || {};
  if (!CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes("YOUR-PROJECT")) {
    document.addEventListener("DOMContentLoaded", () => {
      document.body.innerHTML = '<div style="max-width:520px;margin:60px auto;font-family:sans-serif;padding:24px;line-height:1.6"><h2>Belum dikonfigurasi</h2><p>Isi <code>/shared/config.js</code> dengan Project URL dan anon key Supabase, lalu muat ulang.</p></div>';
    });
    return;
  }
  if (!window.supabase) {
    document.addEventListener("DOMContentLoaded", () => {
      toast("Gagal memuat skrip server. Periksa koneksi internet kamu dan muat ulang halaman.", "bad");
    });
    return;
  }
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);

  const state = { currentCode: null, cooldownUntil: 0 };

  const STATUS_META = {
    active: { title: "Token Valid", color: "ok", sub: "Token aktif. Klik Redeem Access untuk melihat info akses." },
    success: { title: "Akses Diberikan", color: "ok", sub: "Ikuti instruksi di bawah untuk mengakses layanan." },
    invalid: { title: "Token Tidak Valid", color: "bad", sub: "Periksa kembali kode token yang kamu masukkan." },
    expired: { title: "Token Kedaluwarsa", color: "bad", sub: "Token ini sudah lewat masa berlakunya. Minta token baru ke admin." },
    exhausted: { title: "Kuota Penukaran Habis", color: "warn", sub: "Token ini sudah mencapai batas maksimal penukaran." },
    revoked: { title: "Token Dicabut", color: "bad", sub: "Token ini sudah dicabut oleh admin." },
    rate_limited: { title: "Terlalu Banyak Percobaan", color: "warn", sub: "Tunggu sebentar sebelum mencoba lagi." },
  };

  async function loadCategoryBadges() {
    const host = $("#categoryBadges") || document.body;
    try {
      const { data, error } = await sb.from("categories").select("name").order("name", { ascending: true });
      if (error || !data || !data.length) {
        host.innerHTML = "DEBUG " + JSON.stringify({ error, data }).slice(0, 1000);
        return;
      }
      host.innerHTML = "";
      data.forEach((c) => {
        host.appendChild(el("span", { class: "category-badge" }, [el("span", { class: "dot-ic" }), c.name]));
      });
    } catch (e) {
      host.innerHTML = "DEBUG EXCEPTION " + ((e && (e.stack || e.message)) || String(e));
    }
  }

  function renderResult(row) {
    const host = $("#buyerResult");
    host.innerHTML = "";
    const meta = STATUS_META[row.status] || STATUS_META.invalid;
    const card = el("div", { class: "card result-card" });
    card.appendChild(U.statusIcon(meta.color));
    card.appendChild(el("h2", { class: "result-title" }, meta.title));
    card.appendChild(el("p", { class: "result-sub" }, meta.sub));

    if (row.max_redemptions != null) {
      const used = row.redemptions_used || 0;
      const max = row.max_redemptions || 3;
      const chances = el("div", { class: "chances" });
      for (let i = 0; i < max; i++) chances.appendChild(el("span", { class: "chance-dot" + (i < used ? " used" : "") }));
      card.appendChild(el("p", { class: "result-sub", style: "margin-top:4px" }, `Sisa kesempatan: ${Math.max(max - used, 0)} dari ${max}`));
      card.appendChild(chances);
    }
    if (row.category_name || row.account_label) {
      card.appendChild(el("p", { class: "result-sub" }, [
        el("strong", { style: "color:var(--ink)" }, `${row.category_name || ""}${row.account_label ? " · " + row.account_label : ""}`),
      ]));
    }
    if (row.expires_at) card.appendChild(U.countdownRing(row.expires_at, row.status !== "active" && row.status !== "success"));

    if (row.status === "active") {
      const redeemBtn = el("button", { class: "btn block success", id: "btnRedeem" }, "Redeem Access");
      redeemBtn.addEventListener("click", onRedeem);
      card.appendChild(redeemBtn);
    }

    if (row.status === "success") {
      const box = el("div", { class: "access-box", id: "accessInfoBox" }, row.access_instruction || "Akses diberikan melalui undangan resmi atau mekanisme autentikasi layanan yang didukung. Hubungi admin jika belum menerima undangan.");
      card.appendChild(box);
      const copyBtn = el("button", { class: "btn secondary block", style: "margin-top:10px" }, "Salin Info Akses");
      copyBtn.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(box.textContent); toast("Info akses disalin.", "ok"); }
        catch { toast("Tidak bisa menyalin otomatis, salin manual ya.", "bad"); }
      });
      card.appendChild(copyBtn);
    }

    host.appendChild(card);
  }

  async function onVerify() {
    const input = $("#tokenInput");
    const btn = $("#btnVerify");
    let code = (input.value || "").trim().toUpperCase();
    if (!code) { toast("Masukkan kode token dulu.", "bad"); return; }
    if (!code.startsWith("OCN-")) code = "OCN-" + code;
    if (Date.now() < state.cooldownUntil) { toast("Tunggu sebentar ya.", "bad"); return; }

    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
    try {
      const { data, error } = await sb.rpc("verify_token", { p_code: code });
      if (error) { toast("Gagal menghubungi server, coba lagi.", "bad"); return; }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) { toast("Gagal memproses token.", "bad"); return; }
      if (row.status === "rate_limited") state.cooldownUntil = Date.now() + 15000;
      if (row.status === "invalid" || row.status === "expired" || row.status === "revoked") toast(STATUS_META[row.status].title, "bad");
      state.currentCode = code;
      renderResult(row);
    } finally {
      btn.disabled = false; btn.textContent = "Verify Token";
    }
  }

  async function onRedeem() {
    if (!state.currentCode) return;
    const btn = $("#btnRedeem");
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'; }
    try {
      const { data, error } = await sb.rpc("redeem_access", { p_code: state.currentCode });
      if (error) { toast("Gagal menghubungi server, coba lagi.", "bad"); return; }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) { toast("Gagal memproses redeem.", "bad"); return; }
      if (row.status === "success") toast("Akses berhasil dibuka!", "ok");
      else toast((STATUS_META[row.status] || STATUS_META.invalid).title, "bad");
      renderResult(row);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Redeem Access"; }
    }
  }

  function boot() {
    U.paintOrnaments();
    $("#logoHost").appendChild(U.logoMark());
    loadCategoryBadges();
    U.startCountdownTicker();

    const input = $("#tokenInput");
    input.addEventListener("input", () => { input.value = input.value.toUpperCase(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") onVerify(); });
    $("#btnVerify").addEventListener("click", onVerify);

    // one-click buyer link: https://yourdomain/buyer/?token=OCN-XXXX
    const params = new URLSearchParams(location.search);
    const fromLink = params.get("token");
    if (fromLink) {
      input.value = fromLink.toUpperCase();
      onVerify();
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
