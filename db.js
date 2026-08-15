// -----------------------------------------------------------------------
// db.js
// Very small file-based JSON "database". No native modules, no external
// database server required - everything is stored in /data/*.json files.
// This keeps local setup on any machine (via VS Code) simple: just
// `npm install` and `npm start`.
// -----------------------------------------------------------------------

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const FILES = {
  products: path.join(DATA_DIR, "products.json"),
  sales: path.join(DATA_DIR, "sales.json"),
  staff: path.join(DATA_DIR, "staff.json"),
  attendance: path.join(DATA_DIR, "attendance.json"),
  counters: path.join(DATA_DIR, "counters.json")
};

// Seed data used only the very first time the app runs (files don't exist yet)
const SEED = {
  products: [
    {
      id: "P0001",
      sku: "COLA-500-REG",
      name: "Cola Soft Drink",
      flavor: "Regular",
      category: "Beverages",
      unit: "Bottle (500ml)",
      costPrice: 18,
      sellPrice: 25,
      stock: 120,
      reorderLevel: 20
    },
    {
      id: "P0002",
      sku: "COLA-500-DIET",
      name: "Cola Soft Drink",
      flavor: "Diet",
      category: "Beverages",
      unit: "Bottle (500ml)",
      costPrice: 18,
      sellPrice: 25,
      stock: 45,
      reorderLevel: 20
    },
    {
      id: "P0003",
      sku: "CHIP-100-SALT",
      name: "Potato Chips",
      flavor: "Salted",
      category: "Snacks",
      unit: "Packet (100g)",
      costPrice: 12,
      sellPrice: 20,
      stock: 8,
      reorderLevel: 15
    },
    {
      id: "P0004",
      sku: "CHIP-100-MASA",
      name: "Potato Chips",
      flavor: "Masala",
      category: "Snacks",
      unit: "Packet (100g)",
      costPrice: 12,
      sellPrice: 20,
      stock: 60,
      reorderLevel: 15
    },
    {
      id: "P0005",
      sku: "BISC-200-CHOC",
      name: "Cream Biscuits",
      flavor: "Chocolate",
      category: "Biscuits",
      unit: "Pack (200g)",
      costPrice: 22,
      sellPrice: 30,
      stock: 75,
      reorderLevel: 20
    }
  ],
  sales: [],
  staff: [
    { id: "S0001", name: "Ravi Kumar", role: "Warehouse Staff", phone: "9800000001", dailyWage: 500 },
    { id: "S0002", name: "Priya Singh", role: "Cashier", phone: "9800000002", dailyWage: 550 }
  ],
  attendance: [],
  counters: { product: 5, sale: 0, staff: 2 }
};

function readJSON(file, seedKey) {
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(SEED[seedKey], null, 2));
  }
  const raw = fs.readFileSync(file, "utf-8");
  try {
    return JSON.parse(raw || "null") ?? SEED[seedKey];
  } catch (e) {
    return SEED[seedKey];
  }
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

const db = {
  getProducts: () => readJSON(FILES.products, "products"),
  saveProducts: (data) => writeJSON(FILES.products, data),

  getSales: () => readJSON(FILES.sales, "sales"),
  saveSales: (data) => writeJSON(FILES.sales, data),

  getStaff: () => readJSON(FILES.staff, "staff"),
  saveStaff: (data) => writeJSON(FILES.staff, data),

  getAttendance: () => readJSON(FILES.attendance, "attendance"),
  saveAttendance: (data) => writeJSON(FILES.attendance, data),

  getCounters: () => readJSON(FILES.counters, "counters"),
  saveCounters: (data) => writeJSON(FILES.counters, data),

  nextId: (type, prefix) => {
    const counters = db.getCounters();
    counters[type] = (counters[type] || 0) + 1;
    db.saveCounters(counters);
    return `${prefix}${String(counters[type]).padStart(4, "0")}`;
  }
};

module.exports = db;
