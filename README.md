# Garage

Offline vehicle maintenance and fuel log for GitHub Pages. The static app lives at the repository root and is served at [https://connorschmidtee-cell.github.io/garage/](https://connorschmidtee-cell.github.io/garage/). Paths are relative (`./`) so the same files work locally under `/garage/`.

There is no build step and no external runtime. Vehicles, service entries, and fill-ups stay in an IndexedDB database named `garage` on the device. A service worker scoped to `./` caches the shell for offline use after the first visit.

## Log

- Several vehicles, each with the current odometer, notes, oil, fluids, tire pressures, and filter sizes.
- Service entries with date, odometer, category, DIY or shop, cost, part numbers, notes, and an optional due mileage or due date. The latest entry in each category is the reminder.
- Fill-ups with date, odometer, gallons, price, total, and full or partial tank. MPG is full tank to full tank; partials in between count toward the next full tank.
- Per-vehicle and monthly fuel and maintenance totals, fuel cost per mile, and an all-in cost per mile.

An empty garage can load three editable starters: a 1992 Chevy S-10 4.3L V6, a 2008 Mercury Sable, and a 2020 Subaru WRX. Those records are factory identity only. The Sable and WRX engines are common factory specs. Nothing personal is included.

## Data

The Data screen exports a JSON backup, imports one (replacing what is stored in this browser), and exports CSV for vehicles, service, and fuel. Theme follows light, dark, or the system.

## Pages

In the repository settings, set GitHub Pages to deploy from the `main` branch root. The project site is `/garage/` because the repository name is `garage`. `.nojekyll` keeps Jekyll from touching the files.

## Checks

```bash
node --test
node scripts/serve.js
```

Open `http://127.0.0.1:4173/garage/`. `node scripts/browser-smoke.js` drives the app in headless Chrome: starters, a service entry, fill-ups, MPG, reminders, JSON export, import, and an offline reload.
