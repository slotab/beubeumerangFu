import { createGameServer } from "./server.js";

const port = Number.parseInt(process.env.PORT ?? "9080", 10);
const host = process.env.HOST ?? "0.0.0.0";
const server = createGameServer();

server.httpServer.listen(port, host, () => {
  console.log(`Beumerang server listening on ws://${host}:${port}/ws`);
});

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) {
    return;
  }
  stopping = true;
  console.log(`${signal} received, stopping server`);
  await server.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
