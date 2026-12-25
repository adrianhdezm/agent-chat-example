import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import { toSkillFolder } from './helpers/skill-folder.helper.ts';
import type { ThreadSkillModel } from './storage/thread-skill.schema.ts';
import { FILES_ROOT, SKILLS_FOLDER, SKILLS_ROOT, THREAD_ID_PATTERN } from './thread.constants.ts';

/** The folder all threads work in, each in one of its own, named for its id. */
export interface Workspace {
  /** The folder of a thread, made when it is not there yet. It never changes: an agent is kept by where it worked. */
  open(threadId: string): string;
  /**
   * Lays out the skills of a thread in a folder of their own, in place of what was there, and says where: each in
   * `skills/<name>/`, with its `SKILL.md` and its files. It is not in the folder the thread works in, so its agent can read the
   * skills and not change them. Nothing when the thread has no skills.
   */
  putSkills(threadId: string, skills: readonly ThreadSkillModel[]): string | undefined;
  /** Where the files are that the user gave a thread, whether or not there are any. It is not in the folder the thread works in either. */
  filesFolder(threadId: string): string;
  /** The ids of the threads that such a folder is there of, also of ones that are gone. */
  threadsWithFiles(): string[];
  /** Removes the folder of a thread with all that is in it, that of its skills and that of its files, if they are there. */
  remove(threadId: string): Promise<void>;
}

/** The threads' folders on this machine, in `root`. */
export class WorkspaceService implements Workspace {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  open(threadId: string): string {
    const folder = path.join(this.#root, threadId);
    mkdirSync(folder, { recursive: true });
    return folder;
  }

  putSkills(threadId: string, skills: readonly ThreadSkillModel[]): string | undefined {
    if (!THREAD_ID_PATTERN.test(threadId)) {
      throw new Error(`${threadId} is no thread's id`);
    }
    const folder = path.join(this.#root, SKILLS_ROOT, threadId, SKILLS_FOLDER);
    // Written anew each time: the database has the thread's skills, and this is only how its agent reads them.
    rmSync(folder, { recursive: true, force: true });
    if (skills.length === 0) {
      return undefined;
    }
    const files = toSkillFolder(skills);
    for (const { path: filePath, content } of files) {
      const file = path.join(folder, filePath);
      // What is saved was checked as it came in; a path that leads out all the same is not followed.
      if (!file.startsWith(`${folder}${path.sep}`)) {
        throw new Error(`${filePath} is not in the folder of the thread's skills`);
      }
      mkdirSync(path.dirname(file), { recursive: true });
      // A script says what runs it in its first line, and is then run by its name.
      writeFileSync(file, content, { mode: content.startsWith('#!') ? 0o755 : 0o644 });
    }
    return folder;
  }

  filesFolder(threadId: string): string {
    if (!THREAD_ID_PATTERN.test(threadId)) {
      throw new Error(`${threadId} is no thread's id`);
    }
    return path.join(this.#root, FILES_ROOT, threadId);
  }

  threadsWithFiles(): string[] {
    const folder = path.join(this.#root, FILES_ROOT);
    return existsSync(folder) ? readdirSync(folder).filter((name) => THREAD_ID_PATTERN.test(name)) : [];
  }

  async remove(threadId: string): Promise<void> {
    const folder = path.join(this.#root, threadId);
    if (!THREAD_ID_PATTERN.test(threadId)) {
      throw new Error(`${folder} is no thread's folder`);
    }
    // A thread can have files before it has a folder, which its first session makes. No agent can write there.
    await rm(this.filesFolder(threadId), { recursive: true, force: true });
    if (!existsSync(folder)) {
      return;
    }
    // An agent works in there: a folder it swapped for a link must not lead the removal out.
    if (realpathSync(folder) !== path.join(realpathSync(this.#root), threadId)) {
      throw new Error(`${folder} is no thread's folder`);
    }
    // An agent that has just been stopped can still write a last file.
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    // No agent can write where its skills are.
    await rm(path.join(this.#root, SKILLS_ROOT, threadId), { recursive: true, force: true });
  }
}
