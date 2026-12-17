import { SettingRow } from '~/components/setting-row';
import { Textarea } from '~/components/ui/textarea';

function summaryOf(script: string): string {
  const lines = script.split('\n').filter((line) => line.trim() !== '');
  return lines.length > 1 ? `${String(lines.length)} lines` : (lines[0] ?? 'None');
}

interface EnvironmentScriptProps {
  readonly script: string;
  readonly onEdit: (script: string) => void;
}

/** The setup script of an environment. */
export function EnvironmentScript({ script, onEdit }: EnvironmentScriptProps) {
  return (
    <SettingRow title="Setup script" summary={summaryOf(script)}>
      <p className="text-sm text-muted-foreground">
        Runs with Bash in the files of each new thread, before its agent starts. Each repository is in a folder of its own. It runs on your
        machine as if you typed it, so use commands and repositories you trust.
      </p>
      <Textarea
        aria-label="Setup script"
        name="setup-script"
        autoComplete="off"
        spellCheck={false}
        placeholder={'cd my-app\npnpm install'}
        value={script}
        onChange={(event) => {
          onEdit(event.target.value);
        }}
        className="max-h-[40dvh] min-h-28 font-mono"
      />
    </SettingRow>
  );
}
