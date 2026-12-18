// Editable starter garage. Factory identity only: no VINs, plates, owners, or locations.
// Sable and WRX engines are common factory specs and can be changed after loading.

export const STARTER_VEHICLES = [
  {
    year: 1992,
    make: 'Chevy',
    model: 'S-10',
    engine: '4.3L V6',
    nickname: '',
    odometer: null,
    notes: '',
    oil: { viscosity: '', capacity: '', spec: '' },
    fluids: { coolant: '', transmission: '', brake: '', powerSteering: '', differential: '' },
    tires: { size: '', pressureFront: '', pressureRear: '' },
    filters: { oil: '', air: '', cabin: '', fuel: '' },
  },
  {
    year: 2008,
    make: 'Mercury',
    model: 'Sable',
    engine: '3.5L V6',
    nickname: '',
    odometer: null,
    notes: '',
    oil: { viscosity: '', capacity: '', spec: '' },
    fluids: { coolant: '', transmission: '', brake: '', powerSteering: '', differential: '' },
    tires: { size: '', pressureFront: '', pressureRear: '' },
    filters: { oil: '', air: '', cabin: '', fuel: '' },
  },
  {
    year: 2020,
    make: 'Subaru',
    model: 'WRX',
    engine: '2.0L turbo boxer',
    nickname: '',
    odometer: null,
    notes: '',
    oil: { viscosity: '', capacity: '', spec: '' },
    fluids: { coolant: '', transmission: '', brake: '', powerSteering: '', differential: '' },
    tires: { size: '', pressureFront: '', pressureRear: '' },
    filters: { oil: '', air: '', cabin: '', fuel: '' },
  },
];
