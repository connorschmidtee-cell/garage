import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  activeReminders,
  annotateFuel,
  checkFuel,
  checkService,
  checkVehicle,
  compareVehicles,
  computeFuelLog,
  costPerMile,
  daysUntil,
  entryFuelCost,
  fleetStats,
  formatGallons,
  formatMiles,
  formatMoney,
  formatMonthLabel,
  formatMpg,
  formatPerMile,
  formatPrice,
  highestReading,
  localISODate,
  monthlySeries,
  nextOdometer,
  recentMonths,
  reminderStatus,
  reminderSummary,
  roundMoney,
  roundPrice,
  spendTotals,
  trackedMiles,
  vehicleKey,
  vehicleName,
} from '../js/calc.js';

const TIME = '2026-01-01T00:00:00.000Z';

function vehicle(overrides = {}) {
  const result = checkVehicle({
    id: 'vehicle01',
    year: 1992,
    make: 'Chevy',
    model: 'S-10',
    engine: '4.3L V6',
    nickname: '',
    odometer: 171000,
    notes: '',
    createdAt: TIME,
    updatedAt: TIME,
    ...overrides,
  });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.value;
}

describe('fuel math', () => {
  it('computes MPG and cost per mile from the second full tank', () => {
    const log = computeFuelLog([
      { id: 'a', odometer: 1000, gallons: 12, fullTank: true, totalCost: 40 },
      { id: 'b', odometer: 1300, gallons: 10, fullTank: true, totalCost: 30 },
    ]);
    assert.equal(log.entries[0].mpg, null);
    assert.equal(log.entries[1].mpg, 30);
    assert.equal(log.entries[1].costPerMile, 0.1);
    assert.equal(log.entries[1].intervalMiles, 300);
    assert.equal(log.averageMpg, 30);
    assert.equal(log.fuelCostPerMile, 0.1);
  });

  it('includes partial fill-ups between full tanks and ignores partials before the first full tank', () => {
    const included = computeFuelLog([
      { id: 'full-a', odometer: 1000, gallons: 12, fullTank: true, totalCost: 40 },
      { id: 'partial', odometer: 1100, gallons: 4, fullTank: false, totalCost: 14 },
      { id: 'full-b', odometer: 1300, gallons: 10, fullTank: true, totalCost: 36 },
    ]);
    assert.equal(included.entries[1].mpg, null);
    assert.equal(included.entries[1].milesSincePrevious, 100);
    assert.equal(included.entries[2].mpg, 300 / 14);
    assert.equal(included.entries[2].costPerMile, 50 / 300);
    assert.equal(included.averageMpg, 300 / 14);

    const ignored = computeFuelLog([
      { id: 'early', odometer: 100, gallons: 5, fullTank: false, totalCost: 20 },
      { id: 'full-a', odometer: 1000, gallons: 12, fullTank: true, totalCost: 48 },
      { id: 'full-b', odometer: 1300, gallons: 10, fullTank: true, totalCost: 30 },
    ]);
    assert.equal(ignored.entries[2].mpg, 30);
    assert.equal(ignored.fuelCostPerMile, 0.1);
  });

  it('sorts by odometer and refuses negative distance', () => {
    const unordered = computeFuelLog([
      { id: 'b', odometer: 1300, gallons: 10, fullTank: true, totalCost: 30, date: '2026-12-01' },
      { id: 'a', odometer: 1000, gallons: 12, fullTank: true, totalCost: 40, date: '2026-10-01' },
    ]);
    assert.equal(unordered.entries.find((entry) => entry.id === 'b').mpg, 30);
    assert.equal(unordered.averageMpg, 30);

    const sameOdometer = computeFuelLog([
      { id: 'a', odometer: 500, gallons: 10, fullTank: true, totalCost: 30, date: '2026-10-01' },
      { id: 'b', odometer: 500, gallons: 10, fullTank: true, totalCost: 30, date: '2026-12-01' },
    ]);
    assert.equal(sameOdometer.entries[0].mpg, null);
    assert.equal(sameOdometer.entries[1].mpg, null);
    assert.equal(sameOdometer.averageMpg, null);
    assert.equal(sameOdometer.fuelCostPerMile, null);
  });

  it('does not invent MPG from an empty or unknown tank', () => {
    const empty = computeFuelLog([
      { id: 'a', odometer: 200, gallons: 10, fullTank: true, totalCost: 30 },
      { id: 'b', odometer: 500, gallons: 0, fullTank: true, totalCost: 0 },
    ]);
    assert.equal(empty.entries[1].mpg, null);
    assert.equal(empty.averageMpg, null);

    const text = computeFuelLog([
      { id: 'a', odometer: 1000, gallons: 10, fullTank: true, totalCost: 30 },
      { id: 'b', odometer: 1300, gallons: '10', fullTank: true, totalCost: 30 },
    ]);
    assert.equal(text.averageMpg, null);

    const noCost = computeFuelLog([
      { id: 'a', odometer: 0, gallons: 1, fullTank: true },
      { id: 'b', odometer: 100, gallons: 10, fullTank: true },
    ]);
    assert.equal(noCost.entries[1].mpg, 10);
    assert.equal(noCost.entries[1].costPerMile, null);
    assert.equal(noCost.fuelCostPerMile, null);
  });

  it('keeps a known interval when a later interval has an unknown price', () => {
    const log = computeFuelLog([
      { id: 'a', odometer: 0, gallons: 1, fullTank: true, totalCost: 3 },
      { id: 'b', odometer: 100, gallons: 10, fullTank: true, totalCost: 20 },
      { id: 'c', odometer: 150, gallons: 5, fullTank: false },
      { id: 'd', odometer: 200, gallons: 5, fullTank: true, totalCost: 10 },
    ]);
    assert.equal(log.entries[1].mpg, 10);
    assert.equal(log.entries[3].mpg, 10);
    assert.equal(log.entries[3].costPerMile, null);
    assert.equal(log.averageMpg, 10);
    assert.equal(log.fuelCostPerMile, 0.2);
  });

  it('does not mix odometers from different vehicles', () => {
    const annotated = annotateFuel([
      { id: 'a1', vehicleId: 'vehicle01', odometer: 1000, gallons: 12, fullTank: true, totalCost: 40 },
      { id: 'b1', vehicleId: 'vehicle02', odometer: 50000, gallons: 12, fullTank: true, totalCost: 40 },
      { id: 'a2', vehicleId: 'vehicle01', odometer: 1100, gallons: 10, fullTank: true, totalCost: 30 },
      { id: 'b2', vehicleId: 'vehicle02', odometer: 50600, gallons: 10, fullTank: true, totalCost: 30 },
    ]);
    assert.equal(annotated.entries.find((entry) => entry.id === 'a2').mpg, 10);
    assert.equal(annotated.entries.find((entry) => entry.id === 'b2').mpg, 60);
    assert.equal(annotated.averageMpg, 35);
    assert.equal(annotated.intervalMiles, 700);
  });

  it('prices a fill from total cost before price times gallons', () => {
    assert.equal(entryFuelCost({ totalCost: 5, pricePerGallon: 4, gallons: 2 }), 5);
    assert.equal(entryFuelCost({ totalCost: null, pricePerGallon: 4, gallons: 2 }), 8);
    assert.equal(entryFuelCost({ gallons: 2 }), null);
    assert.equal(roundMoney(3.499 * 10), 34.99);
    assert.equal(roundPrice(34.99 / 10), 3.499);
  });

  it('formats the shop-floor numbers', () => {
    assert.equal(formatMpg(400 / 15), '26.7');
    assert.equal(formatMpg(null), '—');
    assert.equal(formatPerMile(52.5 / 400), '$0.131/mi');
    assert.equal(formatMoney(42.5), '$42.50');
    assert.equal(formatMoney(null), '—');
    assert.equal(formatMiles(171000), '171,000 mi');
    assert.equal(formatMiles(1.5), '1.5 mi');
    assert.equal(formatGallons(11), '11 gal');
    assert.equal(formatPrice(3.5), '$3.500');
    assert.equal(costPerMile(10, 0), null);
    assert.equal(costPerMile(10, 50), 0.2);
  });
});

describe('spend and fleet totals', () => {
  it('sums fuel and service by month and vehicle', () => {
    const fuel = [
      { vehicleId: 'vehicle01', date: '2026-12-01', gallons: 11, totalCost: 38.5 },
      { vehicleId: 'vehicle01', date: '2026-11-01', gallons: 4, totalCost: 14 },
      { vehicleId: 'vehicle02', date: '2026-12-02', gallons: 8, totalCost: 30 },
    ];
    const services = [
      { vehicleId: 'vehicle01', date: '2026-12-10', cost: 42.5 },
      { vehicleId: 'vehicle02', date: '2026-12-11', cost: 180 },
      { vehicleId: 'vehicle01', date: '2026-12-12', cost: null },
    ];
    const december = spendTotals(fuel, services, { month: '2026-12', vehicleId: 'vehicle01' });
    assert.equal(december.fuel, 38.5);
    assert.equal(december.maintenance, 42.5);
    assert.equal(december.total, 81);
    assert.equal(december.fuelCount, 1);
    assert.equal(december.serviceCount, 2);

    const series = monthlySeries(fuel, services, { today: '2026-12-18', months: 3, vehicleId: 'vehicle01' });
    assert.deepEqual(series.map((month) => month.month), ['2026-10', '2026-11', '2026-12']);
    assert.equal(series[1].fuel, 14);
    assert.equal(series[2].maintenance, 42.5);
    assert.deepEqual(recentMonths('2026-01-15', 3), ['2025-11', '2025-12', '2026-01']);
    assert.equal(formatMonthLabel('2026-12'), 'Dec');
    assert.equal(formatMonthLabel('2025-11', { withYear: true }), 'Nov 25');
  });

  it('reports tank-to-tank MPG and all-in cost per mile for one vehicle', () => {
    const s10 = vehicle({ id: 'vehicle01', odometer: 171000 });
    const other = vehicle({ id: 'vehicle02', year: 2008, make: 'Mercury', model: 'Sable', odometer: 100000 });
    const fuel = [
      fill({ id: 'fuel0001', date: '2026-10-01', odometer: 170000, gallons: 15, totalCost: 52.5 }),
      fill({ id: 'fuel0002', date: '2026-11-01', odometer: 170180, gallons: 4, totalCost: 14, fullTank: false }),
      fill({ id: 'fuel0003', date: '2026-12-01', odometer: 170400, gallons: 11, totalCost: 38.5 }),
      fill({ id: 'fuel0004', vehicleId: 'vehicle02', date: '2026-12-02', odometer: 1000, gallons: 10, totalCost: 40 }),
      fill({ id: 'fuel0005', vehicleId: 'vehicle02', date: '2026-12-03', odometer: 1200, gallons: 10, totalCost: 40 }),
    ];
    const services = [
      { id: 'service01', vehicleId: 'vehicle01', date: '2026-12-10', odometer: 170800, cost: 42.5 },
      { id: 'service02', vehicleId: 'vehicle02', date: '2025-06-01', odometer: 100000, cost: 180 },
    ];
    const stats = fleetStats({
      vehicles: [s10, other],
      fuel,
      services,
      today: '2026-12-18',
      vehicleId: 'vehicle01',
    });
    assert.equal(formatMpg(stats.averageMpg), '26.7');
    assert.equal(formatPerMile(stats.fuelCostPerMile), '$0.131/mi');
    assert.equal(stats.monthFuel, 38.5);
    assert.equal(stats.monthMaintenance, 42.5);
    assert.equal(stats.allFuel, 105);
    assert.equal(stats.allMaintenance, 42.5);
    assert.equal(stats.trackedMiles, 1000);
    assert.ok(Math.abs(stats.allInCostPerMile - 0.1475) < 1e-9);

    const combined = fleetStats({ vehicles: [s10, other], fuel, services, today: '2026-12-18' });
    assert.equal(combined.allMaintenance, 222.5);
    assert.ok(combined.averageMpg < 30);
  });
});

describe('reminders', () => {
  const today = '2026-12-18';

  it('marks mileage and dates overdue, soon, or scheduled', () => {
    assert.equal(reminderStatus({ dueMileage: 1000, odometer: 1000, today }).status, 'overdue');
    assert.equal(reminderStatus({ dueMileage: 1000, odometer: 1010, today }).status, 'overdue');
    assert.equal(reminderStatus({ dueMileage: 1500, odometer: 1000, today }).status, 'soon');
    assert.equal(reminderStatus({ dueMileage: 1501, odometer: 1000, today }).status, 'ok');
    assert.equal(reminderStatus({ dueDate: today, today }).status, 'overdue');
    assert.equal(reminderStatus({ dueDate: '2026-12-17', today }).status, 'overdue');
    assert.equal(reminderStatus({ dueDate: '2027-01-17', today }).status, 'soon');
    assert.equal(reminderStatus({ dueDate: '2027-01-18', today }).status, 'ok');
    assert.equal(reminderStatus({ dueMileage: 5000, dueDate: today, odometer: 1000, today }).status, 'overdue');
    assert.equal(reminderStatus({ dueMileage: 1200, dueDate: '2027-06-01', odometer: 1000, today }).status, 'soon');
    assert.equal(reminderStatus({ today }).status, 'none');
    assert.equal(reminderStatus({ dueMileage: 1000, odometer: null, today }).status, 'ok');
    assert.equal(reminderStatus({ dueMileage: 1000, odometer: null, today }).milesRemaining, null);
    assert.equal(daysUntil('2024-02-28', '2024-03-01'), 2);
    assert.equal(daysUntil('2026-12-18', '2027-01-17'), 30);
    assert.equal(localISODate(new Date(2026, 11, 18, 23, 30)), '2026-12-18');
  });

  it('uses the latest service in each category and describes what is left', () => {
    const vehicles = [
      vehicle({ id: 'vehicle01', odometer: 171000 }),
      vehicle({ id: 'vehicle02', year: 2008, make: 'Mercury', model: 'Sable', odometer: null }),
    ];
    const services = [
      service({ id: 'service01', date: '2026-01-01', odometer: 160000, dueMileage: 165000, dueDate: null }),
      service({ id: 'service02', date: '2026-12-10', odometer: 170800, dueMileage: 171300, dueDate: '2027-06-01' }),
      service({ id: 'service03', date: '2026-12-12', odometer: 171000, category: 'Brakes', dueMileage: null, dueDate: null }),
      service({ id: 'service04', vehicleId: 'vehicle02', date: '2025-06-01', odometer: 100000, category: 'Brakes', dueMileage: null, dueDate: '2026-01-01', diy: false }),
    ];
    const reminders = activeReminders(services, vehicles, today);
    assert.equal(reminders.length, 2);
    const oil = reminders.find((item) => item.category === 'Oil & Filter');
    const brakes = reminders.find((item) => item.vehicleId === 'vehicle02');
    assert.equal(oil.serviceId, 'service02');
    assert.equal(oil.status, 'soon');
    assert.equal(reminderSummary(oil), `Due in 300 mi · Due in ${oil.daysRemaining} days`);
    assert.equal(brakes.status, 'overdue');
    assert.match(reminderSummary(brakes), /days overdue$/);
    assert.equal(reminderSummary({
      dueMileage: 1000,
      dueDate: null,
      milesRemaining: null,
      daysRemaining: null,
    }), 'Due at 1,000 mi');
    assert.equal(reminderSummary({ dueMileage: 10, dueDate: null, milesRemaining: 0, daysRemaining: null }), 'Due now');
    assert.equal(reminderSummary({ dueMileage: null, dueDate: today, milesRemaining: null, daysRemaining: 0 }), 'Due today');
    assert.equal(reminderSummary({ dueMileage: null, dueDate: '2026-12-17', milesRemaining: null, daysRemaining: -1 }), '1 day overdue');
    assert.equal(reminderSummary({ dueMileage: null, dueDate: '2026-12-19', milesRemaining: null, daysRemaining: 1 }), 'Due in 1 day');
  });
});

describe('vehicle helpers', () => {
  it('names, matches, and orders vehicles without using a nickname as the only identity', () => {
    const named = vehicle({ nickname: 'Shop truck' });
    assert.equal(vehicleName(named), 'Shop truck · 1992 Chevy S-10');
    assert.equal(vehicleName(vehicle({ nickname: '  ' })), '1992 Chevy S-10');
    assert.equal(vehicleKey(vehicle({ make: 'CHEVY' })), vehicleKey({ year: 1992, make: 'chevy', model: 's-10' }));
    assert.notEqual(vehicleKey(vehicle({ year: 1993 })), vehicleKey(vehicle()));
    const ordered = [vehicle({ year: 1992 }), vehicle({ id: 'vehicle02', year: 2020, make: 'Subaru', model: 'WRX' })].sort(compareVehicles);
    assert.equal(ordered[0].model, 'WRX');
    assert.equal(nextOdometer(null, 10), 10);
    assert.equal(nextOdometer(20, 10), 20);
    assert.equal(nextOdometer(20, null), 20);
    assert.equal(highestReading([{ odometer: 5 }, { odometer: 8 }, { odometer: null }]), 8);
    assert.equal(trackedMiles([10]), null);
    assert.equal(trackedMiles([10, 10]), null);
    assert.equal(trackedMiles([10, 25]), 15);
  });
});

function fill(overrides) {
  return {
    vehicleId: 'vehicle01',
    fullTank: true,
    pricePerGallon: 3.5,
    ...overrides,
  };
}

function service(overrides) {
  return {
    id: 'service01',
    vehicleId: 'vehicle01',
    date: '2026-12-10',
    odometer: 170800,
    category: 'Oil & Filter',
    diy: true,
    cost: 42.5,
    partNumbers: '',
    notes: '',
    dueMileage: null,
    dueDate: null,
    createdAt: TIME,
    updatedAt: TIME,
    ...overrides,
  };
}
