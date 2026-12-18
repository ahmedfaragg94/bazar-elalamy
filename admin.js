/* ============================================================
   admin.js — لوحة تعديل البيانات (مش محتاج تعدل هنا)
   - بتتفتح من زرار الترس ⚙ في الصفحة
   - الرقم السري بيقفل توكن GitHub ومشفّر على جهاز صاحب المنشأة
   - الحفظ بيتم بـ commit على data.json (والصور في فولدر menu/)
   - اسم الحساب والـ repo بيتعرفوا تلقائي من رابط الصفحة
   ============================================================ */
(function () {
  "use strict";

  var LS = "bz_admin_v1";
  var host = location.hostname;
  var parts = location.pathname.split("/").filter(Boolean);
  if (parts.length && /\.html?$/i.test(parts[parts.length - 1])) parts.pop();
  var OWNER = host.split(".")[0];
  var REPO = parts[0] || host;
  var API = "https://api.github.com/repos/" + OWNER + "/" + REPO + "/contents/";

  var root = null, panel = null, body = null, saveMsg = null;
  var token = null;
  var state = { d: null };
  var thumbs = {};   // معاينة الصور اللي لسه مترفعة

  /* ---------- أدوات صغيرة ---------- */
  function h(tag, props, kids) {
    var n = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      if (k === "text") n.textContent = props[k];
      else if (k === "class") n.className = props[k];
      else if (k.slice(0, 2) === "on") n[k] = props[k];
      else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) {
      if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return n;
  }

  var enc = new TextEncoder(), dec = new TextDecoder();
  function b64(u8) { var s = ""; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function utf8ToB64(str) { return b64(enc.encode(str)); }
  function b64ToUtf8(s) { return dec.decode(unb64(s.replace(/\s/g, ""))); }

  /* ---------- تشفير التوكن بالرقم السري ---------- */
  function keyFrom(pin, salt) {
    return crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]).then(function (m) {
      return crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: salt, iterations: 200000, hash: "SHA-256" },
        m, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function lockToken(tok, pin) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return keyFrom(pin, salt).then(function (key) {
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, enc.encode(tok));
    }).then(function (ct) {
      localStorage.setItem(LS, JSON.stringify({ s: b64(salt), i: b64(iv), c: b64(new Uint8Array(ct)) }));
    });
  }
  function unlockToken(pin) {
    var o = JSON.parse(localStorage.getItem(LS));
    return keyFrom(pin, unb64(o.s)).then(function (key) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(o.i) }, key, unb64(o.c));
    }).then(function (pt) { return dec.decode(pt); });
  }

  /* ---------- GitHub API ---------- */
  function gh(path, opts, tok) {
    opts = opts || {};
    opts.cache = "no-store";
    opts.headers = { Accept: "application/vnd.github+json", Authorization: "Bearer " + (tok || token) };
    if (opts.body) opts.headers["Content-Type"] = "application/json";
    var url = path.indexOf("http") === 0 ? path : API + path;
    return fetch(url, opts).then(function (r) {
      if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      return r.json();
    });
  }
  function putFile(path, contentB64, message, sha) {
    var payload = { message: message, content: contentB64 };
    if (sha) payload.sha = sha;
    return gh(path, { method: "PUT", body: JSON.stringify(payload) });
  }
  function errText(e) {
    if (e && e.status === 401) return "التوكن منتهي أو غلط. اضغط «إعادة ضبط» وأدخل توكن جديد.";
    if (e && (e.status === 403 || e.status === 404)) return "مفيش صلاحية كتابة على الصفحة دي. اتأكد من صلاحيات التوكن.";
    if (e && (e.status === 409 || e.status === 422)) return "حصل تعارض. حاول تحفظ تاني.";
    return "تعذر الاتصال. اتأكد من النت وحاول تاني.";
  }

  /* ---------- الستايل ---------- */
  function injectStyle() {
    if (document.getElementById("ad-style")) return;
    var s = document.createElement("style");
    s.id = "ad-style";
    s.textContent =
      ".ad-ov{position:fixed;inset:0;background:rgba(10,14,25,.6);z-index:999;display:flex;align-items:flex-end;justify-content:center}" +
      ".ad-panel{background:#fff;width:100%;max-width:520px;max-height:94vh;border-radius:22px 22px 0 0;display:flex;flex-direction:column;overflow:hidden;font-family:inherit;color:#1d2330}" +
      ".ad-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #eef0f4;font-weight:800;font-size:1.05rem}" +
      ".ad-x{background:#eef0f4;border:0;border-radius:10px;width:34px;height:34px;font-size:16px;cursor:pointer}" +
      ".ad-body{padding:14px 16px;overflow-y:auto;flex:1}" +
      ".ad-foot{padding:12px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid #eef0f4;display:flex;flex-direction:column;gap:8px}" +
      ".ad-sec{margin-bottom:18px}.ad-sec>h3{font-size:.95rem;color:var(--primary);margin-bottom:8px}" +
      ".ad-f{display:flex;flex-direction:column;gap:4px;margin-bottom:10px;font-size:.85rem;color:#6b7385}" +
      ".ad-f input,.ad-f textarea{font:inherit;font-size:1rem;color:#1d2330;padding:10px 12px;border:1px solid #d9dde6;border-radius:12px;background:#fafbfc;width:100%}" +
      ".ad-f input[type=color]{padding:2px;height:44px}" +
      ".ad-card{border:1px solid #eef0f4;border-radius:14px;padding:12px;margin-bottom:10px;background:#fcfcfd}" +
      ".ad-row{display:flex;gap:8px;align-items:center}" +
      ".ad-chk{display:flex;gap:8px;align-items:center;font-size:.9rem;margin-bottom:8px}" +
      ".ad-btn{font:inherit;font-weight:700;border:0;border-radius:12px;padding:11px 14px;cursor:pointer;background:var(--primary);color:#fff}" +
      ".ad-btn.soft{background:#eef0f4;color:#1d2330}.ad-btn.red{background:#fde8ea;color:#b00020}" +
      ".ad-btn.sm{padding:7px 10px;font-size:.85rem}" +
      ".ad-msg{font-size:.9rem;min-height:1.2em}.ad-msg.err{color:#b00020}.ad-msg.ok{color:#1b7f3b}" +
      ".ad-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px}" +
      ".ad-th{position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;background:#eef0f4}" +
      ".ad-th img{width:100%;height:100%;object-fit:cover}" +
      ".ad-th button{position:absolute;top:4px;left:4px;border:0;border-radius:8px;background:rgba(0,0,0,.65);color:#fff;width:26px;height:26px;cursor:pointer}" +
      ".ad-p{font-size:.9rem;color:#6b7385;margin-bottom:12px;line-height:1.6}";
    document.head.appendChild(s);
  }

  /* ---------- الإطار العام ---------- */
  function open() {
    if (root) return;
    injectStyle();
    root = h("div", { class: "ad-ov" });
    panel = h("div", { class: "ad-panel" });
    root.appendChild(panel);
    root.addEventListener("click", function (e) { if (e.target === root) close(); });
    document.body.appendChild(root);
    document.body.style.overflow = "hidden";
    showLock();
  }
  function close() {
    if (!root) return;
    root.remove(); root = null; token = null;
    document.body.style.overflow = "";
  }
  function head(title) {
    panel.textContent = "";
    panel.appendChild(h("div", { class: "ad-head" }, [
      h("span", { text: title }),
      h("button", { class: "ad-x", text: "✕", onclick: close, "aria-label": "إغلاق" })
    ]));
  }
  function setMsg(node, text, kind) { node.textContent = text; node.className = "ad-msg" + (kind ? " " + kind : ""); }

  function inp(label, val, on, o) {
    o = o || {};
    var i = h(o.area ? "textarea" : "input");
    if (o.type) i.type = o.type;
    if (o.dir) i.dir = o.dir;
    if (o.mode) i.setAttribute("inputmode", o.mode);
    i.value = val == null ? "" : val;
    i.oninput = function () { on(i.value); };
    return h("label", { class: "ad-f" }, [h("span", { text: label }), i]);
  }

  /* ---------- شاشة الدخول / الإعداد ---------- */
  function showLock() {
    var has = !!localStorage.getItem(LS);
    head(has ? "🔒 دخول الإدارة" : "⚙️ إعداد الإدارة (أول مرة)");
    var msg = h("p", { class: "ad-msg" });
    var b = h("div", { class: "ad-body" });
    panel.appendChild(b);

    if (has) {
      var pin = h("input", { type: "password", inputmode: "numeric", autocomplete: "off" });
      var go = h("button", { class: "ad-btn", text: "دخول" });
      var doLogin = function () {
        setMsg(msg, "جاري التحقق…");
        unlockToken(pin.value).then(function (t) {
          token = t; loadEditor();
        }).catch(function () {
          setTimeout(function () { setMsg(msg, "الرقم السري غلط", "err"); }, 800);
        });
      };
      go.onclick = doLogin;
      pin.onkeydown = function (e) { if (e.key === "Enter") doLogin(); };
      b.appendChild(h("label", { class: "ad-f" }, [h("span", { text: "الرقم السري" }), pin]));
      b.appendChild(go); b.appendChild(msg);
      b.appendChild(h("p", { class: "ad-p" }, [
        h("a", { href: "#", text: "نسيت الرقم السري / إعادة ضبط", onclick: function (e) {
          e.preventDefault();
          if (confirm("هيتمسح الرقم السري المحفوظ على الجهاز ده، وهتحتاج التوكن تاني. متأكد؟")) {
            localStorage.removeItem(LS); showLock();
          }
        } })
      ]));
      setTimeout(function () { pin.focus(); }, 50);
    } else {
      var tok = h("input", { type: "password", autocomplete: "off", dir: "ltr" });
      var p1 = h("input", { type: "password", inputmode: "numeric", autocomplete: "off" });
      var p2 = h("input", { type: "password", inputmode: "numeric", autocomplete: "off" });
      var save = h("button", { class: "ad-btn", text: "حفظ وفتح اللوحة" });
      b.appendChild(h("p", { class: "ad-p", text: "الصق توكن GitHub (مرة واحدة بس)، واختار رقم سري. بعد كده الدخول بالرقم السري بس على الجهاز ده." }));
      b.appendChild(h("label", { class: "ad-f" }, [h("span", { text: "توكن GitHub" }), tok]));
      b.appendChild(h("label", { class: "ad-f" }, [h("span", { text: "الرقم السري (4 أرقام أو أكتر)" }), p1]));
      b.appendChild(h("label", { class: "ad-f" }, [h("span", { text: "أعد كتابة الرقم السري" }), p2]));
      b.appendChild(save); b.appendChild(msg);
      save.onclick = function () {
        var t = tok.value.trim();
        if (!t) return setMsg(msg, "الصق التوكن", "err");
        if (p1.value.length < 4) return setMsg(msg, "الرقم السري لازم 4 خانات على الأقل", "err");
        if (p1.value !== p2.value) return setMsg(msg, "الرقمين مش متطابقين", "err");
        setMsg(msg, "جاري التحقق من التوكن…");
        gh("https://api.github.com/repos/" + OWNER + "/" + REPO, {}, t).then(function (r) {
          if (!r.permissions || !r.permissions.push) throw Object.assign(new Error("perm"), { status: 403 });
          return lockToken(t, p1.value).then(function () { token = t; loadEditor(); });
        }).catch(function (e) { setMsg(msg, errText(e), "err"); });
      };
    }
  }

  /* ---------- تحميل البيانات ---------- */
  function loadEditor() {
    head("⚙️ تعديل البيانات");
    var b = h("div", { class: "ad-body" }, [h("p", { class: "ad-p", text: "جاري تحميل البيانات…" })]);
    panel.appendChild(b);
    gh("data.json").then(function (f) {
      state.d = JSON.parse(b64ToUtf8(f.content));
      showEditor();
    }).catch(function (e) {
      b.textContent = "";
      var m = h("p", { class: "ad-msg err", text: errText(e) });
      b.appendChild(m);
      if (e && e.status === 401) b.appendChild(h("button", { class: "ad-btn soft", text: "إعادة ضبط", onclick: function () { localStorage.removeItem(LS); showLock(); } }));
    });
  }

  /* ---------- المحرر ---------- */
  function showEditor() {
    head("⚙️ تعديل البيانات");
    body = h("div", { class: "ad-body" });
    saveMsg = h("p", { class: "ad-msg" });
    var saveBtn = h("button", { class: "ad-btn", text: "💾 حفظ التغييرات", onclick: function () { save(saveBtn); } });
    panel.appendChild(body);
    panel.appendChild(h("div", { class: "ad-foot" }, [saveMsg, saveBtn]));
    draw();
  }

  function sec(title, nodes) {
    return h("div", { class: "ad-sec" }, [h("h3", { text: title })].concat(nodes));
  }

  function draw() {
    var d = state.d;
    d.phones = d.phones || [];
    d.address = d.address || {};
    d.menu = d.menu || {};
    d.menu.images = d.menu.images || [];
    d.menu.categories = d.menu.categories || [];
    body.textContent = "";

    /* بيانات عامة */
    var color = h("input", { type: "color" });
    color.value = /^#[0-9a-f]{6}$/i.test(d.primaryColor || "") ? d.primaryColor : "#E63946";
    color.oninput = function () { d.primaryColor = color.value; document.documentElement.style.setProperty("--primary", color.value); };
    body.appendChild(sec("بيانات عامة", [
      inp("اسم المنشأة", d.name, function (v) { d.name = v; }),
      inp("وصف قصير (اختياري)", d.tagline, function (v) { d.tagline = v; }),
      h("label", { class: "ad-f" }, [h("span", { text: "اللون الأساسي" }), color]),
      inp("رسالة الواتساب الجاهزة", d.whatsappMessage, function (v) { d.whatsappMessage = v; }),
      inp("لينك فيسبوك", d.facebook, function (v) { d.facebook = v; }, { dir: "ltr" }),
      inp("العنوان", d.address.text, function (v) { d.address.text = v; }),
      inp("لينك خرائط جوجل (اختياري)", d.address.mapsUrl, function (v) { d.address.mapsUrl = v; }, { dir: "ltr" })
    ]));

    /* الأرقام */
    var phoneNodes = d.phones.map(function (p, idx) {
      var chk = h("input", { type: "checkbox" });
      chk.checked = p.whatsapp !== false;
      chk.onchange = function () { p.whatsapp = chk.checked; };
      return h("div", { class: "ad-card" }, [
        inp("الاسم (مثلاً: حجز)", p.label, function (v) { p.label = v; }),
        inp("الرقم", p.number, function (v) { p.number = v; }, { dir: "ltr", type: "tel" }),
        h("label", { class: "ad-chk" }, [chk, "عليه واتساب"]),
        h("button", { class: "ad-btn red sm", text: "🗑 حذف الرقم", onclick: function () { d.phones.splice(idx, 1); draw(); } })
      ]);
    });
    phoneNodes.push(h("button", { class: "ad-btn soft", text: "+ إضافة رقم", onclick: function () {
      d.phones.push({ label: "", number: "", whatsapp: true }); draw();
    } }));
    body.appendChild(sec("الأرقام", phoneNodes));

    /* المنيو */
    var m = d.menu;
    var grid = h("div", { class: "ad-grid" }, m.images.map(function (src, idx) {
      var img = h("img", { alt: "" });
      img.src = thumbs[src] || src;
      return h("div", { class: "ad-th" }, [img,
        h("button", { text: "✕", "aria-label": "حذف", onclick: function () { m.images.splice(idx, 1); draw(); } })]);
    }));
    var file = h("input", { type: "file", accept: "image/*", style: "display:none" });
    file.onchange = function () { if (file.files[0]) uploadImage(file.files[0]); file.value = ""; };

    var catNodes = m.categories.map(function (c, ci) {
      c.items = c.items || [];
      var items = c.items.map(function (it, ii) {
        return h("div", { class: "ad-card" }, [
          inp("اسم الصنف", it.name, function (v) { it.name = v; }),
          inp("السعر", it.price, function (v) { it.price = v; }, { mode: "decimal", dir: "ltr" }),
          inp("وصف (اختياري)", it.description, function (v) { it.description = v; }),
          h("button", { class: "ad-btn red sm", text: "حذف الصنف", onclick: function () { c.items.splice(ii, 1); draw(); } })
        ]);
      });
      return h("div", { class: "ad-card", style: "background:#fff;border-color:#d9dde6" }, [
        inp("اسم القسم (مثلاً: مشروبات)", c.name, function (v) { c.name = v; })
      ].concat(items, [
        h("div", { class: "ad-row" }, [
          h("button", { class: "ad-btn soft sm", text: "+ صنف", onclick: function () { c.items.push({ name: "", price: "" }); draw(); } }),
          h("button", { class: "ad-btn red sm", text: "🗑 حذف القسم", onclick: function () {
            if (confirm("حذف القسم وكل أصنافه؟")) { m.categories.splice(ci, 1); draw(); }
          } })
        ])
      ]));
    });

    body.appendChild(sec("المنيو (بيظهر لما تضيف صور أو أصناف)", [
      inp("عنوان القسم في الصفحة", m.title, function (v) { m.title = v; }),
      inp("العملة (مثلاً: ج.م)", m.currency, function (v) { m.currency = v; }),
      h("p", { class: "ad-p", text: "صور المنيو:" }),
      grid,
      h("button", { class: "ad-btn soft", text: "📷 رفع صورة", onclick: function () { file.click(); } }),
      file,
      h("p", { class: "ad-p", style: "margin-top:14px", text: "الأصناف والأسعار:" })
    ].concat(catNodes, [
      h("button", { class: "ad-btn soft", text: "+ إضافة قسم", onclick: function () {
        m.categories.push({ name: "", items: [{ name: "", price: "" }] }); draw();
      } })
    ])));

    body.appendChild(h("p", { class: "ad-p" }, [
      h("a", { href: "#", text: "إعادة ضبط الرقم السري على الجهاز ده", onclick: function (e) {
        e.preventDefault();
        if (confirm("هيتمسح الرقم السري والتوكن من الجهاز ده. متأكد؟")) { localStorage.removeItem(LS); close(); }
      } })
    ]));
  }

  /* ---------- رفع صورة ---------- */
  function resize(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 1400 / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        var url = c.toDataURL("image/jpeg", 0.82);
        res({ url: url, b64: url.split(",")[1] });
      };
      img.onerror = function () { URL.revokeObjectURL(u); rej(new Error("img")); };
      img.src = u;
    });
  }
  function uploadImage(file) {
    setMsg(saveMsg, "جاري رفع الصورة…");
    resize(file).then(function (r) {
      var path = "menu/" + Date.now() + ".jpg";
      return putFile(path, r.b64, "إضافة صورة منيو").then(function () {
        thumbs[path] = r.url;
        state.d.menu.images.push(path);
        draw();
        setMsg(saveMsg, "اترفعت الصورة. اضغط «حفظ التغييرات» عشان تظهر.", "ok");
      });
    }).catch(function (e) { setMsg(saveMsg, e && e.status ? errText(e) : "الملف ده مش صورة صالحة.", "err"); });
  }

  /* ---------- الحفظ ---------- */
  function cleaned() {
    var d = JSON.parse(JSON.stringify(state.d));
    d.name = (d.name || "").trim();
    d.phones = d.phones.filter(function (p) { return p.number && String(p.number).trim(); });
    d.menu.images = d.menu.images.filter(Boolean);
    d.menu.categories = d.menu.categories.map(function (c) {
      return {
        name: c.name || "",
        items: (c.items || []).filter(function (i) { return i.name && i.name.trim(); }).map(function (i) {
          var o = { name: i.name.trim() };
          if (i.price !== "" && i.price != null) { var n = Number(i.price); o.price = isNaN(n) ? i.price : n; }
          if (i.description) o.description = i.description;
          return o;
        })
      };
    }).filter(function (c) { return c.items.length; });
    return d;
  }
  function save(btn) {
    var d = cleaned();
    if (!d.name) return setMsg(saveMsg, "اكتب اسم المنشأة الأول", "err");
    btn.disabled = true;
    setMsg(saveMsg, "جاري الحفظ…");
    gh("data.json").then(function (latest) {
      return putFile("data.json", utf8ToB64(JSON.stringify(d, null, 2) + "\n"), "تحديث البيانات من لوحة الإدارة", latest.sha);
    }).then(function () {
      setMsg(saveMsg, "✅ اتحفظ. التغيير هيظهر على الصفحة بعد دقيقة أو اتنين.", "ok");
    }).catch(function (e) {
      setMsg(saveMsg, errText(e), "err");
    }).then(function () { btn.disabled = false; });
  }

  window.BazarAdmin = { open: open };
})();
