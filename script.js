// ============ SETUP: paste your Firebase config here ============
const firebaseConfig = {
  apiKey: "AIzaSyC17EDOdBWCJoAzk4VMkP_WSCjhjX6mPk4",
  authDomain: "budget-kicks-86771.firebaseapp.com",
  projectId: "budget-kicks-86771",
  storageBucket: "budget-kicks-86771.firebasestorage.app",
  messagingSenderId: "641133287502",
  appId: "1:641133287502:web:4c0eeb0726a7fdc29d4b1f"
};
// Admin email(s). Must match the Firestore rules.
const ADMIN_EMAILS = ["ceigehernandez@gmail.com"];
// GCash details shown to customers who pay with GCash
const GCASH = { number: "09XX XXX XXXX", name: "Budget Kicks" };
const STATUSES = ["To Ship", "To Receive", "Completed", "Cancelled"];
// ===================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, addDoc, setDoc, deleteDoc, updateDoc, onSnapshot, query, where, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app), db = getFirestore(app);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "₱" + Number(n).toLocaleString();
const priceHtml = p => p.oldPrice > p.price ? `<s class="old">${money(p.oldPrice)}</s> ${money(p.price)}` : money(p.price);
const offBadge = p => p.oldPrice > p.price ? `<span class="off">-${Math.round((1 - p.price / p.oldPrice) * 100)}%</span>` : "";
const page = document.body.dataset.page;
let user = null, products = [], unsubs = [];

function toast(t) { const el = $("#toast"); el.textContent = t; el.style.display = "block"; setTimeout(() => el.style.display = "none", 2500); }
const isAdmin = u => u && ADMIN_EMAILS.includes(u.email);

/* ---------- Email notifications (EmailJS) ----------
   Fill these 3 values after you set up EmailJS (see the steps I sent you).
   While they are empty, no emails are sent and nothing breaks. */
const EMAIL = { service: "service_mrtscwd", template: "template_8gejet4", key: "nYvOJANdS4EU4aNOz" };
const sendMail = async (to, subject, message) => {
  if (!EMAIL.service || !EMAIL.template || !EMAIL.key || !to) return;
  try { await fetch("https://api.emailjs.com/api/v1.0/email/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ service_id: EMAIL.service, template_id: EMAIL.template, user_id: EMAIL.key, template_params: { to_email: to, subject, message } }) }); } catch { }
};
const notifyOrder = (items, f) => {
  const total = items.reduce((t, i) => t + Number(i.price), 0), lines = items.map(i => `• ${i.name} · Size ${i.size} · ${money(i.price)}`).join("\n");
  const info = `Delivery: ${f.get("delivery")}\nAddress: ${f.get("address")}\nPhone: ${f.get("phone")}\nPayment: ${f.get("payment")}${f.get("ref") ? " (ref " + f.get("ref") + ")" : ""}`;
  sendMail(ADMIN_EMAILS[0], "New order from " + user.email, `New order!\n\nCustomer: ${user.email}\n\n${lines}\n\nTotal: ${money(total)}\n\n${info}`);
  sendMail(user.email, "We got your order · Budget Kicks", `Hi! Thanks for ordering from Budget Kicks.\n\n${lines}\n\nTotal: ${money(total)}\n\n${info}\n\nWe will update you when your order moves. You can also chat with us on the website.`);
};
const clearSubs = () => { unsubs.forEach(f => f()); unsubs = []; };
const listen = (q, cb) => unsubs.push(onSnapshot(q, s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), e => toast(e.code)));

const saveErr = x => toast(x.code === "permission-denied" ? "No permission. Paste the latest rules in Firebase > Firestore > Rules, then press Publish." : "Could not save: " + (x.code || x.message));
const slider = (tr, dots, n, ms) => {
  const idx = () => Math.round(tr.scrollLeft / tr.clientWidth), go = i => tr.scrollTo({ left: ((i + n) % n) * tr.clientWidth, behavior: "smooth" });
  const mark = () => dots.forEach((b, k) => b.classList.toggle("on", k === idx()));
  mark(); tr.onscroll = mark; dots.forEach((b, k) => b.onclick = () => go(k));
  let x0 = null, s0 = 0;
  tr.onpointerdown = e => { if (e.pointerType === "mouse") { x0 = e.clientX; s0 = tr.scrollLeft; } };
  tr.onpointermove = e => { if (x0 === null) return; if (!tr.classList.contains("drag") && Math.abs(e.clientX - x0) > 6) { tr.classList.add("drag"); tr.setPointerCapture(e.pointerId); } if (tr.classList.contains("drag")) tr.scrollLeft = s0 - (e.clientX - x0); };
  tr.onpointerup = tr.onpointercancel = e => { if (x0 === null) return; const d = x0 - e.clientX, i = Math.round(s0 / tr.clientWidth); x0 = null; if (!tr.classList.contains("drag")) return; tr.classList.remove("drag"); go(Math.max(0, Math.min(n - 1, d > 60 ? i + 1 : d < -60 ? i - 1 : i))); };
  return n > 1 ? setInterval(() => { if (!tr.classList.contains("drag")) go(idx() + 1); }, ms) : 0;
};
const closeRow = '<div class="xrow"><button type="button" class="xbtn" onclick="this.closest(\'dialog\').close()">Close</button></div>';
/* ---------- Auth ---------- */
function authForm(signup) {
  return `<div class="ah"><img src="logo.png" alt=""><h2>${signup ? "Create your account" : "Welcome back"}</h2><p class="sub">${signup ? "Sign up to order your favorite pairs." : "Log in to order, chat and track your orders."}</p></div>
  <form id="af"><label>Email<input name="email" type="email" required></label>
  <label>Password<input name="password" type="password" minlength="6" required></label>
  ${signup ? "" : `<button type="button" class="link" id="fp" style="margin-top:10px;font-size:13px">Forgot password?</button>`}<p id="aerr" style="color:#b00;font-size:13px;margin-top:8px"></p>
  <button class="solid" style="width:100%;margin-top:12px">${signup ? "Create account" : "Log in"}</button></form>
  <p style="margin-top:14px;font-size:13px">${signup ? "Already have an account?" : "No account yet?"} <button class="link" id="sw">${signup ? "Log in" : "Sign up"}</button></p>`;
}
function openAuth(signup = false) {
  const d = $("#dlg"); d.innerHTML = closeRow + authForm(signup); if (!d.open) d.showModal();
  $("#sw").onclick = () => openAuth(!signup);
  const fp = $("#fp"); if (fp) fp.onclick = async () => {
    const em = $("#af").elements.email.value.trim(), err = $("#aerr"); err.style.color = "#b00";
    if (!em) { err.textContent = "Type your email above first."; return; }
    try { await sendPasswordResetEmail(auth, em); err.style.color = "#0a7a2f"; err.textContent = "Reset link sent. Check your email (and spam folder)."; }
    catch (x) { err.textContent = x.code.replace("auth/", "").replaceAll("-", " "); }
  };
  $("#af").onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await (signup ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(auth, f.get("email"), f.get("password")); d.close(); toast(signup ? "Account created. Welcome!" : "Welcome back!"); }
    catch (err) { $("#aerr").textContent = err.code.replace("auth/", "").replaceAll("-", " "); }
  };
}
function modal(html) { const d = $("#dlg"); d.innerHTML = closeRow + html; if (!d.open) d.showModal(); }
const needLogin = () => { if (!user) { openAuth(); toast("Please log in or sign up first."); return true; } };
const sendBox = `<form class="send" id="sf"><input id="st" placeholder="Type a message" required autocomplete="off"><button class="solid">Send</button></form>`;
const bubbles = (arr, me) => arr.map(m => `<div class="msg ${m.from === me ? "me" : ""}">${esc(m.text)}</div>`).join("") || `<p class="empty">No messages yet.</p>`;

const ic = d => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const CART_SVG = ic('<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2 3h3l2.6 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6"/>');
const TRUST_IC = ['<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>', '<path d="M2 6h11v10H2zM13 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>', '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>', '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'].map(ic);
const DEF_TRUST = [{ title: "100% Authentic", sub: "Genuine branded products" }, { title: "Fast & Reliable Delivery", sub: "Get your orders on time" }, { title: "Cash or GCash", sub: "Multiple payment options" }, { title: "24/7 Support", sub: "We're here to help" }, { title: "Verified Reviews", sub: "Shop with confidence" }];
const upField = (name, max) => `<label>Or upload a picture from your device<input type="file" accept="image/*" data-up="${name}" data-max="${max}"></label>`;
document.addEventListener("change", e => {
  const f = e.target.dataset?.up && e.target.files[0]; if (!f) return; const im = new Image();
  im.onload = () => { const r = Math.min(1, +e.target.dataset.max / im.width), c = document.createElement("canvas"); c.width = im.width * r; c.height = im.height * r; c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    const inp = e.target.form.elements[e.target.dataset.up]; inp.value = c.toDataURL("image/webp", .85); if (inp.value.length > 900000) { inp.value = ""; toast("Picture is too big. Use a smaller one or a URL."); } else toast("Picture ready. Press Save."); };
  im.src = URL.createObjectURL(f);
});
const SYS = { g: "M", u: "US" }, hf = v => String(Math.round(v * 2) / 2);
const baseSizes = p => String(p.sizes || "").split(",").map(x => x.trim()).filter(Boolean).map(x => p.sizeBase === "W" && p.gender !== "Kids" && !isNaN(x) ? hf(+x - 1.5) : x);
const lab = (p, x) => { const n = +x; if (p.gender === "Kids" || isNaN(n)) return x; return hf(SYS.u === "US" ? (SYS.g === "M" ? n : n + 1.5) : n - 1); };
const sizeStr = (p, x) => { const n = +x; return p.gender === "Kids" || isNaN(n) ? "US " + x : `US ${hf(n)} M / ${hf(n + 1.5)} W · UK ${hf(n - 1)}`; };
const sizeTog = p => p.gender === "Kids" ? "<label>Size</label>" : `<div class="tog" id="sys"><span>${["M|Men's", "W|Women's"].map(x => `<button class="chip ${SYS.g === x[0] ? "on" : ""}" data-g="${x[0]}">${x.slice(2)}</button>`).join("")}</span><span>${["US", "UK"].map(u => `<button class="chip ${SYS.u === u ? "on" : ""}" data-u="${u}">${u}</button>`).join("")}</span></div>`;

/* ---------- Shop page ---------- */
function initShop() {
  const grid = $("#products");
  const imgsOf = p => (p.images?.length ? p.images : [p.image]).filter(Boolean);
  const sizesOf = baseSizes;
  const cartBtn = document.createElement("button"); cartBtn.id = "cartBtn"; cartBtn.className = "ib"; cartBtn.setAttribute("aria-label", "Cart");
  $("header nav").insertBefore(cartBtn, $("#authBtn"));
  let cart = []; try { cart = JSON.parse(localStorage.getItem("bk_cart")) || []; } catch { }
  const saveCart = () => { try { localStorage.setItem("bk_cart", JSON.stringify(cart)); } catch { } cartBtn.innerHTML = CART_SVG + `<i>${cart.length}</i>`; };
  saveCart();

  let wish = []; try { wish = JSON.parse(localStorage.getItem("bk_wish")) || []; } catch { }
  const F = { g: "", c: "", b: "", sale: false, nw: false };
  let S = {};
  let pt, sig = "";
  const promoList = () => {
    const nw = products[0], mx = Math.max(0, ...products.map(dis)), sp = products.filter(p => dis(p) === mx)[0] || nw;
    const D = [{ tag: "Limited time", title: mx ? `Up to ${mx}% off` : "Big savings", text: "Don't miss out on these deals.", btn: "Shop sale", img: sp && imgsOf(sp)[0] }, { tag: "", title: "Get the best. For less.", text: "Quality sneakers at small prices.", btn: "Shop now", img: nw && imgsOf(nw)[0] }];
    return (S.promos || [S.p2 || {}, S.p1 || {}]).map((c, i) => { const d = D[i] || {}, v = k => c[k] || d[k] || ""; return { tag: v("tag"), title: v("title"), text: v("text"), btn: v("btn") || "Shop now", img: v("img") }; });
  };
  const applyHome = () => {
    const l = promoList(), key = JSON.stringify([l, S.trust]); if (key === sig) return; sig = key;
    clearInterval(pt); const tr = $("#ptrack");
    tr.innerHTML = l.map((b, i) => `<div class="promo ${i % 2 ? "lt" : "dk"}"><div><small>${esc(b.tag)}</small><h3>${esc(b.title)}</h3><p>${esc(b.text)}</p><button class="${i % 2 ? "white" : "lime"}" ${i === 0 ? 'data-f="sale"' : "data-all"}>${esc(b.btn)}</button></div><div class="pim" style="background-image:${b.img ? `url('${esc(b.img)}')` : "none"}"></div></div>`).join("");
    $("#ppg").innerHTML = l.length > 1 ? l.map(() => "<button aria-label='Banner'></button>").join("") : "";
    pt = slider(tr, [...$("#ppg").children], l.length, 5000);
    $("#trust").innerHTML = (S.trust || DEF_TRUST).map((t, i) => `<div>${TRUST_IC[i % 5]}<span><b>${esc(t.title)}</b><small>${esc(t.sub)}</small></span></div>`).join("");
  };
  onSnapshot(doc(db, "settings", "home"), sn => { S = sn.data() || {}; applyHome(); }, () => { });
  const dis = p => p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  const render = () => {
    const q = $("#searchBox").value.toLowerCase();
    let list = products.filter(p => p.name.toLowerCase().includes(q) && (!F.g || p.gender === F.g || p.gender === "Unisex") && (!F.c || p.category === F.c) && (!F.b || p.brand === F.b) && (!F.sale || dis(p) > 0));
    if (F.nw) list = list.slice(0, 8);
    const tags = [F.g, F.c, F.b, F.sale && "Sale", F.nw && "New arrivals"].filter(Boolean);
    $("#fnote").hidden = !tags.length; $("#fnote").innerHTML = `Showing <b>${esc(tags.join(" · "))}</b> <button class="link" id="clr">Clear</button>`;
    grid.innerHTML = list.map(p => `<article class="card ${p.soldOut ? "sold" : ""}" data-id="${p.id}" tabindex="0"><div class="im" style="background-image:url('${esc(imgsOf(p)[0])}')" role="img" aria-label="${esc(p.name)}">${p.soldOut ? `<span class="badge">Sold out</span>` : ""}${offBadge(p)}<button class="hrt ${wish.includes(p.id) ? "on" : ""}" data-w="${p.id}" aria-label="Wishlist">♥</button></div>
      <h3>${esc([p.brand, p.name].filter(Boolean).join(" "))}</h3><div class="sz">${esc([p.gender, p.category].filter(Boolean).join(" • ") || "Shoes")}</div><div class="pr">${priceHtml(p)}</div><span class="cb">${CART_SVG}</span></article>`).join("") || `<p class="empty">No shoes found.</p>`;
    $("#brands").innerHTML = [...new Set(products.map(p => p.brand).filter(Boolean))].map(b => `<button class="bw ${F.b === b ? "on" : ""}" data-b="${esc(b)}">${esc(b)}</button>`).join("") || `<span class="sub">Brands show up once you add products.</span>`;
    applyHome();
  };
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-g],[data-c],[data-b],[data-f],[data-all],#clr"); if (!t || t.closest("#sys")) return; const d = t.dataset;
    Object.assign(F, { g: d.g || "", c: d.c || "", b: d.b || "", sale: d.f === "sale", nw: d.f === "new" }); if ($("#dlg").open) $("#dlg").close(); render(); $("#shop").scrollIntoView({ behavior: "smooth" });
  });
  listen(query(collection(db, "products"), orderBy("createdAt", "desc")), l => { products = l; render(); });
  let ht;
  const hero = l => {
    clearInterval(ht); const h = $("#hero"), s = l.length ? l : [{ title: "Step up\nyour style", sub: "Premium sneakers. Small prices.", image: "" }];
    h.innerHTML = `<div class="track">${s.map(b => { const t = String(b.title || "").split("\n"); return b.image ? `<div class="sl"><div class="fimg" style="background-image:url('${esc(b.image)}')" role="img" aria-label="Banner"></div></div>`
      : `<div class="sl txt"><div class="hw"><span class="pill">New collection</span><h1>${t.map(esc).join("<br>")}</h1><p>${esc(b.sub)}</p><div class="hb"><button class="lime" data-all>Shop now →</button><a class="btn" href="#brandsRow">Browse brands</a></div></div></div>`; }).join("")}</div>${s.length > 1 ? `<div class="pg">${s.map((_, k) => `<button data-h="${k}">0${k + 1}</button>`).join("")}</div>` : ""}`;
    const tr = h.querySelector(".track"), pg = [...h.querySelectorAll(".pg button")], n = s.length;
    const idx = () => Math.round(tr.scrollLeft / tr.clientWidth), go = i => tr.scrollTo({ left: ((i + n) % n) * tr.clientWidth, behavior: "smooth" });
    const mark = () => pg.forEach((b, k) => b.classList.toggle("on", k === idx()));
    mark(); tr.onscroll = mark; pg.forEach(b => b.onclick = () => go(+b.dataset.h));
    let x0 = null, s0 = 0;
    tr.onpointerdown = e => { if (e.pointerType === "mouse") { x0 = e.clientX; s0 = tr.scrollLeft; } };
    tr.onpointermove = e => { if (x0 === null) return; if (!tr.classList.contains("drag") && Math.abs(e.clientX - x0) > 6) { tr.classList.add("drag"); tr.setPointerCapture(e.pointerId); } if (tr.classList.contains("drag")) tr.scrollLeft = s0 - (e.clientX - x0); };
    tr.onpointerup = tr.onpointercancel = e => { if (x0 === null) return; const d = x0 - e.clientX, i = Math.round(s0 / tr.clientWidth); x0 = null; if (!tr.classList.contains("drag")) return; tr.classList.remove("drag"); go(Math.max(0, Math.min(n - 1, d > 60 ? i + 1 : d < -60 ? i - 1 : i))); };
    if (n > 1) ht = setInterval(() => { if (!tr.matches(":hover") && !tr.classList.contains("drag")) go(idx() + 1); }, 5000);
  };
  onSnapshot(query(collection(db, "banners"), orderBy("createdAt")), sn => hero(sn.docs.map(d => d.data())), () => hero([]));
  $("#searchBtn").onclick = () => { const b = $("#searchBox"); b.classList.toggle("on"); b.focus(); };
  $("#searchBox").oninput = render;
  $("#authBtn").onclick = () => user ? signOut(auth) : openAuth();
  grid.onclick = e => { const w = e.target.closest("[data-w]"); if (w) { const i = w.dataset.w; wish = wish.includes(i) ? wish.filter(x => x !== i) : [...wish, i]; try { localStorage.setItem("bk_wish", JSON.stringify(wish)); } catch { } return render(); } const c = e.target.closest("[data-id]"); if (c) detail(c.dataset.id); };
  grid.onkeydown = e => { if (e.key === "Enter") { const c = e.target.closest("[data-id]"); if (c) detail(c.dataset.id); } };

  function detail(id) {
    const p = products.find(x => x.id === id); if (!p) return;
    const imgs = imgsOf(p), sizes = sizesOf(p); let size = sizes[0] || "-";
    modal(`<div class="gal"><div class="main" id="gm" style="background-image:url('${esc(imgs[0])}')"></div>
      ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((u, i) => `<button class="th ${i ? "" : "on"}" data-i="${i}" style="background-image:url('${esc(u)}')" aria-label="Photo ${i + 1}"></button>`).join("")}</div>` : ""}</div>
      <div class="nm big"><div><small>Brand</small><span>${esc(p.brand || "-")}</span></div><div class="r"><small>Name</small><h2>${esc(p.name)}</h2></div></div><p class="pr2" style="text-align:center">${priceHtml(p)}</p>
      ${sizeTog(p)}<div class="chips" id="chips">${sizes.map((x, i) => `<button class="chip ${i ? "" : "on"}" data-s="${esc(x)}">${esc(lab(p, x))}</button>`).join("")}</div>
      <div class="two" style="margin-top:18px">${p.soldOut ? `<button disabled style="grid-column:1/-1">Sold out</button>` : `<button id="addCart">Add to cart</button><button class="solid" id="buyNow">Buy now</button>`}</div>`);
    $(".gal").onclick = e => {
      const t = e.target.closest(".th"); if (!t) return;
      $("#gm").style.backgroundImage = "url(" + JSON.stringify(imgs[t.dataset.i]) + ")";
      document.querySelectorAll(".th").forEach(x => x.classList.toggle("on", x === t));
    };
    $("#chips").onclick = e => {
      const c = e.target.closest(".chip"); if (!c) return; size = c.dataset.s;
      document.querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === c));
    };
    const st = $("#sys"); if (st) st.onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.g) SYS.g = b.dataset.g; if (b.dataset.u) SYS.u = b.dataset.u; st.querySelectorAll("button").forEach(x => x.classList.toggle("on", x.dataset.g ? x.dataset.g === SYS.g : x.dataset.u === SYS.u)); document.querySelectorAll("#chips .chip").forEach(c => c.textContent = lab(p, c.dataset.s)); };
    if (p.soldOut) return;
    $("#addCart").onclick = () => { if (needLogin()) return; cart.push({ id: p.id, size }); saveCart(); toast("Added to cart."); };
    $("#buyNow").onclick = () => { if (needLogin()) return; orderForm(p, size); };
  }

  const checkoutFields = () => `<label>Delivery<select name="delivery"><option>Ship</option><option>Meet up</option></select></label>
    <label><span id="addrT">Shipping address</span><textarea name="address" rows="2" required></textarea></label>
    <label>Phone<input name="phone" required></label>
    <label>Payment<select name="payment"><option>Cash</option><option>GCash</option></select></label>
    <div class="note" id="payNote"></div>
    <label id="refL" hidden>GCash reference number<input name="ref"></label>`;
  function bindCheckout(form, amount) {
    const el = form.elements, sync = () => {
      const meet = el.delivery.value === "Meet up", pay = el.payment.value;
      $("#addrT").textContent = meet ? "Meet-up place and time" : "Shipping address";
      $("#refL").hidden = pay !== "GCash"; el.ref.required = pay === "GCash";
      $("#payNote").textContent = pay === "Cash" ? (meet ? "Pay in cash when we meet." : "Pay in cash when your order arrives.")
        : `Send ${money(amount)} to GCash ${GCASH.number} (${GCASH.name}), then enter the reference number below.`;
    };
    el.delivery.onchange = el.payment.onchange = sync; sync();
  }
  const orderExtra = f => ({ delivery: f.get("delivery"), address: f.get("address"), phone: f.get("phone"), payment: f.get("payment"), paymentRef: f.get("ref") || "", paid: false });

  function orderForm(p, size) {
    const sizes = sizesOf(p);
    modal(`<h2>${esc(p.name)}</h2><p style="text-align:center">${money(p.price)}</p>
      <form id="of"><label>Size<select name="size">${sizes.map(x => `<option value="${esc(x)}" ${x === size ? "selected" : ""}>${esc(lab(p, x))}</option>`).join("")}</select></label>
      ${checkoutFields()}
      <button class="solid" style="width:100%;margin-top:14px">Place order</button></form>`);
    bindCheckout($("#of"), p.price);
    $("#of").onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      const now = products.find(x => x.id === p.id);
      if (!now || now.soldOut) { $("#dlg").close(); return toast("Sorry, this item just sold out."); }
      await addDoc(collection(db, "orders"), { userId: user.uid, email: user.email, productId: p.id, name: p.name, price: p.price, size: sizeStr(p, f.get("size")), ...orderExtra(f), status: "To Ship", createdAt: serverTimestamp() });
      notifyOrder([{ name: p.name, price: p.price, size: sizeStr(p, f.get("size")) }], f); $("#dlg").close(); toast("Order placed!");
    };
  }

  cartBtn.onclick = openCart;
  $("#wishBtn").onclick = () => {
    const l = products.filter(p => wish.includes(p.id));
    modal(`<h2>Wishlist</h2>${l.map(p => `<div class="row"><div><strong>${esc(p.name)}</strong><br><small>${priceHtml(p)}</small></div><button data-wv="${p.id}">View</button></div>`).join("") || `<p class="empty">Tap the heart on a shoe to save it here.</p>`}`);
    $("#dlg").onclick = e => { const id = e.target.dataset.wv; if (id) { $("#dlg").onclick = null; detail(id); } };
  };
  function openCart() {
    const items = cart.map((c, i) => ({ ...c, i, p: products.find(x => x.id === c.id) })).filter(x => x.p);
    const ok = items.filter(x => !x.p.soldOut), total = ok.reduce((t, x) => t + Number(x.p.price), 0);
    modal(`<h2>My cart</h2>${items.length ? `${items.map(x => `<div class="row"><div><strong>${esc(x.p.name)}</strong><br><small>Size ${esc(x.size)} · ${money(x.p.price)}${x.p.soldOut ? " · Sold out" : ""}</small></div><button data-rm="${x.i}">Remove</button></div>`).join("")}
      <p style="text-align:right;margin:8px 0"><strong>Total: ${money(total)}</strong></p>
      <form id="cf">${checkoutFields()}
      <button class="solid" style="width:100%;margin-top:14px">Checkout</button></form>` : `<p class="empty">Your cart is empty.</p>`}`);
    document.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { cart.splice(+b.dataset.rm, 1); saveCart(); openCart(); });
    if (!items.length) return;
    bindCheckout($("#cf"), total);
    $("#cf").onsubmit = async e => {
      e.preventDefault();
      if (!user) { openAuth(); return toast("Please log in or sign up first."); }
      if (!ok.length) return toast("Nothing available to check out.");
      const f = new FormData(e.target), done = [], items = [];
      for (const x of ok) {
        await addDoc(collection(db, "orders"), { userId: user.uid, email: user.email, productId: x.p.id, name: x.p.name, price: x.p.price, size: sizeStr(x.p, x.size), ...orderExtra(f), status: "To Ship", createdAt: serverTimestamp() });
        done.push(x.i); items.push({ name: x.p.name, price: x.p.price, size: sizeStr(x.p, x.size) });
      }
      if (items.length) notifyOrder(items, f); cart = cart.filter((_, i) => !done.includes(i)); saveCart(); $("#dlg").close(); toast(`${done.length} order(s) placed!`);
    };
  }
  $("#ordersBtn").onclick = () => {
    if (needLogin()) return;
    modal(`<h2>My orders</h2><div id="ol"></div>`);
    listen(query(collection(db, "orders"), where("userId", "==", user.uid)), l => {
      l.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      $("#ol").innerHTML = l.map(o => `<div class="row"><div><strong>${esc(o.name)}</strong><br><small>Size ${esc(o.size)} · ${money(o.price)}<br>${esc(o.delivery || "Ship")} · ${esc(o.payment || "Cash")} · ${o.paid ? "Paid" : "Unpaid"}</small></div><span class="tag ${o.status === "Completed" ? "done" : ""}">${esc(o.status)}</span></div>`).join("") || `<p class="empty">You have no orders yet.</p>`;
    });
  };
  $("#chatBtn").onclick = () => {
    if (needLogin()) return;
    modal(`<h2>Chat with shop</h2><div class="chat" id="cl"></div>${sendBox}`);
    listen(query(collection(db, "chats", user.uid, "messages"), orderBy("createdAt")), l => { const c = $("#cl"); c.innerHTML = bubbles(l, "user"); c.scrollTop = c.scrollHeight; });
    $("#sf").onsubmit = async e => {
      e.preventDefault(); const text = $("#st").value.trim(); $("#st").value = "";
      await setDoc(doc(db, "chats", user.uid), { email: user.email, last: text, updatedAt: serverTimestamp() }, { merge: true });
      await addDoc(collection(db, "chats", user.uid, "messages"), { text, from: "user", createdAt: serverTimestamp() });
    };
  };
  $("#reviewBtn").onclick = () => {
    modal(`<h2>Reviews</h2>${user ? `<form id="rf"><label>Rating<select name="rating">${[5, 4, 3, 2, 1].map(n => `<option>${n}</option>`).join("")}</select></label>
      <label>Your review<textarea name="text" rows="2" required></textarea></label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="anon" style="width:auto;margin:0"> Post as anonymous</label><button class="solid" style="margin-top:10px">Post review</button></form>` : `<p><button class="link" id="rl">Log in</button> to leave a review.</p>`}
      <div id="rv" style="margin-top:16px"></div>`);
    if (!user) $("#rl").onclick = () => openAuth();
    else $("#rf").onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); await addDoc(collection(db, "reviews"), { email: f.get("anon") ? "Anonymous" : user.email, rating: +f.get("rating"), text: f.get("text"), createdAt: serverTimestamp() }); e.target.reset(); };
    listen(query(collection(db, "reviews"), orderBy("createdAt", "desc")), l => $("#rv").innerHTML = reviewRows(l));
  };
}
const reviewRows = (l, del) => l.map(r => `<div class="row"><div><strong>${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</strong> <small>${esc(r.email)}</small><br>${esc(r.text)}</div>${del ? `<button data-del="${r.id}">Delete</button>` : ""}</div>`).join("") || `<p class="empty">No reviews yet.</p>`;

/* ---------- Admin page ---------- */
function initAdmin() {
  const view = $("#view"), nav = $("#adminNav");
  $("#outBtn").onclick = () => signOut(auth);
  nav.onclick = e => { const b = e.target.closest("[data-v]"); if (b) show(b.dataset.v); };
  const home = document.createElement("a"); home.className = "btn"; home.href = "index.html"; home.target = "_blank"; home.textContent = "Home"; nav.prepend(home);

  /* ---- new-chat alerts (sound, badge, browser notification) ---- */
  const seenKey = "bk_chat_seen"; let seen = {}, lastList = [], chatsNow = {}, openUid = null, cw = null, first = true, ac = null;
  try { seen = JSON.parse(localStorage.getItem(seenKey)) || {}; } catch { }
  const saveSeen = () => { try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch { } };
  const ts = c => c.updatedAt?.toMillis?.() || 0;
  const isUnread = c => !String(c.last || "").startsWith("You: ") && ts(c) > (seen[c.id] || 0);
  const badge = () => { const n = lastList.filter(isUnread).length, b = nav.querySelector('[data-v="chat"]'); b.innerHTML = n ? `Chat <i class="dot">${n}</i>` : "Chat"; document.title = (n ? `(${n}) ` : "") + "Budget Kicks · Admin"; };
  const markSeen = uid => { seen[uid] = chatsNow[uid] || Date.now(); saveSeen(); badge(); };
  const unlock = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { } };
  document.addEventListener("click", unlock);
  const beep = () => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.connect(g); g.connect(ac.destination); o.frequency.value = 880; g.gain.setValueAtTime(.2, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .6); o.start(); o.stop(ac.currentTime + .6); };
  const ping = c => {
    beep(); navigator.vibrate?.(200); toast("New message from " + c.email);
    try { if ("Notification" in window && Notification.permission === "granted") new Notification("New chat message", { body: `${c.email}: ${c.last}`, icon: "logo.png" }); } catch { }
  };
  const stopWatch = () => { if (cw) cw(); cw = null; };
  const startWatch = () => {
    stopWatch(); first = true;
    cw = onSnapshot(query(collection(db, "chats"), orderBy("updatedAt", "desc")), sn => {
      lastList = sn.docs.map(d => ({ id: d.id, ...d.data() })); lastList.forEach(c => chatsNow[c.id] = ts(c));
      if (first && localStorage.getItem(seenKey) === null) { lastList.forEach(c => seen[c.id] = ts(c)); saveSeen(); }
      if (!first) sn.docChanges().forEach(ch => {
        if (ch.type === "removed" || ch.doc.metadata.hasPendingWrites) return; const c = { id: ch.doc.id, ...ch.doc.data() }; if (!isUnread(c)) return;
        if (c.id === openUid && document.visibilityState === "visible") markSeen(c.id); else ping(c);
      });
      first = false; badge();
    }, () => { });
  };
  const nb = document.createElement("button"); nb.textContent = "Enable alerts"; nb.id = "notifBtn"; nav.insertBefore(nb, $("#outBtn"));
  if ("Notification" in window && Notification.permission === "granted") nb.hidden = true;
  nb.onclick = async () => { unlock(); beep(); try { if ("Notification" in window) await Notification.requestPermission(); } catch { } nb.hidden = true; toast("Alerts on. Keep this page open to get them."); };

  function gate(msg) {
    nav.hidden = true; clearSubs(); stopWatch();
    view.innerHTML = `<div class="panel" style="max-width:380px;margin:40px auto"><h2>Admin</h2><p class="sub">${msg}</p>
      <form id="lf"><label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" required></label>
      <button class="solid" style="width:100%;margin-top:14px">Log in</button></form></div>`;
    $("#lf").onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); try { await signInWithEmailAndPassword(auth, f.get("email"), f.get("password")); } catch (err) { toast(err.code); } };
  }
  window.__gate = gate; window.__open = () => { nav.hidden = false; startWatch(); show("products"); };

  function show(v) {
    clearSubs(); openUid = null;
    if (v === "products") {
      view.innerHTML = `<h1>Edit list</h1><div class="panel"><h2 id="ph">Add product</h2><form id="pf">
        <div class="two"><label>Name<input name="name" required></label><div class="two"><label>Sale price (₱)<input name="price" type="number" min="0" required></label><label>Original price (₱, optional)<input name="oldPrice" type="number" min="0"></label></div></div>
        <div class="two"><label>Image URLs (one per line, first is the cover)<textarea name="images" rows="3" required></textarea></label><label>Sizes (e.g. 7, 8, 9)<input name="sizes" required></label></div>
        <div class="two"><label>Brand<input name="brand" placeholder="Nike" required></label><label>Sizes above are<select name="sizeBase"><option value="M">Men's US</option><option value="W">Women's US</option></select></label></div>
        <div class="two"><label>For<select name="gender"><option>Men</option><option>Women</option><option>Kids</option><option>Unisex</option></select></label><label>Category<select name="category">${["Running", "Lifestyle", "Basketball", "Training", "Sneakers", "Slides", "Boots"].map(c => `<option>${c}</option>`).join("")}</select></label></div>
        <button class="solid" id="pbtn" style="margin-top:14px">Add product</button> <button type="button" id="pcancel" hidden>Cancel</button></form></div><h2>Products</h2><div id="pl"></div>`;
      let editId = null, items = [];
      const resetForm = () => { editId = null; $("#pf").reset(); $("#ph").textContent = "Add product"; $("#pbtn").textContent = "Add product"; $("#pcancel").hidden = true; };
      $("#pcancel").onclick = resetForm;
      $("#pf").onsubmit = async e => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
        const images = f.images.split("\n").map(x => x.trim()).filter(Boolean); delete f.images;
        const data = { ...f, images, image: images[0], price: +f.price, oldPrice: f.oldPrice ? +f.oldPrice : null };
        if (editId) { await updateDoc(doc(db, "products", editId), data); toast("Product updated."); }
        else { await addDoc(collection(db, "products"), { ...data, createdAt: serverTimestamp() }); toast("Product added."); }
        resetForm();
      };
      listen(query(collection(db, "products"), orderBy("createdAt", "desc")), l => {
        items = l;
        $("#pl").innerHTML = l.map(p => `<div class="row"><div><strong>${esc(p.name)}</strong><br><small>${priceHtml(p)} · Sizes ${esc(p.sizes)}</small></div><span>${p.soldOut ? `<span class="tag done">Sold out</span> ` : ""}<button data-edit="${p.id}">Edit</button> <button data-sold="${p.soldOut ? 0 : 1}" data-id="${p.id}">${p.soldOut ? "Restock" : "Mark sold out"}</button> <button class="link" data-rm="${p.id}">Delete</button></span></div>`).join("") || `<p class="empty">No products yet.</p>`;
      });
      $("#pl").onclick = async e => {
        const eid = e.target.dataset.edit;
        if (eid) {
          const p = items.find(x => x.id === eid); if (!p) return; const el = $("#pf").elements; editId = eid;
          el.name.value = p.name; el.price.value = p.price; el.oldPrice.value = p.oldPrice || ""; el.sizes.value = p.sizes; ["brand", "category", "gender", "sizeBase"].forEach(k => { if (p[k]) el[k].value = p[k]; }); el.images.value = (p.images?.length ? p.images : [p.image]).filter(Boolean).join("\n");
          $("#ph").textContent = "Edit product"; $("#pbtn").textContent = "Save changes"; $("#pcancel").hidden = false;
          return window.scrollTo({ top: 0, behavior: "smooth" });
        }
        const sid = e.target.dataset.sold; if (sid !== undefined) { await updateDoc(doc(db, "products", e.target.dataset.id), { soldOut: sid === "1" }); return toast(sid === "1" ? "Marked as sold out." : "Back in stock."); }
        const id = e.target.dataset.rm; if (id && confirm("Delete this product permanently?")) { await deleteDoc(doc(db, "products", id)); toast("Product deleted."); } };
    }
    if (v === "banners") {
      view.innerHTML = `<h1>Banner</h1><p class="sub" style="margin-bottom:16px">Top banner pictures. Press + to add one.</p><div class="bgrid" id="bl"></div><h2 style="margin:32px 0 12px">Bottom sections</h2><div id="hs"></div>`;
      let bs = [], HS = {};
      const plist = () => HS.promos || [HS.p2 || {}, HS.p1 || {}];
      const drawHs = () => { const n = plist().length; $("#hs").innerHTML = plist().map((_, i) => `<div class="row"><strong>Banner ${i + 1}</strong><span class="acts"><button data-pe="${i}">Edit</button>${n > 1 ? `<button class="link" data-pd="${i}">Delete</button>` : ""}</span></div>`).join("") + `<button class="plus slim" data-pa="1"><b>+</b>Add banner</button><div class="row"><strong>Info strip</strong><button data-hs="trust">Edit</button></div>`; };
      const savePromos = async l => { try { await setDoc(doc(db, "settings", "home"), { promos: l }, { merge: true }); $("#dlg").close(); toast("Saved. The banner is updated."); } catch (x) { saveErr(x); } };
      const editPromo = i => {
        const l = plist(), c = l[i] || {};
        modal(`<h2>Banner ${i + 1}</h2><form id="hf" autocomplete="off"><label>Picture URL<input name="img" value="${esc(c.img)}"></label>${upField("img", 1000)}<label>Small label<input name="tag" value="${esc(c.tag)}"></label><label>Title<input name="title" value="${esc(c.title)}"></label><label>Text<input name="text" value="${esc(c.text)}"></label><label>Button text<input name="btn" value="${esc(c.btn)}"></label><button class="solid" style="width:100%;margin-top:14px">Save</button></form>`);
        $("#hf").onsubmit = ev => { ev.preventDefault(); const n = [...l]; n[i] = Object.fromEntries(new FormData(ev.target)); savePromos(n); };
      };
      unsubs.push(onSnapshot(doc(db, "settings", "home"), sn => { HS = sn.data() || {}; drawHs(); }));
      drawHs();
      $("#hs").onclick = e => {
        const t = e.target.dataset;
        if (t.pe !== undefined) return editPromo(+t.pe);
        if (t.pa) return editPromo(plist().length);
        if (t.pd !== undefined) { if (confirm("Delete this banner?")) savePromos(plist().filter((_, i) => i !== +t.pd)); return; }
        const k = t.hs; if (!k) return;
        if (k === "trust") {
          const T = [...(HS.trust || DEF_TRUST), {}, {}, {}, {}, {}].slice(0, 5);
          modal(`<h2>Info strip</h2><p class="sub">Leave a title empty to hide that box.</p><form id="hf" autocomplete="off">${T.map((t, i) => `<div class="two"><label>Title<input name="t${i}" value="${esc(t.title)}"></label><label>Text<input name="s${i}" value="${esc(t.sub)}"></label></div>`).join("")}<button class="solid" style="width:100%;margin-top:14px">Save</button></form>`);
          $("#hf").onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); const trust = [0, 1, 2, 3, 4].map(i => ({ title: f["t" + i].trim(), sub: f["s" + i].trim() })).filter(t => t.title); try { await setDoc(doc(db, "settings", "home"), { trust }, { merge: true }); $("#dlg").close(); toast("Saved."); } catch (x) { saveErr(x); } };
          return;
        }
      };
      const edit = (b, id) => {
        modal(`<h2>${id ? "Edit" : "New"} banner</h2><form id="bf"><label>Banner picture URL (wide picture, about 2100×800)<input name="image" value="${esc(b.image)}" required></label>${upField("image", 1800)}<button class="solid" style="width:100%;margin-top:14px">Save banner</button></form>`);
        $("#bf").onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); try { if (id) await updateDoc(doc(db, "banners", id), d); else await addDoc(collection(db, "banners"), { ...d, createdAt: serverTimestamp() }); $("#dlg").close(); toast("Banner saved."); } catch (x) { saveErr(x); } };
      };
      listen(query(collection(db, "banners"), orderBy("createdAt")), l => {
        bs = l;
        $("#bl").innerHTML = l.map((b, i) => `<div class="bt"><div class="bimg" style="background-image:url('${esc(b.image)}')"></div><strong>Banner 0${i + 1}</strong><span class="acts"><button data-be="${b.id}">Edit</button><button class="link" data-bd="${b.id}">Delete</button></span></div>`).join("") + `<button class="plus" id="addB"><b>+</b>Add banner</button>`;
      });
      $("#bl").onclick = async e => {
        if (e.target.closest("#addB")) return edit({}, null);
        const be = e.target.dataset.be; if (be) return edit(bs.find(x => x.id === be), be);
        const bd = e.target.dataset.bd; if (bd && confirm("Delete this banner?")) { await deleteDoc(doc(db, "banners", bd)); toast("Banner deleted."); }
      };
    }
    if (v === "orders" || v === "history") {
      const hist = v === "history", live = ["To Ship", "To Receive"]; let cur = [];
      view.innerHTML = `<h1>${hist ? "History" : "Orders"}</h1>${hist ? `<p class="sub" id="tot" style="margin-bottom:12px"></p>` : ""}<div id="ol"></div>`;
      listen(query(collection(db, "orders"), orderBy("createdAt", "desc")), all => {
        cur = all; const l = all.filter(o => live.includes(o.status) !== hist);
        if (hist) $("#tot").textContent = `Completed sales: ${money(l.filter(o => o.status === "Completed").reduce((t, o) => t + Number(o.price), 0))}`;
        $("#ol").innerHTML = l.map(o => `<div class="row"><div><strong>${esc(o.name)}</strong> · Size ${esc(o.size)} · ${money(o.price)}<br><small>${o.createdAt ? o.createdAt.toDate().toLocaleDateString() : ""} · ${esc(o.email)} · ${esc(o.phone)}<br>${esc(o.delivery || "Ship")}: ${esc(o.address)}<br>Payment: ${esc(o.payment || "Cash")}${o.paymentRef ? " · Ref " + esc(o.paymentRef) : ""}</small></div>
          <span class="acts"><button data-paid="${o.id}" data-p="${o.paid ? 0 : 1}">${o.paid ? "Paid ✓" : "Mark paid"}</button><select data-oid="${o.id}" style="width:auto">${STATUSES.map(s => `<option ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}</select></span></div>`).join("") || `<p class="empty">${hist ? "No finished orders yet." : "No active orders."}</p>`;
      });
      $("#ol").onclick = e => { const id = e.target.dataset.paid, pd = e.target.dataset.p === "1"; if (id) updateDoc(doc(db, "orders", id), { paid: pd }).then(() => { const o = cur.find(x => x.id === id); if (pd && o) sendMail(o.email, "Payment received · Budget Kicks", `Hi! We received your payment for ${o.name} (Size ${o.size}). Thank you!`); toast("Payment updated."); }); };
      $("#ol").onchange = e => { const id = e.target.dataset.oid, val = e.target.value; if (id) updateDoc(doc(db, "orders", id), { status: val }).then(() => { const o = cur.find(x => x.id === id); if (o) sendMail(o.email, "Order update · Budget Kicks", `Hi! Your order for ${o.name} (Size ${o.size}) is now: ${val}.

Thank you for shopping with Budget Kicks!`); toast(live.includes(val) === hist ? "Status updated. Order moved." : "Status updated."); }); };
    }
    if (v === "chat") {
      view.innerHTML = `<h1>Chat</h1><div class="two" style="grid-template-columns:240px 1fr"><div id="cu"></div><div id="ct"><p class="empty">Select a customer.</p></div></div>`;
      listen(query(collection(db, "chats"), orderBy("updatedAt", "desc")), l => {
        $("#cu").innerHTML = l.map(c => `<div class="row"><button class="link" data-uid="${c.id}" data-em="${esc(c.email)}" style="text-align:left">${esc(c.email)}${isUnread(c) ? ' <span class="tag done">New</span>' : ""}<br><small>${esc(c.last)}</small></button></div>`).join("") || `<p class="empty">No chats yet.</p>`;
      });
      let thread = () => {};
      $("#cu").onclick = e => {
        const b = e.target.closest("[data-uid]"); if (!b) return; const uid = b.dataset.uid; thread(); openUid = uid; markSeen(uid); b.querySelector(".tag")?.remove();
        $("#ct").innerHTML = `<h2>${b.dataset.em}</h2><div class="chat" id="cl"></div>${sendBox}`;
        thread = onSnapshot(query(collection(db, "chats", uid, "messages"), orderBy("createdAt")), s => { const c = $("#cl"); c.innerHTML = bubbles(s.docs.map(d => d.data()), "admin"); c.scrollTop = c.scrollHeight; });
        unsubs.push(() => thread());
        $("#sf").onsubmit = async ev => { ev.preventDefault(); const text = $("#st").value.trim(); $("#st").value = ""; await addDoc(collection(db, "chats", uid, "messages"), { text, from: "admin", createdAt: serverTimestamp() }); await updateDoc(doc(db, "chats", uid), { last: "You: " + text, updatedAt: serverTimestamp() }); };
      };
    }
    if (v === "reviews") {
      view.innerHTML = `<h1>Reviews</h1><div id="rv"></div>`;
      listen(query(collection(db, "reviews"), orderBy("createdAt", "desc")), l => $("#rv").innerHTML = reviewRows(l, true));
      $("#rv").onclick = e => e.target.dataset.del && deleteDoc(doc(db, "reviews", e.target.dataset.del));
    }
  }
}

/* ---------- Boot ---------- */
if (page === "shop" && !$("#ptrack")) document.body.insertAdjacentHTML("afterbegin", '<p style="background:#d11;color:#fff;padding:12px;text-align:center">Your index.html is outdated. Replace it with the newest index.html, then press Ctrl+F5.</p>');
else if (page === "shop") initShop(); else initAdmin();
onAuthStateChanged(auth, u => {
  user = u;
  if (page === "shop") { $("#authBtn").textContent = u ? "Log out" : "Log in"; if (u && $("#dlg").open && $("#af")) $("#dlg").close(); }
  else if (!u) window.__gate("Log in with the admin account.");
  else if (!isAdmin(u)) { signOut(auth); window.__gate("This account is not an admin."); }
  else window.__open();
});
