import { useId, useState } from "react";
import { isCalendarDate, type ApplicationDates } from "@/lib/jobs/application-dates";

export function ApplicationDatesEditor({ job, onSave, busy }: {
  job: ApplicationDates & { id: string };
  onSave: (id: string, dates: ApplicationDates) => Promise<void>;
  busy: boolean;
}) {
  const fieldId = useId();
  const [deadline, setDeadline] = useState(job.deadline ?? "");
  const [followUp, setFollowUp] = useState(job.followUp ?? "");
  const changed = deadline !== (job.deadline ?? "") || followUp !== (job.followUp ?? "");
  const invalid = [deadline, followUp].some(value => value && !isCalendarDate(value));
  const inputClass = "block w-full min-w-0 rounded-md border border-hairline bg-inset px-2 py-2 text-sm text-on-surface";
  return (
    <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-end gap-3 border-b border-hairline pb-4 text-xs text-text-secondary">
      <legend className="sr-only">Application dates</legend>
      <label className="min-w-0 flex-1 basis-40 space-y-1">Application deadline
        <input id={`${fieldId}-deadline`} name="applicationDeadline" type="date" className={inputClass} value={deadline} onChange={e => setDeadline(e.target.value)} />
      </label>
      <label className="min-w-0 flex-1 basis-40 space-y-1">Follow-up date
        <input id={`${fieldId}-follow-up`} name="applicationFollowUp" type="date" className={inputClass} value={followUp} onChange={e => setFollowUp(e.target.value)} />
      </label>
      <button type="button" disabled={!changed || invalid} className="rounded-md bg-primary px-3 py-2.5 font-semibold text-primary-foreground disabled:opacity-50"
        onClick={() => void onSave(job.id, { deadline: deadline || null, followUp: followUp || null })}>Save dates</button>
      <p className="basis-full">{invalid ? "Enter a valid four-digit year." : "The earliest date counts. After applying, only follow-ups count."}</p>
    </fieldset>
  );
}
