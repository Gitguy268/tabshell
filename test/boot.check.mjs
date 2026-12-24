// Boots the built image (dist/alpine) with the same kernel options as the site and waits for a shell prompt.
// A kernel update in the image once made the VM panic at startup while every other check still passed.
import { readFileSync } from "node:fs";
import { V86 } from "v86";

const cmdline = /cmdline: "([^"]+)"/.exec(readFileSync("src/vm.js", "utf8"))[1];
const vm = new V86({
  wasm_path: "node_modules/v86/build/v86.wasm",
  bios: { url: "public/bios/seabios.bin" },
  vga_bios: { url: "public/bios/vgabios.bin" },
  memory_size: 512 * 1024 * 1024,
  vga_memory_size: 2 * 1024 * 1024,
  bzimage_initrd_from_filesystem: true,
  cmdline,
  filesystem: { baseurl: "dist/alpine/flat/", basefs: "dist/alpine/fs.json" },
  virtio_console: true,
  autostart: true,
});
let out = "";
const end = (code, text) => { console.log(text); process.exit(code); };
vm.add_listener("virtio-console0-output-bytes", bytes => {
  out += Buffer.from(bytes).toString();
  if (out.includes("Kernel panic")) end(1, out.slice(-3000) + "\nThe VM panicked");
  if (/[$#%] (\x1b\[[0-9;?]*[a-zA-Z])*$/.test(out)) end(0, "The VM reached a shell prompt");
});
setTimeout(() => end(1, out.slice(-3000) + "\nNo shell prompt after 4 minutes"), 240_000);
