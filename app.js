"use strict";
const ORIGINAL = "Lịch Magina";
const CITIES = [["Asia/Ho_Chi_Minh","Hà Nội"],["America/Los_Angeles","Los Angeles"],["Asia/Ho_Chi_Minh","Hồ Chí Minh"],["Asia/Tokyo","Tokyo"],["Asia/Seoul","Seoul"],["Asia/Shanghai","Bắc Kinh"],["Asia/Singapore","Singapore"],["Asia/Kolkata","Ấn Độ"],["Asia/Dubai","Dubai"],["Europe/Moscow","Moscow"],["Europe/Berlin","Berlin"],["Europe/London","London"],["America/New_York","New York"],["Australia/Sydney","Sydney"],["UTC","UTC"],["Asia/Bangkok","Bangkok"],["Asia/Taipei","Đài Bắc"],["Europe/Paris","Paris"]];
const $ = id => document.getElementById(id);
const stage = $("stage"), dlg = $("dlg");
const native = window.Android || null;

function read(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { alert("Không lưu được: " + e.message); } }

const cfg = Object.assign({ h12: false, secs: true, colors: {}, lang: "vi", name: ORIGINAL, months: 1, zoom: 1, status: "", statusColor: "#2a5bd7", showStatus: false, snap: true, pad: 0.035, lunar: true,
  clocks: [{ tz: "Asia/Ho_Chi_Minh", label: "Hà Nội", company: true }],
  layout: null, hidden: [], year: 0 }, read("magina.cfg", {}));
let notes = read("magina.notes", []);
let lock = read("magina.lock", null), locked = false, choosing = false; /* mật khẩu khoá app */
let dayColors = read("magina.daycolors", {}); /* màu nền người dùng chọn cho ngày: "múi|yyyy-mm-dd" -> #rrggbb */
/* mỗi lịch tự lật tháng riêng và có ghi chú riêng (n.zone = số thứ tự đồng hồ) */
let offsets = {}, editing = false, backup = null, selected = null, items = [];
/* lịch riêng: mỗi múi giờ một lịch. slot(z).own là mã lịch, sheets[mã] = { img, grids, year } */
const sheets = {};
const slot = z => cfg.clocks[z] || cfg;
const sheetAt = z => sheets[slot(z).own];
/* giờ nhắc tính theo múi giờ của lịch chứa ghi chú, nên đổi đồng hồ thì phải hẹn lại chuông */
const zoneList = () => cfg.clocks.map(c => c.tz).join();
let alarmZones = zoneList();
const saveCfg = () => {
  write("magina.cfg", cfg); syncWidget();
  if (zoneList() !== alarmZones) { alarmZones = zoneList(); syncAlarms(); }
};
function saveNotes() { write("magina.notes", notes); syncAlarms(); syncWidget(); }

/* ---------- thời gian, âm lịch ---------- */
const pad = n => String(n).padStart(2, "0");
const iso = (y, m, d) => y + "-" + pad(m) + "-" + pad(d);
function nowIn(tz) {
  const p = {};
  for (const x of new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date())) p[x.type] = +x.value;
  return p;
}
const today = () => cfg.clocks.length ? nowIn(cfg.clocks[0].tz) : (d => ({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }))(new Date());
/* mỗi múi giờ có một lịch tháng riêng (đồng hồ 1 luôn có, các đồng hồ sau tắt được) */
const todayIn = z => cfg.clocks[z] ? nowIn(cfg.clocks[z].tz) : today();
const calZones = () => [0, ...cfg.clocks.map((c, i) => i).filter(i => i && cfg.clocks[i].cal !== false)];
const Lunar = (() => {
  const R = Math.PI / 180, F = Math.floor, T = Math.trunc;
  function jdn(d, m, y) { const a = T((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3; return d + T((153 * mm + 2) / 5) + 365 * yy + T(yy / 4) - T(yy / 100) + T(yy / 400) - 32045; }
  function newMoon(k) {
    const t = k / 1236.85, t2 = t * t, t3 = t2 * t;
    let jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 1.55e-7 * t3;
    jd += 0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * R);
    const M = 359.2242 + 29.10535608 * k - 3.33e-5 * t2 - 3.47e-6 * t3, P = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 1.236e-5 * t3, Fm = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 2.39e-6 * t3;
    let c = (0.1734 - 0.000393 * t) * Math.sin(M * R) + 0.0021 * Math.sin(2 * R * M);
    c += -0.4068 * Math.sin(P * R) + 0.0161 * Math.sin(2 * R * P) - 0.0004 * Math.sin(3 * R * P);
    c += 0.0104 * Math.sin(2 * R * Fm) - 0.0051 * Math.sin(R * (M + P)) - 0.0074 * Math.sin(R * (M - P));
    c += 0.0004 * Math.sin(R * (2 * Fm + M)) - 0.0004 * Math.sin(R * (2 * Fm - M)) - 0.0006 * Math.sin(R * (2 * Fm + P));
    c += 0.001 * Math.sin(R * (2 * Fm - P)) + 0.0005 * Math.sin(R * (2 * P + M));
    const dt = t < -11 ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 8.45e-6 * t3 - 8.1e-8 * t * t3 : -0.000278 + 0.000265 * t + 0.000262 * t2;
    return F(jd + c - dt + 0.5 + 7 / 24);
  }
  function sector(j) {
    const t = (j - 0.5 - 7 / 24 - 2451545) / 36525, t2 = t * t;
    const M = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 4.8e-7 * t * t2, L = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
    const C = (1.9146 - 0.004817 * t - 1.4e-5 * t2) * Math.sin(R * M) + (0.019993 - 0.000101 * t) * Math.sin(2 * R * M) + 0.00029 * Math.sin(3 * R * M);
    let l = (L + C) * R; l -= Math.PI * 2 * F(l / (Math.PI * 2));
    return F(l / Math.PI * 6);
  }
  function month11(y) { const k = F((jdn(31, 12, y) - 2415021) / 29.530588853), n = newMoon(k); return sector(n) < 9 ? n : newMoon(k - 1); }
  function leap(a11) { const k = F((a11 - 2415021.076998695) / 29.530588853 + 0.5); let i = 1, arc = sector(newMoon(k + i)), last; do { last = arc; i++; arc = sector(newMoon(k + i)); } while (arc !== last && i < 14); return i - 1; }
  function convert(y, m, d) {
    const n = jdn(d, m, y), k = F((n - 2415021.076998695) / 29.530588853);
    let start = newMoon(k + 1); if (start > n) start = newMoon(k);
    let a = month11(y), b = a; if (a >= start) a = month11(y - 1); else b = month11(y + 1);
    const day = n - start + 1, diff = T((start - a) / 29); let month = diff + 11;
    if (b - a > 365 && diff >= leap(a)) month = diff + 10;
    if (month > 12) month -= 12;
    return { day, month };
  }
  return { convert, label(y, m, d) { const l = convert(y, m, d); return l.day === 1 || d === 1 ? l.day + "/" + l.month : String(l.day); } };
})();

/* ---------- bố cục ---------- */
function monthList(z = 0) {
  const t = todayIn(z), n = cfg.months, list = [], offset = offsets[z] || 0;
  const base = new Date(t.year, n === 12 ? 0 : t.month - 1, 1);
  for (let i = 0; i < n; i++) { const d = new Date(base.getFullYear(), base.getMonth() + i + offset, 1); list.push({ y: d.getFullYear(), m: d.getMonth() + 1 }); }
  return list;
}
/* toạ độ lưu theo tỉ lệ bề ngang màn hình */
function autoLayout() {
  const W = stage.clientWidth || innerWidth, out = {}; let y = 0;
  const put = (id, x, yy, w, h) => out[id] = [x / W, yy / W, w / W, h / W];
  const n = cfg.clocks.length, count = cfg.months, wide = W > 600, zones = calZones();
  /* số cột luôn chia hết số tháng để không còn ô trống */
  const cols = count === 12 ? (wide ? 4 : 2) : wide ? { 1: 1, 2: 2, 3: 3, 4: 2, 6: 3 }[count] || 1 : 1;
  const cw = Math.min(W / cols, 640), block = cw * cols, left = (W - block) / 2, s = cw / 800;
  if (cfg.showStatus) { put("status", left, y, block, 44); y += 44; }
  /* đồng hồ của múi giờ có lịch đứng cạnh tên tháng của lịch đó; đồng hồ không có lịch xếp hàng trên cùng */
  const beside = n > 0 && count !== 12;
  const top = [...Array(n).keys()].filter(i => !(beside && zones.includes(i)) && !(zones.length > 1 && zones.includes(i)));
  const per = Math.min(top.length, wide ? 4 : top.length === 4 ? 2 : 3);
  top.forEach((z, k) => {
    const row = Math.floor(k / per), inRow = Math.min(per, top.length - row * per);
    put("clk:" + z, left + (k % per) * block / inRow, y + row * 84, block / inRow, 84);
  });
  if (top.length) y += Math.ceil(top.length / per) * 84;
  const head = count === 12 ? 100 : beside ? 205 : 150;
  for (const z of zones) {
    const tag = z ? "z" + z + ":" : "";
    if (!beside && zones.length > 1 && n) { put("clk:" + z, left, y, block, 84); y += 84; }
    for (let i = 0; i < count; i++) {
      const x = left + (i % cols) * cw, yy = y + Math.floor(i / cols) * (728 + head) * s;
      put("cal:" + tag + i, x, yy + head * s, cw, 728 * s);
      if (i === 0 && beside) { put("clk:" + z, x, yy, cw * 5 / 7, head * s); put("title:cal:" + tag + i, x + cw * 5 / 7, yy, cw * 2 / 7, head * s); }
      else put("title:cal:" + tag + i, x, yy, cw, head * s);
    }
    y += Math.ceil(count / cols) * (728 + head) * s;
  }
  return out;
}
function render() {
  stage.style.width = "calc(" + cfg.zoom * 100 + "% - 1px)";
  const auto = autoLayout(), W = stage.clientWidth || innerWidth, lists = {};
  /* bố cục riêng chưa có chỗ cho trạng thái: chèn lên trên cùng */
  if (cfg.layout && auto.status && !cfg.layout.status) {
    const h = auto.status[3];
    for (const k in cfg.layout) cfg.layout[k][1] += h;
    cfg.layout.status = [0, 0, 1, auto.status[3]];
  }
  /* bố cục riêng chưa có lịch của múi giờ mới thêm: xếp xuống dưới cùng để không đè lên nhau */
  if (cfg.layout) {
    const missing = Object.keys(auto).filter(k => !cfg.layout[k] && !cfg.hidden.includes(k));
    if (missing.length) {
      const end = Math.max(0, ...Object.keys(auto).filter(k => cfg.layout[k]).map(k => cfg.layout[k][1] + cfg.layout[k][3]));
      const first = Math.min(...missing.map(k => auto[k][1]));
      for (const k of missing) cfg.layout[k] = [auto[k][0], end + auto[k][1] - first, auto[k][2], auto[k][3]];
    }
  }
  if (editing) for (const k in auto) if (!cfg.layout[k]) cfg.layout[k] = auto[k];
  stage.textContent = ""; items = [];
  let bottom = 0;
  const ids = Object.keys(auto);
  for (const id of ids) {
    if (cfg.layout && cfg.hidden.includes(id)) continue;
    const r = (cfg.layout && cfg.layout[id]) || auto[id];
    const el = document.createElement("div"); el.className = "item"; el.dataset.id = id;
    const it = { id, el, canvas: document.createElement("canvas") };
    el.append(it.canvas);
    for (const [cls, mode] of [["nw", 5], ["n", 4], ["ne", 6], ["w", 1], ["e", 2], ["sw", 9], ["s", 8], ["se", 10]]) { const h = document.createElement("div"); h.className = "h " + cls; h.dataset.mode = mode; el.append(h); }
    if (id.startsWith("clk:")) it.zone = +id.slice(4);
    else if (id !== "status") {
      it.cz = +((id.match(/z(\d+):/) || [])[1] || 0);
      it.month = (lists[it.cz] || (lists[it.cz] = monthList(it.cz)))[+id.slice(id.lastIndexOf(":") + 1)];
    }
    place(it, r); stage.append(el); items.push(it); attach(it);
    bottom = Math.max(bottom, (r[1] + r[3]) * W);
  }
  stage.style.height = Math.max(bottom + (bottom > innerHeight - 80 ? 90 : 2), editing ? innerHeight + 200 : 0) + "px";
  /* trang không dài hơn màn hình thì vuốt lên/xuống cũng đổi tháng; dài hơn thì vuốt dọc để cuộn trang */
  document.body.classList.toggle("fit", cfg.zoom <= 1.01 && bottom <= innerHeight + 2);
  document.body.classList.toggle("zoomed", cfg.zoom > 1.01);
  items.forEach(draw);
}
function place(it, r) {
  const W = stage.clientWidth || innerWidth; it.r = r;
  const x = Math.round(r[0] * W), y = Math.round(r[1] * W);
  Object.assign(it.el.style, { left: x + "px", top: y + "px", width: Math.round((r[0] + r[2]) * W) - x + "px", height: Math.round((r[1] + r[3]) * W) - y + "px" });
}

/* ---------- vẽ ---------- */
function text(g, s, size, color, x, y, align = "center", weight = "", family = "sans-serif", maxW) {
  g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle";
  g.font = `${weight} ${Math.max(1, size)}px ${family}`;
  if (maxW && g.measureText(s).width > maxW) g.font = `${weight} ${Math.max(1, size * maxW / g.measureText(s).width)}px ${family}`;
  g.fillText(s, x, y);
}
/* màu chữ người dùng tự tô (menu → Tô màu chữ) */
const ink = (key, def) => cfg.colors[key] || def;
/* vẽ chữ và nhớ vùng của nó để chạm vào mà tô màu */
function mark(it, key, g, ...a) {
  text(g, ...a);
  if (!it.hits) return;
  const [s, , , x, y, align = "center"] = a, width = g.measureText(s).width, size = parseFloat(/([\d.]+)px/.exec(g.font)[1]);
  const x0 = align === "left" ? x : align === "right" ? x - width : x - width / 2;
  it.hits.push({ key, x0, y0: y - size / 2, x1: x0 + width, y1: y + size / 2 });
}
function draw(it) {
  it.hits = [];
  const w = it.el.clientWidth, h = it.el.clientHeight, dpr = Math.min(devicePixelRatio || 1, 3);
  if (!w || !h) return;
  const c = it.canvas; c.width = w * dpr; c.height = h * dpr;
  const g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (it.id === "status") mark(it, "status", g, cfg.status || cfg.name, h * 0.62, cfg.statusColor, w / 2, h / 2, "center", "bold", "sans-serif", w - 8);
  else if (it.id.startsWith("clk:")) drawClock(g, it, w, h);
  else if (it.id.startsWith("title:")) {
    const { y, m } = it.month;
    mark(it, "title:" + (it.cz || 0), g, y === todayIn(it.cz || 0).year ? "Tháng " + m : m + "-" + y, h * 0.66, ink("title:" + (it.cz || 0), "#008000"), w / 2, h / 2, "center", "bold", '"Times New Roman",serif', w - 4);
  } else drawMonth(g, it, w, h);
}
function drawClock(g, it, w, h) {
  const c = cfg.clocks[it.zone]; if (!c) return;
  const p = nowIn(c.tz);
  const off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Date.now()) / 60000);
  const gmt = "GMT" + (off < 0 ? "-" : "+") + pad(Math.floor(Math.abs(off) / 60)) + ":" + pad(Math.abs(off) % 60);
  const ls = Math.max(8, Math.min(h * 0.15, w * 0.07)), edge = Math.max(3, Math.min(w, h) * 0.07);
  const gap = h * 0.08; /* khoảng thở giữa giờ và hai dòng chữ */
  const z = it.zone;
  mark(it, "city:" + z, g, c.label, ls, ink("city:" + z, "#000"), edge, edge + ls / 2, "left", "", "sans-serif", w * 0.62);
  mark(it, "date:" + z, g, pad(p.day) + "/" + pad(p.month), ls, ink("date:" + z, "#777"), w - edge, edge + ls / 2, "right", "", "sans-serif", w * 0.34);
  mark(it, "gmt:" + z, g, gmt, ls, ink("gmt:" + z, "#777"), w - edge, h - edge - ls / 2, "right", "", "sans-serif", w - 2 * edge);
  /* khung hẹp thì bỏ giây để giờ vẫn to */
  const time = (cfg.h12 ? p.hour % 12 || 12 : pad(p.hour)) + ":" + pad(p.minute) + (cfg.secs && w >= 150 ? ":" + pad(p.second) : "");
  const half = cfg.h12 ? (p.hour < 12 ? " AM" : " PM") : "";
  const space = h - 2 * (ls + edge + gap);
  g.font = "bold 100px sans-serif";
  const wide = g.measureText(time.replace(/\d/g, "0")).width + g.measureText(half).width * 0.45;
  const size = Math.min((w - 2 * edge - 4) * 100 / wide, space / 0.74), y = h / 2 + size * 0.02, color = ink("time:" + z, "#4169e1");
  if (!half) return mark(it, "time:" + z, g, time, size, color, w / 2, y, "center", "bold");
  /* AM/PM viết nhỏ cạnh giờ */
  g.font = `bold ${size}px sans-serif`; const a = g.measureText(time).width;
  g.font = `bold ${size * 0.45}px sans-serif`; const b = g.measureText(half).width;
  mark(it, "time:" + z, g, time, size, color, (w - a - b) / 2, y, "left", "bold");
  mark(it, "time:" + z, g, half, size * 0.45, color, (w - a - b) / 2 + a, y + size * 0.2, "left", "bold");
}
const HEADF = 0.155 / 1.155; /* tỉ lệ hàng thứ so với cả ô tháng */
const gridOf = (w, h) => { const p = w * cfg.pad, y = (h - p) * HEADF; return { x: p, y, w: w - 2 * p, h: h - p - y }; };
function cellOf(G, y, m, d) { const n = new Date(y, m - 1, 1).getDay() + d - 1; return { x: G.x + (n % 7) * G.w / 7, y: G.y + Math.floor(n / 7) * G.h / 6, w: G.w / 7, h: G.h / 6 }; }
const hasSheet = (y, z = 0) => !!sheetAt(z) && sheetAt(z).year === y;
/* mặc định lịch riêng được VẼ LẠI cho nét; chỉ vẽ nguyên ảnh khi người dùng chọn "giữ ảnh gốc" */
const usesSheet = (y, z = 0) => hasSheet(y, z) && !!slot(z).raw;
const marksOf = (y, z = 0) => { if (!hasSheet(y, z) || slot(z).raw) return null; const sh = sheetAt(z); return sh.marks || (sh.marks = readSheet(sh)); };
/* đọc từ ảnh lịch: ô nào tô nền (màu gì), ô nào chữ đỏ. marks[tháng][ngày] = [màu nền hoặc "", chữ đỏ 0/1] */
function readSheet(sh) {
  const cv = document.createElement("canvas"); cv.width = sh.img.naturalWidth || sh.img.width; cv.height = sh.img.naturalHeight || sh.img.height;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(sh.img, 0, 0);
  const out = {};
  for (let m = 1; m <= 12; m++) {
    const q = sh.grids[m]; if (!q) continue;
    const cw = q.w / 7, ch = q.h / 6, first = new Date(sh.year, m - 1, 1).getDay(); out[m] = {};
    for (let d = 1; d <= new Date(sh.year, m, 0).getDate(); d++) {
      const n = first + d - 1;
      const p = g.getImageData(Math.round(q.x + (n % 7 + 0.1) * cw), Math.round(q.y + (Math.floor(n / 7) + 0.1) * ch), Math.max(1, Math.round(cw * 0.8)), Math.max(1, Math.round(ch * 0.8))).data;
      let red = 0, black = 0, paper = 0, tint = 0, R = 0, G = 0, B = 0;
      for (let i = 0; i < p.length; i += 4) {
        const r = p[i], gr = p[i + 1], b = p[i + 2], hi = Math.max(r, gr, b), lo = Math.min(r, gr, b);
        if (r > 130 && gr < 100 && b < 120) red++;
        else if (hi < 110) black++;
        else if (lo > 100) { paper++; if (hi - lo > 30) { tint++; R += r; G += gr; B += b; } }
      }
      const hex = v => Math.round(v / tint).toString(16).padStart(2, "0");
      out[m][d] = [tint > paper * 0.5 ? "#" + hex(R) + hex(G) + hex(B) : "", red > black ? 1 : 0];
    }
  }
  return out;
}
function drawMonth(g, it, w, h, noToday) {
  const { y, m } = it.month, G = gridOf(w, h), sy = h / 728, s = Math.min(w / 800, sy);
  const days = new Date(y, m, 0).getDate(), serif = '"Times New Roman",serif';
  if (usesSheet(y, it.cz || 0)) {
    const sh = sheetAt(it.cz || 0), q = sh.grids[m];
    g.drawImage(sh.img, q.x, q.y - q.h * 0.155, q.w, q.h * 1.155, G.x, 0, G.w, G.y + G.h);
    g.globalCompositeOperation = "multiply"; /* lịch riêng dạng ảnh: phủ màu mà chữ, đường kẻ vẫn rõ */
    for (let d = 1; d <= days; d++) { const col = bgOf(iso(y, m, d), it.cz || 0); if (col) { const c = cellOf(G, y, m, d); g.fillStyle = col; g.fillRect(c.x, c.y, c.w, c.h); } }
    g.globalCompositeOperation = "source-over";
  } else {
    (cfg.lang === "en" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]).forEach((n, i) => mark(it, "wd:" + (it.cz || 0) + ":" + i, g, n, 46 * s, ink("wd:" + (it.cz || 0) + ":" + i, i ? "#000" : "#d00"), G.x + (i + 0.5) * G.w / 7, G.y / 2, "center", "", serif));
    const marks = (marksOf(y, it.cz || 0) || {})[m];
    for (let d = 1; d <= days; d++) {
      const col = bgOf(iso(y, m, d), it.cz || 0) || (marks && marks[d] && marks[d][0]);
      if (col) { const c = cellOf(G, y, m, d); g.fillStyle = col; g.fillRect(c.x, c.y, c.w, c.h); }
    }
    g.strokeStyle = "#000"; g.lineWidth = Math.max(0.7, 3 * s); g.beginPath();
    for (let i = 0; i <= 7; i++) { g.moveTo(G.x + i * G.w / 7, G.y); g.lineTo(G.x + i * G.w / 7, G.y + G.h); }
    for (let i = 0; i <= 6; i++) { g.moveTo(G.x, G.y + i * G.h / 6); g.lineTo(G.x + G.w, G.y + i * G.h / 6); }
    g.stroke();
    for (let d = 1; d <= days; d++) {
      const c = cellOf(G, y, m, d), col = (marks && marks[d] ? marks[d][1] : !new Date(y, m - 1, d).getDay()) ? "#d00" : "#000";
      text(g, d, 42 * s, col, c.x + 5 * s, c.y + 27 * s, "left", "bold", serif);
      if (cfg.lunar) text(g, Lunar.label(y, m, d), 29 * s, col, c.x + c.w - 4 * s, c.y + c.h - 18 * s, "right", "bold", serif, c.w - 6 * s);
    }
    const first = new Date(y, m - 1, 1).getDay();
    if (sheetAt(it.cz || 0) && sheetAt(it.cz || 0).year !== y && (first + days <= 35 || first >= 4)) text(g, "Chưa có lịch riêng " + y, 26 * s, "#d00", first + days <= 35 ? w / 2 : first * w / 14, G.y + G.h * (first + days <= 35 ? 11 : 1) / 12, "center", "", "sans-serif", first + days <= 35 ? w - 8 : first * w / 7 - 8);
  }
  const t = todayIn(it.cz || 0);
  if (!noToday && t.year === y && t.month === m) { const c = cellOf(G, y, m, t.day); g.strokeStyle = "#005aff"; g.lineWidth = Math.max(2, 11 * s); const d = g.lineWidth / 2; g.strokeRect(Math.max(d, c.x), c.y, Math.min(w - d, c.x + c.w) - Math.max(d, c.x), Math.min(h - d, c.y + c.h) - c.y); }
  for (let d = 1; d <= days; d++) {
    const l = notesOf(iso(y, m, d), it.cz || 0); if (!l.length) continue;
    const c = cellOf(G, y, m, d), size = Math.min(c.h * 0.2, c.w * 0.22), extra = l.length > 1 ? " +" + (l.length - 1) : "";
    g.font = `${size}px sans-serif`;
    let s0 = label(l[0]), out = s0;
    while (out.length > 1 && g.measureText(out + (out === s0 ? "" : "…") + extra).width > c.w * 0.92) out = out.slice(0, -1);
    text(g, out + (out === s0 ? "" : "…") + extra, size, l[0].color, c.x + c.w / 2, c.y + c.h * 0.54);
  }
}

/* ---------- chạm, kéo ---------- */
function attach(it) {
  let start = null;
  it.el.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    start = { x: e.clientX, y: e.clientY, r: it.r.slice(), mode: +(e.target.dataset.mode || 0) };
    if (editing) {
      e.preventDefault(); it.el.setPointerCapture(e.pointerId);
      if (selected) selected.classList.remove("sel");
      selected = it.el; selected.classList.add("sel");
    }
  });
  it.el.addEventListener("pointermove", e => {
    if (!editing || !start) return;
    const W = stage.clientWidth, dx = (e.clientX - start.x) / W, dy = (e.clientY - start.y) / W, r = start.r.slice(), min = 28 / W;
    let x0 = r[0], y0 = r[1], x1 = r[0] + r[2], y1 = r[1] + r[3];
    if (!start.mode) {
      x0 = Math.max(0, Math.min(1 - r[2], x0 + dx)); y0 = Math.max(0, y0 + dy);
      const d = snap(it, [x0, y0, x0 + r[2], y0 + r[3]], 0);
      x0 = Math.max(0, Math.min(1 - r[2], x0 + d[0])); y0 = Math.max(0, y0 + d[1]);
      x1 = x0 + r[2]; y1 = y0 + r[3];
    } else {
      if (start.mode & 1) x0 += dx;
      if (start.mode & 2) x1 += dx;
      if (start.mode & 4) y0 += dy;
      if (start.mode & 8) y1 += dy;
      const d = snap(it, [x0, y0, x1, y1], start.mode);
      if (start.mode & 1) x0 = Math.max(0, Math.min(x1 - min, x0 + d[0]));
      if (start.mode & 2) x1 = Math.min(1, Math.max(x0 + min, x1 + d[0]));
      if (start.mode & 4) y0 = Math.max(0, Math.min(y1 - min, y0 + d[1]));
      if (start.mode & 8) y1 = Math.max(y0 + min, y1 + d[1]);
    }
    change(it, [x0, y0, x1 - x0, y1 - y0]);
    showSnap(it, start.mode);
  });
  it.el.addEventListener("pointercancel", () => { start = null; clearSnap(); });
  /* hộp thoại mở ngay khi nhấc ngón: chặn cú "bấm giả" đi kèm, kẻo nó bấm luôn vào nút nằm dưới ngón tay */
  it.el.addEventListener("touchend", e => { if (!editing && e.cancelable) e.preventDefault(); });
  it.el.addEventListener("pointerup", e => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null; clearSnap();
    if (editing) {
      stage.style.height = Math.max(parseFloat(stage.style.height), it.el.offsetTop + it.el.offsetHeight + 200) + "px";
      return;
    }
    const across = Math.abs(dx) > Math.abs(dy), upDown = !across && document.body.classList.contains("fit");
    if (it.month && Math.max(Math.abs(dx), Math.abs(dy)) > 40 && (across || upDown)) { const z = it.cz || 0; offsets[z] = (offsets[z] || 0) + ((across ? dx : dy) < 0 ? 1 : -1) * (cfg.months === 12 ? 12 : 1); render(); return; }
    if (Math.hypot(dx, dy) > 10) return;
    if (painting !== null) { const b = it.el.getBoundingClientRect(); paintAt(it, e.clientX - b.left, e.clientY - b.top); return; }
    if (it.id === "status") statusDialog();
    else if (it.id.startsWith("clk:")) clockDialog();
    else if (it.id.startsWith("title:")) { delete offsets[it.cz || 0]; render(); }
    else {
      const b = it.el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, G = gridOf(b.width, b.height), M = it.month;
      for (let d = 1; d <= new Date(M.y, M.m, 0).getDate(); d++) {
        const c = cellOf(G, M.y, M.m, d);
        if (x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h) { dayDialog(iso(M.y, M.m, d), it.cz || 0); return; }
      }
    }
  });
}
function change(it, next) { cfg.layout[it.id] = next; place(it, next); draw(it); }

/* ---------- bắt điểm kiểu AutoCAD: điểm cuối (góc), trung điểm, gióng cạnh ---------- */
const SNAP = 12; /* px */
/* 8 điểm của khung [x0,y0,x1,y1]; mode = cờ của nút đang kéo */
function pointsOf(b) {
  const out = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (i === 1 && j === 1) continue;
    out.push({ x: b[0] + (b[2] - b[0]) * i / 2, y: b[1] + (b[3] - b[1]) * j / 2, mid: i === 1 || j === 1, mode: [1, 0, 2][i] | [4, 0, 8][j] });
  }
  return out;
}
function targets(it) {
  const list = items.filter(x => x !== it).map(x => [x.r[0], x.r[1], x.r[0] + x.r[2], x.r[1] + x.r[3]]);
  const xs = [0, 0.5, 1], ys = [0], pts = [];
  for (const b of list) { xs.push(b[0], (b[0] + b[2]) / 2, b[2]); ys.push(b[1], (b[1] + b[3]) / 2, b[3]); pts.push(...pointsOf(b)); }
  return { xs, ys, pts };
}
/* trả về độ lệch [dx, dy] cần cộng thêm để hút vào đích gần nhất */
function snap(it, b, mode) {
  if (!cfg.snap) return [0, 0];
  const tol = SNAP / stage.clientWidth, T = targets(it), mine = pointsOf(b).filter(p => !mode || p.mode === mode);
  const useX = !mode || mode & 3, useY = !mode || mode & 12;
  let best = null, dist = tol;
  for (const p of mine) for (const q of T.pts) {
    const d = Math.hypot(useX ? q.x - p.x : 0, useY ? q.y - p.y : 0);
    if (d < dist && Math.hypot(q.x - p.x, q.y - p.y) < tol * 1.5) { dist = d; best = [useX ? q.x - p.x : 0, useY ? q.y - p.y : 0]; }
  }
  if (best) return best;
  const near = (vals, list) => { let d = 0, m = tol; for (const v of vals) for (const t of list) if (Math.abs(t - v) < m) { m = Math.abs(t - v); d = t - v; } return d; };
  const xs = !mode ? [b[0], (b[0] + b[2]) / 2, b[2]] : mode & 1 ? [b[0]] : mode & 2 ? [b[2]] : [];
  const ys = !mode ? [b[1], (b[1] + b[3]) / 2, b[3]] : mode & 4 ? [b[1]] : mode & 8 ? [b[3]] : [];
  return [near(xs, T.xs), near(ys, T.ys)];
}
function clearSnap() { for (const m of stage.querySelectorAll(".snap")) m.remove(); }
function showSnap(it, mode) {
  clearSnap(); if (!cfg.snap) return;
  const W = stage.clientWidth, eps = 0.6 / W, T = targets(it), r = it.r, b = [r[0], r[1], r[0] + r[2], r[1] + r[3]];
  const mark = (cls, x, y, w, h, t) => {
    const m = document.createElement("div"); m.className = "snap " + cls; if (t) m.dataset.t = t;
    Object.assign(m.style, { left: x * W + "px", top: y * W + "px" }); if (w) m.style.width = w * W + "px"; if (h) m.style.height = h * W + "px";
    stage.append(m);
  };
  const H = stage.clientHeight / W;
  for (const x of !mode ? [b[0], b[2]] : mode & 1 ? [b[0]] : mode & 2 ? [b[2]] : []) if (T.xs.some(t => Math.abs(t - x) < eps)) mark("vl", x, 0, 0, H);
  for (const y of !mode ? [b[1], b[3]] : mode & 4 ? [b[1]] : mode & 8 ? [b[3]] : []) if (T.ys.some(t => Math.abs(t - y) < eps)) mark("hl", 0, y, 1, 0);
  let n = 0;
  for (const p of pointsOf(b)) {
    if (mode && p.mode !== mode) continue;
    const hit = T.pts.filter(q => Math.abs(q.x - p.x) < eps && Math.abs(q.y - p.y) < eps);
    if (!hit.length || n++ > 3) continue;
    const end = hit.some(q => !q.mid);
    mark(end ? "end" : "mid", p.x, p.y, 0, 0, end ? "Điểm cuối" : "Trung điểm");
  }
}
function startEdit() {
  dlg.close(); backup = JSON.stringify({ layout: cfg.layout, hidden: cfg.hidden });
  cfg.layout = Object.assign(autoLayout(), cfg.layout || {});
  editing = true; document.body.classList.add("edit"); render();
}
function endEdit(keep) {
  if (!keep) Object.assign(cfg, JSON.parse(backup));
  editing = false; selected = null; document.body.classList.remove("edit"); saveCfg(); render();
}
function snapLabel() { $("eSnap").textContent = "Bắt điểm: " + (cfg.snap ? "Bật" : "Tắt"); }
$("eSnap").onclick = () => { cfg.snap = !cfg.snap; snapLabel(); clearSnap(); };
snapLabel();
$("eSave").onclick = () => endEdit(true);
$("eCancel").onclick = () => endEdit(false);
$("eReset").onclick = () => { cfg.layout = autoLayout(); cfg.hidden = []; render(); };
$("eShow").onclick = () => { cfg.hidden = []; render(); };
$("eHide").onclick = () => { if (!selected) return alert("Chạm vào một ô trước."); cfg.hidden.push(selected.dataset.id); selected = null; render(); };

/* ---------- phóng to, thu nhỏ (dùng cả với bố cục riêng) ---------- */
function setZoom(z) { cfg.zoom = Math.max(0.5, Math.min(3, z)); saveCfg(); render(); }
let pinch = null;
const spread = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
addEventListener("touchstart", e => { if (e.touches.length === 2 && !editing && !dlg.open && !locked) pinch = { d: spread(e.touches), z: cfg.zoom, now: cfg.zoom }; }, { passive: true });
addEventListener("touchmove", e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  pinch.now = Math.max(0.5, Math.min(3, pinch.z * spread(e.touches) / pinch.d));
  stage.style.transformOrigin = "0 0"; stage.style.transform = `scale(${pinch.now / pinch.z})`;
}, { passive: false });
addEventListener("touchend", () => { if (!pinch) return; const z = pinch.now; pinch = null; stage.style.transform = ""; setZoom(z); });

function showStatus(on) {
  cfg.showStatus = on; cfg.hidden = cfg.hidden.filter(x => x !== "status");
  const st = cfg.layout && cfg.layout.status;
  if (!on && st) {
    delete cfg.layout.status;
    if (st[1] < 0.01) for (const k in cfg.layout) cfg.layout[k][1] = Math.max(0, cfg.layout[k][1] - st[3]);
  }
  saveCfg(); render();
}

/* ---------- hộp thoại ---------- */
function el(tag, props, ...kids) { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; }
function open(title, ...body) { dlg.textContent = ""; dlg.append(el("h3", { textContent: title }), ...body); if (!dlg.open) dlg.showModal(); if (locked) raiseLock(); }
const btn = (t, f, cls) => el("button", { textContent: t, onclick: f, className: cls || "" });
const row = (...k) => el("div", { className: "row" }, ...k);
function check(text_, value, onchange) { const i = el("input", { type: "checkbox", checked: value }); i.onchange = () => onchange(i.checked); return row(el("label", null, i, " " + text_)); }
function select(options, value, onchange) { const s = el("select"); for (const [v, t] of options) s.append(el("option", { value: v, textContent: t })); s.value = value; s.onchange = () => onchange(s.value); return s; }

/* ghi chú: day = ngày bắt đầu; time = "07:00,12:30"; repeat = once | daily | week | dates; days = [0..6], 0 là Chủ nhật; dates = các ngày tự chọn */
const timesOf = n => (n.time || "").split(",").filter(Boolean);
function occurs(n, day) {
  if (!n.repeat || n.repeat === "once") return day === n.day;
  if (n.repeat === "dates") return (n.dates || []).includes(day);
  if (day < n.day || (n.until && day > n.until)) return false;
  return n.repeat === "daily" || (n.days || []).includes(new Date(day + "T12:00").getDay());
}
/* "Ghi chú bí mật": chèn câu này trước giờ nhắc và nội dung */
const SECRET = "Ghi chú bí mật của tôi: ";
const secretHead = n => n.secret ? SECRET : "";
/* giờ luôn lưu kiểu 24 tiếng "16:40"; chỉ khi hiện ra mới đổi theo lựa chọn */
const fmtTime = t => { if (!cfg.h12) return t; const [h, m] = t.split(":").map(Number); return (h % 12 || 12) + ":" + pad(m) + (h < 12 ? " AM" : " PM"); };
const label = n => secretHead(n) + ([n.showTime === false ? "" : timesOf(n).map(fmtTime).join(" "), n.text].filter(Boolean).join(" ") || "⏰");
/* nhớ lần tích cuối của "cả ngày" (theo lịch + ngày) và "tất cả"; ghi chú mới theo đó */
let secretSet = read("magina.secret", { all: false, days: {} });
/* mặc định của ghi chú mới: cài đặt của ngày đó, rồi đến lần tích "Ghi chú này" gần nhất, rồi đến "tất cả" */
const secretOfDay = (day, z) => secretSet.days[z + "|" + day] ?? secretSet.all;
const secretNew = (day, z) => secretSet.days[z + "|" + day] ?? secretSet.last ?? secretSet.all;
function rememberSecret(day, z, v) {
  const key = z + "|" + day;
  secretSet.last = v;
  if (secretSet.days[key] !== v) delete secretSet.days[key];
  write("magina.secret", secretSet);
}
function setSecret(list, v) {
  for (const n of list) n.secret = v;
  write("magina.secret", secretSet); saveNotes(); render();
}
const secretDay = (day, z, v) => { secretSet.days[z + "|" + day] = v; setSecret(notesOf(day, z), v); };
const secretAll = v => { secretSet = { all: v, days: {} }; setSecret(notes, v); };
/* hai ô "cả ngày" và "tất cả" (áp dụng ngay); single là ô của riêng một ghi chú nếu có */
function secretBox(day, z, single, changed) {
  const box = el("div", null, el("div", { textContent: "Ghi chú bí mật" }));
  const tick = (text_, on, f) => { const r = check(text_, on, f); r.style.margin = "4px 0"; box.append(r); return r.querySelector("input"); };
  if (single) box.append(single);
  const ofDay = tick("Tất cả ghi chú trong ngày", secretOfDay(day, z), v => { secretDay(day, z, v); changed(v); });
  tick("Tất cả ghi chú", secretSet.all, v => { secretAll(v); ofDay.checked = v; changed(v); });
  return box;
}
const bgOf = (day, z = 0) => dayColors[z + "|" + day];
const BG_COLORS = ["#fff59d", "#ffe0b2", "#ffab91", "#f8bbd0", "#e1bee7", "#c5cae9", "#bbdefb", "#b2ebf2", "#c8e6c9", "#dcedc8", "#d7ccc8", "#e0e0e0"];
/* hàng chọn màu nền của một ngày: bấm là áp dụng ngay, "Mặc định" trả về màu gốc */
function bgRow(day, z, changed) {
  const box = row(), key = z + "|" + day;
  const set = c => {
    if (c) dayColors[key] = c; else delete dayColors[key];
    write("magina.daycolors", dayColors); mark(); render(); syncWidget(); if (changed) changed();
  };
  const mark = () => { for (const x of box.querySelectorAll(".dot")) x.classList.toggle("on", x.dataset.c === dayColors[key]); };
  for (const c of BG_COLORS) { const b = btn("", () => set(c), "dot"); b.dataset.c = c; b.style.background = c; box.append(b); }
  /* WebView Android không mở được bảng màu riêng nên chỉ thêm ở bản trình duyệt */
  if (!native) { const pick = el("input", { type: "color", value: dayColors[key] || "#ffffff", title: "Màu khác" }); pick.oninput = () => set(pick.value); box.append(el("label", null, "Màu khác ", pick)); }
  box.append(btn("Mặc định", () => set("")), btn("Tô nhiều ngày…", () => manyDays(day, z)));
  mark();
  return el("div", null, el("div", { textContent: "Màu nền ngày (bấm là đổi ngay)" }), box);
}
const notesOf = (day, z = 0) => notes.filter(n => (n.zone || 0) === z && occurs(n, day)).sort((a, b) => a.time.localeCompare(b.time));
const vn = day => day.split("-").reverse().join("/");
const DAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], ORDER = [1, 2, 3, 4, 5, 6, 0];
const repeatText = n => n.repeat === "daily" ? "mọi ngày" : n.repeat === "week" ? ORDER.filter(d => (n.days || []).includes(d)).map(d => DAYS[d]).join(" ")
  : n.repeat === "dates" ? (n.dates || []).length + " ngày: " + (n.dates || []).slice(0, 6).map(shortDay).join(", ") + ((n.dates || []).length > 6 ? "…" : "") : "";
const shortDay = d => +d.slice(8) + "/" + +d.slice(5, 7);
/* tên nơi trong tiêu đề, để biết đang ghi vào lịch nào */
const placeName = z => calZones().length > 1 && cfg.clocks[z] ? " · " + cfg.clocks[z].label : "";
function dayDialog(day, z = 0) {
  const list = notesOf(day, z);
  if (!list.length) return noteDialog(day, null, z);
  open("Việc ngày " + vn(day) + placeName(z), bgRow(day, z), secretBox(day, z, null, () => dayDialog(day, z)),
    ...list.map(n => el("div", { className: "note" }, el("span", { textContent: label(n) + (repeatText(n) ? "  ↻ " + repeatText(n) : ""), style: "color:" + n.color }),
      btn("Sửa", () => noteDialog(day, n, z)), btn("Xoá", () => {
        if (repeatText(n) && !confirm("Đây là ghi chú lặp lại. Xoá tất cả các ngày?")) return;
        notes = notes.filter(x => x !== n); saveNotes(); render(); notesOf(day, z).length ? dayDialog(day, z) : dlg.close();
      }))),
    row(btn("Thêm việc", () => noteDialog(day, null, z), "p"), btn("Đóng", () => dlg.close())));
}
/* tô màu nền cho nhiều ngày: chạm chọn từng ngày, hoặc chọn nhanh theo thứ trong tháng / cả năm */
function manyDays(day, z) {
  let [year, month] = day.split("-").map(Number), color = dayColors[z + "|" + day] || BG_COLORS[0], scope = "month";
  const picked = new Set();
  const colors = row(), title = el("b"), grid = el("div", { className: "pickgrid" }), count = el("span");
  const setColor = c => { color = c; for (const x of colors.querySelectorAll(".dot")) x.classList.toggle("on", x.dataset.c === c); none.classList.toggle("p", !c); };
  for (const c of BG_COLORS) { const b = btn("", () => setColor(c), "dot"); b.dataset.c = c; b.style.background = c; colors.append(b); }
  if (!native) { const pick = el("input", { type: "color", value: color, title: "Màu khác" }); pick.oninput = () => setColor(pick.value); colors.append(el("label", null, "Màu khác ", pick)); }
  const none = btn("Mặc định", () => setColor(""));
  colors.append(none);
  const datesOf = m => Array.from({ length: new Date(year, m, 0).getDate() }, (_, i) => iso(year, m, i + 1));
  const inScope = () => scope === "year" ? Array.from({ length: 12 }, (_, i) => datesOf(i + 1)).flat() : datesOf(month);
  const weekday = d => new Date(d + "T12:00").getDay();
  const toggle = list => { const all = list.every(d => picked.has(d)); for (const d of list) all ? picked.delete(d) : picked.add(d); draw(); };
  const quick = row(...ORDER.map(w => btn(DAYS[w], () => toggle(inScope().filter(d => weekday(d) === w)), "day")), btn("Tất cả", () => toggle(inScope())));
  const move = step => { const d = new Date(year, month - 1 + step, 1); year = d.getFullYear(); month = d.getMonth() + 1; draw(); };
  const draw = () => {
    title.textContent = "Tháng " + month + "/" + year;
    grid.textContent = "";
    for (const w of ORDER) grid.append(el("span", { textContent: DAYS[w] }));
    for (let i = (new Date(year, month - 1, 1).getDay() + 6) % 7; i > 0; i--) grid.append(el("span"));
    for (const d of datesOf(month)) {
      const b = btn(+d.slice(8), () => toggle([d]), picked.has(d) ? "sel" : "");
      b.dataset.d = d; if (dayColors[z + "|" + d]) b.style.background = dayColors[z + "|" + d];
      grid.append(b);
    }
    count.textContent = "Đã chọn " + picked.size + " ngày";
  };
  const nav = row(btn("‹", () => move(-1)), title, btn("›", () => move(1)));
  nav.style.justifyContent = "space-between";
  open("Tô nhiều ngày" + placeName(z), colors,
    row(el("label", { textContent: "Chọn nhanh trong" }), select([["month", "tháng đang xem"], ["year", "cả năm đang xem"]], scope, v => scope = v)), quick,
    nav, grid, row(count, btn("Bỏ chọn hết", () => { picked.clear(); draw(); })),
    row(btn("Tô màu", () => {
      if (!picked.size) return alert("Chưa chọn ngày nào.");
      for (const d of picked) if (color) dayColors[z + "|" + d] = color; else delete dayColors[z + "|" + d];
      write("magina.daycolors", dayColors); render(); syncWidget(); dlg.close();
    }, "p"), btn("Huỷ", () => dlg.close())));
  setColor(color); draw();
}
/* một dòng giờ: gõ số, hoặc bấm ô đồng hồ bên cạnh để chọn bằng kim */
function timeRow(value, box) {
  const num = (v, hint) => el("input", { type: "text", value: v, placeholder: hint, inputMode: "numeric", autocomplete: "off", className: "tn" });
  const h12 = cfg.h12;
  /* "16:40" <-> ô giờ, ô phút, AM/PM */
  const split = t => { if (!t) return ["", "", "AM"]; const [a, b] = t.split(":"); return h12 ? [pad(+a % 12 || 12), b, +a < 12 ? "AM" : "PM"] : [a, b, "AM"]; };
  const [h0, m0, p0] = split(value);
  const h = num(h0, "giờ"), m = num(m0, "phút"), half = el("select", { hidden: !h12 }), dial = el("input", { type: "time", value, className: "dial", title: "Chọn trên đồng hồ" });
  for (const x of ["AM", "PM"]) half.append(el("option", { value: x, textContent: x }));
  half.value = p0;
  const hour24 = () => { const x = Math.max(0, +h.value || 0); if (!h12) return Math.min(23, x); return x > 12 ? Math.min(23, x) : x % 12 + (half.value === "PM" ? 12 : 0); };
  const get = () => h.value === "" && m.value === "" ? "" : pad(hour24()) + ":" + pad(Math.min(59, Math.max(0, +m.value || 0)));
  half.onchange = () => dial.value = get();
  /* gõ liền một mạch: 1640 → 16:40, 164 → 16:04, 930 → 09:30 */
  h.oninput = () => {
    const d = h.value.replace(/\D/g, ""); h.value = d;
    if (d.length >= 2 || d > (h12 ? "1" : "2")) {
      const cut = d.length >= 2 && +d.slice(0, 2) <= 23 ? 2 : 1, rest = d.slice(cut, cut + 2);
      let hh = +d.slice(0, cut);
      if (h12 && hh > 12) { hh -= 12; half.value = "PM"; }   /* gõ 16 ở kiểu 12 tiếng = 4 PM */
      else if (h12 && hh === 0) { hh = 12; half.value = "AM"; }
      h.value = pad(hh); m.focus();
      if (rest) m.value = rest;
      /* chờ sau khi ô phút nhận con trỏ: có số dư thì gõ tiếp, chưa có thì bôi đen số cũ để gõ đè */
      setTimeout(() => rest ? m.setSelectionRange(m.value.length, m.value.length) : m.select());
    }
    dial.value = get();
  };
  m.oninput = () => { m.value = m.value.replace(/\D/g, "").slice(0, 2); dial.value = get(); };
  for (const i of [h, m]) {
    i.onfocus = () => { i.select(); setTimeout(() => { if (document.activeElement === i && i.value.length === 2) i.select(); }); };
    i.onblur = () => { if (i.value.length === 1) i.value = "0" + i.value; };
  }
  dial.oninput = dial.onchange = () => { [h.value, m.value, half.value] = split(dial.value); };
  const line = row(h, el("b", { textContent: ":" }), m, half, h12 ? "" : el("span", { textContent: "🕘" }), dial, btn("✕", () => { if (box.children.length > 1) line.remove(); else h.value = m.value = dial.value = ""; }));
  line.className = "row tr" + (h12 ? " h12" : ""); line.get = get; box.append(line); return h;
}
function noteDialog(day, old, z = 0) {
  const n = Object.assign({ secret: secretNew(day, z), id: Date.now() % 2000000000, day, time: "", text: "", color: "#d00000", ring: true, sound: "tone:bip", soundName: "", showTime: false, repeat: "once", days: [], until: "", zone: z }, old);
  n.days = n.days.slice(); n.dates = (n.dates || []).slice(); if (!n.sound) n.sound = "tone:bip";
  const txt = el("input", { type: "text", value: n.text, placeholder: "Nội dung ghi chú" });
  const times = el("div");
  for (const t of timesOf(n).length ? timesOf(n) : [""]) timeRow(t, times);
  const colors = row();
  for (const c of ["#d00000", "#000000", "#008000", "#0033cc", "#d35400", "#8e24aa"]) {
    const b = btn("", () => { n.color = c; for (const x of colors.children) x.classList.toggle("on", x === b); }, "dot" + (c === n.color ? " on" : ""));
    b.style.background = c; colors.append(b);
  }
  /* lặp lại */
  const week = row(), until = el("input", { type: "date", value: n.until }), untilRow = row(el("label", { textContent: "Lặp đến (bỏ trống: mãi)" }), until);
  for (const d of ORDER) {
    const b = btn(DAYS[d], () => { n.days = n.days.includes(d) ? n.days.filter(x => x !== d) : [...n.days, d]; b.classList.toggle("p"); }, "day" + (n.days.includes(d) ? " p" : ""));
    week.append(b);
  }
  /* chọn ngày tuỳ ý: chạm vào ngày để chọn / bỏ chọn, sang tháng khác vẫn giữ */
  const picker = el("div"), pickTitle = el("b"), pickGrid = el("div", { className: "pickgrid" }), pickCount = el("div");
  let [pickYear, pickMonth] = day.split("-").map(Number);
  const drawPicker = () => {
    pickTitle.textContent = "Tháng " + pickMonth + "/" + pickYear;
    pickGrid.textContent = "";
    for (const w of ORDER) pickGrid.append(el("span", { textContent: DAYS[w] }));
    for (let i = (new Date(pickYear, pickMonth - 1, 1).getDay() + 6) % 7; i > 0; i--) pickGrid.append(el("span"));
    for (let i = 1; i <= new Date(pickYear, pickMonth, 0).getDate(); i++) {
      const d = iso(pickYear, pickMonth, i);
      const b = btn(i, () => { n.dates = n.dates.includes(d) ? n.dates.filter(x => x !== d) : [...n.dates, d].sort(); drawPicker(); }, n.dates.includes(d) ? "sel" : "");
      b.dataset.d = d; pickGrid.append(b);
    }
    pickCount.textContent = "Đã chọn " + n.dates.length + " ngày" + (n.dates.length ? ": " + n.dates.map(shortDay).join(", ") : "");
  };
  const turn = step => { const d = new Date(pickYear, pickMonth - 1 + step, 1); pickYear = d.getFullYear(); pickMonth = d.getMonth() + 1; drawPicker(); };
  const pickNav = row(btn("‹", () => turn(-1)), pickTitle, btn("›", () => turn(1))); pickNav.style.justifyContent = "space-between";
  picker.append(pickNav, pickGrid, pickCount);
  const showRepeat = () => { week.hidden = n.repeat !== "week"; picker.hidden = n.repeat !== "dates"; untilRow.hidden = n.repeat === "once" || n.repeat === "dates"; if (n.repeat === "dates") drawPicker(); };
  const repeat = select([["once", "Một lần (ngày " + vn(n.day) + ")"], ["daily", "Mọi ngày"], ["week", "Theo thứ trong tuần"], ["dates", "Các ngày tự chọn"]], n.repeat, v => {
    if (v === "dates" && !n.dates.length) n.dates = [day];
    n.repeat = v; if (v === "week" && !n.days.length) { n.days = [new Date(n.day + "T12:00").getDay()]; week.children[ORDER.indexOf(n.days[0])].classList.add("p"); } showRepeat();
  });
  /* âm báo */
  const choose = [], pickers = {};
  const sounds = el("select"), custom = () => n.sound.startsWith("tone:") ? null : [n.sound, "🎵 " + (n.soundName || "Âm đã chọn")];
  const fill = () => {
    sounds.textContent = "";
    for (const [v, t] of [...TONES, ...(custom() ? [custom()] : []), ...choose]) sounds.append(el("option", { value: v, textContent: t }));
    sounds.value = n.sound;
  };
  sounds.onchange = () => {
    stopSound();
    const v = sounds.value;
    if (v.startsWith("pick:")) { sounds.value = n.sound; pickers[v.slice(5)](); } else n.sound = v;
  };
  const picked = (value, name) => { n.sound = value; n.soundName = name; fill(); };
  const soundRow = row(el("label", { textContent: "Âm báo" }), sounds);
  const picks = row(btn("▶ Nghe thử", () => { primeAudio(); playSound(n.sound, false); }), btn("■ Dừng", stopSound));
  if (native && native.pickSound) {
    pickers.file = () => { window.onSoundPicked = picked; choosing = true; native.pickSound("file"); };
    pickers.system = () => { window.onSoundPicked = picked; choosing = true; native.pickSound("system"); };
    choose.push(["pick:file", "📁 File nhạc / ghi âm trên máy…"], ["pick:system", "🔔 Âm báo có sẵn của máy…"]);
  } else {
    const file = el("input", { type: "file", accept: "audio/*,.m4a,.mp3,.wav,.aac,.ogg,.amr,.3gp", hidden: true });
    file.onchange = async () => { const f = file.files[0]; if (!f) return; const key = "snd:" + n.id + ":" + Date.now(); await db("put", f, key); picked("file:" + key, f.name); };
    pickers.file = () => file.click();
    choose.push(["pick:file", "📁 File nhạc / ghi âm trên máy…"]);
    picks.append(file);
  }
  const pickRow = row(btn("📁 Chọn file nhạc / ghi âm", () => pickers.file(), "p"));
  const quiet = native && native.alarmVolume && native.alarmVolume() === 0
    ? el("p", { textContent: "⚠ Âm lượng BÁO THỨC của máy đang bằng 0 nên sẽ không nghe thấy gì. Hãy tăng trong Cài đặt → Âm thanh.", style: "color:#c00" }) : "";
  let recolored = false;
  const collect = () => {
    n.text = txt.value.trim();
    n.time = [...new Set([...times.children].map(x => x.get()).filter(Boolean))].sort().join(",");
    n.until = n.repeat === "once" || n.repeat === "dates" ? "" : until.value;
    if (n.repeat === "dates") { if (!n.dates.length) { alert("Chọn ít nhất một ngày."); return false; } n.day = n.dates[0]; }
    else delete n.dates;
    if (!n.text && !n.time) { alert("Nhập nội dung hoặc giờ nhắc trước."); return false; }
    if (n.repeat === "week" && !n.days.length) { alert("Chọn ít nhất một thứ trong tuần."); return false; }
    return true;
  };
  fill(); showRepeat();
  let ticked = false;
  const mine = check("Ghi chú này", !!n.secret, v => { n.secret = v; ticked = true; }); mine.style.margin = "4px 0";
  const secrets = secretBox(day, z, mine, v => { n.secret = v; mine.querySelector("input").checked = v; ticked = false; });
  open("Ghi chú ngày " + vn(day) + placeName(z), bgRow(day, z, () => recolored = true), row(txt),
    el("div", { textContent: "Giờ nhắc (bỏ trống nếu không cần)" }), times, row(btn("＋ Thêm giờ", () => timeRow("", times).focus())),
    check("Hiện giờ nhắc trên lịch", n.showTime !== false, v => n.showTime = v), secrets,
    row(el("label", { textContent: "Lặp lại" }), repeat), week, picker, untilRow,
    check("Kèm chuông (bỏ chọn: chỉ rung)", n.ring, v => n.ring = v), soundRow, pickRow, picks, quiet, colors,
    row(btn("Lưu", () => {
      /* chỉ đổi màu nền, không nhập ghi chú: đóng luôn */
      if (!old && recolored && !txt.value.trim() && ![...times.children].some(x => x.get())) return dlg.close();
      if (!collect()) return;
      notes = notes.filter(x => x !== old); delete n.done; n.fired = []; notes.push(n); if (ticked) rememberSecret(day, z, !!n.secret); saveNotes(); primeAudio(); dlg.close(); render();
    }, "p"), btn("Huỷ", () => dlg.close())));
  dlg.addEventListener("close", stopSound, { once: true });
}
function statusDialog() {
  const i = el("input", { type: "text", value: cfg.status, maxLength: 120, placeholder: "Gõ trạng thái, chèn được ❤️ 😊 🎉" });
  let color = cfg.statusColor;
  const colors = row(), pick = el("input", { type: "color", value: color, title: "Màu khác" });
  const setColor = c => { color = c; i.style.color = c; pick.value = c; for (const x of colors.querySelectorAll(".dot")) x.classList.toggle("on", x.dataset.c === c); };
  for (const c of ["#2a5bd7", "#d00000", "#e91e63", "#d35400", "#008000", "#00838f", "#8e24aa", "#000000"]) {
    const b = btn("", () => setColor(c), "dot"); b.dataset.c = c; b.style.background = c; colors.append(b);
  }
  pick.oninput = () => setColor(pick.value);
  colors.append(el("label", null, "Màu khác ", pick));
  open("Trạng thái", row(i), colors, el("p", { textContent: "Icon: gõ bằng bàn phím emoji của máy." }), row(btn("Lưu", () => {
    cfg.status = i.value.trim(); cfg.statusColor = color; dlg.close(); showStatus(true);
  }, "p"), btn("Huỷ", () => dlg.close())));
  setColor(color);
}
/* ---------- tô màu chữ: chọn màu rồi chạm vào chữ nào thì chữ đó đổi màu ---------- */
let painting = null;                 /* null = không tô; "" = trả về màu mặc định; "#rrggbb" */
let paintColor = "#e69bfd";
const toHex = c => "#" + c.map(v => Math.min(255, Math.max(0, Math.round(+v || 0))).toString(16).padStart(2, "0")).join("");
const toRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function paintDialog() {
  const rgb = ["R", "G", "B"].map(k => el("input", { type: "number", min: 0, max: 255, inputMode: "numeric", className: "tn", title: k }));
  const view = el("span", { className: "preview", textContent: "Hà Nội 16:40" });
  const set = (c, typing) => { paintColor = c; view.style.color = c; if (!typing) toRgb(c).forEach((v, i) => rgb[i].value = v); };
  for (const i of rgb) { i.oninput = () => set(toHex(rgb.map(x => x.value)), true); i.onfocus = () => i.select(); }
  const colors = row();
  for (const c of ["#000000", "#777777", "#d00000", "#ff6d00", "#f4b400", "#008000", "#00897b", "#4169e1", "#0033cc", "#8e24aa", "#e69bfd", "#e91e63", "#795548"]) {
    const b = btn("", () => set(c), "dot"); b.style.background = c; colors.append(b);
  }
  /* WebView Android không mở được bảng màu riêng nên chỉ thêm ở bản trình duyệt */
  if (!native) { const pick = el("input", { type: "color", value: paintColor }); pick.oninput = () => set(pick.value); colors.append(el("label", null, "Bảng màu ", pick)); }
  set(paintColor);
  open("Tô màu chữ", colors, row(el("b", { textContent: "R G B" }), ...rgb), row(view),
    el("p", { textContent: "Bấm Bắt đầu tô, rồi chạm vào chữ muốn đổi màu: tên nơi, giờ, ngày, múi giờ, tên tháng, thứ, dòng trạng thái." }),
    row(btn("Bắt đầu tô", () => { dlg.close(); startPaint(paintColor); }, "p"), btn("Trả từng chữ về mặc định", () => { dlg.close(); startPaint(""); })),
    row(btn("Trả tất cả về mặc định", () => { cfg.colors = {}; cfg.statusColor = "#2a5bd7"; saveCfg(); render(); dlg.close(); }), btn("Đóng", () => dlg.close())));
}
function startPaint(color) {
  painting = color; document.body.classList.add("painting");
  $("pSwatch").style.background = color || "#fff";
  $("pText").textContent = color ? "Chạm vào chữ để tô màu này" : "Chạm vào chữ để trả về màu mặc định";
}
function stopPaint() { painting = null; document.body.classList.remove("painting"); }
function paintAt(it, x, y) {
  let best = null, near = 18;
  for (const h of it.hits || []) { const d = Math.hypot(Math.max(h.x0 - x, 0, x - h.x1), Math.max(h.y0 - y, 0, y - h.y1)); if (d < near) { near = d; best = h; } }
  if (!best) return;
  if (best.key === "status") cfg.statusColor = painting || "#2a5bd7";
  else if (painting) cfg.colors[best.key] = painting;
  else delete cfg.colors[best.key];
  saveCfg(); items.forEach(draw);
}
$("pDone").onclick = stopPaint;
$("pColor").onclick = () => { stopPaint(); paintDialog(); };

/* ---------- iPhone: gửi ghi chú, màu nền, múi giờ sang widget Scriptable ----------
   Widget không đọc được kho của trang web, nên chuyển dữ liệu qua đường link ngay trong máy. */
function widgetData() {
  const zones = cfg.clocks.length ? cfg.clocks : [{ label: "", tz: "" }];
  return { app: "magina", h12: cfg.h12, lang: cfg.lang, name: cfg.name, status: cfg.showStatus ? cfg.status || cfg.name : "", statusColor: cfg.statusColor,
    colors: cfg.colors, zones: zones.map(c => ({ label: c.label, tz: c.tz })),
    notes: notes.map(n => ({ z: n.zone || 0, day: n.day, t: timesOf(n), text: secretHead(n) + n.text, label: label(n), color: n.color, repeat: n.repeat || "once", days: n.days || [], dates: n.dates || [], until: n.until || "", ring: n.ring !== false })),
    bg: dayColors };
}
const widgetLink = () => "scriptable:///run/" + encodeURIComponent(cfg.scriptName || "LichMagina") + "?data=" + encodeURIComponent(JSON.stringify(widgetData()));
function widgetSendDialog() {
  const name = el("input", { type: "text", value: cfg.scriptName || "LichMagina", autocomplete: "off" });
  open("Gửi sang widget", el("p", { textContent: "Gõ đúng tên script bạn đặt trong Scriptable, rồi bấm Gửi. Sau mỗi lần sửa ghi chú hoặc màu, hãy gửi lại." }), row(name),
    row(btn("Gửi", () => { cfg.scriptName = name.value.trim() || "LichMagina"; saveCfg(); location.href = widgetLink(); dlg.close(); }, "p"), btn("Đóng", () => dlg.close())));
}

function applyName() {
  document.title = cfg.name;
  const m = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (m) m.content = cfg.name;
}
function renameDialog() {
  const i = el("input", { type: "text", value: cfg.name, maxLength: 40 });
  const hint = native ? "Sau khi bấm Lưu, hãy đồng ý thêm icon mang tên mới ra màn hình chính."
    : "iPhone: tên dưới icon được đặt lúc bấm Chia sẻ → Thêm vào Màn hình chính. Hãy gõ tên bạn muốn ở bước đó. Lưu ý: xoá icon cũ có thể mất ghi chú đã lưu.";
  open("Đổi tên ứng dụng", row(i), el("p", { textContent: hint }),
    el("p", { textContent: "Tên gốc: " + ORIGINAL + " (để trống để dùng lại tên gốc)" }),
    row(btn("Lưu", () => {
      cfg.name = i.value.trim() || ORIGINAL; applyName(); saveCfg(); syncAlarms(); dlg.close();
      if (native && native.setShortcut) {
        const result = native.setShortcut(cfg.name);
        if (result === "updated") alert("Đã đổi tên icon ngoài màn hình chính thành “" + cfg.name + "”.");
        else if (result !== "asked") alert("Máy này không cho ứng dụng tự tạo icon ngoài màn hình chính.");
      }
    }, "p"), btn("Huỷ", () => dlg.close())));
}
function relayout() { cfg.layout = null; cfg.hidden = []; saveCfg(); render(); }
let loadFor = 0; /* đang nạp lịch cho múi giờ nào */
function pickSheet(z) { loadFor = z; $("file").click(); }
async function dropSheet(z) {
  const id = slot(z).own; delete slot(z).own;
  if (![cfg, ...cfg.clocks].some(c => c.own === id)) { delete sheets[id]; await db("del", null, id); }
  saveCfg(); render(); syncWidget(); clockDialog();
}
function sheetRow(z) {
  const sh = sheetAt(z);
  return row(el("span", { textContent: sh ? "Lịch riêng: năm " + sh.year : "Lịch riêng: chưa nạp" }),
    btn(sh ? "Thay…" : "Nạp (ảnh/PDF)…", () => pickSheet(z)), ...(sh ? [btn("Xoá", () => dropSheet(z)),
      check("Giữ nguyên ảnh gốc (không vẽ lại cho nét)", !!slot(z).raw, v => { slot(z).raw = v; saveCfg(); render(); })] : []));
}
function clockDialog() {
  const rows = cfg.clocks.map((c, i) => {
    const zones = CITIES.slice();
    if (Intl.supportedValuesOf) for (const z of Intl.supportedValuesOf("timeZone")) if (!zones.some(x => x[0] === z)) zones.push([z, z.replace(/_/g, " ")]);
    /* Hà Nội và Hồ Chí Minh chung một múi giờ nên mục chọn phải phân biệt bằng cả tên */
    const short = z => z[1].split("/").pop(), id = z => z[0] + "|" + short(z);
    const now = zones.find(z => z[0] === c.tz && short(z) === c.label) || zones.find(z => z[0] === c.tz) || zones[0];
    return el("div", null, row(el("b", { textContent: "Đồng hồ " + (i + 1) }), select(zones.map(z => [id(z), z[1]]), id(now), v => { const z = zones.find(x => id(x) === v); c.tz = z[0]; c.label = short(z); saveCfg(); render(); })),
      i ? check("Hiện lịch tháng cho múi giờ này", c.cal !== false, v => { c.cal = v; relayout(); }) : "",
      sheetRow(i));
  });
  open("Đồng hồ và múi giờ",
    row(el("label", { textContent: "Số đồng hồ" }), select([0, 1, 2, 3, 4, 5, 6, 8].map(n => [n, n]), cfg.clocks.length, v => {
      v = +v; cfg.clocks.length = Math.min(cfg.clocks.length, v);
      for (const [tz, l] of CITIES) { if (cfg.clocks.length >= v) break; if (!cfg.clocks.some(c => c.tz === tz && c.label === l)) cfg.clocks.push({ tz, label: l, company: false }); }
      relayout(); clockDialog();
    })), ...rows, row(btn("Xong", () => dlg.close(), "p")));
  if (!cfg.clocks.length) dlg.append(sheetRow(0));
}
/* xoá hàng loạt (mọi lịch). "Trước hôm nay" tính theo ngày hôm nay của từng múi giờ:
   ghi chú lặp vẫn giữ các lần từ hôm nay trở đi, chỉ bỏ phần đã qua */
function withoutPast() {
  const out = [];
  let changed = 0;
  for (const n of notes) {
    const t = todayIn(n.zone || 0), today = iso(t.year, t.month, t.day);
    if (n.repeat === "dates") {
      const dates = (n.dates || []).filter(d => d >= today);
      if (dates.length !== (n.dates || []).length) changed++;
      if (dates.length) out.push({ ...n, dates, day: dates[0] });
    } else if (!n.repeat || n.repeat === "once" || (n.until && n.until < today)) {
      if (n.day < today && (!n.until || n.until < today)) changed++; else out.push(n);
    } else if (n.day < today) { changed++; out.push({ ...n, day: today }); }
    else out.push(n);
  }
  return { out, changed };
}
function askDelete(all) {
  const title = all ? "Xoá tất cả ghi chú" : "Xoá ghi chú trước hôm nay";
  const count = all ? notes.length : withoutPast().changed;
  if (!count) return open(title, el("p", { textContent: "Không có ghi chú nào để xoá." }), row(btn("Đóng", () => dlg.close(), "p")));
  open(title,
    el("p", { textContent: (all ? "Xoá TẤT CẢ " + count + " ghi chú của mọi lịch, kể cả ghi chú lặp và ghi chú bí mật?"
      : "Xoá phần trước hôm nay của " + count + " ghi chú (mọi lịch)? Ghi chú lặp vẫn giữ từ hôm nay trở đi.") + " Xoá rồi không lấy lại được." }),
    row(btn("Có, xoá", () => { notes = all ? [] : withoutPast().out; saveNotes(); dlg.close(); render(); }), btn("Không", () => dlg.close(), "p")));
}
function menu() {
  open(cfg.name,
    row(btn("Đổi tên ứng dụng", renameDialog)),
    row(btn("Tuỳ chỉnh bố cục (kéo thả, co giãn)", startEdit, "p")),
    row(btn("Về bố cục tự động", () => open("Về bố cục tự động",
      el("p", { textContent: "Bạn có chắc chắn thay đổi về bố cục tự động không ?" }),
      row(btn("Có", () => { relayout(); dlg.close(); }, "p"), btn("Không", () => dlg.close()))))),
    row(el("label", { textContent: "Số tháng hiển thị" }), select([1, 2, 3, 4, 6, 12].map(n => [n, n === 12 ? "12 (cả năm)" : n]), cfg.months, v => { cfg.months = +v; offsets = {}; relayout(); })),
    row(btn("Đồng hồ, múi giờ", clockDialog), btn("Về tháng hiện tại", () => { offsets = {}; render(); dlg.close(); })),
    row(el("label", { textContent: "Lề phần ngày" }), select([[0, "Sát mép"], [0.02, "Hẹp"], [0.035, "Vừa"], [0.06, "Rộng"]], cfg.pad, v => { cfg.pad = +v; saveCfg(); render(); })),
    row(el("label", { textContent: "Ngôn ngữ thứ trong lịch" }), select([["vi", "Tiếng Việt (CN T2 T3…)"], ["en", "English (Sun Mon Tue…)"]], cfg.lang, v => { cfg.lang = v; saveCfg(); render(); })),
    row(el("label", { textContent: "Kiểu giờ" }), select([[0, "24 tiếng"], [1, "12 tiếng (AM - PM)"]], cfg.h12 ? 1 : 0, v => { cfg.h12 = !!+v; saveCfg(); render(); })),
    check("Hiện số giây của đồng hồ", cfg.secs, v => { cfg.secs = v; saveCfg(); render(); }),
    row(btn("Tô màu chữ", paintDialog, "p")),
    check("Hiện ngày âm", cfg.lunar, v => { cfg.lunar = v; saveCfg(); render(); }),
    check("Hiện trạng thái", cfg.showStatus && !cfg.hidden.includes("status"), showStatus),
    row(btn("Sửa trạng thái", statusDialog)),
    ...(Math.abs(cfg.zoom - 1) > 0.01 ? [row(btn("Lịch đang phóng " + Math.round(cfg.zoom * 100) + "%. Bấm để về cỡ vừa màn hình", () => { setZoom(1); dlg.close(); }))] : []),
    ...(native && native.pinWidget ? [row(btn("Đưa lịch ra màn hình chính (widget)", () => { syncWidget(); dlg.close(); setTimeout(() => { if (!native.pinWidget()) alert("Máy này không cho thêm tự động. Hãy nhấn giữ chỗ trống ở màn hình chính → Widget → Lịch Magina."); }, 2000); }, "p"))] : []),
    row(btn("Lịch riêng: nạp / xoá cho từng múi giờ", clockDialog)),
    el("p", { textContent: "Tên đang hiển thị: " + cfg.name + " · Tên gốc: " + ORIGINAL }),
    ...(!native ? [row(btn("Gửi sang widget (Scriptable)", widgetSendDialog, "p"))] : []),
    row(btn("Xoá ghi chú trước hôm nay", () => askDelete(false))),
    row(btn("Xoá tất cả ghi chú", () => askDelete(true))),
    row(btn("Mật khẩu khoá app", lockMenu)),
    row(btn("Đóng", () => dlg.close()), ...(native && native.quit ? [btn("Tắt hẳn ứng dụng", () => native.quit())] : [])));
}
$("menuBtn").onclick = menu;

/* ---------- lịch riêng: tìm 12 bảng tháng ---------- */
function findGrids(cv) {
  const W = cv.width, H = cv.height, len = Math.max(15, Math.floor(W / 40));
  const px = cv.getContext("2d").getImageData(0, 0, W, H).data;
  const dark = new Uint8Array(W * H), line = new Uint8Array(W * H), fat = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) dark[i] = (px[i * 4 + 2] * 114 + px[i * 4 + 1] * 587 + px[i * 4] * 299) / 1000 < 140;
  const runs = (count, size, at) => { for (let a = 0; a < count; a++) for (let b = 0, s = 0; b <= size; b++) { if (b !== size && dark[at(a, b)]) continue; if (b - s >= len) for (let k = s; k < b; k++) line[at(a, k)] = 1; s = b + 1; } };
  runs(H, W, (y, x) => y * W + x); runs(W, H, (x, y) => y * W + x);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (line[y * W + x]) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) fat[(y + j) * W + x + i] = 1;
  const found = [], stack = [];
  for (let p = 0; p < W * H; p++) {
    if (!fat[p]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0; fat[p] = 0; stack.push(p);
    while (stack.length) {
      const q = stack.pop(), x = q % W, y = (q - x) / W;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = x + i, b = y + j; if (a >= 0 && b >= 0 && a < W && b < H && fat[b * W + a]) { fat[b * W + a] = 0; stack.push(b * W + a); } }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w > 0.1 * W && w < 0.24 * W && w / h > 0.9 && w / h < 1.5) found.push({ x: x0 + 1, y: y0 + 1, w: w - 2, h: h - 2 });
  }
  if (found.length !== 12) throw new Error("Cần tìm đủ 12 bảng tháng nhưng thấy " + found.length + ". Hãy dùng file cùng mẫu, ảnh rõ nét, không cắt mất tháng nào.");
  found.sort((a, b) => a.y - b.y);
  const order = [1, 2, 7, 8, 3, 4, 9, 10, 5, 6, 11, 12], out = [null];
  for (let r = 0; r < 3; r++) found.slice(r * 4, r * 4 + 4).sort((a, b) => a.x - b.x).forEach((q, i) => out[order[r * 4 + i]] = q);
  return out;
}
/* bộ đọc PDF nặng: chỉ nạp khi thật sự cần để đỡ tốn RAM */
const script = src => new Promise((ok, no) => document.head.append(el("script", { src, onload: ok, onerror: () => no(new Error("Không nạp được bộ đọc PDF.")) })));
async function toCanvas(file) {
  const cv = document.createElement("canvas"), g = () => cv.getContext("2d");
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    if (!window.pdfjsLib) { await script("pdf.min.js"); await script("pdf.worker.min.js"); }
    const page = await (await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise).getPage(1);
    const v = page.getViewport({ scale: 2400 / page.getViewport({ scale: 1 }).width });
    cv.width = v.width; cv.height = v.height; g().fillStyle = "#fff"; g().fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: g(), viewport: v }).promise;
  } else {
    const img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
    const k = Math.min(1, 3000 / Math.max(img.width, img.height));
    cv.width = img.width * k; cv.height = img.height * k; g().fillStyle = "#fff"; g().fillRect(0, 0, cv.width, cv.height);
    g().drawImage(img, 0, 0, cv.width, cv.height);
  }
  return cv;
}
function db(op, val, key = "sheet") {
  return new Promise((ok, no) => {
    const o = indexedDB.open("magina", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("kv");
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("kv", "readwrite"), s = t.objectStore("kv");
      const q = op === "get" ? s.get(key) : op === "put" ? s.put(val, key) : s.delete(key);
      t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error);
    };
  });
}
$("file").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  const m = f.name.match(/20\d\d/), y = parseInt(prompt("File lịch này của năm nào?", m ? m[0] : today().year), 10);
  if (!(y >= 2000 && y <= 2100)) return;
  open("Đang đọc file…");
  try {
    const cv = await toCanvas(f), q = findGrids(cv);
    const id = "sheet:" + Date.now(), z = loadFor, old = slot(z).own;
    await db("put", { url: cv.toDataURL("image/png"), grids: q, year: y }, id);
    sheets[id] = { img: cv, grids: q, year: y }; slot(z).own = id;
    if (old && ![cfg, ...cfg.clocks].some(c => c.own === old)) { delete sheets[old]; await db("del", null, old); }
    saveCfg(); render(); syncWidget(); clockDialog();
  } catch (err) { open("Không đọc được file", el("p", { textContent: err.message }), btn("Đóng", () => dlg.close())); }
};

/* ---------- báo thức khi app đang mở ---------- */
const TONES = [["tone:bip", "Bíp bíp"], ["tone:chuong", "Chuông ngân"], ["tone:reo", "Đồng hồ reo"], ["tone:nhac", "Nhạc nhẹ"]];
let audio = null, ringing = null, source = null, playSeq = 0;
function primeAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) {} }
addEventListener("pointerdown", primeAudio, { once: true });
function stopSound() {
  playSeq++;
  if (native && native.stopPreview) return native.stopPreview();
  if (source) { try { source.stop(); } catch (e) {} source = null; }
}
async function playSound(value, loop) {
  stopSound(); const seq = playSeq;
  if (native && native.preview) return native.preview(value);
  if (!audio) return;
  try {
    const data = value.startsWith("file:") ? await (await db("get", null, value.slice(5))).arrayBuffer() : await (await fetch("sounds/" + value.slice(5) + ".wav")).arrayBuffer();
    const buffer = await audio.decodeAudioData(data);
    if (seq !== playSeq) return;
    source = audio.createBufferSource(); source.buffer = buffer; source.loop = loop; source.connect(audio.destination); source.start();
  } catch (e) { alert("Không phát được âm này."); }
}
const tzOf = z => cfg.clocks[z] ? cfg.clocks[z].tz : ""; /* "" = giờ máy */
/* giờ trên tường của một múi: ngày và số mili giây (tính như UTC để trừ cho nhau) */
function wallClock(tz, at = Date.now()) {
  let p;
  if (tz) {
    p = {};
    for (const x of new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at)) p[x.type] = +x.value;
  } else {
    const d = new Date(at);
    p = { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds() };
  }
  return { day: iso(p.year, p.month, p.day), ms: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) };
}
function checkAlarms() {
  if (ringing || native) return;
  for (const n of notes) {
    const { day, ms } = wallClock(tzOf(n.zone || 0));
    if (!occurs(n, day)) continue;
    const t = timesOf(n).find(t => (d => d >= 0 && d <= 600000)(ms - Date.parse(day + "T" + t + ":00Z")) && !(n.fired || []).includes(day + " " + t) && !n.done);
    if (!t) continue;
    n.fired = [...(n.fired || []).filter(k => k.startsWith(day)), day + " " + t]; write("magina.notes", notes);
    const buzz = () => navigator.vibrate && navigator.vibrate(300);
    if (n.ring) playSound(n.sound || "tone:bip", true);
    buzz(); ringing = setInterval(buzz, 1000);
    open("Báo thức " + fmtTime(t) + placeName(n.zone || 0), el("p", { textContent: secretHead(n) + n.text }), btn("Tắt", () => dlg.close(), "p"));
    dlg.addEventListener("close", () => { clearInterval(ringing); ringing = null; stopSound(); }, { once: true });
    return;
  }
}
function syncAlarms() {
  if (!native) return;
  const list = [];
  for (const n of notes) timesOf(n).forEach((time, k) => list.push({ tz: tzOf(n.zone || 0), id: (n.id * 31 + k) % 2147483647, day: n.day, time, repeat: n.repeat || "once", days: n.days || [], dates: n.dates || [], until: n.until || "", text: secretHead(n) + n.text, ring: n.ring, sound: n.sound || "tone:bip" }));
  native.setAlarms(JSON.stringify(list), cfg.name);
}

/* ---------- ảnh lịch cho widget Android (ngoài màn hình chính) ---------- */
let widgetTimer = 0;
function syncWidget() {
  if (!native || !native.setWidget) return;
  clearTimeout(widgetTimer);
  widgetTimer = setTimeout(() => {
    const W = 720, H = Math.round(W * 728 / 800), count = cfg.months, sent = new Set();
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    const monthData = (z, y, m) => {
      const key = y + "-" + pad(m), first = new Date(y, m - 1, 1).getDay();
      if (usesSheet(y, z)) { /* lịch riêng dạng ảnh: gửi ảnh (mỗi tháng một lần) */
        const file = slot(z).own.replace(/\W/g, "_") + "-" + key, G = gridOf(W, H), out = { key, file, gx: G.x / W, gy: G.y / H, gw: G.w / W, gh: G.h / H, first };
        if (!sent.has(file)) { sent.add(file); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); drawMonth(g, { cz: z, month: { y, m } }, W, H, true); out.png = c.toDataURL("image/png").split(",")[1]; }
        return out;
      }
      const days = []; /* gửi dữ liệu, widget tự vẽ theo cỡ của nó */
      for (let n = 1; n <= new Date(y, m, 0).getDate(); n++) {
        const l = notesOf(iso(y, m, n), z), lunar = cfg.lunar ? Lunar.label(y, m, n) : "";
        days.push(l.length ? [lunar, label(l[0]) + (l.length > 1 ? " +" + (l.length - 1) : ""), l[0].color] : [lunar]);
      }
      const marks = (marksOf(y, z) || {})[m], bg = {}, out = { key, first, days, bg };
      if (marks) { out.red = []; for (const d in marks) { if (marks[d][1]) out.red.push(+d); if (marks[d][0]) bg[d] = marks[d][0]; } }
      for (let n = 1; n <= days.length; n++) { const col = bgOf(iso(y, m, n), z); if (col) bg[n] = col; }
      return out;
    };
    const clocks = cfg.clocks.length ? cfg.clocks : [{ tz: "", label: "" }], shown = calZones();
    const zones = clocks.map((k, z) => {
      const cal = shown.includes(z), months = [];
      if (cal) {
        /* gửi sẵn hơn một năm để widget vẫn đúng khi lâu không mở app */
        const t = todayIn(z), start = count === 12 ? 0 : t.month - 1, total = count === 12 ? 24 : 12 + count;
        for (let i = 0; i < total; i++) { const d = new Date(t.year, start + i, 1); months.push(monthData(z, d.getFullYear(), d.getMonth() + 1)); }
      }
      return { tz: k.tz, label: k.label, cal, months };
    });
    native.setWidget(JSON.stringify({ status: cfg.showStatus ? cfg.status || cfg.name : "", color: cfg.statusColor, pad: cfg.pad, lang: cfg.lang, h12: cfg.h12, colors: cfg.colors, count, zones }));
  }, 1200);
}
/* ---------- mật khẩu khoá app (bản điện thoại) ----------
   magina.lock = { type: "pin" | "text", len: số chữ số của PIN, salt, hash,
                   delay: số phút sau khi rời app, 0 = khoá ngay }
   (bản 4.2 không có type/len: là PIN 4 số)
   magina.left = lúc rời app; 0 = đang dùng; -1 = đang khoá */
const lockDlg = el("dialog", { id: "lockDlg" });
document.body.append(lockDlg);
lockDlg.addEventListener("cancel", e => e.preventDefault());
lockDlg.addEventListener("close", () => { if (locked && !lockDlg.open) lockDlg.showModal(); });

async function pinHash(pin, salt) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + pin));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
const lockOk = async v => !!lock && await pinHash(v.normalize("NFC"), lock.salt) === lock.hash;
/* bàn phím số riêng: đủ len số thì gọi done(mã) */
function pinPad(len, done) {
  let pin = "";
  const dots = el("div", { className: "pindots" }), keys = el("div", { className: "pinkeys" });
  const show = () => dots.textContent = "●".repeat(pin.length) + "○".repeat(len - pin.length);
  for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"]) {
    if (!k) { keys.append(el("span")); continue; }
    keys.append(btn(k, () => {
      if (k === "⌫") pin = pin.slice(0, -1); else if (pin.length < len) pin += k; else return;
      show();
      if (pin.length === len) { const full = pin; setTimeout(() => { pin = ""; show(); done(full); }, 120); }
    }));
  }
  show();
  return el("div", { className: "pin" }, dots, keys);
}
/* ô gõ mật khẩu bằng bàn phím máy, có nút Hiện/Ẩn */
function pwBox(onType, onEnter) {
  const i = el("input", { type: "password", className: "pw", autocomplete: "off", spellcheck: false, placeholder: "Mật khẩu" });
  i.setAttribute("autocapitalize", "off"); i.setAttribute("autocorrect", "off"); i.setAttribute("enterkeyhint", "done");
  const eye = btn("Hiện", () => { const hidden = i.type === "password"; i.type = hidden ? "text" : "password"; eye.textContent = hidden ? "Ẩn" : "Hiện"; });
  i.oninput = () => onType && onType(i.value);
  i.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); onEnter(i); } };
  return el("div", { className: "pwrow" }, i, eye);
}
/* hỏi mật khẩu đang đặt: gõ đúng là qua luôn, không cần bấm nút */
function askLock(msg, pass) {
  const wrong = () => msg.textContent = "Sai mật khẩu, nhập lại";
  if (lock.type !== "text") return pinPad(lock.len || 4, async v => (await lockOk(v)) ? pass() : wrong());
  let done = false;
  const ok = async v => { if (!done && await lockOk(v) && !done) { done = true; pass(); return true; } return done; };
  return pwBox(ok, async i => { if (!await ok(i.value)) { wrong(); i.value = ""; } });
}
function raiseLock() {
  const hush = lockDlg.querySelector(".hush"); if (hush) hush.hidden = !ringing;
  if (lockDlg.open) lockDlg.close();
  lockDlg.showModal();
}
function lockNow() {
  if (!lock || locked) return;
  locked = true; write("magina.left", -1);
  const msg = el("div", { className: "pinmsg", textContent: "Nhập mật khẩu" });
  if (document.activeElement) document.activeElement.blur();
  const hush = btn("Tắt chuông báo", () => { dlg.close(); hush.hidden = true; });
  hush.classList.add("hush");
  /* nút Thoát: Android đóng hẳn app; iPhone không cho web app tự đóng nên chỉ dẫn cách thoát */
  const tip = el("div", { className: "pinmsg exittip" });
  const exit = btn("Thoát", () => {
    if (native && native.quit) return native.quit();
    window.close();
    tip.textContent = "iPhone/iPad không cho app tự đóng. Bấm nút Home hoặc vuốt từ cạnh dưới lên để thoát.";
  }, "exit");
  lockDlg.textContent = "";
  lockDlg.append(el("div", { className: "lockbox" }, el("h3", { textContent: cfg.name || "Lịch Magina" }), msg, askLock(msg, () => {
    locked = false; write("magina.left", 0); lockDlg.close(); lockDlg.textContent = "";
  })), el("div", { className: "lockfoot" }, hush, exit, tip)); /* chân màn hình: nút Thoát nằm giữa bàn phím và mép dưới */
  raiseLock();
}
function appLeft() {
  if (!lock || locked) return;
  if (!(read("magina.left", 0) > 0)) write("magina.left", Date.now());
  if (!lock.delay && !choosing) lockNow();
}
function appBack() {
  const picked = choosing; choosing = false;
  if (!lock || locked) return;
  const left = read("magina.left", 0);
  if (!(left > 0)) return;
  /* đang chọn file/âm báo của máy thì cho tối thiểu 2 phút, không khoá ngang */
  const away = Date.now() - left, allow = picked ? Math.max(lock.delay * 60000, 120000) : lock.delay * 60000;
  if (away < 0 || away >= allow) lockNow(); else write("magina.left", 0);
}
window.appLeft = appLeft; window.appBack = appBack;
document.addEventListener("visibilitychange", () => document.hidden ? appLeft() : appBack());
addEventListener("pagehide", appLeft);
addEventListener("pageshow", e => { if (e.persisted) appBack(); });
document.addEventListener("click", e => { if (e.target.type === "file") choosing = true; }, true);
document.addEventListener("pointerdown", () => { choosing = false; }, true);
$("file").addEventListener("click", () => { choosing = true; });

function lockMenu() {
  if (!lock) return chooseType(0);
  const msg = el("div", { className: "pinmsg", textContent: "Nhập mật khẩu hiện tại" });
  open("Mật khẩu khoá app", msg, askLock(msg, lockSettings), row(btn("Huỷ", () => dlg.close())));
}
function chooseType(delay) {
  open("Chọn kiểu mật khẩu",
    row(btn("Mã PIN 6 số", () => newLock("pin", delay), "p")),
    row(btn("Mật khẩu gõ bàn phím (từ 6 ký tự)", () => newLock("text", delay), "p")),
    row(btn("Huỷ", () => dlg.close())));
}
/* đặt mật khẩu mới: nhập hai lần giống nhau */
function newLock(type, delay, first, warn) {
  const msg = el("div", { className: "pinmsg", textContent: warn || (first ? "Nhập lại lần nữa cho chắc" : type === "pin" ? "Nhập mã PIN mới (6 số)" : "Nhập mật khẩu mới (ít nhất 6 ký tự)") });
  const take = async v => {
    v = v.normalize("NFC");
    if (type === "text" && [...v].length < 6) return void (msg.textContent = "Mật khẩu phải có ít nhất 6 ký tự");
    if (!first) return newLock(type, delay, v);
    if (v !== first) return newLock(type, delay, "", "Hai lần không giống nhau, đặt lại");
    const salt = String(Math.random()).slice(2);
    lock = { type, len: type === "pin" ? v.length : 0, salt, hash: await pinHash(v, salt), delay };
    write("magina.lock", lock); write("magina.left", 0);
    lockSettings();
  };
  let field, next = [];
  if (type === "pin") field = pinPad(6, take);
  else {
    field = pwBox(null, i => take(i.value));
    next = [btn(first ? "Xong" : "Tiếp", () => take(field.querySelector("input").value), "p")];
  }
  open("Đặt mật khẩu", msg, field, el("p", { textContent: "Quên mật khẩu thì chỉ còn cách xoá dữ liệu app, ghi chú sẽ mất. Hãy nhớ kỹ." }), row(...next, btn("Huỷ", () => dlg.close())));
}
function lockSettings() {
  open("Mật khẩu khoá app",
    el("p", { textContent: "Đang bật: " + (lock.type === "text" ? "mật khẩu gõ bàn phím." : "mã PIN " + (lock.len || 4) + " số.") }),
    row(el("label", { textContent: "Khoá khi rời app" }), select([[0, "Ngay lập tức"], [1, "Sau 1 phút"], [5, "Sau 5 phút"], [10, "Sau 10 phút"]], lock.delay, v => { lock.delay = +v; write("magina.lock", lock); })),
    row(btn("Đổi mật khẩu", () => chooseType(lock.delay)), btn("Tắt mật khẩu", () => { lock = null; localStorage.removeItem("magina.lock"); localStorage.removeItem("magina.left"); dlg.close(); })),
    row(btn("Đóng", () => dlg.close(), "p")));
}
/* mở app: còn trong thời gian cho phép thì vào thẳng, không thì hỏi mật khẩu */
if (lock) {
  const left = read("magina.left", 0), away = Date.now() - left;
  if (left > 0 && away >= 0 && away < lock.delay * 60000) write("magina.left", 0); else lockNow();
}

window.onPicked = (value, name) => window.onSoundPicked && window.onSoundPicked(value, name);

/* ---------- khởi động ---------- */
window.onBack = () => { if (locked) return false; if (dlg.open) { dlg.close(); return true; } if (editing) { endEdit(false); return true; } return false; };
let lastDay = "", lastW = 0;
setInterval(() => {
  const d = calZones().map(z => { const t = todayIn(z); return iso(t.year, t.month, t.day); }).join();
  if (!editing && d !== lastDay) render();
  lastDay = d;
  for (const it of items) if (it.id.startsWith("clk:")) draw(it);
  checkAlarms();
}, 1000);
addEventListener("resize", () => { if (!pinch && stage.clientWidth !== lastW) { lastW = stage.clientWidth; render(); } });
applyName(); lastW = stage.clientWidth; render(); syncAlarms(); syncWidget();
async function loadSheets() {
  /* bản cũ chỉ có một lịch dùng chung (mã "sheet"): gán cho các múi giờ đang bật dùng nó */
  if (!cfg.migrated) {
    if (await db("get")) {
      for (const c of cfg.clocks) if (c.company) c.own = "sheet";
      if (!cfg.clocks.some(c => c.own)) slot(0).own = "sheet";
    }
    cfg.migrated = true; write("magina.cfg", cfg);
  }
  for (const id of new Set([cfg, ...cfg.clocks].map(c => c.own).filter(Boolean))) {
    const v = await db("get", null, id); if (!v) continue;
    const img = new Image(); img.src = v.url; await img.decode();
    sheets[id] = { img, grids: v.grids, year: v.year || cfg.year };
  }
  render(); syncWidget();
}
loadSheets().catch(() => {});
if ("serviceWorker" in navigator && location.protocol === "https:" && !native) navigator.serviceWorker.register("sw.js");
