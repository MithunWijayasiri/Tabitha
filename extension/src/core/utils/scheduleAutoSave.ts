import { sendMessage } from "./messages";

/** Has the background reschedule autosave once `stored`, the settings write, has landed: it reads the timer from storage. */
export async function scheduleAutoSave(stored: Promise<void>) {
  await stored;

  sendMessage({ message: "scheduleAutoSave" });
}
