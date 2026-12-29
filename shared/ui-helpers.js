/* ============================================================
   Ocean Store — shared, purely presentational helpers.
   No Supabase calls and no admin/buyer-specific logic live here —
   just DOM/formatting utilities reused by /buyer/app.js and
   /admin/app.js so the two pages don't duplicate boilerplate while
   staying otherwise completely independent bundles.
   ============================================================ */
window.OceanUI = (() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) {
      if (c == null) continue;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  }

  function toast(msg, kind = "neutral") {
    const host = $("#toastHost");
    if (!host) return;
    const t = el("div", { class: "toast" }, msg);
    if (kind === "bad") t.style.background = "#B85C5C";
    if (kind === "ok") t.style.background = "#3FA887";
    host.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; t.style.transition = "opacity .3s"; }, 2400);
    setTimeout(() => t.remove(), 2800);
  }

  function nowISO() { return new Date().toISOString(); }

  function fmtClock(ms) {
    if (ms < 0) ms = 0;
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function fmtDateTime(iso) {
    try {
      return new Date(iso).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return "-"; }
  }

  function fmtRelative(iso) {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return "baru saja";
    if (m < 60) return `${m} menit lalu`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} jam lalu`;
    return `${Math.floor(h / 24)} hari lalu`;
  }

  function statusIcon(color) {
    const map = {
      ok: `<circle cx="32" cy="32" r="30" fill="#E4F6EF"/><path d="M20 33l8 8 16-18" stroke="#3FA887" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
      bad: `<circle cx="32" cy="32" r="30" fill="#FBE8E8"/><path d="M22 22l20 20M42 22L22 42" stroke="#D97070" stroke-width="4" fill="none" stroke-linecap="round"/>`,
      warn: `<circle cx="32" cy="32" r="30" fill="#FBF0DD"/><path d="M32 18v18" stroke="#D99A3D" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="44" r="2.5" fill="#D99A3D"/>`,
    };
    const wrap = document.createElement("div");
    wrap.className = "result-icon";
    wrap.innerHTML = `<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">${map[color] || map.ok}</svg>`;
    return wrap;
  }

  function lockIcon() {
    const wrap = document.createElement("div");
    wrap.className = "lock-icon";
    wrap.innerHTML = `<svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="10" y="22" width="28" height="20" rx="8" fill="#8FB8E8"/>
      <path d="M16 22V16a8 8 0 0 1 16 0v6" stroke="#4C7FB8" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="24" cy="31" r="3" fill="#fff"/>
    </svg>`;
    return wrap;
  }

  // Countdown ring sized for a 10-minute window; `totalSeconds` lets the
  // ticker compute the filled fraction correctly.
  function countdownRing(expiresAtISO, dimmed = false, totalSeconds = 600) {
    const wrap = el("div", { class: "countdown-ring-wrap" });
    const size = 104, stroke = 7, r = (size - stroke) / 2, c = 2 * Math.PI * r;
    wrap.innerHTML = `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ttl-ring" data-expires="${expiresAtISO}" data-total="${totalSeconds}">
        <circle cx="${size/2}" cy="${size/2}" r="${r}" stroke="rgba(143,184,232,.25)" stroke-width="${stroke}" fill="none"/>
        <circle class="ring-fg" cx="${size/2}" cy="${size/2}" r="${r}" stroke="${dimmed ? '#D99A3D' : '#6FA3DA'}" stroke-width="${stroke}" fill="none"
          stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="0" transform="rotate(-90 ${size/2} ${size/2})"/>
        <text x="${size/2}" y="${size/2+7}" text-anchor="middle" class="countdown-num ttl-text">--:--</text>
      </svg>`;
    return wrap;
  }

  function emptyState(msg) {
    const wrap = el("div", { class: "empty-state" });
    wrap.innerHTML = `<svg width="40" height="40" viewBox="0 0 40 40" fill="none"><path d="M6 28c4-10 8-14 14-14s10 4 14 14" stroke="#8FA4BC" stroke-width="2.5" fill="none" stroke-linecap="round"/><circle cx="20" cy="14" r="4" fill="#8FA4BC"/></svg>`;
    wrap.appendChild(el("p", {}, msg));
    return wrap;
  }

  // Ticks every .ttl-ring / .ttl-badge element on the page once a second.
  function startCountdownTicker(onZero) {
    setInterval(() => {
      $$(".ttl-ring").forEach((svg) => {
        const expires = svg.dataset.expires;
        if (!expires) return;
        const remain = new Date(expires).getTime() - Date.now();
        const text = svg.querySelector(".ttl-text");
        const fg = svg.querySelector(".ring-fg");
        if (text) text.textContent = remain > 0 ? fmtClock(remain) : "00:00";
        if (fg) {
          const total = (Number(svg.dataset.total) || 600) * 1000;
          const frac = Math.max(0, Math.min(1, remain / total));
          const c = Number(fg.getAttribute("stroke-dasharray"));
          fg.setAttribute("stroke-dashoffset", String(c * (1 - frac)));
        }
      });
      $$(".ttl-badge").forEach((b) => {
        const expires = b.dataset.expires;
        if (!expires) return;
        const remain = new Date(expires).getTime() - Date.now();
        b.textContent = remain > 0 ? fmtClock(remain) : "00:00";
        if (remain <= 0 && typeof onZero === "function") onZero(b);
      });
    }, 1000);
  }

  function paintOrnaments(hostSel = "#ornaments") {
    const host = $(hostSel);
    if (!host) return;
    const bubbles = [];
    for (let i = 0; i < 10; i++) {
      const size = 10 + Math.random() * 34;
      bubbles.push(`<circle cx="${Math.random()*100}%" cy="${Math.random()*100}%" r="${size}" fill="rgba(255,255,255,${(0.12+Math.random()*0.18).toFixed(2)})"/>`);
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "100%"); svg.setAttribute("height", "100%");
    svg.innerHTML = bubbles.join("");
    host.appendChild(svg);
    for (let i = 0; i < 5; i++) {
      const s = document.createElement("div");
      const size = 10 + Math.random() * 14;
      s.style.cssText = `position:absolute;left:${Math.random()*95}%;top:${Math.random()*90}%;opacity:${0.25+Math.random()*0.35};`;
      s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M12 0l2.4 9.6L24 12l-9.6 2.4L12 24l-2.4-9.6L0 12l9.6-2.4z" fill="#fff"/></svg>`;
      host.appendChild(s);
    }
    // a small shell ornament for a touch of "kerang" (shell) per the brief
    const shell = document.createElement("div");
    shell.style.cssText = `position:absolute;left:8%;bottom:14%;opacity:.35;`;
    shell.innerHTML = `<svg width="30" height="30" viewBox="0 0 30 30"><path d="M15 4c6 2 10 9 10 16a10 10 0 0 1-20 0c0-7 4-14 10-16z" fill="#fff"/><path d="M15 6v18M9 12c2 4 2 8 0 12M21 12c-2 4-2 8 0 12" stroke="rgba(143,184,232,.5)" stroke-width="1.2" fill="none"/></svg>`;
    host.appendChild(shell);
  }

  function logoMark() {
    const wrap = document.createElement("div");
    wrap.className = "logo";
    wrap.innerHTML = `<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r="14" fill="#8FB8E8"/>
        <path d="M5 17c3-5 6-7 10-7s7 2 10 7" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <circle cx="21" cy="9" r="2.2" fill="#fff"/>
      </svg><span>ocean<span class="dot">.</span></span>`;
    return wrap;
  }

  return {
    $, $$, el, toast, nowISO, fmtClock, fmtDateTime, fmtRelative,
    statusIcon, lockIcon, countdownRing, emptyState, startCountdownTicker,
    paintOrnaments, logoMark,
  };
})();
