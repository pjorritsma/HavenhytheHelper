// A long session in drawn chat windows, with everything that can happen. What was counted has to be the same as what happened
const assert = require("node:assert/strict");
const { before, test } = require("node:test");
const { draw, fonts, game, GameChatReader, lastLines, ready, source } = require("./lib/chat");

const { FenmoorTracker, shouts, treeTime, trees } = new Function("A1lib", source("scripts/chatreader.js") + source("scripts/fenmoor.js") +
  "\nreturn { FenmoorTracker, shouts, treeTime, trees };")(A1lib);

const yellow = [255, 255, 0], green = [75, 148, 15], light = [153, 255, 153], blue = [127, 169, 255];
const start = Date.UTC(2026, 11, 30, 12, 5, 0);

before(ready);

[["small", {}], ["middle", { tight: 5 }], ["big", { noise: 40, background: [60, 55, 50] }], ["fromFile", { noise: 30, background: [50, 55, 45], tight: 6 }]]
  .forEach(([fontName, look], n) => test(`a whole session: ${fontName} font`, () => {
    let seed = 100 + n;
    const random = max => (seed = seed * 16807 % 2147483647) % max;
    const reader = new GameChatReader(), tracker = new FenmoorTracker(), lines = [];
    const bag = { roots: 0, bark: 0, logs: 0 }, pile = { roots: 0, bark: 0, logs: 0 };
    let now = start, done = 0, tree = 0, fires = 0;

    const add = (text, color, nameColor) => lines.push({ text, color, nameColor, time: new Date(now).toISOString().slice(11, 19) });
    const say = (name, text, color = green) => add(`${name}: ${text}`, color, yellow);
    const read = () => {
      game.screen = draw(lastLines(lines, 11), { font: fonts[fontName], width: 620, ...look });

      if (!reader.windows.length) {
        reader.find();
      }

      const { messages, readable } = reader.read();

      assert.equal(readable, 1);
      tracker.observe(messages, 16, now);
    };

    add("Some player: anyone here?", blue);
    read();
    add("Some player: hello", blue);
    say("Moldfoot", shouts.Moldfoot.east + ".");
    read();

    for (let step = 0; step < 150; step++) {
      now += 2000 + random(4) * 1000;

      const event = random(100), wood = ["roots", "bark", "logs"][random(3)];
      const total = bag.roots + bag.bark + bag.logs;

      if (now - start >= (tree + 1) * treeTime) {
        tree++;
        say("Moldfoot", shouts.Moldfoot[trees[tree % 3]] + ".");
      }

      if (event < 55 && total < 28) {
        // Some perks give two at once
        for (let i = random(6) ? 1 : 2; i; i--) {
          bag[wood]++;
          add(`You get some petrified ${wood}.`);
        }
      }
      else if (event < 62 || total >= 28) {
        add("You add material to the pile.");
        Object.keys(bag).forEach(wood => {
          const moved = Math.min(bag[wood], 150 - pile[wood]);

          pile[wood] += moved;
          bag[wood] -= moved;
        });
        add("The pile contains:");
        Object.keys(pile).forEach(wood => add(`Petrified ${wood}: ${pile[wood]}`));
      }
      else if (event < 70) {
        add(["Some player: You get some petrified logs.", "Another one: nice wood", "Player 3: Moldfoot: The north tree is active."][random(3)], blue);
      }
      else if (event < 76) {
        say("Moldfoot", "Keep the good wood dry...ish.", light);
      }
      else if (event < 79) {
        say("Moldfoot", "Some Player has empowered the fires!");
        fires = Math.max(fires, now) + 5 * 60000;
      }
      else if (event < 81 && pile.logs >= 54 && !total) {
        add("You begin to add more details to the totem.");
        pile.logs -= 54;
        add(`You have completed: ${++done} Bogolin totems.`);
        add("The pile contains:");
        Object.keys(pile).forEach(wood => add(`Petrified ${wood}: ${pile[wood]}`));
      }

      read();
      assert.deepEqual([tracker.bag, tracker.pile, tracker.done], [bag, pile, done], `step ${step}\n` + lines.slice(-8).map(({ text }) => text).join("\n"));
      assert.equal(tracker.current(16, now).tree, trees[tree % 3], "step " + step);
      assert.equal(tracker.fireLeft(16, now), Math.max(0, fires - now), "step " + step);
    }
  }));
