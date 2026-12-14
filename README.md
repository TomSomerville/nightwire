# NIGHTWIRE: Kaido District

A cyberpunk browser game built with three.js. Play it at https://nightwire.beached.dev

Click to start. WASD moves, the mouse looks, Shift sprints, Space jumps and E steals or exits a hover car. Collect the 10 data shards; some are on rooftops.

Run it locally with `python -m http.server 8765` in this folder, then open http://localhost:8765.

`node_modules/three` is committed on purpose: the page loads three.js from it through an import map, so there is no build step.
