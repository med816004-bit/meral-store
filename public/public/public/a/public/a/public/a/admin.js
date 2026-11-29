(function () {
  const ORDER_STATUSES = [
    "جديد",
    "تم التأكيد",
    "تم الشحن",
    "تم التسليم",
    "مرتجع",
    "مرتجع - ما دفعتش الشحن",
    "ملغي"
  ];

  const GOVERNORATES = [
    "القاهرة", "الجيزة", "القليوبية", "الإسكندرية", "البحيرة", "الغربية",
    "المنوفية", "الدقهلية", "الشرقية", "كفر الشيخ", "دمياط", "بورسعيد",
    "الإسماعيلية", "السويس", "الفيوم", "بني سويف", "المنيا", "أسيوط",
    "سوهاج", "قنا", "الأقصر", "أسوان", "البحر الأحمر", "مطروح",
    "الوادي الجديد", "شمال سيناء", "جنوب سيناء"
  ];

  const state = {
    token: sessionStorage.getItem("meral_adm_tok") || "",
    tab: "orders",
    data: {
      S: {},
      P: [],
      O: [],
      SUP: [],
      PAY: [],
      SRT: [],
      EXP: [],
      INC: [],
      WAIT: [],
      LOG: []
    },
    orderFilter: "الكل",
    orderSearch: "",
    orderGov: "",
    orderCourier: "",
    selectedOrderIds: new Set(),
    editProductId: null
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
    return state.data.S?.currency || "ج";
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

  function authHeaders(extra = {}) {
    const h = { ...extra };
    if (state.token) h["Authorization"] = `Bearer ${state.token}`;
    return h;
  }

  async function api(url, opts = {}) {
    const headers = authHeaders(opts.headers || {});
    const r = await fetch(url, { ...opts, headers, credentials: "same-origin" });
    if (r.status === 401) {
      state.token = "";
      sessionStorage.removeItem("meral_adm_tok");
      renderLogin();
      throw new Error("Unauthorized");
    }
    return r;
  }

  async function loadAll() {
    const r = await api("/api/admin/all");
    const d = await r.json();
    state.data = {
      S: d.S || {},
      P: d.P || [],
      O: d.O || [],
      SUP: d.SUP || [],
      PAY: d.PAY || [],
      SRT: d.SRT || [],
      EXP: d.EXP || [],
      INC: d.INC || [],
      WAIT: d.WAIT || [],
      LOG: d.LOG || []
    };
    document.title = `إدارة — ${state.data.S?.storeName || "MERAL"}`;
  }

  async function syncChanges(payload) {
    const r = await api("/api/admin/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const d = await r.json();
    if (!r.ok) {
      toast(d.error || "تعذر الحفظ");
      return false;
    }
    toast("تم الحفظ بنجاح");
    await loadAll();
    render();
    return true;
  }

  function renderLogin() {
    const app = document.getElementById("app");
    if (!app) return;
    app.innerHTML = `
      <div class="container" style="max-width:420px;margin-top:60px">
        <div class="card-box">
          <h2 style="margin:0 0 12px;text-align:center">تسجيل دخول الإدارة</h2>
          <form id="adm-login-form" style="display:flex;flex-direction:column;gap:10px">
            <input type="password" class="input" id="adm-pw-input" required placeholder="كلمة السر">
            <button type="submit" class="pb">دخول</button>
          </form>
        </div>
      </div>
    `;
    document.getElementById("adm-login-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = document.getElementById("adm-pw-input")?.value || "";
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password: pw })
      });
      const d = await r.json();
      if (!r.ok) {
        toast(d.error || "كلمة السر غير صحيحة");
        return;
      }
      state.token = d.token || "";
      if (state.token) sessionStorage.setItem("meral_adm_tok", state.token);
      await loadAll();
      render();
    });
  }

  function getProdName(pid) {
    const p = state.data.P.find((x) => String(x.id) === String(pid));
    return p ? p.n : `موديل #${pid}`;
  }

  function orderItemsTotal(o) {
    return (Array.isArray(o.it) ? o.it : []).reduce((s, x) => s + Number(x.q || 0) * Number(x.p || 0), 0);
  }

  function orderGrandTotal(o) {
    return orderItemsTotal(o) + Number(o.sh || 0);
  }

  function renderOrdersTab() {
    const list = state.data.O.filter((o) => {
      if (state.orderFilter !== "الكل" && o.st !== state.orderFilter) return false;
      if (state.orderGov && o.g !== state.orderGov) return false;
      if (state.orderCourier && (o.imp || "") !== state.orderCourier) return false;
      if (state.orderSearch.trim()) {
        const q = state.orderSearch.trim().toLowerCase();
        const hay = `${o.id} ${o.no || ""} ${o.nm || ""} ${o.ph || ""} ${o.wa || ""} ${o.g || ""} ${o.ad || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const newCount = state.data.O.filter((o) => o.st === "جديد").length;
    const shippedCount = state.data.O.filter((o) => o.st === "تم الشحن").length;
    const deliveredCount = state.data.O.filter((o) => o.st === "تم التسليم").length;
    const returnedCount = state.data.O.filter((o) => String(o.st || "").startsWith("مرتجع")).length;
    const deliveredSales = state.data.O
      .filter((o) => o.st === "تم التسليم")
      .reduce((s, o) => s + orderGrandTotal(o), 0);

    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:12px">
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">طلبات جديدة</div><strong style="font-size:18px">${newCount}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">في الشحن</div><strong style="font-size:18px">${shippedCount}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">تم التسليم</div><strong style="font-size:18px;color:var(--ok)">${deliveredCount}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">مرتجعات</div><strong style="font-size:18px;color:var(--er)">${returnedCount}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">مبيعات مسلمة</div><strong style="font-size:18px;color:var(--ac)">${deliveredSales} ${esc(curr())}</strong></div>
      </div>

      <div class="card-box">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          ${["الكل", ...ORDER_STATUSES].map((st) => `
            <button type="button" class="tab-pill ${state.orderFilter === st ? "active" : ""}" onclick="window.__setOrderFilter('${esc(st)}')">${esc(st)}</button>
          `).join("")}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:10px">
          <input type="search" class="input" placeholder="بحث بالاسم أو الرقم أو الفاتورة..." value="${esc(state.orderSearch)}" oninput="window.__setOrderSearch(this.value)">
          <select class="select" onchange="window.__setOrderGov(this.value)">
            <option value="">كل المحافظات</option>
            ${GOVERNORATES.map((g) => `<option value="${esc(g)}" ${state.orderGov === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
          </select>
          <input type="text" class="input" placeholder="فلترة باسم المندوب / الشركة" value="${esc(state.orderCourier)}" oninput="window.__setOrderCourier(this.value)">
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="sb" onclick="window.__bulkStatus('تم التأكيد')">تأكيد المحدد</button>
          <button type="button" class="sb" onclick="window.__bulkStatus('تم الشحن')">شحن المحدد</button>
          <button type="button" class="sb" onclick="window.__bulkStatus('تم التسليم')">تسليم المحدد</button>
          <button type="button" class="sb" onclick="window.__exportOrdersExcel()">تصدير Excel</button>
        </div>
      </div>

      <div class="card-box table-wrap">
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr>
              <th style="border:1px solid var(--ln);padding:8px">تحديد</th>
              <th style="border:1px solid var(--ln);padding:8px">رقم</th>
              <th style="border:1px solid var(--ln);padding:8px">التاريخ</th>
              <th style="border:1px solid var(--ln);padding:8px">العميلة</th>
              <th style="border:1px solid var(--ln);padding:8px">المحافظة / العنوان</th>
              <th style="border:1px solid var(--ln);padding:8px">القطع</th>
              <th style="border:1px solid var(--ln);padding:8px">الإجمالي</th>
              <th style="border:1px solid var(--ln);padding:8px">الحالة</th>
              <th style="border:1px solid var(--ln);padding:8px">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((o) => {
              const itemsText = (o.it || [])
                .map((it) => `${esc(getProdName(it.pid))} (${esc(it.c)}/${esc(it.s)}) ×${it.q}`)
                .join("<br>");
              const checked = state.selectedOrderIds.has(String(o.id)) ? "checked" : "";
              return `
                <tr>
                  <td style="border:1px solid var(--ln);padding:8px;text-align:center">
                    <input type="checkbox" ${checked} onchange="window.__toggleSelectOrder('${esc(o.id)}',this.checked)">
                  </td>
                  <td style="border:1px solid var(--ln);padding:8px;font-weight:800">#${esc(o.id)}${o.no ? `<div style="font-size:11px;color:var(--mu)">بوليصة: ${esc(o.no)}</div>` : ""}</td>
                  <td style="border:1px solid var(--ln);padding:8px">${esc(o.dt || "")}</td>
                  <td style="border:1px solid var(--ln);padding:8px">
                    <strong>${esc(o.nm || "")}</strong><br>
                    <span>${esc(o.ph || "")}</span>
                    ${o.ref ? `<div style="font-size:11px;color:var(--wr)">تحويل: ${esc(o.ref)}</div>` : ""}
                  </td>
                  <td style="border:1px solid var(--ln);padding:8px">
                    <strong>${esc(o.g || "")}</strong><br>
                    <span style="font-size:12px;color:var(--mu)">${esc(o.ad || "")}</span>
                  </td>
                  <td style="border:1px solid var(--ln);padding:8px">${itemsText}</td>
                  <td style="border:1px solid var(--ln);padding:8px;font-weight:800">${orderGrandTotal(o)} ${esc(curr())}</td>
                  <td style="border:1px solid var(--ln);padding:8px">
                    <select class="select" style="padding:5px 8px;font-size:12px" onchange="window.__changeOrderStatus('${esc(o.id)}',this.value)">
                      ${ORDER_STATUSES.map((st) => `<option value="${esc(st)}" ${o.st === st ? "selected" : ""}>${esc(st)}</option>`).join("")}
                    </select>
                  </td>
                  <td style="border:1px solid var(--ln);padding:8px">
                    <div style="display:flex;gap:4px;flex-wrap:wrap">
                      <button type="button" class="sb" onclick="window.__openOrderModal('${esc(o.id)}')">تفاصيل</button>
                      <button type="button" class="sb" onclick="window.__shareInvoice('${esc(o.id)}')">فاتورة</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  window.__setOrderFilter = (f) => { state.orderFilter = f; render(); };
  window.__setOrderSearch = (q) => { state.orderSearch = q; render(); };
  window.__setOrderGov = (g) => { state.orderGov = g; render(); };
  window.__setOrderCourier = (c) => { state.orderCourier = c; render(); };
  window.__toggleSelectOrder = (id, checked) => {
    if (checked) state.selectedOrderIds.add(String(id));
    else state.selectedOrderIds.delete(String(id));
  };

  window.__changeOrderStatus = async (oid, nextStatus) => {
    const ord = state.data.O.find((x) => String(x.id) === String(oid));
    if (!ord) return;
    const prevStatus = ord.st;
    const updated = { ...ord, st: nextStatus };
    const stockDeltas = [];

    const wasReturnedOrCancelled = prevStatus === "مرتجع" || prevStatus === "مرتجع - ما دفعتش الشحن" || prevStatus === "ملغي";
    const isNowReturnedOrCancelled = nextStatus === "مرتجع" || nextStatus === "مرتجع - ما دفعتش الشحن" || nextStatus === "ملغي";

    if (!wasReturnedOrCancelled && isNowReturnedOrCancelled) {
      for (const it of ord.it || []) {
        stockDeltas.push({ pid: it.pid, c: it.c, s: it.s, delta: Number(it.q || 0) });
      }
    } else if (wasReturnedOrCancelled && !isNowReturnedOrCancelled) {
      for (const it of ord.it || []) {
        stockDeltas.push({ pid: it.pid, c: it.c, s: it.s, delta: -Number(it.q || 0) });
      }
    }

    await syncChanges({
      reason: `تغيير حالة الطلب #${oid} إلى ${nextStatus}`,
      changes: [{ c: "O", id: String(oid), d: updated }],
      stockDeltas
    });
  };

  window.__bulkStatus = async (nextStatus) => {
    if (!state.selectedOrderIds.size) {
      toast("اختر طلبات أولًا");
      return;
    }
    const changes = [];
    for (const oid of state.selectedOrderIds) {
      const ord = state.data.O.find((x) => String(x.id) === String(oid));
      if (ord) changes.push({ c: "O", id: String(oid), d: { ...ord, st: nextStatus } });
    }
    await syncChanges({
      reason: `تحديث جماعي لـ ${changes.length} طلبات إلى ${nextStatus}`,
      changes
    });
  };

  window.__openOrderModal = (oid) => {
    const ord = state.data.O.find((x) => String(x.id) === String(oid));
    if (!ord) return;
    openSheet(`
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <h3 style="margin:0">تفاصيل الطلب #${esc(ord.id)}</h3>
          <button type="button" class="sb" onclick="document.getElementById('sheet-backdrop').click()">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <label style="font-size:12px;font-weight:700">اسم العميلة</label>
          <input type="text" class="input" id="m-nm" value="${esc(ord.nm || "")}">
          <label style="font-size:12px;font-weight:700">رقم الموبايل</label>
          <input type="text" class="input" id="m-ph" value="${esc(ord.ph || "")}">
          <label style="font-size:12px;font-weight:700">المحافظة</label>
          <input type="text" class="input" id="m-g" value="${esc(ord.g || "")}">
          <label style="font-size:12px;font-weight:700">العنوان</label>
          <input type="text" class="input" id="m-ad" value="${esc(ord.ad || "")}">
          <label style="font-size:12px;font-weight:700">رقم البوليصة</label>
          <input type="text" class="input" id="m-no" value="${esc(ord.no || "")}">
          <label style="font-size:12px;font-weight:700">المندوب / شركة الشحن</label>
          <input type="text" class="input" id="m-imp" value="${esc(ord.imp || "")}">
          <label style="font-size:12px;font-weight:700">ملاحظات</label>
          <input type="text" class="input" id="m-nt" value="${esc(ord.nt || "")}">
          <button type="button" class="pb" id="m-save-ord">حفظ التعديلات</button>
        </div>
      </div>
    `);
    document.getElementById("m-save-ord")?.addEventListener("click", async () => {
      const updated = {
        ...ord,
        nm: document.getElementById("m-nm")?.value.trim() || ord.nm,
        ph: document.getElementById("m-ph")?.value.trim() || ord.ph,
        g: document.getElementById("m-g")?.value.trim() || ord.g,
        ad: document.getElementById("m-ad")?.value.trim() || ord.ad,
        no: document.getElementById("m-no")?.value.trim() || "",
        imp: document.getElementById("m-imp")?.value.trim() || "",
        nt: document.getElementById("m-nt")?.value.trim() || ""
      };
      closeSheet();
      await syncChanges({
        reason: `تعديل بيانات الطلب #${ord.id}`,
        changes: [{ c: "O", id: String(ord.id), d: updated }]
      });
    });
  };

  window.__shareInvoice = async (oid) => {
    const r = await api("/api/admin/invtoken", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: String(oid) })
    });
    const d = await r.json();
    if (d.url) {
      window.open(d.url, "_blank", "noopener");
    }
  };

  window.__exportOrdersExcel = () => {
    if (!window.XLSX) {
      toast("مكتبة Excel غير محملة");
      return;
    }
    const rows = state.data.O.map((o) => ({
      رقم_الطلب: o.id,
      التاريخ: o.dt || "",
      الاسم: o.nm || "",
      الموبايل: o.ph || "",
      المحافظة: o.g || "",
      العنوان: o.ad || "",
      الحالة: o.st || "",
      الشحن: Number(o.sh || 0),
      الإجمالي: orderGrandTotal(o)
    }));
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "Orders");
    window.XLSX.writeFile(wb, "meral-orders.xlsx");
  };

  async function readFileAsCompressedDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const maxSide = 1200;
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            if (width > height) {
              height = Math.round((height * maxSide) / width);
              width = maxSide;
            } else {
              width = Math.round((width * maxSide) / height);
              height = maxSide;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadDataUrl(dataUrl) {
    const r = await api("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mime: "image/jpeg", base64: dataUrl })
    });
    const d = await r.json();
    if (!r.ok || !d.url) throw new Error(d.error || "Upload failed");
    return d.url;
  }

  function renderProductsTab() {
    const cats = Array.isArray(state.data.S?.catT) && state.data.S.catT.length
      ? state.data.S.catT
      : ["عبايات", "فساتين", "أطقم", "كاجوال"];

    return `
      <div class="card-box">
        <h3 style="margin:0 0 10px">إضافة موديل جديد</h3>
        <form id="add-prod-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
          <input type="text" class="input" id="p-n" required placeholder="اسم الموديل *">
          <select class="select" id="p-cat">
            ${cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
          </select>
          <input type="number" class="input" id="p-p" required placeholder="سعر البيع *">
          <input type="number" class="input" id="p-op" placeholder="السعر قبل الخصم (اختياري)">
          <input type="text" class="input" id="p-m" placeholder="الخامة (مثال: كريب سعودي)">
          <input type="text" class="input" id="p-sz" value="52,54,56,58" placeholder="المقاسات مفصولة بفاصلة">
          <input type="text" class="input" id="p-col-name" value="أسود" placeholder="اسم اللون">
          <input type="color" class="input" id="p-col-hex" value="#222222" style="height:40px;padding:2px">
          <input type="number" class="input" id="p-init-qty" value="5" placeholder="كمية افتتاحية لكل مقاس">
          <label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" id="p-ad"> ضمن المختارات</label>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" id="p-pre"> حجز مسبق</label>
          <input type="text" class="input" id="p-d" placeholder="وصف قصير للموديل" style="grid-column:1 / -1">
          <div style="grid-column:1 / -1">
            <label style="font-size:12px;font-weight:700;display:block;margin-bottom:4px">صور اللون</label>
            <input type="file" accept="image/*" multiple id="p-imgs">
          </div>
          <button type="submit" class="pb" id="p-submit-btn" style="grid-column:1 / -1">حفظ الموديل</button>
        </form>
      </div>

      <div class="card-box table-wrap">
        <h3 style="margin:0 0 10px">الموديلات والمخزون (${state.data.P.length})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr>
              <th style="border:1px solid var(--ln);padding:8px">الموديل</th>
              <th style="border:1px solid var(--ln);padding:8px">القسم</th>
              <th style="border:1px solid var(--ln);padding:8px">السعر</th>
              <th style="border:1px solid var(--ln);padding:8px">إجمالي المخزون</th>
              <th style="border:1px solid var(--ln);padding:8px">الظهور</th>
              <th style="border:1px solid var(--ln);padding:8px">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${state.data.P.map((p) => {
              const totSt = Object.values(p.st || {}).reduce((a, b) => a + Number(b || 0), 0);
              return `
                <tr>
                  <td style="border:1px solid var(--ln);padding:8px;font-weight:800">${esc(p.n)}</td>
                  <td style="border:1px solid var(--ln);padding:8px">${esc(p.cat || "")}</td>
                  <td style="border:1px solid var(--ln);padding:8px">${Number(p.p || 0)} ${esc(curr())}</td>
                  <td style="border:1px solid var(--ln);padding:8px;font-weight:700">${totSt}</td>
                  <td style="border:1px solid var(--ln);padding:8px">${Number(p.on) === 1 ? "ظاهر" : "مخفي"}</td>
                  <td style="border:1px solid var(--ln);padding:8px">
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="sb" onclick="window.__toggleProdOn('${esc(p.id)}')">${Number(p.on) === 1 ? "إخفاء" : "إظهار"}</button>
                      <button type="button" class="sb" style="color:var(--er)" onclick="window.__deleteProd('${esc(p.id)}')">حذف</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function bindProductsEvents() {
    document.getElementById("add-prod-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("p-submit-btn");
      if (btn) btn.disabled = true;
      try {
        const n = document.getElementById("p-n")?.value.trim() || "";
        const cat = document.getElementById("p-cat")?.value || "";
        const p = Number(document.getElementById("p-p")?.value || 0);
        const op = Number(document.getElementById("p-op")?.value || 0);
        const m = document.getElementById("p-m")?.value.trim() || "";
        const sz = (document.getElementById("p-sz")?.value || "مقاس حر")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const colName = document.getElementById("p-col-name")?.value.trim() || "أسود";
        const colHex = document.getElementById("p-col-hex")?.value || "#222222";
        const initQty = Math.max(0, Number(document.getElementById("p-init-qty")?.value || 0));
        const ad = Boolean(document.getElementById("p-ad")?.checked);
        const pre = Boolean(document.getElementById("p-pre")?.checked);
        const d = document.getElementById("p-d")?.value.trim() || "";

        const uploadedUrls = [];
        const files = Array.from(document.getElementById("p-imgs")?.files || []);
        for (const f of files) {
          const dataUrl = await readFileAsCompressedDataUrl(f);
          const url = await uploadDataUrl(dataUrl);
          uploadedUrls.push(url);
        }

        const st = {};
        for (const s of sz) {
          st[`${colName}|${s}`] = initQty;
        }

        const id = `p-${Date.now()}`;
        const prodDoc = {
          id,
          n,
          cat,
          p,
          op,
          m,
          d,
          sz,
          cols: [[colName, colHex, uploadedUrls]],
          st,
          ad,
          pre,
          eta: "",
          on: 1,
          sg: {},
          gi: ""
        };

        await syncChanges({
          reason: `إضافة موديل جديد: ${n}`,
          changes: [{ c: "P", id, d: prodDoc }]
        });
      } catch (err) {
        toast(err.message || "خطأ في حفظ الموديل");
        if (btn) btn.disabled = false;
      }
    });
  }

  window.__toggleProdOn = async (pid) => {
    const prod = state.data.P.find((x) => String(x.id) === String(pid));
    if (!prod) return;
    const nextOn = Number(prod.on) === 1 ? 0 : 1;
    await syncChanges({
      reason: `تغيير حالة ظهور الموديل ${prod.n}`,
      changes: [{ c: "P", id: String(pid), d: { ...prod, on: nextOn } }]
    });
  };

  window.__deleteProd = async (pid) => {
    const prod = state.data.P.find((x) => String(x.id) === String(pid));
    if (!prod) return;
    await syncChanges({
      reason: `حذف الموديل ${prod.n}`,
      changes: [{ c: "P", id: String(pid), op: "delete" }]
    });
  };

  function renderAccountingAndMoreTab() {
    const expSum = state.data.EXP.reduce((s, x) => s + Number(x.a || 0), 0);
    const incSum = state.data.INC.reduce((s, x) => s + Number(x.a || 0), 0);
    const supPaySum = state.data.PAY.reduce((s, x) => s + Number(x.a || 0), 0);

    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px">
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">إيرادات إضافية</div><strong style="font-size:18px;color:var(--ok)">${incSum} ${esc(curr())}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">إجمالي المصروفات</div><strong style="font-size:18px;color:var(--er)">${expSum} ${esc(curr())}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">مدفوعات الموردين</div><strong style="font-size:18px">${supPaySum} ${esc(curr())}</strong></div>
        <div class="card-box" style="margin:0"><div style="font-size:12px;color:var(--mu)">قائمة الانتظار</div><strong style="font-size:18px">${state.data.WAIT.length}</strong></div>
      </div>

      <div class="card-box">
        <h3 style="margin:0 0 10px">تسجيل مصروف أو إيراد</h3>
        <form id="fin-entry-form" style="display:flex;gap:8px;flex-wrap:wrap">
          <select class="select" id="fin-type" style="max-width:160px">
            <option value="EXP">مصروف</option>
            <option value="INC">إيراد إضافي</option>
          </select>
          <input type="text" class="input" id="fin-cat" placeholder="البند (إعلانات، خامات، تغليف...)" style="max-width:220px">
          <input type="number" class="input" id="fin-amt" required placeholder="المبلغ" style="max-width:140px">
          <input type="text" class="input" id="fin-note" placeholder="ملاحظة" style="flex:1;min-width:180px">
          <button type="submit" class="pb" style="width:auto">إضافة</button>
        </form>
      </div>

      <div class="card-box table-wrap">
        <h3 style="margin:0 0 10px">سجل المصروفات والإيرادات</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr>
              <th style="border:1px solid var(--ln);padding:8px">النوع</th>
              <th style="border:1px solid var(--ln);padding:8px">التاريخ</th>
              <th style="border:1px solid var(--ln);padding:8px">البند</th>
              <th style="border:1px solid var(--ln);padding:8px">المبلغ</th>
              <th style="border:1px solid var(--ln);padding:8px">ملاحظة</th>
            </tr>
          </thead>
          <tbody>
            ${[
              ...state.data.EXP.map((x) => ({ ...x, _k: "مصروف" })),
              ...state.data.INC.map((x) => ({ ...x, _k: "إيراد" }))
            ].map((row) => `
              <tr>
                <td style="border:1px solid var(--ln);padding:8px">${esc(row._k)}</td>
                <td style="border:1px solid var(--ln);padding:8px">${esc(row.dt || "")}</td>
                <td style="border:1px solid var(--ln);padding:8px">${esc(row.c || "")}</td>
                <td style="border:1px solid var(--ln);padding:8px;font-weight:800">${Number(row.a || 0)} ${esc(curr())}</td>
                <td style="border:1px solid var(--ln);padding:8px">${esc(row.n || "")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function bindAccountingEvents() {
    document.getElementById("fin-entry-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const kind = document.getElementById("fin-type")?.value || "EXP";
      const c = document.getElementById("fin-cat")?.value.trim() || (kind === "EXP" ? "أخرى" : "بيع في المحل");
      const a = Number(document.getElementById("fin-amt")?.value || 0);
      const n = document.getElementById("fin-note")?.value.trim() || "";
      if (!a) return;
      const id = `${kind.toLowerCase()}-${Date.now()}`;
      const doc = {
        id,
        dt: new Date().toISOString().slice(0, 10),
        c,
        a,
        n
      };
      await syncChanges({
        reason: `إضافة ${kind === "EXP" ? "مصروف" : "إيراد"} بقيمة ${a}`,
        changes: [{ c: kind, id, d: doc }]
      });
    });
  }

  function renderSettingsAndBackupTab() {
    const S = state.data.S || {};
    return `
      <div class="card-box">
        <h3 style="margin:0 0 10px">إعدادات المتجر</h3>
        <form id="settings-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
          <input type="text" class="input" id="s-storeName" value="${esc(S.storeName || "MERAL")}" placeholder="اسم المتجر">
          <input type="text" class="input" id="s-tagEn" value="${esc(S.tagEn || "Beauty in Style")}" placeholder="الشعار الإنجليزي">
          <input type="text" class="input" id="s-currency" value="${esc(S.currency || "ج")}" placeholder="العملة">
          <input type="text" class="input" id="s-wa" value="${esc(S.wa || "")}" placeholder="واتساب الإدارة">
          <input type="text" class="input" id="s-ph" value="${esc(S.ph || "")}" placeholder="رقم الهاتف">
          <input type="text" class="input" id="s-pixel" value="${esc(S.pixel || "")}" placeholder="Facebook Pixel ID">
          <input type="text" class="input" id="s-ann" value="${esc(S.ann || "")}" placeholder="شريط الإعلانات العلوي" style="grid-column:1 / -1">
          <input type="text" class="input" id="s-hd" value="${esc(S.hd || "")}" placeholder="العنوان الرئيسي">
          <input type="text" class="input" id="s-hs" value="${esc(S.hs || "")}" placeholder="النص الفرعي">
          <button type="submit" class="pb" style="grid-column:1 / -1">حفظ الإعدادات</button>
        </form>
      </div>

      <div class="card-box">
        <h3 style="margin:0 0 10px">النسخ الاحتياطي وتغيير كلمة السر</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <button type="button" class="sb" onclick="window.__downloadBackup()">تحميل نسخة احتياطية JSON</button>
          <input type="password" class="input" id="new-pw-inp" placeholder="كلمة سر جديدة" style="max-width:200px">
          <button type="button" class="sb" onclick="window.__changeAdminPw()">تغيير كلمة السر</button>
        </div>
        <div>
          <h4 style="margin:8px 0">آخر السجلات (${state.data.LOG.length})</h4>
          ${state.data.LOG.slice(0, 15).map((l) => `
            <div style="padding:6px 0;border-bottom:1px solid var(--ln);font-size:12px">
              <strong>${esc(l.t || "")}</strong> — <span style="color:var(--mu)">${esc(l.dt || "")}</span>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  function bindSettingsEvents() {
    document.getElementById("settings-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nextS = {
        ...state.data.S,
        storeName: document.getElementById("s-storeName")?.value.trim() || "MERAL",
        tagEn: document.getElementById("s-tagEn")?.value.trim() || "Beauty in Style",
        currency: document.getElementById("s-currency")?.value.trim() || "ج",
        wa: document.getElementById("s-wa")?.value.trim() || "",
        ph: document.getElementById("s-ph")?.value.trim() || "",
        pixel: document.getElementById("s-pixel")?.value.trim() || "",
        ann: document.getElementById("s-ann")?.value.trim() || "",
        hd: document.getElementById("s-hd")?.value.trim() || "",
        hs: document.getElementById("s-hs")?.value.trim() || ""
      };
      await syncChanges({
        reason: "تحديث إعدادات المتجر",
        S: nextS
      });
    });
  }

  window.__downloadBackup = () => {
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `meral-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  window.__changeAdminPw = async () => {
    const pw = document.getElementById("new-pw-inp")?.value || "";
    if (pw.length < 4) {
      toast("كلمة السر قصيرة");
      return;
    }
    const r = await api("/api/admin/pw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw })
    });
    if (r.ok) {
      toast("تم تغيير كلمة السر");
      document.getElementById("new-pw-inp").value = "";
    } else {
      toast("تعذر تغيير كلمة السر");
    }
  };

  function render() {
    const app = document.getElementById("app");
    if (!app) return;

    const tabs = [
      { id: "orders", label: `الطلبات (${state.data.O.length})` },
      { id: "products", label: `الموديلات والمخزون (${state.data.P.length})` },
      { id: "accounting", label: "الحسابات والمصاريف" },
      { id: "settings", label: "الإعدادات والنسخ الاحتياطي" }
    ];

    let tabBody = "";
    if (state.tab === "orders") tabBody = renderOrdersTab();
    else if (state.tab === "products") tabBody = renderProductsTab();
    else if (state.tab === "accounting") tabBody = renderAccountingAndMoreTab();
    else tabBody = renderSettingsAndBackupTab();

    app.innerHTML = `
      <header class="site-header">
        <div class="header-inner">
          <div class="header-row-1">
            <div class="brand-box">
              <div>
                <div class="brand-name-ar">لوحة إدارة ${esc(state.data.S?.storeName || "MERAL")}</div>
                <div class="brand-tag-en">Admin Control Panel</div>
              </div>
            </div>
            <div class="header-actions">
              <a class="sb" style="text-decoration:none" href="/" target="_blank">فتح المتجر</a>
              <button type="button" class="sb" id="adm-logout-btn">خروج</button>
            </div>
          </div>
        </div>
        <div class="cat-tabs">
          ${tabs.map((t) => `<button type="button" class="tab-pill ${state.tab === t.id ? "active" : ""}" data-adm-tab="${t.id}">${esc(t.label)}</button>`).join("")}
        </div>
      </header>
      <main class="container">${tabBody}</main>
    `;

    document.querySelectorAll("[data-adm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tab = btn.getAttribute("data-adm-tab");
        render();
      });
    });

    document.getElementById("adm-logout-btn")?.addEventListener("click", () => {
      state.token = "";
      sessionStorage.removeItem("meral_adm_tok");
      renderLogin();
    });

    if (state.tab === "products") bindProductsEvents();
    if (state.tab === "accounting") bindAccountingEvents();
    if (state.tab === "settings") bindSettingsEvents();
  }

  (async function init() {
    const app = document.getElementById("app");
    if (app) app.innerHTML = `<div class="container"><div class="card-box" style="text-align:center">جاري التحقق من الجلسة…</div></div>`;
    try {
      await loadAll();
      render();
    } catch {
      renderLogin();
    }
  })();
})();
