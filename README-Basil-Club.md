# Basil Club: India setup

The loyalty route is public, has no sign-up form, and never reads the orders database. It is a reusable venue card, not proof of a transaction or an individual rewards account. First-visit discovery is physical: the restaurant places the NFC tag and QR at the counter; Basil does not determine whether a diner has previously visited.

- When deploying, compare routes.mjs against your current checkout and retain all existing restaurant routing and billing code; this copy is based on the remote checkout. Copy loyalty.mjs and the tests, then run node test-loyalty.cjs and node test.cjs on Node 24.
- Open /cards → Basil Club counter sign to print the QR. Write your final HTTPS /loyalty URL to the NFC tag as an NDEF URL record. Test both.
- The browser card always works. It does not send nearby notifications.
- For Google Wallet on Android: set up a Google Wallet issuer with publishing access, configure the loyalty pass using Basil’s verified venue coordinates in merchantLocations, and assign the generated signed Save to Google Wallet link to BASIL_GOOGLE_WALLET_URL in the Worker. Use Google’s approved button asset when issuing live passes. Do not put signing keys in the code or chat.
- Test on a physical Android phone: save, confirm permissions, and make a separate return visit. Google Wallet decides when to surface the card; there is no exact 50 m promise.
