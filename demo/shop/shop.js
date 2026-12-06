// Demo shop template (Fitsak Studio). One page per niche: <html data-demo-niche="coffee"> + demo/data/<niche>.json.
// Hash routes: #/  #/product/<id>  #/cart  #/checkout  #/done. No personal data is typed, stored or sent.
// DOM is built with createElement/textContent only.
(function () {
  "use strict";

  var root = document.documentElement;
  var NICHE = (root.getAttribute("data-demo-niche") || "").replace(/[^a-z0-9_-]/gi, "");
  var mount = document.getElementById("shop");
  if (!NICHE || !mount) return;

  var LEAD_URL = "../../ua/sites/#mockup";
  var CART_KEY = "fs_demo_cart_" + NICHE;
  var LOG_KEY = "fs_demo_log_" + NICHE;
  var LOG_MAX = 30;

  /* ---------- small helpers ---------- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] == null || attrs[k] === false) continue;
        if (k === "text") n.textContent = attrs[k];
        else if (k === "class") n.className = attrs[k];
        else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attrs[k]);
        else n.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
      }
    }
    (kids || []).forEach(function (c) {
      if (c == null || c === false) return;
      n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function money(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " грн"; }
  function pad(x) { return x < 10 ? "0" + x : String(x); }
  function clock(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  function storage(kind, op, key, value) {
    try {
      var s = kind === "local" ? window.localStorage : window.sessionStorage;
      if (op === "get") return s.getItem(key);
      if (op === "set") s.setItem(key, value);
      if (op === "del") s.removeItem(key);
    } catch (e) { /* blocked storage: the shop keeps working in memory */ }
    return null;
  }

  var D = null;            // niche data
  var byId = {};
  var cart = [];           // [{ id, v: [option index per variant group], qty }]
  var log = [];            // analytics panel, newest first
  var lastOrder = null;

  /* ---------- prices and items ---------- */
  function variantIdx(p, v) {
    return (p.variants || []).map(function (g, i) {
      var x = v && typeof v[i] === "number" ? v[i] : 0;
      return x >= 0 && x < g.options.length ? x : 0;
    });
  }
  function unitPrice(p, v) {
    var sum = p.price;
    (p.variants || []).forEach(function (g, i) {
      if (g.priceDelta && typeof g.priceDelta[v[i]] === "number") sum += g.priceDelta[v[i]];
    });
    return sum;
  }
  function oldUnitPrice(p, v) {
    if (!p.oldPrice) return 0;
    return p.oldPrice + unitPrice(p, v) - p.price;
  }
  function variantText(p, v) {
    return (p.variants || []).map(function (g, i) { return g.options[v[i]]; }).join(", ");
  }
  function gaItem(p, v, qty, extra) {
    var it = {
      item_id: p.id,
      item_name: p.name,
      item_category: p.category,
      item_variant: variantText(p, v),
      price: unitPrice(p, v),
      quantity: qty
    };
    for (var k in extra || {}) it[k] = extra[k];
    return it;
  }
  function lineKey(l) { return l.id + "|" + l.v.join(","); }
  function cartLines() {
    return cart.filter(function (l) { return byId[l.id]; });
  }
  function cartCount() {
    return cartLines().reduce(function (s, l) { return s + l.qty; }, 0);
  }
  function cartTotal() {
    return cartLines().reduce(function (s, l) { return s + unitPrice(byId[l.id], l.v) * l.qty; }, 0);
  }
  function shippingFor(total) {
    var dl = D.delivery || {};
    return total >= (dl.freeFrom || 0) ? 0 : (dl.price || 0);
  }
  function cartItems() {
    return cartLines().map(function (l) { return gaItem(byId[l.id], l.v, l.qty); });
  }

  /* ---------- cart storage ---------- */
  function loadCart() {
    try {
      var raw = JSON.parse(storage("local", "get", CART_KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (l) {
        return l && byId[l.id] && Array.isArray(l.v) && l.qty > 0;
      }).map(function (l) {
        return { id: l.id, v: variantIdx(byId[l.id], l.v), qty: Math.min(99, Math.floor(l.qty)) };
      });
    } catch (e) { return []; }
  }
  function saveCart() {
    storage("local", "set", CART_KEY, JSON.stringify(cart));
    updateCartBadge();
  }

  /* ---------- analytics ---------- */
  var STATUS = {
    sent: "надіслано в GA4",
    no_consent: "не надіслано: немає згоди",
    off: "не надіслано: демо-аналітика не підключена"
  };

  function summary(name, p) {
    var it = p.items && p.items[0];
    var lines = [];
    var itemLine = function (withQty) {
      if (!it) return;
      var s = "Товар: " + it.item_name + (it.item_variant ? ", " + it.item_variant : "") + ", " + money(it.price);
      if (withQty) s += " × " + it.quantity;
      lines.push(s);
    };
    var count = p.items ? p.items.reduce(function (s, x) { return s + x.quantity; }, 0) : 0;
    switch (name) {
      case "view_item_list":
        lines.push("Список: " + p.item_list_name + " · " + p.items.length + " " + plural(p.items.length, "товар", "товари", "товарів"));
        break;
      case "select_item":
        lines.push("Товар: " + it.item_name);
        lines.push("Звідки: список «" + p.item_list_name + "»");
        break;
      case "view_item":
        itemLine(false);
        break;
      case "add_to_cart":
      case "remove_from_cart":
        itemLine(true);
        lines.push("Сума: " + money(p.value));
        break;
      case "view_cart":
        lines.push("У кошику: " + count + " " + plural(count, "одиниця", "одиниці", "одиниць") + " на " + money(p.value));
        break;
      case "begin_checkout":
        lines.push("Оформлення: " + count + " " + plural(count, "одиниця", "одиниці", "одиниць") + " на " + money(p.value));
        break;
      case "add_shipping_info":
        lines.push("Доставка: " + p.shipping_tier);
        lines.push("Товари: " + money(p.value));
        break;
      case "purchase":
        lines.push("Замовлення: " + p.transaction_id);
        lines.push("Товари: " + money(p.value) + ", доставка: " + (p.shipping ? money(p.shipping) : "безкоштовно"));
        break;
    }
    return lines;
  }

  function track(name, params) {
    var p = params || {};
    p.demo_niche = NICHE;
    p.is_demo = true;
    var status = "off";
    try {
      if (window.FS_ANALYTICS && typeof window.FS_ANALYTICS.send === "function") status = window.FS_ANALYTICS.send(name, p) || "off";
    } catch (e) { status = "off"; }
    var entry = { name: name, time: clock(new Date()), status: status, lines: summary(name, p), json: JSON.stringify(p, null, 2) };
    log.unshift(entry);
    if (log.length > LOG_MAX) log.length = LOG_MAX;
    storage("session", "set", LOG_KEY, JSON.stringify(log));
    renderLog();
  }

  /* ---------- layout ---------- */
  var ui = {};

  function buildLayout() {
    clear(mount);
    var countEl = el("span", { class: "shop-cart__count", "aria-hidden": "true", text: "0" });
    var cartLabel = el("span", { class: "visually-hidden", text: "" });
    ui.cartCount = countEl;
    ui.cartLabel = cartLabel;

    var header = el("header", { class: "shop-header" }, [
      el("div", { class: "shop-wrap shop-header__row" }, [
        el("a", { class: "shop-logo", href: "#/" }, [
          el("span", { class: "shop-logo__mark", "aria-hidden": "true", text: D.logoText || D.brand.charAt(0) }),
          el("span", { class: "shop-logo__name", text: D.brand })
        ]),
        el("a", { class: "shop-cart", href: "#/cart" }, [
          el("span", { text: "Кошик" }), countEl, cartLabel
        ])
      ])
    ]);
    ui.view = el("main", { class: "shop-view", id: "shop-view", tabindex: "-1" });
    var footer = el("footer", { class: "shop-footer" }, [
      el("div", { class: "shop-wrap" }, [
        el("p", { text: D.brand + " — вигаданий бренд. Це демо-магазин Fitsak Studio: товари, ціни й замовлення несправжні." }),
        el("p", {}, [el("a", { href: LEAD_URL, text: "Хочу такий магазин" })])
      ])
    ]);

    // analytics panel: a column on desktop, a bottom sheet on phones and tablets
    ui.logList = el("ol", { class: "an-list", "aria-live": "polite" });
    ui.logEmpty = el("p", { class: "an-empty", text: "Поки подій немає. Відкрийте товар, додайте його в кошик — і тут з’явиться кожен крок." });
    ui.closeBtn = el("button", { type: "button", class: "an-close", "aria-label": "Закрити панель аналітики", text: "×", onclick: function () { setSheet(false); } });
    var head = el("div", { class: "an-head" }, [
      el("div", { class: "an-grip", "aria-hidden": "true" }),
      el("div", { class: "an-head__row" }, [
        el("h2", { class: "an-title", id: "an-title", text: "Що бачить аналітика" }),
        ui.closeBtn
      ]),
      el("p", { class: "an-sub", text: "Так власник магазину бачить кожен крок покупця" }),
      el("div", { class: "an-tools" }, [
        el("span", { class: "an-note", text: "GA4 e-commerce · найновіші зверху" }),
        el("button", { type: "button", class: "an-clear", text: "Очистити", onclick: function () {
          log = [];
          storage("session", "del", LOG_KEY);
          renderLog();
        } })
      ])
    ]);
    ui.panel = el("aside", { class: "an-panel", id: "an-panel", "aria-labelledby": "an-title" }, [head, el("div", { class: "an-body" }, [ui.logEmpty, ui.logList])]);
    ui.pillCount = el("span", { text: "0" });
    ui.pill = el("button", { type: "button", class: "an-pill", "aria-controls": "an-panel", "aria-expanded": "false", onclick: function () { setSheet(true); } }, [
      el("span", { "aria-hidden": "true", text: "📊 " }), "Аналітика (", ui.pillCount, ")"
    ]);
    ui.backdrop = el("div", { class: "an-backdrop", onclick: function () { setSheet(false); } });
    ui.toast = el("div", { class: "shop-toast", role: "status", "aria-live": "polite" });

    mount.appendChild(el("div", { class: "shop-layout" }, [
      el("div", { class: "shop-main" }, [header, ui.view, footer]),
      ui.panel
    ]));
    mount.appendChild(ui.backdrop);
    mount.appendChild(ui.pill);
    mount.appendChild(ui.toast);

    // swipe the sheet down to close it
    var startY = null;
    head.addEventListener("touchstart", function (e) { startY = e.touches[0].clientY; }, { passive: true });
    head.addEventListener("touchmove", function (e) {
      if (startY === null) return;
      var dy = e.touches[0].clientY - startY;
      if (dy > 0) ui.panel.style.transform = "translateY(" + dy + "px)";
    }, { passive: true });
    head.addEventListener("touchend", function (e) {
      if (startY === null) return;
      var dy = e.changedTouches[0].clientY - startY;
      ui.panel.style.transform = "";
      startY = null;
      if (dy > 60) setSheet(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && mount.classList.contains("is-sheet-open")) setSheet(false);
    });
  }

  var desktop = window.matchMedia ? window.matchMedia("(min-width: 1024px)") : { matches: false };
  function setSheet(open) {
    if (desktop.matches) open = false;
    mount.classList.toggle("is-sheet-open", open);
    ui.pill.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      ui.panel.setAttribute("role", "dialog");
      ui.panel.setAttribute("aria-modal", "true");
      ui.closeBtn.focus();
    } else {
      ui.panel.removeAttribute("role");
      ui.panel.removeAttribute("aria-modal");
      if (document.activeElement && ui.panel.contains(document.activeElement)) ui.pill.focus();
    }
  }
  if (desktop.addEventListener) desktop.addEventListener("change", function () { setSheet(false); });

  // Phone/tablet: the pill floats bottom-right. When a main action button ("У кошик", "Оформити",
  // "Підтвердити замовлення") passes under it, lift the pill just above that button.
  var pillRaf = 0;
  function placePill() {
    pillRaf = 0;
    if (!ui.pill) return;
    ui.pill.style.transform = "";
    if (desktop.matches) return;
    var p = ui.pill.getBoundingClientRect();
    if (!p.width) return;
    var lift = 0;
    var btns = ui.view.querySelectorAll(".pdp__add, .shop-btn--wide");
    for (var i = 0; i < btns.length; i++) {
      var r = btns[i].getBoundingClientRect();
      if (!r.width) continue;
      if (r.bottom > p.top - 8 && r.top < p.bottom + 8 && r.right > p.left && r.left < p.right) lift = Math.max(lift, p.bottom - r.top + 8);
    }
    if (lift) ui.pill.style.transform = "translateY(" + (-Math.round(lift)) + "px)";
  }
  function queuePill() { if (!pillRaf) pillRaf = window.requestAnimationFrame(placePill); }
  window.addEventListener("scroll", queuePill, { passive: true });
  window.addEventListener("resize", queuePill);

  function renderLog() {
    if (!ui.logList) return;
    clear(ui.logList);
    ui.logEmpty.hidden = log.length > 0;
    ui.pillCount.textContent = String(log.length);
    log.forEach(function (e) {
      var ok = e.status === "sent";
      ui.logList.appendChild(el("li", { class: "an-card" }, [
        el("div", { class: "an-card__top" }, [
          el("code", { class: "an-card__name", text: e.name }),
          el("span", { class: "an-card__time", text: e.time })
        ]),
        el("ul", { class: "an-card__lines" }, e.lines.map(function (t) { return el("li", { text: t }); })),
        el("p", { class: "an-card__status" + (ok ? " is-sent" : ""), text: STATUS[e.status] || STATUS.off }),
        el("details", { class: "an-card__json" }, [
          el("summary", { text: "Показати JSON" }),
          el("pre", { text: e.json })
        ])
      ]));
    });
  }

  function updateCartBadge() {
    if (!ui.cartCount) return;
    var n = cartCount();
    ui.cartCount.textContent = String(n);
    ui.cartCount.classList.toggle("is-empty", n === 0);
    ui.cartLabel.textContent = ": " + n + " " + plural(n, "товар", "товари", "товарів");
  }

  var toastTimer = 0;
  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.classList.add("is-shown");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { ui.toast.classList.remove("is-shown"); }, 2200);
  }

  /* ---------- shared bits ---------- */
  function productImage(p, cls, eager) {
    return el("img", {
      class: cls, src: "../" + p.image, width: "400", height: "400", alt: p.name,
      loading: eager ? null : "lazy", decoding: "async"
    });
  }
  function priceBlock(p, v, cls) {
    var old = oldUnitPrice(p, v);
    return el("p", { class: "shop-price " + (cls || "") }, [
      el("span", { class: "shop-price__now", text: money(unitPrice(p, v)) }),
      old ? el("del", { class: "shop-price__old", text: money(old) }) : null
    ]);
  }
  function stepper(value, onChange, label) {
    var out = el("span", { class: "qty__value", "aria-live": "polite", text: String(value) });
    return el("div", { class: "qty", role: "group", "aria-label": label || "Кількість" }, [
      el("button", { type: "button", class: "qty__btn", "aria-label": "Менше", text: "−", onclick: function () { onChange(-1, out); } }),
      out,
      el("button", { type: "button", class: "qty__btn", "aria-label": "Більше", text: "+", onclick: function () { onChange(1, out); } })
    ]);
  }
  function productCard(p, listName, index) {
    var v = variantIdx(p, []);
    return el("li", { class: "pcard" }, [
      el("a", { class: "pcard__link", href: "#/product/" + encodeURIComponent(p.id), onclick: function () {
        track("select_item", {
          item_list_name: listName,
          items: [gaItem(p, v, 1, { item_list_name: listName, index: index })]
        });
      } }, [
        el("div", { class: "pcard__media" }, [
          productImage(p, "pcard__img", false),
          p.hit ? el("span", { class: "pcard__hit", text: "Хіт" }) : null,
          p.oldPrice ? el("span", { class: "pcard__sale", text: "Знижка" }) : null
        ]),
        el("p", { class: "pcard__cat", text: p.category }),
        el("h3", { class: "pcard__name", text: p.name }),
        el("p", { class: "pcard__short", text: p.short }),
        priceBlock(p, v, "pcard__price")
      ])
    ]);
  }

  /* ---------- views ---------- */
  function viewHome() {
    var h = D.hero || {};
    var grid = el("ul", { class: "grid" });
    var products = D.products;
    products.forEach(function (p, i) { grid.appendChild(productCard(p, "Каталог", i)); });
    var hits = products.filter(function (p) { return p.hit; }).slice(0, 3);
    var hitsList = el("ul", { class: "hits" });
    hits.forEach(function (p, i) { hitsList.appendChild(productCard(p, "Хіти", i)); });

    var catalog = el("section", { class: "shop-section", id: "catalog", "aria-labelledby": "catalog-title" }, [
      el("div", { class: "shop-wrap" }, [
        el("h2", { class: "shop-h2", id: "catalog-title", text: "Каталог" }),
        grid
      ])
    ]);

    var sub = D.subscription;
    var chosen = 0;
    var periodBtns = [];
    var subBlock = sub ? el("section", { class: "shop-section", "aria-labelledby": "sub-title" }, [
      el("div", { class: "shop-wrap" }, [
        el("div", { class: "sub" }, [
          el("p", { class: "sub__badge", text: "−" + sub.discountPercent + "% на кожну доставку" }),
          el("h2", { class: "shop-h2", id: "sub-title", text: sub.title }),
          el("p", { class: "sub__text", text: sub.text }),
          el("div", { class: "chips", role: "group", "aria-label": "Як часто привозити" }, sub.periods.map(function (label, i) {
            var b = el("button", { type: "button", class: "chip", "aria-pressed": i === 0 ? "true" : "false", text: label, onclick: function () {
              chosen = i;
              periodBtns.forEach(function (x, j) { x.setAttribute("aria-pressed", j === chosen ? "true" : "false"); });
            } });
            periodBtns.push(b);
            return b;
          })),
          el("button", { type: "button", class: "shop-btn shop-btn--ghost", text: "Оформити підписку", onclick: function () {
            toast("Це демо: підписка не оформлюється");
          } })
        ])
      ])
    ]) : null;

    var view = [
      el("section", { class: "shero" }, [
        el("div", { class: "shop-wrap shero__grid" }, [
          el("div", { class: "shero__text" }, [
            el("h1", { class: "shero__title", text: h.title }),
            el("p", { class: "shero__sub", text: h.sub }),
            el("button", { type: "button", class: "shop-btn", text: h.cta || "До каталогу", onclick: function () {
              catalog.scrollIntoView({ behavior: "smooth", block: "start" });
            } }),
            el("ul", { class: "badges" }, (h.badges || []).map(function (b) { return el("li", { text: b }); }))
          ]),
          hits.length ? el("div", { class: "shero__hits" }, [el("p", { class: "shero__hits-title", text: "Хіти" }), hitsList]) : null
        ])
      ]),
      catalog,
      subBlock
    ];
    mountView(view, D.brand + " — демо-магазин");

    track("view_item_list", {
      item_list_name: "Каталог",
      items: products.map(function (p, i) { return gaItem(p, variantIdx(p, []), 1, { item_list_name: "Каталог", index: i }); })
    });
  }

  function viewProduct(id) {
    var p = byId[id];
    if (!p) { viewMissing(); return; }
    var v = variantIdx(p, []);
    var qty = 1;
    var priceHolder = el("div", { class: "pdp__price" });
    function paintPrice() { clear(priceHolder); priceHolder.appendChild(priceBlock(p, v, "pdp__price-line")); }
    paintPrice();

    var groups = (p.variants || []).map(function (g, gi) {
      var btns = [];
      var gid = "vg-" + gi;
      return el("div", { class: "pdp__group" }, [
        el("p", { class: "pdp__label", id: gid, text: g.label }),
        el("div", { class: "chips", role: "group", "aria-labelledby": gid }, g.options.map(function (opt, oi) {
          var delta = g.priceDelta && g.priceDelta[oi] ? g.priceDelta[oi] : 0;
          var b = el("button", { type: "button", class: "chip", "aria-pressed": oi === v[gi] ? "true" : "false", onclick: function () {
            v[gi] = oi;
            btns.forEach(function (x, j) { x.setAttribute("aria-pressed", j === oi ? "true" : "false"); });
            paintPrice();
          } }, [opt, delta ? el("small", { text: " +" + money(delta) }) : null]);
          btns.push(b);
          return b;
        }))
      ]);
    });

    var addBtn = el("button", { type: "button", class: "shop-btn shop-btn--wide pdp__add", text: "У кошик", onclick: function () {
      addToCart(p, v.slice(), qty);
      toast("Додано: " + p.name + " × " + qty);
    } });

    mountView([
      el("div", { class: "shop-wrap pdp" }, [
        el("a", { class: "back", href: "#/", text: "← До каталогу" }),
        el("div", { class: "pdp__grid" }, [
          el("div", { class: "pdp__media" }, [productImage(p, "pdp__img", true)]),
          el("div", { class: "pdp__info" }, [
            el("p", { class: "pcard__cat", text: p.category }),
            el("h1", { class: "pdp__title", text: p.name }),
            el("p", { class: "pdp__short", text: p.short }),
            priceHolder,
            el("div", { class: "pdp__groups" }, groups),
            el("div", { class: "pdp__buy" }, [
              stepper(qty, function (d, out) {
                qty = Math.max(1, Math.min(99, qty + d));
                out.textContent = String(qty);
              }),
              addBtn
            ]),
            el("p", { class: "pdp__delivery", text: (D.delivery && D.delivery.text) || "" }),
            el("h2", { class: "pdp__h", text: "Опис" }),
            el("p", { class: "pdp__desc", text: p.description })
          ])
        ])
      ])
    ], p.name + " — " + D.brand);

    track("view_item", { currency: "UAH", value: unitPrice(p, v), items: [gaItem(p, v, 1)] });
  }

  function addToCart(p, v, qty) {
    var key = p.id + "|" + v.join(",");
    var line = null;
    cart.forEach(function (l) { if (lineKey(l) === key) line = l; });
    if (line) line.qty = Math.min(99, line.qty + qty);
    else cart.push({ id: p.id, v: v, qty: qty });
    saveCart();
    track("add_to_cart", { currency: "UAH", value: unitPrice(p, v) * qty, items: [gaItem(p, v, qty)] });
  }

  function changeLine(l, d) {
    var p = byId[l.id];
    if (d > 0) {
      if (l.qty >= 99) return;
      l.qty += 1;
      saveCart();
      track("add_to_cart", { currency: "UAH", value: unitPrice(p, l.v), items: [gaItem(p, l.v, 1)] });
    } else {
      l.qty -= 1; // one unit less; at zero the line leaves the cart
      if (l.qty <= 0) cart = cart.filter(function (x) { return x !== l; });
      saveCart();
      track("remove_from_cart", { currency: "UAH", value: unitPrice(p, l.v), items: [gaItem(p, l.v, 1)] });
    }
    viewCart(true);
  }
  function removeLine(l) {
    var p = byId[l.id];
    cart = cart.filter(function (x) { return x !== l; });
    saveCart();
    track("remove_from_cart", { currency: "UAH", value: unitPrice(p, l.v) * l.qty, items: [gaItem(p, l.v, l.qty)] });
    viewCart(true);
  }

  function totalsBlock(total) {
    var ship = shippingFor(total);
    var free = (D.delivery && D.delivery.freeFrom) || 0;
    var left = free - total;
    return el("div", { class: "totals" }, [
      el("p", { class: "totals__row" }, [el("span", { text: "Товари" }), el("span", { text: money(total) })]),
      el("p", { class: "totals__row" }, [el("span", { text: "Доставка" }), el("span", { text: ship ? money(ship) : "безкоштовно" })]),
      left > 0
        ? el("p", { class: "totals__hint" }, ["До безкоштовної доставки ще ", el("strong", { text: money(left) })])
        : el("p", { class: "totals__hint is-free", text: "Доставка безкоштовна" }),
      el("p", { class: "totals__row totals__row--sum" }, [el("span", { text: "Разом" }), el("span", { text: money(total + ship) })])
    ]);
  }

  function viewCart(rerender) {
    var lines = cartLines();
    var total = cartTotal();
    if (!lines.length) {
      mountView([
        el("div", { class: "shop-wrap narrow" }, [
          el("h1", { class: "page-title", text: "Кошик" }),
          el("p", { class: "empty", text: "Кошик порожній." }),
          el("a", { class: "shop-btn", href: "#/", text: "До каталогу" })
        ])
      ], "Кошик — " + D.brand, rerender);
      if (!rerender) track("view_cart", { currency: "UAH", value: 0, items: [] });
      return;
    }
    var list = el("ul", { class: "lines" }, lines.map(function (l) {
      var p = byId[l.id];
      return el("li", { class: "line" }, [
        el("a", { class: "line__media", href: "#/product/" + encodeURIComponent(p.id), tabindex: "-1", "aria-hidden": "true" }, [productImage(p, "line__img", false)]),
        el("div", { class: "line__info" }, [
          el("a", { class: "line__name", href: "#/product/" + encodeURIComponent(p.id), text: p.name }),
          el("p", { class: "line__variant", text: variantText(p, l.v) }),
          el("p", { class: "line__unit", text: money(unitPrice(p, l.v)) + " / шт." }),
          el("div", { class: "line__row" }, [
            stepper(l.qty, function (d) { changeLine(l, d); }, "Кількість: " + p.name),
            el("strong", { class: "line__sum", text: money(unitPrice(p, l.v) * l.qty) })
          ])
        ]),
        el("button", { type: "button", class: "line__remove", "aria-label": "Видалити " + p.name, text: "×", onclick: function () { removeLine(l); } })
      ]);
    }));
    mountView([
      el("div", { class: "shop-wrap narrow" }, [
        el("h1", { class: "page-title", text: "Кошик" }),
        list,
        totalsBlock(total),
        el("a", { class: "shop-btn shop-btn--wide", href: "#/checkout", text: "Оформити", onclick: function () {
          track("begin_checkout", { currency: "UAH", value: cartTotal(), items: cartItems() });
        } }),
        el("a", { class: "back back--center", href: "#/", text: "Продовжити покупки" })
      ])
    ], "Кошик — " + D.brand, rerender);
    if (!rerender) track("view_cart", { currency: "UAH", value: total, items: cartItems() });
  }

  function field(label, value) {
    var id = "f-" + Math.random().toString(36).slice(2, 8);
    return el("div", { class: "sfield" }, [
      el("label", { for: id, text: label }),
      el("input", { id: id, type: "text", value: value, disabled: true, autocomplete: "off" })
    ]);
  }

  function viewCheckout() {
    var lines = cartLines();
    if (!lines.length) {
      mountView([
        el("div", { class: "shop-wrap narrow" }, [
          el("h1", { class: "page-title", text: "Оформлення" }),
          el("p", { class: "empty", text: "Кошик порожній — оформлювати нічого." }),
          el("a", { class: "shop-btn", href: "#/", text: "До каталогу" })
        ])
      ], "Оформлення — " + D.brand);
      return;
    }
    var total = cartTotal();
    var ship = shippingFor(total);
    var tier = "Нова пошта, відділення";
    mountView([
      el("div", { class: "shop-wrap narrow" }, [
        el("a", { class: "back", href: "#/cart", text: "← До кошика" }),
        el("h1", { class: "page-title", text: "Оформлення" }),
        el("p", { class: "demo-note", text: "Це демо: поля вже заповнені і не редагуються. Персональні дані тут не вводяться і не збираються, оплати немає." }),
        el("fieldset", { class: "checkout", disabled: true }, [
          el("legend", { text: "Отримувач" }),
          field("Ім’я та прізвище", "Демо Покупець"),
          field("Телефон", "+380 00 000 00 00")
        ]),
        el("fieldset", { class: "checkout", disabled: true }, [
          el("legend", { text: "Доставка" }),
          el("label", { class: "radio" }, [el("input", { type: "radio", name: "ship", checked: true, disabled: true }), tier + (ship ? " — " + money(ship) : " — безкоштовно")]),
          field("Адреса", "м. Демо, відділення 1")
        ]),
        el("fieldset", { class: "checkout", disabled: true }, [
          el("legend", { text: "Оплата" }),
          el("label", { class: "radio" }, [el("input", { type: "radio", name: "pay", checked: true, disabled: true }), "Оплата при отриманні (у демо оплати немає)"])
        ]),
        totalsBlock(total),
        el("button", { type: "button", class: "shop-btn shop-btn--wide", text: "Підтвердити замовлення", onclick: function () {
          var t = cartTotal();
          var s = shippingFor(t);
          var id = "DEMO-" + Date.now();
          track("purchase", { transaction_id: id, currency: "UAH", value: t, shipping: s, items: cartItems() });
          lastOrder = { id: id, total: t + s };
          cart = [];
          saveCart();
          window.location.hash = "#/done";
        } })
      ])
    ], "Оформлення — " + D.brand);
    track("add_shipping_info", { currency: "UAH", value: total, shipping_tier: tier, items: cartItems() });
  }

  function viewDone() {
    mountView([
      el("div", { class: "shop-wrap narrow done" }, [
        el("p", { class: "done__icon", "aria-hidden": "true", text: "✓" }),
        el("h1", { class: "page-title", text: "Дякуємо!" }),
        el("p", { class: "done__text", text: "Це демо Fitsak Studio. Замовлення не створено, гроші не списано." }),
        lastOrder ? el("p", { class: "done__meta", text: "Демо-номер: " + lastOrder.id + " · " + money(lastOrder.total) }) : null,
        el("p", { class: "done__text", text: "Подивіться в панель аналітики: так власник магазину бачить шлях покупця від каталогу до оплати." }),
        el("a", { class: "shop-btn shop-btn--wide", href: LEAD_URL, text: "Хочу такий магазин" }),
        el("a", { class: "back back--center", href: "#/", text: "Повернутися в магазин" })
      ])
    ], "Демо-замовлення — " + D.brand);
  }

  function viewMissing() {
    mountView([
      el("div", { class: "shop-wrap narrow" }, [
        el("h1", { class: "page-title", text: "Сторінку не знайдено" }),
        el("a", { class: "shop-btn", href: "#/", text: "До каталогу" })
      ])
    ], D.brand);
  }

  function mountView(nodes, title, keepScroll) {
    clear(ui.view);
    nodes.forEach(function (n) { if (n) ui.view.appendChild(n); });
    document.title = title + " · демо Fitsak Studio";
    if (!keepScroll) {
      window.scrollTo(0, 0);
      try { ui.view.focus({ preventScroll: true }); } catch (e) { /* old browsers */ }
    }
    queuePill();
  }

  /* ---------- router ---------- */
  function route() {
    var h = window.location.hash || "#/";
    window.clearTimeout(toastTimer);
    if (ui.toast) ui.toast.classList.remove("is-shown");
    var m;
    if ((m = h.match(/^#\/product\/([^/?]+)/))) viewProduct(decodeURIComponent(m[1]));
    else if (h === "#/cart") viewCart(false);
    else if (h === "#/checkout") viewCheckout();
    else if (h === "#/done") viewDone();
    else if (h === "#/" || h === "#" || h === "") viewHome();
    else viewMissing();
  }

  function start(data) {
    D = data;
    (D.products || []).forEach(function (p) { byId[p.id] = p; });
    var c = D.colors || {};
    var map = { bg: "--shop-bg", ink: "--shop-ink", accent: "--shop-accent", accentInk: "--shop-accent-ink", soft: "--shop-soft" };
    for (var k in map) if (c[k]) root.style.setProperty(map[k], c[k]);
    try { log = JSON.parse(storage("session", "get", LOG_KEY) || "[]"); if (!Array.isArray(log)) log = []; } catch (e) { log = []; }
    cart = loadCart();
    buildLayout();
    renderLog();
    updateCartBadge();
    window.addEventListener("hashchange", route);
    route();
  }

  function fail() {
    clear(mount);
    mount.appendChild(el("div", { class: "shop-wrap narrow" }, [
      el("h1", { class: "page-title", text: "Не вдалося завантажити магазин" }),
      el("p", { text: "Оновіть сторінку трохи згодом." })
    ]));
  }

  if (!window.fetch) { fail(); return; }
  window.fetch("../data/" + NICHE + ".json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
    .then(start, fail);
})();
