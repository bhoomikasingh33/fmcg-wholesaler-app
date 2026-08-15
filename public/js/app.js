// -----------------------------------------------------------------------
// app.js — Frontend logic for FMCG Wholesaler Manager
// Plain JavaScript, no build step required.
// -----------------------------------------------------------------------

const API = "/api";

let state = {
  user: null,
  business: null,
  products: [],
  staff: [],
  currentBill: [], // [{product, quantity}]
  charts: {}
};

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
function money(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function showToast(msg, type = "") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = "toast " + type;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 2600);
}

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Something went wrong");
  }
  return data;
}

function openModal(id) { document.getElementById(id).classList.remove("hidden"); }
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});

// ---------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------
async function checkSession() {
  try {
    const data = await api("/me");
    state.user = data.user;
    state.business = data.business;
    showApp();
  } catch (e) {
    showLogin();
  }
}

function showLogin() {
  document.getElementById("loginScreen").classList.remove("hidden");
  document.getElementById("app").classList.add("hidden");
}

async function showApp() {
  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("userBadge").textContent = `👤 ${state.user.username} (${state.user.role})`;
  await loadCoreData();
  switchView("dashboard");
}

document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const errEl = document.getElementById("loginError");
  errEl.textContent = "";
  try {
    const data = await api("/login", { method: "POST", body: JSON.stringify({ username, password }) });
    state.user = data.user;
    await api("/me").then((m) => (state.business = m.business));
    await showApp();
  } catch (err) {
    errEl.textContent = err.message;
  }
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  await api("/logout", { method: "POST" });
  location.reload();
});

// ---------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

function switchView(view) {
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  document.getElementById("view-" + view).classList.remove("hidden");

  if (view === "dashboard") loadDashboard();
  if (view === "inventory") renderInventoryTable();
  if (view === "billing") renderBillProductResults();
  if (view === "bills") loadBills();
  if (view === "analytics") loadAnalytics();
  if (view === "staff") renderStaffTable();
  if (view === "attendance") loadAttendanceView();
}

async function loadCoreData() {
  state.products = await api("/products");
  state.staff = await api("/staff");
}

// =======================================================================
// DASHBOARD
// =======================================================================
async function loadDashboard() {
  const summary = await api("/analytics/summary");

  document.getElementById("statTodayTotal").textContent = money(summary.todayTotal);
  document.getElementById("statTodayBills").textContent = `${summary.todayBillCount} bills`;
  document.getElementById("statMonthTotal").textContent = money(summary.monthTotal);
  document.getElementById("statMonthBills").textContent = `${summary.monthBillCount} bills`;
  document.getElementById("statTotalProducts").textContent = summary.totalProducts;
  document.getElementById("statTotalUnits").textContent = `${summary.totalStockUnits} units in stock`;
  document.getElementById("statLowStock").textContent = summary.lowStock.length;

  const lowStockList = document.getElementById("lowStockList");
  lowStockList.innerHTML = summary.lowStock.length
    ? summary.lowStock
        .map(
          (p) => `
      <div class="simple-row">
        <div>
          <div class="name">${p.name} — ${p.flavor}</div>
          <div class="sub">SKU: ${p.sku}</div>
        </div>
        <span class="badge badge-red">${p.stock} left</span>
      </div>`
        )
        .join("")
    : `<div class="empty-note">All products are sufficiently stocked 👍</div>`;

  const topList = document.getElementById("topProductsList");
  topList.innerHTML = summary.topProducts.length
    ? summary.topProducts
        .map(
          (p) => `
      <div class="simple-row">
        <div class="name">${p.name}</div>
        <span class="badge badge-blue">${p.qty} sold</span>
      </div>`
        )
        .join("")
    : `<div class="empty-note">No sales recorded yet.</div>`;

  drawLineChart("dashDailyChart", summary.dailyTrend.map((d) => d.date.slice(5)), summary.dailyTrend.map((d) => d.total), "Sales (₹)");
}

// =======================================================================
// INVENTORY
// =======================================================================
function renderInventoryTable(filter = "") {
  const tbody = document.getElementById("inventoryTableBody");
  const q = filter.toLowerCase();
  const rows = state.products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.flavor.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
  );

  tbody.innerHTML = rows.length
    ? rows
        .map((p) => {
          const low = p.stock <= p.reorderLevel;
          return `
        <tr>
          <td>${p.sku}</td>
          <td>${p.name}</td>
          <td>${p.flavor}</td>
          <td>${p.category}</td>
          <td>${p.unit}</td>
          <td>${money(p.costPrice)}</td>
          <td>${money(p.sellPrice)}</td>
          <td>${low ? `<span class="badge badge-red">${p.stock}</span>` : `<span class="badge badge-green">${p.stock}</span>`}</td>
          <td>
            <button class="btn btn-outline btn-small" onclick="editProduct('${p.id}')">Edit</button>
            <button class="btn btn-outline btn-small" onclick="adjustStockPrompt('${p.id}')">+/- Stock</button>
            <button class="btn btn-danger btn-small" onclick="deleteProduct('${p.id}')">Delete</button>
          </td>
        </tr>`;
        })
        .join("")
    : `<tr><td colspan="9" class="empty-note">No products found.</td></tr>`;
}

document.getElementById("invSearch").addEventListener("input", (e) => renderInventoryTable(e.target.value));

document.getElementById("openAddProductBtn").addEventListener("click", () => {
  document.getElementById("productForm").reset();
  document.getElementById("pId").value = "";
  document.getElementById("productModalTitle").textContent = "Add Product";
  document.getElementById("productFormError").textContent = "";
  openModal("productModal");
});

window.editProduct = (id) => {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  document.getElementById("productModalTitle").textContent = "Edit Product";
  document.getElementById("pId").value = p.id;
  document.getElementById("pName").value = p.name;
  document.getElementById("pFlavor").value = p.flavor;
  document.getElementById("pSku").value = p.sku;
  document.getElementById("pCategory").value = p.category;
  document.getElementById("pUnit").value = p.unit;
  document.getElementById("pStock").value = p.stock;
  document.getElementById("pCost").value = p.costPrice;
  document.getElementById("pSell").value = p.sellPrice;
  document.getElementById("pReorder").value = p.reorderLevel;
  document.getElementById("productFormError").textContent = "";
  openModal("productModal");
};

document.getElementById("productForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("pId").value;
  const payload = {
    name: document.getElementById("pName").value.trim(),
    flavor: document.getElementById("pFlavor").value.trim() || "Standard",
    sku: document.getElementById("pSku").value.trim(),
    category: document.getElementById("pCategory").value.trim() || "General",
    unit: document.getElementById("pUnit").value.trim() || "Unit",
    stock: document.getElementById("pStock").value,
    costPrice: document.getElementById("pCost").value,
    sellPrice: document.getElementById("pSell").value,
    reorderLevel: document.getElementById("pReorder").value
  };
  const errEl = document.getElementById("productFormError");
  try {
    if (id) {
      await api(`/products/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Product updated", "success");
    } else {
      await api("/products", { method: "POST", body: JSON.stringify(payload) });
      showToast("Product added", "success");
    }
    state.products = await api("/products");
    renderInventoryTable(document.getElementById("invSearch").value);
    closeModal("productModal");
  } catch (err) {
    errEl.textContent = err.message;
  }
});

window.deleteProduct = async (id) => {
  if (!confirm("Delete this product? This cannot be undone.")) return;
  try {
    await api(`/products/${id}`, { method: "DELETE" });
    state.products = await api("/products");
    renderInventoryTable(document.getElementById("invSearch").value);
    showToast("Product deleted", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
};

window.adjustStockPrompt = async (id) => {
  const p = state.products.find((x) => x.id === id);
  const input = prompt(`Adjust stock for "${p.name} (${p.flavor})".\nCurrent stock: ${p.stock}\nEnter change (e.g. 50 to add, -5 to remove):`);
  if (input === null || input.trim() === "") return;
  const change = Number(input);
  if (isNaN(change)) return showToast("Please enter a valid number", "error");
  try {
    await api(`/products/${id}/adjust-stock`, { method: "POST", body: JSON.stringify({ change, reason: "Manual adjustment" }) });
    state.products = await api("/products");
    renderInventoryTable(document.getElementById("invSearch").value);
    showToast("Stock updated", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
};

// =======================================================================
// BILLING
// =======================================================================
function renderBillProductResults(filter = "") {
  const container = document.getElementById("billProductResults");
  const q = filter.toLowerCase();
  const rows = state.products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.flavor.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
  );

  container.innerHTML = rows.length
    ? rows
        .map(
          (p) => `
      <div class="pick-row">
        <div class="info">
          <div class="name">${p.name} — ${p.flavor}</div>
          <div class="meta">SKU: ${p.sku} • Stock: ${p.stock} ${p.unit}</div>
        </div>
        <div style="display:flex; align-items:center;">
          <span class="price">${money(p.sellPrice)}</span>
          <button class="btn btn-primary btn-small" onclick="addToBill('${p.id}')" ${p.stock <= 0 ? "disabled" : ""}>
            ${p.stock <= 0 ? "Out of stock" : "Add"}
          </button>
        </div>
      </div>`
        )
        .join("")
    : `<div class="empty-note">No matching products.</div>`;
}

document.getElementById("billSearch").addEventListener("input", (e) => renderBillProductResults(e.target.value));

window.addToBill = (productId) => {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  const existing = state.currentBill.find((it) => it.product.id === productId);
  const currentQty = existing ? existing.quantity : 0;
  if (currentQty + 1 > product.stock) {
    return showToast("Not enough stock available", "error");
  }
  if (existing) existing.quantity += 1;
  else state.currentBill.push({ product, quantity: 1 });
  renderBillItems();
};

function changeBillQty(productId, delta) {
  const item = state.currentBill.find((it) => it.product.id === productId);
  if (!item) return;
  const newQty = item.quantity + delta;
  if (newQty <= 0) {
    state.currentBill = state.currentBill.filter((it) => it.product.id !== productId);
  } else if (newQty > item.product.stock) {
    showToast("Not enough stock available", "error");
    return;
  } else {
    item.quantity = newQty;
  }
  renderBillItems();
}
window.changeBillQty = changeBillQty;

window.removeBillItem = (productId) => {
  state.currentBill = state.currentBill.filter((it) => it.product.id !== productId);
  renderBillItems();
};

function renderBillItems() {
  const container = document.getElementById("billItems");
  const emptyMsg = document.getElementById("billEmptyMsg");

  emptyMsg.classList.toggle("hidden", state.currentBill.length > 0);

  container.innerHTML = state.currentBill
    .map(
      (it) => `
    <div class="bill-item-row">
      <div>
        <div class="name">${it.product.name} — ${it.product.flavor}</div>
        <div class="meta">${money(it.product.sellPrice)} × ${it.quantity} = ${money(it.product.sellPrice * it.quantity)}</div>
      </div>
      <div class="qty-controls">
        <button class="qty-btn" onclick="changeBillQty('${it.product.id}', -1)">−</button>
        <span>${it.quantity}</span>
        <button class="qty-btn" onclick="changeBillQty('${it.product.id}', 1)">+</button>
        <button class="remove-btn" onclick="removeBillItem('${it.product.id}')">✕</button>
      </div>
    </div>`
    )
    .join("");

  updateBillTotals();
}

function updateBillTotals() {
  const subTotal = state.currentBill.reduce((t, it) => t + it.product.sellPrice * it.quantity, 0);
  const discountPct = Number(document.getElementById("billDiscount").value) || 0;
  const taxPct = Number(document.getElementById("billTax").value) || 0;

  const discountAmount = (subTotal * discountPct) / 100;
  const taxable = subTotal - discountAmount;
  const taxAmount = (taxable * taxPct) / 100;
  const grand = taxable + taxAmount;

  document.getElementById("sumSubtotal").textContent = money(subTotal);
  document.getElementById("sumDiscount").textContent = "-" + money(discountAmount);
  document.getElementById("sumTax").textContent = money(taxAmount);
  document.getElementById("sumGrand").textContent = money(grand);
}

["billDiscount", "billTax"].forEach((id) => document.getElementById(id).addEventListener("input", updateBillTotals));

document.getElementById("saveBillBtn").addEventListener("click", async () => {
  const errEl = document.getElementById("billError");
  errEl.textContent = "";

  if (state.currentBill.length === 0) {
    errEl.textContent = "Add at least one product to the bill.";
    return;
  }

  const payload = {
    customerName: document.getElementById("custName").value.trim(),
    customerPhone: document.getElementById("custPhone").value.trim(),
    discountPercent: document.getElementById("billDiscount").value,
    taxPercent: document.getElementById("billTax").value,
    paymentMode: document.getElementById("billPayment").value,
    items: state.currentBill.map((it) => ({ productId: it.product.id, quantity: it.quantity }))
  };

  try {
    const sale = await api("/sales", { method: "POST", body: JSON.stringify(payload) });
    showToast("Bill generated successfully", "success");
    state.currentBill = [];
    document.getElementById("custName").value = "";
    document.getElementById("custPhone").value = "";
    document.getElementById("billDiscount").value = 0;
    document.getElementById("billTax").value = 0;
    renderBillItems();
    state.products = await api("/products"); // refresh stock levels
    renderBillProductResults(document.getElementById("billSearch").value);
    showReceipt(sale);
  } catch (err) {
    errEl.textContent = err.message;
  }
});

function showReceipt(sale) {
  const biz = state.business || {};
  const content = document.getElementById("receiptContent");
  content.innerHTML = `
    <h2>${biz.name || "FMCG Wholesaler"}</h2>
    <p class="center">${biz.address || ""}</p>
    <p class="center">${biz.phone || ""}</p>
    <hr/>
    <p><b>Invoice:</b> ${sale.id}<br/>
    <b>Date:</b> ${new Date(sale.date).toLocaleString()}<br/>
    <b>Customer:</b> ${sale.customerName}${sale.customerPhone ? " (" + sale.customerPhone + ")" : ""}</p>
    <table>
      <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
      <tbody>
        ${sale.items
          .map(
            (it) => `<tr><td>${it.name} (${it.flavor})</td><td>${it.quantity}</td><td>${money(it.unitPrice)}</td><td>${money(it.lineTotal)}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
    <div class="totals-row"><span>Subtotal</span><span>${money(sale.subTotal)}</span></div>
    <div class="totals-row"><span>Discount (${sale.discountPercent}%)</span><span>-${money(sale.discountAmount)}</span></div>
    <div class="totals-row"><span>Tax (${sale.taxPercent}%)</span><span>${money(sale.taxAmount)}</span></div>
    <div class="totals-row grand"><span>Grand Total</span><span>${money(sale.grandTotal)}</span></div>
    <p class="center small" style="margin-top:14px;">Payment: ${sale.paymentMode} • Served by: ${sale.cashier}</p>
    <p class="center small">Thank you for your business!</p>
  `;
  openModal("receiptModal");
}

// =======================================================================
// BILL HISTORY
// =======================================================================
async function loadBills() {
  const from = document.getElementById("billsFrom").value;
  const to = document.getElementById("billsTo").value;
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);

  const sales = await api("/sales?" + qs.toString());
  const tbody = document.getElementById("billsTableBody");

  tbody.innerHTML = sales.length
    ? sales
        .map(
          (s) => `
      <tr>
        <td>${s.id}</td>
        <td>${new Date(s.date).toLocaleString()}</td>
        <td>${s.customerName}</td>
        <td>${s.items.length} item(s)</td>
        <td>${money(s.grandTotal)}</td>
        <td><span class="badge badge-blue">${s.paymentMode}</span></td>
        <td><button class="btn btn-outline btn-small" onclick='viewBill("${s.id}")'>View</button></td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="7" class="empty-note">No bills found for this range.</td></tr>`;
}

window.viewBill = async (id) => {
  const sale = await api(`/sales/${id}`);
  showReceipt(sale);
};

document.getElementById("billsFilterBtn").addEventListener("click", loadBills);

// =======================================================================
// ANALYTICS
// =======================================================================
async function loadAnalytics() {
  const summary = await api("/analytics/summary");

  drawLineChart(
    "analyticsDailyChart",
    summary.dailyTrend.map((d) => d.date.slice(5)),
    summary.dailyTrend.map((d) => d.total),
    "Sales (₹)"
  );

  drawBarChart(
    "analyticsMonthlyChart",
    summary.monthlyTrend.map((d) => d.month),
    summary.monthlyTrend.map((d) => d.total),
    "Sales (₹)"
  );

  drawBarChart(
    "analyticsTopProductsChart",
    summary.topProducts.map((p) => p.name),
    summary.topProducts.map((p) => p.qty),
    "Units Sold",
    true
  );
}

function chartColors() {
  return { line: "#2585ca", fill: "rgba(59,158,229,0.15)", bar: "#3b9ee5" };
}

function drawLineChart(canvasId, labels, data, label) {
  const ctx = document.getElementById(canvasId).getContext("2d");
  if (state.charts[canvasId]) state.charts[canvasId].destroy();
  const c = chartColors();
  state.charts[canvasId] = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [{ label, data, borderColor: c.line, backgroundColor: c.fill, fill: true, tension: 0.3, pointRadius: 3 }]
    },
    options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
  });
}

function drawBarChart(canvasId, labels, data, label, horizontal = false) {
  const ctx = document.getElementById(canvasId).getContext("2d");
  if (state.charts[canvasId]) state.charts[canvasId].destroy();
  const c = chartColors();
  state.charts[canvasId] = new Chart(ctx, {
    type: "bar",
    data: { labels, datasets: [{ label, data, backgroundColor: c.bar, borderRadius: 6 }] },
    options: {
      indexAxis: horizontal ? "y" : "x",
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

// =======================================================================
// STAFF
// =======================================================================
function renderStaffTable() {
  const tbody = document.getElementById("staffTableBody");
  tbody.innerHTML = state.staff.length
    ? state.staff
        .map(
          (s) => `
      <tr>
        <td>${s.id}</td>
        <td>${s.name}</td>
        <td>${s.role}</td>
        <td>${s.phone}</td>
        <td>${money(s.dailyWage)}</td>
        <td>
          <button class="btn btn-outline btn-small" onclick="editStaff('${s.id}')">Edit</button>
          <button class="btn btn-danger btn-small" onclick="deleteStaff('${s.id}')">Delete</button>
        </td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="6" class="empty-note">No staff members added yet.</td></tr>`;
}

document.getElementById("openAddStaffBtn").addEventListener("click", () => {
  document.getElementById("staffForm").reset();
  document.getElementById("sId").value = "";
  document.getElementById("staffModalTitle").textContent = "Add Staff Member";
  openModal("staffModal");
});

window.editStaff = (id) => {
  const s = state.staff.find((x) => x.id === id);
  if (!s) return;
  document.getElementById("staffModalTitle").textContent = "Edit Staff Member";
  document.getElementById("sId").value = s.id;
  document.getElementById("sName").value = s.name;
  document.getElementById("sRole").value = s.role;
  document.getElementById("sPhone").value = s.phone;
  document.getElementById("sWage").value = s.dailyWage;
  openModal("staffModal");
};

document.getElementById("staffForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("sId").value;
  const payload = {
    name: document.getElementById("sName").value.trim(),
    role: document.getElementById("sRole").value.trim() || "Staff",
    phone: document.getElementById("sPhone").value.trim(),
    dailyWage: document.getElementById("sWage").value
  };
  try {
    if (id) {
      await api(`/staff/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      showToast("Staff member updated", "success");
    } else {
      await api("/staff", { method: "POST", body: JSON.stringify(payload) });
      showToast("Staff member added", "success");
    }
    state.staff = await api("/staff");
    renderStaffTable();
    closeModal("staffModal");
  } catch (err) {
    showToast(err.message, "error");
  }
});

window.deleteStaff = async (id) => {
  if (!confirm("Remove this staff member?")) return;
  try {
    await api(`/staff/${id}`, { method: "DELETE" });
    state.staff = await api("/staff");
    renderStaffTable();
    showToast("Staff member removed", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
};

// =======================================================================
// ATTENDANCE
// =======================================================================
async function loadAttendanceView() {
  const dateInput = document.getElementById("attDate");
  if (!dateInput.value) dateInput.value = todayStr();
  await renderAttendanceTable();
  await renderPerformanceTable();
}

document.getElementById("attDate").addEventListener("change", renderAttendanceTable);

async function renderAttendanceTable() {
  const date = document.getElementById("attDate").value || todayStr();
  const records = await api(`/attendance?date=${date}`);
  const tbody = document.getElementById("attendanceTableBody");

  tbody.innerHTML = state.staff.length
    ? state.staff
        .map((s) => {
          const rec = records.find((r) => r.staffId === s.id) || { status: "Present", checkIn: "09:00", checkOut: "18:00", hoursWorked: 9 };
          return `
        <tr data-staff="${s.id}">
          <td>${s.name} <span class="small muted">(${s.role})</span></td>
          <td>
            <select class="att-status">
              <option ${rec.status === "Present" ? "selected" : ""}>Present</option>
              <option ${rec.status === "Absent" ? "selected" : ""}>Absent</option>
              <option ${rec.status === "Half Day" ? "selected" : ""}>Half Day</option>
            </select>
          </td>
          <td><input type="time" class="att-checkin" value="${rec.checkIn || ""}" /></td>
          <td><input type="time" class="att-checkout" value="${rec.checkOut || ""}" /></td>
          <td class="att-hours">${rec.hoursWorked || 0} hrs</td>
          <td><button class="btn btn-primary btn-small" onclick="saveAttendance('${s.id}')">Save</button></td>
        </tr>`;
        })
        .join("")
    : `<tr><td colspan="6" class="empty-note">Add staff members first.</td></tr>`;
}

window.saveAttendance = async (staffId) => {
  const date = document.getElementById("attDate").value || todayStr();
  const row = document.querySelector(`tr[data-staff="${staffId}"]`);
  const status = row.querySelector(".att-status").value;
  const checkIn = row.querySelector(".att-checkin").value;
  const checkOut = row.querySelector(".att-checkout").value;

  try {
    const rec = await api("/attendance", { method: "POST", body: JSON.stringify({ staffId, date, status, checkIn, checkOut }) });
    row.querySelector(".att-hours").textContent = `${rec.hoursWorked || 0} hrs`;
    showToast("Attendance saved", "success");
    renderPerformanceTable();
  } catch (err) {
    showToast(err.message, "error");
  }
};

async function renderPerformanceTable() {
  const rows = await api("/analytics/staff-performance");
  const tbody = document.getElementById("perfTableBody");
  tbody.innerHTML = rows.length
    ? rows
        .map(
          (r) => `
      <tr>
        <td>${r.date}</td>
        <td>${r.presentCount}</td>
        <td>${r.totalHours.toFixed(1)} hrs</td>
        <td>${r.billCount}</td>
        <td>${money(r.salesTotal)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="5" class="empty-note">No attendance recorded yet.</td></tr>`;
}

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------
checkSession();
