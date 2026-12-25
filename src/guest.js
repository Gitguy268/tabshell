// What TabShell adds to unkernel's Alpine image: the same shell setup as the other two machines.
// It is written into the guest at its first start, and again when a new TabShell version changes it.
import { extras } from "./extras.js";
import { installCommand, systems } from "./assist-core.js";

const MOTD = `
Welcome to TabShell (Alpine Linux in your browser).
  apk add python3    install packages; a missing command such as htop installs itself
  cheat              shortcuts and basics
  extras             more tools to install
  zsh, fish, nu      other shells: pick one in the Shell menu

`;
const PROFILE = String.raw`export LANG=C.UTF-8
export PS1="\[\e[32m\]\u@\h\[\e[0m\]:\[\e[34m\]\w\[\e[0m\]# "
`;
const quote = s => `'${s.replaceAll("'", "'\\''")}'`;

/** The guest's `extras` command, with install commands for what the other images already contain. */
function guestExtras(text) {
  for (const e of extras.filter(e => e.preinstalled)) {
    text = text.replace(`${quote(e.name)} ${quote(e.what)} 'installed'`, () => `${quote(e.name)} ${quote(e.what)} ${quote(e.script ?? installCommand(systems.fast, e.apk))}`);
  }
  return text;
}

/** A shell script that sets the guest up. `shell` holds the files of image/shell/ by name. */
export function setupScript(shell, tabshellShell) {
  const files = {
    "/etc/motd": MOTD,
    "/etc/tabshell/hook.sh": shell["hook.sh"],
    "/etc/tabshell/zshrc.zsh": shell["zshrc.zsh"],
    // These two sort after unkernel's own kw-*.sh, so TabShell's prompt and hook win.
    "/etc/profile.d/tabshell.sh": PROFILE,
    "/etc/profile.d/zz-tabshell-ready.sh": shell["profile.sh"],
    "/etc/fish/conf.d/tabshell.fish": shell["tabshell.fish"],
    "/usr/share/nushell/vendor/autoload/tabshell.nu": shell["tabshell.nu"],
    "/usr/local/bin/cheat": shell.cheat,
    "/usr/local/bin/extras": guestExtras(shell.extras),
    "/usr/local/bin/tabshell-shell": tabshellShell,
  };
  const body = Object.entries(files).map(([path, text]) =>
    `mkdir -p ${path.slice(0, path.lastIndexOf("/"))}\nprintf %s ${quote(text)} > ${path}\n${path.startsWith("/usr/local/bin/") ? `chmod 755 ${path}\n` : ""}`).join("");
  let hash = 5381;
  for (let i = 0; i < body.length; i++) hash = (hash * 33 + body.charCodeAt(i)) >>> 0;
  return `hostname tabshell
[ "$(cat /etc/tabshell/version 2>/dev/null)" = ${hash} ] && exit
set -e
${body}grep -q /community /etc/apk/repositories || sed -i 's#^\\(.*\\)/main$#&\\n\\1/community#' /etc/apk/repositories
echo ${hash} > /etc/tabshell/version
`;
}

/** What runs in the terminal: the welcome text, then a login shell. */
export const LOGIN = ["/bin/sh", ["-c", "cat /etc/motd; exec sh -l"]];
