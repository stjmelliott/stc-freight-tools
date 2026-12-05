/**
 * ANSI X12 Freight EDI Parser & Structural Validator
 * Supports Motor Carrier 204 (Load Tender), 214 (Shipment Status),
 * 210 (Freight Invoice), and 990 (Response to Load Tender).
 *
 * Authored by Strong Tower Consulting, LLC (Forest City, IA, est. 2008)
 * https://strongtoweronline.com/
 */

export const TRANSACTION_NAMES = Object.freeze({
  '204': 'Motor Carrier Load Tender',
  '210': 'Motor Carrier Freight Details and Invoice',
  '214': 'Transportation Carrier Shipment Status Message',
  '990': 'Response to a Load Tender',
  '997': 'Functional Acknowledgment',
});

export const EXPECTED_FUNCTIONAL_IDS = Object.freeze({
  '204': 'SM',
  '210': 'IM',
  '214': 'QM',
  '990': 'GF',
  '997': 'FA',
});

export const PAYMENT_METHODS = Object.freeze({
  PP: 'Prepaid (by Seller)',
  CC: 'Collect',
  TP: 'Third Party Pay',
  PC: 'Prepaid but Charged to Customer',
  MX: 'Mixed',
  PB: 'Customer Pick-up/Backhaul',
});

export const SET_PURPOSE_CODES = Object.freeze({
  '00': 'Original',
  '01': 'Cancellation',
  '04': 'Change',
  '05': 'Replace',
  '06': 'Confirmation',
});

export const ENTITY_CODES = Object.freeze({
  SH: 'Shipper',
  CN: 'Consignee',
  BT: 'Bill-to-Party',
  SF: 'Ship From',
  ST: 'Ship To',
  CA: 'Carrier',
  BY: 'Buying Party (Purchaser)',
  SE: 'Selling Party',
  PF: 'Party to Receive Freight Bill',
  OB: 'Ordered By',
  VN: 'Vendor',
});

export const REFERENCE_QUALIFIERS = Object.freeze({
  BM: 'Bill of Lading Number',
  PO: 'Purchase Order Number',
  CN: 'Carrier Reference Number (PRO)',
  SI: 'Shipper Identifying Number for Shipment',
  CR: 'Customer Reference Number',
  LO: 'Load Planning Number',
  PU: 'Pick-up Number',
  DO: 'Delivery Order Number',
  MB: 'Master Bill of Lading',
  EQ: 'Equipment Number',
  TN: 'Transaction Reference Number',
  ZZ: 'Mutually Defined',
});

export const DATE_QUALIFIERS = Object.freeze({
  '10': 'Requested Ship Date',
  '11': 'Shipped Date',
  '37': 'Ship Not Before',
  '38': 'Ship No Later Than',
  '53': 'Deliver Not Before',
  '54': 'Deliver No Later Than',
  '64': 'Must Respond By',
  '68': 'Current Schedule Ship',
  '69': 'Scheduled Delivery',
  '70': 'Scheduled for Delivery (After and Including)',
  '86': 'Actual Pickup Date',
  '17': 'Estimated Delivery Date',
  '02': 'Delivery Requested',
  '03': 'Invoice Date',
});

export const STOP_REASONS = Object.freeze({
  LD: 'Load',
  UL: 'Unload',
  CL: 'Complete Load',
  CU: 'Complete Unload',
  PL: 'Part Load',
  PU: 'Part Unload',
  DT: 'Drop Trailer',
  HT: 'Hook Trailer',
});

export const STATUS_CODES = Object.freeze({
  AA: 'Pick-up Appointment',
  AB: 'Delivery Appointment',
  AF: 'Carrier Departed Pick-up Location with Shipment',
  AG: 'Estimated Delivery',
  CP: 'Completed Loading at Pick-up Location',
  D1: 'Completed Unloading at Delivery Location',
  OA: 'Out-Gate',
  X1: 'Arrived at Delivery Location',
  X2: 'Estimated Date and/or Time of Arrival at Consignee',
  X3: 'Arrived at Pick-up Location',
  X4: 'Arrived at Terminal Location',
  X5: 'Arrived at Delivery Location Loading Dock',
  X6: 'En Route to Delivery Location',
  X8: 'Arrived at Pick-up Location Loading Dock',
  XB: 'Shipment Acknowledged',
});

export const STATUS_REASON_CODES = Object.freeze({
  NS: 'Normal Status',
  A5: 'Weather or Natural Disaster Related',
  A7: 'Mechanical Breakdown',
  A9: 'Accident',
  AF: 'Traffic Congestion',
  AG: 'Driver Hours of Service',
  B6: 'Carrier Delay',
  BD: 'Border Clearance',
  BH: 'Insufficient Time to Complete Delivery',
  BI: 'Consignee Closed',
  P1: 'Processing Delay',
});

export const CHARGE_CODES = Object.freeze({
  '400': 'Freight',
  FUE: 'Fuel Surcharge',
  FSC: 'Fuel Surcharge',
  DET: 'Detention',
  DTL: 'Detention of Trailer (Loading)',
  DTU: 'Detention of Trailer (Unloading)',
  STP: 'Stop-off Charge',
  LMP: 'Lumper / Loading or Unloading Service',
  LAY: 'Layover',
  TON: 'Truck Ordered Not Used (TONU)',
  ACC: 'Accessorial Charge',
  HAZ: 'Hazardous Material Charge',
  TAR: 'Tarping',
  OVR: 'Overweight / Oversize',
});

export const RESPONSE_ACTIONS = Object.freeze({
  A: 'Accepted',
  D: 'Declined',
  E: 'Conditional / Counter',
});

function toNumber(val) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parse an ANSI X12 N2 (implied 2 decimal places) monetary value into dollars.
 * Example: "145000" -> 1450.00, "-2500" -> -25.00, "1450.50" -> 1450.50.
 *
 * @param {string | undefined} raw
 * @returns {number | null}
 */
export function parseX12Amount(raw) {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.includes('.')) {
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
  }
  if (!/^[+-]?\d+$/.test(trimmed)) return null;
  const cents = Number.parseInt(trimmed, 10);
  return Math.round(cents) / 100;
}

/**
 * Detect element, sub-element, and segment delimiters from an ANSI X12 ISA header.
 *
 * @param {string} rawEdi
 * @param {{ elementSeparator?: string, segmentTerminator?: string, subElementSeparator?: string }} [overrides]
 */
export function detectDelimiters(rawEdi, overrides = {}) {
  if (typeof rawEdi !== 'string') {
    throw new TypeError('EDI input must be a string.');
  }

  const cleaned = rawEdi.replace(/^\uFEFF/, '').trimStart();
  if (!cleaned.startsWith('ISA')) {
    if (overrides.elementSeparator && overrides.segmentTerminator) {
      return {
        element: overrides.elementSeparator,
        segment: overrides.segmentTerminator,
        subElement: overrides.subElementSeparator || ':',
        isaFixedLengthValid: false,
      };
    }
    throw new Error('Invalid ANSI X12 payload: document must begin with an ISA segment.');
  }

  const element = overrides.elementSeparator || cleaned[3];
  if (!element || /[A-Za-z0-9]/.test(element)) {
    throw new Error(`Invalid ISA element separator detected: "${element || ''}".`);
  }

  let subElement = overrides.subElementSeparator;
  let segment = overrides.segmentTerminator;
  let isaFixedLengthValid = false;

  // Standard ANSI X12 ISA is exactly 106 characters (index 104 = ISA16, index 105 = segment terminator).
  if (cleaned.length >= 106) {
    const candidateIsa = cleaned.slice(0, 105);
    const parts = candidateIsa.split(element);
    if (parts.length === 17 && parts[0] === 'ISA') {
      isaFixedLengthValid = true;
      subElement = subElement || cleaned[104];
      segment = segment || cleaned[105];
    }
  }

  // Fallback for non-padded ISA segments: find the 16th element separator.
  if (!subElement || !segment) {
    let sepCount = 0;
    let lastSepIdx = -1;
    for (let i = 3; i < Math.min(cleaned.length, 250); i++) {
      if (cleaned[i] === element) {
        sepCount += 1;
        if (sepCount === 16) {
          lastSepIdx = i;
          break;
        }
      }
    }

    if (lastSepIdx === -1 || lastSepIdx + 2 >= cleaned.length) {
      throw new Error('Unable to detect ISA delimiters: ISA segment appears incomplete.');
    }

    subElement = subElement || cleaned[lastSepIdx + 1];
    segment = segment || cleaned[lastSepIdx + 2];
  }

  // Normalize CRLF segment terminator when \r\n is used as terminator.
  if (segment === '\r' && cleaned.includes('\r\n')) {
    segment = '\n';
  }

  return { element, segment, subElement, isaFixedLengthValid };
}

/**
 * Split raw ANSI X12 text into tokenized segments.
 *
 * @param {string} rawEdi
 * @param {{ elementSeparator?: string, segmentTerminator?: string, subElementSeparator?: string }} [options]
 */
export function tokenizeSegments(rawEdi, options = {}) {
  const delimiters = detectDelimiters(rawEdi, options);
  const cleaned = rawEdi.replace(/^\uFEFF/, '').trim();

  let rawSegments;
  if (delimiters.segment === '\n') {
    rawSegments = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  } else {
    rawSegments = cleaned.split(delimiters.segment);
  }

  const segments = [];
  for (const chunk of rawSegments) {
    const trimmed = delimiters.segment === '\n'
      ? chunk.trim()
      : chunk.replace(/^[\r\n]+|[\r\n]+$/g, '').trim();
    if (!trimmed) continue;

    const elements = trimmed.split(delimiters.element);
    const id = elements[0].trim();
    if (!id) continue;

    segments.push({
      index: segments.length,
      id,
      elements,
      raw: trimmed,
    });
  }

  return { delimiters, segments };
}

function parseN1Party(seg) {
  const entityCode = (seg.elements[1] || '').trim();
  return {
    entityCode,
    entityDescription: ENTITY_CODES[entityCode] || null,
    name: (seg.elements[2] || '').trim() || null,
    idQualifier: (seg.elements[3] || '').trim() || null,
    idCode: (seg.elements[4] || '').trim() || null,
    additionalNames: [],
    address: null,
    city: null,
    state: null,
    postalCode: null,
    country: null,
    contacts: [],
  };
}

function attachPartySubSegment(party, seg) {
  if (!party) return false;
  switch (seg.id) {
    case 'N2': {
      const n2a = (seg.elements[1] || '').trim();
      const n2b = (seg.elements[2] || '').trim();
      if (n2a) party.additionalNames.push(n2a);
      if (n2b) party.additionalNames.push(n2b);
      return true;
    }
    case 'N3': {
      const line1 = (seg.elements[1] || '').trim() || null;
      const line2 = (seg.elements[2] || '').trim() || null;
      party.address = line2 ? `${line1 || ''} ${line2}`.trim() : line1;
      if (line1) party.addressLine1 = line1;
      if (line2) party.addressLine2 = line2;
      return true;
    }
    case 'N4': {
      party.city = (seg.elements[1] || '').trim() || null;
      party.state = (seg.elements[2] || '').trim() || null;
      party.postalCode = (seg.elements[3] || '').trim() || null;
      party.country = (seg.elements[4] || '').trim() || null;
      return true;
    }
    case 'G61': {
      party.contacts.push({
        functionCode: (seg.elements[1] || '').trim() || null,
        name: (seg.elements[2] || '').trim() || null,
        commQualifier: (seg.elements[3] || '').trim() || null,
        commNumber: (seg.elements[4] || '').trim() || null,
      });
      return true;
    }
    default:
      return false;
  }
}

function parseL11(seg) {
  const qualifier = (seg.elements[2] || '').trim() || null;
  return {
    referenceId: (seg.elements[1] || '').trim() || null,
    qualifier,
    qualifierDescription: qualifier ? (REFERENCE_QUALIFIERS[qualifier] || null) : null,
    description: (seg.elements[3] || '').trim() || null,
  };
}

function parseN9(seg) {
  const qualifier = (seg.elements[1] || '').trim() || null;
  return {
    qualifier,
    qualifierDescription: qualifier ? (REFERENCE_QUALIFIERS[qualifier] || null) : null,
    referenceId: (seg.elements[2] || '').trim() || null,
    description: (seg.elements[3] || '').trim() || null,
    date: (seg.elements[4] || '').trim() || null,
    time: (seg.elements[5] || '').trim() || null,
  };
}

function parseG62(seg) {
  const dateQualifier = (seg.elements[1] || '').trim() || null;
  return {
    dateQualifier,
    dateQualifierDescription: dateQualifier ? (DATE_QUALIFIERS[dateQualifier] || null) : null,
    date: (seg.elements[2] || '').trim() || null,
    timeQualifier: (seg.elements[3] || '').trim() || null,
    time: (seg.elements[4] || '').trim() || null,
    timeCode: (seg.elements[5] || '').trim() || null,
  };
}

function parseL3(seg) {
  return {
    weight: toNumber(seg.elements[1]),
    weightQualifier: (seg.elements[2] || '').trim() || null,
    freightRate: toNumber(seg.elements[3]),
    rateQualifier: (seg.elements[4] || '').trim() || null,
    charge: parseX12Amount(seg.elements[5]),
    advances: parseX12Amount(seg.elements[6]),
    prepaidAmount: parseX12Amount(seg.elements[7]),
    specialChargeCode: (seg.elements[8] || '').trim() || null,
    volume: toNumber(seg.elements[9]),
    volumeQualifier: (seg.elements[10] || '').trim() || null,
    ladingQuantity: toNumber(seg.elements[11]),
    weightUnitCode: (seg.elements[12] || '').trim() || null,
  };
}

function parse204Body(bodySegments) {
  const data = {
    scac: null,
    shipmentId: null,
    paymentMethodCode: null,
    paymentMethod: null,
    purposeCode: null,
    purpose: null,
    applicationType: null,
    references: [],
    dates: [],
    notes: [],
    parties: [],
    stops: [],
    totals: null,
  };

  let currentStop = null;
  let currentParty = null;

  for (const seg of bodySegments) {
    switch (seg.id) {
      case 'B2': {
        data.scac = (seg.elements[2] || '').trim() || null;
        data.shipmentId = (seg.elements[4] || '').trim() || null;
        const payCode = (seg.elements[6] || '').trim() || null;
        data.paymentMethodCode = payCode;
        data.paymentMethod = payCode ? (PAYMENT_METHODS[payCode] || null) : null;
        currentParty = null;
        break;
      }
      case 'B2A': {
        const purposeCode = (seg.elements[1] || '').trim() || null;
        data.purposeCode = purposeCode;
        data.purpose = purposeCode ? (SET_PURPOSE_CODES[purposeCode] || null) : null;
        data.applicationType = (seg.elements[2] || '').trim() || null;
        break;
      }
      case 'S5': {
        const reasonCode = (seg.elements[2] || '').trim() || null;
        currentStop = {
          stopSequence: toNumber(seg.elements[1]),
          reasonCode,
          reasonDescription: reasonCode ? (STOP_REASONS[reasonCode] || null) : null,
          weight: toNumber(seg.elements[3]),
          weightUnit: (seg.elements[4] || '').trim() || null,
          units: toNumber(seg.elements[5]),
          unitCode: (seg.elements[6] || '').trim() || null,
          volume: toNumber(seg.elements[7]),
          volumeUnit: (seg.elements[8] || '').trim() || null,
          references: [],
          dates: [],
          notes: [],
          facility: null,
          orders: [],
        };
        data.stops.push(currentStop);
        currentParty = null;
        break;
      }
      case 'N1': {
        currentParty = parseN1Party(seg);
        if (currentStop) {
          currentStop.facility = currentParty;
        } else {
          data.parties.push(currentParty);
        }
        break;
      }
      case 'N2':
      case 'N3':
      case 'N4':
      case 'G61': {
        attachPartySubSegment(currentParty, seg);
        break;
      }
      case 'L11': {
        const ref = parseL11(seg);
        if (currentStop) currentStop.references.push(ref);
        else data.references.push(ref);
        break;
      }
      case 'G62': {
        const dt = parseG62(seg);
        if (currentStop) currentStop.dates.push(dt);
        else data.dates.push(dt);
        break;
      }
      case 'NTE': {
        const note = {
          qualifier: (seg.elements[1] || '').trim() || null,
          text: (seg.elements[2] || '').trim() || null,
        };
        if (currentStop) currentStop.notes.push(note);
        else data.notes.push(note);
        break;
      }
      case 'OID': {
        if (currentStop) {
          currentStop.orders.push({
            referenceId: (seg.elements[1] || '').trim() || null,
            purchaseOrderNumber: (seg.elements[2] || '').trim() || null,
            unitCode: (seg.elements[4] || '').trim() || null,
            quantity: toNumber(seg.elements[5]),
            weightUnit: (seg.elements[6] || '').trim() || null,
            weight: toNumber(seg.elements[7]),
            volumeUnit: (seg.elements[8] || '').trim() || null,
            volume: toNumber(seg.elements[9]),
          });
        }
        break;
      }
      case 'L3': {
        currentStop = null;
        currentParty = null;
        data.totals = parseL3(seg);
        break;
      }
      default:
        break;
    }
  }

  return data;
}

function parse214Body(bodySegments) {
  const data = {
    referenceId: null,
    shipmentId: null,
    scac: null,
    references: [],
    parties: [],
    statuses: [],
  };

  let currentParty = null;
  let currentLxNumber = null;
  let currentStatus = null;

  for (const seg of bodySegments) {
    switch (seg.id) {
      case 'B10': {
        data.referenceId = (seg.elements[1] || '').trim() || null;
        data.shipmentId = (seg.elements[2] || '').trim() || null;
        data.scac = (seg.elements[3] || '').trim() || null;
        currentParty = null;
        break;
      }
      case 'L11': {
        data.references.push(parseL11(seg));
        break;
      }
      case 'N1': {
        currentParty = parseN1Party(seg);
        data.parties.push(currentParty);
        break;
      }
      case 'N2':
      case 'N3':
      case 'N4':
      case 'G61': {
        attachPartySubSegment(currentParty, seg);
        break;
      }
      case 'LX': {
        currentLxNumber = toNumber(seg.elements[1]);
        currentParty = null;
        currentStatus = null;
        break;
      }
      case 'AT7': {
        const statusCode = (seg.elements[1] || '').trim() || null;
        const reasonCode = (seg.elements[2] || '').trim() || null;
        const apptStatusCode = (seg.elements[3] || '').trim() || null;
        const apptReasonCode = (seg.elements[4] || '').trim() || null;
        currentStatus = {
          assignedNumber: currentLxNumber,
          statusCode,
          statusDescription: statusCode ? (STATUS_CODES[statusCode] || null) : null,
          reasonCode,
          reasonDescription: reasonCode ? (STATUS_REASON_CODES[reasonCode] || null) : null,
          appointmentStatusCode: apptStatusCode,
          appointmentReasonCode: apptReasonCode,
          date: (seg.elements[5] || '').trim() || null,
          time: (seg.elements[6] || '').trim() || null,
          timeCode: (seg.elements[7] || '').trim() || null,
          location: null,
          equipment: null,
          lading: null,
        };
        data.statuses.push(currentStatus);
        break;
      }
      case 'MS1': {
        const loc = {
          city: (seg.elements[1] || '').trim() || null,
          state: (seg.elements[2] || '').trim() || null,
          country: (seg.elements[3] || '').trim() || null,
          longitude: (seg.elements[4] || '').trim() || null,
          latitude: (seg.elements[5] || '').trim() || null,
        };
        if (currentStatus) currentStatus.location = loc;
        break;
      }
      case 'MS2': {
        const eq = {
          scac: (seg.elements[1] || '').trim() || null,
          equipmentNumber: (seg.elements[2] || '').trim() || null,
          equipmentDescriptionCode: (seg.elements[3] || '').trim() || null,
        };
        if (currentStatus) currentStatus.equipment = eq;
        break;
      }
      case 'AT8': {
        const lading = {
          weightQualifier: (seg.elements[1] || '').trim() || null,
          weightUnitCode: (seg.elements[2] || '').trim() || null,
          weight: toNumber(seg.elements[3]),
          ladingQuantity: toNumber(seg.elements[4]),
        };
        if (currentStatus) currentStatus.lading = lading;
        break;
      }
      default:
        break;
    }
  }

  return data;
}

function parse210Body(bodySegments) {
  const data = {
    invoiceNumber: null,
    shipmentId: null,
    paymentMethodCode: null,
    paymentMethod: null,
    weightUnitCode: null,
    invoiceDate: null,
    netAmountDue: null,
    correctionIndicator: null,
    deliveryDate: null,
    scac: null,
    currency: 'USD',
    references: [],
    dates: [],
    parties: [],
    lineItems: [],
    totals: null,
  };

  let currentParty = null;
  let currentLine = null;

  for (const seg of bodySegments) {
    switch (seg.id) {
      case 'B3': {
        data.invoiceNumber = (seg.elements[2] || '').trim() || null;
        data.shipmentId = (seg.elements[3] || '').trim() || null;
        const payCode = (seg.elements[4] || '').trim() || null;
        data.paymentMethodCode = payCode;
        data.paymentMethod = payCode ? (PAYMENT_METHODS[payCode] || null) : null;
        data.weightUnitCode = (seg.elements[5] || '').trim() || null;
        data.invoiceDate = (seg.elements[6] || '').trim() || null;
        data.netAmountDue = parseX12Amount(seg.elements[7]);
        data.correctionIndicator = (seg.elements[8] || '').trim() || null;
        data.deliveryDate = (seg.elements[9] || '').trim() || null;
        data.scac = (seg.elements[11] || '').trim() || null;
        currentParty = null;
        break;
      }
      case 'C3': {
        data.currency = (seg.elements[1] || '').trim() || 'USD';
        break;
      }
      case 'N9': {
        data.references.push(parseN9(seg));
        break;
      }
      case 'L11': {
        data.references.push(parseL11(seg));
        break;
      }
      case 'G62': {
        data.dates.push(parseG62(seg));
        break;
      }
      case 'N1': {
        currentParty = parseN1Party(seg);
        data.parties.push(currentParty);
        break;
      }
      case 'N2':
      case 'N3':
      case 'N4':
      case 'G61': {
        attachPartySubSegment(currentParty, seg);
        break;
      }
      case 'LX': {
        currentParty = null;
        currentLine = {
          assignedNumber: toNumber(seg.elements[1]),
          description: null,
          commodityCode: null,
          weight: null,
          weightQualifier: null,
          ladingQuantity: null,
          packagingFormCode: null,
          freightRate: null,
          rateQualifier: null,
          charge: null,
          chargeCode: null,
          chargeCodeDescription: null,
          chargeDescription: null,
        };
        data.lineItems.push(currentLine);
        break;
      }
      case 'L5': {
        if (!currentLine) {
          currentLine = { assignedNumber: toNumber(seg.elements[1]) };
          data.lineItems.push(currentLine);
        }
        currentLine.description = (seg.elements[2] || '').trim() || null;
        currentLine.commodityCode = (seg.elements[3] || '').trim() || null;
        break;
      }
      case 'L0': {
        if (!currentLine) {
          currentLine = { assignedNumber: toNumber(seg.elements[1]) };
          data.lineItems.push(currentLine);
        }
        currentLine.billedRatedAsQuantity = toNumber(seg.elements[2]);
        currentLine.billedRatedAsQualifier = (seg.elements[3] || '').trim() || null;
        currentLine.weight = toNumber(seg.elements[4]);
        currentLine.weightQualifier = (seg.elements[5] || '').trim() || null;
        currentLine.ladingQuantity = toNumber(seg.elements[8]);
        currentLine.packagingFormCode = (seg.elements[9] || '').trim() || null;
        break;
      }
      case 'L1': {
        if (!currentLine) {
          currentLine = { assignedNumber: toNumber(seg.elements[1]) };
          data.lineItems.push(currentLine);
        }
        const chargeCode = (seg.elements[8] || '').trim() || null;
        currentLine.freightRate = toNumber(seg.elements[2]);
        currentLine.rateQualifier = (seg.elements[3] || '').trim() || null;
        currentLine.charge = parseX12Amount(seg.elements[4]);
        currentLine.chargeCode = chargeCode;
        currentLine.chargeCodeDescription = chargeCode ? (CHARGE_CODES[chargeCode] || null) : null;
        currentLine.chargeDescription = (seg.elements[12] || '').trim() || null;
        break;
      }
      case 'L3': {
        currentLine = null;
        currentParty = null;
        data.totals = parseL3(seg);
        break;
      }
      default:
        break;
    }
  }

  return data;
}

function parse990Body(bodySegments) {
  const data = {
    scac: null,
    shipmentId: null,
    date: null,
    actionCode: null,
    action: null,
    references: [],
    dates: [],
    remarks: [],
    parties: [],
  };

  let currentParty = null;

  for (const seg of bodySegments) {
    switch (seg.id) {
      case 'B1': {
        data.scac = (seg.elements[1] || '').trim() || null;
        data.shipmentId = (seg.elements[2] || '').trim() || null;
        data.date = (seg.elements[3] || '').trim() || null;
        const actionCode = (seg.elements[4] || '').trim() || null;
        data.actionCode = actionCode;
        data.action = actionCode ? (RESPONSE_ACTIONS[actionCode] || null) : null;
        currentParty = null;
        break;
      }
      case 'N9': {
        data.references.push(parseN9(seg));
        break;
      }
      case 'L11': {
        data.references.push(parseL11(seg));
        break;
      }
      case 'G62': {
        data.dates.push(parseG62(seg));
        break;
      }
      case 'K1': {
        const msg1 = (seg.elements[1] || '').trim();
        const msg2 = (seg.elements[2] || '').trim();
        if (msg1) data.remarks.push(msg1);
        if (msg2) data.remarks.push(msg2);
        break;
      }
      case 'N1': {
        currentParty = parseN1Party(seg);
        data.parties.push(currentParty);
        break;
      }
      case 'N2':
      case 'N3':
      case 'N4':
      case 'G61': {
        attachPartySubSegment(currentParty, seg);
        break;
      }
      default:
        break;
    }
  }

  return data;
}

function parseTransactionData(transactionSetId, bodySegments) {
  switch (transactionSetId) {
    case '204':
      return parse204Body(bodySegments);
    case '214':
      return parse214Body(bodySegments);
    case '210':
      return parse210Body(bodySegments);
    case '990':
      return parse990Body(bodySegments);
    default:
      return {
        rawSegmentCount: bodySegments.length,
        segmentIds: bodySegments.map((s) => s.id),
      };
  }
}

/**
 * Parse and structurally validate an ANSI X12 freight EDI document.
 *
 * @param {string} rawEdi
 * @param {{ elementSeparator?: string, segmentTerminator?: string, subElementSeparator?: string, includeRawSegments?: boolean }} [options]
 */
export function parseEdi(rawEdi, options = {}) {
  const { includeRawSegments = true } = options;
  const errors = [];
  const warnings = [];

  const addIssue = (bucket, code, segmentIndex, segmentId, message) => {
    bucket.push({
      code,
      severity: bucket === errors ? 'error' : 'warning',
      segmentIndex,
      segmentId,
      message,
    });
  };

  let delimiters;
  let segments;
  try {
    ({ delimiters, segments } = tokenizeSegments(rawEdi, options));
  } catch (err) {
    addIssue(errors, 'ENVELOPE_PARSE_ERROR', 0, 'ISA', err.message);
    return {
      valid: false,
      delimiters: null,
      interchange: null,
      functionalGroups: [],
      transactions: [],
      validation: { valid: false, errors, warnings },
    };
  }

  if (segments.length === 0) {
    addIssue(errors, 'EMPTY_DOCUMENT', 0, null, 'EDI document contains no segments.');
    return {
      valid: false,
      delimiters,
      interchange: null,
      functionalGroups: [],
      transactions: [],
      validation: { valid: false, errors, warnings },
    };
  }

  let interchange = null;
  const functionalGroups = [];
  const transactions = [];

  let currentGroup = null;
  let currentTx = null;
  let ieaSeen = false;

  for (const seg of segments) {
    switch (seg.id) {
      case 'ISA': {
        if (interchange) {
          addIssue(errors, 'MULTIPLE_ISA', seg.index, 'ISA', 'Multiple ISA interchange headers in a single payload are not supported.');
          break;
        }
        if (seg.elements.length !== 17) {
          addIssue(
            errors,
            'ISA_ELEMENT_COUNT',
            seg.index,
            'ISA',
            `ISA segment must contain 16 data elements (found ${seg.elements.length - 1}).`
          );
        }
        if (!delimiters.isaFixedLengthValid) {
          addIssue(
            warnings,
            'ISA_NON_FIXED_WIDTH',
            seg.index,
            'ISA',
            'ISA segment does not strictly follow the 106-character ANSI X12 fixed-width layout.'
          );
        }
        interchange = {
          authorizationQualifier: (seg.elements[1] || '').trim(),
          authorizationInfo: (seg.elements[2] || '').trim(),
          securityQualifier: (seg.elements[3] || '').trim(),
          securityInfo: (seg.elements[4] || '').trim(),
          senderQualifier: (seg.elements[5] || '').trim(),
          senderId: (seg.elements[6] || '').trim(),
          receiverQualifier: (seg.elements[7] || '').trim(),
          receiverId: (seg.elements[8] || '').trim(),
          date: (seg.elements[9] || '').trim(),
          time: (seg.elements[10] || '').trim(),
          repetitionOrStandardsId: (seg.elements[11] || '').trim(),
          version: (seg.elements[12] || '').trim(),
          controlNumber: (seg.elements[13] || '').trim(),
          rawControlNumber: seg.elements[13] || '',
          ackRequested: (seg.elements[14] || '').trim(),
          usageIndicator: (seg.elements[15] || '').trim(),
          subElementSeparator: (seg.elements[16] || '').trim(),
          iea: null,
        };
        break;
      }

      case 'GS': {
        if (!interchange) {
          addIssue(errors, 'GS_WITHOUT_ISA', seg.index, 'GS', 'GS functional group encountered before ISA header.');
        }
        if (currentGroup) {
          addIssue(errors, 'UNCLOSED_GS', seg.index, 'GS', `Previous GS group (${currentGroup.groupControlNumber}) was not closed by GE.`);
        }
        currentGroup = {
          functionalIdCode: (seg.elements[1] || '').trim(),
          applicationSenderCode: (seg.elements[2] || '').trim(),
          applicationReceiverCode: (seg.elements[3] || '').trim(),
          date: (seg.elements[4] || '').trim(),
          time: (seg.elements[5] || '').trim(),
          groupControlNumber: (seg.elements[6] || '').trim(),
          responsibleAgencyCode: (seg.elements[7] || '').trim(),
          version: (seg.elements[8] || '').trim(),
          ge: null,
          transactions: [],
          _seenTxControlNumbers: new Set(),
        };
        functionalGroups.push(currentGroup);
        break;
      }

      case 'ST': {
        if (!currentGroup) {
          addIssue(errors, 'ST_WITHOUT_GS', seg.index, 'ST', 'ST transaction header encountered outside of a GS/GE functional group.');
        }
        if (currentTx) {
          addIssue(errors, 'UNCLOSED_ST', seg.index, 'ST', `Previous ST transaction (${currentTx.controlNumber}) was not closed by SE.`);
        }
        const txSetId = (seg.elements[1] || '').trim();
        const txControlNumber = (seg.elements[2] || '').trim();

        if (currentGroup) {
          if (currentGroup._seenTxControlNumbers.has(txControlNumber)) {
            addIssue(
              errors,
              'DUPLICATE_ST_CONTROL_NUMBER',
              seg.index,
              'ST',
              `Duplicate ST02 control number "${txControlNumber}" within GS group "${currentGroup.groupControlNumber}".`
            );
          }
          currentGroup._seenTxControlNumbers.add(txControlNumber);

          const expectedGsId = EXPECTED_FUNCTIONAL_IDS[txSetId];
          if (expectedGsId && currentGroup.functionalIdCode !== expectedGsId) {
            addIssue(
              warnings,
              'GS_ST_FUNCTIONAL_ID_MISMATCH',
              seg.index,
              'ST',
              `Transaction set ${txSetId} typically belongs in GS01="${expectedGsId}", found "${currentGroup.functionalIdCode}".`
            );
          }
        }

        currentTx = {
          transactionSetId: txSetId,
          transactionName: TRANSACTION_NAMES[txSetId] || 'Unknown X12 Transaction Set',
          controlNumber: txControlNumber,
          implementationReference: (seg.elements[3] || '').trim() || null,
          segmentCountReported: null,
          segmentCountActual: 1,
          seControlNumber: null,
          data: null,
          _startIndex: seg.index,
          _bodySegments: [],
          _allSegments: [seg],
        };
        break;
      }

      case 'SE': {
        if (!currentTx) {
          addIssue(errors, 'ORPHAN_SE', seg.index, 'SE', 'SE segment encountered without a matching ST header.');
          break;
        }
        currentTx.segmentCountActual += 1;
        currentTx._allSegments.push(seg);

        const reportedCount = toNumber(seg.elements[1]);
        const seControl = (seg.elements[2] || '').trim();
        currentTx.segmentCountReported = reportedCount;
        currentTx.seControlNumber = seControl;

        if (reportedCount === null || reportedCount !== currentTx.segmentCountActual) {
          addIssue(
            errors,
            'SE_SEGMENT_COUNT_MISMATCH',
            seg.index,
            'SE',
            `SE01 reported ${seg.elements[1] || 'empty'} segments, but actual transaction set contains ${currentTx.segmentCountActual} segments (inclusive of ST and SE).`
          );
        }

        if (seControl !== currentTx.controlNumber) {
          addIssue(
            errors,
            'ST_SE_CONTROL_MISMATCH',
            seg.index,
            'SE',
            `SE02 control number "${seControl}" does not match ST02 "${currentTx.controlNumber}".`
          );
        }

        currentTx.data = parseTransactionData(currentTx.transactionSetId, currentTx._bodySegments);
        validateTransactionSemantics(currentTx, errors, warnings, addIssue);

        const finalizedTx = {
          transactionSetId: currentTx.transactionSetId,
          transactionName: currentTx.transactionName,
          controlNumber: currentTx.controlNumber,
          implementationReference: currentTx.implementationReference,
          segmentCountReported: currentTx.segmentCountReported,
          segmentCountActual: currentTx.segmentCountActual,
          data: currentTx.data,
          ...(includeRawSegments
            ? {
                segments: currentTx._allSegments.map((s) => ({
                  id: s.id,
                  elements: s.elements.slice(1),
                })),
              }
            : {}),
        };

        if (currentGroup) currentGroup.transactions.push(finalizedTx);
        transactions.push(finalizedTx);
        currentTx = null;
        break;
      }

      case 'GE': {
        if (currentTx) {
          addIssue(errors, 'UNCLOSED_ST_BEFORE_GE', seg.index, 'GE', `ST transaction (${currentTx.controlNumber}) was not closed before GE.`);
          currentTx = null;
        }
        if (!currentGroup) {
          addIssue(errors, 'ORPHAN_GE', seg.index, 'GE', 'GE segment encountered without a matching GS header.');
          break;
        }
        const reportedTxCount = toNumber(seg.elements[1]);
        const geControl = (seg.elements[2] || '').trim();
        currentGroup.ge = {
          transactionSetCount: reportedTxCount,
          groupControlNumber: geControl,
        };

        if (reportedTxCount === null || reportedTxCount !== currentGroup.transactions.length) {
          addIssue(
            errors,
            'GE_TRANSACTION_COUNT_MISMATCH',
            seg.index,
            'GE',
            `GE01 reported ${seg.elements[1] || 'empty'} transaction sets, but group contains ${currentGroup.transactions.length}.`
          );
        }

        if (geControl !== currentGroup.groupControlNumber) {
          addIssue(
            errors,
            'GS_GE_CONTROL_MISMATCH',
            seg.index,
            'GE',
            `GE02 group control number "${geControl}" does not match GS06 "${currentGroup.groupControlNumber}".`
          );
        }

        delete currentGroup._seenTxControlNumbers;
        currentGroup = null;
        break;
      }

      case 'IEA': {
        if (currentTx) {
          addIssue(errors, 'UNCLOSED_ST_BEFORE_IEA', seg.index, 'IEA', `ST transaction (${currentTx.controlNumber}) was not closed before IEA.`);
          currentTx = null;
        }
        if (currentGroup) {
          addIssue(errors, 'UNCLOSED_GS_BEFORE_IEA', seg.index, 'IEA', `GS group (${currentGroup.groupControlNumber}) was not closed before IEA.`);
          delete currentGroup._seenTxControlNumbers;
          currentGroup = null;
        }
        if (!interchange) {
          addIssue(errors, 'ORPHAN_IEA', seg.index, 'IEA', 'IEA trailer encountered without an ISA header.');
          break;
        }
        ieaSeen = true;
        const reportedGroupCount = toNumber(seg.elements[1]);
        const ieaControl = (seg.elements[2] || '').trim();
        interchange.iea = {
          functionalGroupCount: reportedGroupCount,
          controlNumber: ieaControl,
        };

        if (reportedGroupCount === null || reportedGroupCount !== functionalGroups.length) {
          addIssue(
            errors,
            'IEA_GROUP_COUNT_MISMATCH',
            seg.index,
            'IEA',
            `IEA01 reported ${seg.elements[1] || 'empty'} functional groups, but interchange contains ${functionalGroups.length}.`
          );
        }

        if (ieaControl !== interchange.controlNumber) {
          addIssue(
            errors,
            'ISA_IEA_CONTROL_MISMATCH',
            seg.index,
            'IEA',
            `IEA02 control number "${ieaControl}" does not match ISA13 "${interchange.controlNumber}".`
          );
        }
        break;
      }

      default: {
        if (currentTx) {
          currentTx.segmentCountActual += 1;
          currentTx._bodySegments.push(seg);
          currentTx._allSegments.push(seg);
        } else {
          addIssue(
            errors,
            'SEGMENT_OUTSIDE_TRANSACTION',
            seg.index,
            seg.id,
            `Segment "${seg.id}" found outside of an ST/SE transaction set.`
          );
        }
        break;
      }
    }
  }

  if (currentTx) {
    addIssue(errors, 'MISSING_SE', segments.length - 1, 'SE', `ST transaction (${currentTx.controlNumber}) is missing a closing SE segment.`);
  }
  if (currentGroup) {
    addIssue(errors, 'MISSING_GE', segments.length - 1, 'GE', `GS functional group (${currentGroup.groupControlNumber}) is missing a closing GE segment.`);
    delete currentGroup._seenTxControlNumbers;
  }
  if (interchange && !ieaSeen) {
    addIssue(errors, 'MISSING_IEA', segments.length - 1, 'IEA', 'ISA interchange is missing a closing IEA trailer.');
  }

  const valid = errors.length === 0;
  return {
    valid,
    delimiters: {
      element: delimiters.element,
      segment: delimiters.segment,
      subElement: delimiters.subElement,
    },
    interchange,
    functionalGroups,
    transactions,
    validation: {
      valid,
      errors,
      warnings,
    },
  };
}

function validateTransactionSemantics(tx, errors, warnings, addIssue) {
  const segIds = new Set(tx._bodySegments.map((s) => s.id));
  const data = tx.data;

  if (tx.transactionSetId === '204') {
    if (!segIds.has('B2')) {
      addIssue(errors, 'MISSING_B2', tx._startIndex, '204', 'EDI 204 Load Tender requires a B2 beginning segment.');
    }
    if (!segIds.has('B2A')) {
      addIssue(warnings, 'MISSING_B2A', tx._startIndex, '204', 'EDI 204 Load Tender is missing a B2A set purpose segment.');
    }
    if (!data.stops || data.stops.length === 0) {
      addIssue(warnings, 'MISSING_S5_STOPS', tx._startIndex, '204', 'EDI 204 Load Tender contains no S5 stop-off segments.');
    }
  } else if (tx.transactionSetId === '214') {
    if (!segIds.has('B10')) {
      addIssue(errors, 'MISSING_B10', tx._startIndex, '214', 'EDI 214 Shipment Status requires a B10 beginning segment.');
    }
    if (!data.statuses || data.statuses.length === 0) {
      addIssue(warnings, 'MISSING_AT7', tx._startIndex, '214', 'EDI 214 Shipment Status contains no AT7 status detail segments.');
    }
  } else if (tx.transactionSetId === '210') {
    if (!segIds.has('B3')) {
      addIssue(errors, 'MISSING_B3', tx._startIndex, '210', 'EDI 210 Freight Invoice requires a B3 beginning segment.');
    }
    if (data.netAmountDue !== null && data.lineItems && data.lineItems.length > 0) {
      const charges = data.lineItems.filter((li) => typeof li.charge === 'number');
      if (charges.length > 0) {
        const lineSum = Math.round(charges.reduce((sum, li) => sum + li.charge, 0) * 100) / 100;
        if (Math.abs(lineSum - data.netAmountDue) > 0.01) {
          addIssue(
            warnings,
            'INVOICE_LINE_SUM_MISMATCH',
            tx._startIndex,
            '210',
            `Sum of L1 charges (${lineSum.toFixed(2)}) does not equal B307 net amount due (${data.netAmountDue.toFixed(2)}).`
          );
        }
      }
    }
  } else if (tx.transactionSetId === '990') {
    if (!segIds.has('B1')) {
      addIssue(errors, 'MISSING_B1', tx._startIndex, '990', 'EDI 990 Response to Load Tender requires a B1 beginning segment.');
    } else if (!data.actionCode || !RESPONSE_ACTIONS[data.actionCode]) {
      addIssue(
        errors,
        'INVALID_B1_ACTION',
        tx._startIndex,
        'B1',
        `EDI 990 B104 action code "${data.actionCode || ''}" must be one of A (Accepted), D (Declined), or E (Conditional).`
      );
    }
  }
}

/**
 * Validate an ANSI X12 document and return a concise structural & semantic validation report.
 *
 * @param {string} rawEdi
 * @param {{ elementSeparator?: string, segmentTerminator?: string, subElementSeparator?: string }} [options]
 */
export function validateEdi(rawEdi, options = {}) {
  const parsed = parseEdi(rawEdi, { ...options, includeRawSegments: false });
  return {
    valid: parsed.validation.valid,
    interchangeControlNumber: parsed.interchange ? parsed.interchange.controlNumber : null,
    functionalGroupCount: parsed.functionalGroups.length,
    transactionCount: parsed.transactions.length,
    transactionSets: parsed.transactions.map((t) => ({
      transactionSetId: t.transactionSetId,
      controlNumber: t.controlNumber,
      segmentCountReported: t.segmentCountReported,
      segmentCountActual: t.segmentCountActual,
    })),
    errors: parsed.validation.errors,
    warnings: parsed.validation.warnings,
  };
}
