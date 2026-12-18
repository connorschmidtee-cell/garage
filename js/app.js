import { STARTER_VEHICLES } from './starters.js';
import { GarageDB } from './db.js';
import {
  CATEGORIES,
  activeReminders,
  annotateFuel,
  buildBackup,
  checkFuel,
  checkService,
  checkVehicle,
  compareVehicles,
  entryFuelCost,
  fleetStats,
  formatGallons,
  formatMiles,
  formatMoney,
  formatMpg,
  formatPerMile,
  formatPrice,
  fuelCsvRows,
  FUEL_CSV_COLUMNS,
  highestReading,
  localISODate,
  monthlySeries,
  nextOdometer,
  parseBackup,
  reminderSummary,
  serviceCsvRows,
  SERVICE_CSV_COLUMNS,
  toCsv,
  vehicleCsvRows,
  VEHICLE_CSV_COLUMNS,
  vehicleKey,
  vehicleName,
} from './calc.js';

const db = new GarageDB();
const state = { vehicles: [], services: [], fuel: [] };
const ui = {
  vehicleId: readStorage('garage-vehicle') || 'all',
  category: 'all',
};
let busy = false;

const NAV = [
  { id: 'dashboard', href: '#/', label: 'Overview', icon: 'home' },
  { id: 'vehicles', href: '#/vehicles', label: 'Vehicles', icon: 'car' },
  { id: 'service', href: '#/service', label: 'Service', icon: 'wrench' },
  { id: 'fuel', href: '#/fuel', label: 'Fuel', icon: 'fuel' },
  { id: 'data', href: '#/data', label: 'Data', icon: 'data' },
];

const ICONS = {
  home: ['M4 10.5 12 4l8 6.5', 'M6 9.8V20h12V9.8', 'M10 20v-5h4v5'],
  car: ['M3 15h18', 'M5 15l1.6-4.4A2 2 0 0 1 8.5 9h7a2 2 0 0 1 1.9 1.6L19 15', 'M4 15v3h2.2', 'M17.8 15V18H20', 'M7.2 18h.01', 'M16.8 18h.01'],
  wrench: ['M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4L15 12l-3-3z'],
  fuel: ['M12 3c2.2 3.2 5 5.4 5 9a5 5 0 0 1-10 0c0-3.6 2.8-5.8 5-9z'],
  data: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
};

boot().catch((error) => {
  document.getElementById('app').replaceChildren(bootError(error));
});

async function boot() {
  await db.open();
  await refresh();
  window.addEventListener('hashchange', () => render({ scroll: true }));
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((document.documentElement.dataset.theme || 'system') === 'system') applyTheme('system');
  });
  render({ scroll: false });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((error) => {
      console.error('Service worker registration failed', error);
    });
  }
}

async function refresh() {
  const [vehicles, services, fuel] = await Promise.all([
    db.getAll('vehicles'),
    db.getAll('services'),
    db.getAll('fuel'),
  ]);
  state.vehicles = vehicles.sort(compareVehicles);
  state.services = services;
  state.fuel = fuel;
  if (ui.vehicleId !== 'all' && !state.vehicles.some((vehicle) => vehicle.id === ui.vehicleId)) {
    setVehicleId('all');
  }
}

function render({ scroll = false, restoreFocus = null } = {}) {
  const route = parseRoute(location.hash);
  document.title = `${routeTitle(route)} · Garage`;
  document.getElementById('app').replaceChildren(shell(navKey(route), renderRoute(route)));
  if (scroll) {
    window.scrollTo(0, 0);
    document.getElementById('content')?.focus();
  } else if (restoreFocus) {
    document.getElementById(restoreFocus)?.focus();
  }
}

function go(hash) {
  const next = hash || '#/';
  const current = location.hash || '#/';
  if (current === next) render({ scroll: true });
  else location.hash = next;
}

function renderRoute(route) {
  switch (route.name) {
    case 'dashboard': return renderDashboard();
    case 'vehicles': return renderVehicles();
    case 'vehicle': return renderVehicle(route.id);
    case 'vehicle-form': return renderVehicleForm(route.id);
    case 'service': return renderService();
    case 'service-form': return renderServiceForm(route.id);
    case 'fuel': return renderFuel();
    case 'fuel-form': return renderFuelForm(route.id);
    case 'data': return renderData();
    default: return missing('That page is not in Garage.', '#/');
  }
}

function renderDashboard() {
  if (!state.vehicles.length) return emptyGarage();
  const today = localISODate();
  const vehicleId = ui.vehicleId === 'all' ? null : ui.vehicleId;
  const vehicle = vehicleId ? state.vehicles.find((item) => item.id === vehicleId) : null;
  const stats = fleetStats({
    vehicles: state.vehicles,
    fuel: state.fuel,
    services: state.services,
    today,
    vehicleId,
  });
  const reminders = activeReminders(scoped(state.services), scopedVehicles(), today);
  const attention = reminders.filter((item) => item.status === 'overdue' || item.status === 'soon');
  const scheduled = reminders.filter((item) => item.status === 'ok');
  const months = monthlySeries(scoped(state.fuel), scoped(state.services), { today });
  return page({
    kicker: 'Garage',
    title: vehicle ? vehicleName(vehicle) : 'Overview',
    lead: vehicle
      ? [vehicle.engine, formatMiles(vehicle.odometer)].filter((part) => part && part !== '—').join(' · ')
      : 'Every vehicle stored in this browser.',
    actions: [
      el('a', { class: 'btn btn-primary', href: '#/fuel/new' }, ['Log fuel']),
      el('a', { class: 'btn btn-secondary', href: '#/service/new' }, ['Log service']),
    ],
    body: [
      vehicleChips(),
      vehicle ? odometerForm(vehicle) : null,
      el('section', { class: 'stats four', 'aria-label': 'Totals' }, [
        stat('Average MPG', stats.averageMpg == null ? '—' : formatMpg(stats.averageMpg), stats.averageMpg == null ? 'Log two full tanks' : `${formatMiles(stats.intervalMiles)} tank to tank`),
        stat('Fuel per mile', formatPerMile(stats.fuelCostPerMile), 'Full tank to full tank'),
        stat('This month', formatMoney(stats.monthTotal), `Fuel ${formatMoney(stats.monthFuel)} · Service ${formatMoney(stats.monthMaintenance)}`),
        stat('All-in per mile', formatPerMile(stats.allInCostPerMile), 'Fuel plus service over tracked miles'),
      ]),
      el('p', { class: 'hint' }, [
        `All-time fuel ${formatMoney(stats.allFuel)} · service ${formatMoney(stats.allMaintenance)}${stats.trackedMiles ? ` · ${formatMiles(stats.trackedMiles)} tracked` : ''}.`,
      ]),
      el('h2', { class: 'section-title' }, ['Last 6 months']),
      monthChart(months, today.slice(0, 7)),
      el('h2', { class: 'section-title' }, ['Due']),
      reminderList(attention, 'Nothing is due soon. Add a due mileage or date when you log a service.'),
      scheduled.length ? el('h2', { class: 'section-title' }, ['Scheduled']) : null,
      scheduled.length ? reminderList(scheduled, '') : null,
      el('h2', { class: 'section-title' }, ['Recent']),
      recentList(),
    ],
  });
}

function renderVehicles() {
  if (!state.vehicles.length) return emptyGarage();
  const today = localISODate();
  return page({
    kicker: 'Garage',
    title: 'Vehicles',
    lead: 'Odometer, oil, fluids, tires, and filters for each one.',
    actions: [el('a', { class: 'btn btn-primary', href: '#/vehicles/new' }, ['Add a vehicle'])],
    body: [
      el('div', { class: 'vgrid' }, state.vehicles.map((vehicle) => {
        const due = activeReminders(
          state.services.filter((service) => service.vehicleId === vehicle.id),
          [vehicle],
          today,
        ).filter((item) => item.status === 'overdue' || item.status === 'soon');
        return el('a', { class: 'vcard', href: vehicleHref(vehicle.id) }, [
          el('h2', {}, [vehicleName(vehicle)]),
          el('p', { class: 'meta' }, [vehicle.engine || 'Engine not set']),
          el('p', { class: 'meta' }, [vehicle.odometer == null ? 'No odometer yet' : formatMiles(vehicle.odometer)]),
          due.length ? el('span', { class: due.some((item) => item.status === 'overdue') ? 'badge badge-overdue' : 'badge badge-soon' }, [
            `${due.length} due`,
          ]) : null,
        ]);
      })),
    ],
  });
}

function renderVehicle(id) {
  const vehicle = state.vehicles.find((item) => item.id === id);
  if (!vehicle) return missing('That vehicle is not on this device.', '#/vehicles');
  setVehicleId(id);
  document.title = `${vehicleName(vehicle)} · Garage`;
  const today = localISODate();
  const services = state.services.filter((service) => service.vehicleId === id).sort(byDateDesc);
  const fuel = annotateFuel(state.fuel.filter((entry) => entry.vehicleId === id)).entries.sort(byDateDesc);
  const reminders = activeReminders(services, [vehicle], today);
  return page({
    kicker: el('a', { href: '#/vehicles' }, ['Vehicles']),
    title: vehicleName(vehicle),
    lead: [vehicle.engine, formatMiles(vehicle.odometer)].filter((part) => part && part !== '—').join(' · ') || 'Add the engine and odometer when you know them.',
    actions: [
      el('a', { class: 'btn btn-primary', href: `#/vehicles/${encodeURIComponent(id)}/edit` }, ['Edit']),
      el('a', { class: 'btn btn-secondary', href: '#/service/new' }, ['Log service']),
      el('a', { class: 'btn btn-secondary', href: '#/fuel/new' }, ['Log fuel']),
    ],
    body: [
      odometerForm(vehicle),
      el('div', { class: 'spec-grid' }, [
        vehicle.notes ? el('section', { class: 'spec-block wide' }, [
          el('h3', {}, ['Notes']),
          el('p', { class: 'log-notes' }, [vehicle.notes]),
        ]) : null,
        specBlock('Oil', [
          ['Viscosity', vehicle.oil.viscosity],
          ['Capacity', vehicle.oil.capacity],
          ['Spec', vehicle.oil.spec],
        ]),
        specBlock('Fluids', [
          ['Coolant', vehicle.fluids.coolant],
          ['Transmission', vehicle.fluids.transmission],
          ['Brake', vehicle.fluids.brake],
          ['Power steering', vehicle.fluids.powerSteering],
          ['Differential', vehicle.fluids.differential],
        ]),
        specBlock('Tires', [
          ['Size', vehicle.tires.size],
          ['Front', vehicle.tires.pressureFront],
          ['Rear', vehicle.tires.pressureRear],
        ]),
        specBlock('Filters', [
          ['Oil', vehicle.filters.oil],
          ['Air', vehicle.filters.air],
          ['Cabin', vehicle.filters.cabin],
          ['Fuel', vehicle.filters.fuel],
        ]),
      ]),
      el('h2', { class: 'section-title' }, ['Reminders']),
      reminderList(reminders, 'No due mileage or date on the latest service in each category.'),
      el('h2', { class: 'section-title' }, ['Service']),
      services.length ? el('div', { class: 'stack' }, services.slice(0, 5).map((service) => serviceCard(service, reminders))) : el('p', { class: 'hint' }, ['No service logged.']),
      el('h2', { class: 'section-title' }, ['Fuel']),
      fuel.length ? el('div', { class: 'stack' }, fuel.slice(0, 5).map((entry) => fuelCard(entry))) : el('p', { class: 'hint' }, ['No fill-ups logged.']),
    ],
  });
}

function renderVehicleForm(id) {
  const existing = id ? state.vehicles.find((vehicle) => vehicle.id === id) : null;
  if (id && !existing) return missing('That vehicle is not on this device.', '#/vehicles');
  const vehicle = existing || blankVehicle();
  const form = el('form', { class: 'form', autocomplete: 'off', novalidate: 'true', onsubmit: listen(saveVehicle) }, [
    fieldset('Vehicle', el('div', { class: 'fields two' }, [
      field('Year', input('year', vehicle.year ?? '', { inputmode: 'numeric', maxlength: '4' })),
      field('Make', input('make', vehicle.make, { maxlength: '40', required: true })),
      field('Model', input('model', vehicle.model, { maxlength: '40', required: true })),
      field('Engine', input('engine', vehicle.engine, { maxlength: '60', placeholder: '4.3L V6' })),
      field('Nickname', input('nickname', vehicle.nickname, { maxlength: '40' }), 'Optional. Shown in front of the year and model.'),
      field('Current odometer', input('odometer', vehicle.odometer ?? '', { inputmode: 'decimal' })),
    ])),
    fieldset('Notes', field('Notes', textarea('notes', vehicle.notes), 'Anything you want next to this vehicle. Leave personal details out of shared backups.')),
    fieldset('Oil', el('div', { class: 'fields two' }, [
      field('Viscosity', input('oil.viscosity', vehicle.oil.viscosity, { placeholder: '5W-30' })),
      field('Capacity', input('oil.capacity', vehicle.oil.capacity, { placeholder: '4.5 qt' })),
      field('Spec', input('oil.spec', vehicle.oil.spec, { placeholder: 'API spec or brand' }), 'Use the spec you actually pour.'),
    ])),
    fieldset('Fluids', el('div', { class: 'fields two' }, [
      field('Coolant', input('fluids.coolant', vehicle.fluids.coolant)),
      field('Transmission', input('fluids.transmission', vehicle.fluids.transmission)),
      field('Brake', input('fluids.brake', vehicle.fluids.brake)),
      field('Power steering', input('fluids.powerSteering', vehicle.fluids.powerSteering)),
      field('Differential', input('fluids.differential', vehicle.fluids.differential)),
    ])),
    fieldset('Tires', el('div', { class: 'fields two' }, [
      field('Size', input('tires.size', vehicle.tires.size, { placeholder: 'P215/70R15' })),
      field('Front pressure', input('tires.pressureFront', vehicle.tires.pressureFront, { placeholder: '35 psi' })),
      field('Rear pressure', input('tires.pressureRear', vehicle.tires.pressureRear, { placeholder: '35 psi' })),
    ])),
    fieldset('Filters', el('div', { class: 'fields two' }, [
      field('Oil filter', input('filters.oil', vehicle.filters.oil)),
      field('Air filter', input('filters.air', vehicle.filters.air)),
      field('Cabin filter', input('filters.cabin', vehicle.filters.cabin)),
      field('Fuel filter', input('filters.fuel', vehicle.filters.fuel)),
    ])),
    el('div', { class: 'form-actions' }, [
      el('button', { class: 'btn btn-primary', type: 'submit' }, [existing ? 'Save vehicle' : 'Add vehicle']),
      el('a', { class: 'btn btn-secondary', href: existing ? vehicleHref(existing.id) : '#/vehicles' }, ['Cancel']),
      existing ? el('button', { class: 'btn btn-danger-text', type: 'button', onclick: listen(() => deleteVehicle(existing)) }, ['Delete']) : null,
    ]),
  ]);
  form.dataset.id = existing?.id || '';
  return page({
    kicker: el('a', { href: '#/vehicles' }, ['Vehicles']),
    title: existing ? 'Edit vehicle' : 'Add a vehicle',
    body: [form],
  });
}

function renderService() {
  const rows = scoped(state.services).filter((service) => ui.category === 'all' || service.category === ui.category).sort(byDateDesc);
  const reminders = activeReminders(scoped(state.services), scopedVehicles(), localISODate())
    .filter((item) => ui.category === 'all' || item.category === ui.category);
  return page({
    kicker: 'Maintenance',
    title: 'Service log',
    lead: 'The latest entry in each category is the reminder that counts.',
    actions: [el('a', { class: 'btn btn-primary', href: '#/service/new' }, ['Log service'])],
    body: [
      filters({ category: true }),
      reminderList(reminders.filter((item) => item.status !== 'ok'), 'No overdue or soon reminders for this filter.'),
      rows.length ? el('div', { class: 'stack' }, rows.map((service) => serviceCard(service, reminders, true))) : el('p', { class: 'hint' }, ['No service entries yet.']),
    ],
  });
}

function renderServiceForm(id) {
  const existing = id ? state.services.find((service) => service.id === id) : null;
  if (id && !existing) return missing('That service entry is not on this device.', '#/service');
  if (!state.vehicles.length) return missing('Add a vehicle before logging service.', '#/vehicles');
  const service = existing || {
    vehicleId: presetVehicleId(),
    date: localISODate(),
    odometer: '',
    category: '',
    diy: true,
    cost: '',
    partNumbers: '',
    notes: '',
    dueMileage: '',
    dueDate: '',
  };
  const form = el('form', { class: 'form', autocomplete: 'off', novalidate: 'true', onsubmit: listen(saveService) }, [
    fieldset('Entry', el('div', { class: 'fields two' }, [
      field('Vehicle', vehicleSelect(service.vehicleId)),
      field('Date', dateInput('date', service.date)),
      field('Odometer', input('odometer', service.odometer, { inputmode: 'decimal' })),
      field('Category', categorySelect(service.category)),
      el('div', { class: 'span-2' }, [
        el('span', { class: 'field-label' }, ['Who did the work']),
        segment('diy', [['yes', 'DIY'], ['no', 'Shop']], service.diy ? 'yes' : 'no'),
      ]),
      field('Cost', input('cost', service.cost ?? '', { inputmode: 'decimal', placeholder: '0.00' }), 'Leave blank if you do not know. Zero is a free repair.'),
      field('Part numbers', input('partNumbers', service.partNumbers, { maxlength: '120' })),
      field('Notes', textarea('notes', service.notes)),
    ])),
    fieldset('Next due', el('div', { class: 'fields two' }, [
      field('Due mileage', input('dueMileage', service.dueMileage ?? '', { inputmode: 'decimal' }), 'Optional. Compared with the vehicle’s current odometer.'),
      field('Due date', dateInput('dueDate', service.dueDate || '')),
    ])),
    el('div', { class: 'form-actions' }, [
      el('button', { class: 'btn btn-primary', type: 'submit' }, ['Save service']),
      el('a', { class: 'btn btn-secondary', href: '#/service' }, ['Cancel']),
      existing ? el('button', { class: 'btn btn-danger-text', type: 'button', onclick: listen(() => deleteRecord('services', existing, 'Delete this service entry?', '#/service')) }, ['Delete']) : null,
    ]),
  ]);
  form.dataset.id = existing?.id || '';
  return page({
    kicker: el('a', { href: '#/service' }, ['Service']),
    title: existing ? 'Edit service' : 'New service',
    body: [form],
  });
}

function renderFuel() {
  const today = localISODate();
  const vehicleId = ui.vehicleId === 'all' ? null : ui.vehicleId;
  const stats = fleetStats({
    vehicles: state.vehicles,
    fuel: state.fuel,
    services: state.services,
    today,
    vehicleId,
  });
  const rows = annotateFuel(scoped(state.fuel)).entries.sort(byDateDesc);
  return page({
    kicker: 'Fill-ups',
    title: 'Fuel log',
    lead: 'MPG is measured from one full tank to the next. Partial fill-ups in between count toward that tank.',
    actions: [el('a', { class: 'btn btn-primary', href: '#/fuel/new' }, ['Log fill-up'])],
    body: [
      filters({ category: false }),
      el('section', { class: 'stats four', 'aria-label': 'Fuel totals' }, [
        stat('Average MPG', stats.averageMpg == null ? '—' : formatMpg(stats.averageMpg), 'Full tanks only'),
        stat('Fuel per mile', formatPerMile(stats.fuelCostPerMile), 'On those same miles'),
        stat('This month', formatMoney(stats.monthFuel), 'Fuel spend'),
        stat('All-time fuel', formatMoney(stats.allFuel), `${stats.log.entries.length} fill-ups`),
      ]),
      rows.length ? el('div', { class: 'stack' }, rows.map((entry) => fuelCard(entry, true))) : el('p', { class: 'hint' }, ['No fill-ups yet.']),
    ],
  });
}

function renderFuelForm(id) {
  const existing = id ? state.fuel.find((entry) => entry.id === id) : null;
  if (id && !existing) return missing('That fill-up is not on this device.', '#/fuel');
  if (!state.vehicles.length) return missing('Add a vehicle before logging fuel.', '#/vehicles');
  const entry = existing || {
    vehicleId: presetVehicleId(),
    date: localISODate(),
    odometer: '',
    gallons: '',
    pricePerGallon: '',
    totalCost: '',
    fullTank: true,
    notes: '',
  };
  const form = el('form', { class: 'form', autocomplete: 'off', novalidate: 'true', onsubmit: listen(saveFuel) }, [
    fieldset('Fill-up', el('div', { class: 'fields two' }, [
      field('Vehicle', vehicleSelect(entry.vehicleId)),
      field('Date', dateInput('date', entry.date)),
      field('Odometer', input('odometer', entry.odometer, { inputmode: 'decimal' })),
      field('Gallons', input('gallons', entry.gallons, { inputmode: 'decimal' })),
      field('Price per gallon', input('pricePerGallon', entry.pricePerGallon ?? '', { inputmode: 'decimal', placeholder: '3.499' })),
      field('Total cost', input('totalCost', entry.totalCost ?? '', { inputmode: 'decimal', placeholder: '0.00' }), 'Total updates from gallons × price until you type a total.'),
      el('label', { class: 'check span-2' }, [
        el('input', { type: 'checkbox', name: 'fullTank', id: 'fullTank', checked: entry.fullTank !== false }),
        el('span', {}, [
          el('span', { class: 'field-label' }, ['Filled the tank']),
          el('span', { class: 'hint' }, ['Leave this off for a partial fill.']),
        ]),
      ]),
      field('Notes', textarea('notes', entry.notes), 'Station or commute notes, if you want them.'),
    ])),
    el('div', { class: 'form-actions' }, [
      el('button', { class: 'btn btn-primary', type: 'submit' }, ['Save fill-up']),
      el('a', { class: 'btn btn-secondary', href: '#/fuel' }, ['Cancel']),
      existing ? el('button', { class: 'btn btn-danger-text', type: 'button', onclick: listen(() => deleteRecord('fuel', existing, 'Delete this fill-up?', '#/fuel')) }, ['Delete']) : null,
    ]),
  ]);
  form.dataset.id = existing?.id || '';
  bindFuelMath(form);
  return page({
    kicker: el('a', { href: '#/fuel' }, ['Fuel']),
    title: existing ? 'Edit fill-up' : 'New fill-up',
    body: [form],
  });
}

function renderData() {
  const theme = document.documentElement.dataset.theme || 'system';
  return page({
    kicker: 'On this device',
    title: 'Data',
    lead: 'Nothing is uploaded. The log stays in IndexedDB until you export it.',
    body: [
      fieldset('Theme', el('div', { class: 'choice-row', role: 'radiogroup', 'aria-label': 'Theme' }, [
        themeRadio('system', 'System', theme),
        themeRadio('light', 'Light', theme),
        themeRadio('dark', 'Dark', theme),
      ])),
      fieldset('Backup', el('div', { class: 'stack' }, [
        el('p', { class: 'hint' }, ['JSON is a full backup. Import replaces every vehicle, service entry, and fill-up on this device. CSV is for spreadsheets.']),
        el('div', { class: 'page-actions' }, [
          el('button', { class: 'btn btn-primary', type: 'button', id: 'export-json', onclick: listen(exportJson) }, ['Download JSON']),
          el('button', { class: 'btn btn-secondary', type: 'button', onclick: listen(() => exportCsv('vehicles')) }, ['Vehicles CSV']),
          el('button', { class: 'btn btn-secondary', type: 'button', onclick: listen(() => exportCsv('service')) }, ['Service CSV']),
          el('button', { class: 'btn btn-secondary', type: 'button', onclick: listen(() => exportCsv('fuel')) }, ['Fuel CSV']),
        ]),
        el('label', { class: 'field' }, [
          el('span', { class: 'field-label' }, ['Import JSON backup']),
          el('input', { id: 'import-file', type: 'file', accept: 'application/json,.json', onchange: listen(importFile) }),
          el('span', { class: 'hint' }, ['Choose a Garage backup file. You will be asked before anything is replaced.']),
        ]),
      ])),
      fieldset('Starter vehicles', el('div', { class: 'stack' }, [
        el('p', { class: 'hint' }, ['Loads a 1992 Chevy S-10 4.3L V6, a 2008 Mercury Sable, and a 2020 Subaru WRX. Engines on the Sable and WRX are common factory specs. No VINs or personal details are included. Vehicles you already have, matched on year, make, and model, are skipped.']),
        el('button', { class: 'btn btn-secondary', type: 'button', onclick: listen(loadStarters) }, ['Load starter vehicles']),
      ])),
      el('h2', { class: 'section-title' }, ['About']),
      el('div', { class: 'about' }, [
        el('p', {}, ['Garage stores vehicles, service entries, and fill-ups in an IndexedDB database named garage. A service worker cached from this folder keeps the app available offline after the first visit.']),
        el('p', {}, ['Current odometer moves forward when a log is higher. It does not move backward if you delete a log. Edit the vehicle to correct it.']),
        el('p', {}, [navigator.onLine ? 'This browser is online. The log is still local.' : 'This browser is offline. Logs you already saved are still here.']),
      ]),
    ],
  });
}

function emptyGarage() {
  return page({
    kicker: 'Garage',
    title: 'Your garage is empty',
    lead: 'Add a vehicle, or start with three you can edit: a 1992 Chevy S-10 4.3L V6, a 2008 Mercury Sable, and a 2020 Subaru WRX.',
    actions: [
      el('button', { class: 'btn btn-primary', type: 'button', onclick: listen(loadStarters) }, ['Load starter vehicles']),
      el('a', { class: 'btn btn-secondary', href: '#/vehicles/new' }, ['Add a vehicle']),
    ],
    body: [
      el('ul', { class: 'starter-preview' }, STARTER_VEHICLES.map((vehicle) => el('li', {}, [
        el('strong', {}, [vehicleName(vehicle)]),
        el('span', {}, [vehicle.engine]),
      ]))),
    ],
  });
}

function missing(message, href) {
  return page({
    kicker: 'Garage',
    title: 'Not found',
    lead: message,
    actions: [el('a', { class: 'btn btn-secondary', href }, ['Back'])],
    body: [],
  });
}

function bootError(error) {
  return el('main', { class: 'content', id: 'content' }, [
    el('h1', {}, ['Garage cannot open storage']),
    el('p', { class: 'lead' }, [error?.message || 'IndexedDB is unavailable in this browser.']),
  ]);
}

function page({ kicker, title, lead, actions, body }) {
  return el('div', { class: 'page' }, [
    el('header', { class: 'page-head' }, [
      el('div', {}, [
        kicker ? el('p', { class: 'kicker' }, [kicker]) : null,
        el('h1', { id: 'page-title', tabindex: '-1' }, [title]),
        lead ? el('p', { class: 'lead' }, [lead]) : null,
      ]),
      actions?.length ? el('div', { class: 'page-actions' }, actions) : null,
    ]),
    ...(body || []),
  ]);
}

function shell(active, content) {
  return el('div', { class: 'shell' }, [
    el('aside', { class: 'sidebar' }, [
      brandLink(),
      el('nav', { class: 'side-nav', 'aria-label': 'Primary' }, NAV.map((item) => navLink(item, active, 'nav-link'))),
      el('div', { class: 'side-foot' }, [
        el('div', { class: 'chrome-tools' }, [statusDot(), themeSelect()]),
      ]),
    ]),
    el('div', { class: 'main' }, [
      el('header', { class: 'topbar' }, [
        brandLink(),
        el('div', { class: 'chrome-tools' }, [statusDot(), themeSelect()]),
      ]),
      el('main', { class: 'content', id: 'content', tabindex: '-1' }, [content]),
    ]),
    el('nav', { class: 'tabbar', 'aria-label': 'Primary' }, NAV.map((item) => navLink(item, active, 'tab'))),
  ]);
}

function brandLink() {
  return el('a', { class: 'brand', href: '#/' }, [
    el('span', { class: 'brand-mark', 'aria-hidden': 'true' }),
    el('span', { class: 'brand-name' }, ['Garage']),
  ]);
}

function navLink(item, active, className) {
  const current = item.id === active;
  return el('a', {
    class: current ? `${className} is-active` : className,
    href: item.href,
    'aria-current': current ? 'page' : null,
  }, [icon(item.icon), el('span', {}, [item.label])]);
}

function themeSelect() {
  const theme = document.documentElement.dataset.theme || 'system';
  const select = el('select', {
    class: 'theme-select',
    'data-theme-select': 'true',
    'aria-label': 'Theme',
    onchange: (event) => applyTheme(event.target.value),
  }, [
    el('option', { value: 'system' }, ['System']),
    el('option', { value: 'light' }, ['Light']),
    el('option', { value: 'dark' }, ['Dark']),
  ]);
  select.value = theme;
  return select;
}

function themeRadio(value, label, current) {
  return el('label', { class: 'choice' }, [
    el('input', {
      type: 'radio',
      name: 'theme-choice',
      value,
      checked: value === current,
      onchange: () => applyTheme(value),
    }),
    el('span', {}, [label]),
  ]);
}

function statusDot() {
  const online = navigator.onLine;
  return el('span', {
    class: online ? 'status-dot' : 'status-dot is-off',
    'data-net': 'true',
    title: online ? 'Online' : 'Offline',
    role: 'status',
    'aria-label': online ? 'Online' : 'Offline',
  });
}

function vehicleChips() {
  const chips = [chipButton('all', 'All vehicles', null, ui.vehicleId === 'all')];
  for (const vehicle of state.vehicles) {
    chips.push(chipButton(
      vehicle.id,
      vehicleName(vehicle),
      vehicle.odometer == null ? null : formatMiles(vehicle.odometer),
      ui.vehicleId === vehicle.id,
    ));
  }
  return el('div', { class: 'vehicle-switch', role: 'group', 'aria-label': 'Vehicles' }, chips);
}

function chipButton(id, label, detail, active) {
  const domId = id === 'all' ? 'chip-all' : `chip-${id}`;
  return el('button', {
    type: 'button',
    class: active ? 'chip is-active' : 'chip',
    id: domId,
    'aria-pressed': active ? 'true' : 'false',
    onclick: () => {
      setVehicleId(id);
      render({ restoreFocus: domId });
    },
  }, [
    el('strong', {}, [label]),
    detail ? el('small', {}, [detail]) : null,
  ]);
}

function filters({ category }) {
  const vehicle = el('select', {
    id: 'vehicle-filter',
    'aria-label': 'Vehicle',
    onchange: (event) => {
      setVehicleId(event.target.value);
      render({ restoreFocus: 'vehicle-filter' });
    },
  }, [
    el('option', { value: 'all' }, ['All vehicles']),
    ...state.vehicles.map((item) => el('option', { value: item.id }, [vehicleName(item)])),
  ]);
  vehicle.value = state.vehicles.some((item) => item.id === ui.vehicleId) || ui.vehicleId === 'all' ? ui.vehicleId : 'all';
  const children = [field('Vehicle', vehicle)];
  if (category) {
    const select = el('select', {
      id: 'category-filter',
      'aria-label': 'Category',
      onchange: (event) => {
        ui.category = event.target.value;
        render({ restoreFocus: 'category-filter' });
      },
    }, [
      el('option', { value: 'all' }, ['All categories']),
      ...CATEGORIES.map((name) => el('option', { value: name }, [name])),
    ]);
    select.value = ui.category;
    children.push(field('Category', select));
  }
  return el('div', { class: 'filters' }, children);
}

function stat(label, value, hint) {
  return el('article', { class: 'stat' }, [
    el('h3', { class: 'stat-label' }, [label]),
    el('p', { class: 'stat-value' }, [value]),
    hint ? el('p', { class: 'stat-hint' }, [hint]) : null,
  ]);
}

function monthChart(months, current) {
  const max = Math.max(...months.map((month) => month.fuel + month.maintenance), 0);
  const visual = el('div', { class: 'chart', 'aria-hidden': 'true' }, months.map((month) => {
    const column = el('div', { class: month.month === current ? 'chart-col is-current' : 'chart-col' }, [
      el('div', { class: 'chart-bars' }, [
        bar('bar bar-fuel', max === 0 ? 0 : (month.fuel / max) * 100),
        bar('bar bar-service', max === 0 ? 0 : (month.maintenance / max) * 100),
      ]),
      el('span', { class: 'chart-label' }, [month.label]),
    ]);
    return column;
  }));
  return el('div', { class: 'chart-wrap' }, [
    visual,
    el('div', { class: 'legend' }, [
      el('span', {}, [el('span', { class: 'swatch fuel', 'aria-hidden': 'true' }), ' Fuel']),
      el('span', {}, [el('span', { class: 'swatch service', 'aria-hidden': 'true' }), ' Service']),
    ]),
    el('ul', { class: 'sr-only' }, months.map((month) => el('li', {}, [
      `${month.label}: fuel ${formatMoney(month.fuel)}, service ${formatMoney(month.maintenance)}`,
    ]))),
  ]);
}

function bar(className, height) {
  const node = el('span', { class: height > 0 ? className : `${className} is-empty` });
  if (height > 0) node.style.height = `${height}%`;
  return node;
}

function reminderList(reminders, emptyText) {
  if (!reminders.length) return emptyText ? el('p', { class: 'hint' }, [emptyText]) : null;
  return el('div', { class: 'stack' }, reminders.map((reminder) => {
    const vehicle = state.vehicles.find((item) => item.id === reminder.vehicleId);
    return el('a', {
      class: `reminder is-${reminder.status}`,
      href: `#/service/${encodeURIComponent(reminder.serviceId)}`,
    }, [
      el('span', { class: `badge badge-${reminder.status}` }, [statusLabel(reminder.status)]),
      el('span', { class: 'reminder-title' }, [`${reminder.category} · ${vehicleName(vehicle)}`]),
      el('span', { class: 'reminder-body' }, [reminderSummary(reminder)]),
    ]);
  }));
}

function recentList() {
  const items = [
    ...scoped(state.fuel).map((entry) => ({
      href: `#/fuel/${encodeURIComponent(entry.id)}`,
      date: entry.date,
      odometer: entry.odometer,
      title: entry.fullTank ? 'Full tank' : 'Partial fill',
      detail: `${formatGallons(entry.gallons)} · ${formatMoney(entryFuelCost(entry))}`,
    })),
    ...scoped(state.services).map((service) => ({
      href: `#/service/${encodeURIComponent(service.id)}`,
      date: service.date,
      odometer: service.odometer,
      title: service.category,
      detail: `${service.diy ? 'DIY' : 'Shop'} · ${service.cost == null ? '—' : formatMoney(service.cost)}`,
    })),
  ].sort(byDateDesc).slice(0, 8);
  if (!items.length) return el('p', { class: 'hint' }, ['Fill-ups and service will show up here.']);
  return el('div', { class: 'stack' }, items.map((item) => el('a', { class: 'log link-card', href: item.href }, [
    el('div', { class: 'log-top' }, [
      el('strong', {}, [item.title]),
      el('span', {}, [item.date]),
    ]),
    el('p', { class: 'log-sub' }, [`${formatMiles(item.odometer)} · ${item.detail}`]),
  ])));
}

function serviceCard(service, reminders, withVehicle = false) {
  const active = reminders.find((item) => item.serviceId === service.id);
  const vehicle = state.vehicles.find((item) => item.id === service.vehicleId);
  return el('article', { class: 'log' }, [
    el('div', { class: 'log-top' }, [
      el('div', {}, [
        el('strong', {}, [service.date]),
        el('div', { class: 'log-sub' }, [formatMiles(service.odometer)]),
      ]),
      el('strong', {}, [service.cost == null ? '—' : formatMoney(service.cost)]),
    ]),
    el('div', { class: 'badge-row' }, [
      el('span', { class: 'badge badge-cat' }, [service.category]),
      el('span', { class: service.diy ? 'badge badge-diy' : 'badge badge-shop' }, [service.diy ? 'DIY' : 'Shop']),
      active ? el('span', { class: `badge badge-${active.status}` }, [statusLabel(active.status)]) : null,
    ]),
    withVehicle ? el('p', {}, [vehicleName(vehicle)]) : null,
    service.partNumbers ? el('p', { class: 'mono' }, [service.partNumbers]) : null,
    active ? el('p', { class: 'reminder-body' }, [reminderSummary(active)]) : dueLine(service),
    service.notes ? el('p', { class: 'log-notes' }, [service.notes]) : null,
    el('div', { class: 'row-actions' }, [
      el('a', { class: 'btn btn-small btn-secondary', href: `#/service/${encodeURIComponent(service.id)}` }, ['Edit']),
      el('button', {
        class: 'btn btn-small btn-danger-text',
        type: 'button',
        onclick: listen(() => deleteRecord('services', service, 'Delete this service entry?', '#/service')),
      }, ['Delete']),
    ]),
  ]);
}

function fuelCard(entry, withVehicle = false) {
  const vehicle = state.vehicles.find((item) => item.id === entry.vehicleId);
  let mpg = '—';
  if (entry.mpg != null) mpg = `${formatMpg(entry.mpg)} mpg`;
  else if (!entry.fullTank && entry.milesSincePrevious != null) mpg = `${formatMiles(entry.milesSincePrevious)} since last`;
  const interval = entry.intervalMiles != null && entry.intervalGallons != null
    ? `${formatMiles(entry.intervalMiles)} · ${formatGallons(entry.intervalGallons)}`
    : '';
  return el('article', {
    class: 'log',
    'data-tank': entry.fullTank ? 'full' : 'partial',
  }, [
    el('div', { class: 'log-top' }, [
      el('div', {}, [
        el('strong', {}, [entry.date]),
        el('div', { class: 'log-sub' }, [formatMiles(entry.odometer)]),
      ]),
      el('div', { class: 'log-mpg' }, [mpg]),
    ]),
    el('div', { class: 'log-meta' }, [
      el('span', { class: entry.fullTank ? 'badge badge-full' : 'badge badge-partial' }, [entry.fullTank ? 'Full' : 'Partial']),
      el('span', {}, [formatGallons(entry.gallons)]),
      el('span', {}, [formatPrice(entry.pricePerGallon)]),
      el('span', {}, [formatMoney(entryFuelCost(entry))]),
      entry.costPerMile != null ? el('span', {}, [formatPerMile(entry.costPerMile)]) : null,
      interval ? el('span', {}, [interval]) : null,
    ]),
    withVehicle ? el('p', {}, [vehicleName(vehicle)]) : null,
    entry.notes ? el('p', { class: 'log-notes' }, [entry.notes]) : null,
    el('div', { class: 'row-actions' }, [
      el('a', { class: 'btn btn-small btn-secondary', href: `#/fuel/${encodeURIComponent(entry.id)}` }, ['Edit']),
      el('button', {
        class: 'btn btn-small btn-danger-text',
        type: 'button',
        'data-action': 'delete',
        onclick: listen(() => deleteRecord('fuel', entry, 'Delete this fill-up?', '#/fuel')),
      }, ['Delete']),
    ]),
  ]);
}

function dueLine(service) {
  const bits = [];
  if (typeof service.dueMileage === 'number') bits.push(formatMiles(service.dueMileage));
  if (service.dueDate) bits.push(service.dueDate);
  if (!bits.length) return null;
  return el('p', { class: 'hint' }, [`Recorded next due ${bits.join(' · ')}`]);
}

function specBlock(title, rows) {
  return el('section', { class: 'spec-block' }, [
    el('h3', {}, [title]),
    el('dl', { class: 'kv' }, rows.flatMap(([label, value]) => [
      el('dt', {}, [label]),
      el('dd', {}, [value ? String(value) : '—']),
    ])),
  ]);
}

function odometerForm(vehicle) {
  const logs = [...state.fuel, ...state.services].filter((row) => row.vehicleId === vehicle.id);
  const highest = highestReading(logs);
  const behind = highest != null && (vehicle.odometer == null || highest > vehicle.odometer + 0.05);
  const form = el('form', { class: 'odo-form', onsubmit: listen((event) => saveOdometer(event, vehicle)) }, [
    field('Current odometer', input('odometer', vehicle.odometer ?? '', { inputmode: 'decimal' })),
    el('button', { class: 'btn btn-secondary', type: 'submit' }, ['Update']),
    behind
      ? el('p', { class: 'warn-note' }, [`Logs reach ${formatMiles(highest)}. Updating keeps due reminders honest.`])
      : el('p', { class: 'hint' }, ['Reminders compare due mileage with this reading.']),
  ]);
  return form;
}

function fieldset(legend, child) {
  return el('fieldset', { class: 'form-section' }, [el('legend', {}, [legend]), child]);
}

function field(label, control, hint) {
  if (!control.id) control.id = control.name || label.toLowerCase().replaceAll(' ', '-');
  const hintId = hint ? `${control.id}-hint` : null;
  if (hintId) control.setAttribute('aria-describedby', hintId);
  return el('label', { class: 'field', for: control.id }, [
    el('span', { class: 'field-label' }, [label]),
    control,
    hint ? el('span', { class: 'hint', id: hintId }, [hint]) : null,
  ]);
}

function input(name, value, options = {}) {
  return el('input', {
    type: 'text',
    name,
    id: name,
    value: value ?? '',
    inputmode: options.inputmode || null,
    maxlength: options.maxlength || null,
    placeholder: options.placeholder || null,
    autocomplete: 'off',
  });
}

function textarea(name, value) {
  return el('textarea', { name, id: name, maxlength: '2000' }, [value || '']);
}

function dateInput(name, value) {
  return el('input', { type: 'date', name, id: name, value: value || '' });
}

function vehicleSelect(selected) {
  const select = el('select', { name: 'vehicleId', id: 'vehicleId' }, [
    el('option', { value: '' }, ['Choose a vehicle']),
    ...state.vehicles.map((vehicle) => el('option', { value: vehicle.id }, [vehicleName(vehicle)])),
  ]);
  select.value = selected || '';
  return select;
}

function categorySelect(selected) {
  const select = el('select', { name: 'category', id: 'category' }, [
    el('option', { value: '' }, ['Choose']),
    ...CATEGORIES.map((category) => el('option', { value: category }, [category])),
  ]);
  select.value = selected || '';
  return select;
}

function segment(name, options, selected) {
  return el('div', { class: 'segment' }, options.map(([value, label]) => el('label', { class: 'segment-option' }, [
    el('input', { type: 'radio', name, value, checked: value === selected }),
    el('span', {}, [label]),
  ])));
}

function blankVehicle() {
  return {
    year: '',
    make: '',
    model: '',
    engine: '',
    nickname: '',
    odometer: '',
    notes: '',
    oil: { viscosity: '', capacity: '', spec: '' },
    fluids: { coolant: '', transmission: '', brake: '', powerSteering: '', differential: '' },
    tires: { size: '', pressureFront: '', pressureRear: '' },
    filters: { oil: '', air: '', cabin: '', fuel: '' },
  };
}

async function saveVehicle(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const existing = state.vehicles.find((vehicle) => vehicle.id === form.dataset.id);
  const tree = formTree(form);
  const result = checkVehicle({
    id: existing?.id || crypto.randomUUID(),
    year: emptyToNull(tree.year),
    make: tree.make || '',
    model: tree.model || '',
    engine: tree.engine || '',
    nickname: tree.nickname || '',
    odometer: emptyToNull(tree.odometer),
    notes: tree.notes || '',
    oil: tree.oil || {},
    fluids: tree.fluids || {},
    tires: tree.tires || {},
    filters: tree.filters || {},
    createdAt: existing?.createdAt,
    updatedAt: new Date().toISOString(),
  });
  if (!result.ok) {
    showFormErrors(form, result.errors);
    return;
  }
  await db.put('vehicles', result.value);
  await refresh();
  toast('Vehicle saved.');
  go(vehicleHref(result.value.id));
}

async function saveOdometer(event, vehicle) {
  event.preventDefault();
  const form = event.currentTarget;
  const result = checkVehicle({
    ...vehicle,
    odometer: emptyToNull(form.elements.odometer.value),
    updatedAt: new Date().toISOString(),
  });
  if (!result.ok) {
    showFormErrors(form, result.errors);
    return;
  }
  await db.put('vehicles', result.value);
  await refresh();
  toast('Odometer updated.');
  render({ restoreFocus: 'odometer' });
}

async function saveService(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const existing = state.services.find((service) => service.id === form.dataset.id);
  const result = checkService({
    id: existing?.id || crypto.randomUUID(),
    vehicleId: form.elements.vehicleId.value,
    date: form.elements.date.value,
    odometer: emptyToNull(form.elements.odometer.value),
    category: form.elements.category.value,
    diy: form.elements.diy.value === 'yes',
    cost: emptyToNull(form.elements.cost.value),
    partNumbers: form.elements.partNumbers.value,
    notes: form.elements.notes.value,
    dueMileage: emptyToNull(form.elements.dueMileage.value),
    dueDate: form.elements.dueDate.value,
    createdAt: existing?.createdAt,
    updatedAt: new Date().toISOString(),
  }, { vehicleIds: vehicleIdSet() });
  if (!result.ok) {
    showFormErrors(form, result.errors);
    return;
  }
  await db.put('services', result.value);
  await bumpOdometer(result.value.vehicleId, result.value.odometer);
  await refresh();
  toast('Service saved.');
  go('#/service');
}

async function saveFuel(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const existing = state.fuel.find((entry) => entry.id === form.dataset.id);
  const result = checkFuel({
    id: existing?.id || crypto.randomUUID(),
    vehicleId: form.elements.vehicleId.value,
    date: form.elements.date.value,
    odometer: emptyToNull(form.elements.odometer.value),
    gallons: emptyToNull(form.elements.gallons.value),
    pricePerGallon: emptyToNull(form.elements.pricePerGallon.value),
    totalCost: emptyToNull(form.elements.totalCost.value),
    fullTank: form.elements.fullTank.checked,
    notes: form.elements.notes.value,
    createdAt: existing?.createdAt,
    updatedAt: new Date().toISOString(),
  }, { vehicleIds: vehicleIdSet() });
  if (!result.ok) {
    showFormErrors(form, result.errors);
    return;
  }
  await db.put('fuel', result.value);
  await bumpOdometer(result.value.vehicleId, result.value.odometer);
  await refresh();
  toast('Fill-up saved.');
  go('#/fuel');
}

async function bumpOdometer(vehicleId, reading) {
  const vehicle = state.vehicles.find((item) => item.id === vehicleId);
  if (!vehicle) return;
  const next = nextOdometer(vehicle.odometer, reading);
  if (next === vehicle.odometer) return;
  const result = checkVehicle({ ...vehicle, odometer: next, updatedAt: new Date().toISOString() });
  if (result.ok) await db.put('vehicles', result.value);
}

async function deleteVehicle(vehicle) {
  const serviceCount = state.services.filter((service) => service.vehicleId === vehicle.id).length;
  const fuelCount = state.fuel.filter((entry) => entry.vehicleId === vehicle.id).length;
  const ok = await askConfirm({
    title: `Delete ${vehicleName(vehicle)}?`,
    body: `This removes the vehicle, ${serviceCount} service ${serviceCount === 1 ? 'entry' : 'entries'}, and ${fuelCount} fill-up${fuelCount === 1 ? '' : 's'} from this browser.`,
    confirmLabel: 'Delete vehicle',
  });
  if (!ok) return;
  await db.deleteVehicle(vehicle.id);
  if (ui.vehicleId === vehicle.id) setVehicleId('all');
  await refresh();
  toast('Vehicle deleted.');
  go('#/vehicles');
}

async function deleteRecord(store, record, title, hash) {
  const ok = await askConfirm({ title, body: 'This only deletes it from this browser.', confirmLabel: 'Delete' });
  if (!ok) return;
  await db.remove(store, record.id);
  await refresh();
  toast('Deleted.');
  go(hash);
}

async function loadStarters() {
  const existing = new Set(state.vehicles.map((vehicle) => vehicleKey(vehicle)));
  const seeds = STARTER_VEHICLES.filter((seed) => !existing.has(vehicleKey(seed)));
  if (!seeds.length) {
    toast('Those starter vehicles are already in the garage.');
    return;
  }
  const timestamp = new Date().toISOString();
  for (const seed of seeds) {
    const result = checkVehicle({
      ...seed,
      id: crypto.randomUUID(),
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    if (!result.ok) throw new Error(result.errors[0].message);
    await db.put('vehicles', result.value);
  }
  await refresh();
  toast(`Added ${seeds.length} starter ${seeds.length === 1 ? 'vehicle' : 'vehicles'}.`);
  go('#/vehicles');
}

function exportJson() {
  const backup = buildBackup(state, new Date());
  download(`garage-backup-${localISODate()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  toast('JSON backup downloaded.');
}

function exportCsv(kind) {
  if (kind === 'vehicles') download('garage-vehicles.csv', toCsv(vehicleCsvRows(state.vehicles), VEHICLE_CSV_COLUMNS), 'text/csv');
  else if (kind === 'service') download('garage-service.csv', toCsv(serviceCsvRows(state.services, state.vehicles), SERVICE_CSV_COLUMNS), 'text/csv');
  else download('garage-fuel.csv', toCsv(fuelCsvRows(state.fuel, state.vehicles), FUEL_CSV_COLUMNS), 'text/csv');
  toast('CSV downloaded.');
}

async function importFile(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 5_000_000) {
    toast('That backup is larger than 5 MB.', { error: true });
    return;
  }
  let parsed;
  try {
    parsed = parseBackup(await file.text());
  } catch (error) {
    toast(error.message, { error: true });
    return;
  }
  const ok = await askConfirm({
    title: 'Replace all garage data?',
    body: `This backup has ${parsed.vehicles.length} vehicles, ${parsed.services.length} service entries, and ${parsed.fuel.length} fill-ups. Everything currently stored in this browser will be replaced.`,
    confirmLabel: 'Replace data',
  });
  if (!ok) return;
  await db.replaceAll(parsed);
  await refresh();
  toast('Backup imported.');
  go('#/');
}

function bindFuelMath(form) {
  const gallons = form.elements.gallons;
  const price = form.elements.pricePerGallon;
  const total = form.elements.totalCost;
  const syncTotal = () => {
    const gallonValue = Number(String(gallons.value).trim());
    const priceValue = Number(String(price.value).replace(/[$,]/g, ''));
    if (!Number.isFinite(gallonValue) || !Number.isFinite(priceValue) || gallons.value.trim() === '' || price.value.trim() === '') return;
    total.value = (Math.round(Number((gallonValue * priceValue * 100).toFixed(8))) / 100).toFixed(2);
  };
  const syncPrice = () => {
    const gallonValue = Number(String(gallons.value).trim());
    const totalValue = Number(String(total.value).replace(/[$,]/g, ''));
    if (!Number.isFinite(gallonValue) || gallonValue <= 0 || !Number.isFinite(totalValue) || total.value.trim() === '') return;
    price.value = (Math.round(Number(((totalValue / gallonValue) * 1000).toFixed(8))) / 1000).toFixed(3);
  };
  gallons.addEventListener('input', syncTotal);
  price.addEventListener('input', syncTotal);
  total.addEventListener('input', syncPrice);
}

function showFormErrors(form, errors) {
  form.querySelector('.form-errors')?.remove();
  form.querySelectorAll('[aria-invalid]').forEach((node) => node.removeAttribute('aria-invalid'));
  const box = el('div', { class: 'form-errors', tabindex: '-1', role: 'alert' }, [
    el('strong', {}, ['Check the form']),
    el('ul', {}, errors.map((error) => el('li', {}, [error.message]))),
  ]);
  form.prepend(box);
  for (const error of errors) {
    const control = form.elements[error.field];
    if (!control) continue;
    if (typeof control.setAttribute === 'function') control.setAttribute('aria-invalid', 'true');
  }
  box.focus();
}

function askConfirm({ title, body, confirmLabel }) {
  const dialog = document.getElementById('confirm');
  dialog.querySelector('[data-title]').textContent = title;
  dialog.querySelector('[data-body]').textContent = body;
  const ok = dialog.querySelector('[data-ok]');
  ok.textContent = confirmLabel;
  dialog.returnValue = '';
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.showModal();
  });
}

function toast(message, { error = false } = {}) {
  const region = document.getElementById('toasts') || document.body;
  region.replaceChildren();
  const item = el('p', { class: error ? 'toast is-error' : 'toast', role: 'status' }, [message]);
  region.append(item);
  setTimeout(() => {
    if (item.isConnected) item.remove();
  }, 2800);
}

function download(filename, contents, type) {
  const blob = new Blob([contents], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function applyTheme(theme) {
  const choice = theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'system';
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = choice;
  document.documentElement.dataset.resolved = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#141311' : '#f3efe7';
  try { localStorage.setItem('garage-theme', choice); } catch { /* storage may be blocked */ }
  document.querySelectorAll('[data-theme-select]').forEach((node) => { node.value = choice; });
  document.querySelectorAll('input[name="theme-choice"]').forEach((node) => { node.checked = node.value === choice; });
}

function syncOnline() {
  const online = navigator.onLine;
  document.querySelectorAll('[data-net]').forEach((node) => {
    node.classList.toggle('is-off', !online);
    node.title = online ? 'Online' : 'Offline';
    node.setAttribute('aria-label', online ? 'Online' : 'Offline');
  });
}

function formTree(form) {
  const data = {};
  for (const [key, raw] of new FormData(form).entries()) {
    const parts = key.split('.');
    let node = data;
    for (let index = 0; index < parts.length - 1; index += 1) {
      node = node[parts[index]] ||= {};
    }
    node[parts.at(-1)] = typeof raw === 'string' ? raw : '';
  }
  return data;
}

function emptyToNull(value) {
  if (value == null) return null;
  return String(value).trim() === '' ? null : value;
}

function vehicleIdSet() {
  return new Set(state.vehicles.map((vehicle) => vehicle.id));
}

function presetVehicleId() {
  if (ui.vehicleId !== 'all' && state.vehicles.some((vehicle) => vehicle.id === ui.vehicleId)) return ui.vehicleId;
  if (state.vehicles.length === 1) return state.vehicles[0].id;
  return '';
}

function scoped(rows) {
  if (ui.vehicleId === 'all') return rows;
  return rows.filter((row) => row.vehicleId === ui.vehicleId);
}

function scopedVehicles() {
  if (ui.vehicleId === 'all') return state.vehicles;
  return state.vehicles.filter((vehicle) => vehicle.id === ui.vehicleId);
}

function setVehicleId(id) {
  ui.vehicleId = id || 'all';
  try { localStorage.setItem('garage-vehicle', ui.vehicleId); } catch { /* ignore */ }
}

function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function byDateDesc(a, b) {
  const date = String(b.date || '').localeCompare(String(a.date || ''));
  if (date) return date;
  return (b.odometer || 0) - (a.odometer || 0);
}

function statusLabel(status) {
  if (status === 'overdue') return 'Overdue';
  if (status === 'soon') return 'Due soon';
  return 'Scheduled';
}

function vehicleHref(id) {
  return `#/vehicles/${encodeURIComponent(id)}`;
}

function parseRoute(hash) {
  try {
    const parts = (hash || '#/').replace(/^#/, '').split('/').filter(Boolean).map(decodeURIComponent);
    if (parts.length === 0) return { name: 'dashboard' };
    if (parts[0] === 'vehicles' && parts.length === 1) return { name: 'vehicles' };
    if (parts[0] === 'vehicles' && parts[1] === 'new') return { name: 'vehicle-form', id: null };
    if (parts[0] === 'vehicles' && parts[2] === 'edit') return { name: 'vehicle-form', id: parts[1] };
    if (parts[0] === 'vehicles' && parts.length === 2) return { name: 'vehicle', id: parts[1] };
    if (parts[0] === 'service' && parts.length === 1) return { name: 'service' };
    if (parts[0] === 'service' && parts[1] === 'new') return { name: 'service-form', id: null };
    if (parts[0] === 'service' && parts.length === 2) return { name: 'service-form', id: parts[1] };
    if (parts[0] === 'fuel' && parts.length === 1) return { name: 'fuel' };
    if (parts[0] === 'fuel' && parts[1] === 'new') return { name: 'fuel-form', id: null };
    if (parts[0] === 'fuel' && parts.length === 2) return { name: 'fuel-form', id: parts[1] };
    if (parts[0] === 'data') return { name: 'data' };
    return { name: 'missing' };
  } catch {
    return { name: 'missing' };
  }
}

function routeTitle(route) {
  switch (route.name) {
    case 'dashboard': return 'Overview';
    case 'vehicles': return 'Vehicles';
    case 'vehicle': return 'Vehicle';
    case 'vehicle-form': return route.id ? 'Edit vehicle' : 'Add vehicle';
    case 'service': return 'Service';
    case 'service-form': return route.id ? 'Edit service' : 'New service';
    case 'fuel': return 'Fuel';
    case 'fuel-form': return route.id ? 'Edit fill-up' : 'New fill-up';
    case 'data': return 'Data';
    default: return 'Garage';
  }
}

function navKey(route) {
  if (route.name === 'dashboard') return 'dashboard';
  if (route.name.startsWith('vehicle')) return 'vehicles';
  if (route.name.startsWith('service')) return 'service';
  if (route.name.startsWith('fuel')) return 'fuel';
  if (route.name === 'data') return 'data';
  return 'dashboard';
}

function listen(fn) {
  return (event) => {
    if (busy) return;
    busy = true;
    Promise.resolve(fn(event)).catch((error) => {
      console.error(error);
      toast(error?.message || 'Something went wrong.', { error: true });
    }).finally(() => {
      busy = false;
    });
  };
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value' && (tag === 'input' || tag === 'textarea' || tag === 'select')) node.value = String(value);
    else if (key === 'checked') node.checked = true;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of ICONS[name]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
