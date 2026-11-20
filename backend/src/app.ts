import express from "express";
import cors from "cors";
import helmet from "helmet";

import { corsOrigins } from "./config/env.js";
import apiRoutes from "./routes/index.js";
import { notFoundMiddleware } from "./core/middleware/not-found.js";
import { errorMiddleware } from "./core/middleware/error.js";

const app = express();

app.disable("x-powered-by");

app.use(helmet());

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));

app.use(
  express.urlencoded({
    extended: false,
    limit: "1mb",
  }),
);

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Quan Ly Vat Pham API",
    version: "1.0.0",
  });
});

app.use("/api/v1", apiRoutes);

app.use(notFoundMiddleware);

app.use(errorMiddleware);

export default app;
