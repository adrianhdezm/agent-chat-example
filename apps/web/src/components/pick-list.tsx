import { useId } from 'react';

/** One of what there is to pick from. */
export interface Pickable {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

interface PickListProps {
  /** The name of its fields in the form. */
  readonly name: string;
  readonly items: readonly Pickable[];
  readonly pickedIds: readonly string[];
  /** Given the ids of what is picked by then, in the order of the items, and without one that is gone since. */
  readonly onPick: (pickedIds: readonly string[]) => void;
}

/** A list to pick any number from. The whole row picks an item, which goes by its name alone, with what it is as its description. */
export function PickList({ name: fieldName, items, pickedIds, onPick }: PickListProps) {
  const listId = useId();
  return (
    <ul className="flex max-h-[40dvh] flex-col divide-y overflow-y-auto rounded-lg border">
      {items.map(({ id, name, description }) => (
        <li key={id}>
          <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-3 py-2 hover:bg-muted/50">
            <input
              type="checkbox"
              name={fieldName}
              value={id}
              checked={pickedIds.includes(id)}
              onChange={(event) => {
                const isPicked = (itemId: string): boolean => (itemId === id ? event.target.checked : pickedIds.includes(itemId));
                onPick(items.filter((item) => isPicked(item.id)).map((item) => item.id));
              }}
              aria-labelledby={`${listId}-${id}-name`}
              aria-describedby={`${listId}-${id}-description`}
              className="row-span-2 mt-1 size-4 accent-primary"
            />
            <span id={`${listId}-${id}-name`} className="truncate font-mono text-sm">
              {name}
            </span>
            <span id={`${listId}-${id}-description`} className="line-clamp-2 text-sm wrap-anywhere text-muted-foreground">
              {description}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
