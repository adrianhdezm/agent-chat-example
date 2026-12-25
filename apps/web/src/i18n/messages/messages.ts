import type { en } from '~/i18n/messages/en';

/** The same texts as another language has them: each of them, by the same keys. */
type Translated<Texts> = { readonly [Key in keyof Texts]: Texts[Key] extends string ? string : Translated<Texts[Key]> };

/** What every language has to say: a text that one lacks does not compile. */
export type Messages = Translated<typeof en>;
