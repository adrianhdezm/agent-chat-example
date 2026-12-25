import { GraduationCapIcon } from 'lucide-react';
import { Link } from 'react-router';

import type { Skill } from '@cortex/protocol';

import { Badge } from '~/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { describeSkill } from '~/helpers/skill.helper';
import { t } from '~/i18n/i18n';
import { pathOfSkill } from '~/paths';

/** A skill at a glance. All of it leads to the skill's own page. */
export function SkillCard({ skill }: { readonly skill: Skill }) {
  return (
    <Card className="relative h-full transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <GraduationCapIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          {/* Stretched over the card, so that a click anywhere is one on the link. */}
          <Link to={pathOfSkill(skill.id)} className="truncate font-mono outline-none after:absolute after:inset-0">
            {skill.name}
          </Link>
        </CardTitle>
        <CardDescription>{describeSkill(skill)}</CardDescription>
        {skill.invocableBy !== 'anyone' && (
          <CardAction>
            <Badge variant="outline">{skill.invocableBy === 'agent' ? t('skills.agentOnly') : t('skills.userOnly')}</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <p className="line-clamp-3 wrap-anywhere text-muted-foreground">{skill.description}</p>
      </CardContent>
    </Card>
  );
}
