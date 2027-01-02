import { EXT_NAME } from "@/core/constants";
import { notification, settings } from "@/core/state";
import { sessionStore } from "@/core/utils";
import { BACKUP_VERSION } from "@/core/utils/backup/decodeBackup";
import { get } from "svelte/store";
import type { Session, SessionSummary } from "@/core/types";

export async function exportBackup() {
  const date = new Date();

  let sessions: Session[];
  let skipped: number;

  try {
    const summaries: SessionSummary[] = [];

    const total = await sessionStore.iterateSessions("dateSaved", (batch) =>
      summaries.push(...batch),
    );

    skipped = total - summaries.length;

    sessions = await Promise.all(
      summaries.map((summary) => sessionStore.hydrate(summary)),
    );

    await settings.init(); // tags come from storage - never from the defaults
  } catch (error) {
    notification.error("Export failed", (error as Error).message);

    return;
  }

  if (!sessions.length) {
    notification.error("Save a session before exporting", "Nothing to export");

    return;
  }

  // Swedish dates are written YYYY-MM-DD, in local time.
  const fileName = `${EXT_NAME.toLowerCase()}-backup-${date.toLocaleDateString("sv-SE")}.json`;

  const payload = JSON.stringify({
    tabitha: BACKUP_VERSION,
    exportedAt: date.toISOString(),
    sessions,
    tags: get(settings).tags,
  });

  const blob = new Blob([payload]);

  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a") as HTMLAnchorElement;

  anchor.style.display = "none";

  anchor.href = url;
  anchor.download = fileName;

  document.body.appendChild(anchor);

  anchor.click();

  URL.revokeObjectURL(url);

  anchor.remove();

  if (skipped)
    notification.warning(
      "Backup is incomplete",
      `${skipped} unreadable session(s) left out`,
    );
}
