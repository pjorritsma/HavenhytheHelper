// Shows the trees and the wood, and alerts when something changes

const storageKey = "havenhytheHelper";

const element = id => document.getElementById(id);
const hasAlt1 = Boolean(window.alt1);

const saved = (() => {
  try {
    return JSON.parse(localStorage[storageKey]) || {};
  }
  catch (e) {
    return {};
  }
})();

const settings = Object.assign({ treeAlert: 30, idleAlert: -1, fire: true, full: true, enough: true, message: true, volume: 2, totem: "toad", amount: 1 },
  saved.settings);
const tracker = new FenmoorTracker(saved.tracker);
const chatReader = new GameChatReader();

let world = saved.world || 0;
let lastRead = 0; // When the chat was last readable
let unreadable = 0;
let updates = 0;
let shownTitle = null;
let alertedFor = 0; // The change that was last alerted
let wasEnough = true;
let alertedIdle = 0; // What the player did last before the alert for standing still
let knowsClicks = false;
let alertedFire = 0; // The end of the fires that was last alerted

function save() {
  const { changes, measured, heardChanges, bag, pile, isUnsure, done, fires, recent } = tracker;

  localStorage[storageKey] = JSON.stringify({
    settings, world, tracker: { changes, measured, heardChanges, bag, pile, isUnsure, done, fires, recent }
  });
}

function setText(id, text) {
  if (element(id).textContent != text) {
    element(id).textContent = text;
  }
}

function setStatus(text, state = "bad") {
  setText("status", text);
  element("statusDot").className = "dot " + state;
}

const clockTime = time => new Date(time).toTimeString().slice(0, 5);
const capital = text => text[0].toUpperCase() + text.slice(1);

function formatLeft(time) {
  const seconds = Math.ceil(time / 1000);

  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function formatAgo(time) {
  const minutes = Math.floor(time / minute);

  return minutes < 1 ? "just now" : minutes < 60 ? minutes + " min ago" : Math.floor(minutes / 60) + " h ago";
}

function showTrees(now) {
  const current = tracker.current(world, now), fire = tracker.fireLeft(world, now);

  element("tree").classList.toggle("active", current !== null);
  element("resetButton").classList.toggle("d-none", current === null);
  element("fire").classList.toggle("d-none", !fire);
  setText("fireTime", formatLeft(fire));
  setText("treeName", current ? capital(current.tree) + " tree" : "Fenmoor trees");
  setText("treeTime", current ? formatLeft(current.left) : "");
  element("treeBar").style.width = current ? current.left / treeTime * 100 + "%" : "0";
  setText("treeState", current
    ? `Then ${current.next} at ${clockTime(current.end)}.${world ? ` World ${world}, set ` : " Set "}${formatAgo(now - current.heard)}.`
    : "Stand near a tree and wait for a bogolin to shout. Or click a tree at the moment that it starts:");

  document.querySelectorAll("#treeButtons button").forEach(button => {
    const wait = current ? tracker.waitFor(button.dataset.tree, world, now) : null;
    const text = !current ? "starts now" : wait ? "in " + Math.ceil(wait / minute) + " min" : "active";

    button.disabled = current !== null;
    button.classList.toggle("now", wait === 0);

    if (button.lastElementChild.textContent != text) {
      button.lastElementChild.textContent = text;
    }
  });

  showPlace(now, current);

  // Nobody wants this in the title bar when doing something else
  setTitle(current && isHere(now) ? `${capital(current.tree)} tree ${Math.ceil(current.left / minute)}m, then ${current.next}` : "");
}

// Time since the last click in the game. Alt1 can always give 0, then only the chat counts
function sinceClick() {
  const time = hasAlt1 ? alt1.rsLastActive : 0;

  knowsClicks = knowsClicks || time > 3000;

  return knowsClicks && time >= 0 ? time : Infinity;
}

// After how long the player stands still, automatic with -1 or turned off with 0
const idleLimit = () => settings.idleAlert < 0 ? tracker.usualIdleTime() : settings.idleAlert * 1000 || Infinity;

const placeName = () => tracker.place == "pile" ? "the pile" : `the ${tracker.place} tree`;

// The active tree, if the player is at another one. Someone at the pile can still have enough to do there
const otherTree = current => current && trees.includes(tracker.place) && current.tree != tracker.place ? current.tree : null;

function showPlace(now, current) {
  const { place } = tracker, idle = tracker.idleTime(now, sinceClick()), isStill = idle >= idleLimit();

  setText("automaticIdle", `Automatic (${Math.round(tracker.usualIdleTime() / 1000)} s)`);

  element("place").classList.toggle("d-none", !isHere(now) || !(place || isStill));
  element("place").classList.toggle("idle", isStill);
  setText("placeText", (place ? "You are at " + placeName() : "You are in Fenmoor") + (otherTree(current) ? ", go " + otherTree(current) : ""));
  setText("placeTime", isStill ? "idle " + formatLeft(idle) : "");
}

// One alert each time that the player stops. A click alone doesn't start it again, else someone who went away to do something else
// gets it over and over
function alertIdle(now) {
  const idle = tracker.idleTime(now, sinceClick()), { place } = tracker, current = tracker.current(world, now);

  if (idle >= idleLimit() && alertedIdle != tracker.lastAction && isHere(now) && now - lastRead < 10000) {
    alertedIdle = tracker.lastAction;
    alertPlayer("You are standing still" + (place ? " at " + placeName() : "") +
      (otherTree(current) ? `, go to the ${otherTree(current)} tree` : ""));
  }
}

// Someone who left should not get an alert for each tree
const isHere = now => now - tracker.lastSeen < treeTime + 5 * minute;

// The empowered fires are for everyone, so someone has to add a knot in time
function alertFire(now) {
  const end = tracker.fires[world], left = tracker.fireLeft(world, now);

  if (left > 0 && left <= 30000 && alertedFire != end) {
    alertedFire = end;

    if (settings.fire && isHere(now)) {
      alertPlayer(`The empowered fires end in ${Math.ceil(left / 1000)} seconds`);
    }
  }
}

function showTotems() {
  const { done } = tracker;

  if (element("done") !== document.activeElement && element("done").value !== String(done)) {
    element("done").value = done;
  }

  setText("doneText", done >= allPlans ? "you can buy all plans" : `of ${allPlans}, ${allPlans - done} to go`);
  element("doneBar").style.width = Math.min(1, done / allPlans) * 100 + "%";
}

function formatNeeded(time) {
  const minutes = Math.max(1, Math.round(time / minute));

  return minutes < 60 ? minutes + " min" : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function showWood() {
  const { have, made, missing, isEnough } = tracker.plan(settings.totem, settings.amount);
  const { name } = totems[settings.totem], plural = settings.amount > 1 ? "s" : "";

  woods.forEach(wood => {
    const isUsed = wood in missing;

    element(wood + "Row").classList.toggle("unused", !isUsed);
    setText(wood + "Need", !isUsed ? "-" : isEnough ? "✓" : String(missing[wood]));

    [["Bag", tracker.bag], ["Pile", tracker.pile]].forEach(([place, amounts]) => {
      const input = element(wood + place);

      // Not while the player is typing in it
      if (input !== document.activeElement && input.value !== String(amounts[wood])) {
        input.value = amounts[wood];
      }
    });
  });

  const options = Object.keys(missing).map(wood => `${missing[wood]} ${wood}`);
  const full = woods.filter(wood => tracker.pile[wood] >= pileSize);
  const time = isEnough ? null : tracker.timeNeeded(settings.totem, settings.amount);

  element("wood").classList.toggle("enough", isEnough);
  element("progressBar").style.width = Math.min(1, made / settings.amount) * 100 + "%";
  setText("woodState", (isEnough ? `Enough for ${settings.amount} ${name}${plural}.` : `Still needed: ${options.join(", or ")}.`) +
    (time === null ? "" : ` About ${formatNeeded(time)} of chopping.`));
  showTotems();

  const hint = tracker.missesTimes ? "Turn on local timestamps in the chat box, else not all wood is counted."
    : tracker.isUnsure ? "Did you carve? Put your wood in the pile to count again, or change the numbers."
      : full.length ? `The pile is full of ${full.join(" and ")}.` : "";

  setText("woodHint", hint);
  element("woodHint").classList.toggle("d-none", !hint);

  return isEnough && woods.some(wood => have[wood]);
}

// The title bar of the game
function setTitle(text) {
  if (hasAlt1 && alt1.permissionOverlay && text != shownTitle) {
    alt1.setTitleBarText(text);
    shownTitle = text;
  }
}

// A chord of three notes, so no sound file is needed
let audio = null, lastSound = -1000;

function playSound() {
  // One sound for two alerts at the same time
  if (!settings.volume || performance.now() - lastSound < 500) {
    return;
  }

  lastSound = performance.now();

  audio = audio || new AudioContext();
  audio.resume();

  [523, 659, 784].forEach((frequency, i) => {
    const start = audio.currentTime + i * 0.16;
    const tone = audio.createOscillator(), gain = audio.createGain();

    tone.type = "triangle";
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(settings.volume * 0.15, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.9);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.9);
  });
}

// Until when there is a text at each place, so texts at the same time are below each other
const messageEnds = [];

// Shows a text on top of the game
function showMessage(text) {
  if (!hasAlt1 || !alt1.permissionOverlay || !settings.message) {
    return;
  }

  const now = performance.now(), free = messageEnds.findIndex(end => end <= now), row = free < 0 ? messageEnds.length : free;

  messageEnds[row] = now + 6000;
  alt1.overLaySetGroup(storageKey);
  alt1.overLayTextEx(text, A1lib.mixColor(255, 200, 90), 26, Math.round(alt1.rsWidth / 2), Math.round(alt1.rsHeight * 0.25) + row * 40, 6000,
    "", true, true);
  alt1.overLaySetGroup("");
}

function alertPlayer(text) {
  playSound();
  showMessage(text);
}

// One alert for each change, also when a bogolin shouts just before or after the countdown ends
function alertTree(now) {
  const current = tracker.current(world, now);

  if (!current || settings.treeAlert < 0 || !isHere(now)) {
    return;
  }

  const started = current.end - treeTime, isSoon = settings.treeAlert > 0 && current.left <= settings.treeAlert * 1000;
  const change = isSoon ? current.end : started;

  if ((isSoon || now - started < 10000) && Math.abs(change - alertedFor) > 5 * minute) {
    alertedFor = change;
    alertPlayer(isSoon ? `${capital(current.next)} tree in ${Math.ceil(current.left / 1000)} seconds` : `Go to the ${current.tree} tree`);
  }
}

function alertWood() {
  const isEnough = showWood();

  if (isEnough && !wasEnough && settings.enough) {
    alertPlayer(`Enough wood for ${settings.amount} ${totems[settings.totem].name}${settings.amount > 1 ? "s" : ""}`);
  }

  wasEnough = isEnough;
}

function showLines(messages) {
  const list = element("lines");

  messages.forEach(message => {
    const line = document.createElement("li");

    line.textContent = message.text;

    if (message.color) {
      line.style.color = `rgb(${message.color})`;
    }

    list.appendChild(line);
  });

  while (list.children.length > 30) {
    list.removeChild(list.firstChild);
  }

  if (messages.length) {
    list.scrollTop = list.scrollHeight;
  }
}

function readChat(now) {
  if (!alt1.permissionPixel) {
    return setStatus("Allow this app to view the screen, with the wrench in Alt1");
  }

  if (!alt1.rsLinked) {
    return setStatus("RuneScape not found. Start the game, or click in it once");
  }

  // In the lobby there is no world
  if (alt1.currentWorld > 0) {
    world = alt1.currentWorld;
  }

  if (!chatReader.windows.length) {
    if (!chatReader.find()) {
      return setStatus("No chat window found. Use 100% interface scaling");
    }
  }
  else {
    chatReader.checkPosition();
  }

  const { messages, readable } = chatReader.read();

  if (!readable) {
    // Finding the text can take a few reads
    if (++unreadable >= 10) {
      setStatus("Can't read the chat. Is it covered? Else try another font size");
    }
    return;
  }

  // After a while without reading, a new message isn't from just now
  if (now - lastRead > minute) {
    messages.forEach(message => message.isSure = false);
    tracker.pause();
  }

  // The window that wood was counted from can be closed
  if (!chatReader.windows.some(window => window.id === tracker.source)) {
    tracker.source = null;
  }

  unreadable = 0;
  lastRead = now;
  setStatus("Watching the chat", "good");
  showLines(messages);

  if (messages.length) {
    tracker.totem = settings.totem;

    const news = tracker.observe(messages, world, now), current = tracker.current(world, now);

    save();

    if (news.includes("fire") && settings.fire) {
      alertPlayer(`The fires are empowered for ${Math.ceil(tracker.fireLeft(world, now) / minute)} minutes`);
    }

    if (news.includes("plans")) {
      alertPlayer(`${allPlans} totems made, you can buy all furniture plans now`);
    }

    if (news.includes("out") && settings.idleAlert) {
      alertPlayer("No wood left for your totem" + (current ? `, go to the ${current.tree} tree` : ""));
    }

    if (news.includes("full") && settings.full) {
      alertPlayer("Your backpack is full");
    }

    alertWood();
  }
}

let nextVersionCheck = 0;

function isNewer(version, than) {
  const numbers = version.split(".").map(Number), old = than.split(".").map(Number);
  const i = numbers.findIndex((number, i) => number != old[i]);

  return i >= 0 && numbers[i] > old[i];
}

// Alt1 can keep an old copy of the app for a long time, and players leave it open for days
async function checkVersion(now) {
  if (now < nextVersionCheck) {
    return;
  }

  nextVersionCheck = now + hour;

  try {
    const text = await (await fetch("scripts/version.js", { cache: "reload" })).text();
    const [, version] = text.match(/appVersion = "(\d+\.\d+\.\d+)"/) || [];

    if (version && isNewer(version, window.appVersion)) {
      setText("newVersionText", `Version ${version} is out`);
      element("newVersion").classList.remove("d-none");
    }
  }
  catch (e) {
    console.log("Error: Can't check for a new version, " + e.message);
  }
}

// Gets every file again before the page reloads, else the browser can still use the old ones
async function getNewVersion() {
  const own = Array.from(document.querySelectorAll("script[src], link[href]"), tag => tag.src || tag.href)
    .filter(url => new URL(url).origin == location.origin);

  element("updateButton").disabled = true;

  try {
    const answers = await Promise.all([location.href, "info.html", "scripts/clock.js", ...own].map(url => fetch(url, { cache: "reload" })));

    if (answers.some(answer => !answer.ok)) {
      throw new Error("a file is missing");
    }

    save();
    location.reload();
  }
  catch (e) {
    console.log("Error: Can't get the new version, " + e.message);
    setText("newVersionText", "That didn't work, try again later");
    element("updateButton").disabled = false;
  }
}

function update() {
  const now = Date.now();

  // Reading takes 50 to 100 ms for each chat window, so not every second
  if (hasAlt1 && updates++ % 2 == 0) {
    try {
      readChat(now);
    }
    catch (e) {
      setStatus("Can't view the game, trying again");
      console.log("Error: " + e.message);
    }
  }

  if (tracker.noticeCarving(now)) {
    save();
    showWood();
  }

  checkVersion(now);
  alertTree(now);
  alertIdle(now);
  alertFire(now);
  showTrees(now);
}

// Keeps the app going at full speed while its window is minimized
function startClock() {
  let last = -1000;

  const tick = () => {
    // After a hiccup the missed ticks can all come at once. Not Date.now(), the time of the computer can be set back
    if (performance.now() - last > 500) {
      last = performance.now();
      update();
    }
  };

  try {
    const clock = new Worker("scripts/clock.js");

    clock.onmessage = tick;
    clock.onerror = () => {
      clock.terminate();
      setInterval(tick, 1000);
    };
  }
  catch (e) {
    setInterval(tick, 1000);
  }
}

// For the information window, to find out why something doesn't work. No text from the chat, so it is safe to send to someone
function getReport() {
  const now = Date.now(), { windows } = chatReader, change = tracker.changes[world];
  const ago = time => time ? formatAgo(now - time) : "never";
  const lines = [`Havenhythe Helper ${window.appVersion}`, `Status: ${element("status").textContent}`];

  if (hasAlt1) {
    const missing = ["Pixel", "GameState", "Overlay"].filter(name => alt1["permission" + name] === false);

    lines.push(
      `Alt1: version ${alt1.version}, ${missing.length ? "not allowed: " + missing.join(", ") : "everything allowed"}`,
      `Game: ${alt1.rsLinked ? `${alt1.rsWidth} x ${alt1.rsHeight}, scaling ${alt1.rsScaling || "unknown"}` : "not found"}`,
      `Chat windows: ${windows.length} found, ${windows.filter(window => window.position).length} with text`,
      `Chat last read: ${ago(lastRead)}`,
      `Last message of the Fenmoor Totems: ${ago(tracker.lastSeen)}`
    );
  }

  const gaps = tracker.gaps(), seconds = time => (time / 1000).toFixed(0);

  lines.push(
    `World: ${world || "not given by Alt1"}`,
    `Place: ${tracker.place || "not known"}`,
    `Time between wood: ${gaps.length ? `mostly ${seconds(gaps[gaps.length >> 1])} s, longest ${seconds(gaps[gaps.length - 1])} s` : "not measured yet"}`,
    `Standing still: ${idleLimit() == Infinity ? "turned off" : `after ${seconds(idleLimit())} s${settings.idleAlert < 0 ? ", automatic" : ""}`}`,
    `Last change: ${change ? `${change.tree}${world ? " on world " + world : ""} at ${new Date(change.start).toISOString().slice(11, 19)} UTC` : "not known"}`,
    `Changes heard: ${tracker.heardChanges.map(({ tree, world, start }) =>
      `${tree} ${new Date(start).toISOString().slice(11, 19)}${world ? " w" + world : ""}`).join(", ") || "none yet"}`,
    `Time between changes: ${tracker.measured.map(formatLeft).join(", ") || "not measured yet"}`
  );

  return lines;
}

// Outside Alt1 a screenshot can be pasted, to see what the app reads. It doesn't change the countdown or the wood
async function testScreenshot(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");

  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);

  const image = new A1lib.ImgRefCtx(canvas), reader = new GameChatReader();

  element("lines").textContent = "";

  if (!reader.find(image)) {
    return setStatus("No chat window found in this screenshot");
  }

  const { messages, readable } = reader.read(image);

  element("reader").open = true;
  showLines(messages);

  if (!readable) {
    setStatus("Chat window found, but the text can't be read");
  }
  else {
    setStatus(`${messages.length} messages read, ${messages.filter(({ text }) => findFenmoor(text)).length} about the Fenmoor Totems`, "good");
  }
}

document.addEventListener("paste", event => {
  const file = Array.from(event.clipboardData.files).find(file => file.type.startsWith("image/"));

  if (file && !hasAlt1) {
    testScreenshot(file).catch(e => setStatus("Can't read this image: " + e.message));
  }
});

["fire", "full", "enough", "message"].forEach(name => {
  const input = element(name + "Setting");

  input.checked = settings[name];
  input.addEventListener("change", () => {
    settings[name] = input.checked;
    save();
  });
});

["treeAlert", "idleAlert", "volume"].forEach(name => {
  const input = element(name + "Setting");

  input.value = settings[name];
  input.addEventListener("change", () => {
    settings[name] = +input.value;
    save();

    if (name == "volume") {
      playSound();
    }
  });
});

element("testButton").addEventListener("click", () => alertPlayer("This is how an alert looks"));

document.querySelectorAll("#treeButtons button").forEach(button => button.addEventListener("click", () => {
  const now = Date.now();

  tracker.setChange(button.dataset.tree, world, now);
  tracker.lastSeen = alertedFor = now;
  save();
  showTrees(now);
}));

element("resetButton").addEventListener("click", () => {
  delete tracker.changes[world];
  save();
  showTrees(Date.now());
});

// A number from 1 or 0 to the maximum of the input, whatever is typed
const numberIn = input => Math.min(+input.max, Math.max(+input.min, Math.floor(+input.value) || 0));

woods.forEach(wood => [["Bag", tracker.bag], ["Pile", tracker.pile]].forEach(([place, amounts]) => {
  const input = element(wood + place);

  input.addEventListener("input", () => {
    amounts[wood] = numberIn(input);
    tracker.isUnsure = false;
    save();
    wasEnough = showWood();
  });
  input.addEventListener("blur", () => input.value = amounts[wood]);
}));

element("done").addEventListener("input", event => {
  tracker.done = numberIn(event.target);
  save();
  showTotems();
});
element("done").addEventListener("blur", event => event.target.value = tracker.done);

element("totem").value = settings.totem;
element("totem").addEventListener("change", event => {
  settings.totem = event.target.value;
  save();
  wasEnough = showWood();
});

element("amount").value = settings.amount;
element("amount").addEventListener("input", event => {
  settings.amount = numberIn(event.target);
  save();
  wasEnough = showWood();
});
element("amount").addEventListener("blur", event => event.target.value = settings.amount);

element("updateButton").addEventListener("click", getNewVersion);
element("infoButton").addEventListener("click", () => window.open("info.html", "_blank", "height=640,width=420"));
element("settingsButton").addEventListener("click", () => element("settings").classList.toggle("d-none"));

if (hasAlt1) {
  alt1.identifyAppUrl("./appconfig.json");
  setStatus("Looking for the chat");
}
else {
  setStatus("Open this page in Alt1 to read the chat. Or paste a screenshot of the game here to test it");
  element("install").href = "alt1://addapp/" + new URL("./appconfig.json", location.href);
  element("install").classList.remove("d-none");
}

wasEnough = showWood();
update();
startClock();
