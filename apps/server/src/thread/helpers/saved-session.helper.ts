import type { ResumeState, SessionStart } from '../../harness/harness.interface.ts';
import type { ThreadSessionModel } from '../storage/thread-session.schema.ts';

/** What continues a thread's session: what its harness gave last, and what it gave at the earlier time the thread was rewound to since. */
export type SavedSession = Required<Pick<SessionStart, 'resumeFrom'>> & Pick<SessionStart, 'rewindTo'>;

/** A session as it is saved, as its harness takes it to start the next one. */
export function toSavedSession({ harness, resumeState, rewindTo }: ThreadSessionModel): SavedSession {
  return { resumeFrom: { harness, data: resumeState }, ...(rewindTo === null ? {} : { rewindTo: { harness, data: rewindTo } }) };
}

/** What continues the session of a harness as it is by now: where the session is, or the earlier time it is itself to go back to. */
export function currentState(saved: SavedSession | null, harness: string | undefined): ResumeState | null {
  return saved && saved.resumeFrom.harness === harness ? (saved.rewindTo ?? saved.resumeFrom) : null;
}
