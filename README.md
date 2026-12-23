# Basil

[Guest menu](https://basil-trattoria.aadijainffm.workers.dev/) · [Print table cards](https://basil-trattoria.aadijainffm.workers.dev/cards)

## First service

1. Open the existing private owner and kitchen links. Keep the staff screens visible and select Enable chime. Updates arrive about every four seconds while visible. Idle menus poll less often. Alerts are in the dashboard.
2. Under Settings, set the restaurant name, subtitle, dark brand colour and table count. Print the cards from the public website. Start with four tables. Each card opens that venue’s menu with its own table number preselected at checkout. Diners must confirm or choose a different table; scanning never reserves a table or proves that a diner is seated.
3. Replace sample ingredients, prices, cook times, stock, portions, and costs in Menu and Inventory. Confirm allergen information with your kitchen. Mark unused items unavailable. Feature up to two specials or leave both unset to rotate daily.
4. A guest adds dishes and selects the number below the QR at checkout. The first diner's name is optional. If a party is seated, another diner can request access by nickname. The first diner or an owner in Tables → Manage table can allow or decline the request. Requests expire after two minutes. The new diner can cancel or keep browsing. Only approved diners see the group cart and bill. Any diner can send a round for the whole party. Each person can change only their own items. The table is reserved on selection. Visits without orders expire after 30 minutes of inactivity.
5. The kitchen groups matching preparations, keeps custom instructions separate, and flags late tickets five minutes past their estimate. Follow each ticket through preparation, ready and served. Guests can order another round, request service and view progress. Cancellation before cooking returns stock. After cooking starts it records waste.
6. Once all orders are served and the cart is empty, finalise a single bill, split it equally, or allocate items by diner. Equal splits distribute rounding in paise. The owner can reopen an unpaid bill after checking that no transfer is under way. Use Tables to confirm individual collections, close the table, then mark it clean. Diners can save a paid receipt or submit a rating.
7. Insights uses India time and shows served sales by order date and payments by collection date. Estimated gross profit uses recorded ingredient costs and waste. Missing recipe costs and historical costs count as zero. It excludes labour, rent, taxes and other expenses. History shows the most recent 24 hours of closed tickets.

## Payment operations

Counter collection is the initial setting. Enter a verified merchant UPI ID and registered payee under Settings → Brand & payments to enable exact-amount QR codes and links. Test with the merchant and bank before service. Opening a share holds it for that diner for five minutes. Other diners can pay separate shares. A diner who has not transferred money can release the hold. An expired hold cannot cancel an external bank transfer. If payment status is uncertain, check the account before trying again. Match the recipient, amount and 12-digit reference against the actual bank credit before confirming each share under Tables → Manage table. A reported reference stays pending until the owner verifies it. Reject incorrect reports so a diner can resubmit. A bank integration and recurring debits are outside this build. Receipts are payment summaries. Use your accounting system for tax invoices, reconciliation and refunds.

## Managing restaurants

The Basil owner controls the restaurant registry in Settings. Create a unique address and store the two private access links shown once. Each venue has an independent menu, stock, payment configuration, tickets, table sessions, reports and printable cards at /r/{address}/cards. Rotate lost staff links from the registry. A new restaurant starts with a 14-day trial and sample data. Trial, Essentials and Pro have the same service features. Pause or expiry blocks new orders while staff can still finish existing service.

### Manual renewals

1. Configure the Basil merchant account. To collect subscription payments there too, select Use Basil’s UPI for renewals. Changing Basil’s payee turns off this option. Keep diner payments at each venue separate by setting its own merchant details.
2. Under Subscription, set a plan, price in rupees and number of days. A zero price stops future bills. The first dashboard or restaurant request within seven days of expiry creates the next bill. You can issue one earlier using the saved terms. Reminders appear on the dashboard. There are no external messages or recurring debits.
3. The venue owner opens Settings, views the UPI bill and reports a bank reference after payment. The Basil owner checks the bank entry before confirming. Decline incorrect references to allow correction. Only confirmation adds the billed period, starting at the later of today or the previous expiry. Paused accounts stay paused. Both owners can print receipts from Recent renewals.
4. Price changes affect future bills. Before cancelling a bill or changing the payee, reconcile any transfers in progress. Cancelling a bill stops its future schedule. To record a separate offline extension, enter the days and amount already collected. No action here sends or refunds money.

## Deployment and tests

Use Node 24 and npm install. Run npm test and npm run build. To run the isolated interface test with Chrome installed, run npm install --no-save playwright-core@1.56.1 and node ui-test.cjs. The linked Cloudflare project builds main automatically. The build converts the three original illustrations into WebP. Keep the existing DiningRoom binding, SQLite migration, OWNER_KEY and CHEF_KEY. They are distinct 48–128 character lowercase hex secrets. Staff open the restaurant URL followed by a hash and their key. Never print those links. Configuration remains in Cloudflare. Each restaurant uses a separate SQLite Durable Object. Migration preserves the previous menu and order tables. Reload any old browser tabs before using the new shared visit flow.

Use trusted devices only. Link holders have the associated role. The first guest can select an available table remotely. Table approval protects existing visits. Staff should verify requests with diners at the table. For unattended use add staff seating approval, stronger identity checks and rate limits. Set a retention policy for orders, nicknames, reviews and payment references before accepting real customers. Monitor usage on the Cloudflare dashboard. See [LOCAL.md](LOCAL.md) for local testing.

## Basil order radius

Set **both** Worker variables `BASIL_ORDER_LATITUDE` and `BASIL_ORDER_LONGITUDE` to the verified Basil restaurant pin in decimal degrees. The local demo accepts the same environment variables. When configured, guests can browse anywhere, but submitting a kitchen order or another round requires a fresh precise browser location within 200 metres, including the reported uncertainty. This is for the main Basil venue only. Both variables absent leaves existing ordering behavior unchanged; a partial or invalid configuration pauses Basil guest order placement. The server checks distance before processing the order and does not forward or store the guest coordinates. Browser-reported location is not proof of physical presence; retain staff/table controls as additional protection. Verify checkout from a phone on site before relying on the rule.

## Browser refresh and kitchen screens

Keep a kitchen or owner dashboard visible and focused to receive new tickets and on-screen updates without interacting with the dashboard. Hidden or unfocused browser pages stop starting background refreshes and catch up on return. A diner page also pauses after 60 seconds of inactivity and refreshes as soon as the diner returns or interacts. An in-flight read can finish; checkout and payment actions, their follow-up refreshes, and server-side processing are not cancelled. No browser dashboard should be relied on for a background alert.
