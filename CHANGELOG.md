# Changelog

## 1.0.2

- When the NAS address changes, Cattport says so and fixes every affected tile in one go
- A new address is offered only after the NAS has checked that a web page answers there, so apps with several ports get the right one
- Apps that don't respond say so in words, not only with a red dot
- New Docker services are counted on the Add button, and your apps stay at the top of the page
- Larger text and buttons, better contrast, a visible keyboard focus, and a better fit on phones and at high zoom

## 1.0.1

Fixes and security improvements, recommended for everyone:

- Routers and other devices with their own certificate no longer show a red dot by mistake
- Slow services get more time to answer
- Undo no longer mixes up two apps with the same name
- Safer tile opening, icon search and storage of your app addresses

## 1.0.0

The first stable release of Cattport.

New in this version:

- **New in Docker:** Cattport spots running services that don't have a tile yet and adds them in a few clicks
- **Import from another dashboard:** bring your links from Homepage, Homarr, Dashy, Homer or your browser bookmarks
- **Not responding:** the green and red dots refresh every minute while Cattport is open, and one click shows only the apps that don't respond

Plus everything from the six betas:

- Docker services and links as tiles in the DSM main menu, with suggested icons
- Choose who sees each app: only admins, everyone, chosen users and groups, or everyone except some
- Tiles open through Cattport, which checks who is signed in
- A green or red dot shows which services respond, and tiles keep the order you set
- Change several apps at once, and update tiles when a port or the NAS address changes
- 22 languages, backup and diagnostics

## 1.0.0 beta 6

- **Online or not:** a green or red dot on each app shows whether its service responds, checked when Cattport opens
- **Order:** drag tiles to change their order, or use Alt and the arrow keys; Save to DSM sends the order to the DSM menu
- **Several at once:** choose Select, pick apps, then change who sees them, hide them or show them
- **New addresses:** when a container's port or the NAS address changes, Cattport offers to update the tiles
- A longer description in Package Center

## 1.0.0 beta 5

- Package Center shows how many times Cattport was downloaded, updated every day
- "What's new" in Package Center lists each change on its own line

## 1.0.0 beta 4

- **Chosen people:** show an app only to the users and groups you pick, or to everyone except some of them. Cattport sets the matching DSM Application Privileges when you save.
- **Updates in Package Center:** add the Morcatt Labs package source to get new versions straight in DSM
- Tiles now open through Cattport, which checks who is signed in, so someone who isn't allowed can't open a tile by its link
- Tile addresses are no longer in files anyone can download from DSM without signing in
- App names and descriptions can't contain markup, which DSM would show in its menu
- Safer checks for addresses, backups and imports
- The arrow in the Language list now sits inside its box

## 1.0.0 beta 3

- Icon suggestions appear much faster: online and Docker searches now run at the same time
- Fixed a message asking to reload DSM that could stay after an update, which also stopped Save to DSM from restarting Cattport
- The icon search message moved to the icon panel; the pencil pulses while searching

## 1.0.0 beta 2

- Clearer wording while saving: "Updating…" and "DSM updated" replace "Publishing"

## 1.0.0 beta 1

First beta.

- Add Docker services and links as tiles in the DSM menu
- Save to DSM applies changes for every browser and user
- Local and domain address for each tile
- Only admins, Everyone and Hide
- Icon picker with suggestions, File Station thumbnails and search
- 21 DSM languages plus Romanian
- Backup, diagnostics and help
