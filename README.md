# CubeLens

A Rubik's cube scanner that runs in your browser. Point your camera at each face, and it gives you a CFOP solution (cross, F2L, OLL, PLL) with a 3D replay. Every solved pattern is saved in an archive on your device.

Open it at https://wiguwigu.github.io/rubiklens/

- `index.html` is the whole app in one file.
- `src/app.html` is the UI and `src/cube.js` is the cube model and solver. Build the app by putting cube.js in place of `/*CUBE_JS*/` inside app.html.
