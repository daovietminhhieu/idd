import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";

const server = app.listen(env.PORT, () => {
  console.log("------------------------------------");
  console.log("Quan Ly Vat Pham API");
  console.log(`Environment: ${env.NODE_ENV}`);
  console.log(`Port: ${env.PORT}`);
  console.log(`URL: http://localhost:${env.PORT}`);
  console.log("------------------------------------");
});

let isShuttingDown = false;

const shutdown = (signal: string) => {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log(`\nReceived ${signal}. Shutting down...`);

  server.close((error) => {
    if (error) {
      console.error("Error closing HTTP server:", error);
      process.exitCode = 1;
    }

    void prisma
      .$disconnect()
      .then(() => {
        console.log("Database connection closed.");
        process.exit();
      })
      .catch((disconnectError: unknown) => {
        console.error("Error disconnecting database:", disconnectError);
        process.exit(1);
      });
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
