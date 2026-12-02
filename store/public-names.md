# Public names – prepared, switched off

Starloom launches with private names only. A second product is built and waiting behind a switch: a **public name**,
seen by every Starloom user, one per star, at about three times the price of a private name.

## The rules that are built

- A star can have any number of private names and at most one public name.
- Someone else's public name does not block anything: anyone can still give that star a private name and share it.
- On a person's own map their own name comes first (bought or received), then the public name.
- A public name never replaces the real name. It is shown beside it, marked "Public name in Starloom".
- Only stars take public names. Constellations, planets and the Moon stay private.
- Only the name itself is public. The dedication, the sender and the photo stay on the certificate and the link.
- Every public name is checked before others see it. A name that is refused can be changed at no extra cost.
- Anyone can report a public name from the star's card.
- The buyer can change the name (it is checked again) or give it up from the certificate screen.

## What is in the app

| Piece | Where |
|---|---|
| The switch (`PUBLIC_NAMES`), products, the server's calls, a stand-in that keeps names on the device | `app/src/core/registry.ts` |
| Loading the list, finishing a claim that was paid but not confirmed | `syncPublicNames` in `app/src/core/store.ts` |
| Private / public choice on the buy screen, state note and release on the certificate screen | `app/src/ui/NamingScreens.tsx` |
| Other people's public name on a star's card and page, with "Report" | `PublicNameLine` in `app/src/ui/ObjectViews.tsx` |
| Quiet gold label in the sky (zoomed in, or when the star is selected) | `publicNamed` in `app/src/sky/SkyRenderer.ts` |
| Search by public name | `givenNames` in `app/src/ui/common.tsx` |
| Texts, English and Hebrew | keys starting `pub.` in `app/src/core/i18n` |

To try it in a development build: set the browser storage entry `starloom.publicNames.dev` to `1` and reload.
That path is compiled out of the published app.

## Before switching it on

1. **Naming server.** Implement `NameRegistry` (the calls and what each must do are described in `registry.ts`) and
   plug it in with `setNameRegistry`. The server holds a star for a few minutes while the buyer pays, checks the
   store receipt on a claim, and keeps a secret key per name so only the buyer's app can change or release it.
2. **Approving names.** Decide who checks new names and how fast (the app says "usually up to a day"), and where
   reports arrive. An automatic word filter first, then a person.
3. **Store products** (do not create them before then):

   | Product id | Type | Price |
   |---|---|---|
   | `starloom_public_faint` | Consumable | $14.99 |
   | `starloom_public_bright` | Consumable | $29.99 |
   | `starloom_public_famous` | Consumable | $59.99 |

4. **Store forms.** Public names are user-generated content. Change that answer to "Yes" in Apple's age rating and
   Google's content rating, and describe the check and the report button in the review notes. The privacy forms
   already list the name as "other user content"; add that public names are shown to other users.
5. **Terms.** Add the section below to `app/public/terms.html` (after a lawyer has read it), and one line to the
   privacy policy saying a public name is shown to every user.
6. **Listing.** Add public names to the store description.
7. Set `PUBLIC_NAMES = true`.

Not built yet: turning an existing private name into a public one for the difference in price. It needs three more
store products, since the stores cannot charge a computed difference.

## Draft terms section

English:

> **Public names.** A public name is shown beside the star's real name to everyone who uses Starloom. A star can
> have one public name at a time.
>
> - A public name is a label inside Starloom. Like every Starloom name it is not an official astronomical name, and
>   it gives no ownership of the star and no other right in it. "One per star" is a rule of the app, not a right
>   over the star.
> - Other people can still give the same star private names of their own.
> - Every public name is checked before it is shown to others, and it can be removed later if it turns out to break
>   the name rules. If your name is not approved, you can choose another one at no extra cost.
> - Only the name is public. The dedication, the sender's name and the photo stay on the certificate and in the
>   link you share.
> - A public name stays for as long as Starloom's naming service operates. You can change it or give it up at any
>   time from the certificate screen. A name you give up is not refunded, and the star becomes free for someone else.

Hebrew:

> **שמות ציבוריים.** שם ציבורי מופיע לצד השם האמיתי של הכוכב אצל כל מי שמשתמש ב־Starloom. לכל כוכב יכול להיות שם
> ציבורי אחד בכל רגע.
>
> - שם ציבורי הוא כינוי בתוך Starloom. כמו כל שם ב־Starloom, הוא לא שם אסטרונומי רשמי, והוא לא מקנה בעלות על
>   הכוכב ולא שום זכות אחרת בו. ״שם אחד לכוכב״ הוא כלל של האפליקציה, לא זכות על הכוכב.
> - אנשים אחרים עדיין יכולים לתת לאותו כוכב שמות פרטיים משלהם.
> - כל שם ציבורי נבדק לפני שהוא מוצג לאחרים, ואפשר להסיר אותו גם אחר כך אם מתברר שהוא מפר את כללי השמות. אם השם
>   שלכם לא אושר, תוכלו לבחור שם אחר בלי תשלום נוסף.
> - רק השם עצמו ציבורי. ההקדשה, שם השולח והתמונה נשארים בתעודה ובקישור שאתם משתפים.
> - שם ציבורי נשאר כל עוד שירות השמות של Starloom פועל. אפשר לשנות אותו או לוותר עליו בכל רגע ממסך התעודה. על
>   שם שוויתרתם עליו לא מקבלים החזר, והכוכב מתפנה למישהו אחר.
