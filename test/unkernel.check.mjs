// Boots the fast engine's image in Node, sets it up as the page does, and waits for a TabShell shell.
import { readFileSync, readdirSync } from "node:fs";
import { createKernel } from "unkernel";
import { LOGIN, setupScript } from "../src/guest.js";

const shell = Object.fromEntries(readdirSync("image/shell").map(f => [f, readFileSync(`image/shell/${f}`, "utf8")]));
const script = setupScript(shell, readFileSync("src/guest/tabshell-shell", "utf8"));
const end = (code, text) => { console.log(text); process.exit(code); };
setTimeout(() => end(1, "No shell after 60 seconds"), 60_000);

const vm = await createKernel({ distro: "dist/unkernel/alpine.erofs", memoryMiB: 512 });
const root = async (cmd, input) => {
  const r = await vm.exec("sh", input ? ["-s"] : ["-c", cmd], { user: "root", input });
  if (r.exitCode) end(1, `${cmd} failed: ${r.stderr}`);
  return r.stdout.trim();
};
await root("setup", script);
await root("setup again", script);
const machine = await root("uname -m");
if (machine !== "aarch64") end(1, "expected aarch64, got " + machine);
if (await root("grep -c /community /etc/apk/repositories") !== "1") end(1, "the community packages should be listed once");
if ((await root("extras")).includes("installed\n")) end(1, "extras calls something installed that isn't");

const pty = await vm.spawn(...LOGIN, { user: "root", cols: 80, rows: 24 });
let out = "";
for await (const chunk of pty.output) {
  out += Buffer.from(chunk).toString();
  if (out.includes("Welcome to TabShell") && out.includes("\x1b]7777;ready;sh\x07") && out.includes("root@tabshell")) end(0, "The fast engine reached a TabShell shell");
}
end(1, "The shell ended early:\n" + out);
