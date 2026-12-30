// Follows the Fenmoor Totems activity with the messages in the chat. Doesn't need Alt1 or a screen.
// Texts and numbers: https://runescape.wiki/w/Fenmoor_Totems and /w/Transcript:Fenmoor_Totems

const minute = 60000, hour = 60 * minute;

// The trees are active in this order, each for 20 minutes
const trees = ["east", "south", "north"];
const treeTime = 20 * minute;
const fireTime = 5 * minute;

// How long a countdown is still shown when no change was heard after it
const longestGuess = 12 * hour;

// At every brazier stands another bogolin, and each has its own words for the same change
const shouts = {
  Dampknees: {
    east: "The tree is finished, head to the east", south: "The sap flows, come to the south tree",
    north: "That's enough, head to the northern tree"
  },
  Moldfoot: { east: "Come here to the east tree", south: "The tree tires, go to the south tree", north: "The north tree is active" },
  Slugtoes: {
    east: "We must stop now, head to the eastern tree", south: "The south tree has awoken", north: "Quickly, come to the north tree"
  }
};

// The tree where each bogolin stands
const homes = { Moldfoot: "east", Dampknees: "south", Slugtoes: "north" };

const woods = ["roots", "bark", "logs"];
const pileSize = 150;

// With this many totems all furniture plans can be bought
const allPlans = 100;

// The most wood that a totem can take when it's made of one kind. Better wood can be used for a lower totem too
const totems = {
  toad: { name: "toad totem", level: 65, needs: { roots: 56, bark: 37, logs: 27 } },
  mollusc: { name: "mollusc totem", level: 85, needs: { bark: 55, logs: 40 } },
  elemental: { name: "elemental totem", level: 105, needs: { logs: 54 } }
};

const timePattern = /^\[(\d\d):(\d\d):(\d\d)\]\s*/;

// How many letters differ between the phrase and the start of the text
function startDistance(text, phrase) {
  text = normalizeChatText(text);
  phrase = normalizeChatText(phrase);

  let row = Array.from({ length: phrase.length + 1 }, (_, i) => i);
  let best = row[phrase.length];

  for (const chr of text.slice(0, phrase.length + 5)) {
    let diagonal = row[0]++;

    for (let i = 1; i <= phrase.length; i++) {
      const next = Math.min(row[i] + 1, row[i - 1] + 1, diagonal + (chr == phrase[i - 1] ? 0 : 1));
      diagonal = row[i];
      row[i] = next;
    }

    best = Math.min(best, row[phrase.length]);
  }

  return best;
}

// The one of the phrases that the text starts with, or undefined
function findStart(text, phrases, maxErrors) {
  const [best] = Object.entries(phrases).map(([id, phrase]) => ({ id, errors: startDistance(text, phrase) }))
    .sort((a, b) => a.errors - b.errors);

  return best.errors <= maxErrors ? best.id : undefined;
}

const gains = { roots: "You get some petrified roots", bark: "You get some petrified bark", logs: "You get some petrified logs" };
const pileStarts = {
  contents: "The pile contains", deposit: "You add material to the pile",
  roots: "Petrified roots:", bark: "Petrified bark:", logs: "Petrified logs:"
};

const systemTexts = {
  carve: "You begin to add more details to the totem", burn: "You add a log to the fire", knot: "You find a petrified knot amongst",
  full: "Your backpack is too full to hold", done: "You have completed:", swing: "You swing your hatchet at the tree",
  out: "You have run out of suitable petrified material"
};

// The reader can take a 1 for an l and a 0 for an o
const toNumber = digits => Number(digits.toLowerCase().replace(/[li|]/g, "1").replace(/o/g, "0").replace(/[,.]/g, "")) || 0;

// The numbers in a text like "Petrified roots: 45"
function readPile(text) {
  const contents = {}, pattern = /petr\w{3,7}\s*(roots|bark|logs)\s*[:.]?\s*([\dlo]+)/g;

  for (const [, wood, digits] of text.toLowerCase().replace(/[i1|]/g, "l").replace(/0/g, "o").matchAll(pattern)) {
    const amount = toNumber(digits);

    if (amount <= pileSize) {
      contents[wood] = amount;
    }
  }

  return contents;
}

// What a message says, or null. A message of a player starts with the name of that player, so it's never one of these
function findFenmoor(text) {
  const time = text.match(timePattern), body = text.replace(timePattern, "");
  const result = { time: time ? time[1] * 3600 + time[2] * 60 + +time[3] : null };
  // The reader can miss the colon after the name
  const [, name, words] = body.match(/^([^:\s]{6,11})\s*:?\s*(.*)$/) || [];
  const bogolin = name && Object.keys(shouts).find(bogolin => startDistance(name, bogolin) <= 1 && name.length <= bogolin.length + 1);

  if (bogolin) {
    result.bogolin = bogolin;

    const tree = findStart(words, shouts[bogolin], 4);

    if (tree) {
      return Object.assign(result, { type: "tree", tree });
    }

    if (chatIncludes(words, "has empowered the fires")) {
      return Object.assign(result, { type: "fire", words });
    }

    return Object.assign(result, { type: startDistance(words, "The fire dwindles") <= 2 ? "fireEnd" : "talk" });
  }

  const wood = findStart(body, gains, 2);

  if (wood) {
    return Object.assign(result, { type: "gain", wood });
  }

  const pile = findStart(body, pileStarts, 2);

  if (pile) {
    return Object.assign(result, { type: "pile", isDeposit: pile == "deposit", contents: readPile(body) });
  }

  const type = findStart(body, systemTexts, 3);

  // Other activities can count what was completed too
  if (type == "done" && !chatIncludes(body, "Bogolin totem", 10)) {
    return null;
  }

  const [, count] = (type == "done" && body.match(/completed\s*:?\s*([\dlio|][\dlio|,.]*)\s/i)) || [];

  return type ? Object.assign(result, { type, count: count ? toNumber(count) : 0 }) : null;
}

const noWood = () => ({ roots: 0, bark: 0, logs: 0 });

// Remembers when the trees change, on each world, and how much wood there is
class FenmoorTracker {
  constructor(saved = {}) {
    this.changes = saved.changes || {}; // For each world the last change that is known: { tree, start }
    this.measured = saved.measured || []; // Time between two changes in a row that were both heard, to check the 20 minutes
    this.heardChanges = saved.heardChanges || []; // The last changes that were heard, to find out if they are at fixed times
    this.bag = Object.assign(noWood(), saved.bag);
    this.pile = Object.assign(noWood(), saved.pile);
    this.isUnsure = Boolean(saved.isUnsure); // Carving takes wood without a message
    this.done = saved.done || 0; // How many totems were ever made
    this.fires = Object.assign({}, saved.fires); // For each world when the empowered fires end
    this.lastSeen = 0; // The last message of this activity
    this.lastGain = 0;
    this.missesTimes = false; // The same message twice can only be told apart by its time
    this.place = null; // The tree where the player is, or "pile"
    this.placeSeen = 0; // When the wood last showed that
    this.isBusy = false; // Is the player doing something that can stop, so not carving or filling in numbers
    this.lastAction = 0;
    this.atPile = false; // Was the pile the last thing that the player used
    this.isCarving = false;
    this.totem = null; // The totem that the player wants to make
    this.recent = saved.recent || []; // The last pieces of wood, with the time that each of them took: { wood, time }
    this.isInterrupted = false; // Did the player do something else since the last piece of wood
    this.source = null;
    this.sourceSeen = 0;
    this.heard = {};
    this.deposit = null;
  }

  // The tree that is active now, or null if that isn't known
  current(world, now) {
    const change = this.changes[world];

    if (!change || now < change.start || now - change.start > longestGuess) {
      return null;
    }

    const passed = Math.floor((now - change.start) / treeTime), index = (trees.indexOf(change.tree) + passed) % trees.length;
    const end = change.start + (passed + 1) * treeTime;

    return { tree: trees[index], next: trees[(index + 1) % trees.length], end, left: end - now, heard: change.start };
  }

  // When this tree is active again, 0 if it is now
  waitFor(tree, world, now) {
    const current = this.current(world, now);
    const steps = (trees.indexOf(tree) - trees.indexOf(current.tree) + trees.length) % trees.length;

    return steps ? current.left + (steps - 1) * treeTime : 0;
  }

  // With isHeard a bogolin said it just now. A click, or an old message, is less exact
  setChange(tree, world, start, isHeard = false) {
    const before = this.changes[world];

    // Two windows, or two bogolins, can tell about the same change
    if (before && before.tree == tree && Math.abs(start - before.start) < minute && (before.isHeard || !isHeard)) {
      return;
    }

    if (isHeard) {
      this.heardChanges = this.heardChanges.concat({ tree, world, start }).slice(-10);
    }

    if (isHeard && before && before.isHeard && trees[(trees.indexOf(before.tree) + 1) % trees.length] == tree && start - before.start < treeTime * 1.5) {
      this.measured = this.measured.concat(start - before.start).slice(-10);
    }

    this.changes[world] = { tree, start, isHeard };

    // The oldest worlds are forgotten
    Object.keys(this.changes).sort((a, b) => this.changes[b].start - this.changes[a].start).slice(20)
      .forEach(old => delete this.changes[old]);
  }

  // How long ago it was this time in the chat. The chat can show the local time or UTC, but those have the same minutes. For the
  // few countries where they don't, the one that is the most recent is used
  age(time, now) {
    const ages = [0, new Date(now).getTimezoneOffset()].map(offset =>
      (((now - offset * minute) - time * 1000) % hour + hour) % hour);

    // The clock of the computer can be a bit behind
    return Math.min(...ages.map(age => age > hour - 2 * minute ? 0 : age));
  }

  fireLeft(world, now) {
    return Math.max(0, (this.fires[world] || 0) - now);
  }

  // True if this was heard a moment ago, in another chat window or from another bogolin
  isRepeat(key, now, time) {
    const isRepeat = now - this.heard[key] < time;

    if (!isRepeat) {
      this.heard[key] = now;
    }

    return isRepeat;
  }

  // True if this player empowered the fires a moment ago. In another chat window a letter can be read wrong
  isSameFire(words, now) {
    const before = this.heard.fire;
    const isSame = before !== undefined && now - before.time < 4000 && Math.abs(words.length - before.words.length) <= 3 &&
      startDistance(words, before.words) <= 3;

    if (!isSame) {
      this.heard.fire = { words, time: now };
    }

    return isSame;
  }

  // Forgets what the player was doing, after a while in which messages can be missed
  pause() {
    this.isBusy = this.atPile = this.isCarving = false;
    this.isInterrupted = true;
  }

  // True for the one chat window that wood is counted from, because the same message can be in more of them
  isSource(window, now) {
    if (this.source === null || (this.source !== window && now - this.sourceSeen > minute)) {
      this.source = window;
    }

    if (this.source === window) {
      this.sourceSeen = now;
    }

    return this.source === window;
  }

  // Handles new messages from old to new. Returns what the player may want to know, like "fire" and "full"
  observe(messages, world, now) {
    const news = [];

    for (const { text, isSure, window = 0 } of messages) {
      const found = findFenmoor(text);

      if (!found) {
        continue;
      }

      if (found.type == "tree") {
        const age = found.time === null ? 0 : this.age(found.time, now);

        // An old message can be of another world, so what is known goes first
        if (isSure) {
          this.setChange(found.tree, world, age < 2 * minute ? now - age : now, true);
        }
        else if (found.time !== null && (!this.current(world, now) || this.changes[world].isOld)) {
          this.setChange(found.tree, world, now - age);
          this.changes[world].isOld = true;
        }
      }

      // These are also said at other places
      if (isSure && !["full", "burn", "swing"].includes(found.type)) {
        this.lastSeen = now;
      }

      if (isSure) {
        this.handle(found, window, world, now, news);
      }
    }

    return news;
  }

  // Only the active tree gives wood. Just after a change, the wood can still be of the tree before
  locate(found, world, now) {
    const current = this.current(world, now);

    if (["pile", "carve", "done", "out"].includes(found.type)) {
      this.place = "pile";
    }
    else if (this.place == "pile" && ["gain", "swing"].includes(found.type)) {
      this.place = null;
    }

    if (found.type == "gain" && current && treeTime - current.left > 8000) {
      this.place = current.tree;
      this.placeSeen = now;
    }
    else if (found.bogolin) {
      const isOnlyOne = !Object.keys(homes).some(other => other != found.bogolin && now - this.heard[other] < 5 * minute);

      this.heard[found.bogolin] = now;

      // Not when the bogolins of the other trees can be heard here too, and at the pile the one of the south is heard as well.
      // The wood is more certain
      if (isOnlyOne && this.place != "pile" && now - this.placeSeen > 2 * minute) {
        this.place = homes[found.bogolin];
      }
    }
  }

  // The time between two pieces of wood, from short to long. More pieces can come in at once
  gaps() {
    return this.recent.map(({ time }) => time).filter(Boolean).sort((a, b) => a - b);
  }

  // After how long without wood the player probably stands still. Cutting often gives nothing, so the time between two pieces
  // differs a lot. The longest ones don't count, because the player could have been standing still then
  usualIdleTime() {
    const gaps = this.gaps();

    return gaps.length < 20 ? 30000 : Math.max(15000, Math.min(90000, gaps[Math.floor(gaps.length * 0.95)] * 2));
  }

  // How long it takes to chop what is still needed, or null if that isn't known. Counts only the last pieces, because the speed
  // changes with the hatchet, the fires and the kind of wood
  timeNeeded(totem, amount) {
    const { needs } = totems[totem], last = this.recent.slice(-40);
    const time = last.reduce((sum, piece) => sum + piece.time, 0);
    const made = last.reduce((sum, { wood }) => sum + (needs[wood] ? 1 / needs[wood] : 0), 0);

    return last.length < 10 || !made || !time ? null : Math.max(0, amount - this.plan(totem, amount).made) * time / made;
  }

  // The game doesn't always say that carving starts. Someone who uses the pile and doesn't go back to chop is probably carving,
  // then the wood in the pile gets less. Returns true when that was just noticed
  noticeCarving(now) {
    if (!this.atPile || now - this.lastAction < 1.5 * minute) {
      return false;
    }

    this.atPile = false;

    const isNew = !this.isUnsure && woods.some(wood => this.pile[wood]);

    this.isUnsure = this.isUnsure || isNew;

    return isNew;
  }

  // How long the player did nothing, 0 when not busy. sinceClick is the time since the last click in the game
  idleTime(now, sinceClick = Infinity) {
    const passed = now - this.lastAction;

    // A totem takes less than two minutes, so after three minutes the carving has stopped
    return this.isBusy || (this.isCarving && passed > 3 * minute) ? Math.max(0, Math.min(passed, sinceClick)) : 0;
  }

  handle(found, window, world, now, news) {
    const { type, wood, time } = found;

    this.locate(found, world, now);

    if (["pile", "burn", "done", "carve", "full", "out"].includes(type)) {
      this.isInterrupted = true;
    }

    // Most cuts give no wood, but a swing shows that the player still chops. At other trees it's the same message
    if (["gain", "done"].includes(type) || (type == "burn" && this.isBusy) ||
      (type == "swing" && (this.isBusy || now - this.lastSeen < 5 * minute))) {
      this.isBusy = true;
      this.atPile = this.isCarving = false;
      this.lastAction = now;
    }
    else if (["pile", "carve", "full", "out"].includes(type)) {
      // Carving takes long without a message, and starts at the pile. A full backpack and no more wood have their own alert
      this.isBusy = false;
      this.atPile = type == "pile";
      this.isCarving = type == "carve";
      this.lastAction = now;
    }

    if (type == "fire" && !this.isSameFire(found.words, now)) {
      this.fires[world] = Math.max(this.fires[world] || 0, now) + fireTime;
      news.push("fire");
    }
    else if (type == "fireEnd") {
      this.fires[world] = 0;
    }
    else if (type == "gain" && this.isSource(window, now)) {
      const passed = now - this.lastGain;

      this.missesTimes = time === null;

      // Not after a break, or when the player did something else since the last piece
      if (passed >= 0 && passed < 2 * minute && !this.isInterrupted) {
        this.recent = this.recent.concat({ wood, time: passed }).slice(-200);
      }

      this.lastGain = now;
      this.isInterrupted = false;
      this.bag[wood]++;
    }
    else if (type == "pile") {
      this.readPile(found, now);
    }
    else if (type == "carve") {
      this.isUnsure = true;
    }
    else if (type == "burn" && this.isSource(window, now)) {
      const kinds = woods.filter(wood => this.bag[wood]);

      // It doesn't say what was burned
      if (kinds.length == 1) {
        this.bag[kinds[0]]--;
      }
      // Without petrified wood it was another log, on a fire somewhere else
      else if (kinds.length) {
        this.isUnsure = true;
      }
    }
    else if (type == "done") {
      if (this.done && this.done < allPlans && found.count >= allPlans) {
        news.push("plans");
      }

      this.done = found.count || this.done;
      this.isUnsure = true;
    }
    else if (type == "out" && !this.isRepeat("out", now, 4000)) {
      // Every totem can use logs. The other wood is used up too when this totem needs it
      woods.filter(wood => wood == "logs" || (totems[this.totem] && totems[this.totem].needs[wood]))
        .forEach(wood => this.bag[wood] = this.pile[wood] = 0);
      this.isUnsure = false;
      news.push("out");
    }
    else if (type == "full" && now - this.lastGain < 2 * minute && !this.isRepeat("full", now, 20000)) {
      news.push("full");
    }
  }

  // Depositing puts everything in the pile, and then says what is in it
  readPile({ isDeposit, contents }, now) {
    if (isDeposit && !(this.deposit && now - this.deposit.time < 5000)) {
      this.deposit = { time: now, woods: woods.slice() };
    }

    const isDeposited = this.deposit !== null && now - this.deposit.time < 10000;
    let isLower = false;

    for (const wood in contents) {
      const amount = contents[wood], before = this.pile[wood];

      if (isDeposited && this.deposit.woods.includes(wood)) {
        // What doesn't fit stays in the backpack
        this.bag[wood] = amount < pileSize ? 0 : Math.max(0, this.bag[wood] - (amount - before));
        this.deposit.woods = this.deposit.woods.filter(other => other != wood);
      }
      else if (this.isUnsure && amount < before) {
        // Carving takes the wood in the backpack first
        this.bag[wood] = 0;
        isLower = true;
      }

      this.pile[wood] = amount;
    }

    // The game shows only what is in the pile. If carving didn't take any of that, it's not known what is left in the backpack
    if (Object.keys(contents).length && (isDeposited || isLower || !woods.some(wood => this.bag[wood]))) {
      this.isUnsure = false;
    }
  }

  // Everything together, and what is still needed. missing is how much of one kind would be enough
  plan(totem, amount) {
    const { needs } = totems[totem], have = {}, missing = {};
    let made = 0;

    woods.forEach(wood => have[wood] = this.bag[wood] + this.pile[wood]);
    Object.keys(needs).forEach(wood => made += have[wood] / needs[wood]);
    Object.keys(needs).forEach(wood => missing[wood] = Math.max(0, Math.ceil((amount - made) * needs[wood] - 0.001)));

    return { have, made, missing, isEnough: made > amount - 0.0001 };
  }
}
