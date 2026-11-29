const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Pool } = require("pg");

const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const INIT_PW = process.env.INIT_PW || "";

if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const GOVERNORATES_EGP = {
  "القاهرة": 60,
  "الجيزة": 60,
  "القليوبية": 70,
  "الإسكندرية": 75,
  "البحيرة": 80,
  "الغربية": 80,
  "المنوفية": 80,
  "الدقهلية": 80,
  "الشرقية": 80,
  "كفر الشيخ": 85,
  "دمياط": 85,
  "بورسعيد": 85,
  "الإسماعيلية": 85,
  "السويس": 85,
  "الفيوم": 90,
  "بني سويف": 90,
  "المنيا": 95,
  "أسيوط": 100,
  "سوهاج": 100,
  "قنا": 110,
  "الأقصر": 115,
  "أسوان": 120,
  "البحر الأحمر": 120,
  "مطروح": 120,
  "الوادي الجديد": 130,
  "شمال سيناء": 130,
  "جنوب سيناء": 130
};

const DEFAULT_SETTINGS = {
  storeName: "MERAL",
  tagEn: "Beauty in Style",
  logoUrl: "",
  currency: "ج",
  wa: "",
  ph: "",
  shp: 1,
  co: "",
  ab: "",
  low: 2,
  hd: "أهلاً بكِ في متجر MERAL",
  hs: "أناقة تليق بكِ في كل يوم",
  pol: "",
  msg: "أهلاً {الاسم} ✨\nتم تسجيل طلبك رقم #{رقم_الفاتورة} في {اسم_المتجر}\n\n{ملخص_الفاتورة}\n\nرابط الفاتورة: {رابط_الفاتورة}",
  catT: ["عبايات", "فساتين", "أطقم", "كاجوال"],
  fb: "",
  ig: "",
  pixel: "",
  whyT: "خامات مختارة بعناية | راحة وأناقة في اللبس اليومي\nمقاسات مدروسة | جدول مقاسات واضح يساعدك تختاري صح\nتأكيد ومتابعة | مراجعة الطلب وتأكيده قبل الشحن",
  faqT: "إزاي أختار المقاس المناسب؟ | راجعي جدول المقاسات أو اكتبي وزنك وطولك ومقاس صدرك في الملاحظات\nالشحن بياخد قد إيه؟ | يختلف حسب المحافظة ويظهر لك سعر الشحن قبل تأكيد الطلب\nهل يمكن المعاينة قبل الدفع؟ | حسب تعليمات شركة الشحن في محافظتك",
  priv: "نستخدم بياناتك لإتمام وتوصيل طلبك فقط ولا نشاركها مع أي طرف غير معني بالتوصيل.",
  ret: "يتم مراجعة طلبات الاستبدال أو الاسترجاع وفق سياسة المتجر وحالة المنتج.",
  rs: "تأكيد الطلب يتم بوضوح كامل والسعر النهائي ظاهر أمامك قبل الإرسال.",
  cn: "أوافق على بيانات الطلب والشروط المعلنة.",
  ann: "",
  bns: 5,
  bnAuto: true,
  banners: [],
  G: { ...GOVERNORATES_EGP },
  GC: { ...GOVERNORATES_EGP },
  pay: [
    { id: "cod", name: "الدفع عند الاستلام", active: true, note: "", needDeposit: false, depositAmount: 0 },
    { id: "instapay", name: "إنستا باي / محفظة", active: false, note: "", needDeposit: false, depositAmount: 0 }
  ],
  ect: ["إعلانات فيسبوك", "مرتبات", "أكياس وتغليف", "شحن", "إيجار", "أخرى", "سحب شخصي"],
  ict: ["بيع في المحل", "دفعة مقدمة", "أخرى"],
  lb: ""
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req, limitBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function hashPassword(pw, salt) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(pw), s, 64).toString("hex");
  return `${s}:${hash}`;
}

function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, key] = stored.split(":");
  const derived = crypto.scryptSync(String(pw), salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signToken(payloadObj) {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const data = Buffer.from(JSON.stringify({ ...payloadObj, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", DATABASE_URL).update(data).digest("base64url");
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [data, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", DATABASE_URL).update(data).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function getKv(client, k, fallback) {
  const r = await client.query("SELECT v FROM kv WHERE k = $1", [k]);
  if (!r.rows.length) return fallback;
  return r.rows[0].v;
}

async function setKv(client, k, v) {
  await client.query(
    "INSERT INTO kv (k, v) VALUES ($1, $2::jsonb) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v",
    [k, JSON.stringify(v)]
  );
}

async function bootstrapDb() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(918273645)");
    await client.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));

    const existingSettings = await getKv(client, "settings", null);
    if (!existingSettings) {
      await setKv(client, "settings", DEFAULT_SETTINGS);
    }

    const existingAuth = await getKv(client, "auth", null);
    if (!existingAuth && INIT_PW) {
      await setKv(client, "auth", { pwHash: hashPassword(INIT_PW) });
    }

    const existingSeq = await getKv(client, "order_seq", null);
    if (existingSeq === null || existingSeq === undefined) {
      await setKv(client, "order_seq", 1000);
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

function normalizePhone(raw) {
  let s = String(raw || "").replace(/\D+/g, "");
  if (s.startsWith("0020")) s = s.slice(4);
  else if (s.startsWith("20") && s.length >= 12) s = s.slice(2);
  if (s.length === 10 && s.startsWith("1")) s = "0" + s;
  return s;
}

function diffObjects(before, after, prefix = "") {
  const changes = [];
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) {
    if (k === "tk" || k === "sd") continue;
    const p = prefix ? `${prefix}.${k}` : k;
    const v1 = before ? before[k] : undefined;
    const v2 = after ? after[k] : undefined;
    if (JSON.stringify(v1) === JSON.stringify(v2)) continue;
    if (v1 && v2 && typeof v1 === "object" && typeof v2 === "object" && !Array.isArray(v1) && !Array.isArray(v2)) {
      changes.push(...diffObjects(v1, v2, p));
    } else {
      changes.push(`${p}: ${JSON.stringify(v1 ?? "")} -> ${JSON.stringify(v2 ?? "")}`);
    }
  }
  return changes;
}

function getCairoDateStr() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function isAdminAuthorized(req) {
  const authHeader = req.headers["authorization"] || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const cookieHeader = req.headers["cookie"] || "";
  const cookieMatch = cookieHeader.match(/(?:^|;\s*)meral_adm=([^;]+)/);
  const cookieTok = cookieMatch ? decodeURIComponent(cookieMatch[1]) : "";
  const parsed = verifyToken(bearer || cookieTok);
  return Boolean(parsed && parsed.role === "admin");
}

function serveStatic(req, res, pathname) {
  let filePath;
  if (pathname === "/" || pathname === "/index.html") {
    filePath = path.join(PUBLIC_DIR, "index.html");
  } else if (pathname === "/admin" || pathname === "/admin/") {
    filePath = path.join(PUBLIC_DIR, "admin.html");
  } else if (pathname.startsWith("/a/")) {
    filePath = path.join(PUBLIC_DIR, pathname.slice(1));
  } else {
    return false;
  }

  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR))) {
    res.writeHead(403);
    res.end("Forbidden");
    return true;
  }

  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return false;
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  const content = fs.readFileSync(resolved);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": content.length
  });
  res.end(content);
  return true;
}

async function handleApi(req, res, pathname, urlObj) {
  const method = req.method || "GET";

  // 1. GET /api/store
  if (method === "GET" && pathname === "/api/store") {
    const client = await pool.connect();
    try {
      const S = await getKv(client, "settings", DEFAULT_SETTINGS);
      const pRows = await client.query("SELECT d FROM docs WHERE c = 'P' ORDER BY ts DESC");
      const P = pRows.rows.map((r) => r.d).filter((p) => Number(p.on) === 1);
      const oRows = await client.query("SELECT d FROM docs WHERE c = 'O'");
      const riskyPhones = new Set();
      for (const row of oRows.rows) {
        const o = row.d || {};
        if (o.st === "مرتجع - ما دفعتش الشحن") {
          for (const ph of [o.ph, o.p2, o.wa]) {
            const np = normalizePhone(ph);
            if (np) riskyPhones.add(np);
          }
        }
      }
      return sendJson(res, 200, {
        S,
        P,
        riskyPhones: Array.from(riskyPhones)
      });
    } finally {
      client.release();
    }
  }

  // 2. GET /api/img/:id
  if (method === "GET" && pathname.startsWith("/api/img/")) {
    const imgId = pathname.slice("/api/img/".length).trim();
    if (!imgId) return sendJson(res, 400, { error: "Missing image id" });
    const client = await pool.connect();
    try {
      const r = await client.query("SELECT mime, b FROM imgs WHERE id = $1", [imgId]);
      if (!r.rows.length) {
        res.writeHead(404);
        return res.end("Not found");
      }
      const { mime, b } = r.rows[0];
      res.writeHead(200, {
        "Content-Type": mime,
        "Content-Length": b.length,
        "Cache-Control": "public, max-age=31536000, immutable"
      });
      res.end(b);
      return;
    } finally {
      client.release();
    }
  }

  // 3. POST /api/upload
  if (method === "POST" && pathname === "/api/upload") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    let dataBuf = raw;
    let mime = req.headers["x-mime"] || "image/jpeg";
    if ((req.headers["content-type"] || "").includes("application/json")) {
      const parsed = JSON.parse(raw.toString("utf8") || "{}");
      mime = parsed.mime || mime;
      const base64Str = String(parsed.base64 || "").replace(/^data:[^;]+;base64,/, "");
      dataBuf = Buffer.from(base64Str, "base64");
    }
    if (!dataBuf || !dataBuf.length) return sendJson(res, 400, { error: "Empty image" });
    const id = crypto.randomBytes(10).toString("hex");
    const client = await pool.connect();
    try {
      await client.query("INSERT INTO imgs (id, mime, b) VALUES ($1, $2, $3)", [id, mime, dataBuf]);
      return sendJson(res, 200, { id, url: `/api/img/${id}` });
    } finally {
      client.release();
    }
  }

  // 4. POST /api/order
  if (method === "POST" && pathname === "/api/order") {
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const items = Array.isArray(body.it) ? body.it : [];
    if (!items.length || !body.nm || !body.ph || !body.g || !body.ad) {
      return sendJson(res, 400, { error: "بيانات الطلب غير مكتملة" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(918273645)");

      const S = await getKv(client, "settings", DEFAULT_SETTINGS);
      const govName = String(body.g || "").trim();
      const shippingFee = Number((S.G && S.G[govName] !== undefined) ? S.G[govName] : (GOVERNORATES_EGP[govName] || 70));
      const companyCost = Number((S.GC && S.GC[govName] !== undefined) ? S.GC[govName] : shippingFee);

      const verifiedItems = [];
      for (const it of items) {
        const pid = String(it.pid || "");
        const col = String(it.c || "").trim();
        const sz = String(it.s || "").trim();
        const qty = Math.max(1, Number(it.q || 1));

        const pRes = await client.query("SELECT d FROM docs WHERE c = 'P' AND id = $1", [pid]);
        if (!pRes.rows.length) {
          await client.query("ROLLBACK");
          return sendJson(res, 400, { error: "أحد المنتجات غير متاح" });
        }
        const prod = pRes.rows[0].d;
        const stKey = `${col}|${sz}`;
        const available = Number((prod.st && prod.st[stKey]) || 0);

        if (!prod.pre && available < qty) {
          await client.query("ROLLBACK");
          return sendJson(res, 400, { error: `الكمية غير متوفرة لـ ${prod.n} (${col} - ${sz})` });
        }

        prod.st = { ...(prod.st || {}) };
        prod.st[stKey] = Math.max(0, available - qty);
        await client.query(
          "UPDATE docs SET d = $1::jsonb, ts = (extract(epoch from now())*1000)::bigint WHERE c = 'P' AND id = $2",
          [JSON.stringify(prod), pid]
        );

        verifiedItems.push({
          pid: prod.id,
          c: col,
          s: sz,
          q: qty,
          p: Number(prod.p || 0)
        });
      }

      const seqRaw = Number(await getKv(client, "order_seq", 1000));
      const nextOrderId = seqRaw + 1;
      await setKv(client, "order_seq", nextOrderId);

      const tk = crypto.randomBytes(12).toString("hex");
      const todayCairo = getCairoDateStr();
      const orderDoc = {
        id: nextOrderId,
        no: "",
        dt: todayCairo,
        nm: String(body.nm || "").trim(),
        ph: String(body.ph || "").trim(),
        p2: String(body.p2 || "").trim(),
        wa: String(body.wa || body.ph || "").trim(),
        g: govName,
        ad: String(body.ad || "").trim(),
        w: String(body.w || "").trim(),
        h: String(body.h || "").trim(),
        ch: String(body.ch || "").trim(),
        pay: String(body.pay || "الدفع عند الاستلام").trim(),
        dep: body.ref ? "pending" : "",
        ref: String(body.ref || "").trim(),
        src: String(body.src || "فيسبوك").trim(),
        it: verifiedItems,
        sh: shippingFee,
        sc: companyCost,
        st: "جديد",
        cd: "",
        sd: todayCairo,
        ed: false,
        tk,
        imp: "",
        dd: false,
        nt: String(body.nt || "").trim()
      };

      await client.query(
        "INSERT INTO docs (c, id, d, ts) VALUES ('O', $1, $2::jsonb, (extract(epoch from now())*1000)::bigint)",
        [String(nextOrderId), JSON.stringify(orderDoc)]
      );

      await client.query("COMMIT");
      return sendJson(res, 200, {
        ok: true,
        id: nextOrderId,
        tk,
        sh: shippingFee,
        order: orderDoc
      });
    } catch (err) {
      await client.query("ROLLBACK");
      return sendJson(res, 500, { error: err.message || "خطأ في تسجيل الطلب" });
    } finally {
      client.release();
    }
  }

  // 5. POST /api/wait
  if (method === "POST" && pathname === "/api/wait") {
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    if (!body.pid || !body.ph) {
      return sendJson(res, 400, { error: "المنتج ورقم الموبايل مطلوبان" });
    }
    const id = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const doc = {
      id,
      pid: body.pid,
      c: String(body.c || "").trim(),
      s: String(body.s || "").trim(),
      nm: String(body.nm || "").trim(),
      ph: String(body.ph || "").trim(),
      wa: String(body.wa || body.ph || "").trim(),
      dt: getCairoDateStr()
    };
    const client = await pool.connect();
    try {
      await client.query(
        "INSERT INTO docs (c, id, d, ts) VALUES ('WAIT', $1, $2::jsonb, (extract(epoch from now())*1000)::bigint)",
        [id, JSON.stringify(doc)]
      );
      return sendJson(res, 200, { ok: true, id });
    } finally {
      client.release();
    }
  }

  // 6. GET /api/invoice/:tk
  if (method === "GET" && pathname.startsWith("/api/invoice/")) {
    const tk = pathname.slice("/api/invoice/".length).trim();
    if (!tk) return sendJson(res, 404, { error: "Invoice not found" });
    const client = await pool.connect();
    try {
      const r = await client.query("SELECT d FROM docs WHERE c = 'O' AND d->>'tk' = $1", [tk]);
      if (!r.rows.length) return sendJson(res, 404, { error: "Invoice not found" });
      const o = r.rows[0].d;
      const S = await getKv(client, "settings", DEFAULT_SETTINGS);
      const pRows = await client.query("SELECT id, d FROM docs WHERE c = 'P'");
      const prodMap = {};
      for (const pr of pRows.rows) {
        prodMap[String(pr.id)] = pr.d.n;
      }
      return sendJson(res, 200, {
        order: o,
        storeName: S.storeName || "MERAL",
        currency: S.currency || "ج",
        prodMap
      });
    } finally {
      client.release();
    }
  }

  // 7. POST /api/login
  if (method === "POST" && pathname === "/api/login") {
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const pw = String(body.password || "");
    const client = await pool.connect();
    try {
      let auth = await getKv(client, "auth", null);
      if (!auth && INIT_PW) {
        auth = { pwHash: hashPassword(INIT_PW) };
        await setKv(client, "auth", auth);
      }
      if (!auth || !verifyPassword(pw, auth.pwHash)) {
        return sendJson(res, 401, { error: "كلمة السر غير صحيحة" });
      }
      const token = signToken({ role: "admin" });
      res.setHeader("Set-Cookie", `meral_adm=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 86400}`);
      return sendJson(res, 200, { ok: true, token });
    } finally {
      client.release();
    }
  }

  // 8. GET /api/admin/all
  if (method === "GET" && pathname === "/api/admin/all") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const client = await pool.connect();
    try {
      const S = await getKv(client, "settings", DEFAULT_SETTINGS);
      const cols = ["P", "O", "SUP", "PAY", "SRT", "EXP", "INC", "WAIT", "LOG"];
      const out = { S };
      for (const c of cols) {
        const orderBy = c === "LOG" ? "ORDER BY ts DESC" : "ORDER BY ts DESC";
        const r = await client.query(`SELECT d FROM docs WHERE c = $1 ${orderBy}`, [c]);
        out[c] = r.rows.map((row) => row.d);
      }
      return sendJson(res, 200, out);
    } finally {
      client.release();
    }
  }

  // 9. POST /api/admin/sync
  if (method === "POST" && pathname === "/api/admin/sync") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const reason = String(body.reason || "تعديل من لوحة الإدارة").trim();
    const changes = Array.isArray(body.changes) ? body.changes : [];
    const stockDeltas = Array.isArray(body.stockDeltas) ? body.stockDeltas : [];
    const nextSettings = body.S;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(918273645)");

      const logDetails = [];

      if (nextSettings && typeof nextSettings === "object") {
        const prevS = await getKv(client, "settings", DEFAULT_SETTINGS);
        const mergedS = { ...DEFAULT_SETTINGS, ...nextSettings };
        await setKv(client, "settings", mergedS);
        const sDiffs = diffObjects(prevS, mergedS, "S");
        if (sDiffs.length) logDetails.push(...sDiffs);
      }

      for (const deltaObj of stockDeltas) {
        const pid = String(deltaObj.pid || "");
        const col = String(deltaObj.c || "");
        const sz = String(deltaObj.s || "");
        const dQty = Number(deltaObj.delta || 0);
        if (!pid || !col || !sz || !dQty) continue;

        const pRes = await client.query("SELECT d FROM docs WHERE c = 'P' AND id = $1", [pid]);
        if (pRes.rows.length) {
          const prod = pRes.rows[0].d;
          const key = `${col}|${sz}`;
          const oldVal = Number((prod.st && prod.st[key]) || 0);
          const newVal = Math.max(0, oldVal + dQty);
          prod.st = { ...(prod.st || {}), [key]: newVal };
          await client.query(
            "UPDATE docs SET d = $1::jsonb, ts = (extract(epoch from now())*1000)::bigint WHERE c = 'P' AND id = $2",
            [JSON.stringify(prod), pid]
          );
          logDetails.push(`مخزون ${prod.n} (${key}): ${oldVal} -> ${newVal}`);
        }
      }

      for (const ch of changes) {
        const c = String(ch.c || "");
        const id = String(ch.id || "");
        if (!c || !id) continue;

        if (ch.op === "delete") {
          const prevRes = await client.query("SELECT d FROM docs WHERE c = $1 AND id = $2", [c, id]);
          await client.query("DELETE FROM docs WHERE c = $1 AND id = $2", [c, id]);
          if (prevRes.rows.length) {
            logDetails.push(`حذف ${c}#${id}: ${JSON.stringify(prevRes.rows[0].d)}`);
          }
        } else {
          const prevRes = await client.query("SELECT d FROM docs WHERE c = $1 AND id = $2", [c, id]);
          const beforeDoc = prevRes.rows.length ? prevRes.rows[0].d : null;
          const afterDoc = ch.d || {};
          await client.query(
            "INSERT INTO docs (c, id, d, ts) VALUES ($1, $2, $3::jsonb, (extract(epoch from now())*1000)::bigint) ON CONFLICT (c, id) DO UPDATE SET d = EXCLUDED.d, ts = EXCLUDED.ts",
            [c, id, JSON.stringify(afterDoc)]
          );
          if (!beforeDoc) {
            logDetails.push(`إضافة ${c}#${id}`);
          } else {
            logDetails.push(...diffObjects(beforeDoc, afterDoc, `${c}#${id}`));
          }
        }
      }

      if (logDetails.length || reason !== "تعديل من لوحة الإدارة") {
        const logId = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        const logDoc = {
          id: logId,
          t: reason,
          r: reason,
          dt: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }),
          d: logDetails.slice(0, 60)
        };
        await client.query(
          "INSERT INTO docs (c, id, d, ts) VALUES ('LOG', $1, $2::jsonb, (extract(epoch from now())*1000)::bigint)",
          [logId, JSON.stringify(logDoc)]
        );
      }

      await client.query("COMMIT");
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      await client.query("ROLLBACK");
      return sendJson(res, 500, { error: err.message || "Sync failed" });
    } finally {
      client.release();
    }
  }

  // 10. POST /api/admin/verify
  if (method === "POST" && pathname === "/api/admin/verify") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const client = await pool.connect();
    try {
      const auth = await getKv(client, "auth", null);
      if (!auth || !verifyPassword(String(body.password || ""), auth.pwHash)) {
        return sendJson(res, 401, { ok: false, error: "كلمة السر غير صحيحة" });
      }
      return sendJson(res, 200, { ok: true });
    } finally {
      client.release();
    }
  }

  // 11. POST /api/admin/pw
  if (method === "POST" && pathname === "/api/admin/pw") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const nextPw = String(body.password || "");
    if (nextPw.length < 4) return sendJson(res, 400, { error: "كلمة السر قصيرة" });
    const client = await pool.connect();
    try {
      await setKv(client, "auth", { pwHash: hashPassword(nextPw) });
      return sendJson(res, 200, { ok: true });
    } finally {
      client.release();
    }
  }

  // 12. POST /api/admin/invtoken
  if (method === "POST" && pathname === "/api/admin/invtoken") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const oid = String(body.id || "");
    const client = await pool.connect();
    try {
      const r = await client.query("SELECT d FROM docs WHERE c = 'O' AND id = $1", [oid]);
      if (!r.rows.length) return sendJson(res, 404, { error: "Order not found" });
      const ord = r.rows[0].d;
      const tk = ord.tk || crypto.randomBytes(12).toString("hex");
      ord.tk = tk;
      await client.query("UPDATE docs SET d = $1::jsonb WHERE c = 'O' AND id = $2", [JSON.stringify(ord), oid]);
      const proto = req.headers["x-forwarded-proto"] || "http";
      const host = req.headers["host"] || `localhost:${PORT}`;
      return sendJson(res, 200, { ok: true, tk, url: `${proto}://${host}/i/${tk}` });
    } finally {
      client.release();
    }
  }

  // 13. POST /api/admin/restore
  if (method === "POST" && pathname === "/api/admin/restore") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const backup = body.backup || {};
    const reason = String(body.reason || "استعادة نسخة احتياطية").trim();

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(918273645)");
      await client.query("DELETE FROM docs");

      const cols = ["P", "O", "SUP", "PAY", "SRT", "EXP", "INC", "WAIT", "LOG"];
      for (const c of cols) {
        const arr = Array.isArray(backup[c]) ? backup[c] : [];
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i];
          const docId = String(item.id || item._i || i + 1);
          await client.query(
            "INSERT INTO docs (c, id, d, ts) VALUES ($1, $2, $3::jsonb, $4)",
            [c, docId, JSON.stringify(item), Date.now() - i]
          );
        }
      }

      if (backup.S && typeof backup.S === "object") {
        await setKv(client, "settings", { ...DEFAULT_SETTINGS, ...backup.S });
      }

      const maxOrderId = (Array.isArray(backup.O) ? backup.O : []).reduce(
        (m, o) => Math.max(m, Number(o.id || 0)),
        1000
      );
      await setKv(client, "order_seq", Math.max(1000, maxOrderId));

      const logId = `${Date.now()}-restore`;
      await client.query(
        "INSERT INTO docs (c, id, d, ts) VALUES ('LOG', $1, $2::jsonb, (extract(epoch from now())*1000)::bigint)",
        [
          logId,
          JSON.stringify({
            id: logId,
            t: "استعادة نسخة احتياطية",
            r: reason,
            dt: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }),
            d: ["تمت استعادة البيانات من ملف النسخة الاحتياطية"]
          })
        ]
      );

      await client.query("COMMIT");
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      await client.query("ROLLBACK");
      return sendJson(res, 500, { error: err.message || "Restore failed" });
    } finally {
      client.release();
    }
  }

  // 14. POST /api/admin/wipe
  if (method === "POST" && pathname === "/api/admin/wipe") {
    if (!isAdminAuthorized(req)) return sendJson(res, 401, { error: "Unauthorized" });
    const raw = await readBody(req);
    const body = JSON.parse(raw.toString("utf8") || "{}");
    if (String(body.reason || "").trim() !== "مسح") {
      return sendJson(res, 400, { error: "يجب كتابة مسح" });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(918273645)");
      await client.query("DELETE FROM docs WHERE c IN ('P', 'O', 'SUP', 'PAY', 'SRT', 'EXP', 'INC', 'WAIT')");
      await setKv(client, "order_seq", 1000);
      const logId = `${Date.now()}-wipe`;
      await client.query(
        "INSERT INTO docs (c, id, d, ts) VALUES ('LOG', $1, $2::jsonb, (extract(epoch from now())*1000)::bigint)",
        [
          logId,
          JSON.stringify({
            id: logId,
            t: "محو كل البيانات",
            r: "مسح",
            dt: new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo" }),
            d: ["تم مسح المنتجات والطلبات والحسابات والمخزون"]
          })
        ]
      );
      await client.query("COMMIT");
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      await client.query("ROLLBACK");
      return sendJson(res, 500, { error: err.message || "Wipe failed" });
    } finally {
      client.release();
    }
  }

  return sendJson(res, 404, { error: "Not found" });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = urlObj.pathname;

    if (pathname.startsWith("/api/")) {
      return await handleApi(req, res, pathname, urlObj);
    }

    if (pathname.startsWith("/i/")) {
      const tk = pathname.slice("/i/".length).trim();
      const client = await pool.connect();
      try {
        const r = await client.query("SELECT d FROM docs WHERE c = 'O' AND d->>'tk' = $1", [tk]);
        if (!r.rows.length) {
          res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
          return res.end("<h1>الفاتورة غير موجودة</h1>");
        }
        const o = r.rows[0].d;
        const S = await getKv(client, "settings", DEFAULT_SETTINGS);
        const pRows = await client.query("SELECT id, d FROM docs WHERE c = 'P'");
        const prodMap = {};
        for (const pr of pRows.rows) prodMap[String(pr.id)] = pr.d.n;
        const itemsHtml = (Array.isArray(o.it) ? o.it : [])
          .map((it) => {
            const pName = prodMap[String(it.pid)] || "موديل";
            return `<tr><td>${pName}</td><td>${it.c || ""}</td><td>${it.s || ""}</td><td>${it.q || 1}</td><td>${it.p || 0} ${S.currency || "ج"}</td></tr>`;
          })
          .join("");
        const itemsSum = (Array.isArray(o.it) ? o.it : []).reduce((s, it) => s + Number(it.q || 0) * Number(it.p || 0), 0);
        const totalAll = itemsSum + Number(o.sh || 0);

        const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>فاتورة #${o.id} — ${S.storeName || "MERAL"}</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#faf7f2;color:#231b15;margin:0;padding:20px}
    .box{max-width:600px;margin:0 auto;background:#fff;border:1px solid #e6ddd0;border-radius:14px;padding:20px}
    table{width:100%;border-collapse:collapse;margin:14px 0}
    th,td{border:1px solid #e6ddd0;padding:8px;text-align:right;font-size:14px}
    .btn{display:inline-block;margin-top:12px;padding:10px 16px;background:#8c5a2b;color:#fff;text-decoration:none;border-radius:8px;font-weight:700}
    @media print{.btn{display:none}}
  </style>
</head>
<body>
  <div class="box">
    <h2>${S.storeName || "MERAL"} — فاتورة #${o.id}</h2>
    <div>التاريخ: ${o.dt || ""} · الحالة: <strong>${o.st || ""}</strong></div>
    <div>العميلة: <strong>${o.nm || ""}</strong> — ${o.ph || ""}</div>
    <div>العنوان: ${o.g || ""} — ${o.ad || ""}</div>
    <table>
      <thead><tr><th>المنتج</th><th>اللون</th><th>المقاس</th><th>الكمية</th><th>السعر</th></tr></thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div>القطع: <strong>${itemsSum} ${S.currency || "ج"}</strong></div>
    <div>الشحن: <strong>${Number(o.sh || 0)} ${S.currency || "ج"}</strong></div>
    <div style="font-size:18px;margin-top:6px">الإجمالي: <strong>${totalAll} ${S.currency || "ج"}</strong></div>
    <a href="#" class="btn" onclick="window.print();return false;">طباعة / حفظ PDF</a>
  </div>
</body>
</html>`;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      } finally {
        client.release();
      }
    }

    if (serveStatic(req, res, pathname)) return;

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Server error" }));
    }
  }
});

bootstrapDb()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`MERAL server listening on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to bootstrap DB:", err);
    process.exit(1);
  });
