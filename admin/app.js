/* ============================================================
   Ocean Store — /admin (dashboard terpisah total dari /buyer)
   Semua operasi sensitif (generate token, lihat riwayat, kelola
   akun) berjalan lewat Supabase dengan sesi auth asli (email+
   password) dan ditegakkan oleh Row Level Security + fungsi
   SECURITY DEFINER di schema.sql — bukan sekadar disembunyikan di UI.
   ============================================================ */
(() => {
  "use strict";
  const U = window.OceanUI;
  const { $, $$, el, toast, fmtDateTime, fmtRelative } = U;

  const CFG = window.OCEAN_CONFIG || {};
  if (!CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes("YOUR-PROJECT")) {
    document.addEventListener("DOMContentLoaded", () => {
      document.body.innerHTML = '<div style="max-width:520px;margin:60px auto;font-family:sans-serif;padding:24px;line-height:1.6"><h2>Belum dikonfigurasi</h2><p>Isi <code>/shared/config.js</code> dengan Project URL dan anon key Supabase, lalu muat ulang.</p></div>';
    });
    return;
  }
  if (!window.supabase) {
    document.addEventListener("DOMContentLoaded", () => {
      toast("Gagal memuat skrip server. Periksa koneksi internet dan muat ulang halaman.", "bad");
    });
    return;
  }
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);

  const ROUTES = ["overview", "akun", "token", "aktivitas"];
  const state = {
    session: null,
    categories: new Map(),
    accounts: new Map(),
    tokens: new Map(),
    activity: [],
    realtimeChannel: null,
    currentRoute: "overview",
    editingAccountId: null,
    tokenFilter: "all",
    accountSearch: "",
    accountCategoryFilter: "",
  };

  /* ---------------- boot / auth ---------------- */
  async function boot() {
    U.paintOrnaments();
    const { data } = await sb.auth.getSession();
    state.session = data.session || null;
    sb.auth.onAuthStateChange((_e, session) => {
      state.session = session;
      renderShell();
    });
    window.addEventListener("hashchange", route);
    renderShell();
  }

  function renderShell() {
    if (!state.session) {
      $("#adminShell").style.display = "none";
      renderLoginGate();
      return;
    }
    $("#loginShell").innerHTML = "";
    $("#adminShell").style.display = "flex";
    if (!$("#logoHost svg")) $("#logoHost").appendChild(U.logoMark());
    wireNav();
    ensureRealtime();
    route();
  }

  function renderLoginGate() {
    const host = $("#loginShell");
    host.innerHTML = "";
    const card = el("div", { class: "card login-wrap" });
    card.appendChild(U.lockIcon());
    card.appendChild(el("h2", { class: "result-title" }, "Masuk Admin"));
    card.appendChild(el("p", { class: "result-sub" }, "Masuk dengan akun admin Ocean Store untuk mengelola layanan dan token."));
    const f1 = el("div", { class: "field" }, [el("label", { for: "adminEmail" }, "Email"), el("input", { type: "text", id: "adminEmail", autocomplete: "username" })]);
    const f2 = el("div", { class: "field" }, [el("label", { for: "adminPassword" }, "Kata sandi"), el("input", { type: "password", id: "adminPassword", autocomplete: "current-password" })]);
    const err = el("p", { class: "result-sub", style: "color:#D97070;display:none" });
    const btn = el("button", { class: "btn block" }, "Masuk");

    async function tryLogin() {
      const email = $("#adminEmail").value.trim();
      const password = $("#adminPassword").value;
      if (!email || !password) { err.textContent = "Isi email dan kata sandi."; err.style.display = "block"; return; }
      btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        err.textContent = "Email atau kata sandi salah.";
        err.style.display = "block";
        btn.disabled = false; btn.textContent = "Masuk";
        return;
      }
      state.session = data.session;
      toast("Berhasil masuk.", "ok");
      renderShell();
    }
    btn.addEventListener("click", tryLogin);
    f2.querySelector("input").addEventListener("keydown", (e) => { if (e.key === "Enter") tryLogin(); });
    card.appendChild(f1); card.appendChild(f2); card.appendChild(err); card.appendChild(btn);
    card.appendChild(el("p", { class: "result-sub", style: "margin-top:14px;font-size:12px" }, "Akun admin dibuat lewat Supabase Dashboard → Authentication → Add user."));
    host.appendChild(card);
  }

  function wireNav() {
    $("#logoutLink").onclick = async (e) => {
      e.preventDefault();
      await sb.auth.signOut();
      location.hash = "#overview";
    };
  }

  /* ---------------- router ---------------- */
  async function route() {
    const r = (location.hash || "#overview").slice(1);
    const target = ROUTES.includes(r) ? r : "overview";
    state.currentRoute = target;
    $$(".sidebar-link[data-route]").forEach((a) => a.classList.toggle("active", a.dataset.route === target));
    $$(".view").forEach((v) => v.classList.remove("visible"));
    $("#view-" + target).classList.add("visible");
    await Promise.all([loadCategories(), loadAccounts(), loadTokens(), loadActivity()]);
    renderRoute(target);
  }
  function renderRoute(r) {
    if (r === "overview") renderOverview();
    else if (r === "akun") renderAkun();
    else if (r === "token") renderToken();
    else if (r === "aktivitas") renderAktivitas();
  }

  /* ---------------- data ---------------- */
  async function loadCategories() {
    const { data, error } = await sb.from("categories").select("*").order("name", { ascending: true });
    if (error) { toast("Gagal memuat kategori.", "bad"); return; }
    state.categories.clear();
    (data || []).forEach((c) => state.categories.set(c.id, c));
  }
  async function loadAccounts() {
    const { data, error } = await sb.from("accounts").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) { toast("Gagal memuat akun.", "bad"); return; }
    state.accounts.clear();
    (data || []).forEach((a) => state.accounts.set(a.id, a));
  }
  async function loadTokens() {
    const { data, error } = await sb.from("tokens").select("*").order("created_at", { ascending: false }).limit(400);
    if (error) { toast("Gagal memuat token.", "bad"); return; }
    state.tokens.clear();
    (data || []).forEach((t) => state.tokens.set(t.id, t));
  }
  async function loadActivity() {
    const { data, error } = await sb.from("activity").select("*").order("at", { ascending: false }).limit(250);
    if (error) { toast("Gagal memuat aktivitas.", "bad"); return; }
    state.activity = data || [];
  }
  function ensureRealtime() {
    if (state.realtimeChannel) return;
    state.realtimeChannel = sb.channel("admin-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "categories" }, async () => { await loadCategories(); renderRoute(state.currentRoute); })
      .on("postgres_changes", { event: "*", schema: "public", table: "accounts" }, async () => { await loadAccounts(); renderRoute(state.currentRoute); })
      .on("postgres_changes", { event: "*", schema: "public", table: "tokens" }, async () => { await loadTokens(); renderRoute(state.currentRoute); })
      .on("postgres_changes", { event: "*", schema: "public", table: "activity" }, async () => { await loadActivity(); renderRoute(state.currentRoute); })
      .subscribe();
  }

  function tokenStatus(t) {
    if (t.revoked) return "revoked";
    if (!t.activated_at) return "belum_digunakan";
    if (Date.now() > new Date(t.expires_at).getTime()) return "expired";
    if ((t.redemptions_used || 0) >= (t.max_redemptions || 3)) return "exhausted";
    return "active";
  }
  const STATUS_BADGE = {
    active: { cls: "ok", label: "Aktif" },
    belum_digunakan: { cls: "neutral", label: "Belum Digunakan" },
    expired: { cls: "bad", label: "Kedaluwarsa" },
    exhausted: { cls: "warn", label: "Kuota Habis" },
    revoked: { cls: "bad", label: "Dicabut" },
  };

  /* ================================================================
     OVERVIEW
     ================================================================ */
  function renderOverview() {
    const host = $("#view-overview");
    host.innerHTML = "";
    host.appendChild(pageHeader("Ringkasan"));
    const tokensArr = Array.from(state.tokens.values());
    const byStatus = { active: 0, belum_digunakan: 0, expired: 0, exhausted: 0, revoked: 0 };
    tokensArr.forEach((t) => byStatus[tokenStatus(t)]++);
    const today = new Date().toDateString();
    const redeemedToday = state.activity.filter((a) => a.action === "redeem_success" && new Date(a.at).toDateString() === today).length;

    const card = el("div", { class: "card" });
    card.appendChild(el("h2", { class: "section-title", style: "font-size:18px" }, "Statistik Akun &amp; Token"));
    card.appendChild(el("div", { class: "tiles" }, [
      statTile(state.accounts.size, "Total Akun"),
      statTile(state.categories.size, "Kategori Layanan"),
      statTile(tokensArr.length, "Total Token"),
      statTile(byStatus.active, "Token Aktif"),
      statTile(byStatus.belum_digunakan, "Belum Digunakan"),
      statTile(redeemedToday, "Redeem Hari Ini"),
    ]));
    host.appendChild(card);

    const recentCard = el("div", { class: "card" });
    recentCard.appendChild(el("h2", { class: "section-title", style: "font-size:18px" }, "Aktivitas Terbaru"));
    const list = el("div", { class: "list" });
    const recent = state.activity.slice(0, 8);
    if (!recent.length) list.appendChild(U.emptyState("Belum ada aktivitas buyer."));
    else recent.forEach((a) => list.appendChild(activityRow(a)));
    recentCard.appendChild(list);
    host.appendChild(recentCard);
  }
  function statTile(num, label) { return el("div", { class: "tile" }, [el("div", { class: "num" }, String(num)), el("div", { class: "lbl" }, label)]); }
  function pageHeader(title) { return el("div", { class: "admin-topbar" }, [el("h1", {}, title)]); }

  /* ================================================================
     AKUN (kategori + akun)
     ================================================================ */
  function renderAkun() {
    const host = $("#view-akun");
    host.innerHTML = "";
    host.appendChild(pageHeader("Kategori & Akun"));

    // ---- kategori ----
    const catCard = el("div", { class: "card" });
    catCard.appendChild(el("h2", { class: "section-title", style: "font-size:17px" }, "Kategori Layanan"));
    catCard.appendChild(el("p", { class: "section-sub" }, "Tambah kategori baru kapan saja tanpa perlu mengubah kode."));
    const catRow = el("div", { class: "field-row" });
    const catInput = el("input", { type: "text", id: "newCategoryName", placeholder: "Nama kategori, contoh: Spotify" });
    const catBtn = el("button", { class: "btn" }, "Tambah Kategori");
    catBtn.addEventListener("click", async () => {
      const name = catInput.value.trim();
      if (!name) { toast("Nama kategori wajib diisi.", "bad"); return; }
      catBtn.disabled = true;
      const { error } = await sb.from("categories").insert({ name });
      catBtn.disabled = false;
      if (error) { toast(error.message.includes("duplicate") ? "Kategori itu sudah ada." : "Gagal menambah kategori.", "bad"); return; }
      catInput.value = "";
      toast("Kategori ditambahkan.", "ok");
      await loadCategories(); renderAkun();
    });
    catRow.appendChild(el("div", { class: "field" }, [el("label", { for: "newCategoryName" }, "Kategori baru"), catInput]));
    catCard.appendChild(catRow);
    catCard.appendChild(catBtn);
    const catList = el("div", { class: "list", style: "margin-top:14px" });
    Array.from(state.categories.values()).forEach((c) => {
      const count = Array.from(state.accounts.values()).filter((a) => a.category_id === c.id).length;
      const row = el("div", { class: "row" });
      row.appendChild(el("div", { class: "main" }, [el("div", { class: "title" }, c.name), el("div", { class: "meta" }, `${count} akun`)]));
      const delBtn = el("button", { class: "btn danger small" }, "Hapus");
      delBtn.addEventListener("click", async () => {
        if (!confirm(`Hapus kategori "${c.name}"? Akun di bawahnya tidak ikut terhapus tapi jadi tanpa kategori.`)) return;
        const { error } = await sb.from("categories").delete().eq("id", c.id);
        if (error) toast("Gagal menghapus kategori.", "bad"); else { toast("Kategori dihapus.", "ok"); await loadCategories(); renderAkun(); }
      });
      row.appendChild(delBtn);
      catList.appendChild(row);
    });
    catCard.appendChild(catList);
    host.appendChild(catCard);

    // ---- form akun ----
    const formCard = el("div", { class: "card" });
    formCard.appendChild(el("h2", { class: "section-title", style: "font-size:17px" }, state.editingAccountId ? "Edit Akun" : "Tambah Akun"));
    const categories = Array.from(state.categories.values());
    if (!categories.length) {
      formCard.appendChild(U.emptyState("Tambahkan kategori dulu di atas sebelum membuat akun."));
    } else {
      const catSel = el("select", { id: "accCategory" }, categories.map((c) => el("option", { value: c.id }, c.name)));
      const labelInput = el("input", { type: "text", id: "accLabel", placeholder: "Contoh: Keluarga A - Slot 1" });
      const accessInput = el("textarea", { id: "accAccess", placeholder: "Instruksi akses untuk buyer: tautan undangan resmi / langkah login yang didukung layanan" });

      if (state.editingAccountId) {
        const a = state.accounts.get(state.editingAccountId);
        if (a) setTimeout(() => { catSel.value = a.category_id || ""; labelInput.value = a.label || ""; accessInput.value = a.access_instruction || ""; }, 0);
      }

      formCard.appendChild(el("div", { class: "field-row" }, [
        el("div", { class: "field" }, [el("label", { for: "accCategory" }, "Kategori"), catSel]),
        el("div", { class: "field" }, [el("label", { for: "accLabel" }, "Label akun"), labelInput]),
      ]));
      formCard.appendChild(el("div", { class: "field" }, [el("label", { for: "accAccess" }, "Instruksi akses untuk buyer"), accessInput]));

      const btnRow = el("div", { class: "field-row" });
      const saveBtn = el("button", { class: "btn" }, state.editingAccountId ? "Simpan Perubahan" : "Tambah Akun");
      saveBtn.addEventListener("click", async () => {
        const category_id = catSel.value;
        const label = labelInput.value.trim();
        const access_instruction = accessInput.value.trim();
        if (!label) { toast("Label akun wajib diisi.", "bad"); return; }
        saveBtn.disabled = true;
        try {
          if (state.editingAccountId) {
            const { error } = await sb.from("accounts").update({ category_id, label, access_instruction }).eq("id", state.editingAccountId);
            if (error) throw error;
            toast("Akun diperbarui.", "ok");
          } else {
            const { error } = await sb.from("accounts").insert({ category_id, label, access_instruction, active: true });
            if (error) throw error;
            toast("Akun ditambahkan.", "ok");
          }
          state.editingAccountId = null;
          await loadAccounts(); renderAkun();
        } catch (e) { toast("Gagal menyimpan akun.", "bad"); }
        finally { saveBtn.disabled = false; }
      });
      btnRow.appendChild(saveBtn);
      if (state.editingAccountId) {
        const cancel = el("button", { class: "btn secondary" }, "Batal");
        cancel.addEventListener("click", () => { state.editingAccountId = null; renderAkun(); });
        btnRow.appendChild(cancel);
      }
      formCard.appendChild(btnRow);
    }
    host.appendChild(formCard);

    // ---- daftar akun: cari + filter kategori + dikelompokkan ----
    const listCard = el("div", { class: "card" });
    listCard.appendChild(el("h2", { class: "section-title", style: "font-size:17px" }, "Daftar Akun"));
    const toolRow = el("div", { class: "field-row" });
    const searchInput = el("input", { type: "text", placeholder: "Cari label akun...", value: state.accountSearch });
    searchInput.addEventListener("input", () => { state.accountSearch = searchInput.value; renderAccountList(); });
    const catFilter = el("select", {}, [el("option", { value: "" }, "Semua kategori"), ...categories.map((c) => el("option", { value: c.id }, c.name))]);
    catFilter.value = state.accountCategoryFilter;
    catFilter.addEventListener("change", () => { state.accountCategoryFilter = catFilter.value; renderAccountList(); });
    toolRow.appendChild(el("div", { class: "field" }, [el("label", {}, "Cari akun"), searchInput]));
    toolRow.appendChild(el("div", { class: "field" }, [el("label", {}, "Filter kategori"), catFilter]));
    listCard.appendChild(toolRow);
    listCard.appendChild(el("div", { id: "accountListHost" }));
    host.appendChild(listCard);
    renderAccountList();
  }

  function renderAccountList() {
    const host = $("#accountListHost");
    if (!host) return;
    host.innerHTML = "";
    const q = state.accountSearch.trim().toLowerCase();
    const catF = state.accountCategoryFilter;
    const byCategory = new Map();
    Array.from(state.accounts.values()).forEach((a) => {
      if (catF && a.category_id !== catF) return;
      if (q && !(a.label || "").toLowerCase().includes(q)) return;
      const key = a.category_id || "__none__";
      if (!byCategory.has(key)) byCategory.set(key, []);
      byCategory.get(key).push(a);
    });
    if (!byCategory.size) { host.appendChild(U.emptyState("Tidak ada akun yang cocok.")); return; }
    byCategory.forEach((accs, catId) => {
      const cat = state.categories.get(catId);
      host.appendChild(el("p", { style: "font-weight:700;font-size:13px;color:var(--ink-soft);margin:14px 0 8px" }, cat ? cat.name : "Tanpa kategori"));
      const list = el("div", { class: "list" });
      accs.forEach((a) => {
        const row = el("div", { class: "row" });
        row.appendChild(el("div", { class: "main" }, [el("div", { class: "title" }, a.label), el("div", { class: "meta" }, a.access_instruction ? a.access_instruction.slice(0, 60) + (a.access_instruction.length > 60 ? "…" : "") : "Belum ada instruksi akses")]));
        row.appendChild(el("span", { class: "badge " + (a.active ? "ok" : "neutral") }, a.active ? "Aktif" : "Nonaktif"));
        const actions = el("div", { class: "actions" });
        const editBtn = el("button", { class: "btn secondary small" }, "Edit");
        editBtn.addEventListener("click", () => { state.editingAccountId = a.id; renderAkun(); });
        const toggleBtn = el("button", { class: "btn secondary small" }, a.active ? "Nonaktifkan" : "Aktifkan");
        toggleBtn.addEventListener("click", async () => { const { error } = await sb.from("accounts").update({ active: !a.active }).eq("id", a.id); if (error) toast("Gagal mengubah status.", "bad"); else { await loadAccounts(); renderAccountList(); } });
        const delBtn = el("button", { class: "btn danger small" }, "Hapus");
        delBtn.addEventListener("click", async () => {
          if (!confirm(`Hapus akun "${a.label}"? Token yang sudah dibuat dari akun ini tidak terpengaruh.`)) return;
          const { error } = await sb.from("accounts").delete().eq("id", a.id);
          if (error) toast("Gagal menghapus akun.", "bad"); else { toast("Akun dihapus.", "ok"); await loadAccounts(); renderAccountList(); }
        });
        actions.appendChild(editBtn); actions.appendChild(toggleBtn); actions.appendChild(delBtn);
        row.appendChild(actions);
        list.appendChild(row);
      });
      host.appendChild(list);
    });
  }

  /* ================================================================
     TOKEN
     ================================================================ */
  function renderToken() {
    const host = $("#view-token");
    host.innerHTML = "";
    host.appendChild(pageHeader("Token"));

    const genCard = el("div", { class: "card" });
    genCard.appendChild(el("h2", { class: "section-title", style: "font-size:17px" }, "Generate Token Baru"));
    genCard.appendChild(el("p", { class: "section-sub" }, "Berlaku 10 menit sejak pertama kali diverifikasi buyer, maksimal 3x redeem."));

    const activeAccounts = Array.from(state.accounts.values()).filter((a) => a.active);
    if (!activeAccounts.length) {
      genCard.appendChild(U.emptyState("Tambahkan akun aktif dulu di tab Kategori & Akun."));
    } else {
      const sel = el("select", { id: "tokenAccSelect" }, activeAccounts.map((a) => {
        const cat = state.categories.get(a.category_id);
        return el("option", { value: a.id }, `${cat ? cat.name : "-"} · ${a.label}`);
      }));
      genCard.appendChild(el("div", { class: "field" }, [el("label", { for: "tokenAccSelect" }, "Pilih layanan & akun"), sel]));
      const genBtn = el("button", { class: "btn" }, "Generate Token");
      genBtn.addEventListener("click", async () => {
        genBtn.disabled = true; genBtn.innerHTML = '<span class="spinner"></span>';
        try {
          const { data, error } = await sb.rpc("admin_generate_token", { p_account_id: sel.value });
          if (error) throw error;
          const row = Array.isArray(data) ? data[0] : data;
          toast("Token dibuat.", "ok");
          showGeneratedToken(row.code);
          await loadTokens();
          renderTokenList();
        } catch (e) { toast("Gagal membuat token.", "bad"); }
        finally { genBtn.disabled = false; genBtn.textContent = "Generate Token"; }
      });
      genCard.appendChild(genBtn);
      genCard.appendChild(el("div", { id: "generatedTokenBox" }));
    }
    host.appendChild(genCard);

    const listCard = el("div", { class: "card" });
    listCard.appendChild(el("h2", { class: "section-title", style: "font-size:17px" }, "Daftar Token"));
    const tabs = [["all", "Semua"], ["active", "Aktif"], ["belum_digunakan", "Belum Digunakan"], ["expired", "Kedaluwarsa"], ["exhausted", "Kuota Habis"], ["revoked", "Dicabut"]];
    const tabWrap = el("div", { class: "filter-tabs" });
    tabs.forEach(([key, label]) => {
      const t = el("span", { class: "filter-tab" + (state.tokenFilter === key ? " active" : "") }, label);
      t.addEventListener("click", () => { state.tokenFilter = key; renderToken(); });
      tabWrap.appendChild(t);
    });
    listCard.appendChild(tabWrap);
    listCard.appendChild(el("div", { id: "tokenListHost" }));
    host.appendChild(listCard);
    renderTokenList();
  }

  function renderTokenList() {
    const host = $("#tokenListHost");
    if (!host) return;
    host.innerHTML = "";
    let tokens = Array.from(state.tokens.values());
    if (state.tokenFilter !== "all") tokens = tokens.filter((t) => tokenStatus(t) === state.tokenFilter);
    if (!tokens.length) { host.appendChild(U.emptyState("Tidak ada token untuk filter ini.")); return; }
    const list = el("div", { class: "list" });
    tokens.forEach((t) => list.appendChild(tokenRow(t)));
    host.appendChild(list);
  }

  function showGeneratedToken(code) {
    const box = $("#generatedTokenBox");
    if (!box) return;
    const buyerLink = `${location.origin}/buyer/?token=${encodeURIComponent(code)}`;
    box.innerHTML = "";
    const wrap = el("div", { class: "reveal-box" });
    wrap.appendChild(el("div", { class: "warn-line" }, "⚠ Kode ini hanya ditampilkan sekali — salin sekarang."));
    const row1 = el("div", { class: "copy-row" });
    row1.appendChild(el("span", { class: "code-chip" }, code));
    const copyTokenBtn = el("button", { class: "btn secondary small" }, "Salin Token");
    copyTokenBtn.addEventListener("click", async () => { try { await navigator.clipboard.writeText(code); toast("Token disalin.", "ok"); } catch { toast("Gagal menyalin.", "bad"); } });
    row1.appendChild(copyTokenBtn);
    wrap.appendChild(row1);
    const row2 = el("div", { class: "copy-row" });
    row2.appendChild(el("span", { style: "font-size:12.5px;color:var(--ink-soft);word-break:break-all" }, buyerLink));
    const copyLinkBtn = el("button", { class: "btn secondary small" }, "Salin Link Buyer");
    copyLinkBtn.addEventListener("click", async () => { try { await navigator.clipboard.writeText(buyerLink); toast("Link buyer disalin.", "ok"); } catch { toast("Gagal menyalin.", "bad"); } });
    row2.appendChild(copyLinkBtn);
    wrap.appendChild(row2);
    box.appendChild(wrap);
  }

  function tokenRow(t) {
    const status = tokenStatus(t);
    const badge = STATUS_BADGE[status];
    const row = el("div", { class: "row" });
    row.appendChild(el("div", { class: "main" }, [
      el("div", { class: "title" }, [el("span", { class: "code-chip" }, "ref:" + t.token_hash.slice(0, 8)), " ", t.category_name, " · ", t.account_label]),
      el("div", { class: "meta" }, `${t.redemptions_used || 0}/${t.max_redemptions || 3} dipakai · dibuat ${fmtRelative(t.created_at)}${t.activated_at ? " · diaktifkan " + fmtRelative(t.activated_at) : ""}`),
    ]));
    if (status === "active") row.appendChild(el("span", { class: "badge neutral ttl-badge", "data-expires": t.expires_at }, "--:--"));
    row.appendChild(el("span", { class: `badge ${badge.cls}` }, badge.label));
    const actions = el("div", { class: "actions" });
    if (!t.revoked) {
      const revokeBtn = el("button", { class: "btn danger small" }, "Cabut");
      revokeBtn.addEventListener("click", async () => {
        if (!confirm("Cabut token ini? Buyer tidak akan bisa memakainya lagi.")) return;
        const { error } = await sb.rpc("admin_revoke_token", { p_token_id: t.id });
        if (error) toast("Gagal mencabut token.", "bad"); else { toast("Token dicabut.", "ok"); await loadTokens(); renderTokenList(); }
      });
      actions.appendChild(revokeBtn);
    }
    const delBtn = el("button", { class: "btn secondary small" }, "Hapus");
    delBtn.addEventListener("click", async () => {
      if (!confirm("Hapus token ini secara permanen?")) return;
      const { error } = await sb.rpc("admin_delete_token", { p_token_id: t.id });
      if (error) toast("Gagal menghapus token.", "bad"); else { toast("Token dihapus.", "ok"); await loadTokens(); renderTokenList(); }
    });
    actions.appendChild(delBtn);
    row.appendChild(actions);
    return row;
  }

  /* ================================================================
     AKTIVITAS
     ================================================================ */
  const ACTION_LABEL = {
    generated: { label: "Token dibuat", cls: "neutral" },
    activated: { label: "Token diaktifkan buyer", cls: "neutral" },
    redeem_success: { label: "Redeem berhasil", cls: "ok" },
    verify_fail_invalid: { label: "Verifikasi: token tidak valid", cls: "bad" },
    verify_fail_expired: { label: "Verifikasi: kedaluwarsa", cls: "bad" },
    verify_fail_exhausted: { label: "Verifikasi: kuota habis", cls: "warn" },
    verify_fail_revoked: { label: "Verifikasi: token dicabut", cls: "bad" },
    redeem_fail_invalid: { label: "Redeem: token tidak valid", cls: "bad" },
    redeem_fail_expired: { label: "Redeem: kedaluwarsa", cls: "bad" },
    redeem_fail_exhausted: { label: "Redeem: kuota habis", cls: "warn" },
    redeem_fail_revoked: { label: "Redeem: token dicabut", cls: "bad" },
    revoked_by_admin: { label: "Dicabut oleh admin", cls: "neutral" },
    deleted_by_admin: { label: "Dihapus oleh admin", cls: "neutral" },
  };
  function renderAktivitas() {
    const host = $("#view-aktivitas");
    host.innerHTML = "";
    host.appendChild(pageHeader("Aktivitas"));
    const card = el("div", { class: "card" });
    card.appendChild(el("p", { class: "section-sub" }, "250 aktivitas terbaru, termasuk percobaan gagal dan aksi admin."));
    const list = el("div", { class: "list" });
    if (!state.activity.length) list.appendChild(U.emptyState("Belum ada aktivitas."));
    else state.activity.forEach((a) => list.appendChild(activityRow(a)));
    card.appendChild(list);
    host.appendChild(card);
  }
  function activityRow(a) {
    const meta = ACTION_LABEL[a.action] || { label: a.action, cls: "neutral" };
    const row = el("div", { class: "row" });
    row.appendChild(el("div", { class: "main" }, [
      el("div", { class: "title" }, [el("span", { class: "code-chip" }, a.token_ref ? "ref:" + a.token_ref : "-"), " ", a.category_name || "", a.account_label ? " · " + a.account_label : ""]),
      el("div", { class: "meta" }, fmtDateTime(a.at)),
    ]));
    row.appendChild(el("span", { class: `badge ${meta.cls}` }, meta.label));
    return row;
  }

  document.addEventListener("DOMContentLoaded", () => {
    U.startCountdownTicker((badge) => { if (ROUTES.includes(state.currentRoute)) renderRoute(state.currentRoute); });
    boot();
  });
})();
