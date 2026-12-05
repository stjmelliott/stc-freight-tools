"""
DOE/EIA Diesel Fuel Surcharge (FSC) Peg-Scale & Trucking Cost-Per-Mile (CPM) Calculator.

Authored by Strong Tower Consulting, LLC (Forest City, IA, est. 2008)
https://strongtoweronline.com/
"""

from __future__ import annotations

import math
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Union

Number = Union[int, float, Decimal]


def _to_decimal(value: Number, name: str, *, allow_zero: bool = True) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise TypeError(f"{name} must be a finite number.")
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        raise ValueError(f"{name} must be a finite number.")
    d = Decimal(str(value))
    if allow_zero and d < 0:
        raise ValueError(f"{name} must be non-negative.")
    if not allow_zero and d <= 0:
        raise ValueError(f"{name} must be positive.")
    return d


def _round_dec(val: Decimal, places: int) -> float:
    quant = Decimal("1").scaleb(-places)
    return float(val.quantize(quant, rounding=ROUND_HALF_UP))


def calculate_fsc(
    *,
    doe_diesel_price: Number,
    base_peg_price: Number = 1.20,
    mpg: Number = 6.0,
    mode: Optional[str] = None,
    price_step: Optional[Number] = None,
    rate_step: Optional[Number] = None,
    rounding: str = "floor",
    allow_negative: bool = False,
    miles: Optional[Number] = None,
    linehaul_rate: Optional[Number] = None,
    linehaul_per_mile: Optional[Number] = None,
) -> Dict[str, Any]:
    """Calculate per-mile and total DOE/EIA diesel Fuel Surcharge (FSC)."""
    diesel = _to_decimal(doe_diesel_price, "doe_diesel_price")
    base = _to_decimal(base_peg_price, "base_peg_price")
    fleet_mpg = _to_decimal(mpg, "mpg", allow_zero=False)

    resolved_mode = mode or ("bracket" if price_step is not None else "continuous")
    if resolved_mode not in ("continuous", "bracket"):
        raise ValueError(f'mode must be "continuous" or "bracket" (got "{resolved_mode}").')

    miles_dec = _to_decimal(miles, "miles") if miles is not None else None
    lh_dec = _to_decimal(linehaul_rate, "linehaul_rate") if linehaul_rate is not None else None
    lh_pm_dec = _to_decimal(linehaul_per_mile, "linehaul_per_mile") if linehaul_per_mile is not None else None

    diff = diesel - base
    effective_diff = diff if allow_negative else max(Decimal("0"), diff)

    bracket: Optional[Dict[str, Any]] = None
    if resolved_mode == "continuous":
        fsc_per_mile_dec = (effective_diff / fleet_mpg).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
    else:
        p_step = _to_decimal(price_step if price_step is not None else 0.06, "price_step", allow_zero=False)
        r_step = (
            _to_decimal(rate_step, "rate_step", allow_zero=False)
            if rate_step is not None
            else (p_step / fleet_mpg).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        )

        if not allow_negative and diff < 0:
            fsc_per_mile_dec = Decimal("0")
            bracket = {
                "step_index": 0,
                "price_step": float(p_step),
                "rate_step": float(r_step),
                "min_price": 0.0,
                "max_price": _round_dec(base - Decimal("0.001"), 3),
            }
        else:
            ratio = diff / p_step
            if rounding == "floor":
                step_index = math.floor(ratio)
            elif rounding == "ceil":
                step_index = math.ceil(ratio)
            elif rounding == "round":
                step_index = int(ratio.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            else:
                raise ValueError(f'Unsupported rounding mode: "{rounding}".')

            if not allow_negative and step_index < 0:
                step_index = 0

            fsc_per_mile_dec = (Decimal(step_index) * r_step).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            min_p = base + Decimal(step_index) * p_step
            max_p = base + Decimal(step_index + 1) * p_step - Decimal("0.001")
            bracket = {
                "step_index": step_index,
                "price_step": float(p_step),
                "rate_step": float(r_step),
                "min_price": _round_dec(min_p, 3),
                "max_price": _round_dec(max_p, 3),
            }

    total_fsc_dec = (fsc_per_mile_dec * miles_dec).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if miles_dec is not None else None

    total_lh_dec: Optional[Decimal] = None
    if lh_dec is not None:
        total_lh_dec = lh_dec.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif lh_pm_dec is not None and miles_dec is not None:
        total_lh_dec = (lh_pm_dec * miles_dec).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    all_in_dec = (total_lh_dec + total_fsc_dec) if (total_lh_dec is not None and total_fsc_dec is not None) else None
    all_in_pm = _round_dec(all_in_dec / miles_dec, 4) if (all_in_dec is not None and miles_dec is not None and miles_dec > 0) else None
    eff_pct = (
        _round_dec((total_fsc_dec / total_lh_dec) * Decimal("100"), 2)
        if (total_lh_dec is not None and total_lh_dec > 0 and total_fsc_dec is not None)
        else None
    )

    return {
        "mode": resolved_mode,
        "doe_diesel_price": float(diesel),
        "base_peg_price": float(base),
        "price_spread": _round_dec(diff, 4),
        "mpg": float(fleet_mpg),
        "fsc_per_mile": float(fsc_per_mile_dec),
        "bracket": bracket,
        "miles": float(miles_dec) if miles_dec is not None else None,
        "total_fsc": float(total_fsc_dec) if total_fsc_dec is not None else None,
        "total_linehaul": float(total_lh_dec) if total_lh_dec is not None else None,
        "all_in_total": float(all_in_dec) if all_in_dec is not None else None,
        "all_in_per_mile": all_in_pm,
        "effective_fsc_percent_of_linehaul": eff_pct,
    }


def calculate_percent_fsc(
    *,
    doe_diesel_price: Number,
    base_peg_price: Number = 1.20,
    price_step: Number = 0.05,
    percent_step: Number = 0.5,
    base_percent: Number = 0.0,
    linehaul_rate: Optional[Number] = None,
    allow_negative: bool = False,
) -> Dict[str, Any]:
    """Calculate percentage-of-linehaul DOE Fuel Surcharge (LTL, drayage, brokerage)."""
    diesel = _to_decimal(doe_diesel_price, "doe_diesel_price")
    base = _to_decimal(base_peg_price, "base_peg_price")
    p_step = _to_decimal(price_step, "price_step", allow_zero=False)
    pct_step = _to_decimal(percent_step, "percent_step", allow_zero=False)
    base_pct = _to_decimal(base_percent, "base_percent")
    lh_dec = _to_decimal(linehaul_rate, "linehaul_rate") if linehaul_rate is not None else None

    diff = diesel - base
    step_index = math.floor(diff / p_step)
    if not allow_negative and step_index < 0:
        step_index = 0

    fsc_pct_dec = (base_pct + Decimal(step_index) * pct_step).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if not allow_negative and fsc_pct_dec < 0:
        fsc_pct_dec = Decimal("0.00")

    fsc_amount_dec = (lh_dec * (fsc_pct_dec / Decimal("100"))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if lh_dec is not None else None
    all_in_dec = (lh_dec + fsc_amount_dec).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if (lh_dec is not None and fsc_amount_dec is not None) else None

    min_p = base + Decimal(step_index) * p_step
    max_p = base + Decimal(step_index + 1) * p_step - Decimal("0.001")

    return {
        "doe_diesel_price": float(diesel),
        "base_peg_price": float(base),
        "price_step": float(p_step),
        "percent_step": float(pct_step),
        "step_index": step_index,
        "fsc_percent": float(fsc_pct_dec),
        "bracket_min_price": _round_dec(min_p, 3),
        "bracket_max_price": _round_dec(max_p, 3),
        "linehaul_rate": float(lh_dec) if lh_dec is not None else None,
        "fsc_amount": float(fsc_amount_dec) if fsc_amount_dec is not None else None,
        "all_in_total": float(all_in_dec) if all_in_dec is not None else None,
    }


def generate_peg_schedule(
    *,
    base_peg_price: Number = 1.20,
    max_price: Number = 6.00,
    price_step: Number = 0.06,
    mpg: Number = 6.0,
    rate_step: Optional[Number] = None,
) -> List[Dict[str, Any]]:
    """Generate a complete DOE/EIA diesel FSC peg-scale bracket table."""
    base = _to_decimal(base_peg_price, "base_peg_price")
    maximum = _to_decimal(max_price, "max_price", allow_zero=False)
    p_step = _to_decimal(price_step, "price_step", allow_zero=False)
    fleet_mpg = _to_decimal(mpg, "mpg", allow_zero=False)
    if maximum < base:
        raise ValueError("max_price must be greater than or equal to base_peg_price.")

    r_step = (
        _to_decimal(rate_step, "rate_step", allow_zero=False)
        if rate_step is not None
        else (p_step / fleet_mpg).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
    )

    schedule: List[Dict[str, Any]] = []
    step_index = 0
    while True:
        min_p = base + Decimal(step_index) * p_step
        if min_p > maximum:
            break
        max_p = min_p + p_step - Decimal("0.001")
        schedule.append(
            {
                "step_index": step_index,
                "min_price": _round_dec(min_p, 3),
                "max_price": _round_dec(max_p, 3),
                "fsc_per_mile": _round_dec(Decimal(step_index) * r_step, 4),
            }
        )
        step_index += 1
    return schedule


def calculate_cost_per_mile(
    *,
    loaded_miles: Number,
    deadhead_miles: Number = 0,
    fuel_price_per_gallon: Optional[Number] = None,
    mpg: Number = 6.5,
    fuel_cost: Optional[Number] = None,
    driver_pay_per_mile: Optional[Number] = None,
    driver_loaded_rate: Optional[Number] = None,
    driver_empty_rate: Optional[Number] = None,
    driver_pay_percent: Optional[Number] = None,
    driver_cost: Optional[Number] = None,
    fixed_cost_per_mile: Optional[Number] = None,
    fixed_costs: Optional[Dict[str, Number]] = None,
    maintenance_per_mile: Number = 0,
    tires_per_mile: Number = 0,
    tolls: Number = 0,
    lumper: Number = 0,
    other_trip_costs: Number = 0,
    revenue: Optional[Union[Number, Dict[str, Number]]] = None,
) -> Dict[str, Any]:
    """Calculate comprehensive trucking Cost-Per-Mile (CPM), Break-Even Rate, and Operating Ratio (OR)."""
    loaded = _to_decimal(loaded_miles, "loaded_miles", allow_zero=False)
    deadhead = _to_decimal(deadhead_miles, "deadhead_miles")
    fleet_mpg = _to_decimal(mpg, "mpg", allow_zero=False)
    maint_pm = _to_decimal(maintenance_per_mile, "maintenance_per_mile")
    tires_pm = _to_decimal(tires_per_mile, "tires_per_mile")
    tolls_dec = _to_decimal(tolls, "tolls")
    lumper_dec = _to_decimal(lumper, "lumper")
    other_dec = _to_decimal(other_trip_costs, "other_trip_costs")

    total_miles = loaded + deadhead
    deadhead_pct = _round_dec((deadhead / total_miles) * Decimal("100"), 2)

    gross_rev_dec: Optional[Decimal] = None
    if isinstance(revenue, dict):
        lh = _to_decimal(revenue.get("linehaul", 0), "revenue.linehaul")
        fsc = _to_decimal(revenue.get("fsc", 0), "revenue.fsc")
        acc = _to_decimal(revenue.get("accessorials", 0), "revenue.accessorials")
        gross_rev_dec = (lh + fsc + acc).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif revenue is not None:
        gross_rev_dec = _to_decimal(revenue, "revenue").quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    resolved_fuel_dec = Decimal("0.00")
    gallons_used: Optional[float] = None
    if fuel_cost is not None:
        resolved_fuel_dec = _to_decimal(fuel_cost, "fuel_cost").quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif fuel_price_per_gallon is not None:
        fuel_price_dec = _to_decimal(fuel_price_per_gallon, "fuel_price_per_gallon")
        gallons_dec = total_miles / fleet_mpg
        gallons_used = _round_dec(gallons_dec, 2)
        resolved_fuel_dec = (gallons_dec * fuel_price_dec).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    resolved_driver_dec = Decimal("0.00")
    if driver_cost is not None:
        resolved_driver_dec = _to_decimal(driver_cost, "driver_cost").quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif driver_loaded_rate is not None or driver_empty_rate is not None:
        l_rate = _to_decimal(driver_loaded_rate if driver_loaded_rate is not None else 0, "driver_loaded_rate")
        e_rate = _to_decimal(driver_empty_rate if driver_empty_rate is not None else l_rate, "driver_empty_rate")
        resolved_driver_dec = (loaded * l_rate + deadhead * e_rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif driver_pay_per_mile is not None:
        d_pm = _to_decimal(driver_pay_per_mile, "driver_pay_per_mile")
        resolved_driver_dec = (total_miles * d_pm).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif driver_pay_percent is not None:
        d_pct = _to_decimal(driver_pay_percent, "driver_pay_percent")
        if gross_rev_dec is None:
            raise ValueError("revenue must be provided when using driver_pay_percent.")
        resolved_driver_dec = (gross_rev_dec * (d_pct / Decimal("100"))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    resolved_fixed_dec = Decimal("0.00")
    if fixed_costs is not None:
        period_miles = _to_decimal(fixed_costs.get("period_miles", 0), "fixed_costs.period_miles", allow_zero=False)
        period_total = (
            _to_decimal(fixed_costs.get("truck_payment", 0), "fixed_costs.truck_payment")
            + _to_decimal(fixed_costs.get("insurance", 0), "fixed_costs.insurance")
            + _to_decimal(fixed_costs.get("permits_and_tags", 0), "fixed_costs.permits_and_tags")
            + _to_decimal(fixed_costs.get("eld_and_software", 0), "fixed_costs.eld_and_software")
            + _to_decimal(fixed_costs.get("overhead", 0), "fixed_costs.overhead")
        )
        resolved_fixed_dec = ((period_total / period_miles) * total_miles).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif fixed_cost_per_mile is not None:
        f_pm = _to_decimal(fixed_cost_per_mile, "fixed_cost_per_mile")
        resolved_fixed_dec = (f_pm * total_miles).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    maint_dec = (maint_pm * total_miles).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    tires_dec = (tires_pm * total_miles).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    extras_dec = (tolls_dec + lumper_dec + other_dec).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    total_cost_dec = (
        resolved_fuel_dec + resolved_driver_dec + maint_dec + tires_dec + extras_dec + resolved_fixed_dec
    ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    total_cpm = _round_dec(total_cost_dec / total_miles, 4)
    loaded_cpm = _round_dec(total_cost_dec / loaded, 4)

    profitability: Optional[Dict[str, Any]] = None
    if gross_rev_dec is not None:
        net_profit_dec = (gross_rev_dec - total_cost_dec).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        operating_ratio = _round_dec((total_cost_dec / gross_rev_dec) * Decimal("100"), 2) if gross_rev_dec > 0 else None
        margin_pct = _round_dec((net_profit_dec / gross_rev_dec) * Decimal("100"), 2) if gross_rev_dec > 0 else None
        profitability = {
            "gross_revenue": float(gross_rev_dec),
            "revenue_per_total_mile": _round_dec(gross_rev_dec / total_miles, 4),
            "revenue_per_loaded_mile": _round_dec(gross_rev_dec / loaded, 4),
            "net_profit": float(net_profit_dec),
            "net_profit_per_total_mile": _round_dec(net_profit_dec / total_miles, 4),
            "net_profit_per_loaded_mile": _round_dec(net_profit_dec / loaded, 4),
            "operating_ratio": operating_ratio,
            "margin_percent": margin_pct,
            "break_even_rate_per_loaded_mile": loaded_cpm,
        }

    return {
        "miles": {
            "loaded": float(loaded),
            "deadhead": float(deadhead),
            "total": float(total_miles),
            "deadhead_percent": deadhead_pct,
        },
        "fuel_usage": {
            "mpg": float(fleet_mpg),
            "gallons_used": gallons_used,
            "fuel_price_per_gallon": float(fuel_price_per_gallon) if fuel_price_per_gallon is not None else None,
        },
        "costs": {
            "fuel": float(resolved_fuel_dec),
            "driver": float(resolved_driver_dec),
            "maintenance": float(maint_dec),
            "tires": float(tires_dec),
            "tolls_and_trip_extras": float(extras_dec),
            "fixed": float(resolved_fixed_dec),
            "total": float(total_cost_dec),
        },
        "per_total_mile": {
            "fuel": _round_dec(resolved_fuel_dec / total_miles, 4),
            "driver": _round_dec(resolved_driver_dec / total_miles, 4),
            "maintenance_and_tires": _round_dec((maint_dec + tires_dec) / total_miles, 4),
            "tolls_and_trip_extras": _round_dec(extras_dec / total_miles, 4),
            "fixed": _round_dec(resolved_fixed_dec / total_miles, 4),
            "total_cpm": total_cpm,
        },
        "per_loaded_mile": {
            "total_cpm": loaded_cpm,
        },
        "profitability": profitability,
    }
