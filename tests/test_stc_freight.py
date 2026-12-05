"""
Zero-dependency unit & CLI test suite for stc_freight_tools (Python).

Run with: python -m unittest discover -s tests
"""

from __future__ import annotations

import json
import subprocess
import sys
import unittest

from stc_freight_tools import (
    calculate_cost_per_mile,
    calculate_fsc,
    calculate_percent_fsc,
    generate_peg_schedule,
    parse_edi,
    parse_x12_amount,
    validate_edi,
)


def make_isa(control_number: str = "000000101", terminator: str = "~") -> str:
    cn = str(control_number).zfill(9)
    sender = "HEARTLANDLOG".ljust(15)
    receiver = "MWFL".ljust(15)
    isa = f"ISA*00*          *00*          *ZZ*{sender}*02*{receiver}*261204*1430*U*00401*{cn}*0*P*:{terminator}"
    assert len(isa) == 106, f"Expected 106-char ISA, got {len(isa)}"
    return isa


SAMPLE_204 = "\n".join(
    [
        make_isa("000000204"),
        "GS*SM*HEARTLANDLOG*MWFL*20261204*1430*20401*X*004010~",
        "ST*204*0001~",
        "B2**MWFL**LOAD-90841**PP~",
        "B2A*00*LT~",
        "L11*BOL-772104*BM*Master BOL~",
        "L11*PO-55412*PO~",
        "G62*64*20261204*1*1630*CT~",
        "NTE*DEL*Call consignee 2 hours prior to arrival~",
        "N1*BT*HEARTLAND LOGISTICS INC*93*HLOG-01~",
        "N3*400 COMMERCE BLVD~",
        "N4*FOREST CITY*IA*50436*US~",
        "S5*1*LD*42000*L*24*PLT*1800*E~",
        "L11*PU-1009*PU~",
        "G62*37*20261205*I*0800*CT~",
        "G62*38*20261205*K*1200*CT~",
        "N1*SF*PRAIRIE MANUFACTURING CO*93*PMC-IA1~",
        "N3*1200 INDUSTRIAL PKWY~",
        "N4*CEDAR RAPIDS*IA*52404*US~",
        "G61*IC*DISPATCH DESK*TE*3195550100~",
        "OID*ORD-881*PO-55412**PLT*24*L*42000~",
        "S5*2*UL*42000*L*24*PLT*1800*E~",
        "G62*53*20261206*G*0700*CT~",
        "G62*54*20261206*L*1500*CT~",
        "N1*ST*GREAT LAKES DISTRIBUTION*93*GLD-IL9~",
        "N3*8800 SOUTH HARLEM AVE~",
        "N4*BRIDGEVIEW*IL*60455*US~",
        "L3*42000*G*2.65*PM*185500***400***24*L~",
        "SE*27*0001~",
        "GE*1*20401~",
        "IEA*1*000000204~",
    ]
)

SAMPLE_214 = "\n".join(
    [
        make_isa("000000214"),
        "GS*QM*MWFL*HEARTLANDLOG*20261205*0915*21401*X*004010~",
        "ST*214*0001~",
        "B10*PRO-441209*LOAD-90841*MWFL~",
        "L11*BOL-772104*BM~",
        "N1*SH*PRAIRIE MANUFACTURING CO~",
        "N4*CEDAR RAPIDS*IA*52404*US~",
        "LX*1~",
        "AT7*X3*NS***20261205*0815*CT~",
        "MS1*CEDAR RAPIDS*IA*US~",
        "MS2*MWFL*TRL53104*TL~",
        "AT8*G*L*42000*24~",
        "LX*2~",
        "AT7*AF*NS***20261205*0910*CT~",
        "MS1*CEDAR RAPIDS*IA*US~",
        "SE*14*0001~",
        "GE*1*21401~",
        "IEA*1*000000214~",
    ]
)

SAMPLE_210 = "\n".join(
    [
        make_isa("000000210"),
        "GS*IM*MWFL*HEARTLANDLOG*20261207*1100*21001*X*004010~",
        "ST*210*0001~",
        "B3**INV-2026-8841*LOAD-90841*PP*L*20261207*214250**20261206**MWFL~",
        "C3*USD~",
        "N9*BM*BOL-772104~",
        "G62*86*20261205~",
        "N1*BT*HEARTLAND LOGISTICS INC*93*HLOG-01~",
        "N4*FOREST CITY*IA*50436*US~",
        "LX*1~",
        "L5*1*MACHINERY PARTS*35100~",
        "L0*1*700*DM*42000*G***24*PLT~",
        "L1*1*2.65*PM*185500****400****LINEHAUL FREIGHT~",
        "LX*2~",
        "L1*2*0.4107*PM*28750****FUE****DOE FUEL SURCHARGE~",
        "L3*42000*G***214250******24*L~",
        "SE*15*0001~",
        "GE*1*21001~",
        "IEA*1*000000210~",
    ]
)

SAMPLE_990 = "\n".join(
    [
        make_isa("000000990"),
        "GS*GF*MWFL*HEARTLANDLOG*20261204*1445*99001*X*004010~",
        "ST*990*0001~",
        "B1*MWFL*LOAD-90841*20261204*A~",
        "N9*CN*PRO-441209~",
        "K1*TENDER ACCEPTED - DRIVER ASSIGNED~",
        "SE*5*0001~",
        "GE*1*99001~",
        "IEA*1*000000990~",
    ]
)


class TestEdiParser(unittest.TestCase):
    def test_parse_x12_amount(self) -> None:
        self.assertEqual(parse_x12_amount("185500"), 1855.0)
        self.assertEqual(parse_x12_amount("-2500"), -25.0)
        self.assertEqual(parse_x12_amount("0"), 0.0)
        self.assertEqual(parse_x12_amount("2142.50"), 2142.5)
        self.assertIsNone(parse_x12_amount(""))

    def test_parse_204_load_tender(self) -> None:
        res = parse_edi(SAMPLE_204)
        self.assertTrue(res["valid"])
        self.assertEqual(res["validation"]["errors"], [])
        self.assertEqual(res["validation"]["warnings"], [])
        self.assertEqual(res["interchange"]["sender_id"], "HEARTLANDLOG")
        self.assertEqual(res["interchange"]["receiver_id"], "MWFL")
        self.assertEqual(len(res["transactions"]), 1)

        tx = res["transactions"][0]
        self.assertEqual(tx["transaction_set_id"], "204")
        self.assertEqual(tx["segment_count_actual"], 27)
        self.assertEqual(tx["data"]["scac"], "MWFL")
        self.assertEqual(tx["data"]["shipment_id"], "LOAD-90841")
        self.assertEqual(tx["data"]["payment_method_code"], "PP")
        self.assertEqual(tx["data"]["purpose"], "Original")
        self.assertEqual(len(tx["data"]["stops"]), 2)
        self.assertEqual(tx["data"]["stops"][0]["facility"]["city"], "CEDAR RAPIDS")
        self.assertEqual(tx["data"]["stops"][0]["facility"]["contacts"][0]["comm_number"], "3195550100")
        self.assertEqual(tx["data"]["stops"][1]["facility"]["city"], "BRIDGEVIEW")
        self.assertEqual(tx["data"]["totals"]["charge"], 1855.0)

    def test_parse_214_shipment_status(self) -> None:
        res = parse_edi(SAMPLE_214)
        self.assertTrue(res["valid"])
        tx = res["transactions"][0]
        self.assertEqual(tx["transaction_set_id"], "214")
        self.assertEqual(tx["data"]["reference_id"], "PRO-441209")
        self.assertEqual(len(tx["data"]["statuses"]), 2)
        self.assertEqual(tx["data"]["statuses"][0]["status_code"], "X3")
        self.assertEqual(tx["data"]["statuses"][0]["equipment"]["equipment_number"], "TRL53104")
        self.assertEqual(tx["data"]["statuses"][1]["status_code"], "AF")

    def test_parse_210_freight_invoice(self) -> None:
        res = parse_edi(SAMPLE_210)
        self.assertTrue(res["valid"])
        self.assertEqual(res["validation"]["warnings"], [])
        tx = res["transactions"][0]
        self.assertEqual(tx["transaction_set_id"], "210")
        self.assertEqual(tx["data"]["invoice_number"], "INV-2026-8841")
        self.assertEqual(tx["data"]["net_amount_due"], 2142.5)
        self.assertEqual(len(tx["data"]["line_items"]), 2)
        self.assertEqual(tx["data"]["line_items"][0]["charge"], 1855.0)
        self.assertEqual(tx["data"]["line_items"][1]["charge"], 287.5)

    def test_parse_990_response(self) -> None:
        res = parse_edi(SAMPLE_990)
        self.assertTrue(res["valid"])
        tx = res["transactions"][0]
        self.assertEqual(tx["transaction_set_id"], "990")
        self.assertEqual(tx["data"]["action_code"], "A")
        self.assertEqual(tx["data"]["action"], "Accepted")
        self.assertEqual(tx["data"]["references"][0]["reference_id"], "PRO-441209")

    def test_structural_validation_errors(self) -> None:
        broken = "".join(
            [
                make_isa("000000500"),
                "GS*GF*MWFL*HEARTLANDLOG*20261204*1445*99001*X*004010~",
                "ST*990*0001~",
                "B1*MWFL*LOAD-90841*20261204*A~",
                "SE*99*0002~",
                "GE*2*99099~",
                "IEA*3*000000501~",
            ]
        )
        rep = validate_edi(broken)
        self.assertFalse(rep["valid"])
        codes = {e["code"] for e in rep["errors"]}
        self.assertIn("SE_SEGMENT_COUNT_MISMATCH", codes)
        self.assertIn("ST_SE_CONTROL_MISMATCH", codes)
        self.assertIn("GE_TRANSACTION_COUNT_MISMATCH", codes)
        self.assertIn("GS_GE_CONTROL_MISMATCH", codes)
        self.assertIn("IEA_GROUP_COUNT_MISMATCH", codes)
        self.assertIn("ISA_IEA_CONTROL_MISMATCH", codes)

    def test_duplicate_st_invalid_990_and_210_warning(self) -> None:
        dup990 = "".join(
            [
                make_isa("000000600"),
                "GS*GF*MWFL*HEARTLANDLOG*20261204*1445*10*X*004010~",
                "ST*990*0001~",
                "B1*MWFL*LOAD-1*20261204*Z~",
                "SE*3*0001~",
                "ST*990*0001~",
                "B1*MWFL*LOAD-2*20261204*D~",
                "SE*3*0001~",
                "GE*2*10~",
                "IEA*1*000000600~",
            ]
        )
        rep = validate_edi(dup990)
        self.assertFalse(rep["valid"])
        codes = {e["code"] for e in rep["errors"]}
        self.assertIn("INVALID_B1_ACTION", codes)
        self.assertIn("DUPLICATE_ST_CONTROL_NUMBER", codes)

        bad_210 = SAMPLE_210.replace("*214250**20261206", "*220000**20261206")
        rep_210 = validate_edi(bad_210)
        self.assertTrue(rep_210["valid"])
        self.assertTrue(any(w["code"] == "INVOICE_LINE_SUM_MISMATCH" for w in rep_210["warnings"]))

    def test_newline_delimited_edi(self) -> None:
        nl_990 = "\n".join(
            [
                make_isa("000000777", "\n").rstrip("\n"),
                "GS*GF*MWFL*HEARTLANDLOG*20261204*1445*77*X*004010",
                "ST*990*0001",
                "B1*MWFL*LOAD-777*20261204*D",
                "K1*NO CAPACITY AVAILABLE",
                "SE*4*0001",
                "GE*1*77",
                "IEA*1*000000777",
            ]
        )
        res = parse_edi(nl_990)
        self.assertTrue(res["valid"])
        self.assertEqual(res["transactions"][0]["data"]["action"], "Declined")


class TestFscAndCpm(unittest.TestCase):
    def test_fsc_continuous_mode(self) -> None:
        res = calculate_fsc(
            doe_diesel_price=3.90,
            base_peg_price=1.20,
            mpg=6.0,
            miles=800,
            linehaul_per_mile=2.50,
        )
        self.assertEqual(res["mode"], "continuous")
        self.assertEqual(res["fsc_per_mile"], 0.45)
        self.assertEqual(res["total_fsc"], 360.0)
        self.assertEqual(res["total_linehaul"], 2000.0)
        self.assertEqual(res["all_in_total"], 2360.0)
        self.assertEqual(res["all_in_per_mile"], 2.95)
        self.assertEqual(res["effective_fsc_percent_of_linehaul"], 18.0)

    def test_fsc_bracket_boundaries_no_float_drift(self) -> None:
        b1 = calculate_fsc(doe_diesel_price=1.38, base_peg_price=1.20, mpg=6.0, price_step=0.06, rate_step=0.01)
        self.assertEqual(b1["bracket"]["step_index"], 3)
        self.assertEqual(b1["fsc_per_mile"], 0.03)
        self.assertEqual(b1["bracket"]["min_price"], 1.38)
        self.assertEqual(b1["bracket"]["max_price"], 1.439)

        b2 = calculate_fsc(doe_diesel_price=3.659, base_peg_price=1.20, mpg=6.0, price_step=0.06, rate_step=0.01)
        self.assertEqual(b2["bracket"]["step_index"], 40)
        self.assertEqual(b2["fsc_per_mile"], 0.40)

        b3 = calculate_fsc(doe_diesel_price=3.66, base_peg_price=1.20, mpg=6.0, price_step=0.06, rate_step=0.01)
        self.assertEqual(b3["bracket"]["step_index"], 41)
        self.assertEqual(b3["fsc_per_mile"], 0.41)

        below = calculate_fsc(doe_diesel_price=1.05, base_peg_price=1.20, price_step=0.06)
        self.assertEqual(below["fsc_per_mile"], 0.0)

        neg = calculate_fsc(doe_diesel_price=1.08, base_peg_price=1.20, mpg=6.0, allow_negative=True)
        self.assertEqual(neg["fsc_per_mile"], -0.02)

    def test_percent_fsc_and_peg_schedule(self) -> None:
        pct = calculate_percent_fsc(
            doe_diesel_price=3.70,
            base_peg_price=1.20,
            price_step=0.05,
            percent_step=0.5,
            linehaul_rate=1000,
        )
        self.assertEqual(pct["step_index"], 50)
        self.assertEqual(pct["fsc_percent"], 25.0)
        self.assertEqual(pct["fsc_amount"], 250.0)
        self.assertEqual(pct["all_in_total"], 1250.0)

        table = generate_peg_schedule(base_peg_price=1.20, max_price=1.50, price_step=0.06, mpg=6.0)
        self.assertEqual(len(table), 6)
        self.assertEqual(table[0], {"step_index": 0, "min_price": 1.2, "max_price": 1.259, "fsc_per_mile": 0.0})
        self.assertEqual(table[5], {"step_index": 5, "min_price": 1.5, "max_price": 1.559, "fsc_per_mile": 0.05})

    def test_cost_per_mile_and_operating_ratio(self) -> None:
        cpm = calculate_cost_per_mile(
            loaded_miles=500,
            deadhead_miles=50,
            fuel_price_per_gallon=3.85,
            mpg=6.5,
            driver_loaded_rate=0.65,
            driver_empty_rate=0.55,
            fixed_costs={
                "truck_payment": 2200,
                "insurance": 1100,
                "permits_and_tags": 200,
                "eld_and_software": 150,
                "overhead": 850,
                "period_miles": 10000,
            },
            maintenance_per_mile=0.16,
            tires_per_mile=0.04,
            tolls=45,
            revenue={"linehaul": 1450, "fsc": 225, "accessorials": 75},
        )
        self.assertEqual(cpm["miles"]["total"], 550.0)
        self.assertEqual(cpm["miles"]["deadhead_percent"], 9.09)
        self.assertEqual(cpm["costs"]["fuel"], 325.77)
        self.assertEqual(cpm["costs"]["driver"], 352.5)
        self.assertEqual(cpm["costs"]["fixed"], 247.5)
        self.assertEqual(cpm["costs"]["total"], 1080.77)
        self.assertEqual(cpm["per_total_mile"]["total_cpm"], 1.965)
        self.assertEqual(cpm["per_loaded_mile"]["total_cpm"], 2.1615)
        self.assertEqual(cpm["profitability"]["gross_revenue"], 1750.0)
        self.assertEqual(cpm["profitability"]["net_profit"], 669.23)
        self.assertEqual(cpm["profitability"]["operating_ratio"], 61.76)
        self.assertEqual(cpm["profitability"]["margin_percent"], 38.24)
        self.assertEqual(cpm["profitability"]["break_even_rate_per_loaded_mile"], 2.1615)

    def test_python_cli_invocation(self) -> None:
        proc = subprocess.run(
            [sys.executable, "-m", "stc_freight_tools.cli", "edi", "validate", "-", "--compact"],
            input=SAMPLE_204,
            text=True,
            capture_output=True,
            check=True,
        )
        data = json.loads(proc.stdout)
        self.assertTrue(data["valid"])
        self.assertEqual(data["transaction_count"], 1)


if __name__ == "__main__":
    unittest.main()
