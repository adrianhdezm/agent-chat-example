import { formatNumber } from '~/i18n/format';
import { t } from '~/i18n/i18n';

interface DiffCountsProps {
  readonly additions: number;
  readonly deletions: number;
}

/** How many lines were added and taken out, without the one there is none of. */
export function DiffCounts({ additions, deletions }: DiffCountsProps) {
  return (
    <span className="shrink-0 space-x-1.5 text-xs tabular-nums">
      {additions > 0 && (
        <span className="text-success">
          <span className="sr-only">{t('changes.linesAdded')} </span>
          <span aria-hidden="true">+</span>
          {formatNumber(additions)}
        </span>
      )}
      {deletions > 0 && (
        <span className="text-destructive">
          <span className="sr-only">{t('changes.linesRemoved')} </span>
          <span aria-hidden="true">−</span>
          {formatNumber(deletions)}
        </span>
      )}
    </span>
  );
}
