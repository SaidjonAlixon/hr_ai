import { birthdayTick } from "../lib/birthday-notify";
import { logger } from "../lib/logger";

const TICK_MS = 60_000;

export function startBirthdayJob(): void {
  const run = () => birthdayTick().catch((err) => logger.error({ err }, "Tug‘ilgan kun tabrigi yuborilmadi"));
  setTimeout(run, 60_000);
  setInterval(run, TICK_MS);
  logger.info("Birthday job started (har kuni 09:00 dan keyin bir marta)");
}
