# Calico Care 🐈

A Tamagotchi for Nala and Suki. Two bit-art calico cats living in real time in a
browser, no build step, no accounts, no server.

## The idea

Both cats have five needs: food, water, energy, play and coat. Those needs drain
whether the tab is open or not, so you check in a couple of times a day, keep the
bowls stocked, scoop the tray and give them attention. Nobody can die - neglect
just leaves you with two very sulky cats and a floor to clean.

The two cats are deliberately not the same animal:

- **Nala** is quick. She moves faster, drains everything about 50% faster, sleeps
  less, and needs the most managing.
- **Suki** is slow and heavy. She loafs, sleeps more, drains slower, and swipes
  wider when she plays.

## What you do

| Action | Effect |
| --- | --- |
| Fill bowl / fresh water | The cats then feed themselves from the bowls |
| Scoop the tray | Let it go grim and someone uses the floor instead. Pays 2 coins |
| Clean up | Removes messes, pays 2 coins each |
| Pet (or tap a cat) | Play and bond up, with a limit before she stalks off |
| Play | Drops a feather in the room, drag it around, catches pay coins |
| Brush | Coat back up |
| Treat / fish | Bought in the shop, instant delight, big bond |
| Lights off | Faster naps, slower drain overnight |

Coins buy treats, a fish dinner, a better wand, a fleece blanket, a cat tree and a
window bird feeder. Each cat has its own bond level that unlocks nothing but
pride.

## How it is built

Static site, four scripts, no dependencies.

- `js/sprites.js` - the pixel engine. Each cat is assembled into a character
  matrix every frame and then painted as square pixels, which is what makes the
  calico patches clip to the silhouette for free. Also holds the prop art.
- `js/state.js` - the simulation. `stepMinute()` is one minute of cat life and is
  used for both live play and offline catch-up, so behaviour cannot drift between
  the two. `catchUp()` replays everything missed since the last visit, capped at
  36 hours.
- `js/room.js` - the room, drawn on a 160x110 virtual pixel grid scaled up by a
  whole number. Also the cat behaviour state machine and the feather minigame.
- `js/app.js` - buttons, bars, log, sounds, save timer.

Save data lives in `localStorage` under `calico-care-save-v1`.

## Run locally

Open `index.html` in a browser, or `npx serve .`

## Deploy

Pushed to GitHub, Netlify auto-deploys `main`.
