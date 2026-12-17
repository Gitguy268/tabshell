import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { choose, token, editPrefix } from "../src/nextcmd-core.js";
const commands = readFileSync(new URL("../src/nextcmd.txt", import.meta.url), "utf8").trim().split("\n");
test("NextCmd only completes from the reviewed list", () => {
  assert.equal(token(""), 3525);
  const scores = new Float32Array(commands.length);
  const bad = ["rm -rf", "dd if=", "mkfs", "git push -f", "chmod -R 777", "curl x | sh", "sudo rm", "ls;rm", "ls\n", "eval "];
  for (let i = 0; i < 500; i++) {
    scores[i % scores.length] = i + 1;
    assert.equal(choose(commands, scores, bad[i % bad.length] + Math.floor(i / 10)), "");
    const suggestion = choose(commands, scores, "");
    assert.ok(commands.includes(suggestion));
    assert.doesNotMatch(suggestion, /[;&|$<>\n]|^(rm |dd |mkfs|sudo |chmod |git push|curl )/);
  }
  assert.equal(choose(commands, scores, "git stat"), "us");
});

test("ash cursor reports preserve the current prefix, navigation cancels it", () => {
  let prefix = "";
  for (const data of ["\x1b[39;18R", "g", "i", "x", "\x7f", "t", "\x1b[1;7R"]) {
    prefix = editPrefix(prefix, data);
  }
  assert.equal(prefix, "git");
  assert.equal(editPrefix(prefix, "\x1b[D"), null);
  assert.equal(editPrefix(prefix, "\r"), null);
});
