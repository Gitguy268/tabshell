import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";

process.env.PORT = "18686";
const { server, parseContainerInspect } = await import("../server.mjs");
before(() => new Promise(r => server.listen(18686, "127.0.0.1", r)));
after(() => server.close());

const call = (path, { method = "GET", headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: "127.0.0.1", port: 18686, path, method, headers: { host: "127.0.0.1:18686", ...headers } }, res => {
    let body = "";
    res.on("data", d => body += d).on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
  });
  req.on("error", reject).end();
});

test("rejects other Host headers (DNS rebinding)", async () => {
  assert.equal((await call("/api/status", { headers: { host: "evil.example:18686" } })).status, 403);
});

test("rejects cross-origin reset", async () => {
  assert.equal((await call("/api/reset", { method: "POST", headers: { origin: "http://evil.example" } })).status, 403);
  assert.equal((await call("/api/reset", { method: "POST" })).status, 403);
});

test("sends no CORS headers", async () => {
  const res = await call("/api/status", { headers: { origin: "http://evil.example" } });
  assert.equal(res.headers["access-control-allow-origin"], undefined);
});

test("blocks path traversal", async () => {
  assert.notEqual((await call("/..%2Fserver.mjs")).status, 200);
  assert.notEqual((await call("/%2e%2e/package.json")).status, 200);
});

test("answers a malformed path with 400, not a crash", async () => {
  assert.equal((await call("/%E0%A4%A")).status, 400);
});

test("refuses WebSocket upgrades from other origins", async () => {
  const res = await new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: 18686, path: "/ws", headers: {
      host: "127.0.0.1:18686", origin: "http://evil.example", connection: "Upgrade", upgrade: "websocket",
      "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" } });
    req.on("response", resolve).on("upgrade", () => reject(new Error("upgraded"))).on("error", reject).end();
  });
  assert.equal(res.statusCode, 403);
});

test("reads token and address from container inspect", () => {
  const out = JSON.stringify([{ configuration: { initProcess: { environment: ["PATH=/bin", "TOKEN=abc"] } },
    status: { state: "running", networks: [{ ipv4Address: "192.168.64.5/24" }] } }]);
  assert.deepEqual(parseContainerInspect(out), { running: true, token: "abc", host: "192.168.64.5", port: 7681 });
  assert.equal(parseContainerInspect("[]"), null);
});

test("local engine: refuses other origins and bad ports, forwards to 127.0.0.1", async () => {
  const { complete } = await import("../server.mjs");
  assert.equal((await call("/api/complete", { method: "POST", headers: { origin: "http://evil.example" } })).status, 403);
  await assert.rejects(complete({ port: 22, messages: [{ role: "user", content: "hi" }] }), /port/);
  await assert.rejects(complete({ port: "8080; rm", messages: [{ role: "user", content: "hi" }] }), /port/);
  // A fake engine that names its model like shimmy does.
  const { createServer } = await import("node:http");
  let seen;
  const fake = createServer((req, res) => {
    let body = "";
    req.on("data", d => body += d).on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "qwen3" }] }));
      seen = JSON.parse(body);
      res.end(JSON.stringify({ choices: [{ message: { content: "CMD: ls -la" } }] }));
    });
  });
  await new Promise(r => fake.listen(18687, "127.0.0.1", r));
  try {
    const out = await complete({ port: 18687, messages: [{ role: "user", content: "list files" }] });
    assert.deepEqual(out, { content: "CMD: ls -la", model: "qwen3" });
    assert.equal(seen.model, "qwen3");
    assert.equal(seen.max_tokens, 80);
  } finally {
    fake.close();
  }
  await assert.rejects(complete({ port: 18688, messages: [{ role: "user", content: "hi" }] }), /nothing answers/);
});

test("local engine: picks a model when the engine lists several (Strata, exo, mistral.rs)", async () => {
  const { complete } = await import("../server.mjs");
  const { createServer } = await import("node:http");
  let ids = ["qwen3.8-flash", "qwen3.8-pro"], seen;
  const fake = createServer((req, res) => {
    let body = "";
    req.on("data", d => body += d).on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/v1/models") return res.end(JSON.stringify({ data: ids.map(id => ({ id })) }));
      seen = JSON.parse(body);
      res.end(JSON.stringify({ choices: [{ message: { content: "CMD: ls" } }] }));
    });
  });
  await new Promise(r => fake.listen(18689, "127.0.0.1", r));
  const msg = [{ role: "user", content: "hi" }];
  try {
    await assert.rejects(complete({ port: 18689, messages: msg }), /several models.*qwen3.8-flash/);
    await assert.rejects(complete({ port: 18689, model: "llama", messages: msg }), /no model "llama"/);
    assert.equal((await complete({ port: 18689, model: "qwen3.8-pro", messages: msg })).model, "qwen3.8-pro");
    assert.equal(seen.chat_template_kwargs, undefined);
    // mistral.rs lists the files next to its model too, and serves it as "default".
    ids = ["default", "Qwen3-0.6B-Q8_0.gguf"];
    assert.equal((await complete({ port: 18689, messages: msg })).model, "default");
    assert.deepEqual(seen.chat_template_kwargs, { enable_thinking: false });
  } finally {
    fake.close();
  }
});
