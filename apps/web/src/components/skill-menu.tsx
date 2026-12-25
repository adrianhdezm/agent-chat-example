import { cn } from 'cn';
import { useEffect, useRef } from 'react';

import type { ThreadSkill } from '@cortex/protocol';

import { t } from '~/i18n/i18n';

interface SkillMenuProps {
  /** Named by the message box, which says which option is marked: `<id>-<index>`. */
  readonly id: string;
  readonly skills: readonly ThreadSkill[];
  readonly markedIndex: number;
  readonly onPick: (index: number) => void;
}

/**
 * The skills a message can call, over the message box, while a name is being typed there. The box keeps the focus and the keys, and
 * says which skill is marked: here a skill is only shown, and picked with the pointer.
 */
export function SkillMenu({ id, skills, markedIndex, onPick }: SkillMenuProps) {
  const listRef = useRef<HTMLUListElement>(null);

  // Scrolled by hand, and only in here: `scrollIntoView` would move the messages behind it too.
  useEffect(() => {
    const list = listRef.current;
    const marked = list?.children[markedIndex];
    if (!list || !(marked instanceof HTMLElement)) {
      return;
    }
    const bottom = marked.offsetTop + marked.offsetHeight;
    if (marked.offsetTop < list.scrollTop) {
      list.scrollTop = marked.offsetTop;
    } else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight;
    }
  }, [markedIndex]);

  return (
    <ul
      ref={listRef}
      id={id}
      role="listbox"
      aria-label={t('common.skills')}
      className="absolute bottom-full left-0 z-10 mb-2 max-h-60 w-full max-w-md overflow-y-auto rounded-xl bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10"
    >
      {skills.map(({ name, description }, index) => (
        <li
          key={name}
          id={`${id}-${String(index)}`}
          role="option"
          // Named by its name alone, with what it does as its description.
          aria-labelledby={`${id}-${String(index)}-name`}
          aria-describedby={`${id}-${String(index)}-description`}
          aria-selected={index === markedIndex}
          // Before the box would lose the focus to it, and the caret with it.
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(index);
          }}
          className={cn('flex cursor-pointer flex-col rounded-lg px-2 py-1.5', index === markedIndex && 'bg-accent text-accent-foreground')}
        >
          <span id={`${id}-${String(index)}-name`} className="truncate font-mono">
            /{name}
          </span>
          <span id={`${id}-${String(index)}-description`} className="truncate text-muted-foreground">
            {description}
          </span>
        </li>
      ))}
    </ul>
  );
}
