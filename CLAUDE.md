# CLAUDE.md

Alt1 app for the Fenmoor Totems in Havenhythe (RuneScape 3): a countdown to the next tree and a count of the wood. Plain HTML, JS and CSS with global scripts and no build step, like World Alert. Meant for all players.

## Files

- `scripts/chatreader.js`: the chat reader of World Alert, a fix there probably applies here too. Only this copy reads a bright name followed by dark words (a bogolin that shouts), and numbers the chat windows. It returns `{ text, color, isSure, window }`; `isSure` means that the message came in after the previous read.
- `scripts/fenmoor.js`: texts, numbers and `FenmoorTracker`. No screen or Alt1, so easy to test.
- `scripts/app.js`: page, settings, sound and overlay. State is in `localStorage.havenhytheHelper`.
- `info.html`: opens in its own window with the i. Its report comes from `getReport` in `app.js`. Never put text from the chat in it, because players send it to others.
- `scripts/version.js`: raise it with every change that goes online and describe it in `CHANGELOG.md`, a test checks that both agree.
- `scripts/clock.js`: a worker that makes the app update every second, also while it is minimized. Don't replace it by `setInterval`.

## How it works

- The time in the chat can be local or UTC. For the trees that doesn't matter: three trees of 20 minutes are exactly one hour.
- A tree is active for 20 minutes: in the game north started at 00:41:56 and south at 01:21:57 (probably world 16, December 30, 2026), so not at round times. Not known: whether other worlds have the same times, and whether they stay the same after an update of the game. The report shows the changes that were heard, use that to find out.
- Wood is counted from one chat window, because the same message can be in more of them.
- Where the player is comes from the wood, because only the active tree gives any. Before the first wood it comes from the bogolin that is heard, if it's only one. Standing still means no wood, no other message of the activity and no click in the game for a while.
- Alt1 doesn't always give the world, then `world` is 0 and all worlds share one countdown.
- Carving has no message for each piece of wood, and "You begin to add more details" isn't always there when it starts. A totem of logs took about 100 seconds (December 30, 2026). So after the pile the player isn't busy until there is wood or a swing again, and after 90 seconds `noticeCarving` makes the numbers unsure (`isUnsure`) until the pile is read.

## Tests

```
cd tests
npm install
npm test
```

`app.test.js` runs the page in Edge or Chrome with a fake Alt1. Set `SCREENSHOTS` to a folder to save pictures of it. Most chat windows in the tests are drawn. `images/*.png` are real ones of December 30, 2026, with the name of the player removed. After an update of the game a new screenshot shows whether the reader still works.
