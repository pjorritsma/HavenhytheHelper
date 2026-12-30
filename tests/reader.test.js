// Reads drawn chat windows. They can't show whether the reader works after a game update, that needs a real screenshot
const assert = require("node:assert/strict");
const { before, test } = require("node:test");
const fs = require("fs"), path = require("path");
const { decode, draw, fonts, game, GameChatReader, lastLines, ready, source, toImage } = require("./lib/chat");

const { FenmoorTracker, findFenmoor, shouts } = new Function("A1lib", source("scripts/chatreader.js") + source("scripts/fenmoor.js") +
  "\nreturn { FenmoorTracker, findFenmoor, shouts };")(A1lib);

const yellow = [255, 255, 0], green = [75, 148, 15], blue = [127, 169, 255];
const looks = { normal: {}, tight: { tight: 4 }, "see-through": { noise: 40, background: [60, 55, 50], tight: 5 } };
const now = Date.UTC(2026, 11, 30, 12, 10, 30);

before(ready);

for (const fontName of ["small", "middle", "big", "fromFile"]) {
  for (const look in looks) {
    test(`follows the chat: ${fontName} font, ${look}`, () => {
      const lines = [{ text: "Some player: hello there", color: blue, time: "12:09:01" }];
      const reader = new GameChatReader(), tracker = new FenmoorTracker();
      const show = (...added) => {
        lines.push(...added);
        game.screen = draw(lastLines(lines, 10), { font: fonts[fontName], width: 620, ...looks[look] });
      };

      show({ text: "Another player: nice weather", color: blue, time: "12:09:30" });
      reader.find();

      const all = [];
      const read = () => {
        const { messages, readable } = reader.read();

        assert.equal(readable, 1);
        all.push(...messages);
        tracker.observe(messages, 16, now);
      };

      read();
      show({ text: "Moldfoot: The tree tires, go to the south tree.", color: green, nameColor: yellow, time: "12:10:15" },
        { text: "You get some petrified roots.", time: "12:10:20" }, { text: "You get some petrified logs.", time: "12:10:22" },
        { text: "You get some petrified logs.", time: "12:10:22" });
      read();
      assert.deepEqual(tracker.bag, { roots: 1, bark: 0, logs: 2 }, JSON.stringify(all));
      show({ text: "You get some petrified bark.", time: "12:10:24" }, { text: "You add material to the pile.", time: "12:10:26" },
        { text: "The pile contains:", time: "12:10:26" }, { text: "Petrified roots: 101", time: "12:10:26" },
        { text: "Petrified bark: 38", time: "12:10:26" }, { text: "Petrified logs: 150", time: "12:10:26" });
      read();
      assert.deepEqual(tracker.pile, { roots: 101, bark: 38, logs: 150 }, JSON.stringify(all));
      assert.equal(tracker.bag.roots + tracker.bag.bark, 0);

      assert.ok(tracker.current(16, now), JSON.stringify(all));

      const { tree, left } = tracker.current(16, now);

      assert.deepEqual([tree, left], ["south", 19.75 * 60000]);
    });
  }
}

// A real screenshot, the only test that shows how the game itself looks
test("reads the chat of the game", async () => {
  const image = toImage(await decode(fs.readFileSync(path.join(__dirname, "images", "chat.png"))));
  const reader = new GameChatReader(), tracker = new FenmoorTracker();

  assert.equal(reader.find(image), 1);

  const { messages } = reader.read(image);

  assert.deepEqual(messages.map(({ text }) => text), [
    "[00:28:44] You get some petrified logs.",
    "[00:28:48] You swing your hatchet at the tree.",
    "[00:28:50] You get some petrified logs.",
    "[00:28:54] Dampknees: Good job! That bog-standard work.",
    "[00:28:55] You get some petrified logs.",
    "[00:28:57] Bogolin woodcutter: I swing, tree sulk, bog watch. Good day.",
    "[00:29:02] You get some petrified logs.",
    "[00:29:09] You swing your hatchet at the tree.",
    "[00:29:14] You find a divine egg. You pick it up and place it in your wood box.",
    "[00:29:16] You get some petrified logs.",
    "[00:29:18] Your backpack is too full to hold anything more.",
    "[00:29:38] You add material to the pile.",
    "[00:29:38] The pile contains:",
    "[00:29:38] Petrified roots: 1",
    "[00:29:38] Petrified bark: 1",
    "[00:29:38] Petrified logs: 78"
  ]);

  const chopping = messages.slice(0, 11).map(message => ({ ...message, isSure: true }));

  tracker.observe(chopping, 16, now);
  assert.deepEqual([tracker.bag.logs, tracker.place], [5, "south"]);
  tracker.observe(messages.slice(11).map(message => ({ ...message, isSure: true })), 16, now + 20000);
  assert.deepEqual([tracker.bag, tracker.pile], [{ roots: 0, bark: 0, logs: 0 }, { roots: 1, bark: 1, logs: 78 }]);
});

test("sees the next tree in the chat of the game", async () => {
  const image = toImage(await decode(fs.readFileSync(path.join(__dirname, "images", "chat-change.png"))));
  const reader = new GameChatReader(), tracker = new FenmoorTracker();

  reader.find(image);

  const messages = reader.read(image).messages.map(message => ({ ...message, isSure: true }));

  assert.equal(messages.length, 16);
  assert.deepEqual(messages.map(({ text }) => (findFenmoor(text) || {}).type).slice(-3), ["fireEnd", "talk", "tree"]);

  // Two seconds after the shout
  const time = new Date(2026, 11, 30, 0, 41, 58).getTime();

  tracker.observe(messages, 16, time);

  const { tree, next, left } = tracker.current(16, time);

  assert.deepEqual([tree, next, left], ["north", "east", 20 * 60000 - 2000]);
  assert.equal(tracker.place, "pile", "the player was carving there, and heard Dampknees of the south tree");
  assert.deepEqual(tracker.pile, { roots: 1, bark: 1, logs: 132 });
});

test("follows the carving in the chat of the game", async () => {
  const image = toImage(await decode(fs.readFileSync(path.join(__dirname, "images", "chat-totems.png"))));
  const reader = new GameChatReader(), tracker = new FenmoorTracker({ pile: { roots: 1, bark: 1, logs: 132 }, done: 19 });

  reader.find(image);

  const messages = reader.read(image).messages.map(message => ({ ...message, isSure: true }));
  const types = messages.map(({ text }) => (findFenmoor(text) || {}).type);

  assert.deepEqual(types, ["carve", "carve", "done", "carve", undefined, undefined, "carve", "done", "carve", "done", "carve", "carve", "out"]);

  tracker.totem = "elemental";
  assert.deepEqual(tracker.observe(messages, 16, now), ["out"]);
  assert.deepEqual([tracker.done, tracker.pile, tracker.isUnsure, tracker.place], [22, { roots: 1, bark: 1, logs: 0 }, false, "pile"]);
});

// A wrong letter now and then is fine, but no shout may be missed: they come only once in 20 minutes
for (const fontName of ["small", "middle", "big", "fromFile"]) {
  test("reads every shout: " + fontName + " font", () => {
    const texts = Object.entries(shouts).flatMap(([name, trees]) => Object.entries(trees).map(([tree, text]) => ({ tree, text: `${name}: ${text}.` })));

    for (const [look, time] of Object.keys(looks).flatMap(look => [[look, "12:10:15"], [look]])) {
      const lines = [{ text: "Some player: hello there", color: blue, time }];
      const show = () => game.screen = draw(lastLines(lines, 10), { font: fonts[fontName], width: 620, ...looks[look] });
      const reader = new GameChatReader();

      show();
      reader.find();
      reader.read();
      lines.push(...texts.map(({ text }) => ({ text, color: green, nameColor: yellow, time })));
      show();

      const { messages } = reader.read();

      assert.deepEqual(messages.map(({ text }) => (findFenmoor(text) || {}).tree), texts.map(({ tree }) => tree),
        look + "\n" + messages.map(({ text }) => text).join("\n"));
    }
  });
}
