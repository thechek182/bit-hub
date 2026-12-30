# BiT Hub

One Windows app that holds a growing set of small video tools, each doing one job well.
See `docs/GROUND-RULES.md` for the rules every tool follows.

## Run it (development)

Needs Node.js installed. Then double-click `Start BiT Hub.bat`, or in this folder run:

    npm install
    npm start

## Layout

- `main.js`, `preload.js` - the app shell
- `app/` - the hub screens
- `tools/` - one folder per tool, plus `registry.json`
- `docs/` - ground rules
- `branding/` - logo and art
