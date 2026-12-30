// The rules of the activity, without a screen
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { source } = require("./lib/chat");

const { FenmoorTracker, findFenmoor, shouts, startDistance, totems } = new Function("A1lib",
  source("scripts/chatreader.js") + source("scripts/fenmoor.js") +
  "\nreturn { FenmoorTracker, findFenmoor, shouts, startDistance, totems };")(A1lib);

const minute = 60000, start = Date.UTC(2026, 11, 30, 12, 7, 0);
const stamp = time => `[${new Date(time).toISOString().slice(11, 19)}] `;
const say = (text, time, options) => ({ text: (time ? stamp(time) : "") + text, isSure: true, window: 0, ...options });

test("recognises every shout, and nothing else", () => {
  for (const [bogolin, texts] of Object.entries(shouts)) {
    for (const [tree, text] of Object.entries(texts)) {
      assert.equal(findFenmoor(`${bogolin}: ${text}.`).tree, tree);
      assert.equal(findFenmoor(`[12:00:00] ${bogolin}: ${text}.`).tree, tree);
      assert.equal(findFenmoor(`${bogolin.replace("l", "I")}: ${text.replace(/i/g, "l")}.`).tree, tree, "misread letters");
      assert.equal(findFenmoor(`${bogolin} ${text}.`).tree, tree, "without the colon");
      assert.equal(findFenmoor(`Some player: ${text}.`), null, "a player says the same");
      assert.equal(findFenmoor(`Some player: ${bogolin}: ${text}.`), null);
    }
  }

  // Everything else that these bogolins say
  for (const text of ["Fenmoor sees lazy bogolins.", "Good job! That bog-standard work.", "Stop that! We chop wood, not each other.",
    "I've seen better choppin from boglets.", "One more dropped log and I start naming names.", "Keep the good wood dry...ish."]) {
    assert.equal(findFenmoor("Dampknees: " + text).type, "talk", text);
  }

  assert.equal(findFenmoor("Moldfoot: Some Player has empowered the fires!").type, "fire");
  assert.equal(findFenmoor("Slugtoes: The fire dwindles!").type, "fireEnd");
  assert.equal(findFenmoor("You get some petrified roots.").wood, "roots");
  assert.equal(findFenmoor("You get some petrified bark.").wood, "bark");
  assert.equal(findFenmoor("You get some petrified logs.").wood, "logs");
  assert.equal(findFenmoor("You get some maple logs."), null);
  assert.equal(findFenmoor("Some player: You get some petrified logs."), null);
  assert.equal(findFenmoor("You swing your hatchet at the tree.").type, "swing");
  assert.deepEqual(findFenmoor("Petrified logs: l5O").contents, { logs: 150 }, "a 1 and a 0 that look like letters");
  assert.deepEqual(findFenmoor("Petrified logs: 999").contents, {}, "more than fits");

  for (const [text, count] of [["12", 12], ["l2", 12], ["1O4", 104], ["1,204", 1204]]) {
    assert.equal(findFenmoor(`You have completed: ${text} Bogolin totems.`).count, count);
  }
});

test("counts down and goes on to the next trees", () => {
  const tracker = new FenmoorTracker();

  assert.equal(tracker.current(16, start), null);
  tracker.observe([say("Dampknees: The tree is finished, head to the east.", start)], 16, start + 1500);

  const at = minutes => tracker.current(16, start + minutes * minute);

  assert.deepEqual([at(1).tree, at(1).next, at(1).left], ["east", "south", 19 * minute], "from the time in the chat, not of the read");
  assert.deepEqual([19.9, 20, 39.9, 40, 59.9, 60].map(minutes => at(minutes).tree), ["east", "south", "south", "north", "north", "east"]);
  assert.deepEqual(["east", "south", "north"].map(tree => tracker.waitFor(tree, 16, start + 25 * minute) / minute), [35, 0, 15]);
  assert.equal(at(13 * 60), null, "too long ago");
  assert.equal(tracker.current(17, start + minute), null, "other worlds have their own time");
});

test("a shout corrects the countdown and measures the time", () => {
  const tracker = new FenmoorTracker();
  const next = start + 20 * minute + 7000;

  tracker.observe([say("Moldfoot: Come here to the east tree.", start)], 16, start);
  tracker.observe([say("Moldfoot: The tree tires, go to the south tree.", next)], 16, next);
  tracker.observe([say("Slugtoes: The south tree has awoken.", next + 1000, { window: 1 })], 16, next + 1000);
  assert.equal(tracker.current(16, next + minute).left, 19 * minute);
  assert.deepEqual(tracker.measured, [20 * minute + 7000]);

  // Another tree than expected, for example after an update of the game
  tracker.observe([say("Moldfoot: Come here to the east tree.")], 16, next + 5 * minute);
  assert.equal(tracker.current(16, next + 6 * minute).tree, "east");
  assert.equal(tracker.measured.length, 1);
});

test("old messages only help when nothing is known", () => {
  const shout = time => say("Dampknees: The sap flows, come to the south tree.", time, { isSure: false });
  const tracker = new FenmoorTracker();

  tracker.observe([shout(start - 65 * minute), shout(start - 5 * minute)], 16, start);
  assert.deepEqual([tracker.current(16, start).tree, tracker.current(16, start).left], ["south", 15 * minute]);

  // In a time zone with other hours the minutes are the same
  const other = new FenmoorTracker();

  other.observe([shout(start - 5 * minute + 180 * minute)], 16, start);
  assert.equal(other.current(16, start).left, 15 * minute);

  tracker.setChange("north", 16, start);
  delete tracker.changes[16].isOld;
  tracker.observe([shout(start - 2 * minute)], 16, start + minute);
  assert.equal(tracker.current(16, start + minute).tree, "north");

  const untimed = new FenmoorTracker();

  untimed.observe([say("Dampknees: The sap flows, come to the south tree.", 0, { isSure: false })], 16, start);
  assert.equal(untimed.current(16, start), null, "no idea when it was");
});

test("empowered fires", () => {
  const tracker = new FenmoorTracker(), text = "Dampknees: Some Player has empowered the fires!";

  assert.deepEqual(tracker.observe([say(text, start)], 16, start), ["fire"]);
  assert.deepEqual(tracker.observe([say(text.replace("Dampknees", "Moldfoot"), start, { window: 1 })], 16, start + 1000), [], "the same knot");
  assert.equal(tracker.fireLeft(16, start), 5 * minute);
  assert.equal(tracker.fireLeft(17, start), 0);
  tracker.observe([say(text, start + minute)], 16, start + minute);
  assert.equal(tracker.fireLeft(16, start + minute), 9 * minute, "another knot adds five minutes");
  tracker.observe([say("Dampknees: The fire dwindles!", start + 2 * minute)], 16, start + 2 * minute);
  assert.equal(tracker.fireLeft(16, start + 2 * minute), 0);
});

test("counts wood from one chat window", () => {
  const tracker = new FenmoorTracker(), gain = (wood, options) => say(`You get some petrified ${wood}.`, start, options);

  tracker.observe([gain("roots"), gain("roots"), gain("logs"), gain("roots", { window: 1 }), gain("logs", { window: 1 })], 16, start);
  assert.deepEqual(tracker.bag, { roots: 2, bark: 0, logs: 1 });
  tracker.observe([gain("bark", { isSure: false })], 16, start);
  assert.equal(tracker.bag.bark, 0, "an old message");

  // When that window is closed, the other one takes over
  tracker.observe([gain("bark", { window: 1 })], 16, start + 2 * minute);
  assert.equal(tracker.bag.bark, 1);
  assert.equal(tracker.missesTimes, false);
  tracker.observe([say("You get some petrified bark.", 0, { window: 1 })], 16, start + 2 * minute);
  assert.equal(tracker.missesTimes, true);
});

const contents = (roots, bark, logs) => [say("The pile contains:", start), say("Petrified roots: " + roots, start),
  say("Petrified bark: " + bark, start), say("Petrified logs: " + logs, start)];
const deposit = (...amounts) => [say("You add material to the pile.", start), ...contents(...amounts)];

test("putting wood in the pile", () => {
  const tracker = new FenmoorTracker({ bag: { roots: 10, bark: 5, logs: 12 }, pile: { roots: 20, bark: 0, logs: 145 } });

  tracker.observe(deposit(30, 5, 150), 16, start);
  assert.deepEqual([tracker.bag, tracker.pile], [{ roots: 0, bark: 0, logs: 7 }, { roots: 30, bark: 5, logs: 150 }], "7 logs didn't fit");

  // The same messages in another window change nothing
  tracker.observe(deposit(30, 5, 150).map(message => ({ ...message, window: 1 })), 16, start + 500);
  assert.equal(tracker.bag.logs, 7);

  // All in one message, or with the messages divided over two reads
  const single = new FenmoorTracker({ bag: { roots: 3 } });

  single.observe([say("You add material to the pile. The pile contains: Petrified roots: 45 Petrified bark: 0 Petrified logs: 101", start)], 16, start);
  assert.deepEqual([single.bag.roots, single.pile], [0, { roots: 45, bark: 0, logs: 101 }]);

  const divided = new FenmoorTracker({ bag: { roots: 3, logs: 4 } }), messages = deposit(3, 0, 4);

  divided.observe(messages.slice(0, 3), 16, start);
  divided.observe(messages.slice(3), 16, start + 2000);
  assert.deepEqual([divided.bag, divided.pile], [{ roots: 0, bark: 0, logs: 0 }, { roots: 3, bark: 0, logs: 4 }]);
});

test("carving makes the numbers unsure until the pile is read", () => {
  const carve = say("You begin to add more details to the totem.", start);
  const tracker = new FenmoorTracker({ bag: { logs: 10 }, pile: { logs: 60 } });

  tracker.observe([carve], 16, start);
  assert.equal(tracker.isUnsure, true);
  tracker.observe(contents(0, 0, 18), 16, start + 60000);
  assert.deepEqual([tracker.isUnsure, tracker.bag.logs, tracker.pile.logs], [false, 0, 18]);

  // Only wood from the backpack was used, and the game doesn't say how much
  const onlyBag = new FenmoorTracker({ bag: { logs: 10 }, pile: { logs: 60 } });

  onlyBag.observe([carve, ...contents(0, 0, 60)], 16, start);
  assert.equal(onlyBag.isUnsure, true);
  onlyBag.observe(deposit(0, 0, 63), 16, start + 60000);
  assert.deepEqual([onlyBag.isUnsure, onlyBag.bag.logs, onlyBag.pile.logs], [false, 0, 63]);

  onlyBag.observe([say("You have completed: 12 Bogolin totems.", start)], 16, start);
  assert.deepEqual([onlyBag.done, onlyBag.isUnsure], [12, true]);
});

test("what is still needed", () => {
  const plan = (totem, amount, bag, pile) => new FenmoorTracker({ bag, pile }).plan(totem, amount);

  assert.deepEqual(plan("toad", 1).missing, { roots: 56, bark: 37, logs: 27 });
  assert.deepEqual(plan("mollusc", 2).missing, { bark: 110, logs: 80 });
  assert.deepEqual(plan("elemental", 1, { logs: 4 }, { logs: 20 }).missing, { logs: 30 });
  assert.deepEqual(plan("toad", 1, { roots: 28 }).missing, { roots: 28, bark: 19, logs: 14 }, "half is done, rounded up");
  assert.equal(plan("elemental", 1, { roots: 150, bark: 150, logs: 53 }).isEnough, false, "other wood doesn't count");
  assert.equal(plan("elemental", 1, { logs: 54 }).isEnough, true);

  // Exactly enough in every number of totems, without errors of rounding
  for (const totem in totems) {
    for (const wood in totems[totem].needs) {
      for (let amount = 1; amount <= 50; amount++) {
        const all = totems[totem].needs[wood] * amount, enough = plan(totem, amount, { [wood]: all });
        const less = plan(totem, amount, { [wood]: all - 1 });

        assert.ok(enough.isEnough && enough.missing[wood] == 0 && !less.isEnough && less.missing[wood] == 1, `${amount} ${totem} ${wood}`);
      }
    }
  }
});

test("knows at which tree the player is", () => {
  const tracker = new FenmoorTracker(), gain = say("You get some petrified logs.");
  const at = (text, time, world = 16) => tracker.observe([say(text)], world, time);

  at("Slugtoes: Less staring, more chopping.", start);
  assert.equal(tracker.place, "north", "the only bogolin that is heard");
  at("Moldfoot: Keep the good wood dry...ish.", start + 1000);
  assert.equal(tracker.place, "north", "more of them, so it says nothing");
  tracker.observe([gain], 16, start + 2000);
  assert.equal(tracker.place, "north", "the active tree isn't known yet");

  tracker.setChange("east", 16, start + 10000);
  tracker.observe([gain], 16, start + 12000);
  assert.equal(tracker.place, "north", "chopped just before the change");
  tracker.observe([gain], 16, start + 30000);
  assert.equal(tracker.place, "east");
  at("Dampknees: Fenmoor sees lazy bogolins.", start + 31000);
  assert.equal(tracker.place, "east", "the wood is more certain");
  assert.deepEqual(tracker.gaps(), [10000, 18000]);
});

test("notices when the player stands still", () => {
  const tracker = new FenmoorTracker();

  assert.equal(tracker.idleTime(start), 0, "not started yet");
  tracker.observe([say("You get some petrified logs.")], 16, start);
  assert.equal(tracker.idleTime(start + 40000), 40000);
  assert.equal(tracker.idleTime(start + 40000, 5000), 5000, "clicked in the game");
  tracker.observe([say("Dampknees: The fire dwindles!")], 16, start + 40000);
  assert.equal(tracker.idleTime(start + 41000), 41000, "someone else says something");
  tracker.observe([say("You swing your hatchet at the tree.")], 16, start + 45000);
  assert.equal(tracker.idleTime(start + 46000), 1000, "a cut without wood");
  tracker.observe([say("You add material to the pile.")], 16, start + 50000);
  assert.equal(tracker.idleTime(start + 240000), 0, "can be carving, the game doesn't say so");
  tracker.observe([say("You swing your hatchet at the tree.")], 16, start + 55000);
  assert.equal(tracker.idleTime(start + 56000), 1000, "went back to chop");
  tracker.observe([say("You begin to add more details to the totem.")], 16, start + 60000);
  assert.equal(tracker.idleTime(start + 200000), 0, "carving takes long");
  tracker.observe([say("You have completed: 3 Bogolin totems.")], 16, start + 200000);
  assert.equal(tracker.idleTime(start + 230000), 30000);
  tracker.observe([say("You get some petrified logs.")], 16, start + 230000);
  tracker.observe([say("Your backpack is too full to hold anything more.")], 16, start + 231000);
  assert.equal(tracker.idleTime(start + 300000), 0, "has its own alert");
  tracker.observe([say("You swing your hatchet at the tree.")], 16, start + 20 * minute);
  assert.equal(tracker.isBusy, false, "chops somewhere else");
  assert.deepEqual([tracker.recent.length, tracker.bag.logs], [0, 2], "a swing isn't wood");
});

// Chops this many logs, with the time between them in seconds
const chop = (tracker, times, wood = "logs", now = start) => {
  tracker.observe([say(`You get some petrified ${wood}.`)], 16, now);

  for (const time of times) {
    now += time * 1000;
    tracker.observe([say(`You get some petrified ${wood}.`)], 16, now);
  }

  return now;
};

test("how long it takes to chop the rest", () => {
  const tracker = new FenmoorTracker();

  chop(tracker, Array(9).fill(10));
  assert.equal(tracker.timeNeeded("elemental", 1), null, "not enough to know");

  let now = chop(new FenmoorTracker(), []);
  const steady = new FenmoorTracker();

  now = chop(steady, Array(13).fill(10));
  assert.equal(Math.round(steady.timeNeeded("elemental", 1)), 40 * 10000, "14 of the 54 logs, 10 seconds each");
  assert.equal(Math.round(steady.timeNeeded("toad", 1)), 13 * 10000, "a toad totem takes 27 logs");
  assert.equal(steady.timeNeeded("mollusc", 0), 0);

  // A break, or putting wood in the pile, isn't chopping time
  now = chop(steady, [10], "logs", now + 10 * minute);
  steady.observe([say("You add material to the pile.")], 16, now + 5000);
  chop(steady, [10], "logs", now + 60000);
  assert.ok(steady.recent.every(({ time }) => time == 10000));

  // Two pieces that are read at once
  const double = new FenmoorTracker(), log = say("You get some petrified logs.");

  for (let i = 0; i < 12; i++) {
    double.observe([log, log], 16, start + i * 10000);
  }
  assert.ok(Math.abs(double.timeNeeded("elemental", 1) - 30 * 5000) < 10000, "twice as fast");

  // Only wood that this totem can use helps
  const roots = new FenmoorTracker();

  chop(roots, Array(20).fill(10), "roots");
  assert.equal(roots.timeNeeded("elemental", 1), null);

  const restarted = new FenmoorTracker(JSON.parse(JSON.stringify({ recent: steady.recent, bag: steady.bag })));

  assert.equal(restarted.timeNeeded("elemental", 1), steady.timeNeeded("elemental", 1));
});

test("learns when the player stands still", () => {
  const idle = times => {
    const tracker = new FenmoorTracker();

    chop(tracker, times);
    return tracker.usualIdleTime();
  };

  assert.equal(idle([]), 30000);
  assert.equal(idle(Array(19).fill(3)), 30000, "too few to know");
  assert.equal(idle(Array(40).fill(3)), 15000, "not too short");
  assert.equal(idle(Array(40).fill(12)), 24000);
  assert.equal(idle(Array(40).fill(12).concat(110)), 24000, "stood still once");
  assert.equal(idle(Array(40).fill(100)), 90000, "not too long");

  // Cuts that give wood by chance, of someone who never stands still. The seed makes it the same every time
  let seed = 7, alerts = 0;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const times = Array.from({ length: 3000 }, () => 2 + -Math.log(random()) * 8);
  const tracker = new FenmoorTracker();
  let now = chop(tracker, times.slice(0, 200));

  for (const time of times.slice(200)) {
    alerts += time * 1000 > tracker.usualIdleTime();
    now = chop(tracker, [], "logs", now + time * 1000);
  }

  assert.ok(alerts < 28, alerts + " times for nothing in 2800 pieces of wood");
});

test("the progress to all furniture plans", () => {
  const tracker = new FenmoorTracker({ done: 98 }), done = count => say(`You have completed: ${count} Bogolin totems.`);

  assert.deepEqual(tracker.observe([done(99)], 16, start), []);
  assert.deepEqual(tracker.observe([done(100)], 16, start), ["plans"]);
  assert.deepEqual(tracker.observe([done(101)], 16, start), []);
  assert.equal(tracker.done, 101);
  assert.deepEqual(new FenmoorTracker().observe([done(140)], 16, start), [], "had them long before the app");
});

test("a bogolin is more exact than a click", () => {
  const tracker = new FenmoorTracker(), south = time => say("Dampknees: The sap flows, come to the south tree.", time);

  tracker.setChange("south", 16, start - 40000);
  tracker.observe([south(start)], 16, start);
  assert.equal(tracker.changes[16].start, start, "clicked too early");
  tracker.setChange("south", 16, start + 30000);
  assert.equal(tracker.changes[16].start, start, "a click after it changes nothing");

  // Only changes that were heard count for the report
  assert.deepEqual([tracker.measured, tracker.heardChanges.length], [[], 1]);
  tracker.setChange("north", 16, start + 18 * minute);
  tracker.observe([say("Dampknees: The tree is finished, head to the east.", start + 40 * minute)], 16, start + 40 * minute);
  assert.deepEqual(tracker.measured, []);
  tracker.observe([south(start + 60 * minute)], 16, start + 60 * minute);
  assert.deepEqual(tracker.measured, [20 * minute]);
});

test("the same fire in two windows, with a letter read wrong", () => {
  const tracker = new FenmoorTracker();
  const fire = (name, window) => say(`Moldfoot: ${name} has empowered the fires!`, start, { window });

  tracker.observe([fire("Some Player"), fire("Some PIoyer", 1)], 16, start);
  assert.equal(tracker.fireLeft(16, start), 5 * minute);
  tracker.observe([fire("Another")], 16, start + 1000);
  assert.equal(tracker.fireLeft(16, start), 10 * minute, "someone else at the same time");
});

test("other fires, a clock that goes back and a chat that was covered", () => {
  const tracker = new FenmoorTracker(), burn = say("You add a log to the fire."), log = say("You get some petrified logs.");

  tracker.observe([burn], 16, start);
  assert.deepEqual([tracker.isUnsure, tracker.isBusy, tracker.bag.logs], [false, false, 0], "a normal log");
  tracker.observe([log, log, burn], 16, start);
  assert.equal(tracker.bag.logs, 1);
  tracker.observe([log], 16, start - 9000);
  assert.ok(tracker.recent.every(({ time }) => time >= 0));

  tracker.pause();
  assert.equal(tracker.idleTime(start + 5 * minute), 0);
  const pieces = tracker.recent.length;

  tracker.observe([log], 16, start + 60000);
  assert.equal(tracker.recent.length, pieces, "that time wasn't all chopping");
});

test("notices carving without a message", () => {
  const tracker = new FenmoorTracker({ bag: { logs: 26 }, pile: { logs: 106 } });

  tracker.observe(deposit(1, 1, 132), 16, start);
  assert.equal(tracker.noticeCarving(start + 60000), false, "can be on the way to the tree");
  assert.equal(tracker.noticeCarving(start + 100000), true);
  assert.deepEqual([tracker.isUnsure, tracker.idleTime(start + 100000)], [true, 0]);
  assert.equal(tracker.noticeCarving(start + 101000), false, "once");

  // The next time at the pile everything is right again
  tracker.observe([say("You get some petrified logs.")], 16, start + 300000);
  tracker.observe(deposit(1, 1, 79), 16, start + 310000);
  assert.deepEqual([tracker.isUnsure, tracker.pile.logs, tracker.bag.logs], [false, 79, 0]);

  // Back to the tree, so not carving
  tracker.observe([say("You swing your hatchet at the tree.")], 16, start + 330000);
  assert.equal(tracker.noticeCarving(start + 500000), false);
  assert.equal(tracker.isUnsure, false);
});

test("carving from the start to the last piece of wood", () => {
  const tracker = new FenmoorTracker({ pile: { roots: 40, bark: 9, logs: 60 } });
  const at = (text, seconds) => tracker.observe([say(text)], 16, start + seconds * 1000);

  at("You begin to add more details to the totem.", 0);
  assert.equal(tracker.idleTime(start + 170000), 0, "takes long");
  assert.equal(tracker.idleTime(start + 190000), 190000, "but not this long");
  at("You have completed: 1 Bogolin totem.", 100);
  assert.equal(tracker.done, 1);
  assert.equal(tracker.idleTime(start + 120000), 20000, "waits for the next one");
  at("You begin to add more details to the totem.", 125);
  assert.equal(tracker.idleTime(start + 150000), 0);

  tracker.totem = "mollusc";
  assert.deepEqual(at("You have run out of suitable petrified material.", 150), ["out"]);
  assert.deepEqual([tracker.pile, tracker.isUnsure], [{ roots: 40, bark: 0, logs: 0 }, false]);
  assert.equal(tracker.idleTime(start + 300000), 0, "has its own alert");

  // Dampknees is heard at the pile as well
  at("Dampknees: Fenmoor sees lazy bogolins.", 600);
  assert.equal(tracker.place, "pile");
  at("You get some petrified logs.", 700);
  at("Dampknees: Fenmoor sees lazy bogolins.", 710);
  assert.equal(tracker.place, "south");
  assert.equal(findFenmoor("You have completed: 12 laps of the course."), null, "another activity");
});

test("a full backpack only counts while chopping", () => {
  const tracker = new FenmoorTracker(), full = say("Your backpack is too full to hold anything more.", start);

  assert.deepEqual(tracker.observe([full], 16, start), []);
  assert.deepEqual(tracker.observe([say("You get some petrified logs.", start), full], 16, start), ["full"]);
  assert.deepEqual(tracker.observe([{ ...full, window: 1 }], 16, start + 1000), []);
});
