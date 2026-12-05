/**
 * DOE/EIA Diesel Fuel Surcharge (FSC) Peg-Scale & Trucking Cost-Per-Mile (CPM) Calculator
 *
 * Authored by Strong Tower Consulting, LLC (Forest City, IA, est. 2008)
 * https://strongtoweronline.com/
 */

const SCALE = 10000;

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function assertFiniteNonNegative(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number.`);
  }
}

function assertFinitePositive(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a finite positive number.`);
  }
}

/**
 * Calculate per-mile and total DOE/EIA diesel Fuel Surcharge (FSC).
 *
 * Supports both:
 *  - Continuous formula: (doeDieselPrice - basePegPrice) / mpg
 *  - Bracket / Peg-Scale table: floor((doeDieselPrice - basePegPrice) / priceStep) * rateStep
 *
 * Uses integer ten-thousandths scaling internally to prevent IEEE 754 bracket boundary drift.
 *
 * @param {object} params
 * @param {number} params.doeDieselPrice - Current DOE/EIA weekly on-highway diesel price ($/gal)
 * @param {number} [params.basePegPrice=1.20] - Base diesel peg embedded in linehaul ($/gal)
 * @param {number} [params.mpg=6.0] - Assumed fleet fuel economy divisor (miles/gal)
 * @param {'continuous'|'bracket'} [params.mode] - Defaults to 'bracket' when priceStep is provided, else 'continuous'
 * @param {number} [params.priceStep] - Diesel bracket increment ($/gal), e.g., 0.06 or 0.05
 * @param {number} [params.rateStep] - Surcharge increment per bracket ($/mile), defaults to priceStep / mpg
 * @param {'floor'|'ceil'|'round'} [params.rounding='floor'] - Bracket rounding strategy
 * @param {boolean} [params.allowNegative=false] - Allow negative FSC rebates below basePegPrice
 * @param {number} [params.miles] - Paid shipment miles (optional)
 * @param {number} [params.linehaulRate] - Total linehaul freight charge in $ (optional)
 * @param {number} [params.linehaulPerMile] - Linehaul rate per mile in $/mi (optional)
 */
export function calculateFsc(params) {
  if (!params || typeof params !== 'object') {
    throw new TypeError('calculateFsc requires a parameter object.');
  }

  const {
    doeDieselPrice,
    basePegPrice = 1.2,
    mpg = 6.0,
    priceStep,
    rateStep,
    rounding = 'floor',
    allowNegative = false,
    miles = null,
    linehaulRate = null,
    linehaulPerMile = null,
  } = params;

  assertFiniteNonNegative(doeDieselPrice, 'doeDieselPrice');
  assertFiniteNonNegative(basePegPrice, 'basePegPrice');
  assertFinitePositive(mpg, 'mpg');

  const mode = params.mode || (priceStep !== undefined && priceStep !== null ? 'bracket' : 'continuous');
  if (mode !== 'continuous' && mode !== 'bracket') {
    throw new RangeError(`mode must be "continuous" or "bracket" (got "${mode}").`);
  }

  if (miles !== null && miles !== undefined) assertFiniteNonNegative(miles, 'miles');
  if (linehaulRate !== null && linehaulRate !== undefined) assertFiniteNonNegative(linehaulRate, 'linehaulRate');
  if (linehaulPerMile !== null && linehaulPerMile !== undefined) assertFiniteNonNegative(linehaulPerMile, 'linehaulPerMile');

  const dieselUnits = Math.round(doeDieselPrice * SCALE);
  const baseUnits = Math.round(basePegPrice * SCALE);
  const diffUnits = dieselUnits - baseUnits;
  const effectiveDiff = allowNegative ? diffUnits / SCALE : Math.max(0, diffUnits / SCALE);

  let fscPerMile = 0;
  let bracket = null;

  if (mode === 'continuous') {
    fscPerMile = roundTo(effectiveDiff / mpg, 4);
  } else {
    const resolvedPriceStep = priceStep ?? 0.06;
    assertFinitePositive(resolvedPriceStep, 'priceStep');
    const resolvedRateStep = rateStep ?? roundTo(resolvedPriceStep / mpg, 4);
    assertFinitePositive(resolvedRateStep, 'rateStep');

    const stepUnits = Math.round(resolvedPriceStep * SCALE);
    if (!allowNegative && diffUnits < 0) {
      fscPerMile = 0;
      bracket = {
        stepIndex: 0,
        priceStep: resolvedPriceStep,
        rateStep: resolvedRateStep,
        minPrice: 0,
        maxPrice: roundTo((baseUnits - 10) / SCALE, 3),
      };
    } else {
      let stepIndex;
      if (rounding === 'floor') {
        stepIndex = Math.floor(diffUnits / stepUnits);
      } else if (rounding === 'ceil') {
        stepIndex = Math.ceil(diffUnits / stepUnits);
      } else if (rounding === 'round') {
        stepIndex = Math.round(diffUnits / stepUnits);
      } else {
        throw new RangeError(`Unsupported rounding mode: "${rounding}".`);
      }

      if (!allowNegative && stepIndex < 0) stepIndex = 0;
      fscPerMile = roundTo(stepIndex * resolvedRateStep, 4);
      bracket = {
        stepIndex,
        priceStep: resolvedPriceStep,
        rateStep: resolvedRateStep,
        minPrice: roundTo((baseUnits + stepIndex * stepUnits) / SCALE, 3),
        maxPrice: roundTo((baseUnits + (stepIndex + 1) * stepUnits - 10) / SCALE, 3),
      };
    }
  }

  const totalFsc = miles !== null && miles !== undefined ? roundTo(fscPerMile * miles, 2) : null;

  let totalLinehaul = null;
  if (linehaulRate !== null && linehaulRate !== undefined) {
    totalLinehaul = roundTo(linehaulRate, 2);
  } else if (linehaulPerMile !== null && linehaulPerMile !== undefined && miles !== null && miles !== undefined) {
    totalLinehaul = roundTo(linehaulPerMile * miles, 2);
  }

  const allInTotal = totalLinehaul !== null && totalFsc !== null
    ? roundTo(totalLinehaul + totalFsc, 2)
    : null;
  const allInPerMile = allInTotal !== null && miles > 0
    ? roundTo(allInTotal / miles, 4)
    : null;
  const effectiveFscPercentOfLinehaul = totalLinehaul !== null && totalLinehaul > 0 && totalFsc !== null
    ? roundTo((totalFsc / totalLinehaul) * 100, 2)
    : null;

  return {
    mode,
    doeDieselPrice,
    basePegPrice,
    priceSpread: roundTo(diffUnits / SCALE, 4),
    mpg,
    fscPerMile,
    bracket,
    miles,
    totalFsc,
    totalLinehaul,
    allInTotal,
    allInPerMile,
    effectiveFscPercentOfLinehaul,
  };
}

/**
 * Calculate percentage-of-linehaul DOE Fuel Surcharge (common in LTL, drayage, and brokerage tariffs).
 *
 * @param {object} params
 * @param {number} params.doeDieselPrice
 * @param {number} [params.basePegPrice=1.20]
 * @param {number} [params.priceStep=0.05]
 * @param {number} [params.percentStep=0.5] - Percentage points added per priceStep (e.g. 0.5 = +0.5%)
 * @param {number} [params.basePercent=0]
 * @param {number} [params.linehaulRate]
 * @param {boolean} [params.allowNegative=false]
 */
export function calculatePercentFsc(params) {
  if (!params || typeof params !== 'object') {
    throw new TypeError('calculatePercentFsc requires a parameter object.');
  }

  const {
    doeDieselPrice,
    basePegPrice = 1.2,
    priceStep = 0.05,
    percentStep = 0.5,
    basePercent = 0,
    linehaulRate = null,
    allowNegative = false,
  } = params;

  assertFiniteNonNegative(doeDieselPrice, 'doeDieselPrice');
  assertFiniteNonNegative(basePegPrice, 'basePegPrice');
  assertFinitePositive(priceStep, 'priceStep');
  assertFinitePositive(percentStep, 'percentStep');
  if (linehaulRate !== null && linehaulRate !== undefined) assertFiniteNonNegative(linehaulRate, 'linehaulRate');

  const dieselUnits = Math.round(doeDieselPrice * SCALE);
  const baseUnits = Math.round(basePegPrice * SCALE);
  const stepUnits = Math.round(priceStep * SCALE);
  const diffUnits = dieselUnits - baseUnits;

  let stepIndex = Math.floor(diffUnits / stepUnits);
  if (!allowNegative && stepIndex < 0) stepIndex = 0;

  let fscPercent = roundTo(basePercent + stepIndex * percentStep, 2);
  if (!allowNegative && fscPercent < 0) fscPercent = 0;

  const fscAmount = linehaulRate !== null && linehaulRate !== undefined
    ? roundTo(linehaulRate * (fscPercent / 100), 2)
    : null;
  const allInTotal = fscAmount !== null ? roundTo(linehaulRate + fscAmount, 2) : null;

  return {
    doeDieselPrice,
    basePegPrice,
    priceStep,
    percentStep,
    stepIndex,
    fscPercent,
    bracketMinPrice: roundTo((baseUnits + stepIndex * stepUnits) / SCALE, 3),
    bracketMaxPrice: roundTo((baseUnits + (stepIndex + 1) * stepUnits - 10) / SCALE, 3),
    linehaulRate,
    fscAmount,
    allInTotal,
  };
}

/**
 * Generate a complete DOE/EIA diesel FSC peg-scale bracket table.
 *
 * @param {object} [params]
 * @param {number} [params.basePegPrice=1.20]
 * @param {number} [params.maxPrice=6.00]
 * @param {number} [params.priceStep=0.06]
 * @param {number} [params.mpg=6.0]
 * @param {number} [params.rateStep]
 */
export function generatePegSchedule(params = {}) {
  const {
    basePegPrice = 1.2,
    maxPrice = 6.0,
    priceStep = 0.06,
    mpg = 6.0,
    rateStep,
  } = params;

  assertFiniteNonNegative(basePegPrice, 'basePegPrice');
  assertFinitePositive(maxPrice, 'maxPrice');
  assertFinitePositive(priceStep, 'priceStep');
  assertFinitePositive(mpg, 'mpg');
  if (maxPrice < basePegPrice) {
    throw new RangeError('maxPrice must be greater than or equal to basePegPrice.');
  }

  const resolvedRateStep = rateStep ?? roundTo(priceStep / mpg, 4);
  assertFinitePositive(resolvedRateStep, 'rateStep');

  const baseUnits = Math.round(basePegPrice * SCALE);
  const maxUnits = Math.round(maxPrice * SCALE);
  const stepUnits = Math.round(priceStep * SCALE);

  const schedule = [];
  for (let stepIndex = 0; ; stepIndex++) {
    const minUnits = baseUnits + stepIndex * stepUnits;
    if (minUnits > maxUnits) break;
    const highUnits = minUnits + stepUnits - 10;
    schedule.push({
      stepIndex,
      minPrice: roundTo(minUnits / SCALE, 3),
      maxPrice: roundTo(highUnits / SCALE, 3),
      fscPerMile: roundTo(stepIndex * resolvedRateStep, 4),
    });
  }

  return schedule;
}

/**
 * Calculate comprehensive trucking Cost-Per-Mile (CPM), Break-Even Rate,
 * Net Margin, and Operating Ratio (OR) for a load or fleet lane.
 *
 * @param {object} params
 * @param {number} params.loadedMiles - Paid / revenue loaded miles (> 0)
 * @param {number} [params.deadheadMiles=0] - Empty repositioning miles
 * @param {number} [params.fuelPricePerGallon] - Diesel price ($/gal)
 * @param {number} [params.mpg=6.5] - Truck fuel economy (miles/gal)
 * @param {number} [params.fuelCost] - Explicit total fuel cost ($) overriding diesel/mpg
 * @param {number} [params.driverPayPerMile] - Driver pay per total mile ($/mi)
 * @param {number} [params.driverLoadedRate] - Driver loaded mile pay ($/mi)
 * @param {number} [params.driverEmptyRate] - Driver empty/deadhead mile pay ($/mi)
 * @param {number} [params.driverPayPercent] - Driver pay as % of gross revenue (0-100)
 * @param {number} [params.driverCost] - Explicit flat driver pay ($)
 * @param {number} [params.fixedCostPerMile=0] - Allocated fixed cost per total mile ($/mi)
 * @param {object} [params.fixedCosts] - Period fixed costs allocated by periodMiles
 * @param {number} [params.maintenancePerMile=0] - Maintenance reserve ($/mi)
 * @param {number} [params.tiresPerMile=0] - Tire wear reserve ($/mi)
 * @param {number} [params.tolls=0] - Total tolls ($)
 * @param {number} [params.lumper=0] - Unreimbursed lumper/handling ($)
 * @param {number} [params.otherTripCosts=0] - Scale tickets, permits, washouts ($)
 * @param {number|{ linehaul?: number, fsc?: number, accessorials?: number }} [params.revenue]
 */
export function calculateCostPerMile(params) {
  if (!params || typeof params !== 'object') {
    throw new TypeError('calculateCostPerMile requires a parameter object.');
  }

  const {
    loadedMiles,
    deadheadMiles = 0,
    fuelPricePerGallon = null,
    mpg = 6.5,
    fuelCost = null,
    driverPayPerMile = null,
    driverLoadedRate = null,
    driverEmptyRate = null,
    driverPayPercent = null,
    driverCost = null,
    fixedCostPerMile = null,
    fixedCosts = null,
    maintenancePerMile = 0,
    tiresPerMile = 0,
    tolls = 0,
    lumper = 0,
    otherTripCosts = 0,
    revenue = null,
  } = params;

  assertFinitePositive(loadedMiles, 'loadedMiles');
  assertFiniteNonNegative(deadheadMiles, 'deadheadMiles');
  assertFinitePositive(mpg, 'mpg');
  assertFiniteNonNegative(maintenancePerMile, 'maintenancePerMile');
  assertFiniteNonNegative(tiresPerMile, 'tiresPerMile');
  assertFiniteNonNegative(tolls, 'tolls');
  assertFiniteNonNegative(lumper, 'lumper');
  assertFiniteNonNegative(otherTripCosts, 'otherTripCosts');

  const totalMiles = loadedMiles + deadheadMiles;
  const deadheadPercent = roundTo((deadheadMiles / totalMiles) * 100, 2);

  // Resolve gross revenue first (needed if driver is paid by % of revenue)
  let grossRevenue = null;
  if (typeof revenue === 'number') {
    assertFiniteNonNegative(revenue, 'revenue');
    grossRevenue = roundTo(revenue, 2);
  } else if (revenue && typeof revenue === 'object') {
    const lh = revenue.linehaul ?? 0;
    const fsc = revenue.fsc ?? 0;
    const acc = revenue.accessorials ?? 0;
    assertFiniteNonNegative(lh, 'revenue.linehaul');
    assertFiniteNonNegative(fsc, 'revenue.fsc');
    assertFiniteNonNegative(acc, 'revenue.accessorials');
    grossRevenue = roundTo(lh + fsc + acc, 2);
  }

  // Fuel cost
  let resolvedFuelCost = 0;
  let gallonsUsed = null;
  if (fuelCost !== null && fuelCost !== undefined) {
    assertFiniteNonNegative(fuelCost, 'fuelCost');
    resolvedFuelCost = roundTo(fuelCost, 2);
  } else if (fuelPricePerGallon !== null && fuelPricePerGallon !== undefined) {
    assertFiniteNonNegative(fuelPricePerGallon, 'fuelPricePerGallon');
    gallonsUsed = roundTo(totalMiles / mpg, 2);
    resolvedFuelCost = roundTo((totalMiles / mpg) * fuelPricePerGallon, 2);
  }

  // Driver pay
  let resolvedDriverCost = 0;
  if (driverCost !== null && driverCost !== undefined) {
    assertFiniteNonNegative(driverCost, 'driverCost');
    resolvedDriverCost = roundTo(driverCost, 2);
  } else if (driverLoadedRate !== null || driverEmptyRate !== null) {
    const lRate = driverLoadedRate ?? 0;
    const eRate = driverEmptyRate ?? lRate;
    assertFiniteNonNegative(lRate, 'driverLoadedRate');
    assertFiniteNonNegative(eRate, 'driverEmptyRate');
    resolvedDriverCost = roundTo(loadedMiles * lRate + deadheadMiles * eRate, 2);
  } else if (driverPayPerMile !== null && driverPayPerMile !== undefined) {
    assertFiniteNonNegative(driverPayPerMile, 'driverPayPerMile');
    resolvedDriverCost = roundTo(totalMiles * driverPayPerMile, 2);
  } else if (driverPayPercent !== null && driverPayPercent !== undefined) {
    assertFiniteNonNegative(driverPayPercent, 'driverPayPercent');
    if (grossRevenue === null) {
      throw new RangeError('revenue must be provided when using driverPayPercent.');
    }
    resolvedDriverCost = roundTo(grossRevenue * (driverPayPercent / 100), 2);
  }

  // Fixed cost allocation
  let resolvedFixedCost = 0;
  if (fixedCosts && typeof fixedCosts === 'object') {
    const periodMiles = fixedCosts.periodMiles;
    assertFinitePositive(periodMiles, 'fixedCosts.periodMiles');
    const periodTotal =
      (fixedCosts.truckPayment ?? 0) +
      (fixedCosts.insurance ?? 0) +
      (fixedCosts.permitsAndTags ?? 0) +
      (fixedCosts.eldAndSoftware ?? 0) +
      (fixedCosts.overhead ?? 0);
    assertFiniteNonNegative(periodTotal, 'fixedCosts total');
    resolvedFixedCost = roundTo((periodTotal / periodMiles) * totalMiles, 2);
  } else if (fixedCostPerMile !== null && fixedCostPerMile !== undefined) {
    assertFiniteNonNegative(fixedCostPerMile, 'fixedCostPerMile');
    resolvedFixedCost = roundTo(fixedCostPerMile * totalMiles, 2);
  }

  const maintenanceCost = roundTo(maintenancePerMile * totalMiles, 2);
  const tiresCost = roundTo(tiresPerMile * totalMiles, 2);
  const tollsAndTripExtras = roundTo(tolls + lumper + otherTripCosts, 2);
  const totalCost = roundTo(
    resolvedFuelCost +
      resolvedDriverCost +
      maintenanceCost +
      tiresCost +
      tollsAndTripExtras +
      resolvedFixedCost,
    2
  );

  const totalCpm = roundTo(totalCost / totalMiles, 4);
  const loadedCpm = roundTo(totalCost / loadedMiles, 4);

  let profitability = null;
  if (grossRevenue !== null) {
    const netProfit = roundTo(grossRevenue - totalCost, 2);
    const operatingRatio = grossRevenue > 0 ? roundTo((totalCost / grossRevenue) * 100, 2) : null;
    const marginPercent = grossRevenue > 0 ? roundTo((netProfit / grossRevenue) * 100, 2) : null;
    profitability = {
      grossRevenue,
      revenuePerTotalMile: roundTo(grossRevenue / totalMiles, 4),
      revenuePerLoadedMile: roundTo(grossRevenue / loadedMiles, 4),
      netProfit,
      netProfitPerTotalMile: roundTo(netProfit / totalMiles, 4),
      netProfitPerLoadedMile: roundTo(netProfit / loadedMiles, 4),
      operatingRatio,
      marginPercent,
      breakEvenRatePerLoadedMile: loadedCpm,
    };
  }

  return {
    miles: {
      loaded: loadedMiles,
      deadhead: deadheadMiles,
      total: totalMiles,
      deadheadPercent,
    },
    fuelUsage: {
      mpg,
      gallonsUsed,
      fuelPricePerGallon,
    },
    costs: {
      fuel: resolvedFuelCost,
      driver: resolvedDriverCost,
      maintenance: maintenanceCost,
      tires: tiresCost,
      tollsAndTripExtras,
      fixed: resolvedFixedCost,
      total: totalCost,
    },
    perTotalMile: {
      fuel: roundTo(resolvedFuelCost / totalMiles, 4),
      driver: roundTo(resolvedDriverCost / totalMiles, 4),
      maintenanceAndTires: roundTo((maintenanceCost + tiresCost) / totalMiles, 4),
      tollsAndTripExtras: roundTo(tollsAndTripExtras / totalMiles, 4),
      fixed: roundTo(resolvedFixedCost / totalMiles, 4),
      totalCpm,
    },
    perLoadedMile: {
      totalCpm: loadedCpm,
    },
    profitability,
  };
}
