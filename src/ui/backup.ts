// Backup helpers shared by Settings, the backup reminder and the crash screen.
import type { AppData } from "../core/types";
import { localDate } from "../core/util";

/** `migrations`: the phone's done-migrations list, so importing the file re-runs none of them */
export async function backupText(data: AppData, migrations?: string[]): Promise<string> {
  const { buildBackup } = await import("../core/io/exportFormat");
  return JSON.stringify(buildBackup(data, new Date(), migrations), null, 1);
}

export function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const backupFilename = () => `blue-fit-backup-${localDate(new Date())}.json`;
export async function downloadBackup(data: AppData, migrations?: string[]) { downloadText(await backupText(data, migrations), backupFilename()); }

/** Calendar days (local) since an ISO time, or null if never: yesterday 11 pm is 1 day ago. */
export const daysSince = (iso: string | null | undefined, now = Date.now()) => {
  if (!iso) return null;
  const day = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.round((day(now) - day(Date.parse(iso))) / 86_400_000);
};
export const REMIND_AFTER_DAYS = 14;
