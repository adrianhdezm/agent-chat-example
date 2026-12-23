import { type ComponentProps, type KeyboardEvent, type RefObject, useReducer } from 'react';

import type { ThreadSkill } from '@cortex/protocol';

import { type SkillMention, callSkill, matchSkills, mentionAt } from '~/helpers/skill-mention.helper';
import { usePlacedCaret } from '~/hooks/use-placed-caret';

/** What the menu keeps: where the caret is, and what was done about the name being typed, which is named by where it is and what it says. */
export interface SkillMenuState {
  readonly caret: number;
  /** The name being typed that the menu was closed on: it stays closed until that changes. */
  readonly dismissed: string | null;
  /** Which skill is marked, for the name being typed it was marked for: another starts at the first. */
  readonly marked: { readonly mention: string; readonly index: number } | null;
}

export type SkillMenuAction =
  | { readonly type: 'caret_moved'; readonly caret: number }
  | { readonly type: 'marked'; readonly mention: string; readonly index: number }
  | { readonly type: 'dismissed'; readonly mention: string };

export const closedSkillMenu: SkillMenuState = { caret: 0, dismissed: null, marked: null };

export function skillMenuReducer(state: SkillMenuState, action: SkillMenuAction): SkillMenuState {
  switch (action.type) {
    case 'caret_moved':
      return { ...state, caret: action.caret };
    case 'marked':
      return { ...state, marked: { mention: action.mention, index: action.index } };
    case 'dismissed':
      return { ...state, dismissed: action.mention };
  }
}

/** What the menu shows of what it keeps, for the text in the box and the skills there are. */
export interface SkillMenuView {
  readonly caret: number;
  /** The name being typed at the caret, and what names it among the others typed in the box; none when there is none. */
  readonly typed: SkillMention | null;
  readonly mention: string | null;
  /** The skills that fit what was typed, the best first. */
  readonly options: readonly ThreadSkill[];
  /** Whether a name is being typed that some skill fits, and the menu was not closed on it. */
  readonly isOpen: boolean;
  readonly markedIndex: number;
}

export function skillMenuView(state: SkillMenuState, text: string, skills: readonly ThreadSkill[]): SkillMenuView {
  const caret = Math.min(state.caret, text.length);
  const typed = mentionAt(text, caret);
  const mention = typed === null ? null : `${String(typed.start)}:${typed.query}`;
  const options = typed === null ? [] : matchSkills(skills, typed.query);
  const isOpen = mention !== null && options.length > 0 && state.dismissed !== mention;
  const markedIndex = state.marked?.mention === mention ? Math.min(state.marked.index, options.length - 1) : 0;
  return { caret, typed, mention, options, isOpen, markedIndex };
}

interface SkillMenuOptions {
  /** The id of the menu, which the box names. */
  readonly id: string;
  /** What is in the message box. */
  readonly text: string;
  /** The skills a message of the thread can call. */
  readonly skills: readonly ThreadSkill[];
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  /** Called with the text as it is typed, and once a skill is picked. */
  readonly onChange: (text: string) => void;
}

export interface SkillMenu extends Pick<SkillMenuView, 'isOpen' | 'options' | 'markedIndex'> {
  /** What the box has for the menu: what names the menu and the skill that is marked, and what follows the text and the caret. */
  readonly inputProps: Pick<
    ComponentProps<'textarea'>,
    'aria-autocomplete' | 'aria-controls' | 'aria-activedescendant' | 'onChange' | 'onSelect' | 'onBlur'
  >;
  readonly pick: (index: number) => void;
  /** Takes a key while the menu is open: the arrows mark a skill, Enter and Tab pick it, Escape closes the menu. Whether it took it. */
  readonly handleKeyDown: (event: KeyboardEvent) => boolean;
}

/**
 * The menu of skills of the message box: it opens when a `/` starts a word, lists the skills whose name what follows is in, and
 * puts the one that is picked in the text, with the caret after it. The box keeps the focus, and the keys, throughout.
 */
export function useSkillMenu({ id, text, skills, inputRef, onChange }: SkillMenuOptions): SkillMenu {
  const [state, dispatch] = useReducer(skillMenuReducer, closedSkillMenu);
  const placeCaret = usePlacedCaret(inputRef, text);
  const { caret, typed, mention, options, isOpen, markedIndex } = skillMenuView(state, text, skills);

  const pick = (index: number): void => {
    const skill = options[index];
    if (typed !== null && skill) {
      const called = callSkill(text, caret, typed, skill.name);
      placeCaret(called.caret);
      onChange(called.text);
      dispatch({ type: 'caret_moved', caret: called.caret });
    }
  };

  const handleKeyDown = (event: KeyboardEvent): boolean => {
    // With Shift, Enter is a new line and Tab leaves the box, as without the menu.
    if (!isOpen || mention === null || event.shiftKey) {
      return false;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step !== undefined) {
      dispatch({ type: 'marked', mention, index: (markedIndex + step + options.length) % options.length });
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      pick(markedIndex);
    } else if (event.key === 'Escape') {
      dispatch({ type: 'dismissed', mention });
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  };

  return {
    isOpen,
    options,
    markedIndex,
    inputProps: {
      'aria-autocomplete': skills.length === 0 ? undefined : 'list',
      'aria-controls': isOpen ? id : undefined,
      'aria-activedescendant': isOpen ? `${id}-${String(markedIndex)}` : undefined,
      // With the text, so that the menu is right as soon as it is typed.
      onChange: (event) => {
        dispatch({ type: 'caret_moved', caret: event.target.selectionStart });
        onChange(event.target.value);
      },
      // The caret also moves with the arrows and the pointer, which change no text.
      onSelect: (event) => {
        dispatch({ type: 'caret_moved', caret: event.currentTarget.selectionStart });
      },
      onBlur: () => {
        if (mention !== null) {
          dispatch({ type: 'dismissed', mention });
        }
      }
    },
    pick,
    handleKeyDown
  };
}
