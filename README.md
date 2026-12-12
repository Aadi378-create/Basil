# Basil
A scroll-through trattoria, QR menu, combo offers, four-table checkout, kitchen tickets and an owner dashboard.

## Public deployment
Use Node 24 and npm install. Run npm test, then npx wrangler login and npm run deploy. The free workers.dev address printed by Wrangler serves the guest menu at / and the A4 table sheet at /cards. The Worker stores orders and dishes in one SQLite Durable Object. Local data is never uploaded.

Set separate OWNER_KEY and CHEF_KEY secrets using npx wrangler secret put OWNER_KEY and npx wrangler secret put CHEF_KEY. Generate two independent 64-character lowercase hexadecimal strings using a password manager. The menu stays in preview until both secrets are configured. Open the deployed URL followed by /# and the corresponding secret on each staff device. Never print staff links. Rotate the secrets if shared. Staff alerts require a visible open tab and clicking Enable chime for audio.

## Local development
Run npm start for the Wi-Fi demo on port 8791. Open /menu, /owner, /kitchen and /cards from the laptop. Basil-Live.cmd runs this mode after npm install. The other two Windows launchers support the earlier local test modes described in LOCAL.md. Use a trusted test network only.

## Before service
Replace sample dishes, check prices and dietary information, and test all table labels. The public QR is reusable and customers manually choose a table. Add abuse protection and staff accounts before real service. Closed tickets are kept in storage and displayed for 24 hours. Payment is handled separately. Free quota and polling limits apply.
