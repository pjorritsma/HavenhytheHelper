<div align="center">

<img src="docs/icon.png" alt="" width="112">

# Havenhythe Helper

**An [Alt1 Toolkit](https://runeapps.org/alt1) app for the [Fenmoor Totems](https://runescape.wiki/w/Fenmoor_Totems) in RuneScape: which tree is next, and how much wood you still need.**

[**Install**](#install) · [**Good to know**](#good-to-know) · [**☕ Ko-fi**](https://ko-fi.com/pjotter)

</div>

> [!NOTE]
> This is an early version. Reading the trees, the wood, the pile and the totems was checked with the chat of the real game. Two pieces of wood at once, which some perks give, still have to be checked.

## What it does

- **Counts down to the next tree.** East, south and north are each active for 20 minutes. The app sets the time when a bogolin shouts in your chat, or when you click a tree at the moment that it starts.
- **Remembers each world**, so you can hop and come back. This works only if Alt1 knows your world.
- **Counts your wood** while you chop, and reads the pile when you put wood in it or check it.
- **Shows what you still need** for one or more toad, mollusc or elemental totems.
- **Shows about how long you still have to chop**, from your own speed.
- **Keeps your progress to 100 totems**, enough for all furniture plans.
- **Notices when you stand still**, and knows at which tree you are.
- **Alerts you** before the tree changes, when someone empowers the fires and when they almost end, when your backpack is full, when you have enough wood and when the wood for your totem runs out.

The app only looks at your screen and draws on top of it. It never clicks or types for you, and nothing from your screen or chat leaves your computer. Once an hour it asks GitHub, where the app comes from, which version is the newest.

## Install

1. Install the [Alt1 Toolkit](https://runeapps.org/alt1).
2. Open **https://pjorritsma.github.io/HavenhytheHelper/** in your browser and click **Add to Alt1**.
3. Allow the app to view the screen, see the game state and show an overlay.

## Good to know

- **Turn on local timestamps** in the chat box of the game. Without them, the app can't tell two of the same messages apart and misses wood.
- **Carving takes wood without a message.** Put your wood in the pile after carving, or change the numbers yourself.
- **The numbers are the highest of the wiki**, so a totem can take a few less.
- **Interface scaling has to be 100%**, and the whole chat window has to be visible, also its top bar.

**Not working?** Click the **i** in the app and then **Show what the app sees**. That text has nothing from your chat in it, so you can add it to your question.

## Try it on your computer

1. Run `python serve.py` in this folder.
2. Open `http://localhost:8010` in your browser and click **Add to Alt1**.

## Support

Havenhythe Helper is free. Do you like it and want to give something back? You can [buy me a coffee on Ko-fi](https://ko-fi.com/pjotter) ☕

## License

MIT, see [LICENSE](LICENSE). Data from the [RuneScape Wiki](https://runescape.wiki/w/Fenmoor_Totems).

Created using intellectual property belonging to Jagex Limited under the terms of [Jagex's Fan Content Policy](https://legal.jagex.com/docs/policies/fan-content-policy). This content is not endorsed by or affiliated with Jagex.
