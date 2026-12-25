import type { Harnesses } from '@cortex/protocol';

import { HarnessList } from '~/components/harness-list';
import { WelcomePicture } from '~/components/pictures';

/** The welcome while there is nothing a thread could run on. It goes by itself: once a login works, the welcome proper is there. */
export function FirstSetup({ harnesses }: { readonly harnesses: Harnesses }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 p-4 sm:p-6">
        <div className="flex flex-col items-center gap-2 text-center text-balance">
          <div className="w-44">
            <WelcomePicture />
          </div>
          <h1 className="text-xl font-medium tracking-tight">Welcome to Cortex</h1>
          <p className="text-sm text-muted-foreground">
            Agents run on Claude or Codex. Set up one of these runners to start. You can add the other at any time in the settings.
          </p>
        </div>
        <HarnessList harnesses={harnesses} />
      </div>
    </div>
  );
}
