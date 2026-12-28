<p align="center"><img src="docs/assets/banner.png" alt="Cattport: your Docker services and links, in the Synology DSM menu"></p>

<h1 align="center">Cattport</h1>

<p align="center"><strong>All your Docker services and links, right in the Synology DSM menu.</strong><br>Add them in a few clicks, choose who sees them, and open everything from one place.</p>

<p align="center">
  <a href="https://github.com/morcatt-labs/cattport/releases/download/v1.0.2/Cattport-1.0.2-0026.spk"><img src="https://img.shields.io/badge/Download-Cattport_1.0.2-1F74F5?style=for-the-badge" alt="Download Cattport 1.0.2"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="docs/testing.md">Testing checklist</a> ·
  <a href="https://github.com/morcatt-labs/cattport/issues/new/choose">Report a problem</a>
</p>

> [!NOTE]
> Works on DSM 7.0 and newer. If something goes wrong, uninstall Cattport from Package Center.

## Install

Takes about a minute. You need an administrator account.

### From Package Center (recommended)

Add the Morcatt Labs package source once, and DSM offers every new version of Cattport as an update.

1. In DSM, open **Package Center → Settings → Package Sources** and choose **Add**.
2. Name it `Morcatt Labs` and enter this location:
   ```text
   https://morcatt-labs.github.io/packages/
   ```
   If DSM doesn't accept it, use `https://morcatt-labs.github.io/packages/index.json`. This one source brings every Morcatt Labs app, and the [packages](https://github.com/morcatt-labs/packages) repository explains how it works. If you added the older `https://morcatt-labs.github.io/cattport/` address, it keeps working.
3. Choose **OK**, then open **Community** in Package Center, find **Cattport** and choose **Install**.
4. Open **Cattport** from the main menu, add your apps and press **Save to DSM**.

DSM warns that Cattport isn't from Synology. That's expected for every package that doesn't come from Synology. Updates then appear in Package Center like any other. DSM checks about once a day; the refresh button in Package Center checks right away.

### Manual install

1. **Download** [`Cattport-1.0.2-0026.spk`](https://github.com/morcatt-labs/cattport/releases/download/v1.0.2/Cattport-1.0.2-0026.spk).
2. In DSM, open **Package Center → Manual Install**, choose the file and finish the install.
3. Open **Cattport** from the main menu, add your apps and press **Save to DSM**.

## Your apps, right in the DSM menu

<p align="center"><img src="docs/assets/dsm-menu.png" alt="The DSM main menu with qBittorrent, Radarr, Seerr and Sonarr added by Cattport"></p>

## See it

<table>
  <tr>
    <td><img src="docs/assets/apps-dark.png" alt="Apps in the dark theme"></td>
    <td><img src="docs/assets/apps-light.png" alt="Apps in the light theme"></td>
  </tr>
  <tr>
    <td><img src="docs/assets/editor.png" alt="Editing an app"></td>
    <td><img src="docs/assets/diagnostics.png" alt="Diagnostics"></td>
  </tr>
</table>

## What it does

- **Adds Docker services in a few clicks,** or any link you want
- **Finds icons for you** from the container or online, or use your own from your computer or File Station
- **Works locally and behind a reverse proxy,** with a separate local and domain address
- **Shows what's online:** a green dot on each app that responds and a clear note on each one that doesn’t, checked when you open Cattport and every minute while it's open; one click lists the apps that don't respond
- **Keeps your order:** drag tiles into the order you want, and change several apps at once
- **Notices changes:** it spots new Docker services that don't have a tile yet, and when a container's port or the NAS address changes, finds the new address, checks that it responds and offers to update the tiles
- **Moves over from other dashboards:** imports your links from Homepage, Homarr, Dashy, Homer or your browser bookmarks
- **Lets you choose who sees each app:** only admins, everyone, everyone except some people, or just the users and groups you pick
- **Stays out of the way:** it runs nothing in the background and doesn't change Docker or your services
- **Speaks your language:** every language DSM supports, plus Romanian, in light and dark themes
- **Has you covered** with backup and restore, diagnostics and built-in help

## How saving works

Changes stay in Cattport until you press **Save to DSM**. Cattport then restarts itself once, which closes and reopens its window. Other users see the changes after they reload DSM.

## Who sees an app

- **Only admins** and **Everyone** work as in DSM itself.
- **Chosen people** shows the tile only to the users and groups you pick. With **Everyone** you can also leave some out.
- For these, Cattport writes the matching rules to **Control Panel → Application Privileges** when you save. Administrators always see every app.
- Tiles open through Cattport, which checks who is signed in. Someone who isn't allowed can't open a tile even with its link.
- **Everyone** with exceptions covers local accounts: it allows the `users` group, which every local account is in. For domain or LDAP accounts, use **Chosen people**.

## Good to know

- Needs an administrator account and Python 3 (`/usr/bin/python3`), which DSM 7 includes.
- Cattport controls who sees and opens a tile, not the service behind it. Protect the service with its own sign-in too.
- Tile names and icons are in files DSM serves without signing in. Tile addresses aren't, but still don't put passwords or tokens in an address.
- To check an app or find its icon, the NAS connects to the app's address. Online icon search is off until you turn it on.
- Keep DSM itself up to date: Cattport relies on DSM's sign-in to know who may open a tile.
- Starting the package from Package Center, or updating it, also publishes changes you haven't saved yet.
- DSM saves desktop shortcuts when a page is reloaded or closed, so a new shortcut can take a moment to reach other browsers.

## Build from source

Needs Python 3 and Pillow.

```bash
python3 build_spk.py
python3 -m unittest test_core
python3 dev_server.py
```

The package is written to `dist/`. Each GitHub release with a `.spk` reaches Package Center through [morcatt-labs/packages](https://github.com/morcatt-labs/packages) within an hour. `dev_server.py` previews the interface locally, with DSM's answers simulated.

## License

© 2026 Morcatt Labs. The code is licensed under the GNU GPL version 3, see [LICENSE](LICENSE). The Cattport name and logo are not covered by that license.

Synology and DSM are trademarks of Synology Inc. Docker is a trademark of Docker, Inc. Other product names and logos shown in the images belong to their owners. Cattport is an independent project and isn't affiliated with or endorsed by any of them.
