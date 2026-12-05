#!/usr/bin/env node
/**
 * stc-freight CLI
 * Authored by Strong Tower Consulting, LLC (Forest City, IA, est. 2008)
 * https://strongtoweronline.com/
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  parseEdi,
  validateEdi,
  calculateFsc,
  generatePegSchedule,
  calculateCostPerMile,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));

function printHelp() {
  const helpText = `stc-freight v${pkg.version} — Strong Tower Consulting, LLC (https://strongtoweronline.com/)

Usage:
  stc-freight edi parse <file|-> [--compact]
  stc-freight edi validate <file|-> [--compact]
  stc-freight fsc --diesel <price> [--base 1.20] [--mpg 6.0] [--step <inc>] [--rate-step <inc>] [--miles <n>] [--linehaul <n>]
  stc-freight fsc-table [--base 1.20] [--max 6.00] [--step 0.06] [--mpg 6.0]
  stc-freight cpm --loaded <miles> [--deadhead 0] [--diesel <price>] [--mpg 6.5] [--driver-cpm <n>] [--fixed-cpm <n>] [--maint-cpm <n>] [--tires-cpm <n>] [--tolls <n>] [--revenue <n>]
  stc-freight --version | --help
`;
  process.stdout.write(helpText);
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else if (token === '-h') {
      flags.help = true;
    } else if (token === '-v') {
      flags.version = true;
    } else {
      positional.push(token);
    }
  }
  return { flags, positional };
}

function numFlag(flags, name, defaultValue = undefined) {
  if (flags[name] === undefined) return defaultValue;
  const parsed = Number(flags[name]);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Flag --${name} must be a valid number (got "${flags[name]}").`);
  }
  return parsed;
}

function readInputSource(source) {
  if (!source) {
    throw new Error('Missing EDI input file path (or "-" for stdin).');
  }
  if (source === '-') {
    return readFileSync(0, 'utf8');
  }
  return readFileSync(source, 'utf8');
}

function writeJson(obj, compact = false) {
  process.stdout.write(`${JSON.stringify(obj, null, compact ? 0 : 2)}\n`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }
  if (args.includes('--version') || args.includes('-v')) {
    process.stdout.write(`${pkg.version}\n`);
    process.exit(0);
  }

  const [cmd, subcmd, ...rest] = args;

  try {
    if (cmd === 'edi') {
      const { flags, positional } = parseFlags(rest);
      const raw = readInputSource(positional[0]);
      if (subcmd === 'parse') {
        const result = parseEdi(raw);
        writeJson(result, Boolean(flags.compact));
        process.exit(result.valid ? 0 : 1);
      } else if (subcmd === 'validate') {
        const report = validateEdi(raw);
        writeJson(report, Boolean(flags.compact));
        process.exit(report.valid ? 0 : 1);
      } else {
        throw new Error(`Unknown edi subcommand "${subcmd || ''}". Expected "parse" or "validate".`);
      }
    } else if (cmd === 'fsc') {
      const { flags } = parseFlags([subcmd, ...rest].filter(Boolean));
      const diesel = numFlag(flags, 'diesel');
      if (diesel === undefined) {
        throw new Error('Missing required flag --diesel <price>.');
      }
      const result = calculateFsc({
        doeDieselPrice: diesel,
        basePegPrice: numFlag(flags, 'base', 1.2),
        mpg: numFlag(flags, 'mpg', 6.0),
        priceStep: numFlag(flags, 'step', undefined),
        rateStep: numFlag(flags, 'rate-step', undefined),
        miles: numFlag(flags, 'miles', null),
        linehaulRate: numFlag(flags, 'linehaul', null),
      });
      writeJson(result, Boolean(flags.compact));
    } else if (cmd === 'fsc-table') {
      const { flags } = parseFlags([subcmd, ...rest].filter(Boolean));
      const table = generatePegSchedule({
        basePegPrice: numFlag(flags, 'base', 1.2),
        maxPrice: numFlag(flags, 'max', 6.0),
        priceStep: numFlag(flags, 'step', 0.06),
        mpg: numFlag(flags, 'mpg', 6.0),
        rateStep: numFlag(flags, 'rate-step', undefined),
      });
      writeJson(table, Boolean(flags.compact));
    } else if (cmd === 'cpm') {
      const { flags } = parseFlags([subcmd, ...rest].filter(Boolean));
      const loaded = numFlag(flags, 'loaded');
      if (loaded === undefined) {
        throw new Error('Missing required flag --loaded <miles>.');
      }
      const result = calculateCostPerMile({
        loadedMiles: loaded,
        deadheadMiles: numFlag(flags, 'deadhead', 0),
        fuelPricePerGallon: numFlag(flags, 'diesel', null),
        mpg: numFlag(flags, 'mpg', 6.5),
        driverPayPerMile: numFlag(flags, 'driver-cpm', null),
        fixedCostPerMile: numFlag(flags, 'fixed-cpm', 0),
        maintenancePerMile: numFlag(flags, 'maint-cpm', 0),
        tiresPerMile: numFlag(flags, 'tires-cpm', 0),
        tolls: numFlag(flags, 'tolls', 0),
        revenue: numFlag(flags, 'revenue', null),
      });
      writeJson(result, Boolean(flags.compact));
    } else {
      throw new Error(`Unknown command "${cmd}". Run "stc-freight --help" for usage.`);
    }
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }
}

main();
