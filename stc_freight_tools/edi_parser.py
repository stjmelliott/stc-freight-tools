"""
ANSI X12 Freight EDI Parser & Structural Validator.

Supports Motor Carrier 204 (Load Tender), 214 (Shipment Status),
210 (Freight Invoice), and 990 (Response to Load Tender).

Authored by Strong Tower Consulting, LLC (Forest City, IA, est. 2008)
https://strongtoweronline.com/
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

TRANSACTION_NAMES: Dict[str, str] = {
    "204": "Motor Carrier Load Tender",
    "210": "Motor Carrier Freight Details and Invoice",
    "214": "Transportation Carrier Shipment Status Message",
    "990": "Response to a Load Tender",
    "997": "Functional Acknowledgment",
}

EXPECTED_FUNCTIONAL_IDS: Dict[str, str] = {
    "204": "SM",
    "210": "IM",
    "214": "QM",
    "990": "GF",
    "997": "FA",
}

PAYMENT_METHODS: Dict[str, str] = {
    "PP": "Prepaid (by Seller)",
    "CC": "Collect",
    "TP": "Third Party Pay",
    "PC": "Prepaid but Charged to Customer",
    "MX": "Mixed",
    "PB": "Customer Pick-up/Backhaul",
}

SET_PURPOSE_CODES: Dict[str, str] = {
    "00": "Original",
    "01": "Cancellation",
    "04": "Change",
    "05": "Replace",
    "06": "Confirmation",
}

ENTITY_CODES: Dict[str, str] = {
    "SH": "Shipper",
    "CN": "Consignee",
    "BT": "Bill-to-Party",
    "SF": "Ship From",
    "ST": "Ship To",
    "CA": "Carrier",
    "BY": "Buying Party (Purchaser)",
    "SE": "Selling Party",
    "PF": "Party to Receive Freight Bill",
    "OB": "Ordered By",
    "VN": "Vendor",
}

REFERENCE_QUALIFIERS: Dict[str, str] = {
    "BM": "Bill of Lading Number",
    "PO": "Purchase Order Number",
    "CN": "Carrier Reference Number (PRO)",
    "SI": "Shipper Identifying Number for Shipment",
    "CR": "Customer Reference Number",
    "LO": "Load Planning Number",
    "PU": "Pick-up Number",
    "DO": "Delivery Order Number",
    "MB": "Master Bill of Lading",
    "EQ": "Equipment Number",
    "TN": "Transaction Reference Number",
    "ZZ": "Mutually Defined",
}

DATE_QUALIFIERS: Dict[str, str] = {
    "10": "Requested Ship Date",
    "11": "Shipped Date",
    "37": "Ship Not Before",
    "38": "Ship No Later Than",
    "53": "Deliver Not Before",
    "54": "Deliver No Later Than",
    "64": "Must Respond By",
    "68": "Current Schedule Ship",
    "69": "Scheduled Delivery",
    "70": "Scheduled for Delivery (After and Including)",
    "86": "Actual Pickup Date",
    "17": "Estimated Delivery Date",
    "02": "Delivery Requested",
    "03": "Invoice Date",
}

STOP_REASONS: Dict[str, str] = {
    "LD": "Load",
    "UL": "Unload",
    "CL": "Complete Load",
    "CU": "Complete Unload",
    "PL": "Part Load",
    "PU": "Part Unload",
    "DT": "Drop Trailer",
    "HT": "Hook Trailer",
}

STATUS_CODES: Dict[str, str] = {
    "AA": "Pick-up Appointment",
    "AB": "Delivery Appointment",
    "AF": "Carrier Departed Pick-up Location with Shipment",
    "AG": "Estimated Delivery",
    "CP": "Completed Loading at Pick-up Location",
    "D1": "Completed Unloading at Delivery Location",
    "OA": "Out-Gate",
    "X1": "Arrived at Delivery Location",
    "X2": "Estimated Date and/or Time of Arrival at Consignee",
    "X3": "Arrived at Pick-up Location",
    "X4": "Arrived at Terminal Location",
    "X5": "Arrived at Delivery Location Loading Dock",
    "X6": "En Route to Delivery Location",
    "X8": "Arrived at Pick-up Location Loading Dock",
    "XB": "Shipment Acknowledged",
}

STATUS_REASON_CODES: Dict[str, str] = {
    "NS": "Normal Status",
    "A5": "Weather or Natural Disaster Related",
    "A7": "Mechanical Breakdown",
    "A9": "Accident",
    "AF": "Traffic Congestion",
    "AG": "Driver Hours of Service",
    "B6": "Carrier Delay",
    "BD": "Border Clearance",
    "BH": "Insufficient Time to Complete Delivery",
    "BI": "Consignee Closed",
    "P1": "Processing Delay",
}

CHARGE_CODES: Dict[str, str] = {
    "400": "Freight",
    "FUE": "Fuel Surcharge",
    "FSC": "Fuel Surcharge",
    "DET": "Detention",
    "DTL": "Detention of Trailer (Loading)",
    "DTU": "Detention of Trailer (Unloading)",
    "STP": "Stop-off Charge",
    "LMP": "Lumper / Loading or Unloading Service",
    "LAY": "Layover",
    "TON": "Truck Ordered Not Used (TONU)",
    "ACC": "Accessorial Charge",
    "HAZ": "Hazardous Material Charge",
    "TAR": "Tarping",
    "OVR": "Overweight / Oversize",
}

RESPONSE_ACTIONS: Dict[str, str] = {
    "A": "Accepted",
    "D": "Declined",
    "E": "Conditional / Counter",
}

_INT_RE = re.compile(r"^[+-]?\d+$")


def _elem(elements: List[str], idx: int) -> str:
    if idx < len(elements):
        return elements[idx].strip()
    return ""


def _elem_or_none(elements: List[str], idx: int) -> Optional[str]:
    val = _elem(elements, idx)
    return val if val else None


def _to_number(val: Optional[str]) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        if _INT_RE.match(val.strip()):
            return int(val.strip())
        num = float(val.strip())
        return num
    except ValueError:
        return None


def parse_x12_amount(raw: Optional[str]) -> Optional[float]:
    """Parse an ANSI X12 N2 (implied 2 decimal places) monetary string into dollars."""
    if raw is None:
        return None
    trimmed = str(raw).strip()
    if not trimmed:
        return None
    if "." in trimmed:
        try:
            return round(float(trimmed), 2)
        except ValueError:
            return None
    if not _INT_RE.match(trimmed):
        return None
    return round(int(trimmed) / 100.0, 2)


def detect_delimiters(
    raw_edi: str,
    *,
    element_separator: Optional[str] = None,
    segment_terminator: Optional[str] = None,
    sub_element_separator: Optional[str] = None,
) -> Dict[str, Any]:
    """Detect element, sub-element, and segment delimiters from an ANSI X12 ISA header."""
    if not isinstance(raw_edi, str):
        raise TypeError("EDI input must be a string.")

    cleaned = raw_edi.lstrip("\ufeff").lstrip()
    if not cleaned.startswith("ISA"):
        if element_separator and segment_terminator:
            return {
                "element": element_separator,
                "segment": segment_terminator,
                "sub_element": sub_element_separator or ":",
                "isa_fixed_length_valid": False,
            }
        raise ValueError("Invalid ANSI X12 payload: document must begin with an ISA segment.")

    if len(cleaned) < 4:
        raise ValueError("Invalid ANSI X12 payload: ISA segment is truncated.")

    element = element_separator or cleaned[3]
    if not element or element.isalnum():
        raise ValueError(f'Invalid ISA element separator detected: "{element}".')

    sub_element = sub_element_separator
    segment = segment_terminator
    isa_fixed_length_valid = False

    if len(cleaned) >= 106:
        candidate_isa = cleaned[:105]
        parts = candidate_isa.split(element)
        if len(parts) == 17 and parts[0] == "ISA":
            isa_fixed_length_valid = True
            sub_element = sub_element or cleaned[104]
            segment = segment or cleaned[105]

    if not sub_element or not segment:
        sep_count = 0
        last_sep_idx = -1
        for i in range(3, min(len(cleaned), 250)):
            if cleaned[i] == element:
                sep_count += 1
                if sep_count == 16:
                    last_sep_idx = i
                    break
        if last_sep_idx == -1 or last_sep_idx + 2 >= len(cleaned):
            raise ValueError("Unable to detect ISA delimiters: ISA segment appears incomplete.")
        sub_element = sub_element or cleaned[last_sep_idx + 1]
        segment = segment or cleaned[last_sep_idx + 2]

    if segment == "\r" and "\r\n" in cleaned:
        segment = "\n"

    return {
        "element": element,
        "segment": segment,
        "sub_element": sub_element,
        "isa_fixed_length_valid": isa_fixed_length_valid,
    }


def tokenize_segments(
    raw_edi: str,
    *,
    element_separator: Optional[str] = None,
    segment_terminator: Optional[str] = None,
    sub_element_separator: Optional[str] = None,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Split raw ANSI X12 text into tokenized segments."""
    delimiters = detect_delimiters(
        raw_edi,
        element_separator=element_separator,
        segment_terminator=segment_terminator,
        sub_element_separator=sub_element_separator,
    )
    cleaned = raw_edi.lstrip("\ufeff").strip()

    if delimiters["segment"] == "\n":
        raw_segments = cleaned.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    else:
        raw_segments = cleaned.split(delimiters["segment"])

    segments: List[Dict[str, Any]] = []
    for chunk in raw_segments:
        trimmed = chunk.strip() if delimiters["segment"] == "\n" else chunk.strip("\r\n").strip()
        if not trimmed:
            continue
        elements = trimmed.split(delimiters["element"])
        seg_id = elements[0].strip()
        if not seg_id:
            continue
        segments.append(
            {
                "index": len(segments),
                "id": seg_id,
                "elements": elements,
                "raw": trimmed,
            }
        )

    return delimiters, segments


def _parse_n1_party(seg: Dict[str, Any]) -> Dict[str, Any]:
    el = seg["elements"]
    entity_code = _elem(el, 1)
    return {
        "entity_code": entity_code,
        "entity_description": ENTITY_CODES.get(entity_code),
        "name": _elem_or_none(el, 2),
        "id_qualifier": _elem_or_none(el, 3),
        "id_code": _elem_or_none(el, 4),
        "additional_names": [],
        "address": None,
        "city": None,
        "state": None,
        "postal_code": None,
        "country": None,
        "contacts": [],
    }


def _attach_party_sub_segment(party: Optional[Dict[str, Any]], seg: Dict[str, Any]) -> bool:
    if party is None:
        return False
    el = seg["elements"]
    sid = seg["id"]
    if sid == "N2":
        for idx in (1, 2):
            val = _elem(el, idx)
            if val:
                party["additional_names"].append(val)
        return True
    if sid == "N3":
        line1 = _elem_or_none(el, 1)
        line2 = _elem_or_none(el, 2)
        party["address"] = f"{line1 or ''} {line2}".strip() if line2 else line1
        if line1:
            party["address_line1"] = line1
        if line2:
            party["address_line2"] = line2
        return True
    if sid == "N4":
        party["city"] = _elem_or_none(el, 1)
        party["state"] = _elem_or_none(el, 2)
        party["postal_code"] = _elem_or_none(el, 3)
        party["country"] = _elem_or_none(el, 4)
        return True
    if sid == "G61":
        party["contacts"].append(
            {
                "function_code": _elem_or_none(el, 1),
                "name": _elem_or_none(el, 2),
                "comm_qualifier": _elem_or_none(el, 3),
                "comm_number": _elem_or_none(el, 4),
            }
        )
        return True
    return False


def _parse_l11(seg: Dict[str, Any]) -> Dict[str, Any]:
    el = seg["elements"]
    qualifier = _elem_or_none(el, 2)
    return {
        "reference_id": _elem_or_none(el, 1),
        "qualifier": qualifier,
        "qualifier_description": REFERENCE_QUALIFIERS.get(qualifier) if qualifier else None,
        "description": _elem_or_none(el, 3),
    }


def _parse_n9(seg: Dict[str, Any]) -> Dict[str, Any]:
    el = seg["elements"]
    qualifier = _elem_or_none(el, 1)
    return {
        "qualifier": qualifier,
        "qualifier_description": REFERENCE_QUALIFIERS.get(qualifier) if qualifier else None,
        "reference_id": _elem_or_none(el, 2),
        "description": _elem_or_none(el, 3),
        "date": _elem_or_none(el, 4),
        "time": _elem_or_none(el, 5),
    }


def _parse_g62(seg: Dict[str, Any]) -> Dict[str, Any]:
    el = seg["elements"]
    dq = _elem_or_none(el, 1)
    return {
        "date_qualifier": dq,
        "date_qualifier_description": DATE_QUALIFIERS.get(dq) if dq else None,
        "date": _elem_or_none(el, 2),
        "time_qualifier": _elem_or_none(el, 3),
        "time": _elem_or_none(el, 4),
        "time_code": _elem_or_none(el, 5),
    }


def _parse_l3(seg: Dict[str, Any]) -> Dict[str, Any]:
    el = seg["elements"]
    return {
        "weight": _to_number(_elem_or_none(el, 1)),
        "weight_qualifier": _elem_or_none(el, 2),
        "freight_rate": _to_number(_elem_or_none(el, 3)),
        "rate_qualifier": _elem_or_none(el, 4),
        "charge": parse_x12_amount(_elem_or_none(el, 5)),
        "advances": parse_x12_amount(_elem_or_none(el, 6)),
        "prepaid_amount": parse_x12_amount(_elem_or_none(el, 7)),
        "special_charge_code": _elem_or_none(el, 8),
        "volume": _to_number(_elem_or_none(el, 9)),
        "volume_qualifier": _elem_or_none(el, 10),
        "lading_quantity": _to_number(_elem_or_none(el, 11)),
        "weight_unit_code": _elem_or_none(el, 12),
    }


def _parse_204_body(body_segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "scac": None,
        "shipment_id": None,
        "payment_method_code": None,
        "payment_method": None,
        "purpose_code": None,
        "purpose": None,
        "application_type": None,
        "references": [],
        "dates": [],
        "notes": [],
        "parties": [],
        "stops": [],
        "totals": None,
    }
    current_stop: Optional[Dict[str, Any]] = None
    current_party: Optional[Dict[str, Any]] = None

    for seg in body_segments:
        sid = seg["id"]
        el = seg["elements"]
        if sid == "B2":
            data["scac"] = _elem_or_none(el, 2)
            data["shipment_id"] = _elem_or_none(el, 4)
            pay_code = _elem_or_none(el, 6)
            data["payment_method_code"] = pay_code
            data["payment_method"] = PAYMENT_METHODS.get(pay_code) if pay_code else None
            current_party = None
        elif sid == "B2A":
            purpose_code = _elem_or_none(el, 1)
            data["purpose_code"] = purpose_code
            data["purpose"] = SET_PURPOSE_CODES.get(purpose_code) if purpose_code else None
            data["application_type"] = _elem_or_none(el, 2)
        elif sid == "S5":
            reason_code = _elem_or_none(el, 2)
            current_stop = {
                "stop_sequence": _to_number(_elem_or_none(el, 1)),
                "reason_code": reason_code,
                "reason_description": STOP_REASONS.get(reason_code) if reason_code else None,
                "weight": _to_number(_elem_or_none(el, 3)),
                "weight_unit": _elem_or_none(el, 4),
                "units": _to_number(_elem_or_none(el, 5)),
                "unit_code": _elem_or_none(el, 6),
                "volume": _to_number(_elem_or_none(el, 7)),
                "volume_unit": _elem_or_none(el, 8),
                "references": [],
                "dates": [],
                "notes": [],
                "facility": None,
                "orders": [],
            }
            data["stops"].append(current_stop)
            current_party = None
        elif sid == "N1":
            current_party = _parse_n1_party(seg)
            if current_stop is not None:
                current_stop["facility"] = current_party
            else:
                data["parties"].append(current_party)
        elif sid in ("N2", "N3", "N4", "G61"):
            _attach_party_sub_segment(current_party, seg)
        elif sid == "L11":
            ref = _parse_l11(seg)
            if current_stop is not None:
                current_stop["references"].append(ref)
            else:
                data["references"].append(ref)
        elif sid == "G62":
            dt = _parse_g62(seg)
            if current_stop is not None:
                current_stop["dates"].append(dt)
            else:
                data["dates"].append(dt)
        elif sid == "NTE":
            note = {"qualifier": _elem_or_none(el, 1), "text": _elem_or_none(el, 2)}
            if current_stop is not None:
                current_stop["notes"].append(note)
            else:
                data["notes"].append(note)
        elif sid == "OID" and current_stop is not None:
            current_stop["orders"].append(
                {
                    "reference_id": _elem_or_none(el, 1),
                    "purchase_order_number": _elem_or_none(el, 2),
                    "unit_code": _elem_or_none(el, 4),
                    "quantity": _to_number(_elem_or_none(el, 5)),
                    "weight_unit": _elem_or_none(el, 6),
                    "weight": _to_number(_elem_or_none(el, 7)),
                    "volume_unit": _elem_or_none(el, 8),
                    "volume": _to_number(_elem_or_none(el, 9)),
                }
            )
        elif sid == "L3":
            current_stop = None
            current_party = None
            data["totals"] = _parse_l3(seg)

    return data


def _parse_214_body(body_segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "reference_id": None,
        "shipment_id": None,
        "scac": None,
        "references": [],
        "parties": [],
        "statuses": [],
    }
    current_party: Optional[Dict[str, Any]] = None
    current_lx: Optional[float] = None
    current_status: Optional[Dict[str, Any]] = None

    for seg in body_segments:
        sid = seg["id"]
        el = seg["elements"]
        if sid == "B10":
            data["reference_id"] = _elem_or_none(el, 1)
            data["shipment_id"] = _elem_or_none(el, 2)
            data["scac"] = _elem_or_none(el, 3)
            current_party = None
        elif sid == "L11":
            data["references"].append(_parse_l11(seg))
        elif sid == "N1":
            current_party = _parse_n1_party(seg)
            data["parties"].append(current_party)
        elif sid in ("N2", "N3", "N4", "G61"):
            _attach_party_sub_segment(current_party, seg)
        elif sid == "LX":
            current_lx = _to_number(_elem_or_none(el, 1))
            current_party = None
            current_status = None
        elif sid == "AT7":
            status_code = _elem_or_none(el, 1)
            reason_code = _elem_or_none(el, 2)
            current_status = {
                "assigned_number": current_lx,
                "status_code": status_code,
                "status_description": STATUS_CODES.get(status_code) if status_code else None,
                "reason_code": reason_code,
                "reason_description": STATUS_REASON_CODES.get(reason_code) if reason_code else None,
                "appointment_status_code": _elem_or_none(el, 3),
                "appointment_reason_code": _elem_or_none(el, 4),
                "date": _elem_or_none(el, 5),
                "time": _elem_or_none(el, 6),
                "time_code": _elem_or_none(el, 7),
                "location": None,
                "equipment": None,
                "lading": None,
            }
            data["statuses"].append(current_status)
        elif sid == "MS1" and current_status is not None:
            current_status["location"] = {
                "city": _elem_or_none(el, 1),
                "state": _elem_or_none(el, 2),
                "country": _elem_or_none(el, 3),
                "longitude": _elem_or_none(el, 4),
                "latitude": _elem_or_none(el, 5),
            }
        elif sid == "MS2" and current_status is not None:
            current_status["equipment"] = {
                "scac": _elem_or_none(el, 1),
                "equipment_number": _elem_or_none(el, 2),
                "equipment_description_code": _elem_or_none(el, 3),
            }
        elif sid == "AT8" and current_status is not None:
            current_status["lading"] = {
                "weight_qualifier": _elem_or_none(el, 1),
                "weight_unit_code": _elem_or_none(el, 2),
                "weight": _to_number(_elem_or_none(el, 3)),
                "lading_quantity": _to_number(_elem_or_none(el, 4)),
            }

    return data


def _parse_210_body(body_segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "invoice_number": None,
        "shipment_id": None,
        "payment_method_code": None,
        "payment_method": None,
        "weight_unit_code": None,
        "invoice_date": None,
        "net_amount_due": None,
        "correction_indicator": None,
        "delivery_date": None,
        "scac": None,
        "currency": "USD",
        "references": [],
        "dates": [],
        "parties": [],
        "line_items": [],
        "totals": None,
    }
    current_party: Optional[Dict[str, Any]] = None
    current_line: Optional[Dict[str, Any]] = None

    for seg in body_segments:
        sid = seg["id"]
        el = seg["elements"]
        if sid == "B3":
            data["invoice_number"] = _elem_or_none(el, 2)
            data["shipment_id"] = _elem_or_none(el, 3)
            pay_code = _elem_or_none(el, 4)
            data["payment_method_code"] = pay_code
            data["payment_method"] = PAYMENT_METHODS.get(pay_code) if pay_code else None
            data["weight_unit_code"] = _elem_or_none(el, 5)
            data["invoice_date"] = _elem_or_none(el, 6)
            data["net_amount_due"] = parse_x12_amount(_elem_or_none(el, 7))
            data["correction_indicator"] = _elem_or_none(el, 8)
            data["delivery_date"] = _elem_or_none(el, 9)
            data["scac"] = _elem_or_none(el, 11)
            current_party = None
        elif sid == "C3":
            data["currency"] = _elem_or_none(el, 1) or "USD"
        elif sid == "N9":
            data["references"].append(_parse_n9(seg))
        elif sid == "L11":
            data["references"].append(_parse_l11(seg))
        elif sid == "G62":
            data["dates"].append(_parse_g62(seg))
        elif sid == "N1":
            current_party = _parse_n1_party(seg)
            data["parties"].append(current_party)
        elif sid in ("N2", "N3", "N4", "G61"):
            _attach_party_sub_segment(current_party, seg)
        elif sid == "LX":
            current_party = None
            current_line = {
                "assigned_number": _to_number(_elem_or_none(el, 1)),
                "description": None,
                "commodity_code": None,
                "weight": None,
                "weight_qualifier": None,
                "lading_quantity": None,
                "packaging_form_code": None,
                "freight_rate": None,
                "rate_qualifier": None,
                "charge": None,
                "charge_code": None,
                "charge_code_description": None,
                "charge_description": None,
            }
            data["line_items"].append(current_line)
        elif sid == "L5":
            if current_line is None:
                current_line = {"assigned_number": _to_number(_elem_or_none(el, 1))}
                data["line_items"].append(current_line)
            current_line["description"] = _elem_or_none(el, 2)
            current_line["commodity_code"] = _elem_or_none(el, 3)
        elif sid == "L0":
            if current_line is None:
                current_line = {"assigned_number": _to_number(_elem_or_none(el, 1))}
                data["line_items"].append(current_line)
            current_line["billed_rated_as_quantity"] = _to_number(_elem_or_none(el, 2))
            current_line["billed_rated_as_qualifier"] = _elem_or_none(el, 3)
            current_line["weight"] = _to_number(_elem_or_none(el, 4))
            current_line["weight_qualifier"] = _elem_or_none(el, 5)
            current_line["lading_quantity"] = _to_number(_elem_or_none(el, 8))
            current_line["packaging_form_code"] = _elem_or_none(el, 9)
        elif sid == "L1":
            if current_line is None:
                current_line = {"assigned_number": _to_number(_elem_or_none(el, 1))}
                data["line_items"].append(current_line)
            charge_code = _elem_or_none(el, 8)
            current_line["freight_rate"] = _to_number(_elem_or_none(el, 2))
            current_line["rate_qualifier"] = _elem_or_none(el, 3)
            current_line["charge"] = parse_x12_amount(_elem_or_none(el, 4))
            current_line["charge_code"] = charge_code
            current_line["charge_code_description"] = CHARGE_CODES.get(charge_code) if charge_code else None
            current_line["charge_description"] = _elem_or_none(el, 12)
        elif sid == "L3":
            current_line = None
            current_party = None
            data["totals"] = _parse_l3(seg)

    return data


def _parse_990_body(body_segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "scac": None,
        "shipment_id": None,
        "date": None,
        "action_code": None,
        "action": None,
        "references": [],
        "dates": [],
        "remarks": [],
        "parties": [],
    }
    current_party: Optional[Dict[str, Any]] = None

    for seg in body_segments:
        sid = seg["id"]
        el = seg["elements"]
        if sid == "B1":
            data["scac"] = _elem_or_none(el, 1)
            data["shipment_id"] = _elem_or_none(el, 2)
            data["date"] = _elem_or_none(el, 3)
            action_code = _elem_or_none(el, 4)
            data["action_code"] = action_code
            data["action"] = RESPONSE_ACTIONS.get(action_code) if action_code else None
            current_party = None
        elif sid == "N9":
            data["references"].append(_parse_n9(seg))
        elif sid == "L11":
            data["references"].append(_parse_l11(seg))
        elif sid == "G62":
            data["dates"].append(_parse_g62(seg))
        elif sid == "K1":
            for idx in (1, 2):
                val = _elem(el, idx)
                if val:
                    data["remarks"].append(val)
        elif sid == "N1":
            current_party = _parse_n1_party(seg)
            data["parties"].append(current_party)
        elif sid in ("N2", "N3", "N4", "G61"):
            _attach_party_sub_segment(current_party, seg)

    return data


def _parse_transaction_data(tx_set_id: str, body_segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    if tx_set_id == "204":
        return _parse_204_body(body_segments)
    if tx_set_id == "214":
        return _parse_214_body(body_segments)
    if tx_set_id == "210":
        return _parse_210_body(body_segments)
    if tx_set_id == "990":
        return _parse_990_body(body_segments)
    return {
        "raw_segment_count": len(body_segments),
        "segment_ids": [s["id"] for s in body_segments],
    }


def _validate_transaction_semantics(
    tx: Dict[str, Any],
    errors: List[Dict[str, Any]],
    warnings: List[Dict[str, Any]],
) -> None:
    def add_issue(bucket: List[Dict[str, Any]], code: str, seg_idx: int, seg_id: Optional[str], message: str) -> None:
        bucket.append(
            {
                "code": code,
                "severity": "error" if bucket is errors else "warning",
                "segment_index": seg_idx,
                "segment_id": seg_id,
                "message": message,
            }
        )

    seg_ids = {s["id"] for s in tx["_body_segments"]}
    tx_id = tx["transaction_set_id"]
    data = tx["data"]
    start_idx = tx["_start_index"]

    if tx_id == "204":
        if "B2" not in seg_ids:
            add_issue(errors, "MISSING_B2", start_idx, "204", "EDI 204 Load Tender requires a B2 beginning segment.")
        if "B2A" not in seg_ids:
            add_issue(warnings, "MISSING_B2A", start_idx, "204", "EDI 204 Load Tender is missing a B2A set purpose segment.")
        if not data.get("stops"):
            add_issue(warnings, "MISSING_S5_STOPS", start_idx, "204", "EDI 204 Load Tender contains no S5 stop-off segments.")
    elif tx_id == "214":
        if "B10" not in seg_ids:
            add_issue(errors, "MISSING_B10", start_idx, "214", "EDI 214 Shipment Status requires a B10 beginning segment.")
        if not data.get("statuses"):
            add_issue(warnings, "MISSING_AT7", start_idx, "214", "EDI 214 Shipment Status contains no AT7 status detail segments.")
    elif tx_id == "210":
        if "B3" not in seg_ids:
            add_issue(errors, "MISSING_B3", start_idx, "210", "EDI 210 Freight Invoice requires a B3 beginning segment.")
        net_due = data.get("net_amount_due")
        lines = data.get("line_items") or []
        if net_due is not None and lines:
            charges = [li["charge"] for li in lines if isinstance(li.get("charge"), (int, float))]
            if charges:
                line_sum = round(sum(charges), 2)
                if abs(line_sum - net_due) > 0.01:
                    add_issue(
                        warnings,
                        "INVOICE_LINE_SUM_MISMATCH",
                        start_idx,
                        "210",
                        f"Sum of L1 charges ({line_sum:.2f}) does not equal B307 net amount due ({net_due:.2f}).",
                    )
    elif tx_id == "990":
        if "B1" not in seg_ids:
            add_issue(errors, "MISSING_B1", start_idx, "990", "EDI 990 Response to Load Tender requires a B1 beginning segment.")
        elif not data.get("action_code") or data["action_code"] not in RESPONSE_ACTIONS:
            add_issue(
                errors,
                "INVALID_B1_ACTION",
                start_idx,
                "B1",
                f'EDI 990 B104 action code "{data.get("action_code") or ""}" must be one of A (Accepted), D (Declined), or E (Conditional).',
            )


def parse_edi(
    raw_edi: str,
    *,
    element_separator: Optional[str] = None,
    segment_terminator: Optional[str] = None,
    sub_element_separator: Optional[str] = None,
    include_raw_segments: bool = True,
) -> Dict[str, Any]:
    """Parse and structurally validate an ANSI X12 freight EDI document."""
    errors: List[Dict[str, Any]] = []
    warnings: List[Dict[str, Any]] = []

    def add_issue(bucket: List[Dict[str, Any]], code: str, seg_idx: int, seg_id: Optional[str], message: str) -> None:
        bucket.append(
            {
                "code": code,
                "severity": "error" if bucket is errors else "warning",
                "segment_index": seg_idx,
                "segment_id": seg_id,
                "message": message,
            }
        )

    try:
        delimiters, segments = tokenize_segments(
            raw_edi,
            element_separator=element_separator,
            segment_terminator=segment_terminator,
            sub_element_separator=sub_element_separator,
        )
    except (TypeError, ValueError) as exc:
        add_issue(errors, "ENVELOPE_PARSE_ERROR", 0, "ISA", str(exc))
        return {
            "valid": False,
            "delimiters": None,
            "interchange": None,
            "functional_groups": [],
            "transactions": [],
            "validation": {"valid": False, "errors": errors, "warnings": warnings},
        }

    if not segments:
        add_issue(errors, "EMPTY_DOCUMENT", 0, None, "EDI document contains no segments.")
        return {
            "valid": False,
            "delimiters": delimiters,
            "interchange": None,
            "functional_groups": [],
            "transactions": [],
            "validation": {"valid": False, "errors": errors, "warnings": warnings},
        }

    interchange: Optional[Dict[str, Any]] = None
    functional_groups: List[Dict[str, Any]] = []
    transactions: List[Dict[str, Any]] = []

    current_group: Optional[Dict[str, Any]] = None
    current_tx: Optional[Dict[str, Any]] = None
    iea_seen = False

    for seg in segments:
        sid = seg["id"]
        el = seg["elements"]
        idx = seg["index"]

        if sid == "ISA":
            if interchange is not None:
                add_issue(errors, "MULTIPLE_ISA", idx, "ISA", "Multiple ISA interchange headers in a single payload are not supported.")
                continue
            if len(el) != 17:
                add_issue(errors, "ISA_ELEMENT_COUNT", idx, "ISA", f"ISA segment must contain 16 data elements (found {len(el) - 1}).")
            if not delimiters["isa_fixed_length_valid"]:
                add_issue(warnings, "ISA_NON_FIXED_WIDTH", idx, "ISA", "ISA segment does not strictly follow the 106-character ANSI X12 fixed-width layout.")
            interchange = {
                "authorization_qualifier": _elem(el, 1),
                "authorization_info": _elem(el, 2),
                "security_qualifier": _elem(el, 3),
                "security_info": _elem(el, 4),
                "sender_qualifier": _elem(el, 5),
                "sender_id": _elem(el, 6),
                "receiver_qualifier": _elem(el, 7),
                "receiver_id": _elem(el, 8),
                "date": _elem(el, 9),
                "time": _elem(el, 10),
                "repetition_or_standards_id": _elem(el, 11),
                "version": _elem(el, 12),
                "control_number": _elem(el, 13),
                "raw_control_number": el[13] if len(el) > 13 else "",
                "ack_requested": _elem(el, 14),
                "usage_indicator": _elem(el, 15),
                "sub_element_separator": _elem(el, 16),
                "iea": None,
            }

        elif sid == "GS":
            if interchange is None:
                add_issue(errors, "GS_WITHOUT_ISA", idx, "GS", "GS functional group encountered before ISA header.")
            if current_group is not None:
                add_issue(errors, "UNCLOSED_GS", idx, "GS", f'Previous GS group ({current_group["group_control_number"]}) was not closed by GE.')
            current_group = {
                "functional_id_code": _elem(el, 1),
                "application_sender_code": _elem(el, 2),
                "application_receiver_code": _elem(el, 3),
                "date": _elem(el, 4),
                "time": _elem(el, 5),
                "group_control_number": _elem(el, 6),
                "responsible_agency_code": _elem(el, 7),
                "version": _elem(el, 8),
                "ge": None,
                "transactions": [],
                "_seen_tx_controls": set(),
            }
            functional_groups.append(current_group)

        elif sid == "ST":
            if current_group is None:
                add_issue(errors, "ST_WITHOUT_GS", idx, "ST", "ST transaction header encountered outside of a GS/GE functional group.")
            if current_tx is not None:
                add_issue(errors, "UNCLOSED_ST", idx, "ST", f'Previous ST transaction ({current_tx["control_number"]}) was not closed by SE.')

            tx_set_id = _elem(el, 1)
            tx_control = _elem(el, 2)

            if current_group is not None:
                if tx_control in current_group["_seen_tx_controls"]:
                    add_issue(
                        errors,
                        "DUPLICATE_ST_CONTROL_NUMBER",
                        idx,
                        "ST",
                        f'Duplicate ST02 control number "{tx_control}" within GS group "{current_group["group_control_number"]}".',
                    )
                current_group["_seen_tx_controls"].add(tx_control)

                expected_gs_id = EXPECTED_FUNCTIONAL_IDS.get(tx_set_id)
                if expected_gs_id and current_group["functional_id_code"] != expected_gs_id:
                    add_issue(
                        warnings,
                        "GS_ST_FUNCTIONAL_ID_MISMATCH",
                        idx,
                        "ST",
                        f'Transaction set {tx_set_id} typically belongs in GS01="{expected_gs_id}", found "{current_group["functional_id_code"]}".',
                    )

            current_tx = {
                "transaction_set_id": tx_set_id,
                "transaction_name": TRANSACTION_NAMES.get(tx_set_id, "Unknown X12 Transaction Set"),
                "control_number": tx_control,
                "implementation_reference": _elem_or_none(el, 3),
                "segment_count_reported": None,
                "segment_count_actual": 1,
                "se_control_number": None,
                "data": None,
                "_start_index": idx,
                "_body_segments": [],
                "_all_segments": [seg],
            }

        elif sid == "SE":
            if current_tx is None:
                add_issue(errors, "ORPHAN_SE", idx, "SE", "SE segment encountered without a matching ST header.")
                continue
            current_tx["segment_count_actual"] += 1
            current_tx["_all_segments"].append(seg)

            reported_count = _to_number(_elem_or_none(el, 1))
            se_control = _elem(el, 2)
            current_tx["segment_count_reported"] = reported_count
            current_tx["se_control_number"] = se_control

            if reported_count is None or reported_count != current_tx["segment_count_actual"]:
                add_issue(
                    errors,
                    "SE_SEGMENT_COUNT_MISMATCH",
                    idx,
                    "SE",
                    f'SE01 reported {_elem(el, 1) or "empty"} segments, but actual transaction set contains {current_tx["segment_count_actual"]} segments (inclusive of ST and SE).',
                )
            if se_control != current_tx["control_number"]:
                add_issue(
                    errors,
                    "ST_SE_CONTROL_MISMATCH",
                    idx,
                    "SE",
                    f'SE02 control number "{se_control}" does not match ST02 "{current_tx["control_number"]}".',
                )

            current_tx["data"] = _parse_transaction_data(current_tx["transaction_set_id"], current_tx["_body_segments"])
            _validate_transaction_semantics(current_tx, errors, warnings)

            finalized_tx: Dict[str, Any] = {
                "transaction_set_id": current_tx["transaction_set_id"],
                "transaction_name": current_tx["transaction_name"],
                "control_number": current_tx["control_number"],
                "implementation_reference": current_tx["implementation_reference"],
                "segment_count_reported": current_tx["segment_count_reported"],
                "segment_count_actual": current_tx["segment_count_actual"],
                "data": current_tx["data"],
            }
            if include_raw_segments:
                finalized_tx["segments"] = [
                    {"id": s["id"], "elements": s["elements"][1:]} for s in current_tx["_all_segments"]
                ]

            if current_group is not None:
                current_group["transactions"].append(finalized_tx)
            transactions.append(finalized_tx)
            current_tx = None

        elif sid == "GE":
            if current_tx is not None:
                add_issue(errors, "UNCLOSED_ST_BEFORE_GE", idx, "GE", f'ST transaction ({current_tx["control_number"]}) was not closed before GE.')
                current_tx = None
            if current_group is None:
                add_issue(errors, "ORPHAN_GE", idx, "GE", "GE segment encountered without a matching GS header.")
                continue

            reported_tx_count = _to_number(_elem_or_none(el, 1))
            ge_control = _elem(el, 2)
            current_group["ge"] = {
                "transaction_set_count": reported_tx_count,
                "group_control_number": ge_control,
            }
            if reported_tx_count is None or reported_tx_count != len(current_group["transactions"]):
                add_issue(
                    errors,
                    "GE_TRANSACTION_COUNT_MISMATCH",
                    idx,
                    "GE",
                    f'GE01 reported {_elem(el, 1) or "empty"} transaction sets, but group contains {len(current_group["transactions"])}.',
                )
            if ge_control != current_group["group_control_number"]:
                add_issue(
                    errors,
                    "GS_GE_CONTROL_MISMATCH",
                    idx,
                    "GE",
                    f'GE02 group control number "{ge_control}" does not match GS06 "{current_group["group_control_number"]}".',
                )
            current_group.pop("_seen_tx_controls", None)
            current_group = None

        elif sid == "IEA":
            if current_tx is not None:
                add_issue(errors, "UNCLOSED_ST_BEFORE_IEA", idx, "IEA", f'ST transaction ({current_tx["control_number"]}) was not closed before IEA.')
                current_tx = None
            if current_group is not None:
                add_issue(errors, "UNCLOSED_GS_BEFORE_IEA", idx, "IEA", f'GS group ({current_group["group_control_number"]}) was not closed before IEA.')
                current_group.pop("_seen_tx_controls", None)
                current_group = None
            if interchange is None:
                add_issue(errors, "ORPHAN_IEA", idx, "IEA", "IEA trailer encountered without an ISA header.")
                continue

            iea_seen = True
            reported_group_count = _to_number(_elem_or_none(el, 1))
            iea_control = _elem(el, 2)
            interchange["iea"] = {
                "functional_group_count": reported_group_count,
                "control_number": iea_control,
            }
            if reported_group_count is None or reported_group_count != len(functional_groups):
                add_issue(
                    errors,
                    "IEA_GROUP_COUNT_MISMATCH",
                    idx,
                    "IEA",
                    f'IEA01 reported {_elem(el, 1) or "empty"} functional groups, but interchange contains {len(functional_groups)}.',
                )
            if iea_control != interchange["control_number"]:
                add_issue(
                    errors,
                    "ISA_IEA_CONTROL_MISMATCH",
                    idx,
                    "IEA",
                    f'IEA02 control number "{iea_control}" does not match ISA13 "{interchange["control_number"]}".',
                )

        else:
            if current_tx is not None:
                current_tx["segment_count_actual"] += 1
                current_tx["_body_segments"].append(seg)
                current_tx["_all_segments"].append(seg)
            else:
                add_issue(
                    errors,
                    "SEGMENT_OUTSIDE_TRANSACTION",
                    idx,
                    sid,
                    f'Segment "{sid}" found outside of an ST/SE transaction set.',
                )

    if current_tx is not None:
        add_issue(errors, "MISSING_SE", len(segments) - 1, "SE", f'ST transaction ({current_tx["control_number"]}) is missing a closing SE segment.')
    if current_group is not None:
        add_issue(errors, "MISSING_GE", len(segments) - 1, "GE", f'GS functional group ({current_group["group_control_number"]}) is missing a closing GE segment.')
        current_group.pop("_seen_tx_controls", None)
    if interchange is not None and not iea_seen:
        add_issue(errors, "MISSING_IEA", len(segments) - 1, "IEA", "ISA interchange is missing a closing IEA trailer.")

    valid = len(errors) == 0
    return {
        "valid": valid,
        "delimiters": {
            "element": delimiters["element"],
            "segment": delimiters["segment"],
            "sub_element": delimiters["sub_element"],
        },
        "interchange": interchange,
        "functional_groups": functional_groups,
        "transactions": transactions,
        "validation": {
            "valid": valid,
            "errors": errors,
            "warnings": warnings,
        },
    }


def validate_edi(
    raw_edi: str,
    *,
    element_separator: Optional[str] = None,
    segment_terminator: Optional[str] = None,
    sub_element_separator: Optional[str] = None,
) -> Dict[str, Any]:
    """Validate an ANSI X12 document and return a concise structural & semantic report."""
    parsed = parse_edi(
        raw_edi,
        element_separator=element_separator,
        segment_terminator=segment_terminator,
        sub_element_separator=sub_element_separator,
        include_raw_segments=False,
    )
    interchange = parsed["interchange"]
    return {
        "valid": parsed["validation"]["valid"],
        "interchange_control_number": interchange["control_number"] if interchange else None,
        "functional_group_count": len(parsed["functional_groups"]),
        "transaction_count": len(parsed["transactions"]),
        "transaction_sets": [
            {
                "transaction_set_id": tx["transaction_set_id"],
                "control_number": tx["control_number"],
                "segment_count_reported": tx["segment_count_reported"],
                "segment_count_actual": tx["segment_count_actual"],
            }
            for tx in parsed["transactions"]
        ],
        "errors": parsed["validation"]["errors"],
        "warnings": parsed["validation"]["warnings"],
    }
