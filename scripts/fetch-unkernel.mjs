// Downloads the Alpine image that belongs to the installed unkernel version, and checks it.
// To update: npm install --save-exact unkernel@<version>, then copy size and sha256 from distros.json in
// https://github.com/pithings/unkernel/releases/tag/v<version>.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const VERSION = "0.3.0-261211-8c60aa6";
const SHA256 = "562fe5903b78ff621cb06ba89c16a07a62eb951fbbad3a2873975a09541c28bc";
const file = new URL("../public/unkernel/alpine.erofs", import.meta.url);

const { version } = JSON.parse(await readFile(new URL("../node_modules/unkernel/package.json", import.meta.url)));
if (version !== VERSION) throw new Error(`unkernel is ${version} but the image is pinned to ${VERSION}: update scripts/fetch-unkernel.mjs`);
const good = data => createHash("sha256").update(data).digest("hex") === SHA256;
if (!await readFile(file).then(good, () => false)) {
  const res = await fetch(`https://github.com/pithings/unkernel/releases/download/v${VERSION}/alpine.erofs`);
  if (!res.ok) throw new Error(`downloading unkernel's Alpine image failed: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (!good(data)) throw new Error("unkernel's Alpine image has the wrong checksum");
  await mkdir(new URL(".", file), { recursive: true });
  await writeFile(file, data);
  console.log("Downloaded unkernel's Alpine image");
}
