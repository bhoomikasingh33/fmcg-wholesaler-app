// -----------------------------------------------------------------------
// server.js
// Main Express server for the FMCG Wholesaler Manager app.
//
// Run locally with:
//   npm install
//   npm start
// Then open http://localhost:4000 in your browser.
// -----------------------------------------------------------------------

const express = require("express");
const session = require("express-session");
const cors = require("cors");
const path = require("path");

const config = require("./config");
const db = require("./db");

const app = express();

app.use(cors());
app.use(express.json());
app.use(
  session({
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 12 } // 12 hours
  })
);

// -------------------------------------------------------------------
// Auth helpers
// -------------------------------------------------------------------
function requireLogin(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: "Not logged in" });
}

app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  const user = config.USERS.find(
    (u) => u.username === username && u.password === password
  );
  if (!user) {
    return res.status(401).json({ error: "Invalid username or password" });
  }
  req.session.user = { username: user.username, role: user.role };
  res.json({ ok: true, user: req.session.user });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/me", (req, res) => {
  if (req.session && req.session.user) {
    return res.json({ user: req.session.user, business: config.BUSINESS });
  }
  res.status(401).json({ error: "Not logged in" });
});

// Everything below this line requires login
app.use("/api", requireLogin);

// -------------------------------------------------------------------
// INVENTORY: Products / SKUs / Flavors
// -------------------------------------------------------------------

app.get("/api/products", (req, res) => {
  res.json(db.getProducts());
});

app.post("/api/products", (req, res) => {
  const { name, flavor, sku, category, unit, costPrice, sellPrice, stock, reorderLevel } = req.body || {};
  if (!name || !sku) {
    return res.status(400).json({ error: "Product name and SKU are required" });
  }
  const products = db.getProducts();
  if (products.some((p) => p.sku.toLowerCase() === sku.toLowerCase())) {
    return res.status(400).json({ error: "A product with this SKU already exists" });
  }
  const newProduct = {
    id: db.nextId("product", "P"),
    sku,
    name,
    flavor: flavor || "Standard",
    category: category || "General",
    unit: unit || "Unit",
    costPrice: Number(costPrice) || 0,
    sellPrice: Number(sellPrice) || 0,
    stock: Number(stock) || 0,
    reorderLevel: Number(reorderLevel) || config.LOW_STOCK_THRESHOLD
  };
  products.push(newProduct);
  db.saveProducts(products);
  res.json(newProduct);
});

app.put("/api/products/:id", (req, res) => {
  const products = db.getProducts();
  const idx = products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Product not found" });

  const allowed = ["name", "flavor", "sku", "category", "unit", "costPrice", "sellPrice", "stock", "reorderLevel"];
  allowed.forEach((field) => {
    if (req.body[field] !== undefined) {
      const isNumeric = ["costPrice", "sellPrice", "stock", "reorderLevel"].includes(field);
      products[idx][field] = isNumeric ? Number(req.body[field]) : req.body[field];
    }
  });

  db.saveProducts(products);
  res.json(products[idx]);
});

app.delete("/api/products/:id", (req, res) => {
  let products = db.getProducts();
  const exists = products.some((p) => p.id === req.params.id);
  if (!exists) return res.status(404).json({ error: "Product not found" });
  products = products.filter((p) => p.id !== req.params.id);
  db.saveProducts(products);
  res.json({ ok: true });
});

// Manual stock adjustment (e.g. new stock received, damage, correction)
app.post("/api/products/:id/adjust-stock", (req, res) => {
  const { change, reason } = req.body || {};
  if (change === undefined || isNaN(Number(change))) {
    return res.status(400).json({ error: "A numeric 'change' value is required" });
  }
  const products = db.getProducts();
  const product = products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });

  product.stock = Number(product.stock) + Number(change);
  if (product.stock < 0) product.stock = 0;
  db.saveProducts(products);
  res.json({ ok: true, product, reason: reason || "" });
});

// -------------------------------------------------------------------
// BILLING: create sales / view past bills
// -------------------------------------------------------------------

// items: [{ productId, quantity }]
app.post("/api/sales", (req, res) => {
  const { customerName, customerPhone, items, discountPercent, taxPercent, paymentMode } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "At least one item is required to create a bill" });
  }

  const products = db.getProducts();
  const billItems = [];
  let subTotal = 0;

  // Validate stock availability first (so a bill never partially fails)
  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    if (!product) {
      return res.status(400).json({ error: `Product not found: ${item.productId}` });
    }
    const qty = Number(item.quantity);
    if (!qty || qty <= 0) {
      return res.status(400).json({ error: `Invalid quantity for ${product.name}` });
    }
    if (product.stock < qty) {
      return res.status(400).json({
        error: `Not enough stock for ${product.name} (${product.flavor}). Available: ${product.stock}, requested: ${qty}`
      });
    }
  }

  // All good -> deduct stock instantly and build the bill
  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    const qty = Number(item.quantity);
    const lineTotal = qty * product.sellPrice;

    product.stock -= qty; // automated inventory reconciliation

    billItems.push({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      flavor: product.flavor,
      unit: product.unit,
      quantity: qty,
      unitPrice: product.sellPrice,
      lineTotal
    });

    subTotal += lineTotal;
  }

  db.saveProducts(products);

  const discPct = Number(discountPercent) || 0;
  const taxPct = taxPercent !== undefined ? Number(taxPercent) : config.DEFAULT_TAX_PERCENT;

  const discountAmount = Math.round((subTotal * discPct) / 100 * 100) / 100;
  const taxableAmount = subTotal - discountAmount;
  const taxAmount = Math.round((taxableAmount * taxPct) / 100 * 100) / 100;
  const grandTotal = Math.round((taxableAmount + taxAmount) * 100) / 100;

  const sale = {
    id: db.nextId("sale", "INV-"),
    date: new Date().toISOString(),
    customerName: customerName || "Walk-in Customer",
    customerPhone: customerPhone || "",
    items: billItems,
    subTotal,
    discountPercent: discPct,
    discountAmount,
    taxPercent: taxPct,
    taxAmount,
    grandTotal,
    paymentMode: paymentMode || "Cash",
    cashier: (req.session.user && req.session.user.username) || "unknown"
  };

  const sales = db.getSales();
  sales.push(sale);
  db.saveSales(sales);

  res.json(sale);
});

app.get("/api/sales", (req, res) => {
  const { from, to } = req.query;
  let sales = db.getSales();
  if (from) sales = sales.filter((s) => s.date >= from);
  if (to) sales = sales.filter((s) => s.date <= to + "T23:59:59.999Z");
  sales.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(sales);
});

app.get("/api/sales/:id", (req, res) => {
  const sale = db.getSales().find((s) => s.id === req.params.id);
  if (!sale) return res.status(404).json({ error: "Bill not found" });
  res.json(sale);
});

// -------------------------------------------------------------------
// ANALYTICS
// -------------------------------------------------------------------

function dayKey(iso) {
  return iso.slice(0, 10); // YYYY-MM-DD
}
function monthKey(iso) {
  return iso.slice(0, 7); // YYYY-MM
}

app.get("/api/analytics/summary", (req, res) => {
  const sales = db.getSales();
  const products = db.getProducts();

  const today = new Date().toISOString().slice(0, 10);
  const thisMonth = new Date().toISOString().slice(0, 7);

  const todaySales = sales.filter((s) => dayKey(s.date) === today);
  const monthSales = sales.filter((s) => monthKey(s.date) === thisMonth);

  const sum = (arr) => arr.reduce((t, s) => t + s.grandTotal, 0);

  // Daily totals for last 14 days (for charting)
  const dailyMap = {};
  sales.forEach((s) => {
    const k = dayKey(s.date);
    dailyMap[k] = (dailyMap[k] || 0) + s.grandTotal;
  });
  const dailyTrend = Object.keys(dailyMap)
    .sort()
    .slice(-14)
    .map((k) => ({ date: k, total: Math.round(dailyMap[k] * 100) / 100 }));

  // Monthly totals (for charting)
  const monthlyMap = {};
  sales.forEach((s) => {
    const k = monthKey(s.date);
    monthlyMap[k] = (monthlyMap[k] || 0) + s.grandTotal;
  });
  const monthlyTrend = Object.keys(monthlyMap)
    .sort()
    .slice(-12)
    .map((k) => ({ month: k, total: Math.round(monthlyMap[k] * 100) / 100 }));

  // Top selling products (by quantity), all-time
  const productQty = {};
  sales.forEach((s) =>
    s.items.forEach((it) => {
      const key = `${it.name} (${it.flavor})`;
      productQty[key] = (productQty[key] || 0) + it.quantity;
    })
  );
  const topProducts = Object.entries(productQty)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, qty]) => ({ name, qty }));

  const lowStock = products
    .filter((p) => p.stock <= p.reorderLevel)
    .sort((a, b) => a.stock - b.stock);

  res.json({
    todayTotal: Math.round(sum(todaySales) * 100) / 100,
    todayBillCount: todaySales.length,
    monthTotal: Math.round(sum(monthSales) * 100) / 100,
    monthBillCount: monthSales.length,
    dailyTrend,
    monthlyTrend,
    topProducts,
    lowStock,
    totalProducts: products.length,
    totalStockUnits: products.reduce((t, p) => t + p.stock, 0)
  });
});

// -------------------------------------------------------------------
// STAFF MANAGEMENT
// -------------------------------------------------------------------

app.get("/api/staff", (req, res) => {
  res.json(db.getStaff());
});

app.post("/api/staff", (req, res) => {
  const { name, role, phone, dailyWage } = req.body || {};
  if (!name) return res.status(400).json({ error: "Staff name is required" });
  const staff = db.getStaff();
  const newStaff = {
    id: db.nextId("staff", "S"),
    name,
    role: role || "Staff",
    phone: phone || "",
    dailyWage: Number(dailyWage) || 0
  };
  staff.push(newStaff);
  db.saveStaff(staff);
  res.json(newStaff);
});

app.put("/api/staff/:id", (req, res) => {
  const staff = db.getStaff();
  const idx = staff.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Staff member not found" });
  ["name", "role", "phone", "dailyWage"].forEach((field) => {
    if (req.body[field] !== undefined) {
      staff[idx][field] = field === "dailyWage" ? Number(req.body[field]) : req.body[field];
    }
  });
  db.saveStaff(staff);
  res.json(staff[idx]);
});

app.delete("/api/staff/:id", (req, res) => {
  let staff = db.getStaff();
  const exists = staff.some((s) => s.id === req.params.id);
  if (!exists) return res.status(404).json({ error: "Staff member not found" });
  staff = staff.filter((s) => s.id !== req.params.id);
  db.saveStaff(staff);
  res.json({ ok: true });
});

// -------------------------------------------------------------------
// ATTENDANCE
// -------------------------------------------------------------------

// Mark / update attendance for a staff member on a given date
// body: { staffId, date (YYYY-MM-DD), status ('Present'|'Absent'|'Half Day'), checkIn, checkOut }
app.post("/api/attendance", (req, res) => {
  const { staffId, date, status, checkIn, checkOut } = req.body || {};
  if (!staffId || !date || !status) {
    return res.status(400).json({ error: "staffId, date and status are required" });
  }

  const attendance = db.getAttendance();
  let record = attendance.find((a) => a.staffId === staffId && a.date === date);

  let hoursWorked = 0;
  if (checkIn && checkOut) {
    const [inH, inM] = checkIn.split(":").map(Number);
    const [outH, outM] = checkOut.split(":").map(Number);
    const mins = (outH * 60 + outM) - (inH * 60 + inM);
    hoursWorked = mins > 0 ? Math.round((mins / 60) * 100) / 100 : 0;
  }

  if (record) {
    record.status = status;
    record.checkIn = checkIn || "";
    record.checkOut = checkOut || "";
    record.hoursWorked = hoursWorked;
  } else {
    record = {
      id: db.nextId("staff", "A") + "-" + date, // unique enough for our purposes
      staffId,
      date,
      status,
      checkIn: checkIn || "",
      checkOut: checkOut || "",
      hoursWorked
    };
    attendance.push(record);
  }

  db.saveAttendance(attendance);
  res.json(record);
});

app.get("/api/attendance", (req, res) => {
  const { date, staffId, from, to } = req.query;
  let attendance = db.getAttendance();
  if (date) attendance = attendance.filter((a) => a.date === date);
  if (staffId) attendance = attendance.filter((a) => a.staffId === staffId);
  if (from) attendance = attendance.filter((a) => a.date >= from);
  if (to) attendance = attendance.filter((a) => a.date <= to);
  res.json(attendance);
});

// Correlate staff attendance with daily sales output
app.get("/api/analytics/staff-performance", (req, res) => {
  const { from, to } = req.query;
  const attendance = db.getAttendance();
  const sales = db.getSales();

  let filteredAttendance = attendance;
  if (from) filteredAttendance = filteredAttendance.filter((a) => a.date >= from);
  if (to) filteredAttendance = filteredAttendance.filter((a) => a.date <= to);

  // Group by date: present staff count, total hours, sales total for that day
  const byDate = {};
  filteredAttendance.forEach((a) => {
    if (!byDate[a.date]) byDate[a.date] = { date: a.date, presentCount: 0, totalHours: 0 };
    if (a.status === "Present" || a.status === "Half Day") byDate[a.date].presentCount += 1;
    byDate[a.date].totalHours += a.hoursWorked || 0;
  });

  Object.keys(byDate).forEach((date) => {
    const daySales = sales.filter((s) => dayKey(s.date) === date);
    byDate[date].salesTotal = Math.round(daySales.reduce((t, s) => t + s.grandTotal, 0) * 100) / 100;
    byDate[date].billCount = daySales.length;
  });

  const rows = Object.values(byDate).sort((a, b) => (a.date < b.date ? 1 : -1));
  res.json(rows);
});

// -------------------------------------------------------------------
// Serve frontend
// -------------------------------------------------------------------
app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(config.PORT, () => {
  console.log(`\n  FMCG Wholesaler Manager running!`);
  console.log(`  Open: http://localhost:${config.PORT}\n`);
  console.log(`  Login with:`);
  config.USERS.forEach((u) => console.log(`    - ${u.username} / ${u.password} (${u.role})`));
  console.log("");
});
