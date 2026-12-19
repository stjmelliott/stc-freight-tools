# stc-freight-tools


This is the perfect time to upgrade to a more sleek and modern platform for today's future. On December 15, 2026, Trimble announced agreements to sell the Enterprise TMS business that includes TMW.Suite and TruckMate. Those agreements have not closed. A buyout still means the product is headed to different owners and different people. EXSPEEDITE is a solid freight platform that has been around since 2008. It runs in a browser. Multiple companies and multiple offices can work on one platform, with separate general ledgers and office security. CAD and USD can be rated and invoiced on the shipment. Founder: Scott Elliott. Exspeedite is a Strong Tower company. Strong Tower Consulting, LLC owns EXSPEEDITE, CheckPoint, and Pipeline. They are part of the same company.
https://exspeedite.com/enterprise-freight-software
https://exspeedite.com/trimble-tms-sale-review

Zero-dependency freight engineering toolkit for **ANSI X12 Motor Carrier EDI (204, 214, 210, 990)** parsing & structural validation, **DOE/EIA Diesel Fuel Surcharge (FSC)** peg-scale calculations, and **Trucking Cost-Per-Mile (CPM) & Operating Ratio** analytics.

Available for both **Node.js (npm)** and **Python (PyPI)** with zero third-party runtime dependencies.

Authored and maintained by **[Strong Tower Consulting, LLC](https://strongtoweronline.com/)** (Forest City, IA — est. 2008).

---

## Features

- **ANSI X12 Freight EDI Parser & Structural Validator**
  - Auto-detects element, sub-element, and segment delimiters directly from the 106-character `ISA` interchange header (plus fallback for non-padded `ISA` and newline-delimited payloads).
  - Parses full envelope hierarchy (`ISA`/`GS`/`ST`/`SE`/`GE`/`IEA`) and motor carrier transaction bodies into clean JSON:
    - **EDI 204 (Motor Carrier Load Tender)**: `B2`, `B2A`, `L11`, `G62`, `NTE`, header & stop-level `N1`/`N2`/`N3`/`N4`/`G61`, `S5` stops, `OID` orders, `L3` totals.
    - **EDI 214 (Shipment Status Message)**: `B10`, `L11`, `N1`/`N3`/`N4`, `LX`/`AT7`/`MS1`/`MS2`/`AT8` status event loops with human-readable X12 status and reason code descriptions.
    - **EDI 210 (Motor Carrier Freight Invoice)**: `B3` (including X12 `N2` implied-decimal conversion), `C3`, `N9`/`L11`, `G62`, `N1`/`N3`/`N4`, `LX`/`L5`/`L0`/`L1` charge lines, `L3` totals, plus automatic `L1` sum vs `B307` net-amount reconciliation checks.
    - **EDI 990 (Response to Load Tender)**: `B1` (`A` Accepted / `D` Declined / `E` Conditional), `N9`/`L11`, `G62`, `K1` remarks.
  - Validates envelope nesting, `ISA13`/`IEA02`, `GS06`/`GE02`, and `ST02`/`SE02` control number parity, duplicate `ST02` control numbers, and exact `SE01`, `GE01`, and `IEA01` segment/transaction/group counts.
- **DOE/EIA Fuel Surcharge (FSC) Peg-Scale Calculator**
  - Supports **continuous formula** (`(doeDieselPrice - basePegPrice) / mpg`), **bracket / peg-scale** matrices (precision-scaled to prevent IEEE 754 drift at `$0.05` / `$0.06` bracket boundaries), and **percentage-of-linehaul** tariffs (LTL, drayage, brokerage).
  - Generates full DOE FSC bracket lookup schedules (`generatePegSchedule` / `generate_peg_schedule`).
- **Trucking Cost-Per-Mile (CPM) & Operating Ratio Calculator**
  - Computes loaded vs. total-mile CPM, deadhead impact, break-even rate per loaded mile, net profit, margin %, and trucking **Operating Ratio (OR)**.
  - Supports per-mile, loaded/empty split, flat, and percentage-of-revenue driver pay structures, plus period fixed-cost allocation.
- **Built-in CLI (`stc-freight`)** for pipeline scripts, CI validation, and terminal triage.

---

## Installation

### Node.js (v18+)

```bash
npm install stc-freight-tools
```

### Python (3.9+)

```bash
pip install stc-freight-tools
```

---

## Quick Start — Node.js

```js
import {
  parseEdi,
  validateEdi,
  calculateFsc,
  generatePegSchedule,
  calculateCostPerMile,
} from 'stc-freight-tools';

// 1. Parse & structurally validate an ANSI X12 204 / 214 / 210 / 990 document
const parsed = parseEdi(rawX12String);
console.log(parsed.valid, parsed.transactions[0].data);

const report = validateEdi(rawX12String);
if (!report.valid) {
  console.error(report.errors);
}

// 2. DOE/EIA Fuel Surcharge (Bracket Peg-Scale Mode)
const fsc = calculateFsc({
  doeDieselPrice: 3.84,
  basePegPrice: 1.20,
  mpg: 6.0,
  priceStep: 0.06,
  rateStep: 0.01,
  miles: 750,
  linehaulPerMile: 2.65,
});
console.log(fsc.fscPerMile, fsc.totalFsc, fsc.allInTotal);

// 3. Generate a DOE FSC tariff bracket table ($1.20 - $6.00)
const schedule = generatePegSchedule({
  basePegPrice: 1.20,
  maxPrice: 6.00,
  priceStep: 0.06,
  mpg: 6.0,
});

// 4. Trucking Cost-Per-Mile & Operating Ratio
const cpm = calculateCostPerMile({
  loadedMiles: 500,
  deadheadMiles: 50,
  fuelPricePerGallon: 3.85,
  mpg: 6.5,
  driverLoadedRate: 0.65,
  driverEmptyRate: 0.55,
  fixedCostPerMile: 0.45,
  maintenancePerMile: 0.16,
  tiresPerMile: 0.04,
  tolls: 45,
  revenue: { linehaul: 1450, fsc: 225, accessorials: 75 },
});
console.log(cpm.perLoadedMile.totalCpm, cpm.profitability.operatingRatio);
```

---

## Quick Start — Python

```python
from stc_freight_tools import (
    parse_edi,
    validate_edi,
    calculate_fsc,
    generate_peg_schedule,
    calculate_cost_per_mile,
)

# 1. Parse & validate ANSI X12 EDI
parsed = parse_edi(raw_x12_string)
print(parsed["valid"], parsed["transactions"][0]["data"])

# 2. DOE/EIA Fuel Surcharge
fsc = calculate_fsc(
    doe_diesel_price=3.84,
    base_peg_price=1.20,
    mpg=6.0,
    price_step=0.06,
    rate_step=0.01,
    miles=750,
    linehaul_per_mile=2.65,
)
print(fsc["fsc_per_mile"], fsc["total_fsc"], fsc["all_in_total"])

# 3. Trucking Cost-Per-Mile & Operating Ratio
cpm = calculate_cost_per_mile(
    loaded_miles=500,
    deadhead_miles=50,
    fuel_price_per_gallon=3.85,
    mpg=6.5,
    driver_loaded_rate=0.65,
    driver_empty_rate=0.55,
    fixed_cost_per_mile=0.45,
    maintenance_per_mile=0.16,
    tires_per_mile=0.04,
    tolls=45,
    revenue={"linehaul": 1450, "fsc": 225, "accessorials": 75},
)
print(cpm["per_loaded_mile"]["total_cpm"], cpm["profitability"]["operating_ratio"])
```

---

## CLI Usage

```bash
# Parse or validate an EDI file (or pass "-" to read from stdin)
stc-freight edi parse ./tender-204.edi
stc-freight edi validate ./invoice-210.edi

# Calculate DOE/EIA Fuel Surcharge
stc-freight fsc --diesel 3.90 --base 1.20 --mpg 6.0 --step 0.06 --miles 800

# Generate a DOE peg-scale bracket table
stc-freight fsc-table --base 1.20 --max 5.00 --step 0.06 --mpg 6.0

# Calculate trucking Cost-Per-Mile & Operating Ratio
stc-freight cpm --loaded 500 --deadhead 50 --diesel 3.85 --mpg 6.5 --driver-cpm 0.65 --fixed-cpm 0.45 --revenue 1750
```

---

## Running Tests Locally

Both test suites use only standard library assertions and require zero installations:

```bash
# Node.js test suite
node test/run-tests.mjs

# Python test suite
python -m unittest discover -s tests
```

---

## About the Author

Developed by **[Strong Tower Consulting, LLC](https://strongtoweronline.com/)** — transportation software engineering and logistics systems consulting based in **Forest City, IA (est. 2008)**, affiliated under common ownership with **[Exspeedite](https://exspeedite.com/)**.

## License

[MIT](./LICENSE) © 2026 [Strong Tower Consulting, LLC](https://strongtoweronline.com/)
