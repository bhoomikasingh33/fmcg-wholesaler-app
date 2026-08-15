// -----------------------------------------------------------------------
// config.js
// Basic configuration for the FMCG Wholesaler Manager app.
// Change the admin username/password below before real-world use.
// -----------------------------------------------------------------------

module.exports = {
  PORT: process.env.PORT || 4000,

  // Login credentials for the app. Add more users if you like (see users below).
  USERS: [
    { username: "admin", password: "admin123", role: "Admin" },
    { username: "staff", password: "staff123", role: "Cashier" }
  ],

  // Session secret - change this to any random string for extra safety.
  SESSION_SECRET: "fmcg-wholesaler-super-secret-key-change-me",

  // Business info shown on printed bills
  BUSINESS: {
    name: "Your FMCG Wholesale Business",
    address: "Shop Address, City, State - PIN",
    phone: "+91 00000 00000",
    gstin: "GSTIN NUMBER (optional)"
  },

  // Default tax rate applied on bills (percentage). Set to 0 if not needed.
  DEFAULT_TAX_PERCENT: 0,

  // Stock level considered "low" and flagged on the dashboard
  LOW_STOCK_THRESHOLD: 10
};
