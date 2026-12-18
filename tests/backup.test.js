import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  BACKUP_VERSION,
  CATEGORIES,
  buildBackup,
  checkFuel,
  checkService,
  checkVehicle,
  fuelCsvRows,
  FUEL_CSV_COLUMNS,
  LIMITS,
  parseBackup,
  serviceCsvRows,
  toCsv,
  vehicleCsvRows,
  VEHICLE_CSV_COLUMNS,
} from '../js/calc.js';
import { STARTER_VEHICLES } from '../js/starters.js';

const TIME = '2026-06-01T00:00:00.000Z';

function sample() {
  const vehicle = checkVehicle({
    id: 'vehicle01',
    year: 1992,
    make: 'Chevy',
    model: 'S-10',
    engine: '4.3L V6',
    nickname: 'Shop truck',
    odometer: 171000,
    notes: 'He said "check the tailgate"',
    oil: { viscosity: '5W-30', capacity: '4.5 qt', spec: '' },
    fluids: { coolant: '', transmission: '', brake: '', powerSteering: '', differential: '' },
    tires: { size: '', pressureFront: '', pressureRear: '' },
    filters: { oil: '', air: '', cabin: '', fuel: '' },
    createdAt: TIME,
    updatedAt: TIME,
  }).value;
  const service = checkService({
    id: 'service01',
    vehicleId: 'vehicle01',
    date: '2026-12-10',
    odometer: 170800,
    category: 'Oil & Filter',
    diy: true,
    cost: 42.5,
    partNumbers: 'PF52',
    notes: '',
    dueMileage: 171300,
    dueDate: '2027-06-01',
    createdAt: TIME,
    updatedAt: TIME,
  }, { vehicleIds: new Set(['vehicle01']) }).value;
  const anchor = checkFuel({
    id: 'fuel0001',
    vehicleId: 'vehicle01',
    date: '2026-10-01',
    odometer: 170000,
    gallons: 15,
    pricePerGallon: 3.5,
    totalCost: null,
    fullTank: true,
    notes: '',
    createdAt: TIME,
    updatedAt: TIME,
  }, { vehicleIds: new Set(['vehicle01']) }).value;
  const close = checkFuel({
    id: 'fuel0002',
    vehicleId: 'vehicle01',
    date: '2026-12-01',
    odometer: 170400,
    gallons: '11',
    pricePerGallon: null,
    totalCost: 38.5,
    fullTank: true,
    notes: '=keep',
    createdAt: TIME,
    updatedAt: TIME,
  }, { vehicleIds: new Set(['vehicle01']) }).value;
  return { vehicles: [vehicle], services: [service], fuel: [anchor, close] };
}

describe('JSON backup', () => {
  it('round-trips a backup and drops fields that are not part of the log', () => {
    const data = sample();
    const backup = buildBackup(data, new Date('2026-12-18T15:04:00.000Z'));
    assert.equal(backup.app, 'garage');
    assert.equal(backup.version, BACKUP_VERSION);
    assert.equal(backup.exportedAt, '2026-12-18T15:04:00.000Z');
    const parsed = parseBackup(JSON.stringify(backup));
    assert.deepEqual(parsed, data);

    const dirty = structuredClone(backup);
    dirty.vehicles[0].vin = 'NOT-A-REAL-VIN';
    dirty.vehicles[0].oil.secret = 'nope';
    dirty.fuel[1].mpg = 99;
    const cleaned = parseBackup(dirty);
    assert.equal(cleaned.vehicles[0].vin, undefined);
    assert.equal(cleaned.vehicles[0].oil.secret, undefined);
    assert.equal(cleaned.fuel[1].mpg, undefined);
    assert.equal(cleaned.fuel[0].totalCost, 52.5);
    assert.equal(cleaned.fuel[1].pricePerGallon, 3.5);
    assert.deepEqual(checkVehicle(cleaned.vehicles[0]).value, cleaned.vehicles[0]);
  });

  it('fills missing timestamps from the export time', () => {
    const backup = buildBackup(sample(), new Date('2026-12-18T15:04:00.000Z'));
    delete backup.vehicles[0].createdAt;
    delete backup.vehicles[0].updatedAt;
    const parsed = parseBackup(backup);
    assert.equal(parsed.vehicles[0].createdAt, backup.exportedAt);
    assert.equal(parsed.vehicles[0].updatedAt, backup.exportedAt);
  });

  it('rejects backups that are not this app or that point at missing vehicles', () => {
    const data = sample();
    const backup = buildBackup(data, new Date('2026-12-18T00:00:00.000Z'));
    assert.throws(() => parseBackup('{'), /not valid JSON/);
    assert.throws(() => parseBackup(''), /not valid JSON/);
    assert.throws(() => parseBackup(null), /JSON object/);
    assert.throws(() => parseBackup([]), /JSON object/);
    assert.throws(() => parseBackup({ ...backup, app: 'other' }), /not a Garage backup/);
    assert.throws(() => parseBackup({ ...backup, version: 2 }), /Unsupported backup version/);
    assert.throws(() => parseBackup({ ...backup, fuel: null }), /vehicles, services, and fuel/);
    assert.throws(() => parseBackup({
      ...backup,
      services: [{ ...backup.services[0], vehicleId: 'missing01' }],
    }), /not in this backup/);
    assert.throws(() => parseBackup({
      ...backup,
      vehicles: [backup.vehicles[0], { ...backup.vehicles[0] }],
    }), /Duplicate vehicle id/);
    assert.throws(() => parseBackup({
      ...backup,
      services: [{ ...backup.services[0], category: 'Oil and Filter' }],
    }), /Pick a category/);
    assert.throws(() => parseBackup({
      ...backup,
      fuel: [{ ...backup.fuel[0], gallons: 0 }],
    }), /greater than 0/);
    assert.throws(() => parseBackup({
      ...backup,
      fuel: [{ ...backup.fuel[0], fullTank: 'yes' }],
    }), /full or partial/);
    assert.throws(() => parseBackup({
      ...backup,
      vehicles: Array.from({ length: LIMITS.vehicles + 1 }, () => ({})),
    }), /up to 100 vehicles/);

    const missingMake = checkVehicle({ id: 'vehicle01', model: 'S-10' });
    assert.equal(missingMake.ok, false);
    assert.equal(missingMake.errors[0].message, 'Make is required.');
    assert.ok(CATEGORIES.includes('Engine/Exhaust'));
    assert.ok(CATEGORIES.includes('Glass/Body'));
    assert.equal(CATEGORIES.length, 8);
  });
});

describe('CSV export', () => {
  it('quotes special characters and neutralizes spreadsheet formulas', () => {
    const csv = toCsv([
      { name: 'Smith, Pat', note: 'He said "hi"', evil: '=cmd', minus: '-bolt', plain: 'ok' },
    ], [
      { key: 'name', header: 'name' },
      { key: 'note', header: 'note' },
      { key: 'evil', header: 'evil' },
      { key: 'minus', header: 'minus' },
      { key: 'plain', header: 'plain' },
    ]);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.match(csv, /"Smith, Pat"/);
    assert.match(csv, /"He said ""hi"""/);
    assert.match(csv, /'=cmd/);
    assert.match(csv, /'-bolt/);
    assert.match(csv, /ok\r\n$/);
  });

  it('flattens vehicles, service, and fuel with computed MPG', () => {
    const data = sample();
    const vehicleRow = vehicleCsvRows(data.vehicles)[0];
    assert.equal(vehicleRow.oilViscosity, '5W-30');
    assert.equal(vehicleRow.nickname, 'Shop truck');
    const vehicleCsv = toCsv(vehicleCsvRows(data.vehicles), VEHICLE_CSV_COLUMNS);
    assert.match(vehicleCsv, /"He said ""check the tailgate"""/);

    const serviceRow = serviceCsvRows(data.services, data.vehicles)[0];
    assert.equal(serviceRow.who, 'DIY');
    assert.match(serviceRow.vehicle, /Shop truck/);

    const fuelRows = fuelCsvRows(data.fuel, data.vehicles);
    assert.equal(fuelRows[0].tank, 'Full');
    assert.equal(fuelRows[0].mpg, '');
    assert.equal(fuelRows[1].mpg, 36.4);
    assert.match(toCsv(fuelRows, FUEL_CSV_COLUMNS), /'=keep/);
  });
});

describe('starter vehicles', () => {
  it('lists the three shop starters and no personal identifiers', () => {
    assert.deepEqual(STARTER_VEHICLES.map((vehicle) => [vehicle.year, vehicle.make, vehicle.model, vehicle.engine]), [
      [1992, 'Chevy', 'S-10', '4.3L V6'],
      [2008, 'Mercury', 'Sable', '3.5L V6'],
      [2020, 'Subaru', 'WRX', '2.0L turbo boxer'],
    ]);
    const source = readFileSync(new URL('../js/starters.js', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\bvin\b/i);
    assert.doesNotMatch(source, /\b(license|plate|owner|address|phone|email)\b/i);
    for (const [index, seed] of STARTER_VEHICLES.entries()) {
      const result = checkVehicle({
        ...seed,
        id: `starter${index}1`,
        createdAt: TIME,
        updatedAt: TIME,
      });
      assert.equal(result.ok, true, JSON.stringify(result.errors));
      assert.equal(result.value.odometer, null);
      assert.equal('vin' in result.value, false);
    }
  });
});
