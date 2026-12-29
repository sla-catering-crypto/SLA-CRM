# Application installation

Open `/settings/install` over HTTPS. On localhost, browsers permit development testing; production installation requires a secure origin and a valid manifest/icon set.

- Android Chrome: browser menu, then **Install app** or **Add to Home screen**.
- Desktop Chrome: use the address-bar install icon when shown, or the browser menu's install action.
- Microsoft Edge: **Apps** then **Install this site as an app**.
- iPhone Safari: **Share** then **Add to Home Screen**. iOS uses a manual flow.
- Other supported browsers: look for **Install** or **Add to Home Screen**. Menu names and availability vary.

When a browser exposes `beforeinstallprompt`, the page offers its native prompt and a dismiss option. Otherwise it displays the manual steps. Standalone mode is detected with the display-mode media query and the iOS `navigator.standalone` property. The app does not repeatedly trigger the prompt. Version and update status are visible on the page.

Browser automation validates route and public assets. Physical-device installation, the exact browser menu, and OS-specific behavior remain an owner/device check.
