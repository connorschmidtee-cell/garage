/**
 * Pure garage math and backup rules.
 *
 * MPG uses the full-tank method: gallons burned between two full tanks are
 * the partial fills after the previous full tank, plus the gallons of the
 * closing full tank. The opening fill only sets the odometer anchor.
 * Partials before the first full tank are ignored because the tank level
 * before that fill is unknown. Each vehicle is calculated on its own.
 */

export const BACKUP_VERSION = 1;
export const SOON_MILES = 500;
export const SOON_DAYS = 30;
export const LIMITS = { vehicles: 100, services: 10000, fuel: 10000 };

export const CATEGORIES = Object.freeze([
  'Oil & Filter',
  'Transmission',
  'Brakes',
  'Tires',
  'Engine/Exhaust',
  'Glass/Body',
  'Fluids',
  'Other',
]);

const ID_RE = /^[A-Za-z0-9_-]{8,80}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[$,]/g, '');
  if (!cleaned) return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
}

export function roundMoney(value) {
  return Math.round(Number((value * 100).toFixed(8))) / 100;
}

export function roundPrice(value) {
  return Math.round(Number((value * 1000).toFixed(8))) / 1000;
}

export function isISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function localISODate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysUntil(today, due) {
  if (!isISODate(today) || !isISODate(due)) return null;
  const start = isoToLocal(today).getTime();
  const end = isoToLocal(due).getTime();
  return Math.round((end - start) / 86400000);
}

export function recentMonths(today, count = 6) {
  if (!isISODate(today)) throw new Error('today must be YYYY-MM-DD');
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const keys = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(year, month - 1 - offset, 1);
    keys.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

export function formatMonthLabel(yearMonth, { withYear = false } = {}) {
  const [year, month] = String(yearMonth).split('-').map(Number);
  const name = MONTHS[month - 1];
  if (!name || !year) return String(yearMonth);
  return withYear ? `${name} ${String(year).slice(-2)}` : name;
}

export function formatMiles(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const digits = Number.isInteger(value) ? 0 : 1;
  const text = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${text} mi`;
}

export function formatMoney(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

export function formatPerMile(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(3)}/mi`;
}

export function formatMpg(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return (Math.round(value * 10) / 10).toFixed(1);
}

export function formatGallons(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value)} gal`;
}

export function formatPrice(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(3)}`;
}

export function vehicleName(vehicle) {
  const parts = [vehicle?.year, vehicle?.make, vehicle?.model]
    .filter((part) => part != null && String(part).trim() !== '')
    .map((part) => String(part).trim());
  const base = parts.join(' ');
  const nickname = typeof vehicle?.nickname === 'string' ? vehicle.nickname.trim() : '';
  if (nickname && base) return `${nickname} · ${base}`;
  return nickname || base || 'Vehicle';
}

export function vehicleKey(vehicle) {
  return [vehicle?.year ?? '', vehicle?.make ?? '', vehicle?.model ?? '']
    .map((part) => String(part).trim().toLowerCase())
    .join('|');
}

export function compareVehicles(a, b) {
  const yearA = typeof a.year === 'number' ? a.year : -1;
  const yearB = typeof b.year === 'number' ? b.year : -1;
  if (yearA !== yearB) return yearB - yearA;
  return vehicleName(a).localeCompare(vehicleName(b));
}

export function nextOdometer(current, reading) {
  const readingOk = typeof reading === 'number' && Number.isFinite(reading);
  const currentOk = typeof current === 'number' && Number.isFinite(current);
  if (!readingOk) return currentOk ? current : null;
  if (!currentOk) return reading;
  return Math.max(current, reading);
}

export function highestReading(rows) {
  let max = null;
  for (const row of rows || []) {
    if (typeof row?.odometer === 'number' && Number.isFinite(row.odometer)) {
      max = max == null ? row.odometer : Math.max(max, row.odometer);
    }
  }
  return max;
}

export function entryFuelCost(entry) {
  if (typeof entry?.totalCost === 'number' && Number.isFinite(entry.totalCost)) return entry.totalCost;
  if (
    typeof entry?.pricePerGallon === 'number' && Number.isFinite(entry.pricePerGallon) &&
    typeof entry?.gallons === 'number' && Number.isFinite(entry.gallons)
  ) {
    return entry.pricePerGallon * entry.gallons;
  }
  return null;
}

export function costPerMile(cost, miles) {
  if (typeof cost !== 'number' || typeof miles !== 'number') return null;
  if (!Number.isFinite(cost) || !Number.isFinite(miles) || miles <= 0) return null;
  return cost / miles;
}

export function trackedMiles(readings) {
  const nums = (readings || []).filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (nums.length < 2) return null;
  const span = Math.max(...nums) - Math.min(...nums);
  return span > 0 ? span : null;
}

export function trackedMilesForVehicle(vehicle, fuel, services) {
  const readings = [];
  if (typeof vehicle?.odometer === 'number' && Number.isFinite(vehicle.odometer)) readings.push(vehicle.odometer);
  for (const row of fuel || []) {
    if (row.vehicleId === vehicle?.id && typeof row.odometer === 'number') readings.push(row.odometer);
  }
  for (const row of services || []) {
    if (row.vehicleId === vehicle?.id && typeof row.odometer === 'number') readings.push(row.odometer);
  }
  return trackedMiles(readings);
}

export function computeFuelLog(entries) {
  const source = Array.isArray(entries) ? entries : [];
  const usable = [];
  source.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    if (typeof entry.odometer !== 'number' || !Number.isFinite(entry.odometer)) return;
    if (typeof entry.gallons !== 'number' || !Number.isFinite(entry.gallons) || entry.gallons < 0) return;
    usable.push({ entry, index });
  });
  usable.sort((a, b) => {
    if (a.entry.odometer !== b.entry.odometer) return a.entry.odometer - b.entry.odometer;
    const byDate = String(a.entry.date || '').localeCompare(String(b.entry.date || ''));
    if (byDate) return byDate;
    return a.index - b.index;
  });

  const stats = new Map();
  let anchor = null;
  let pendingGallons = 0;
  let pendingCost = 0;
  let pendingKnown = true;
  let previousOdometer = null;
  let intervalMiles = 0;
  let intervalGallons = 0;
  let intervalCost = 0;
  let costMiles = 0;

  for (const row of usable) {
    const full = row.entry.fullTank === true;
    const cost = entryFuelCost(row.entry);
    let mpg = null;
    let rowCostPerMile = null;
    let rowIntervalMiles = null;
    let rowIntervalGallons = null;
    let milesSincePrevious = null;
    if (previousOdometer != null && row.entry.odometer > previousOdometer) {
      milesSincePrevious = row.entry.odometer - previousOdometer;
    }

    if (full && anchor == null) {
      anchor = row.entry.odometer;
      pendingGallons = 0;
      pendingCost = 0;
      pendingKnown = true;
    } else if (full && row.entry.odometer > anchor) {
      rowIntervalMiles = row.entry.odometer - anchor;
      rowIntervalGallons = pendingGallons + row.entry.gallons;
      const known = pendingKnown && cost != null;
      const rowIntervalCost = known ? pendingCost + cost : null;
      if (rowIntervalGallons > 0) mpg = rowIntervalMiles / rowIntervalGallons;
      if (rowIntervalMiles > 0 && rowIntervalCost != null) rowCostPerMile = rowIntervalCost / rowIntervalMiles;
      if (mpg != null) {
        intervalMiles += rowIntervalMiles;
        intervalGallons += rowIntervalGallons;
      }
      if (rowIntervalCost != null && rowIntervalMiles > 0) {
        intervalCost += rowIntervalCost;
        costMiles += rowIntervalMiles;
      }
      anchor = row.entry.odometer;
      pendingGallons = 0;
      pendingCost = 0;
      pendingKnown = true;
    } else if (!full && anchor != null && row.entry.odometer >= anchor) {
      pendingGallons += row.entry.gallons;
      if (cost == null) pendingKnown = false;
      else pendingCost += cost;
    }

    previousOdometer = row.entry.odometer;
    stats.set(row.index, {
      mpg,
      costPerMile: rowCostPerMile,
      intervalMiles: rowIntervalMiles,
      intervalGallons: rowIntervalGallons,
      milesSincePrevious,
    });
  }

  return {
    entries: source.map((entry, index) => ({
      ...entry,
      ...(stats.get(index) || {
        mpg: null,
        costPerMile: null,
        intervalMiles: null,
        intervalGallons: null,
        milesSincePrevious: null,
      }),
    })),
    averageMpg: intervalGallons > 0 ? intervalMiles / intervalGallons : null,
    fuelCostPerMile: costMiles > 0 ? intervalCost / costMiles : null,
    intervalMiles,
    intervalGallons,
    intervalCost,
    costMiles,
  };
}

export function annotateFuel(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const groups = new Map();
  list.forEach((entry, index) => {
    const id = entry?.vehicleId ?? '';
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(index);
  });
  const annotated = list.map((entry) => ({ ...entry }));
  let intervalMiles = 0;
  let intervalGallons = 0;
  let intervalCost = 0;
  let costMiles = 0;
  for (const indexes of groups.values()) {
    const log = computeFuelLog(indexes.map((index) => list[index]));
    log.entries.forEach((entry, offset) => {
      annotated[indexes[offset]] = entry;
    });
    intervalMiles += log.intervalMiles;
    intervalGallons += log.intervalGallons;
    intervalCost += log.intervalCost;
    costMiles += log.costMiles;
  }
  return {
    entries: annotated,
    averageMpg: intervalGallons > 0 ? intervalMiles / intervalGallons : null,
    fuelCostPerMile: costMiles > 0 ? intervalCost / costMiles : null,
    intervalMiles,
    intervalGallons,
    intervalCost,
    costMiles,
  };
}

export function spendTotals(fuel, services, filter = {}) {
  const { vehicleId = null, month = null } = filter;
  const inScope = (row) => {
    if (vehicleId && row?.vehicleId !== vehicleId) return false;
    if (month && !String(row?.date || '').startsWith(month)) return false;
    return true;
  };
  let fuelCost = 0;
  let maintenance = 0;
  let fuelCount = 0;
  let serviceCount = 0;
  for (const row of fuel || []) {
    if (!inScope(row)) continue;
    fuelCount += 1;
    const cost = entryFuelCost(row);
    if (cost != null) fuelCost += cost;
  }
  for (const row of services || []) {
    if (!inScope(row)) continue;
    serviceCount += 1;
    if (typeof row.cost === 'number' && Number.isFinite(row.cost)) maintenance += row.cost;
  }
  return {
    fuel: fuelCost,
    maintenance,
    total: fuelCost + maintenance,
    fuelCount,
    serviceCount,
  };
}

export function monthlySeries(fuel, services, { today, months = 6, vehicleId = null } = {}) {
  return recentMonths(today, months).map((month) => ({
    month,
    label: formatMonthLabel(month),
    ...spendTotals(fuel, services, { vehicleId, month }),
  }));
}

export function fleetStats({ vehicles = [], fuel = [], services = [], today, vehicleId = null } = {}) {
  const selected = vehicleId ? vehicles.filter((vehicle) => vehicle.id === vehicleId) : vehicles.slice();
  const ids = new Set(selected.map((vehicle) => vehicle.id));
  const fuelRows = (fuel || []).filter((row) => ids.has(row.vehicleId));
  const serviceRows = (services || []).filter((row) => ids.has(row.vehicleId));
  const annotated = annotateFuel(fuelRows);
  const month = String(today || '').slice(0, 7);
  const monthSpend = spendTotals(fuelRows, serviceRows, { month });
  const allSpend = spendTotals(fuelRows, serviceRows, {});
  let tracked = 0;
  let sawMiles = false;
  for (const vehicle of selected) {
    const span = trackedMilesForVehicle(vehicle, fuelRows, serviceRows);
    if (span != null) {
      tracked += span;
      sawMiles = true;
    }
  }
  const miles = sawMiles ? tracked : null;
  return {
    averageMpg: annotated.averageMpg,
    fuelCostPerMile: annotated.fuelCostPerMile,
    intervalMiles: annotated.intervalMiles,
    monthFuel: monthSpend.fuel,
    monthMaintenance: monthSpend.maintenance,
    monthTotal: monthSpend.total,
    allFuel: allSpend.fuel,
    allMaintenance: allSpend.maintenance,
    allTotal: allSpend.total,
    trackedMiles: miles,
    allInCostPerMile: miles ? allSpend.total / miles : null,
    log: annotated,
  };
}

export function reminderStatus({
  dueMileage = null,
  dueDate = null,
  odometer = null,
  today,
  soonMiles = SOON_MILES,
  soonDays = SOON_DAYS,
} = {}) {
  const hasMiles = typeof dueMileage === 'number' && Number.isFinite(dueMileage);
  const hasDate = isISODate(dueDate);
  if (!hasMiles && !hasDate) {
    return { status: 'none', mileage: null, date: null, milesRemaining: null, daysRemaining: null };
  }

  let mileage = null;
  let milesRemaining = null;
  if (hasMiles) {
    if (typeof odometer === 'number' && Number.isFinite(odometer)) {
      milesRemaining = dueMileage - odometer;
      if (milesRemaining <= 0) mileage = 'overdue';
      else if (milesRemaining <= soonMiles) mileage = 'soon';
      else mileage = 'ok';
    } else {
      mileage = 'ok';
    }
  }

  let date = null;
  let daysRemaining = null;
  if (hasDate) {
    daysRemaining = daysUntil(today, dueDate);
    if (daysRemaining == null) date = null;
    else if (daysRemaining <= 0) date = 'overdue';
    else if (daysRemaining <= soonDays) date = 'soon';
    else date = 'ok';
  }

  return {
    status: worseStatus(mileage, date),
    mileage,
    date,
    milesRemaining,
    daysRemaining,
  };
}

export function reminderSummary(reminder) {
  const parts = [];
  if (typeof reminder.dueMileage === 'number' && Number.isFinite(reminder.dueMileage)) {
    if (reminder.milesRemaining == null) parts.push(`Due at ${formatMiles(reminder.dueMileage)}`);
    else if (reminder.milesRemaining < 0) parts.push(`${formatMiles(Math.abs(reminder.milesRemaining))} overdue`);
    else if (reminder.milesRemaining === 0) parts.push('Due now');
    else parts.push(`Due in ${formatMiles(reminder.milesRemaining)}`);
  }
  if (isISODate(reminder.dueDate)) {
    const days = reminder.daysRemaining;
    if (days == null) parts.push(`Due ${reminder.dueDate}`);
    else if (days < 0) {
      const count = Math.abs(days);
      parts.push(`${count} ${count === 1 ? 'day' : 'days'} overdue`);
    } else if (days === 0) parts.push('Due today');
    else parts.push(`Due in ${days} ${days === 1 ? 'day' : 'days'}`);
  }
  return parts.join(' · ');
}

export function activeReminders(services, vehicles, today, options = {}) {
  const known = new Map((vehicles || []).map((vehicle) => [
    vehicle.id,
    typeof vehicle.odometer === 'number' && Number.isFinite(vehicle.odometer) ? vehicle.odometer : null,
  ]));
  const groups = new Map();
  for (const service of services || []) {
    if (!service || !known.has(service.vehicleId)) continue;
    const key = `${service.vehicleId}\u0000${service.category}`;
    const list = groups.get(key);
    if (list) list.push(service);
    else groups.set(key, [service]);
  }

  const reminders = [];
  for (const list of groups.values()) {
    list.sort((a, b) => {
      const byDate = String(b.date || '').localeCompare(String(a.date || ''));
      if (byDate) return byDate;
      const odometerA = typeof a.odometer === 'number' ? a.odometer : -1;
      const odometerB = typeof b.odometer === 'number' ? b.odometer : -1;
      if (odometerA !== odometerB) return odometerB - odometerA;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    const latest = list[0];
    const state = reminderStatus({
      dueMileage: latest.dueMileage ?? null,
      dueDate: latest.dueDate ?? null,
      odometer: known.get(latest.vehicleId),
      today,
      soonMiles: options.soonMiles,
      soonDays: options.soonDays,
    });
    if (state.status === 'none') continue;
    reminders.push({
      vehicleId: latest.vehicleId,
      serviceId: latest.id,
      category: latest.category,
      dueMileage: latest.dueMileage ?? null,
      dueDate: latest.dueDate ?? null,
      date: latest.date,
      ...state,
    });
  }

  const rank = { overdue: 0, soon: 1, ok: 2, none: 3 };
  reminders.sort((a, b) => {
    const byStatus = rank[a.status] - rank[b.status];
    if (byStatus) return byStatus;
    const milesA = a.milesRemaining ?? Number.POSITIVE_INFINITY;
    const milesB = b.milesRemaining ?? Number.POSITIVE_INFINITY;
    if (milesA !== milesB) return milesA - milesB;
    const daysA = a.daysRemaining ?? Number.POSITIVE_INFINITY;
    const daysB = b.daysRemaining ?? Number.POSITIVE_INFINITY;
    return daysA - daysB;
  });
  return reminders;
}

export function buildBackup(data, now = new Date()) {
  return {
    app: 'garage',
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    vehicles: data?.vehicles ?? [],
    services: data?.services ?? [],
    fuel: data?.fuel ?? [],
  };
}

export function parseBackup(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch {
      throw new Error('Backup is not valid JSON.');
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Backup must be a JSON object.');
  }
  if (data.app !== 'garage') throw new Error('This file is not a Garage backup.');
  if (data.version !== BACKUP_VERSION) throw new Error('Unsupported backup version.');
  if (!Array.isArray(data.vehicles) || !Array.isArray(data.services) || !Array.isArray(data.fuel)) {
    throw new Error('Backup must include vehicles, services, and fuel arrays.');
  }
  if (data.vehicles.length > LIMITS.vehicles) {
    throw new Error(`A backup can include up to ${LIMITS.vehicles} vehicles.`);
  }
  if (data.services.length > LIMITS.services) {
    throw new Error(`A backup can include up to ${LIMITS.services} service entries.`);
  }
  if (data.fuel.length > LIMITS.fuel) {
    throw new Error(`A backup can include up to ${LIMITS.fuel} fill-ups.`);
  }

  const fallbackTime = typeof data.exportedAt === 'string' && Number.isFinite(Date.parse(data.exportedAt))
    ? data.exportedAt
    : new Date(0).toISOString();
  const vehicles = data.vehicles.map((row, index) => {
    const result = checkVehicle(row, { fallbackTime, label: `Vehicle ${index + 1}` });
    if (!result.ok) throw new Error(`${`Vehicle ${index + 1}`}: ${result.errors[0].message}`);
    return result.value;
  });
  assertUnique(vehicles, 'vehicle');
  const vehicleIds = new Set(vehicles.map((vehicle) => vehicle.id));
  const services = data.services.map((row, index) => {
    const result = checkService(row, { fallbackTime, vehicleIds, label: `Service entry ${index + 1}` });
    if (!result.ok) throw new Error(`Service entry ${index + 1}: ${result.errors[0].message}`);
    return result.value;
  });
  assertUnique(services, 'service');
  const fuel = data.fuel.map((row, index) => {
    const result = checkFuel(row, { fallbackTime, vehicleIds, label: `Fill-up ${index + 1}` });
    if (!result.ok) throw new Error(`Fill-up ${index + 1}: ${result.errors[0].message}`);
    return result.value;
  });
  assertUnique(fuel, 'fill-up');
  return { vehicles, services, fuel };
}

export function checkVehicle(input, { fallbackTime = new Date().toISOString(), label = 'Vehicle' } = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: [{ field: 'id', message: `${label} is not an object.` }], value: null };
  }
  const id = readId(input.id, errors, label);
  const year = readNumber(input.year, {
    field: 'year', label: 'Year', required: false, integer: true, min: 1900, max: 2100, errors,
  });
  const make = readString(input.make, { field: 'make', label: 'Make', required: true, max: 40, errors });
  const model = readString(input.model, { field: 'model', label: 'Model', required: true, max: 40, errors });
  const engine = readString(input.engine, { field: 'engine', label: 'Engine', max: 60, errors });
  const nickname = readString(input.nickname, { field: 'nickname', label: 'Nickname', max: 40, errors });
  const odometer = readNumber(input.odometer, {
    field: 'odometer', label: 'Odometer', required: false, min: 0, max: 9999999, errors,
  });
  const notes = readString(input.notes, { field: 'notes', label: 'Notes', max: 2000, errors });
  const oil = readGroup(input.oil, ['viscosity', 'capacity', 'spec'], 'oil', errors);
  const fluids = readGroup(
    input.fluids,
    ['coolant', 'transmission', 'brake', 'powerSteering', 'differential'],
    'fluids',
    errors,
  );
  const tires = readGroup(input.tires, ['size', 'pressureFront', 'pressureRear'], 'tires', errors);
  const filters = readGroup(input.filters, ['oil', 'air', 'cabin', 'fuel'], 'filters', errors);
  if (errors.length) return { ok: false, errors, value: null };
  return {
    ok: true,
    errors: [],
    value: {
      id,
      year,
      make,
      model,
      engine,
      nickname,
      odometer,
      notes,
      oil,
      fluids,
      tires,
      filters,
      createdAt: readTimestamp(input.createdAt, fallbackTime),
      updatedAt: readTimestamp(input.updatedAt, fallbackTime),
    },
  };
}

export function checkService(input, { fallbackTime = new Date().toISOString(), vehicleIds = null, label = 'Service entry' } = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: [{ field: 'id', message: `${label} is not an object.` }], value: null };
  }
  const id = readId(input.id, errors, label);
  const vehicleId = readVehicleRef(input.vehicleId, errors, vehicleIds);
  const date = readDate(input.date, { field: 'date', label: 'Date', required: true, errors });
  const odometer = readNumber(input.odometer, {
    field: 'odometer', label: 'Odometer', required: true, min: 0, max: 9999999, errors,
  });
  const category = typeof input.category === 'string' ? input.category : '';
  if (!CATEGORIES.includes(category)) errors.push({ field: 'category', message: 'Pick a category.' });
  const diy = readBoolean(input.diy, {
    field: 'diy',
    message: 'Say whether the work was DIY or a shop.',
    errors,
  });
  const cost = readNumber(input.cost, {
    field: 'cost', label: 'Cost', required: false, min: 0, max: 100000, errors,
  });
  const partNumbers = readString(input.partNumbers, {
    field: 'partNumbers', label: 'Part numbers', max: 120, errors,
  });
  const notes = readString(input.notes, { field: 'notes', label: 'Notes', max: 2000, errors });
  const dueMileage = readNumber(input.dueMileage, {
    field: 'dueMileage', label: 'Due mileage', required: false, min: 0, max: 9999999, errors,
  });
  const dueDate = readDate(input.dueDate, { field: 'dueDate', label: 'Due date', required: false, errors });
  if (errors.length) return { ok: false, errors, value: null };
  return {
    ok: true,
    errors: [],
    value: {
      id,
      vehicleId,
      date,
      odometer,
      category,
      diy,
      cost,
      partNumbers,
      notes,
      dueMileage,
      dueDate,
      createdAt: readTimestamp(input.createdAt, fallbackTime),
      updatedAt: readTimestamp(input.updatedAt, fallbackTime),
    },
  };
}

export function checkFuel(input, { fallbackTime = new Date().toISOString(), vehicleIds = null, label = 'Fill-up' } = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: [{ field: 'id', message: `${label} is not an object.` }], value: null };
  }
  const id = readId(input.id, errors, label);
  const vehicleId = readVehicleRef(input.vehicleId, errors, vehicleIds);
  const date = readDate(input.date, { field: 'date', label: 'Date', required: true, errors });
  const odometer = readNumber(input.odometer, {
    field: 'odometer', label: 'Odometer', required: true, min: 0, max: 9999999, errors,
  });
  const gallons = readNumber(input.gallons, {
    field: 'gallons', label: 'Gallons', required: true, min: 0, max: 200, greaterThan: 0, errors,
  });
  let pricePerGallon = readNumber(input.pricePerGallon, {
    field: 'pricePerGallon', label: 'Price per gallon', required: false, min: 0, max: 100, errors,
  });
  let totalCost = readNumber(input.totalCost, {
    field: 'totalCost', label: 'Total cost', required: false, min: 0, max: 100000, errors,
  });
  if (pricePerGallon == null && totalCost == null && !errors.some((error) => error.field === 'pricePerGallon' || error.field === 'totalCost')) {
    errors.push({ field: 'pricePerGallon', message: 'Enter a price per gallon or a total cost.' });
  }
  const fullTank = readBoolean(input.fullTank, {
    field: 'fullTank',
    message: 'Say whether the tank was full or partial.',
    errors,
  });
  const notes = readString(input.notes, { field: 'notes', label: 'Notes', max: 2000, errors });
  if (errors.length) return { ok: false, errors, value: null };
  if (pricePerGallon != null && totalCost == null) totalCost = roundMoney(gallons * pricePerGallon);
  if (totalCost != null && pricePerGallon == null && gallons > 0) pricePerGallon = roundPrice(totalCost / gallons);
  return {
    ok: true,
    errors: [],
    value: {
      id,
      vehicleId,
      date,
      odometer,
      gallons,
      pricePerGallon,
      totalCost,
      fullTank,
      notes,
      createdAt: readTimestamp(input.createdAt, fallbackTime),
      updatedAt: readTimestamp(input.updatedAt, fallbackTime),
    },
  };
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function toCsv(rows, columns) {
  const header = columns.map((column) => csvCell(column.header)).join(',');
  const lines = (rows || []).map((row) => columns.map((column) => csvCell(row[column.key])).join(','));
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}

export const VEHICLE_CSV_COLUMNS = columns([
  ['id', 'id'],
  ['year', 'year'],
  ['make', 'make'],
  ['model', 'model'],
  ['engine', 'engine'],
  ['nickname', 'nickname'],
  ['odometer', 'odometer'],
  ['notes', 'notes'],
  ['oilViscosity', 'oil viscosity'],
  ['oilCapacity', 'oil capacity'],
  ['oilSpec', 'oil spec'],
  ['coolant', 'coolant'],
  ['transmission', 'transmission'],
  ['brake', 'brake fluid'],
  ['powerSteering', 'power steering'],
  ['differential', 'differential'],
  ['tireSize', 'tire size'],
  ['tirePressureFront', 'tire pressure front'],
  ['tirePressureRear', 'tire pressure rear'],
  ['filterOil', 'oil filter'],
  ['filterAir', 'air filter'],
  ['filterCabin', 'cabin filter'],
  ['filterFuel', 'fuel filter'],
]);

export const SERVICE_CSV_COLUMNS = columns([
  ['id', 'id'],
  ['vehicle', 'vehicle'],
  ['date', 'date'],
  ['odometer', 'odometer'],
  ['category', 'category'],
  ['who', 'who'],
  ['cost', 'cost'],
  ['partNumbers', 'part numbers'],
  ['notes', 'notes'],
  ['dueMileage', 'due mileage'],
  ['dueDate', 'due date'],
]);

export const FUEL_CSV_COLUMNS = columns([
  ['id', 'id'],
  ['vehicle', 'vehicle'],
  ['date', 'date'],
  ['odometer', 'odometer'],
  ['gallons', 'gallons'],
  ['pricePerGallon', 'price per gallon'],
  ['totalCost', 'total cost'],
  ['tank', 'tank'],
  ['mpg', 'mpg'],
  ['costPerMile', 'cost per mile'],
  ['notes', 'notes'],
]);

export function vehicleCsvRows(vehicles) {
  return (vehicles || []).map((vehicle) => ({
    id: vehicle.id,
    year: vehicle.year ?? '',
    make: vehicle.make,
    model: vehicle.model,
    engine: vehicle.engine,
    nickname: vehicle.nickname,
    odometer: vehicle.odometer ?? '',
    notes: vehicle.notes,
    oilViscosity: vehicle.oil?.viscosity ?? '',
    oilCapacity: vehicle.oil?.capacity ?? '',
    oilSpec: vehicle.oil?.spec ?? '',
    coolant: vehicle.fluids?.coolant ?? '',
    transmission: vehicle.fluids?.transmission ?? '',
    brake: vehicle.fluids?.brake ?? '',
    powerSteering: vehicle.fluids?.powerSteering ?? '',
    differential: vehicle.fluids?.differential ?? '',
    tireSize: vehicle.tires?.size ?? '',
    tirePressureFront: vehicle.tires?.pressureFront ?? '',
    tirePressureRear: vehicle.tires?.pressureRear ?? '',
    filterOil: vehicle.filters?.oil ?? '',
    filterAir: vehicle.filters?.air ?? '',
    filterCabin: vehicle.filters?.cabin ?? '',
    filterFuel: vehicle.filters?.fuel ?? '',
  }));
}

export function serviceCsvRows(services, vehicles) {
  const names = new Map((vehicles || []).map((vehicle) => [vehicle.id, vehicleName(vehicle)]));
  return (services || []).map((service) => ({
    id: service.id,
    vehicle: names.get(service.vehicleId) || '',
    date: service.date,
    odometer: service.odometer,
    category: service.category,
    who: service.diy ? 'DIY' : 'Shop',
    cost: service.cost ?? '',
    partNumbers: service.partNumbers,
    notes: service.notes,
    dueMileage: service.dueMileage ?? '',
    dueDate: service.dueDate ?? '',
  }));
}

export function fuelCsvRows(fuel, vehicles) {
  const names = new Map((vehicles || []).map((vehicle) => [vehicle.id, vehicleName(vehicle)]));
  return annotateFuel(fuel).entries.map((entry) => ({
    id: entry.id,
    vehicle: names.get(entry.vehicleId) || '',
    date: entry.date,
    odometer: entry.odometer,
    gallons: entry.gallons,
    pricePerGallon: entry.pricePerGallon ?? '',
    totalCost: entry.totalCost ?? '',
    tank: entry.fullTank ? 'Full' : 'Partial',
    mpg: entry.mpg == null ? '' : Number(formatMpg(entry.mpg)),
    costPerMile: entry.costPerMile == null ? '' : Number(entry.costPerMile.toFixed(3)),
    notes: entry.notes || '',
  }));
}

function columns(pairs) {
  return pairs.map(([key, header]) => ({ key, header }));
}

function isoToLocal(iso) {
  return new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
}

function worseStatus(mileage, date) {
  const rank = { overdue: 3, soon: 2, ok: 1, none: 0 };
  const mileageRank = mileage ? rank[mileage] : 0;
  const dateRank = date ? rank[date] : 0;
  if (mileageRank === 0 && dateRank === 0) return 'none';
  return mileageRank >= dateRank ? mileage : date;
}

function assertUnique(rows, label) {
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.id)) throw new Error(`Duplicate ${label} id ${row.id}.`);
    seen.add(row.id);
  }
}

function readId(value, errors, label) {
  if (typeof value !== 'string' || !ID_RE.test(value)) {
    errors.push({ field: 'id', message: `${label} needs an id made of letters, numbers, hyphens, or underscores.` });
    return '';
  }
  return value;
}

function readVehicleRef(value, errors, vehicleIds) {
  if (typeof value !== 'string' || !ID_RE.test(value)) {
    errors.push({ field: 'vehicleId', message: 'Choose a vehicle.' });
    return '';
  }
  if (vehicleIds && !vehicleIds.has(value)) {
    errors.push({ field: 'vehicleId', message: 'That vehicle is not in this backup.' });
    return '';
  }
  return value;
}

function readString(value, { field, label, required = false, max = 200, errors }) {
  if (typeof value === 'number' && Number.isFinite(value)) value = String(value);
  if (value == null) value = '';
  if (typeof value !== 'string') {
    errors.push({ field, message: `${label} must be text.` });
    return '';
  }
  const text = value.trim();
  if (required && !text) errors.push({ field, message: `${label} is required.` });
  if (text.length > max) errors.push({ field, message: `${label} must be ${max} characters or fewer.` });
  return text;
}

function readNumber(value, { field, label, required, min, max, integer, greaterThan, errors }) {
  if (value == null || value === '') {
    if (required) errors.push({ field, message: `${label} is required.` });
    return null;
  }
  const number = typeof value === 'number' ? value : parseNumber(String(value));
  if (typeof number !== 'number' || !Number.isFinite(number)) {
    errors.push({ field, message: `${label} must be a number.` });
    return null;
  }
  if (integer && !Number.isInteger(number)) {
    errors.push({ field, message: `${label} must be a whole number.` });
    return null;
  }
  if (greaterThan != null && !(number > greaterThan)) {
    errors.push({ field, message: `${label} must be greater than ${greaterThan}.` });
    return null;
  }
  if (number < min || number > max) {
    errors.push({ field, message: `${label} must be between ${min} and ${max}.` });
    return null;
  }
  return number;
}

function readDate(value, { field, label, required, errors }) {
  if (value == null || value === '') {
    if (required) errors.push({ field, message: `${label} is required.` });
    return null;
  }
  if (!isISODate(value)) {
    errors.push({ field, message: `${label} must be a YYYY-MM-DD date.` });
    return null;
  }
  return value;
}

function readBoolean(value, { field, message, errors }) {
  if (typeof value !== 'boolean') {
    errors.push({ field, message });
    return false;
  }
  return value;
}

function readTimestamp(value, fallback) {
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
  return fallback;
}

function readGroup(value, fields, prefix, errors) {
  if (value == null) value = {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    errors.push({ field: prefix, message: `${prefix} must be an object.` });
    value = {};
  }
  const group = {};
  for (const key of fields) {
    group[key] = readString(value[key], {
      field: `${prefix}.${key}`,
      label: key,
      max: 80,
      errors,
    });
  }
  return group;
}
