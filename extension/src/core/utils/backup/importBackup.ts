import { notification, sessions, settings } from "@/core/state";
import { decodeBackup } from "@/core/utils/backup/decodeBackup";
import { setStorage } from "@/core/utils/storage";
import { get } from "svelte/store";

export async function importBackup(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files![0]!;

  // Otherwise choosing the same file again fires no change event.
  input.value = "";

  try {
    const backup = decodeBackup(await file.text());

    if (!backup?.sessions.length)
      return notification.error(
        "Choose a valid backup file",
        "This file is empty or not a Tabitha backup",
      );

    const added = await sessions.addBackup(backup.sessions);

    if (added === null) return;

    const summary = `Imported ${added}, skipped ${backup.sessions.length - added}`;

    try {
      await settings.init(); // tags come from storage - never from the defaults

      const { tags } = get(settings);

      // Colours already chosen here win over the ones in the file.
      if (Object.keys(backup.tags).some((name) => !Object.hasOwn(tags, name)))
        await setStorage({ tags: { ...backup.tags, ...tags } });
    } catch (error) {
      return notification.error(
        `${summary}, but tag colours were not saved`,
        (error as Error).message,
      );
    }

    notification.success(summary);
  } catch (error) {
    notification.error("Import failed", (error as Error).message);
  }
}
