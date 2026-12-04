# AURA ERP: how every page looks and feels

All modules are one app. A manager who moves from Procurement to Accounts, Forecasting or Vendor Discovery should not notice that different people built them.

**The rule: reuse our parts, don't draw your own version of them.**

Look at these first:
- `frontend/src/pages/Dashboard.jsx`: the overview page
- `frontend/src/modules/procurement/pages/tabs/RequestsTab.jsx`: a normal working page
- `docs/design/ExamplePage.jsx`: a small page to copy and start from. It runs as it is.

If you have the purple "Finnova" picture, it is only where the idea came from. When the picture and our code differ, follow our code. Don't copy its name, logo, dollar signs, faces or photos.

## 1. Font

**Urbanist** (`@fontsource-variable/urbanist`). It is already installed and loaded for the whole app. Don't import or set any other font.

| Text | Classes |
|---|---|
| Page title | `text-3xl md:text-[2.5rem] font-bold tracking-tight leading-none` (use `PageHead`) |
| Card title | `text-lg font-bold` or `text-xl font-bold tracking-tight` |
| Big number | `text-[1.75rem]` or larger, `font-bold tracking-tight tabular-nums` |
| Normal text | 15px, `text-ink-900` or `text-ink-600` |
| Small text | `text-[13px]` or `text-sm`, `text-ink-500` |

Normal sentence case everywhere. No ALL CAPS labels.

## 2. Colours

They are in `frontend/tailwind.config.js`. Use the names, not new hex codes.

| What | Class | Hex |
|---|---|---|
| Behind every page | `bg-page` | `#f1f0fb` |
| Cards | `bg-white` | `#ffffff` |
| Dark board, menu, main text | `ink-900` | `#1a1c2f` |
| Quiet text | `ink-500` | `#68668a` |
| Thin lines | `ink-100`, `ink-200` | `#eeecf8`, `#dfdcf0` |
| Main purple | `iris-600` | `#5546e0` |
| Lighter purple | `iris-500`, `iris-300` | `#7164ea`, `#b3a9fb` |
| Main button, chosen item | `bg-gradient-to-r from-iris-600 to-iris-500` | |
| Bright purple panel | `bg-gradient-to-br from-[#5b50d3] to-[#6a5fdb]` | |
| The one bar that stands out | `from-[#f2b35d] to-[#e9973c]` | |

Colours that mean something: `emerald` = good or done, `amber` = waiting or low, `rose` = problem, `sky` = moving along. Use them only for that, and always with a word next to them.

Don't use `blue-*`, `indigo-*`, `slate-*` or `gray-*` in new pages. Some older pages still have them: change them when you redo the page.

## 3. Shapes and space

- Very round corners: big boards `rounded-[30px]`, cards `rounded-[26px]` or `rounded-3xl`, rows and tiles `rounded-[20px]`, inputs `rounded-2xl`, buttons and labels `rounded-full`.
- Cards are white on the lavender page, with almost no border or shadow.
- Space between cards `gap-3` or `gap-4`, between parts of the page `mb-5`, inside cards `p-5` or `p-6`.
- One dark board per page. It is the main thing on the page, so don't make everything dark or purple.

## 4. Ready parts: import these

```js
import { Button, Card, Drawer, Section, DetailList, Table, Field, inputClass, StatusBadge, Notice, ErrorNote, LoadState, EmptyBlock } from '@/modules/procurement/components/ui';
import { PageHead, StatRow, StatCard, Bars, Area, Split, Ring, Board, FilterPills, PanelHead, Tiles, Journey, PanelFoot, PanelButton, Avatar } from '@/modules/procurement/components/board';
import { inr, inrWhole, num, date, shortDate, dueText } from '@/modules/procurement/utils/format';
```

| You need | Use |
|---|---|
| Title, one line under it, main button on the right | `PageHead` |
| 3 or 4 important numbers on top | `StatRow` + `StatCard`, with a small chart inside: `Bars`, `Area` or `Split` |
| The main list | `Board`: dark board, list on the left, the chosen row in the purple panel on the right |
| Filters | `FilterPills`, with counts |
| Inside the purple panel | `PanelHead`, `Tiles`, `Journey` (the steps), `PanelFoot`, `PanelButton` |
| Full details, or a form | `Drawer` from the right, with `Section`, `DetailList`, `Field` + `inputClass` |
| A plain table (history, bill lines) | `Card` + `Table` |
| A status | `StatusBadge` (add `dark` on the dark board) |
| Loading, error, nothing there | `LoadState`, or `EmptyBlock` |
| A product, supplier or person | `Avatar` (coloured initials) |
| Icons | `lucide-react`, 16 to 20 px |

- Put your page inside `<div className="procurement">`. The name is old, but it carries the font size, focus ring and the shape of the board's filter strip.
- Several screens in one module? Copy the dark rounded tab bar from `ProcurementPage.jsx`.
- These files are shared. Don't change them for one page. If something is missing, build it in your own module from the same colours and shapes, or ask Rhea.

## 5. How it should feel

1. **One job per screen.** The title says what it is, and one purple button is the main thing to do.
2. **The order of a page:** title, number cards, dark board, then extra white cards.
3. **Say what comes next.** "Next: pick the top 3 suppliers." is better than only "Pending".
4. **Details open from the right** and the page behind goes dark. Esc, the X and a click on the dark part close it. No popups in the middle for details or forms.
5. **Ask before anything that can't be undone.** Tell the person when it is saved.
6. **Plain words.** Short labels a store manager uses. No technical names, no IDs where a name works, no long help texts.
7. **Never a blank or broken page.** Always handle loading, nothing there, and an error with words that help.
8. **Real numbers only.** If there is no data yet, say so. Demo numbers must be marked in the code.
9. **Small movement only.** Add the class `rise` to cards that appear. Nothing bounces or spins for fun.
10. **Phones too.** It must work at 390 px wide, with nothing running off the side.

The person using the app is the **Manager**, never "Administrator". Money is in rupees the Indian way (₹3,42,850), dates like "9 Dec".

## 6. What makes it look wrong

- another font, another purple, or blue buttons
- square corners, grey borders around everything, heavy shadows
- a different menu, top bar or background (the app already gives you these: build only the middle)
- emojis as icons, stock photos, glowing or glass effects
- cards inside cards inside cards, or six cards that all look the same
- adding a UI library such as MUI, Bootstrap, Ant or shadcn

## 7. Check before you push

- [ ] Open your page, then Procurement, then the Dashboard. They look like one app.
- [ ] No `blue-`, `indigo-`, `slate-` or `gray-` classes in your new files
- [ ] Looks right at 1280 px and 390 px
- [ ] Loading, empty and error all look right
- [ ] Everything works with the keyboard, and Esc closes the drawer
- [ ] `npm run build` in `frontend/` passes
