# MoneyTrack

Personal finance tracker in plain HTML, CSS and JavaScript. Data stays in your browser (LocalStorage).

## Run
Double-click `index.html`. No server, no install, works offline.

## Test the money engine
Open `tests.html`. It runs in memory and does not touch your data.

## Chart.js
Already included at `assets/vendor/chart.umd.min.js` (v4.6.3, MIT).
To replace it, take `dist/chart.umd.min.js` from the `chart.js` npm package.

## Good to know
- Money is stored as integer paise. Balances are always calculated, never saved.
- Future dates are not allowed for income or expenses.
- LocalStorage is not encrypted. Do not store passwords, PINs or card numbers.
- Clearing browser data deletes your records, so export a JSON backup regularly.
- Moving or renaming the folder, or switching browser, can show empty data. Export first.
