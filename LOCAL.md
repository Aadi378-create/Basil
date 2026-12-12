# Basil Kitchen

Local pilot for one restaurant. Install Node.js 24 LTS with npm. Keep Basil.cjs and Start-Basil.cmd together in a writable folder. Double-click Start-Basil.cmd. First launch needs internet to install qrcode. Keep the terminal running and the laptop awake.

1. Open the localhost Owner link printed in the terminal. Add your own dishes under Menu and mark unused examples unavailable. Verify dietary labels and final prices before testing.
2. Open the Kitchen link on a tablet using the laptop's Wi-Fi address. Keep both dashboards visible and click Enable chime on each. There are no background push notifications.
3. Under Table QR choose the Wi-Fi address reachable by the phones. Generate cards and test Table 1 before printing. Devices must be able to reach TCP 8787 on the laptop. Guest isolation can prevent this. Changing the laptop IP requires regenerating the cards.
4. Scan, add a dish, review the basket, enter a note and place the order. Check both screens within a few seconds. Start cooking, mark ready and mark served. Check the diner status after each step. Use History to review closed orders. Collect payment separately. Served value does not confirm collection.
5. Test pause, sold-out and cancellation before service. If a submission times out, retry from the same browser without clearing storage. Check the kitchen ticket before reordering from another device.

Use only on a trusted test network. HTTP traffic is unencrypted. Anyone with a staff link has that role. Table codes can be reused remotely within network reach. Keep the terminal, staff URLs and basil.db private. Stop the server before copying the database for backup. Before public rollout add HTTPS, staff accounts, rotating table sessions and abuse controls.