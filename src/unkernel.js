// Browser VM backend "Fast": 64-bit Alpine on unkernel, a Linux kernel compiled to WebAssembly.
// Files are kept on a disk in the browser's storage. Running programs are not, unlike in the classic VM.
import { checkSupport, createKernel, resetDataDisk } from "unkernel";
import { DEFAULT_RELAY } from "./state.js";
import { LOGIN, setupScript } from "./guest.js";
import tabshellShell from "./guest/tabshell-shell?raw";

const shellFiles = Object.fromEntries(Object.entries(import.meta.glob("../image/shell/*", { query: "?raw", import: "default", eager: true }))
  .map(([path, text]) => [path.slice(path.lastIndexOf("/") + 1), text]));
const IMAGE = import.meta.env.BASE_URL + "unkernel/alpine.erofs";
const DISK = { name: "tabshell", backend: "opfs" };
const LOCK = "tabshell-unkernel";
const MAX_WAITING = 256 * 1024; // bytes read from the VM but not yet shown

/** Why this browser can't run it, or null when it can. */
export async function unsupported() {
  const support = await checkSupport().catch(err => ({ ok: false, problems: [err.message] }));
  if (!support.ok) return support.problems.join("; ");
  // The disk lives in the origin private file system, which private windows and plain http pages may lack.
  return navigator.storage?.getDirectory ? null : "the browser has no private file system for the VM's disk";
}

export function startVm(term, { relay, onStatus }) {
  let vm, pty, stopped = false, owner = false, release, typed = [];
  const locked = new Promise(r => { release = r; });
  // One tab owns the disk. The lock is released on stop or reset, and by the browser when the tab closes.
  const ownership = !navigator.locks ? Promise.resolve(owner = true)
    : new Promise(decided => navigator.locks.request(LOCK, { ifAvailable: true }, lock => { owner = !!lock; decided(); return lock && locked; }).catch(() => decided()));
  const sync = () => vm?.exec("sync", [], { user: "root" }).catch(() => {});
  const onHidden = () => { if (document.visibilityState === "hidden" && owner) sync(); };

  async function boot() {
    await ownership;
    if (stopped) return;
    onStatus("Booting Alpine Linux…");
    const cores = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) >> 1));
    // unkernel reads its image with range requests, which many static servers don't answer; a blob URL does.
    const res = await fetch(IMAGE);
    if (!res.ok) throw new Error(`the Linux image didn't load (${res.status})`);
    const image = URL.createObjectURL(await res.blob());
    const started = await createKernel({
      worker: true,
      // Several CPUs need shared memory, which browsers only give to cross-origin isolated pages.
      cpus: crossOriginIsolated ? cores : 1,
      distro: { kind: "http", url: image, readOnly: true },
      disks: owner ? [{ kind: "data", template: "bundled", ...DISK }] : [],
      net: { kind: "net", backend: { kind: "wisp", servers: (relay || DEFAULT_RELAY).replace(/^wisp/, "ws") } },
      onDiskError: (_, err) => onStatus("The browser couldn't save the VM's disk: " + (err?.message ?? err)),
    });
    vm = started;
    if (stopped) return vm.stop();
    vm.exited.then(end => {
      if (stopped) return;
      onStatus(end.kind === "halt" ? "The VM has shut down. Reload the page to start it again." : `The VM stopped (${end.kind}). Reload the page to start it again.`);
    });
    const setup = await vm.exec("sh", ["-s"], { user: "root", input: setupScript(shellFiles, tabshellShell) });
    if (setup.exitCode) throw new Error("setting up the shell failed: " + setup.stderr.trim());
    document.addEventListener("visibilitychange", onHidden);
    onStatus(owner ? "Alpine Linux · 64-bit · in your browser" : "TabShell is open in another tab, which keeps the saved files. This tab is a fresh VM and nothing in it is saved.");
    // Like the login prompt on a console: when the shell ends, the next one starts.
    while (!stopped) {
      pty = await vm.spawn(...LOGIN, { user: "root", cols: term.cols, rows: term.rows });
      for (const data of typed.splice(0)) pty.write(data).catch(() => {});
      const reader = pty.output.getReader();
      // Echoed characters come as tiny chunks, so don't wait for each. Only a program that floods the terminal is held back.
      let waiting = 0, drained;
      for (let chunk; !(chunk = await reader.read()).done && !stopped;) {
        const { length } = chunk.value;
        waiting += length;
        term.write(chunk.value, () => { waiting -= length; if (waiting < MAX_WAITING) drained?.(); });
        if (waiting >= MAX_WAITING) await new Promise(r => { drained = r; });
      }
      pty = undefined;
    }
  }
  boot().catch(err => { if (!stopped) onStatus("Couldn't start the VM: " + err.message); });

  async function end() {
    document.removeEventListener("visibilitychange", onHidden);
    if (owner) await sync();
    stopped = true;
    vm?.stop();
    await Promise.race([vm?.exited, new Promise(r => setTimeout(r, 3000))]);
  }
  return {
    send(data) { if (pty) pty.write(data).catch(() => {}); else typed.push(data); },
    resize() { pty?.resize(term.cols, term.rows); },
    async stop() { try { await end(); } finally { release(); } },
    async reset() {
      try {
        await ownership;
        await end();
        // Another tab still uses the disk. This tab's VM was never saved, so starting again is its reset.
        if (owner) await resetDataDisk(DISK);
      } finally { release(); }
    },
  };
}
