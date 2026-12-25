import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** The GitHub CLI, for the repositories in the folder `github` beside it: `cat` says what it is asked of one that is there. */
const FAKE_GH = `#!/bin/sh
here=$(dirname "$0")
if [ -e "$here/logged-out" ]; then echo 'To get started with GitHub CLI, please run:  gh auth login' >&2; exit 4; fi
if [ "$1" = api ]; then
  case "$2" in
    *pulls\\?*) cat "$here/open.json" 2>/dev/null || echo '[]'; exit 0 ;;
    */pulls/*) cat "$here/pull-\${2##*/}.json" && exit 0; exit 1 ;;
  esac
  cat > "$here/asked.json"; echo "$4" > "$here/asked-at"
  if [ -e "$here/refusal.json" ]; then cat "$here/refusal.json"; echo 'gh: Validation Failed (HTTP 422)' >&2; exit 1; fi
  number=7; while [ -e "$here/pull-$number.json" ]; do number=$((number + 1)); done
  echo '{"number":'$number',"html_url":"https://github.com/acme/api/pull/'$number'","state":"open","draft":false,"merged_at":null}' \\
    | tee "$here/pull-$number.json"
  echo "[$(cat "$here/pull-$number.json")]" > "$here/open.json"
  exit 0
fi
if [ ! -d "$here/github/$3" ]; then echo "GraphQL: Could not resolve to a Repository with the name '$3'. (repository)" >&2; exit 1; fi
case "$1 $2" in
  'repo view') cat "$here/github/$3/view.json" ;;
  'repo clone')
    while [ -e "$here/slow" ]; do sleep 0.05; done
    exec git clone --quiet "$here/github/$3" "$4" ;;
esac
`;

/** Runs git as a user would, in a folder, and gives what it wrote. */
export function git(folder: string, ...args: string[]): string {
  const settings = ['user.name=Test', 'user.email=test@example.com', 'init.defaultBranch=main'].flatMap((setting) => ['-c', setting]);
  return execFileSync('git', [...settings, '-C', folder, ...args], { encoding: 'utf8', stdio: 'pipe' }).trimEnd();
}

/** Real repositories in a folder of their own, a GitHub that is a folder, and what the services take to use them. */
export class TestRepositories {
  readonly root = realpathSync(mkdtempSync(path.join(tmpdir(), 'repositories-test-')));
  readonly clonesFolder = path.join(this.root, 'clones');
  readonly agentFolders = [path.join(this.root, 'workspace')];
  readonly gh = path.join(this.root, 'gh');

  constructor() {
    writeFileSync(this.gh, FAKE_GH);
    chmodSync(this.gh, 0o755);
  }

  /** A repository on the stand-in for GitHub, with one commit, by its `owner/name`. */
  onGithub(name: string, viewerPermission = 'WRITE'): string {
    const remote = path.join(this.root, 'github', name);
    const work = path.join(this.root, 'work', name);
    mkdirSync(work, { recursive: true });
    git(work, 'init', '--quiet');
    mkdirSync(remote, { recursive: true });
    git(remote, 'init', '--quiet', '--bare');
    git(work, 'remote', 'add', 'origin', remote);
    this.push(name, 'README.md', name);
    writeFileSync(path.join(remote, 'view.json'), JSON.stringify({ nameWithOwner: name, viewerPermission }));
    return remote;
  }

  /** Pushes a commit to one, as someone else would. */
  push(name: string, file: string, content: string): void {
    const work = path.join(this.root, 'work', name);
    writeFileSync(path.join(work, file), content);
    git(work, 'add', '.');
    git(work, 'commit', '--quiet', '-m', `Add ${file}`);
    git(work, 'push', '--quiet', 'origin', 'HEAD:main');
  }

  /** The user's own clone of one, in a folder of their own. */
  cloned(name: string): string {
    const folder = path.join(this.root, 'code', path.basename(name));
    git(this.root, 'clone', '--quiet', path.join(this.root, 'github', name), folder);
    return folder;
  }

  /** The user's own clone of one as GitHub itself would be its remote, and who the user is to git. */
  clonedFromGithub(name: string): string {
    const folder = this.cloned(name);
    const address = `https://github.com/${name}`;
    git(folder, 'remote', 'set-url', 'origin', address);
    git(folder, 'config', `url.${path.join(this.root, 'github', name)}.insteadOf`, address);
    git(folder, 'config', 'user.name', 'Ada');
    git(folder, 'config', 'user.email', 'ada@example.com');
    return folder;
  }

  /** Has a pull request be further on GitHub, as someone does there. */
  setPullRequest(number: number, changes: { readonly state?: 'closed'; readonly draft?: boolean; readonly merged_at?: string }): void {
    const url = `https://github.com/acme/api/pull/${String(number)}`;
    const written = JSON.stringify({ number, html_url: url, state: 'open', draft: false, merged_at: null, ...changes });
    writeFileSync(path.join(this.root, `pull-${String(number)}.json`), written);
    writeFileSync(path.join(this.root, 'open.json'), changes.state === 'closed' ? '[]' : `[${written}]`);
  }

  /** Has a clone wait until it is let go on, or the login gone. */
  set(what: 'slow' | 'logged-out', isSo: boolean): void {
    const flag = path.join(this.root, what);
    if (isSo) {
      writeFileSync(flag, '');
    } else {
      rmSync(flag);
    }
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
