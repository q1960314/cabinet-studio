// Cabinet Studio page state. Prices are integer cents (CNY).
// Catalog defaults are demo data (catalog.json). Every unit price can be
// edited in the on-page price book and is stored in localStorage; the
// defaults are labelled 演示口径 (demo rates), never presented as real prices.
// Base price = projected area (width x height, depth not counted) x board
// rate per sqm; low long pieces (TV cabinet) are priced per linear meter.
// Structure parts and extras are itemised per piece. Every quote line shows
// its formula so anyone can recompute it with a tape measure.
import catalogData from "./catalog.json" with { type: "json" };

export const catalog = catalogData.items;
export const finishes = catalogData.finishes;
export const extras = catalogData.extras;
export const boards = catalogData.boards;
export const structureParts = catalogData.structureParts;
export const pricing = catalogData.pricing;
export const CURRENCY = catalogData.currency;

const PRICEBOOK_KEY = "cabinet-pricebook-v2";
const HISTORY_KEY = "cabinet-quote-history-v2";

const STRUCTURE_BY_CATEGORY = {
  "衣柜": ["drawer", "shelf", "rail"],
  "餐边柜": ["drawer", "shelf"],
  "玄关柜": ["drawer", "shelf", "rail", "shoeShelf"],
  "电视柜": ["drawer", "shelf"],
  "书柜": ["drawer", "shelf"],
  "茶柜": ["drawer", "shelf"],
  "阳台家政柜": ["drawer", "shelf"],
};
const FINISH_COLORS = {
  "walnut": "#8a5a3b", "white-oak": "#c8a878",
  "matte-white": "#ece7de", "dark-walnut": "#4e3220",
};
const DIM_LIMITS = { widthCm: [30, 400], heightCm: [30, 300], depthCm: [20, 80] };

function storage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch { return null; }
}

function defaultPriceBook() {
  return {
    boards: Object.fromEntries(boards.map(b => [b.id, b.ratePerSqmCents])),
    tvRatePerMeterCents: pricing.tvRatePerMeterCents,
    extras: Object.fromEntries(extras.map(e => [e.id, e.delta])),
    structure: Object.fromEntries(structureParts.map(p => [p.id, p.priceCents])),
  };
}

let priceBook = defaultPriceBook();
(function loadPriceBook() {
  const store = storage();
  if (!store) return;
  try {
    const saved = JSON.parse(store.getItem(PRICEBOOK_KEY) || "null");
    if (!saved) return;
    const base = defaultPriceBook();
    for (const group of ["boards", "extras", "structure"]) {
      for (const key of Object.keys(base[group])) {
        const value = saved[group]?.[key];
        if (Number.isFinite(value) && value >= 0) base[group][key] = Math.round(value);
      }
    }
    if (Number.isFinite(saved.tvRatePerMeterCents) && saved.tvRatePerMeterCents >= 0) {
      base.tvRatePerMeterCents = Math.round(saved.tvRatePerMeterCents);
    }
    priceBook = base;
  } catch { /* corrupted saved book: fall back to demo defaults */ }
})();

const boardById = (id) => boards.find(b => b.id === id);
const finishById = (id) => finishes.find(f => f.id === id);
const extraById = (id) => extras.find(e => e.id === id);
const partById = (id) => structureParts.find(p => p.id === id);
const itemById = (id) => catalog.find(item => item.id === id);

const money = (cents) => new Intl.NumberFormat("zh-CN", {
  style: "currency", currency: CURRENCY,
}).format(cents / 100);
const yuan = (cents) => `¥${(cents / 100).toFixed(2)}`;

// Base price (cents) for an item at its catalog size with the default board.
// Stored catalog prices must equal this at demo defaults (test-enforced).
export function computedBasePrice(item) {
  if (item.category === "电视柜") {
    return Math.round((item.widthCm / 100) * priceBook.tvRatePerMeterCents);
  }
  return Math.round((item.widthCm / 100) * (item.heightCm / 100) * priceBook.boards.e0);
}

// Full itemised breakdown for one configured cabinet. Rows carry the formula
// text shown on the page and on the printed quote.
export function priceBreakdown(item, cfg) {
  const board = boardById(cfg.board);
  const rows = [];
  let base;
  if (item.category === "电视柜") {
    const factor = priceBook.boards[cfg.board] / priceBook.boards.e0;
    base = Math.round((cfg.widthCm / 100) * priceBook.tvRatePerMeterCents * factor);
    rows.push({
      label: `柜体（${board.name}）`,
      formula: `宽 ${(cfg.widthCm / 100).toFixed(2)} 米 × ${yuan(priceBook.tvRatePerMeterCents)}/米`
        + (cfg.board === "e0" ? "" : ` × 板材系数 ${factor.toFixed(3)}`),
      amount: base,
    });
  } else {
    const area = (cfg.widthCm / 100) * (cfg.heightCm / 100);
    base = Math.round(area * priceBook.boards[cfg.board]);
    rows.push({
      label: `柜体（${board.name}）`,
      formula: `${(cfg.widthCm / 100).toFixed(2)} × ${(cfg.heightCm / 100).toFixed(2)} = ${area.toFixed(2)}㎡`
        + ` × ${yuan(priceBook.boards[cfg.board])}/㎡`,
      amount: base,
    });
  }
  rows.push({ label: `饰面（${finishById(cfg.finish).name}）`, formula: "饰面不加价", amount: 0 });
  for (const part of structureParts) {
    const count = cfg.structure[part.id] || 0;
    if (count > 0) {
      rows.push({
        label: part.name,
        formula: `${count} ${part.unit} × ${yuan(priceBook.structure[part.id])}/${part.unit}`,
        amount: count * priceBook.structure[part.id],
      });
    }
  }
  for (const id of cfg.extras) {
    rows.push({
      label: extraById(id).name, formula: `1 × ${yuan(priceBook.extras[id])}`,
      amount: priceBook.extras[id],
    });
  }
  return { rows, unitPrice: rows.reduce((sum, row) => sum + row.amount, 0) };
}

function validateConfig(itemId, options = {}) {
  const item = itemById(itemId);
  if (!item) return { ok: false, reason: `目录里没有 ${itemId}。` };
  const finish = options.finish || "walnut";
  if (!finishById(finish)) return { ok: false, reason: `没有 ${options.finish} 这种饰面。` };
  const board = options.board || "e0";
  if (!boardById(board)) return { ok: false, reason: `没有 ${options.board} 这种板材。` };
  const extrasList = options.extras || [];
  if (!Array.isArray(extrasList)) return { ok: false, reason: "附加项须是一个列表。" };
  for (const id of extrasList) {
    if (!extraById(id)) return { ok: false, reason: `没有 ${id} 这种附加项。` };
  }
  if (new Set(extrasList).size !== extrasList.length) return { ok: false, reason: "附加项不要重复。" };
  const dims = {};
  for (const key of ["widthCm", "heightCm", "depthCm"]) {
    const value = options[key] === undefined ? item[key] : Number(options[key]);
    const [lo, hi] = DIM_LIMITS[key];
    if (!Number.isFinite(value) || value < lo || value > hi) {
      return { ok: false, reason: `${key} 须在 ${lo}–${hi} cm 之间。` };
    }
    dims[key] = Math.round(value);
  }
  const allowed = STRUCTURE_BY_CATEGORY[item.category] || ["drawer", "shelf"];
  const structure = {};
  for (const part of structureParts) structure[part.id] = 0;
  for (const [key, raw] of Object.entries(options.structure || {})) {
    if (!partById(key)) return { ok: false, reason: `没有 ${key} 这种结构件。` };
    const count = Number(raw);
    if (!Number.isInteger(count) || count < 0 || count > 20) {
      return { ok: false, reason: `${partById(key).name}数量须是 0–20 的整数。` };
    }
    if (count > 0 && !allowed.includes(key)) {
      return { ok: false, reason: `${item.category} 不能加${partById(key).name.replace(/^加/, "")}。` };
    }
    structure[key] = count;
  }
  return { ok: true, item, cfg: { finish, board, extras: [...extrasList], ...dims, structure } };
}

function configKey(itemId, cfg) {
  return [itemId, cfg.board, cfg.finish, cfg.widthCm, cfg.heightCm, cfg.depthCm,
    [...cfg.extras].sort().join("+"),
    structureParts.map(p => cfg.structure[p.id] || 0).join(",")].join("|");
}

function configSummary(line) {
  const parts = [boardById(line.board).name, finishById(line.finish).name,
    `${line.widthCm}×${line.heightCm}×${line.depthCm}cm`];
  for (const part of structureParts) {
    const count = line.structure?.[part.id] || 0;
    if (count > 0) parts.push(`${part.name}×${count}`);
  }
  for (const id of line.extras) parts.push(extraById(id).name);
  return parts.join("＋");
}

let draftConfig = null;
const quote = new Map();
let quoteVersion = 0;
let lastQuote = null;
let lineCounter = 0;
let discount = { percent: 0, amountCents: 0 };

function quoteSubtotal() {
  return Array.from(quote.values()).reduce((sum, line) => sum + line.lineTotal, 0);
}
function discountCents() {
  const subtotal = quoteSubtotal();
  const byPercent = Math.round(subtotal * (discount.percent || 0) / 100);
  return Math.min(subtotal, byPercent + (discount.amountCents || 0));
}
function quoteTotal() {
  return quoteSubtotal() - discountCents();
}

function loadHistory() {
  const store = storage();
  if (!store) return [];
  try {
    const list = JSON.parse(store.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
function saveHistory(entry) {
  const store = storage();
  if (!store) return;
  try {
    const list = loadHistory();
    list.unshift(entry);
    store.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 50)));
  } catch { /* storage full/blocked: quote still issued on page */ }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, label, action) {
  const node = element("button", text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  node.addEventListener("click", action);
  return node;
}
function labelled(labelText, control) {
  const wrap = element("div", undefined, "field");
  const label = element("label", labelText);
  if (control.id) label.setAttribute("for", control.id);
  wrap.append(label, control);
  return wrap;
}
function numberInput(id, value, min, max) {
  const input = document.createElement("input");
  if (id) input.id = id;
  input.setAttribute("type", "number");
  input.setAttribute("min", String(min));
  input.setAttribute("max", String(max));
  input.value = String(value);
  return input;
}
function selectInput(id, options, value) {
  const select = document.createElement("select");
  select.id = id;
  for (const [optionValue, text] of options) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = text;
    select.append(option);
  }
  select.value = value;
  return select;
}

function previewSvg(item, cfg) {
  const W = 320, H = 320, pad = 26;
  const scale = Math.min((W - pad * 2) / cfg.widthCm, (H - pad * 2) / cfg.heightCm);
  const w = cfg.widthCm * scale, h = cfg.heightCm * scale;
  const x0 = (W - w) / 2, y0 = H - pad - h;
  const fill = FINISH_COLORS[cfg.finish] || "#8a5a3b";
  const line = "rgba(0,0,0,0.45)";
  const parts = [
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${fill}" stroke="${line}" stroke-width="2"/>`,
  ];
  const drawers = cfg.structure.drawer || 0;
  const drawerH = drawers ? Math.min(h * 0.32, drawers * 26) : 0;
  const bodyH = h - drawerH;
  const cols = Math.max(1, Math.round(cfg.widthCm / 60));
  for (let i = 1; i < cols; i++) {
    const x = x0 + (w / cols) * i;
    parts.push(`<line x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + bodyH}" stroke="${line}"/>`);
  }
  const shelves = cfg.structure.shelf || 0;
  for (let i = 1; i <= shelves; i++) {
    const y = y0 + (bodyH / (shelves + 1)) * i;
    parts.push(`<line x1="${x0}" y1="${y}" x2="${x0 + w}" y2="${y}" stroke="${line}"/>`);
  }
  if ((cfg.structure.rail || 0) > 0) {
    const y = y0 + Math.min(34, bodyH * 0.18);
    parts.push(`<line x1="${x0 + 8}" y1="${y}" x2="${x0 + w - 8}" y2="${y}" stroke="#222" stroke-width="3"/>`);
    for (let i = 0; i < 4; i++) {
      const x = x0 + 18 + i * ((w - 36) / 3 || 0);
      parts.push(`<path d="M ${x} ${y} l -9 20 h 18 z" fill="none" stroke="#222"/>`);
    }
  }
  const shoe = cfg.structure.shoeShelf || 0;
  for (let i = 1; i <= shoe; i++) {
    const y = y0 + bodyH - (bodyH * 0.45 / (shoe + 1)) * i;
    parts.push(`<line x1="${x0}" y1="${y}" x2="${x0 + w}" y2="${y}" stroke="${line}" stroke-dasharray="5 3"/>`);
  }
  for (let i = 0; i < drawers; i++) {
    const y = y0 + bodyH + (drawerH / drawers) * i;
    parts.push(`<rect x="${x0 + 3}" y="${y + 2}" width="${w - 6}" height="${drawerH / drawers - 4}" fill="rgba(255,255,255,0.16)" stroke="${line}"/>`);
    parts.push(`<circle cx="${x0 + w / 2}" cy="${y + drawerH / drawers / 2}" r="3.5" fill="#222"/>`);
  }
  parts.push(`<text x="${W / 2}" y="${H - 6}" text-anchor="middle" font-size="13" fill="#444">宽 ${cfg.widthCm} × 高 ${cfg.heightCm} × 深 ${cfg.depthCm} cm</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${item.name} 正面预览" xmlns="http://www.w3.org/2000/svg">${parts.join("")}</svg>`;
}

function renderCatalog() {
  const list = document.querySelector("#catalog-items");
  list.replaceChildren();
  let lastCategory = null;
  for (const item of catalog) {
    if (item.category !== lastCategory) {
      lastCategory = item.category;
      list.append(element("h3", item.category, "catalog-category"));
    }
    const article = element("article", undefined, "catalog-item");
    const heading = element("div", undefined, "item-heading");
    heading.append(element("h4", item.name), element("strong", money(computedBasePrice(item))));
    const dims = element("p", `${item.category} · ${item.widthCm}宽 × ${item.heightCm}高 × ${item.depthCm}深 cm（尺寸可改）`);
    const material = element("p", `${item.material}。${item.features}。`);
    const actions = element("div", undefined, "item-actions");
    actions.append(
      button("配置", `配置 ${item.name}`, () => App.page.configureCabinet(item.id, {})),
      button("加入报价", `把 ${item.name} 加入报价单`, () => App.page.addToQuote(item.id, 1, {})),
    );
    article.append(heading, dims, material, actions);
    list.append(article);
  }
}

let draftRefs = null;
function renderDraft() {
  const panel = document.querySelector("#draft-config");
  const price = document.querySelector("#draft-price");
  const addButton = document.querySelector("#draft-add");
  panel.replaceChildren();
  draftRefs = null;
  if (!draftConfig) {
    panel.append(element("p", "还没有配置。点目录里一件柜子的“配置”，或直接点“加入报价”。"));
    price.textContent = "";
    addButton.disabled = true;
    return;
  }
  const item = itemById(draftConfig.itemId);
  const cfg = draftConfig;
  const preview = element("div", undefined, "cabinet-preview");
  preview.id = "draft-preview";
  const breakdown = element("ul", undefined, "breakdown");
  breakdown.id = "draft-breakdown";

  const refresh = () => {
    const { rows, unitPrice } = priceBreakdown(item, cfg);
    cfg.unitPrice = unitPrice;
    cfg.breakdown = rows;
    preview.innerHTML = previewSvg(item, cfg);
    breakdown.replaceChildren(...rows.map(row =>
      element("li", `${row.label}：${row.formula} = ${money(row.amount)}`)));
    price.textContent = `单价 ${money(unitPrice)}`;
  };

  const dimsRow = element("div", undefined, "dims-row");
  for (const [key, label] of [["widthCm", "宽 cm"], ["heightCm", "高 cm"], ["depthCm", "深 cm"]]) {
    const [lo, hi] = DIM_LIMITS[key];
    const input = numberInput(`draft-${key}`, cfg[key], lo, hi);
    input.addEventListener("input", () => {
      const value = Number(input.value);
      if (Number.isFinite(value) && value >= lo && value <= hi) {
        cfg[key] = Math.round(value);
        refresh();
      }
    });
    dimsRow.append(labelled(label, input));
  }

  const boardSelect = selectInput("draft-board",
    boards.map(b => [b.id, `${b.name}（${yuan(priceBook.boards[b.id])}/㎡，演示口径可改）`]), cfg.board);
  boardSelect.addEventListener("change", () => { cfg.board = boardSelect.value; refresh(); });

  const finishSelect = selectInput("draft-finish",
    finishes.map(f => [f.id, f.name]), cfg.finish);
  finishSelect.addEventListener("change", () => { cfg.finish = finishSelect.value; refresh(); });

  const structureBox = element("div", undefined, "structure-box");
  const allowed = STRUCTURE_BY_CATEGORY[item.category] || [];
  for (const part of structureParts.filter(p => allowed.includes(p.id))) {
    const input = numberInput(`draft-struct-${part.id}`, cfg.structure[part.id] || 0, 0, 20);
    input.addEventListener("input", () => {
      const value = Number(input.value);
      if (Number.isInteger(value) && value >= 0 && value <= 20) {
        cfg.structure[part.id] = value;
        refresh();
      }
    });
    structureBox.append(labelled(
      `${part.name}（${yuan(priceBook.structure[part.id])}/${part.unit}）`, input));
  }

  const extrasBox = element("div", undefined, "extras-box");
  for (const extra of extras) {
    const label = element("label", undefined, "extra-option");
    const box = document.createElement("input");
    box.setAttribute("type", "checkbox");
    box.value = extra.id;
    box.checked = cfg.extras.includes(extra.id);
    box.addEventListener("change", () => {
      cfg.extras = Array.from(extrasBox.querySelectorAll("input:checked")).map(node => node.value);
      refresh();
    });
    label.append(box, element("span", `${extra.name}（+${money(priceBook.extras[extra.id])}）`));
    extrasBox.append(label);
  }

  panel.append(
    element("h3", `正在配置：${item.name}`),
    preview,
    dimsRow,
    labelled("板材", boardSelect),
    labelled("饰面（不加价）", finishSelect),
    element("p", "内部结构（按件计价，明细逐行列）："),
    structureBox,
    element("p", "附加："),
    extrasBox,
    element("p", "价格明细（可复算）："),
    breakdown,
  );
  draftRefs = { refresh };
  addButton.disabled = false;
  refresh();
}

function renderQuote() {
  const list = document.querySelector("#quote-items");
  const focusedLabel = list.contains(document.activeElement)
    ? document.activeElement.getAttribute("aria-label") : null;
  list.replaceChildren();
  for (const line of quote.values()) {
    const row = element("li");
    const summary = element("div", undefined, "quote-line");
    summary.append(
      element("strong", `${line.name}（${configSummary(line)}）`),
      element("span", `${line.quantity} × ${money(line.unitPrice)} = ${money(line.lineTotal)}`),
    );
    const detail = element("ul", undefined, "breakdown");
    for (const part of line.breakdown) {
      detail.append(element("li",
        `${part.label}：${part.formula} = ${money(part.amount)}${line.quantity > 1 ? ` × ${line.quantity}` : ""}`));
    }
    const controls = element("div", undefined, "quantity-controls");
    const remove = button("移除", `移除 ${line.name}`, () => App.page.removeFromQuote(line.lineId));
    remove.className = "remove";
    controls.append(
      button("−", `减少 ${line.name} 数量`, () => App.page.changeLineQuantity(line.lineId, -1)),
      element("span", String(line.quantity)),
      button("+", `增加 ${line.name} 数量`, () => App.page.changeLineQuantity(line.lineId, 1)),
      remove,
    );
    row.append(summary, detail, controls);
    list.append(row);
  }
  document.querySelector("#empty-quote").hidden = quote.size > 0;
  document.querySelector("#quote-subtotal").textContent = money(quoteSubtotal());
  document.querySelector("#quote-discount").textContent = `-${money(discountCents())}`;
  document.querySelector("#quote-total").textContent = money(quoteTotal());
  document.querySelector("#issue-quote").disabled = quote.size === 0;
  if (focusedLabel) {
    const nextFocus = Array.from(list.querySelectorAll("button"))
      .find((node) => node.getAttribute("aria-label") === focusedLabel);
    (nextFocus || document.querySelector("#customer-name")).focus();
  }
}

function renderPriceEditor() {
  const box = document.querySelector("#price-editor");
  if (!box) return;
  box.replaceChildren();
  const rows = [];
  const addRow = (label, cents, apply) => {
    const input = numberInput("", (cents / 100).toFixed(2), 0, 100000);
    input.setAttribute("step", "0.01");
    rows.push({ input, apply });
    box.append(labelled(label, input));
  };
  for (const board of boards) {
    addRow(`${board.name}（元/㎡）`, priceBook.boards[board.id],
      v => { priceBook.boards[board.id] = v; });
  }
  addRow("电视柜（元/米）", priceBook.tvRatePerMeterCents,
    v => { priceBook.tvRatePerMeterCents = v; });
  for (const part of structureParts) {
    addRow(`${part.name}（元/${part.unit}）`, priceBook.structure[part.id],
      v => { priceBook.structure[part.id] = v; });
  }
  for (const extra of extras) {
    addRow(`${extra.name}（元）`, priceBook.extras[extra.id],
      v => { priceBook.extras[extra.id] = v; });
  }
  const status = element("p", "", "price-editor-status");
  status.id = "price-editor-status";
  const save = button("保存价目表", "保存价目表到本机", () => {
    for (const { input, apply } of rows) {
      const value = Number(input.value);
      if (Number.isFinite(value) && value >= 0) apply(Math.round(value * 100));
    }
    const store = storage();
    if (store) {
      try { store.setItem(PRICEBOOK_KEY, JSON.stringify(priceBook)); } catch { /* ignore */ }
    }
    status.textContent = `已保存 ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}，新配置按新价算；报价单里已有的行保持原价。`;
    renderCatalog();
    if (draftRefs) draftRefs.refresh();
  });
  const reset = button("恢复演示默认价", "恢复演示默认价", () => {
    priceBook = defaultPriceBook();
    const store = storage();
    if (store) {
      try { store.removeItem(PRICEBOOK_KEY); } catch { /* ignore */ }
    }
    renderPriceEditor();
    renderCatalog();
    if (draftRefs) draftRefs.refresh();
    const note = document.querySelector("#price-editor-status");
    if (note) note.textContent = "已恢复演示默认价。";
  });
  box.append(save, reset, status);
}

function renderConfirmation(entry) {
  document.querySelector("#quote-summary").textContent =
    `${entry.customerName}，报价单 ${entry.quoteId} 已出。演示报价，不收款、不下单；已存入本机历史。`;
  const sheet = document.querySelector("#quote-sheet");
  sheet.replaceChildren();
  const meta = element("div", undefined, "sheet-meta");
  meta.append(
    element("p", `报价单号：${entry.quoteId}`),
    element("p", `客户：${entry.customerName}${entry.customerPhone ? ` · ${entry.customerPhone}` : ""}`),
  );
  if (entry.customerAddress) meta.append(element("p", `地址：${entry.customerAddress}`));
  meta.append(element("p", `出单时间：${new Date(entry.issuedAt).toLocaleString("zh-CN", { hour12: false })}`));
  sheet.append(meta);
  for (const line of entry.items) {
    const block = element("div", undefined, "sheet-line");
    block.append(element("p",
      `${line.name}（${configSummary(line)}） ${line.quantity} × ${money(line.unitPrice)} = ${money(line.lineTotal)}`));
    const detail = element("ul", undefined, "breakdown");
    for (const part of line.breakdown || []) {
      detail.append(element("li", `${part.label}：${part.formula} = ${money(part.amount)}`));
    }
    block.append(detail);
    sheet.append(block);
  }
  const totals = element("div", undefined, "sheet-totals");
  totals.append(element("p", `小计：${money(entry.subtotal)}`));
  if (entry.discountCents > 0) {
    const how = [
      entry.discount.percent ? `${entry.discount.percent}%` : "",
      entry.discount.amountCents ? `减 ${money(entry.discount.amountCents)}` : "",
    ].filter(Boolean).join("＋");
    totals.append(element("p", `折扣（${how}）：-${money(entry.discountCents)}`));
  }
  totals.append(element("p", `合计：${money(entry.total)}`));
  if (entry.note) totals.append(element("p", `备注：${entry.note}`));
  totals.append(element("p", "价格按投影面积×板材单价计算，单价为演示口径（价目表可改）；不含运费与安装费。"));
  sheet.append(totals);
  document.querySelector("#quote-lines").replaceChildren(
    ...entry.items.map(line => element("li",
      `${line.quantity} × ${line.name}（${configSummary(line)}） — ${money(line.lineTotal)}`)),
  );
  document.querySelector("#quote-issued-total").textContent = `合计：${money(entry.total)}`;
  document.querySelector("#confirmation").hidden = false;
}

function renderHistory() {
  const list = document.querySelector("#quote-history");
  if (!list) return;
  const history = loadHistory();
  list.replaceChildren();
  if (!history.length) {
    list.append(element("li", "还没有历史报价。出单后存在这台设备的浏览器里，可回看、打印。"));
    return;
  }
  for (const entry of history) {
    const row = element("li", undefined, "history-row");
    row.append(
      element("span",
        `${entry.quoteId} · ${entry.customerName} · ${money(entry.total)} · `
        + `${new Date(entry.issuedAt).toLocaleString("zh-CN", { hour12: false })}`),
      button("查看", `查看报价单 ${entry.quoteId}`, () => {
        renderConfirmation(entry);
        const section = document.querySelector("#confirmation");
        if (typeof section.scrollIntoView === "function") {
          section.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }),
    );
    list.append(row);
  }
}

export class CabinetPage {
  getState() {
    return {
      catalog: catalog.map(item => ({ ...item })),
      finishes: finishes.map(f => ({ ...f })),
      extras: extras.map(e => ({ ...e })),
      boards: boards.map(b => ({ ...b, ratePerSqmCents: priceBook.boards[b.id] })),
      structureParts: structureParts.map(p => ({ ...p, priceCents: priceBook.structure[p.id] })),
      pricing: { ...pricing },
      priceBook: structuredClone(priceBook),
      currency: CURRENCY,
      demo: true,
      draftConfig: draftConfig ? structuredClone(draftConfig) : null,
      quote: Array.from(quote.values()).map(line => structuredClone(line)),
      quoteSubtotal: quoteSubtotal(),
      discount: { ...discount },
      discountCents: discountCents(),
      quoteTotal: quoteTotal(),
      quoteVersion,
      lastQuote: lastQuote ? structuredClone(lastQuote) : null,
      history: loadHistory(),
    };
  }

  catalogIds() {
    return catalog.map(item => item.id);
  }

  configureCabinet(itemId, options = {}) {
    const check = validateConfig(itemId, options);
    if (!check.ok) return check;
    const { rows, unitPrice } = priceBreakdown(check.item, check.cfg);
    draftConfig = { itemId, ...check.cfg, unitPrice, breakdown: rows };
    renderDraft();
    const section = document.querySelector("#configure");
    if (section) {
      if (typeof section.scrollIntoView === "function") {
        section.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      if (section.classList) {
        section.classList.remove("config-flash");
        void section.offsetWidth;
        section.classList.add("config-flash");
      }
    }
    const confirm = document.querySelector("#draft-confirm");
    if (confirm) {
      confirm.textContent = `已确认配置 ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}`;
    }
    return this.getState();
  }

  addToQuote(itemId, quantity, options = {}) {
    const check = validateConfig(itemId, options);
    if (!check.ok) return check;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      return { ok: false, reason: "数量须是 1 到 100 的整数。" };
    }
    const { rows, unitPrice } = priceBreakdown(check.item, check.cfg);
    const key = configKey(itemId, check.cfg);
    const existing = Array.from(quote.values()).find(line => line.key === key);
    if (existing) {
      existing.quantity += quantity;
      existing.lineTotal = existing.unitPrice * existing.quantity;
    } else {
      lineCounter++;
      quote.set(`line-${lineCounter}`, {
        lineId: `line-${lineCounter}`,
        key,
        itemId,
        name: check.item.name,
        category: check.item.category,
        ...check.cfg,
        breakdown: rows,
        quantity,
        unitPrice,
        lineTotal: unitPrice * quantity,
      });
    }
    quoteVersion++;
    renderQuote();
    document.querySelector("#quote-status").textContent =
      `${check.item.name} 已加入报价单。合计 ${money(quoteTotal())}。`;
    return this.getState();
  }

  removeFromQuote(lineId) {
    if (!quote.has(lineId)) return { ok: false, reason: "报价单里没有这一行。" };
    quote.delete(lineId);
    quoteVersion++;
    renderQuote();
    return this.getState();
  }

  changeLineQuantity(lineId, change) {
    const line = quote.get(lineId);
    if (!line) return { ok: false, reason: "报价单里没有这一行。" };
    const quantity = line.quantity + change;
    if (quantity < 0) return { ok: false, reason: "数量不能小于 0。" };
    quoteVersion++;
    if (quantity === 0) quote.delete(lineId);
    else {
      line.quantity = quantity;
      line.lineTotal = line.unitPrice * quantity;
    }
    renderQuote();
    return this.getState();
  }

  setDiscount({ percent = 0, amountCents = 0 } = {}) {
    const pct = Number(percent);
    const amt = Number(amountCents);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return { ok: false, reason: "折扣百分比须在 0–100 之间。" };
    }
    if (!Number.isFinite(amt) || amt < 0) {
      return { ok: false, reason: "减免金额不能为负。" };
    }
    discount = { percent: pct, amountCents: Math.round(amt) };
    quoteVersion++;
    renderQuote();
    return this.getState();
  }

  checkQuote({ customerName, expectedQuoteVersion }) {
    if (quote.size === 0) return { ok: false, reason: "报价单是空的，先加一件柜子。" };
    if (expectedQuoteVersion !== quoteVersion) {
      return { ok: false, reason: "报价单变了，请再看一眼再出报价。" };
    }
    if (typeof customerName !== "string" || !customerName.trim() || customerName.length > 80) {
      return { ok: false, reason: "请留一个名字（80 字以内）。" };
    }
    return {
      ok: true,
      items: Array.from(quote.values()).map(line => ({
        name: line.name,
        config: configSummary(line),
        quantity: line.quantity,
        lineTotal: money(line.lineTotal),
      })),
      total: money(quoteTotal()),
    };
  }

  issueQuote({ customerName, customerPhone = "", customerAddress = "", note = "", expectedQuoteVersion }) {
    const check = this.checkQuote({ customerName, expectedQuoteVersion });
    if (!check.ok) return check;
    for (const [label, value] of [["电话", customerPhone], ["地址", customerAddress], ["备注", note]]) {
      if (typeof value !== "string" || value.length > 200) {
        return { ok: false, reason: `${label}须是 200 字以内的文字。` };
      }
    }
    lastQuote = {
      quoteId: `QUOTE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      status: "issued",
      demo: true,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      note: note.trim(),
      items: Array.from(quote.values()).map(line => structuredClone(line)),
      subtotal: quoteSubtotal(),
      discount: { ...discount },
      discountCents: discountCents(),
      total: quoteTotal(),
      currency: CURRENCY,
      issuedAt: new Date().toISOString(),
    };
    saveHistory(structuredClone(lastQuote));
    renderConfirmation(lastQuote);
    renderHistory();
    quote.clear();
    discount = { percent: 0, amountCents: 0 };
    quoteVersion++;
    renderQuote();
    for (const id of ["#customer-name", "#customer-phone", "#customer-address",
      "#quote-note", "#discount-percent", "#discount-amount"]) {
      const field = document.querySelector(id);
      if (field) field.value = "";
    }
    document.querySelector("#quote-error").textContent = "";
    return structuredClone(lastQuote);
  }
}

export const App = { page: new CabinetPage() };

function issueFromPage() {
  const value = (id) => document.querySelector(id)?.value || "";
  const result = App.page.issueQuote({
    customerName: value("#customer-name"),
    customerPhone: value("#customer-phone"),
    customerAddress: value("#customer-address"),
    note: value("#quote-note"),
    expectedQuoteVersion: quoteVersion,
  });
  if (result.ok === false) {
    document.querySelector("#quote-error").textContent = result.reason;
  }
}

document.querySelector("#draft-add").addEventListener("click", () => {
  if (!draftConfig) return;
  const quantity = Number(document.querySelector("#draft-quantity").value) || 1;
  const { itemId, finish, board, extras: extraIds, widthCm, heightCm, depthCm, structure } = draftConfig;
  const result = App.page.addToQuote(itemId, quantity,
    { finish, board, extras: extraIds, widthCm, heightCm, depthCm, structure });
  if (result.ok === false) {
    document.querySelector("#quote-error").textContent = result.reason;
  }
});
document.querySelector("#issue-quote").addEventListener("click", issueFromPage);
for (const id of ["#discount-percent", "#discount-amount"]) {
  const field = document.querySelector(id);
  if (field) {
    field.addEventListener("input", () => {
      App.page.setDiscount({
        percent: Number(document.querySelector("#discount-percent").value) || 0,
        amountCents: Math.round((Number(document.querySelector("#discount-amount").value) || 0) * 100),
      });
    });
  }
}
const printButton = document.querySelector("#print-quote");
if (printButton) {
  printButton.addEventListener("click", () => {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  });
}

renderCatalog();
renderDraft();
renderQuote();
renderPriceEditor();
renderHistory();
