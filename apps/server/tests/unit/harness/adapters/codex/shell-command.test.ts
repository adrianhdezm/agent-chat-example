import { describe, expect, it } from 'vitest';

import { withoutShell } from '../../../../../src/harness/adapters/codex/shell-command.ts';

describe('shell-command', () => {
  // As Codex gave them.
  it.each([
    ['in single quotes', `/bin/zsh -lc 'ls -A1p'`, 'ls -A1p'],
    [
      'in double quotes, with escapes',
      String.raw`/bin/zsh -lc "perl -pi -e 's/range\\(2, 1000\\)/range(2, 2000)/' a.py && python3 a.py"`,
      String.raw`perl -pi -e 's/range\(2, 1000\)/range(2, 2000)/' a.py && python3 a.py`
    ],
    [
      'in quotes of both kinds, over several lines',
      `bash -lc "cat > a.py <<'PY'\nif 1 "'!= 0:\n    print("a")\nPY'`,
      `cat > a.py <<'PY'\nif 1 != 0:\n    print("a")\nPY`
    ],
    ['without quotes', '/bin/bash -c ls', 'ls'],
    ['with an escaped space', String.raw`sh -c a\ b`, 'a b'],
    ['in double quotes, where other backslashes stay', String.raw`sh -c "printf '\n' \$HOME"`, String.raw`printf '\n' $HOME`]
  ])('takes the shell off a command %s', (_case, command, expected) => {
    expect(withoutShell(command)).toBe(expected);
  });

  it.each([
    ['is not run in one', 'ls -la'],
    ['has arguments of its own after it', `bash -c 'echo $0' name`],
    ['has a quote that does not end', `bash -lc 'ls`],
    ['runs a script', 'bash build.sh'],
    ['is empty in it', `bash -lc ''`]
  ])('leaves a command alone that %s', (_case, command) => {
    expect(withoutShell(command)).toBe(command);
  });
});
