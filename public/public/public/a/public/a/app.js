(function () {
  const GOVERNORATES = [
    "القاهرة", "الجيزة", "القليوبية", "الإسكندرية", "البحيرة", "الغربية",
    "المنوفية", "الدقهلية", "الشرقية", "كفر الشيخ", "دمياط", "بورسعيد",
    "الإسماعيلية", "السويس", "الفيوم", "بني سويف", "المنيا", "أسيوط",
    "سوهاج", "قنا", "الأقصر", "أسوان", "البحر الأحمر", "مطروح",
    "الوادي الجديد", "شمال سيناء", "جنوب سيناء"
  ];

  const state = {
    S: {},
    P: [],
    riskyPhones: [],
    category: "الكل",
    search: "",
    cart: [],
    cardColors: {},
    bannerIndex: 0,
    bannerTimer: null,
    lastOrder: null,
    selectedPayId: ""
  };

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    const box = document.getElementById("toast-box");
    if (!box) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function curr() {
    return state.S?.currency || "ج";
  }

  function normPhone(raw) {
    let s = String(raw || "").replace(/\D+/g, "");
    if (s.startsWith("0020")) s = s.slice(4);
    else if (s.startsWith("20") && s.length >= 12) s = s.slice(2);
    if (s.length === 10 && s.startsWith("1")) s = "0" + s;
    return s;
  }

  function isRiskyPhone(ph) {
    const np = normPhone(ph);
    return Boolean(np && Array.isArray(state.riskyPhones) && state.riskyPhones.includes(np));
  }

  function openSheet(html) {
    const bd = document.getElementById("sheet-backdrop");
    const pn = document.getElementById("sheet-panel");
    if (!bd || !pn) return;
    pn.innerHTML = html;
    bd.classList.remove("hidden");
    pn.classList.remove("hidden");
    bd.onclick = closeSheet;
  }

  function closeSheet() {
    const bd = document.getElementById("sheet-backdrop");
    const pn = document.getElementById("sheet-panel");
    if (!bd || !pn) return;
    bd.classList.add("hidden");
    pn.classList.add("hidden");
    pn.innerHTML = "";
  }

  function productTotalStock(p) {
    return Object.values(p.st || {}).reduce((a, b) => a + Math.max(0, Number(b || 0)), 0);
  }

  function variantStock(p, colName, sz) {
    return Math.max(0, Number((p.st || {})[`${colName}|${sz}`] || 0));
  }

  function getActiveBanners() {
    const list = Array.isArray(state.S?.banners) ? state.S.banners : [];
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());

    return list.filter((b) => {
      if (!b || !b.u) return false;
      if (b.a && today < b.a) return false;
      if (b.b && today > b.b) return false;
      return true;
    });
  }

  function cartCount() {
    return state.cart.reduce((sum, x) => sum + Number(x.q || 1), 0);
  }

  function cartSubtotal() {
    return state.cart.reduce((sum, x) => sum + Number(x.p || 0) * Number(x.q || 1), 0);
  }

  function addToCart(prod, colName, sz, q = 1) {
    const qty = Math.max(1, Number(q || 1));
    const avail = variantStock(prod, colName, sz);
    if (!prod.pre && avail < qty) {
      toast("الكمية غير متوفرة");
      return;
    }
    const existing = state.cart.find(
      (item) => String(item.pid) === String(prod.id) && item.c === colName && item.s === sz
    );
    if (existing) {
      if (!prod.pre && existing.q + qty > avail) {
        toast("تجاوزتِ الكمية المتاحة");
        return;
      }
      existing.q += qty;
    } else {
      state.cart.push({
        pid: prod.id,
        n: prod.n,
        p: Number(prod.p || 0),
        c: colName,
        s: sz,
        q: qty
      });
    }
    toast("تمت الإضافة إلى السلة");
    renderHeader();
  }

  function getFilteredProducts() {
    let list = state.P.slice();
    if (state.category && state.category !== "الكل") {
      list = list.filter((p) => String(p.cat || "") === state.category);
    }
    if (state.search && state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          String(p.n || "").toLowerCase().includes(q) ||
          String(p.cat || "").toLowerCase().includes(q) ||
          String(p.m || "").toLowerCase().includes(q) ||
          String(p.d || "").toLowerCase().includes(q)
      );
    }
    return list;
  }

  function renderHeader() {
    const existingHeader = document.getElementById("site-header-root");
    const storeName = state.S?.storeName || "MERAL";
    const tagEn = state.S?.tagEn || "Beauty in Style";
    const logoUrl = state.S?.logoUrl || "";
    const cats = ["الكل", ...(Array.isArray(state.S?.catT) ? state.S.catT : [])];

    const html = `
      <header class="site-header">
        <div class="header-inner">
          <div class="header-row-1">
            <div class="brand-box" id="brand-home-btn">
              ${logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(storeName)}" class="brand-logo">` : ""}
              <div>
                <div class="brand-name-ar">${esc(storeName)}</div>
                <div class="brand-tag-en">${esc(tagEn)}</div>
              </div>
            </div>
            <div class="header-actions">
              <button type="button" class="icon-btn" id="open-cart-btn">
                🛍 السلة
                <span class="badge-count">${cartCount()}</span>
              </button>
            </div>
          </div>
          <div class="search-row">
            <input type="search" class="search-input" id="store-search-input" placeholder="ابحثي عن موديل أو خامة..." value="${esc(state.search)}">
          </div>
        </div>
        <div class="cat-tabs">
          ${cats.map((c) => `<button type="button" class="tab-pill ${state.category === c ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}
        </div>
      </header>
    `;

    if (existingHeader) {
      existingHeader.innerHTML = html;
    } else {
      const div = document.createElement("div");
      div.id = "site-header-root";
      div.innerHTML = html;
      document.body.prepend(div);
    }

    document.getElementById("brand-home-btn")?.addEventListener("click", () => {
      state.category = "الكل";
      state.search = "";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    document.getElementById("open-cart-btn")?.addEventListener("click", openCartSheet);

    const sInput = document.getElementById("store-search-input");
    sInput?.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderProductsSections();
    });

    document.querySelectorAll(".cat-tabs .tab-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.getAttribute("data-cat") || "الكل";
        renderHeader();
        renderProductsSections();
      });
    });
  }

  function renderProductCard(p) {
    const cols = Array.isArray(p.cols) && p.cols.length ? p.cols : [["أسود", "#222222", []]];
    const activeColName = state.cardColors[p.id] || cols[0][0];
    const activeColObj = cols.find((c) => c[0] === activeColName) || cols[0];
    const imgs = Array.isArray(activeColObj[2]) ? activeColObj[2] : [];
    const mainImg = imgs[0] || p.gi || "";
    const totalSt = productTotalStock(p);
    const lowLim = Number(state.S?.low ?? 2);

    let stockBadge = `<span class="stock-tag">متوفر</span>`;
    if (totalSt <= 0) {
      stockBadge = p.pre
        ? `<span class="stock-tag warn">حجز مسبق</span>`
        : `<span class="stock-tag out">نفدت الكمية</span>`;
    } else if (totalSt <= lowLim) {
      stockBadge = `<span class="stock-tag warn">باقي ${totalSt} قطع</span>`;
    }

    return `
      <article class="product-card">
        <div class="product-img-wrap" onclick="window.__openProduct('${esc(p.id)}')">
          ${mainImg ? `<img src="${esc(mainImg)}" alt="${esc(p.n)}" loading="lazy">` : `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--mu);font-size:13px">${esc(p.n)}</div>`}
        </div>
        <div class="product-body">
          <h3 class="product-title" onclick="window.__openProduct('${esc(p.id)}')">${esc(p.n)}</h3>
          <div class="price-row">
            <span class="price-now">${Number(p.p || 0)} ${esc(curr())}</span>
            ${Number(p.op || 0) > Number(p.p || 0) ? `<span class="price-old">${Number(p.op)} ${esc(curr())}</span>` : ""}
          </div>
          <div>${stockBadge}</div>
          <div class="swatches">
            ${cols.map((c) => `<button type="button" class="swatch-btn ${c[0] === activeColObj[0] ? "active" : ""}" style="background:${esc(c[1] || "#222")}" title="${esc(c[0])}" onclick="window.__selectCardColor('${esc(p.id)}','${esc(c[0])}')"></button>`).join("")}
          </div>
          <div style="margin-top:auto;padding-top:6px">
            <button type="button" class="pb" onclick="window.__openProduct('${esc(p.id)}')">اختيار المقاس والطلب</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderProductsSections() {
    const target = document.getElementById("store-dynamic-sections");
    if (!target) return;

    const filtered = getFilteredProducts();
    const picks = filtered.filter((p) => Boolean(p.ad));
    const banners = getActiveBanners();

    let bannerHtml = "";
    if (banners.length) {
      bannerHtml = `
        <div class="banner-wrap" id="banner-carousel">
          <div class="banner-slides" id="banner-slides">
            ${banners.map((b, idx) => `<div class="banner-slide" data-idx="${idx}" onclick="window.__clickBanner(${idx})"><img src="${esc(b.u)}" alt=""></div>`).join("")}
          </div>
          ${banners.length > 1 ? `<div class="banner-dots">${banners.map((_, idx) => `<button type="button" class="banner-dot ${idx === state.bannerIndex ? "active" : ""}" onclick="window.__goBanner(${idx})"></button>`).join("")}</div>` : ""}
        </div>
      `;
    }

    const heroHtml = `
      <div class="hero-block">
        <h1>${esc(state.S?.hd || "أهلاً بكِ في متجر MERAL")}</h1>
        <p>${esc(state.S?.hs || "أناقة تليق بكِ في كل يوم")}</p>
      </div>
    `;

    const picksHtml = picks.length
      ? `<h2 class="section-title">مختاراتنا</h2><div class="products-grid">${picks.map(renderProductCard).join("")}</div>`
      : "";

    const allHtml = `
      <h2 class="section-title">${state.category === "الكل" ? "كل الموديلات" : esc(state.category)}</h2>
      ${
        filtered.length
          ? `<div class="products-grid">${filtered.map(renderProductCard).join("")}</div>`
          : `<div class="card-box" style="text-align:center;color:var(--mu)">لا توجد موديلات مطابقة حاليًا.</div>`
      }
    `;

    target.innerHTML = `${bannerHtml}${heroHtml}${picksHtml}${allHtml}`;
    setupBannerAutoplay(banners);
  }

  function setupBannerAutoplay(banners) {
    if (state.bannerTimer) {
      clearInterval(state.bannerTimer);
      state.bannerTimer = null;
    }
    if (!banners.length || banners.length < 2) return;
    const autoEnabled = state.S?.bnAuto !== false;
    const sec = Math.max(2, Number(state.S?.bns ?? 5));
    if (!autoEnabled) return;

    state.bannerTimer = setInterval(() => {
      state.bannerIndex = (state.bannerIndex + 1) % banners.length;
      const slidesEl = document.getElementById("banner-slides");
      if (slidesEl) {
        slidesEl.scrollTo({ left: slidesEl.clientWidth * state.bannerIndex * -1, behavior: "smooth" });
      }
      document.querySelectorAll(".banner-dot").forEach((dot, i) => {
        dot.classList.toggle("active", i === state.bannerIndex);
      });
    }, sec * 1000);
  }

  window.__goBanner = function (idx) {
    state.bannerIndex = idx;
    const slidesEl = document.getElementById("banner-slides");
    if (slidesEl) {
      slidesEl.scrollTo({ left: slidesEl.clientWidth * idx * -1, behavior: "smooth" });
    }
    document.querySelectorAll(".banner-dot").forEach((dot, i) => {
      dot.classList.toggle("active", i === idx);
    });
  };

  window.__clickBanner = function (idx) {
    const banners = getActiveBanners();
    const b = banners[idx];
    if (!b || !b.l) return;
    const link = String(b.l).trim();
    if (link.startsWith("p:")) {
      window.__openProduct(link.slice(2).trim());
    } else if (link.startsWith("c:")) {
      state.category = link.slice(2).trim();
      renderHeader();
      renderProductsSections();
    } else if (/^https?:\/\//i.test(link)) {
      window.open(link, "_blank", "noopener");
    }
  };

  window.__selectCardColor = function (pid, colName) {
    state.cardColors[pid] = colName;
    renderProductsSections();
  };

  window.__openProduct = function (pid) {
    const p = state.P.find((x) => String(x.id) === String(pid));
    if (!p) return;

    const cols = Array.isArray(p.cols) && p.cols.length ? p.cols : [["أسود", "#222222", []]];
    const sizes = Array.isArray(p.sz) && p.sz.length ? p.sz : ["مقاس حر"];
    let selectedCol = state.cardColors[p.id] || cols[0][0];
    let selectedSize = sizes[0];

    function buildModalHtml() {
      const colObj = cols.find((c) => c[0] === selectedCol) || cols[0];
      const imgs = Array.isArray(colObj[2]) ? colObj[2] : [];
      const avail = variantStock(p, selectedCol, selectedSize);
      const canAdd = Boolean(p.pre) || avail > 0;

      const sgEntries = Object.entries(p.sg || {});
      const sizeGuideTable = sgEntries.length
        ? `
          <div style="margin-top:12px">
            <div style="font-weight:800;font-size:13px;margin-bottom:6px">جدول المقاسات</div>
            <div class="table-wrap">
              <table style="width:100%;border-collapse:collapse;font-size:12px">
                <thead>
                  <tr>
                    <th style="border:1px solid var(--ln);padding:6px">المقاس</th>
                    <th style="border:1px solid var(--ln);padding:6px">الوزن</th>
                    <th style="border:1px solid var(--ln);padding:6px">نص الصدر</th>
                    <th style="border:1px solid var(--ln);padding:6px">الطول</th>
                  </tr>
                </thead>
                <tbody>
                  ${sgEntries.map(([szKey, row]) => `
                    <tr>
                      <td style="border:1px solid var(--ln);padding:6px;font-weight:700">${esc(szKey)}</td>
                      <td style="border:1px solid var(--ln);padding:6px">${esc(row.w || "-")}</td>
                      <td style="border:1px solid var(--ln);padding:6px">${esc(row.ch || "-")}</td>
                      <td style="border:1px solid var(--ln);padding:6px">${esc(row.h || "-")}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>
        `
        : "";

      const sizeGuideImg = p.gi
        ? `<div style="margin-top:10px"><img src="${esc(p.gi)}" alt="دليل المقاسات" style="width:100%;border-radius:10px;border:1px solid var(--ln)"></div>`
        : "";

      return `
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h2 style="margin:0;font-size:18px">${esc(p.n)}</h2>
            <button type="button" class="sb" id="close-sheet-x">✕</button>
          </div>

          ${imgs.length ? `<div style="display:flex;gap:8px;overflow-x:auto;margin-bottom:12px">${imgs.map((u) => `<img src="${esc(u)}" alt="" style="width:160px;height:210px;object-fit:cover;border-radius:10px;flex:0 0 auto">`).join("")}</div>` : ""}

          <div class="price-row" style="margin-bottom:8px">
            <span class="price-now" style="font-size:18px">${Number(p.p || 0)} ${esc(curr())}</span>
            ${Number(p.op || 0) > Number(p.p || 0) ? `<span class="price-old">${Number(p.op)} ${esc(curr())}</span>` : ""}
          </div>

          ${p.m ? `<div style="font-size:13px;color:var(--mu);margin-bottom:4px">الخامة: <strong>${esc(p.m)}</strong></div>` : ""}
          ${p.d ? `<p style="font-size:13px;margin:6px 0 10px">${esc(p.d)}</p>` : ""}
          ${p.pre ? `<div class="stock-tag warn" style="margin-bottom:10px">حجز مسبق${p.eta ? ` — متوقع التوفر: ${esc(p.eta)}` : ""}</div>` : ""}

          <div style="margin-bottom:10px">
            <div style="font-size:13px;font-weight:700;margin-bottom:6px">اللون: ${esc(selectedCol)}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${cols.map((c) => `<button type="button" class="tab-pill ${c[0] === selectedCol ? "active" : ""}" data-pick-col="${esc(c[0])}">${esc(c[0])}</button>`).join("")}
            </div>
          </div>

          <div style="margin-bottom:12px">
            <div style="font-size:13px;font-weight:700;margin-bottom:6px">المقاس:</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${sizes.map((s) => `<button type="button" class="tab-pill ${s === selectedSize ? "active" : ""}" data-pick-sz="${esc(s)}">${esc(s)}</button>`).join("")}
            </div>
            <div style="font-size:12px;color:var(--mu);margin-top:6px">
              ${avail > 0 ? `المتاح من هذا الاختيار: ${avail} قطعة` : p.pre ? "متاح بالحجز المسبق" : "غير متوفر حاليًا"}
            </div>
          </div>

          ${
            canAdd
              ? `<button type="button" class="pb" id="modal-add-cart-btn">أضيفي إلى السلة — ${Number(p.p || 0)} ${esc(curr())}</button>`
              : `
                <div class="card-box" style="background:var(--paper)">
                  <div style="font-weight:700;font-size:13px;margin-bottom:8px">المقاس غير متوفر حاليًا — سجلي بياناتك ونبلّغك عند توفره</div>
                  <div style="display:flex;flex-direction:column;gap:8px">
                    <input type="text" class="input" id="wait-nm" placeholder="الاسم">
                    <input type="tel" class="input" id="wait-ph" placeholder="رقم الموبايل *">
                    <input type="tel" class="input" id="wait-wa" placeholder="رقم الواتساب (اختياري)">
                    <button type="button" class="pb" id="wait-submit-btn">بلّغوني عند التوفر</button>
                  </div>
                </div>
              `
          }

          ${sizeGuideTable}
          ${sizeGuideImg}
        </div>
      `;
    }

    function bindModalEvents() {
      document.getElementById("close-sheet-x")?.addEventListener("click", closeSheet);
      document.querySelectorAll("[data-pick-col]").forEach((b) => {
        b.addEventListener("click", () => {
          selectedCol = b.getAttribute("data-pick-col");
          openSheet(buildModalHtml());
          bindModalEvents();
        });
      });
      document.querySelectorAll("[data-pick-sz]").forEach((b) => {
        b.addEventListener("click", () => {
          selectedSize = b.getAttribute("data-pick-sz");
          openSheet(buildModalHtml());
          bindModalEvents();
        });
      });
      document.getElementById("modal-add-cart-btn")?.addEventListener("click", () => {
        addToCart(p, selectedCol, selectedSize, 1);
        closeSheet();
      });
      document.getElementById("wait-submit-btn")?.addEventListener("click", async () => {
        const ph = document.getElementById("wait-ph")?.value.trim() || "";
        const nm = document.getElementById("wait-nm")?.value.trim() || "";
        const wa = document.getElementById("wait-wa")?.value.trim() || ph;
        if (!ph) {
          toast("اكتبي رقم الموبايل");
          return;
        }
        const r = await fetch("/api/wait", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pid: p.id, c: selectedCol, s: selectedSize, nm, ph, wa })
        });
        const d = await r.json();
        if (r.ok) {
          toast("تم تسجيل طلب الإشعار بالتوفر");
          closeSheet();
        } else {
          toast(d.error || "تعذر التسجيل");
        }
      });
    }

    openSheet(buildModalHtml());
    bindModalEvents();
  };

  function openCartSheet() {
    if (!state.cart.length) {
      openSheet(`
        <div style="text-align:center;padding:16px">
          <h3 style="margin:0 0 8px">السلة فارغة</h3>
          <p style="color:var(--mu);font-size:13px;margin:0 0 14px">اختاري موديل وأضيفيه إلى السلة لإتمام الطلب.</p>
          <button type="button" class="pb" id="empty-cart-close">تصفح الموديلات</button>
        </div>
      `);
      document.getElementById("empty-cart-close")?.addEventListener("click", closeSheet);
      return;
    }

    const activePays = Array.isArray(state.S?.pay) ? state.S.pay.filter((x) => x.active) : [];
    if (!state.selectedPayId && activePays.length) {
      state.selectedPayId = activePays[0].id;
    }
    const currentPay = activePays.find((x) => x.id === state.selectedPayId) || activePays[0] || {
      id: "cod",
      name: "الدفع عند الاستلام",
      needDeposit: false,
      depositAmount: 0,
      note: ""
    };

    const sub = cartSubtotal();

    openSheet(`
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <h3 style="margin:0">سلة المشتريات (${cartCount()})</h3>
          <button type="button" class="sb" id="cart-close-x">✕</button>
        </div>

        <div id="cart-items-list">
          ${state.cart.map((item, idx) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--ln);gap:8px">
              <div>
                <div style="font-weight:800;font-size:14px">${esc(item.n)}</div>
                <div style="font-size:12px;color:var(--mu)">${esc(item.c)} · ${esc(item.s)} — ${item.p} ${esc(curr())}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <button type="button" class="sb" onclick="window.__cartQty(${idx},-1)">-</button>
                <strong>${item.q}</strong>
                <button type="button" class="sb" onclick="window.__cartQty(${idx},1)">+</button>
                <button type="button" class="sb" style="color:var(--er)" onclick="window.__cartRemove(${idx})">🗑</button>
              </div>
            </div>
          `).join("")}
        </div>

        <form id="checkout-form" style="margin-top:14px;display:flex;flex-direction:column;gap:10px">
          <input type="text" class="input" id="co-nm" required placeholder="الاسم الثلاثي *">
          <input type="tel" class="input" id="co-ph" required placeholder="رقم الموبايل الأساسي *">
          <input type="tel" class="input" id="co-p2" placeholder="رقم موبايل إضافي (اختياري)">
          <input type="tel" class="input" id="co-wa" placeholder="رقم الواتساب (لو مختلف)">

          <select class="select" id="co-g" required>
            <option value="">اختاري المحافظة *</option>
            ${GOVERNORATES.map((g) => {
              const fee = Number((state.S?.G && state.S.G[g] !== undefined) ? state.S.G[g] : 70);
              return `<option value="${esc(g)}">${esc(g)} — شحن ${fee} ${esc(curr())}</option>`;
            }).join("")}
          </select>

          <input type="text" class="input" id="co-ad" required placeholder="العنوان بالتفصيل (الشارع، رقم العقار، علامة مميزة) *">

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
            <input type="text" class="input" id="co-w" placeholder="الوزن (اختياري)">
            <input type="text" class="input" id="co-h" placeholder="الطول (اختياري)">
            <input type="text" class="input" id="co-ch" placeholder="نص الصدر (اختياري)">
          </div>

          <select class="select" id="co-pay">
            ${activePays.map((p) => `<option value="${esc(p.id)}" ${p.id === currentPay.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>

          <div id="co-pay-box" class="card-box" style="background:var(--paper);margin:0">
            ${currentPay.note ? `<div style="font-size:13px;margin-bottom:6px">${esc(currentPay.note)}</div>` : ""}
            <div id="co-risk-warning" class="hidden" style="color:var(--er);font-weight:700;font-size:13px;margin-bottom:6px">
              هذا الرقم لديه تجربة سابقة بعدم استلام الشحن؛ يُرجى إدخال مرجع تحويل جدية الشحن لتأكيد الطلب.
            </div>
            <input type="text" class="input" id="co-ref" placeholder="${currentPay.needDeposit ? `رقم مرجع التحويل (${currentPay.depositAmount || ""} ${curr()})` : "رقم مرجع التحويل (اختياري)"}">
          </div>

          <input type="text" class="input" id="co-nt" placeholder="ملاحظات إضافية (اختياري)">

          <div class="card-box" style="background:var(--paper);margin:0">
            <div style="display:flex;justify-content:space-between;font-size:13px"><span>سعر المنتجات:</span><strong id="co-sub">${sub} ${esc(curr())}</strong></div>
            <div style="display:flex;justify-content:space-between;font-size:13px"><span>مصاريف الشحن:</span><strong id="co-sh">0 ${esc(curr())}</strong></div>
            <div style="display:flex;justify-content:space-between;font-size:16px;margin-top:6px;color:var(--ac)"><span>الإجمالي المطلوب:</span><strong id="co-tot">${sub} ${esc(curr())}</strong></div>
          </div>

          ${state.S?.rs ? `<div style="font-size:12px;color:var(--mu)">${esc(state.S.rs)}</div>` : ""}

          <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
            <input type="checkbox" id="co-agree" required>
            <span>${esc(state.S?.cn || "أوافق على بيانات الطلب والشروط المعلنة.")}</span>
          </label>

          <button type="submit" class="pb" id="co-submit-btn">تأكيد وإرسال الطلب</button>
        </form>
      </div>
    `);

    document.getElementById("cart-close-x")?.addEventListener("click", closeSheet);

    const gSel = document.getElementById("co-g");
    const phInp = document.getElementById("co-ph");
    const paySel = document.getElementById("co-pay");

    function updateTotalsAndRisk() {
      const gov = gSel?.value || "";
      const sh = gov ? Number((state.S?.G && state.S.G[gov] !== undefined) ? state.S.G[gov] : 70) : 0;
      const tot = cartSubtotal() + sh;
      const shEl = document.getElementById("co-sh");
      const totEl = document.getElementById("co-tot");
      if (shEl) shEl.textContent = `${sh} ${curr()}`;
      if (totEl) totEl.textContent = `${tot} ${curr()}`;

      const risky = isRiskyPhone(phInp?.value || "");
      const warnEl = document.getElementById("co-risk-warning");
      if (warnEl) warnEl.classList.toggle("hidden", !risky);
    }

    gSel?.addEventListener("change", updateTotalsAndRisk);
    phInp?.addEventListener("input", updateTotalsAndRisk);
    paySel?.addEventListener("change", () => {
      state.selectedPayId = paySel.value;
    });

    document.getElementById("checkout-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nm = document.getElementById("co-nm")?.value.trim() || "";
      const ph = document.getElementById("co-ph")?.value.trim() || "";
      const p2 = document.getElementById("co-p2")?.value.trim() || "";
      const wa = document.getElementById("co-wa")?.value.trim() || ph;
      const g = gSel?.value || "";
      const ad = document.getElementById("co-ad")?.value.trim() || "";
      const w = document.getElementById("co-w")?.value.trim() || "";
      const h = document.getElementById("co-h")?.value.trim() || "";
      const ch = document.getElementById("co-ch")?.value.trim() || "";
      const payObj = activePays.find((x) => x.id === paySel?.value) || currentPay;
      const ref = document.getElementById("co-ref")?.value.trim() || "";
      const nt = document.getElementById("co-nt")?.value.trim() || "";

      if (isRiskyPhone(ph) && !ref) {
        toast("يرجى إدخال مرجع تحويل جدية الشحن لهذا الرقم");
        return;
      }

      const btn = document.getElementById("co-submit-btn");
      if (btn) btn.disabled = true;

      try {
        const r = await fetch("/api/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nm,
            ph,
            p2,
            wa,
            g,
            ad,
            w,
            h,
            ch,
            pay: payObj.name,
            ref,
            nt,
            src: "فيسبوك",
            it: state.cart
          })
        });
        const d = await r.json();
        if (!r.ok) {
          toast(d.error || "تعذر إرسال الطلب");
          if (btn) btn.disabled = false;
          return;
        }

        state.lastOrder = d.order;
        state.cart = [];
        renderHeader();
        await loadStoreData();
        renderProductsSections();
        showOrderSuccessSheet(d.order);
      } catch {
        toast("حدث خطأ في الاتصال");
        if (btn) btn.disabled = false;
      }
    });
  }

  window.__cartQty = function (idx, delta) {
    const item = state.cart[idx];
    if (!item) return;
    const nextQ = item.q + delta;
    if (nextQ <= 0) {
      state.cart.splice(idx, 1);
    } else {
      item.q = nextQ;
    }
    renderHeader();
    openCartSheet();
  };

  window.__cartRemove = function (idx) {
    state.cart.splice(idx, 1);
    renderHeader();
    openCartSheet();
  };

  function showOrderSuccessSheet(order) {
    const itemsSum = (order.it || []).reduce((s, x) => s + Number(x.q || 0) * Number(x.p || 0), 0);
    const totalAll = itemsSum + Number(order.sh || 0);
    const storeWa = String(state.S?.wa || "").replace(/\D+/g, "");
    const waText = encodeURIComponent(
      `أهلاً، تم تسجيل طلبي رقم #${order.id} باسم ${order.nm} بإجمالي ${totalAll} ${curr()}`
    );

    openSheet(`
      <div style="text-align:center">
        <h2 style="margin:0 0 8px;color:var(--ok)">تم تسجيل طلبك بنجاح ✨</h2>
        <div style="font-size:16px;font-weight:800;margin-bottom:10px">رقم الطلب: #${esc(order.id)}</div>
        <div class="card-box" style="text-align:right;font-size:13px">
          <div>الاسم: <strong>${esc(order.nm)}</strong></div>
          <div>المحافظة: <strong>${esc(order.g)}</strong> — شحن: <strong>${Number(order.sh || 0)} ${esc(curr())}</strong></div>
          <div>الإجمالي: <strong>${totalAll} ${esc(curr())}</strong></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
          ${order.tk ? `<a class="pb" style="text-decoration:none;width:auto" href="/i/${esc(order.tk)}" target="_blank">عرض الفاتورة</a>` : ""}
          ${storeWa ? `<a class="sb" style="text-decoration:none" href="https://wa.me/${esc(storeWa)}?text=${waText}" target="_blank">تواصل واتساب</a>` : ""}
          <button type="button" class="sb" id="success-done-btn">العودة للمتجر</button>
        </div>
      </div>
    `);
    document.getElementById("success-done-btn")?.addEventListener("click", closeSheet);
  }

  function renderFooterAndInfo() {
    const whyLines = String(state.S?.whyT || "").split("\n").map((l) => l.trim()).filter(Boolean);
    const faqLines = String(state.S?.faqT || "").split("\n").map((l) => l.trim()).filter(Boolean);
    const storeName = state.S?.storeName || "MERAL";

    return `
      <section class="info-grid">
        <div class="card-box">
          <h3 style="margin:0 0 8px">ليه تشتري من ${esc(storeName)}؟</h3>
          ${whyLines.map((line) => {
            const [t, d] = line.split("|");
            return `<div style="margin-bottom:8px;font-size:13px"><strong>${esc((t || "").trim())}</strong><div style="color:var(--mu)">${esc((d || "").trim())}</div></div>`;
          }).join("")}
        </div>

        <div class="card-box">
          <h3 style="margin:0 0 8px">الأسئلة الشائعة</h3>
          ${faqLines.map((line) => {
            const [q, a] = line.split("|");
            return `<div style="margin-bottom:8px;font-size:13px"><strong>${esc((q || "").trim())}</strong><div style="color:var(--mu)">${esc((a || "").trim())}</div></div>`;
          }).join("")}
        </div>

        <div class="card-box">
          <h3 style="margin:0 0 8px">السياسات والتواصل</h3>
          ${state.S?.ab ? `<p style="font-size:13px;color:var(--mu)">${esc(state.S.ab)}</p>` : ""}
          ${state.S?.pol ? `<p style="font-size:12px"><strong>البوليصة:</strong> ${esc(state.S.pol)}</p>` : ""}
          ${state.S?.ret ? `<p style="font-size:12px"><strong>الاستبدال والاسترجاع:</strong> ${esc(state.S.ret)}</p>` : ""}
          ${state.S?.priv ? `<p style="font-size:12px"><strong>الخصوصية:</strong> ${esc(state.S.priv)}</p>` : ""}
          ${Number(state.S?.shp) === 1 && state.S?.ph ? `<div style="font-size:13px">📞 ${esc(state.S.ph)}</div>` : ""}
          ${state.S?.co ? `<div style="font-size:12px;color:var(--mu)">${esc(state.S.co)}</div>` : ""}
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
            ${state.S?.fb ? `<a class="sb" style="text-decoration:none" href="${esc(state.S.fb)}" target="_blank">فيسبوك</a>` : ""}
            ${state.S?.ig ? `<a class="sb" style="text-decoration:none" href="${esc(state.S.ig)}" target="_blank">إنستجرام</a>` : ""}
          </div>
        </div>
      </section>

      <footer class="site-footer">
        <div>© ${new Date().getFullYear()} ${esc(storeName)} — جميع الحقوق محفوظة</div>
      </footer>
    `;
  }

  function injectPixel() {
    const pid = String(state.S?.pixel || "").trim();
    if (!pid || document.getElementById("fb-pixel-script")) return;
    const s = document.createElement("script");
    s.id = "fb-pixel-script";
    s.textContent = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pid.replace(/[^a-zA-Z0-9]/g, "")}');fbq('track','PageView');`;
    document.head.appendChild(s);
  }

  function render() {
    renderHeader();

    const app = document.getElementById("app");
    if (!app) return;

    const annBar = state.S?.ann
      ? `<div class="ann-bar">${esc(state.S.ann)}</div>`
      : "";

    app.innerHTML = `
      ${annBar}
      <main class="container">
        <div id="store-dynamic-sections"></div>
        <div id="store-footer-root">${renderFooterAndInfo()}</div>
      </main>
    `;

    renderProductsSections();
    injectPixel();
  }

  async function loadStoreData() {
    const r = await fetch("/api/store");
    const d = await r.json();
    state.S = d.S || {};
    state.P = Array.isArray(d.P) ? d.P : [];
    state.riskyPhones = Array.isArray(d.riskyPhones) ? d.riskyPhones : [];
    document.title = state.S?.storeName || "MERAL";
  }

  (async function init() {
    const app = document.getElementById("app");
    if (app) app.innerHTML = `<div class="container"><div class="card-box" style="text-align:center">جاري تحميل المتجر…</div></div>`;
    try {
      await loadStoreData();
      render();
    } catch {
      if (app) app.innerHTML = `<div class="container"><div class="card-box" style="text-align:center;color:var(--er)">تعذر تحميل المتجر حاليًا.</div></div>`;
    }
  })();
})();
