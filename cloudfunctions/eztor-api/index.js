const http = require("http");
const { spawn } = require("child_process");
const path = require("path");

const NEXT_PORT = 3000;
const PROXY_PORT = 9000;

let nextProcess = null;
let nextReady = false;
let startupPromise = null;

function startNextServer() {
  if (startupPromise) return startupPromise;

  startupPromise = new Promise((resolve, reject) => {
    // standalone server.js is in the cloud function root
    const serverPath = path.join(__dirname, "server.js");

    console.log(`[eztor-api] Starting Next.js from ${serverPath}`);
    console.log(`[eztor-api] CWD: ${__dirname}`);

    nextProcess = spawn("node", [serverPath], {
      cwd: __dirname,
      env: {
        ...process.env,
        PORT: String(NEXT_PORT),
        HOSTNAME: "0.0.0.0",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    nextProcess.stdout.on("data", (data) => {
      const msg = data.toString().trim();
      console.log(`[next] ${msg}`);
      if (msg.includes("Ready") || msg.includes("started") || msg.includes("Listening")) {
        nextReady = true;
        resolve();
      }
    });

    nextProcess.stderr.on("data", (data) => {
      console.error(`[next-err] ${data.toString().trim()}`);
    });

    nextProcess.on("error", (err) => {
      console.error(`[next] Failed to start:`, err);
      reject(err);
    });

    nextProcess.on("exit", (code) => {
      console.log(`[next] Exited with code ${code}`);
      nextReady = false;
      startupPromise = null;
    });

    // Timeout: if Next.js doesn't start in 60s, resolve anyway
    setTimeout(() => {
      if (!nextReady) {
        console.log("[eztor-api] Next.js startup timeout, proceeding anyway");
        nextReady = true;
        resolve();
      }
    }, 60000);
  });

  return startupPromise;
}

const proxyServer = http.createServer(async (req, res) => {
  // Start Next.js on first request
  if (!nextReady) {
    try {
      await startNextServer();
      // Wait a bit for Next.js to fully initialize
      await new Promise((r) => setTimeout(r, 3000));
    } catch (err) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Failed to start Next.js server" }));
      return;
    }
  }

  // Proxy request to Next.js
  const options = {
    hostname: "127.0.0.1",
    port: NEXT_PORT,
    path: req.url,
    method: req.method,
    headers: { ...req.headers },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on("error", (err) => {
    console.error(`[proxy] Error:`, err.message);
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Upstream server error" }));
  });

  req.pipe(proxyReq);
});

proxyServer.listen(PROXY_PORT, () => {
  console.log(`[eztor-api] Proxy server listening on port ${PROXY_PORT}`);
  console.log(`[eztor-api] Will proxy to Next.js on port ${NEXT_PORT}`);
});
