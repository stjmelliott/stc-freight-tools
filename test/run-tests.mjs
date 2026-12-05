/**
 * Zero-dependency unit & CLI test suite for stc-freight-tools
 * Run with: node test/run-tests.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  parseEdi,
  validateEdi,
  parseX12Amount,
  calculateFsc,
  calculatePercentFsc,
  generatePegSchedule,
  calculateCostPerMile,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(__dirname, '..', 'bin', 'stc-freight.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    process.stdout.write(`  PASS  ${name}\n`);
  } catch (err) {
    failed += 1;
    process.stderr.write(`  FAIL  ${name}\n`);
    process.stderr.write(`        ${err.stack || err.message}\n`);
  }
}

function makeIsa(controlNumber = '000000101', terminator = '~') {
  const cn = String(controlNumber).padStart(9, '0');
  const sender = 'HEARTLANDLOG'.padEnd(15, ' ');
  const receiver = 'MWFL'.padEnd(15, ' ');
  const isa = `ISA*00*          *00*          *ZZ*${sender}*02*${receiver}*261204*1430*U*00401*${cn}*0*P*:${terminator}`;
  assert.equal(isa.length, 106, 'Test ISA fixture must be exactly 106 characters');
  return isa;
}

const SAMPLE_204 = [
  makeIsa('000000204'),
  'GS*SM*HEARTLANDLOG*MWFL*20261204*1430*20401*X*004010~',
  'ST*204*0001~',
  'B2**MWFL**LOAD-90841**PP~',
  'B2A*00*LT~',
  'L11*BOL-772104*BM*Master BOL~',
  'L11*PO-55412*PO~',
  'G62*64*20261204*1*1630*CT~',
  'NTE*DEL*Call consignee 2 hours prior to arrival~',
  'N1*BT*HEARTLAND LOGISTICS INC*93*HLOG-01~',
  'N3*400 COMMERCE BLVD~',
  'N4*FOREST CITY*IA*50436*US~',
  'S5*1*LD*42000*L*24*PLT*1800*E~',
  'L11*PU-1009*PU~',
  'G62*37*20261205*I*0800*CT~',
  'G62*38*20261205*K*1200*CT~',
  'N1*SF*PRAIRIE MANUFACTURING CO*93*PMC-IA1~',
  'N3*1200 INDUSTRIAL PKWY~',
  'N4*CEDAR RAPIDS*IA*52404*US~',
  'G61*IC*DISPATCH DESK*TE*3195550100~',
  'OID*ORD-881*PO-55412**PLT*24*L*42000~',
  'S5*2*UL*42000*L*24*PLT*1800*E~',
  'G62*53*20261206*G*0700*CT~',
  'G62*54*20261206*L*1500*CT~',
  'N1*ST*GREAT LAKES DISTRIBUTION*93*GLD-IL9~',
  'N3*8800 SOUTH HARLEM AVE~',
  'N4*BRIDGEVIEW*IL*60455*US~',
  'L3*42000*G*2.65*PM*185500***400***24*L~',
  'SE*27*0001~',
  'GE*1*20401~',
  'IEA*1*000000204~',
].join('\n');

const SAMPLE_214 = [
  makeIsa('000000214'),
  'GS*QM*MWFL*HEARTLANDLOG*20261205*0915*21401*X*004010~',
  'ST*214*0001~',
  'B10*PRO-441209*LOAD-90841*MWFL~',
  'L11*BOL-772104*BM~',
  'N1*SH*PRAIRIE MANUFACTURING CO~',
  'N4*CEDAR RAPIDS*IA*52404*US~',
  'LX*1~',
  'AT7*X3*NS***20261205*0815*CT~',
  'MS1*CEDAR RAPIDS*IA*US~',
  'MS2*MWFL*TRL53104*TL~',
  'AT8*G*L*42000*24~',
  'LX*2~',
  'AT7*AF*NS***20261205*0910*CT~',
  'MS1*CEDAR RAPIDS*IA*US~',
  'SE*14*0001~',
  'GE*1*21401~',
  'IEA*1*000000214~',
].join('\n');

const SAMPLE_210 = [
  makeIsa('000000210'),
  'GS*IM*MWFL*HEARTLANDLOG*20261207*1100*21001*X*004010~',
  'ST*210*0001~',
  'B3**INV-2026-8841*LOAD-90841*PP*L*20261207*214250**20261206**MWFL~',
  'C3*USD~',
  'N9*BM*BOL-772104~',
  'G62*86*20261205~',
  'N1*BT*HEARTLAND LOGISTICS INC*93*HLOG-01~',
  'N4*FOREST CITY*IA*50436*US~',
  'LX*1~',
  'L5*1*MACHINERY PARTS*35100~',
  'L0*1*700*DM*42000*G***24*PLT~',
  'L1*1*2.65*PM*185500****400****LINEHAUL FREIGHT~',
  'LX*2~',
  'L1*2*0.4107*PM*28750****FUE****DOE FUEL SURCHARGE~',
  'L3*42000*G***214250******24*L~',
  'SE*15*0001~',
  'GE*1*21001~',
  'IEA*1*000000210~',
].join('\n');

const SAMPLE_990_ACCEPT = [
  makeIsa('000000990'),
  'GS*GF*MWFL*HEARTLANDLOG*20261204*1445*99001*X*004010~',
  'ST*990*0001~',
  'B1*MWFL*LOAD-90841*20261204*A~',
  'N9*CN*PRO-441209~',
  'K1*TENDER ACCEPTED - DRIVER ASSIGNED~',
  'SE*5*0001~',
  'GE*1*99001~',
  'IEA*1*000000990~',
].join('\n');

process.stdout.write('\nRunning stc-freight-tools Node.js test suite...\n\n');

test('parseX12Amount converts implied-decimal N2 and explicit decimal strings', () => {
  assert.equal(parseX12Amount('185500'), 1855.0);
  assert.equal(parseX12Amount('-2500'), -25.0);
  assert.equal(parseX12Amount('0'), 0);
  assert.equal(parseX12Amount('2142.50'), 2142.5);
  assert.equal(parseX12Amount(''), null);
});

test('parseEdi parses EDI 204 Load Tender cleanly with stops, parties, dates, and totals', () => {
  const res = parseEdi(SAMPLE_204);
  assert.equal(res.valid, true);
  assert.equal(res.validation.errors.length, 0);
  assert.equal(res.validation.warnings.length, 0);
  assert.equal(res.interchange.senderId, 'HEARTLANDLOG');
  assert.equal(res.interchange.receiverId, 'MWFL');
  assert.equal(res.interchange.controlNumber, '000000204');
  assert.equal(res.transactions.length, 1);

  const tx = res.transactions[0];
  assert.equal(tx.transactionSetId, '204');
  assert.equal(tx.segmentCountActual, 27);
  assert.equal(tx.segmentCountReported, 27);
  assert.equal(tx.data.scac, 'MWFL');
  assert.equal(tx.data.shipmentId, 'LOAD-90841');
  assert.equal(tx.data.paymentMethodCode, 'PP');
  assert.equal(tx.data.purposeCode, '00');
  assert.equal(tx.data.purpose, 'Original');
  assert.equal(tx.data.references.length, 2);
  assert.equal(tx.data.references[0].referenceId, 'BOL-772104');
  assert.equal(tx.data.parties.length, 1);
  assert.equal(tx.data.parties[0].city, 'FOREST CITY');
  assert.equal(tx.data.parties[0].state, 'IA');

  assert.equal(tx.data.stops.length, 2);
  assert.equal(tx.data.stops[0].reasonCode, 'LD');
  assert.equal(tx.data.stops[0].facility.name, 'PRAIRIE MANUFACTURING CO');
  assert.equal(tx.data.stops[0].facility.contacts[0].commNumber, '3195550100');
  assert.equal(tx.data.stops[0].orders[0].purchaseOrderNumber, 'PO-55412');
  assert.equal(tx.data.stops[1].reasonCode, 'UL');
  assert.equal(tx.data.stops[1].facility.city, 'BRIDGEVIEW');
  assert.equal(tx.data.totals.weight, 42000);
  assert.equal(tx.data.totals.charge, 1855.0);
});

test('parseEdi parses EDI 214 Shipment Status with multiple AT7/MS1/MS2/AT8 loops', () => {
  const res = parseEdi(SAMPLE_214);
  assert.equal(res.valid, true);
  const tx = res.transactions[0];
  assert.equal(tx.transactionSetId, '214');
  assert.equal(tx.data.referenceId, 'PRO-441209');
  assert.equal(tx.data.shipmentId, 'LOAD-90841');
  assert.equal(tx.data.scac, 'MWFL');
  assert.equal(tx.data.statuses.length, 2);
  assert.equal(tx.data.statuses[0].statusCode, 'X3');
  assert.equal(tx.data.statuses[0].statusDescription, 'Arrived at Pick-up Location');
  assert.equal(tx.data.statuses[0].location.city, 'CEDAR RAPIDS');
  assert.equal(tx.data.statuses[0].equipment.equipmentNumber, 'TRL53104');
  assert.equal(tx.data.statuses[0].lading.weight, 42000);
  assert.equal(tx.data.statuses[1].statusCode, 'AF');
});

test('parseEdi parses EDI 210 Freight Invoice and reconciles L1 charges to B307', () => {
  const res = parseEdi(SAMPLE_210);
  assert.equal(res.valid, true);
  assert.equal(res.validation.warnings.length, 0);
  const tx = res.transactions[0];
  assert.equal(tx.transactionSetId, '210');
  assert.equal(tx.data.invoiceNumber, 'INV-2026-8841');
  assert.equal(tx.data.netAmountDue, 2142.5);
  assert.equal(tx.data.currency, 'USD');
  assert.equal(tx.data.lineItems.length, 2);
  assert.equal(tx.data.lineItems[0].charge, 1855.0);
  assert.equal(tx.data.lineItems[0].chargeCode, '400');
  assert.equal(tx.data.lineItems[1].charge, 287.5);
  assert.equal(tx.data.lineItems[1].chargeCode, 'FUE');
  assert.equal(tx.data.totals.charge, 2142.5);
});

test('parseEdi parses EDI 990 Response to Load Tender', () => {
  const res = parseEdi(SAMPLE_990_ACCEPT);
  assert.equal(res.valid, true);
  const tx = res.transactions[0];
  assert.equal(tx.transactionSetId, '990');
  assert.equal(tx.data.scac, 'MWFL');
  assert.equal(tx.data.shipmentId, 'LOAD-90841');
  assert.equal(tx.data.actionCode, 'A');
  assert.equal(tx.data.action, 'Accepted');
  assert.equal(tx.data.references[0].referenceId, 'PRO-441209');
  assert.equal(tx.data.remarks[0], 'TENDER ACCEPTED - DRIVER ASSIGNED');
});

test('validateEdi catches control number mismatches and SE/GE/IEA count errors', () => {
  const broken = [
    makeIsa('000000500'),
    'GS*GF*MWFL*HEARTLANDLOG*20261204*1445*99001*X*004010~',
    'ST*990*0001~',
    'B1*MWFL*LOAD-90841*20261204*A~',
    'SE*99*0002~',
    'GE*2*99099~',
    'IEA*3*000000501~',
  ].join('');

  const report = validateEdi(broken);
  assert.equal(report.valid, false);
  const codes = new Set(report.errors.map((e) => e.code));
  assert.ok(codes.has('SE_SEGMENT_COUNT_MISMATCH'));
  assert.ok(codes.has('ST_SE_CONTROL_MISMATCH'));
  assert.ok(codes.has('GE_TRANSACTION_COUNT_MISMATCH'));
  assert.ok(codes.has('GS_GE_CONTROL_MISMATCH'));
  assert.ok(codes.has('IEA_GROUP_COUNT_MISMATCH'));
  assert.ok(codes.has('ISA_IEA_CONTROL_MISMATCH'));
});

test('validateEdi catches duplicate ST02, invalid 990 action, and 210 charge mismatch warning', () => {
  const dup990 = [
    makeIsa('000000600'),
    'GS*GF*MWFL*HEARTLANDLOG*20261204*1445*10*X*004010~',
    'ST*990*0001~',
    'B1*MWFL*LOAD-1*20261204*Z~',
    'SE*3*0001~',
    'ST*990*0001~',
    'B1*MWFL*LOAD-2*20261204*D~',
    'SE*3*0001~',
    'GE*2*10~',
    'IEA*1*000000600~',
  ].join('');

  const report = validateEdi(dup990);
  assert.equal(report.valid, false);
  const codes = new Set(report.errors.map((e) => e.code));
  assert.ok(codes.has('INVALID_B1_ACTION'));
  assert.ok(codes.has('DUPLICATE_ST_CONTROL_NUMBER'));

  const mismatched210 = SAMPLE_210.replace('B3**INV-2026-8841*LOAD-90841*PP*L*20261207*214250', 'B3**INV-2026-8841*LOAD-90841*PP*L*20261207*220000');
  const report210 = validateEdi(mismatched210);
  assert.equal(report210.valid, true);
  assert.ok(report210.warnings.some((w) => w.code === 'INVOICE_LINE_SUM_MISMATCH'));
});

test('parseEdi supports newline-delimited X12 payloads', () => {
  const nl990 = [
    makeIsa('000000777', '\n').trimEnd(),
    'GS*GF*MWFL*HEARTLANDLOG*20261204*1445*77*X*004010',
    'ST*990*0001',
    'B1*MWFL*LOAD-777*20261204*D',
    'K1*NO CAPACITY AVAILABLE',
    'SE*4*0001',
    'GE*1*77',
    'IEA*1*000000777',
  ].join('\n');

  const res = parseEdi(nl990);
  assert.equal(res.valid, true);
  assert.equal(res.transactions[0].data.action, 'Declined');
  assert.equal(res.transactions[0].data.remarks[0], 'NO CAPACITY AVAILABLE');
});

test('calculateFsc continuous mode computes exact per-mile and all-in load totals', () => {
  const res = calculateFsc({
    doeDieselPrice: 3.9,
    basePegPrice: 1.2,
    mpg: 6.0,
    miles: 800,
    linehaulPerMile: 2.5,
  });
  assert.equal(res.mode, 'continuous');
  assert.equal(res.fscPerMile, 0.45);
  assert.equal(res.totalFsc, 360.0);
  assert.equal(res.totalLinehaul, 2000.0);
  assert.equal(res.allInTotal, 2360.0);
  assert.equal(res.allInPerMile, 2.95);
  assert.equal(res.effectiveFscPercentOfLinehaul, 18.0);
});

test('calculateFsc bracket mode eliminates IEEE 754 drift on $0.06 boundaries', () => {
  // 1.38 - 1.20 = 0.17999999999999994 in raw IEEE 754; must hit stepIndex 3 ($0.03)
  const boundary1 = calculateFsc({
    doeDieselPrice: 1.38,
    basePegPrice: 1.2,
    mpg: 6.0,
    priceStep: 0.06,
    rateStep: 0.01,
  });
  assert.equal(boundary1.bracket.stepIndex, 3);
  assert.equal(boundary1.fscPerMile, 0.03);
  assert.equal(boundary1.bracket.minPrice, 1.38);
  assert.equal(boundary1.bracket.maxPrice, 1.439);

  const justBelow = calculateFsc({
    doeDieselPrice: 3.659,
    basePegPrice: 1.2,
    mpg: 6.0,
    priceStep: 0.06,
    rateStep: 0.01,
  });
  assert.equal(justBelow.bracket.stepIndex, 40);
  assert.equal(justBelow.fscPerMile, 0.4);

  const exactNext = calculateFsc({
    doeDieselPrice: 3.66,
    basePegPrice: 1.2,
    mpg: 6.0,
    priceStep: 0.06,
    rateStep: 0.01,
  });
  assert.equal(exactNext.bracket.stepIndex, 41);
  assert.equal(exactNext.fscPerMile, 0.41);

  const belowPeg = calculateFsc({ doeDieselPrice: 1.05, basePegPrice: 1.2, priceStep: 0.06 });
  assert.equal(belowPeg.fscPerMile, 0);

  const negativeAllowed = calculateFsc({
    doeDieselPrice: 1.08,
    basePegPrice: 1.2,
    mpg: 6.0,
    allowNegative: true,
  });
  assert.equal(negativeAllowed.fscPerMile, -0.02);
});

test('calculatePercentFsc and generatePegSchedule return accurate LTL/TL schedules', () => {
  const pct = calculatePercentFsc({
    doeDieselPrice: 3.7,
    basePegPrice: 1.2,
    priceStep: 0.05,
    percentStep: 0.5,
    linehaulRate: 1000,
  });
  assert.equal(pct.stepIndex, 50);
  assert.equal(pct.fscPercent, 25.0);
  assert.equal(pct.fscAmount, 250.0);
  assert.equal(pct.allInTotal, 1250.0);

  const table = generatePegSchedule({ basePegPrice: 1.2, maxPrice: 1.5, priceStep: 0.06, mpg: 6.0 });
  assert.equal(table.length, 6);
  assert.deepEqual(table[0], { stepIndex: 0, minPrice: 1.2, maxPrice: 1.259, fscPerMile: 0 });
  assert.deepEqual(table[5], { stepIndex: 5, minPrice: 1.5, maxPrice: 1.559, fscPerMile: 0.05 });
});

test('calculateCostPerMile computes CPM, deadhead impact, break-even rate, and Operating Ratio', () => {
  const cpm = calculateCostPerMile({
    loadedMiles: 500,
    deadheadMiles: 50,
    fuelPricePerGallon: 3.85,
    mpg: 6.5,
    driverLoadedRate: 0.65,
    driverEmptyRate: 0.55,
    fixedCosts: {
      truckPayment: 2200,
      insurance: 1100,
      permitsAndTags: 200,
      eldAndSoftware: 150,
      overhead: 850,
      periodMiles: 10000,
    },
    maintenancePerMile: 0.16,
    tiresPerMile: 0.04,
    tolls: 45,
    revenue: { linehaul: 1450, fsc: 225, accessorials: 75 },
  });

  assert.equal(cpm.miles.total, 550);
  assert.equal(cpm.miles.deadheadPercent, 9.09);
  assert.equal(cpm.costs.fuel, 325.77);
  assert.equal(cpm.costs.driver, 352.5);
  assert.equal(cpm.costs.fixed, 247.5);
  assert.equal(cpm.costs.maintenance, 88.0);
  assert.equal(cpm.costs.tires, 22.0);
  assert.equal(cpm.costs.tollsAndTripExtras, 45.0);
  assert.equal(cpm.costs.total, 1080.77);
  assert.equal(cpm.perTotalMile.totalCpm, 1.965);
  assert.equal(cpm.perLoadedMile.totalCpm, 2.1615);
  assert.equal(cpm.profitability.grossRevenue, 1750.0);
  assert.equal(cpm.profitability.netProfit, 669.23);
  assert.equal(cpm.profitability.operatingRatio, 61.76);
  assert.equal(cpm.profitability.marginPercent, 38.24);
  assert.equal(cpm.profitability.breakEvenRatePerLoadedMile, 2.1615);
});

test('CLI executes edi validate, fsc, and cpm commands cleanly', () => {
  const validateOut = execFileSync(process.execPath, [CLI_PATH, 'edi', 'validate', '-', '--compact'], {
    input: SAMPLE_204,
    encoding: 'utf8',
  });
  const validateJson = JSON.parse(validateOut);
  assert.equal(validateJson.valid, true);
  assert.equal(validateJson.transactionCount, 1);

  const fscOut = execFileSync(
    process.execPath,
    [CLI_PATH, 'fsc', '--diesel', '3.90', '--base', '1.20', '--mpg', '6', '--miles', '500', '--compact'],
    { encoding: 'utf8' }
  );
  const fscJson = JSON.parse(fscOut);
  assert.equal(fscJson.fscPerMile, 0.45);
  assert.equal(fscJson.totalFsc, 225);

  const cpmOut = execFileSync(
    process.execPath,
    [CLI_PATH, 'cpm', '--loaded', '500', '--deadhead', '50', '--diesel', '3.85', '--mpg', '6.5', '--driver-cpm', '0.65', '--revenue', '1650', '--compact'],
    { encoding: 'utf8' }
  );
  const cpmJson = JSON.parse(cpmOut);
  assert.equal(cpmJson.miles.total, 550);
  assert.equal(cpmJson.profitability.grossRevenue, 1650);
});

process.stdout.write(`\nResults: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
