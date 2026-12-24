import app from "./app";
import { clearDemo } from "./routes/elo";
import { cuidaSozinho } from "./lib/infra";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  clearDemo().catch((e) => logger.warn({ err: e }, "Limpeza das contas de demonstração falhou"));
  cuidaSozinho();
});
