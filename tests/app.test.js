// The app itself, in a real browser with a fake Alt1
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("fs"), path = require("path");
const { testApp } = require("./lib/browser");
const { draw, lastLines, source } = require("./lib/chat");

const green = [75, 148, 15], yellow = [255, 255, 0];
const time = (ago = 0) => new Date(Date.now() - ago * 60000).toTimeString().slice(0, 8);
const hello = { text: "Some player: hello there", time: time(2) };
const line = (text, ago, color) => ({ text, color, nameColor: color && yellow, time: time(ago) });
const chat = (...lines) => draw(lastLines([hello, ...lines], 10), { width: 560 }).toData();
const config = JSON.parse(source("appconfig.json"));
const watching = 'document.getElementById("status").textContent == "Watching the chat"';
const size = "[document.documentElement.scrollWidth, document.documentElement.scrollHeight]";

// Saves a picture of the page when SCREENSHOTS is set to a folder
async function picture({ send }, name) {
  if (process.env.SCREENSHOTS) {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(process.env.SCREENSHOTS, name + ".png"), Buffer.from(data, "base64"));
  }
}

const helpers = ({ run }) => ({
  text: id => run(`document.getElementById("${id}").textContent`),
  value: id => run(`document.getElementById("${id}").value`),
  messages: () => run("__overlays.filter(o => o[0] == 'havenhytheHelper').map(o => o[1])"),
  // Does what a player does: choose or type something
  fill: (id, value, event = "input") => run(`{
    const input = document.getElementById("${id}");

    input.focus();
    input.value = "${value}";
    input.dispatchEvent(new Event("${event}"));
    input.blur();
    input.dispatchEvent(new Event("blur"));
  } 0`)
});

test("in Alt1", () => testApp({}, async browser => {
  const { errors, open, resize, run, show, waitFor } = browser, { fill, messages, text, value } = helpers(browser);

  await resize(config.defaultWidth, config.defaultHeight);
  await open("index.html");
  assert.ok(await waitFor('document.getElementById("status").textContent.includes("No chat window")'));
  await show(chat());
  assert.ok(await waitFor(watching), await text("status"));
  assert.equal(await text("treeName"), "Fenmoor trees");
  await picture(browser, "start");

  const lines = [line("Dampknees: The tree is finished, head to the east.", 0, green)];

  await show(chat(...lines));
  assert.ok(await waitFor('document.getElementById("tree").classList.contains("active")'), await text("lines"));
  assert.equal(await text("treeName"), "East tree");
  assert.match(await text("treeTime"), /^(20:00|19:\d\d)$/);
  assert.deepEqual(await messages(), ["Go to the east tree"]);
  assert.match(await run("__title"), /^East tree 20m, then south$/);

  lines.push(line("You get some petrified logs."), line("You get some petrified logs."), line("You get some petrified roots."),
    line("Dampknees: Some Player has empowered the fires!", 0, green));
  await show(chat(...lines));
  assert.ok(await waitFor('document.getElementById("logsBag").value == 2 && document.getElementById("rootsBag").value == 1'), await text("lines"));
  assert.match(await text("fireTime"), /^(5:00|4:\d\d)$/);
  assert.equal((await messages()).at(-1), "The fires are empowered for 5 minutes");

  await fill("totem", "elemental", "change");
  assert.equal(await text("woodState"), "Still needed: 52 logs.");
  assert.equal(await text("rootsNeed"), "-");

  lines.push(line("You add material to the pile."), line("The pile contains:"), line("Petrified roots: 1"), line("Petrified bark: 0"),
    line("Petrified logs: 54"));
  await show(chat(...lines));
  assert.ok(await waitFor('document.getElementById("logsPile").value == 54'), await text("lines"));
  assert.equal(await value("logsBag"), "0");
  assert.equal(await text("woodState"), "Enough for 1 elemental totem.");
  assert.equal((await messages()).at(-1), "Enough wood for 1 elemental totem");
  assert.deepEqual(await run(size), [config.defaultWidth, config.defaultHeight], "fits in the default window");
  await picture(browser, "active");

  // Everything is still there after a restart, without alerting again
  await open("index.html");
  assert.equal(await text("treeName"), "East tree");
  assert.equal(await value("logsPile"), "54");
  assert.equal(await value("totem"), "elemental");
  await show(chat(...lines));
  assert.ok(await waitFor(watching));
  assert.ok(await waitFor('document.getElementById("lines").children.length > 5'));
  assert.deepEqual([await value("logsBag"), await value("rootsBag")], ["0", "0"], "old messages are not counted again");
  assert.deepEqual(await messages(), []);

  // Another world has other trees
  await run("alt1.currentWorld = 2");
  assert.ok(await waitFor('!document.getElementById("tree").classList.contains("active")'));
  await run("alt1.currentWorld = -1");
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.equal(await run('document.getElementById("tree").classList.contains("active")'), false, "the lobby isn't a world");
  await run("alt1.currentWorld = 1");
  assert.ok(await waitFor('document.getElementById("tree").classList.contains("active")'));

  await run('document.getElementById("settingsButton").click()');
  await resize(config.defaultWidth, 700);
  await picture(browser, "settings");
  await resize(config.minWidth, 700);
  assert.ok(await run("document.documentElement.scrollWidth <= innerWidth"), "fits in the smallest width");
  await picture(browser, "small");
  assert.deepEqual(errors, []);
}));

test("without the chat", () => testApp({ withAlt1: false }, async browser => {
  const { errors, open, run } = browser, { fill, text, value } = helpers(browser);

  await open("index.html");
  assert.match(await run('document.getElementById("install").href'), /^alt1:\/\/addapp\/http:.*appconfig.json$/);
  await run(`document.querySelector('[data-tree="north"]').click()`);
  assert.equal(await text("treeName"), "North tree");
  assert.deepEqual(await run('Array.from(document.querySelectorAll("#treeButtons span"), span => span.textContent)'),
    ["in 20 min", "in 40 min", "active"]);
  assert.equal(await run('document.querySelector("#treeButtons button").disabled'), true, "no accidental click");
  await run('document.getElementById("resetButton").click()');
  assert.equal(await text("treeName"), "Fenmoor trees");

  await fill("amount", 3);
  await fill("rootsPile", 150);
  assert.equal(await text("woodState"), "Still needed: 18 roots, or 12 bark, or 9 logs.");
  assert.equal(await text("woodHint"), "The pile is full of roots.");
  await fill("rootsPile", 9999);
  assert.equal(await value("rootsPile"), "150");
  await fill("logsBag", "abc");
  assert.equal(await value("logsBag"), "0");
  await fill("amount", -4);
  assert.equal(await value("amount"), "1");
  await open("index.html");
  assert.equal(await value("rootsPile"), "150", "remembered");
  await picture(browser, "browser");
  assert.deepEqual(errors, []);
}));

test("alerts before the change, once and only for who is there", () => testApp({}, async browser => {
  const { errors, open, run, show, waitFor } = browser, { messages } = helpers(browser);

  await open("index.html");
  await show(chat());
  assert.ok(await waitFor(watching));

  // 25 seconds before the tree changes
  await run("tracker.changes = { 1: { tree: 'south', start: Date.now() - treeTime + 25000 } }; 0");
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.deepEqual(await messages(), [], "was not in Fenmoor");
  await run("tracker.lastSeen = Date.now(); 0");
  assert.ok(await waitFor("__overlays.length"));
  assert.match((await messages())[0], /^North tree in 2\d seconds$/);

  // The change itself doesn't alert again, whether the shout is a bit early or late
  await run("tracker.changes = { 1: { tree: 'north', start: Date.now() } }; 0");
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.equal((await messages()).length, 1);

  await run("settings.treeAlert = -1; alertedFor = 0; 0");
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.equal((await messages()).length, 1, "turned off");
  assert.deepEqual(errors, []);
}));

test("alerts once when the player stands still", () => testApp({}, async browser => {
  const { errors, open, run, show, waitFor } = browser, { messages, text } = helpers(browser);
  const wait = () => new Promise(resolve => setTimeout(resolve, 2500));

  await open("index.html");
  await run("settings.idleAlert = 4; tracker.changes = { 1: { tree: 'south', start: Date.now() - 60000 } }; 0");
  await show(chat());
  assert.ok(await waitFor(watching));

  // Alt1 counts the time since the last click
  await run("alt1.rsLastActive = 60000");
  await show(chat(line("You get some petrified logs.")));
  assert.ok(await waitFor("tracker.place == 'south'"));
  assert.ok(await waitFor("__overlays.length"));
  assert.deepEqual(await messages(), ["You are standing still at the south tree"]);
  assert.equal(await text("placeText"), "You are at the south tree");
  assert.match(await text("placeTime"), /^idle 0:\d\d$/);
  await picture(browser, "idle");
  await wait();
  assert.equal((await messages()).length, 1, "only once");

  // A click isn't enough for a new alert, the player can be doing something else
  await run("alt1.rsLastActive = 100; tracker.changes = { 1: { tree: 'north', start: Date.now() - 1000 } }; alertedFor = Date.now(); 0");
  await wait();
  assert.equal(await text("placeTime"), "");
  await run("alt1.rsLastActive = 60000");
  await wait();
  assert.equal((await messages()).length, 1);

  // But a new piece of wood is
  await run("tracker.lastAction = Date.now() - 1000; 0");
  assert.ok(await waitFor("__overlays.filter(o => o[1].startsWith('You are')).length == 2"));
  assert.equal((await messages()).at(-1), "You are standing still at the south tree, go to the north tree");

  await run("alertedIdle = 0; settings.idleAlert = 0; 0");
  await wait();
  assert.equal((await messages()).length, 2, "turned off");
  assert.deepEqual(errors, []);
}));

test("no alert while carving", () => testApp({}, async browser => {
  const { errors, open, run, show, waitFor } = browser, { messages, text } = helpers(browser);

  await open("index.html");
  await run("settings.idleAlert = 3; settings.enough = false; alt1.rsLastActive = 60000; 0");
  await show(chat());
  assert.ok(await waitFor(watching));

  const lines = [line("You add material to the pile."), line("The pile contains:"), line("Petrified roots: 1"), line("Petrified bark: 1"),
    line("Petrified logs: 132")];

  await show(chat(...lines));
  assert.ok(await waitFor("tracker.pile.logs == 132"));
  await new Promise(resolve => setTimeout(resolve, 5000));
  assert.deepEqual(await messages(), []);
  assert.equal(await text("woodHint"), "");

  await run("tracker.lastAction -= 90000; 0");
  assert.ok(await waitFor("tracker.isUnsure"));
  assert.match(await text("woodHint"), /^Did you carve\?/);
  assert.equal(await text("placeText"), "You are at the pile");
  assert.deepEqual(await messages(), []);

  await run("tracker.setChange('east', 1, Date.now() - 60000); 0");
  await show(chat(...lines, line("You have run out of suitable petrified material.")));
  assert.ok(await waitFor("__overlays.length"));
  assert.deepEqual(await messages(), ["No wood left for your totem, go to the east tree"]);
  assert.equal(await text("woodHint"), "");
  assert.deepEqual(errors, []);
}));

test("two alerts at the same time are both readable", () => testApp({}, async ({ errors, open, run }) => {
  await open("index.html");
  await run("window.__places = []; alt1.overLayTextEx = (text, color, size, x, y) => __places.push(y); alertPlayer('One'); alertPlayer('Two'); 0");

  const [one, two] = await run("__places");

  assert.ok(two - one >= 30, `${one} and ${two}`);
  await run("messageEnds.fill(0); alertPlayer('Three'); 0");
  assert.equal((await run("__places"))[2], one, "the first place is free again");
  assert.deepEqual(errors, []);
}));

test("fires, totems and time to chop", () => testApp({}, async browser => {
  const { errors, open, run, show, waitFor } = browser, { fill, messages, text, value } = helpers(browser);

  await open("index.html");
  await show(chat());
  assert.ok(await waitFor(watching));
  assert.equal(await text("automaticIdle"), "Automatic (30 s)");
  assert.equal(await value("idleAlertSetting"), "-1");
  assert.equal(await text("doneText"), "of 100, 100 to go");

  // The fires end soon, but not for someone who isn't there
  await run("tracker.fires[1] = Date.now() + 33000; tracker.lastSeen = Date.now(); 0");
  assert.ok(await waitFor("__overlays.length"));
  assert.match((await messages())[0], /^The empowered fires end in (30|29|28) seconds$/);
  await new Promise(resolve => setTimeout(resolve, 2500));
  assert.equal((await messages()).length, 1, "only once");
  await run("tracker.fires[1] = Date.now() + 25000; tracker.lastSeen = 0; 0");
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal((await messages()).length, 1);

  await fill("done", 99);
  assert.equal(await text("doneText"), "of 100, 1 to go");
  await show(chat(line("You have completed: 100 Bogolin totems.")));
  assert.ok(await waitFor("document.getElementById('done').value == 100"));
  assert.equal(await text("doneText"), "you can buy all plans");
  assert.equal((await messages()).at(-1), "100 totems made, you can buy all furniture plans now");

  await fill("totem", "elemental", "change");
  await run("tracker.recent = Array(20).fill({ wood: 'logs', time: 12000 }); showWood(); save(); 0");
  assert.equal(await text("woodState"), "Still needed: 54 logs. About 11 min of chopping.");
  await fill("amount", 10);
  assert.equal(await text("woodState"), "Still needed: 540 logs. About 1 h 48 min of chopping.");
  await picture(browser, "progress");
  assert.ok((await run("getReport()")).includes("Standing still: after 24 s, automatic"));

  await open("index.html");
  assert.equal(await value("done"), "100", "remembered");
  assert.equal(await text("woodState"), "Still needed: 540 logs. About 1 h 48 min of chopping.");
  assert.deepEqual(errors, []);
}));

test("keeps watching while minimized", () => testApp({}, async ({ errors, open, run, send, show, waitFor }) => {
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.setInterval = () => 0;" });
  await open("index.html");
  await show(chat());
  assert.ok(await waitFor(watching));
  await show(chat(line("Slugtoes: Quickly, come to the north tree.", 0, green)));
  assert.ok(await waitFor("__overlays.some(o => o[1] == 'Go to the north tree')"));
  assert.deepEqual(errors, []);
}));

test("a new version", () => testApp({}, async ({ errors, open, run, waitFor }) => {
  const isShown = () => run('!document.getElementById("newVersion").classList.contains("d-none")');
  const check = version => run(`__version = ${JSON.stringify(version)}; nextVersionCheck = 0; checkVersion(Date.now())`);

  await open("index.html");

  for (const version of [await run("appVersion"), "0.0.9", null, "<b>9</b>"]) {
    await check(version);
    assert.equal(await isShown(), false, String(version));
  }

  await check("99.0.0");
  assert.equal(await isShown(), true);
  await run('window.__isOld = true; document.getElementById("updateButton").click()');
  assert.ok(await waitFor('!window.__isOld && document.readyState == "complete"'), "loaded again");
  assert.deepEqual(errors, []);
}));

test("the information window", () => testApp({}, async browser => {
  const { errors, open, resize, run, show, waitFor } = browser;

  await open("index.html");
  await show(chat(line("Moldfoot: The north tree is active.", 3, green)));
  assert.ok(await waitFor(watching));

  const report = await run("getReport()"), version = await run("appVersion");

  assert.equal(version, source("CHANGELOG.md").match(/^## (\d+\.\d+\.\d+) /m)[1], "the newest version is in CHANGELOG.md");
  assert.equal(report[0], "Havenhythe Helper " + version);
  assert.ok(report.some(line => /^Last change: north on world 1 at \d\d:\d\d:\d\d UTC$/.test(line)), report.join("\n"));
  assert.ok(!report.join().includes("hello there"), "no text from the chat");

  await resize(420, 640);
  await open("info.html");
  await run('document.getElementById("reportButton").click()');
  assert.match(await run('document.getElementById("report").textContent'), /^Open this window with the i/);
  assert.equal(await run('document.getElementById("version").textContent'), version);
  assert.ok(await run("document.documentElement.scrollWidth <= innerWidth"));
  await picture(browser, "info");
  assert.deepEqual(errors, []);
}));
