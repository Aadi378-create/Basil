# Local testing

Use Node 24. Run npm install and npm run build in the project folder. Run npm test to check the SQLite service with isolated data. Run npm start or Basil-Live.cmd to serve the demo on port 8791. On this laptop the demo has /menu, /kitchen and /owner shortcuts. Use the laptop's trusted LAN address when opening /cards for phones. HTTP is unencrypted. Keep the server on a trusted network and stop it when the demo is over.

Basil-Demo.cmd binds the demo to the local machine on port 8788. Start-Basil.cmd uses a separate local database on port 8787 and prints private staff links. The new local version generates separate staff keys on its first run. Existing Cloudflare staff keys are unaffected. Keep databases and console output private. Existing local orders stay local. For disposable tests use BASIL_MEMORY=1 and a spare BASIL_PORT before launching the demo. No temporary data is copied to Cloudflare.
