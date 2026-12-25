// The network returns only scores. Never insert an arbitrary string from a model.
export function choose(commands, scores, prefix) {
  let best = -Infinity, suffix = "";
  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];
    if (Number.isFinite(scores[i]) && scores[i] > best && cmd.length > prefix.length && cmd.startsWith(prefix)) {
      best = scores[i];
      suffix = cmd.slice(prefix.length);
    }
  }
  return suffix;
}

export function token(text) {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(text)) h = Math.imul(h ^ b, 16777619);
  return 1024 + (h >>> 0) % 7168;
}

export function editPrefix(prefix, data) {
  // BusyBox ash queries the cursor at each prompt. xterm sends its reply through onData.
  if (/^\x1b\[\d+;\d+R$/.test(data)) return prefix;
  if (data === "\x7f") return prefix.slice(0, -1);
  return /^[ -~]$/.test(data) && prefix.length < 256 ? prefix + data : null;
}
