import commandsText from "./nextcmd.txt?raw";
import { choose, token, editPrefix } from "./nextcmd-core.js";
const commands = commandsText.trim().split("\n");
const key = new URL("nextcmd-int8.onnx", document.baseURI).href;

export function nextCmd(term, store, send) {
  const box = document.querySelector("#nextcmd");
  const file = document.querySelector("#nextcmd-file");
  const status = document.querySelector("#nextcmd-status");
  const screen = term.element.querySelector(".xterm-screen");
  const ghost = document.createElement("span");
  ghost.style.cssText = "position:absolute;z-index:5;pointer-events:none;opacity:.48;white-space:pre";
  screen.append(ghost);
  let worker, ready, busy, pending, awaitingEcho, submitted, prefix, timer, seq = 0;
  let history = [], folder, branch;

  function clear() {
    clearTimeout(timer);
    seq++;
    pending = awaitingEcho = null;
    ghost.textContent = "";
  }
  function reset() {
    clear();
    prefix = submitted = null;
    history = [];
  }
  function request() {
    clear();
    if (prefix == null || !ready || !box.checked) return;
    if (busy) { pending = true; return; }
    // A shell prompt and a burst of keystrokes need only the newest prediction.
    timer = setTimeout(infer, 4);
  }
  function infer() {
    const ids = new Int32Array(19);
    ids.set([folder, branch, ...history, token(prefix)], 16 - history.length);
    busy = true;
    worker.postMessage({ seq, ids });
  }
  function show(scores) {
    const b = term.buffer.active;
    if (b.type !== "normal" || b.baseY !== b.viewportY || !term.element.contains(document.activeElement)) return;
    const row = b.getLine(b.baseY + b.cursorY);
    // A worker can finish before the shell echoes the prompt or the typed text.
    if (!b.cursorX || !row?.translateToString(false, 0, b.cursorX).endsWith(prefix)) {
      awaitingEcho = scores;
      return;
    }
    awaitingEcho = null;
    const suffix = choose(commands, scores, prefix);
    if (!suffix || b.cursorX + suffix.length > term.cols || row.translateToString(true, b.cursorX).trim()) return;
    const line = screen.clientHeight / term.rows;
    Object.assign(ghost.style, { left: b.cursorX * screen.clientWidth / term.cols + "px", top: b.cursorY * line + "px",
      fontFamily: term.options.fontFamily, fontSize: term.options.fontSize + "px", lineHeight: line + "px",
      color: term.options.theme.foreground });
    ghost.textContent = suffix;
  }
  function stop(message) {
    reset();
    worker?.terminate();
    worker = null;
    ready = busy = false;
    status.textContent = message;
  }
  async function load(model) {
    stop("Loading…");
    if (model instanceof File && model.size !== 42139687) throw new Error("Wrong model size");
    const bytes = new Uint8Array(await model.arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") !== "82145951f1a2a570e380114c89cbe8efd6ccc67f70fed9a457f10a933c36a294") {
      throw new Error("Unrecognized NextCmd model");
    }
    if (!box.checked) return;
    worker = new Worker(new URL("./nextcmd-worker.js", import.meta.url), { type: "module" });
    worker.onerror = () => stop("Could not load NextCmd");
    worker.onmessage = ({ data }) => {
      if (data.failed) { stop("Could not run NextCmd"); return; }
      if (data.ready) {
        ready = true;
        status.textContent = "Ready at next prompt";
        request();
        return;
      }
      busy = false;
      if (pending) request();
      else if (data.seq === seq) show(data.scores);
    };
    worker.postMessage({ model: bytes }, [bytes.buffer]);
  }
  async function restore() {
    if (!box.checked) { stop("Off"); return; }
    const cached = await window.caches?.match(key);
    if (cached) await load(cached);
    else status.textContent = "Choose nextcmd-int8.onnx";
  }
  box.checked = store.get("nextcmd") === "on";
  box.onchange = () => { store.set("nextcmd", box.checked ? "on" : null); restore().catch(() => stop("Select a model")); };
  file.onchange = async () => {
    const model = file.files[0];
    if (!model) return;
    box.checked = true;
    store.set("nextcmd", "on");
    try {
      await load(model);
      const cache = await window.caches?.open("lvw-nextcmd");
      await cache?.put(key, new Response(model));
    } catch { status.textContent = "Could not load or cache model"; }
  };
  restore().catch(() => stop("Select a model"));
  term.onCursorMove(() => {
    if (ghost.textContent) clear();
    else if (awaitingEcho) show(awaitingEcho);
  });
  term.onResize(clear);
  term.onScroll(() => { if (ghost.textContent || term.buffer.active.viewportY !== term.buffer.active.baseY) clear(); });
  term.element.addEventListener("focusout", clear);
  return {
    reset,
    prompt(data) {
      if (!box.checked) return;
      const match = /^(\d{1,3});([\w.?-]+);([\w.?/-]+)$/.exec(data);
      if (!match || +match[1] > 255) { reset(); return; }
      if (submitted != null) history = [...history, 2 + Number(match[1]), submitted].slice(-16);
      submitted = null;
      folder = token(match[2]);
      branch = token(match[3]);
      prefix = "";
      request();
    },
    input(data) {
      if (prefix == null) return;
      if (data === "\r" && prefix) submitted = token(prefix);
      const next = editPrefix(prefix, data);
      if (next === prefix) return;
      prefix = next;
      request();
    },
    key(e) {
      if (!ghost.textContent || e.type !== "keydown" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
      if (e.key === "ArrowRight") {
        prefix += ghost.textContent;
        send(ghost.textContent);
      } else if (e.key !== "Escape") return false;
      clear();
      e.preventDefault();
      return true;
    },
  };
}
