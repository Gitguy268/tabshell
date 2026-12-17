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
