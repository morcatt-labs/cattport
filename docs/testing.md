# Testing

Thanks for trying Cattport. A short report is useful even if everything works. Please include your NAS model, DSM version and whether it's an original Synology NAS or Arc Loader.

## Before you start

- Use an administrator account.
- Have a second account that isn't an administrator, if you can.
- Cattport doesn't touch your containers. Removing it takes its tiles out of DSM.

## Checklist

**Install**
- [ ] It installs from Package Center → Manual Install
- [ ] Cattport opens in a DSM window, in your language
- [ ] Diagnostics shows the right DSM version

**Adding apps**
- [ ] Add from Docker lists your containers
- [ ] Add a link works, with or without typing `https://`
- [ ] Icons are suggested, and you can choose one from your computer and from File Station
- [ ] The unsaved counter goes up, and nothing appears in the DSM menu yet
- [ ] Add → Import from another dashboard reads a Homepage, Homarr, Dashy or Homer file, or bookmarks exported from a browser

**Status, order and several apps**
- [ ] Each app shows a green dot if its service responds and says Not responding if it doesn't
- [ ] A router or another device that redirects to HTTPS with its own certificate gets a green dot
- [ ] The Not responding button shows only the apps that don't respond
- [ ] A new container with a web port is counted on the Add button; in the Add window, Add opens the list with it ticked and Ignore hides it
- [ ] Dragging a tile changes the order, and after Save to DSM the DSM menu shows the same order
- [ ] Select → pick apps → Who sees these, Hide and Show change all of them
- [ ] After changing a container's port, Cattport offers the new address and Update fixes the tile
- [ ] After the NAS address changes, Fix lists every tile from the old address, and an app with several ports (Frigate, for example) gets the one with its web page

**Save to DSM**
- [ ] The window closes and comes back by itself
- [ ] Apps are in the main menu, including in another browser
- [ ] Each tile opens the right address locally
- [ ] If you use a domain, the domain address opens from outside your network

**Who sees it**
- [ ] A non-administrator sees Everyone tiles after reloading DSM
- [ ] A non-administrator doesn't see Only admins tiles
- [ ] Delete an app, add another with the same name, then Undo: both are there, each with its own address
- [ ] Hide removes a tile for everyone
- [ ] Deleting a tile removes it for everyone after saving
- [ ] Chosen people: only the chosen user (or a member of the chosen group) sees the tile after reloading DSM
- [ ] Everyone with an exception: the left-out user doesn't see the tile, others do
- [ ] Control Panel → Application Privileges shows the rules Cattport set for those tiles
- [ ] A user who isn't allowed gets "You don't have access" when opening the tile's link directly

**Package source**
- [ ] Package Center → Settings → Package Sources accepts `https://morcatt-labs.github.io/packages/`
- [ ] Cattport appears under Community and installs from there
- [ ] A newer version shows up as an update in Package Center

**Uninstall**
- [ ] Keep data: your apps come back after reinstalling
- [ ] Delete data: Cattport starts empty after reinstalling

## Most useful to test

- DSM 7.0, 7.1 and 7.2
- ARM and other non-x86 models
- Many containers, or a NAS without Container Manager
- Browsers other than Chrome

## Reporting a problem

Use [Report a problem](https://github.com/morcatt-labs/cattport/issues/new/choose). Remove private addresses from screenshots before posting them.
