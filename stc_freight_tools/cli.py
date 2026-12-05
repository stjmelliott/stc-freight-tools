"""
Command-line interface for stc-freight-tools (Python).

Authored by Strong Tower Consulting, LLC (Forest City, IA, est. 2008)
https://strongtoweronline.com/
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List, Optional

from . import __version__
from .edi_parser import parse_edi, validate_edi
from .fsc import calculate_cost_per_mile, calculate_fsc, generate_peg_schedule


def _read_source(source: str) -> str:
    if source == "-":
        return sys.stdin.read()
    return Path(source).read_text(encoding="utf-8")


def _dump(payload: object, compact: bool = False) -> None:
    if compact:
        print(json.dumps(payload, separators=(",", ":")))
    else:
        print(json.dumps(payload, indent=2))


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="stc-freight",
        description="Strong Tower Consulting, LLC freight EDI & DOE FSC toolkit (https://strongtoweronline.com/)",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command")

    p_edi = sub.add_parser("edi", help="Parse or validate ANSI X12 204/214/210/990 EDI")
    edi_sub = p_edi.add_subparsers(dest="edi_action")
    for action in ("parse", "validate"):
        pa = edi_sub.add_parser(action)
        pa.add_argument("source", help='Path to EDI file or "-" for stdin')
        pa.add_argument("--compact", action="store_true", help="Emit single-line JSON")

    p_fsc = sub.add_parser("fsc", help="Calculate DOE/EIA diesel fuel surcharge")
    p_fsc.add_argument("--diesel", type=float, required=True)
    p_fsc.add_argument("--base", type=float, default=1.20)
    p_fsc.add_argument("--mpg", type=float, default=6.0)
    p_fsc.add_argument("--step", type=float, default=None)
    p_fsc.add_argument("--rate-step", type=float, default=None)
    p_fsc.add_argument("--miles", type=float, default=None)
    p_fsc.add_argument("--linehaul", type=float, default=None)
    p_fsc.add_argument("--compact", action="store_true")

    p_tbl = sub.add_parser("fsc-table", help="Generate DOE FSC peg-scale table")
    p_tbl.add_argument("--base", type=float, default=1.20)
    p_tbl.add_argument("--max", dest="max_price", type=float, default=6.00)
    p_tbl.add_argument("--step", type=float, default=0.06)
    p_tbl.add_argument("--mpg", type=float, default=6.0)
    p_tbl.add_argument("--rate-step", type=float, default=None)
    p_tbl.add_argument("--compact", action="store_true")

    p_cpm = sub.add_parser("cpm", help="Calculate trucking Cost-Per-Mile and Operating Ratio")
    p_cpm.add_argument("--loaded", type=float, required=True)
    p_cpm.add_argument("--deadhead", type=float, default=0.0)
    p_cpm.add_argument("--diesel", type=float, default=None)
    p_cpm.add_argument("--mpg", type=float, default=6.5)
    p_cpm.add_argument("--driver-cpm", type=float, default=None)
    p_cpm.add_argument("--fixed-cpm", type=float, default=0.0)
    p_cpm.add_argument("--maint-cpm", type=float, default=0.0)
    p_cpm.add_argument("--tires-cpm", type=float, default=0.0)
    p_cpm.add_argument("--tolls", type=float, default=0.0)
    p_cpm.add_argument("--revenue", type=float, default=None)
    p_cpm.add_argument("--compact", action="store_true")

    args = parser.parse_args(argv)

    if args.command == "edi":
        raw = _read_source(args.source)
        if args.edi_action == "parse":
            res = parse_edi(raw)
            _dump(res, args.compact)
            return 0 if res["valid"] else 1
        if args.edi_action == "validate":
            rep = validate_edi(raw)
            _dump(rep, args.compact)
            return 0 if rep["valid"] else 1
        p_edi.print_help()
        return 1

    if args.command == "fsc":
        res = calculate_fsc(
            doe_diesel_price=args.diesel,
            base_peg_price=args.base,
            mpg=args.mpg,
            price_step=args.step,
            rate_step=args.rate_step,
            miles=args.miles,
            linehaul_rate=args.linehaul,
        )
        _dump(res, args.compact)
        return 0

    if args.command == "fsc-table":
        tbl = generate_peg_schedule(
            base_peg_price=args.base,
            max_price=args.max_price,
            price_step=args.step,
            mpg=args.mpg,
            rate_step=args.rate_step,
        )
        _dump(tbl, args.compact)
        return 0

    if args.command == "cpm":
        res = calculate_cost_per_mile(
            loaded_miles=args.loaded,
            deadhead_miles=args.deadhead,
            fuel_price_per_gallon=args.diesel,
            mpg=args.mpg,
            driver_pay_per_mile=args.driver_cpm,
            fixed_cost_per_mile=args.fixed_cpm,
            maintenance_per_mile=args.maint_cpm,
            tires_per_mile=args.tires_cpm,
            tolls=args.tolls,
            revenue=args.revenue,
        )
        _dump(res, args.compact)
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
