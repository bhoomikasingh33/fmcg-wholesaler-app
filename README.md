# FMCG Wholesaler Manager

A simple, local web application for an FMCG wholesaler to manage day-to-day
operations: inventory (by SKU/flavor), billing, sales analytics, and staff
attendance.

No external database server is required — data is stored in plain JSON
files inside the `data/` folder, which is created automatically the first
time you run the app.

## Features

- **Inventory** — Track stock by SKU and flavor/variant. Stock is deducted
  automatically the instant a bill is generated, and low-stock items are
  flagged on the dashboard.
- **Billing** — A simple point-of-sale screen to search products, build a
  bill, apply discount/tax, and generate a printable receipt. Requires login.
- **Financial Analytics** — Daily and monthly sales totals, sales trend
  charts, and top-selling products.
- **Staff & Attendance** — Manage staff records, mark daily attendance with
  check-in/check-out times and hours worked, and see attendance correlated
  against each day's sales output.

## Requirements

- [Node.js](https://nodejs.org) version 18 or later (includes `npm`).

## Setup (in VS Code)

1. Open this folder (`fmcg-wholesaler-app`) in VS Code.
2. Open a terminal in VS Code: **Terminal → New Terminal**.
3. Install dependencies:

   ```bash
   npm install
   ```

4. Start the app:

   ```bash
   npm start
   ```

5. Open your browser at **http://localhost:4000**

## Login

Default demo accounts (edit these anytime in `config.js`):

| Username | Password  | Role    |
|----------|-----------|---------|
| admin    | admin123  | Admin   |
| staff    | staff123  | Cashier |

## Project structure

```
fmcg-wholesaler-app/
├── server.js          # Express server & all API routes
├── db.js              # Simple JSON file-based data layer
├── config.js          # Login accounts, business info, settings
├── package.json
├── data/               # Auto-created — your saved data lives here
│   ├── products.json
│   ├── sales.json
│   ├── staff.json
│   └── attendance.json
└── public/             # Frontend (plain HTML/CSS/JS, no build step)
    ├── index.html
    ├── css/style.css
    └── js/app.js
```

## Customizing

- **Business name / address / phone on receipts:** edit `BUSINESS` in `config.js`.
- **Login accounts:** edit `USERS` in `config.js`.
- **Low stock threshold / default tax rate:** edit `LOW_STOCK_THRESHOLD` and
  `DEFAULT_TAX_PERCENT` in `config.js`.
- **Port:** the app runs on port `4000` by default. Change `PORT` in
  `config.js`, or set an environment variable, e.g. `PORT=5000 npm start`.

## Backing up your data

Your entire business data lives in the `data/` folder as plain JSON files.
To back up, simply copy that folder. To reset the app to sample data, stop
the server and delete the `data/` folder — it will be recreated with sample
products and staff the next time you start the app.

## Notes

- This app is designed for local/single-machine use (e.g., a shop PC). If
  you want multiple people entering bills from different computers at the
  same time, the app would need to run on a shared server on your network
  instead of `localhost`, and you should also switch to a more concurrent
  data store.
- Change the default passwords in `config.js` before relying on this for
  real business data.
