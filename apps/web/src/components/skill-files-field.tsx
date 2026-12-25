import { PlusIcon, Trash2Icon } from 'lucide-react';

import { MAX_SKILL_FILES, type SkillFile } from '@cortex/protocol';

import { FieldHelp } from '~/components/field-help';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Textarea } from '~/components/ui/textarea';

interface SkillFilesFieldProps {
  readonly files: readonly SkillFile[];
  readonly onEdit: (files: readonly SkillFile[]) => void;
}

/** The text files beside a skill's instructions, each with its path in the skill's folder: add one, change one or take one out. */
export function SkillFilesField({ files, onEdit }: SkillFilesFieldProps) {
  const change = (index: number, changes: Partial<SkillFile>): void => {
    onEdit(files.map((file, at) => (at === index ? { ...file, ...changes } : file)));
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="sr-only">Files</legend>
      <div className="flex items-center gap-1">
        <span aria-hidden="true" className="text-sm font-medium">
          Files
        </span>
        <FieldHelp about="Files">
          Scripts, references and other text the instructions point to, each by its path in the folder of the skill.
        </FieldHelp>
      </div>
      {files.length > 0 && (
        <ul aria-label="Files" className="flex flex-col gap-3">
          {files.map((file, index) => {
            const number = String(index + 1);
            return (
              // A file has nothing of its own but its place: its path is being typed.
              <li key={index} className="flex flex-col gap-1.5 rounded-lg border p-3">
                <div className="flex gap-2">
                  <Input
                    name={`file-${number}-path`}
                    aria-label={`Path of file ${number}`}
                    autoComplete="off"
                    placeholder="scripts/check.sh"
                    value={file.path}
                    onChange={(event) => {
                      change(index, { path: event.target.value });
                    }}
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Remove file ${number}`}
                    onClick={() => {
                      onEdit(files.filter((_file, at) => at !== index));
                    }}
                  >
                    <Trash2Icon /> Remove
                  </Button>
                </div>
                <Textarea
                  name={`file-${number}-content`}
                  aria-label={`Content of file ${number}`}
                  autoComplete="off"
                  value={file.content}
                  onChange={(event) => {
                    change(index, { content: event.target.value });
                  }}
                  className="max-h-[30dvh] min-h-24 font-mono"
                />
              </li>
            );
          })}
        </ul>
      )}
      {files.length < MAX_SKILL_FILES && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => {
            onEdit([...files, { path: '', content: '' }]);
          }}
        >
          <PlusIcon /> Add file
        </Button>
      )}
    </fieldset>
  );
}
