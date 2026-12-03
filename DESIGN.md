---
name: Liminal Bloom
description: A working drawing for the shop floor: paper, ink lines, measured grids, and one marker colour for what needs attention.
colors:
  paper: "oklch(96.3% 0.012 79.8)"
  paper-raised: "oklch(97.7% 0.010 81.8)"
  ink: "oklch(23.6% 0.013 61.9)"
  ink-muted: "oklch(23.6% 0.013 61.9 / 0.7)"
  line: "oklch(23.6% 0.013 61.9 / 0.2)"
  line-subtle: "oklch(23.6% 0.013 61.9 / 0.1)"
  line-strong: "oklch(62% 0.013 61.9)"
  saffron: "oklch(80.7% 0.147 87.4)"
  saffron-deep: "oklch(45.6% 0.087 83.5)"
  on-saffron: "oklch(23.6% 0.013 61.9)"
  sage: "oklch(40% 0.08 150)"
  sage-tint: "oklch(93% 0.04 150)"
  brick: "oklch(45% 0.13 30)"
  brick-tint: "oklch(93% 0.04 30)"
  brick-fill: "oklch(45% 0.13 30)"
  on-brick: "oklch(97.7% 0.010 81.8)"
  dusty-blue: "oklch(42% 0.08 250)"
  dusty-blue-tint: "oklch(93% 0.03 250)"
  away-amber: "oklch(55% 0.13 75)"
  scrim: "oklch(23.6% 0.013 61.9 / 0.4)"
  zone-1: "oklch(90% 0.04 150)"
  zone-2: "oklch(90% 0.04 250)"
  zone-3: "oklch(90% 0.04 30)"
  zone-4: "oklch(90% 0.05 75)"
  zone-5: "oklch(90% 0.04 300)"
  zone-6: "oklch(90% 0.04 200)"
  zone-7: "oklch(90% 0.04 120)"
  zone-8: "oklch(90% 0.04 0)"
  peer-1: "oklch(48% 0.16 255)"
  peer-2: "oklch(48% 0.16 305)"
  peer-3: "oklch(48% 0.10 195)"
  peer-4: "oklch(48% 0.16 350)"
  peer-5: "oklch(48% 0.12 150)"
  peer-6: "oklch(48% 0.14 45)"
typography:
  headline:
    fontFamily: "Allo, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Allo, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  title-phone:
    fontFamily: "Allo, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.55
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Allo, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-strong:
    fontFamily: "Allo, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.5
  body-small:
    fontFamily: "Allo, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Allo, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  figure:
    fontFamily: "DM Mono, monospace"
    fontWeight: 400
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  sheet: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  target: "44px"
components:
  button-primary:
    backgroundColor: "{colors.saffron}"
    textColor: "{colors.on-saffron}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    size: "44px"
  button-danger:
    backgroundColor: "{colors.brick-fill}"
    textColor: "{colors.on-brick}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-quiet-danger:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.brick}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  input:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  card-compact:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "16px"
  dialog:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  bottom-sheet:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
  segmented-control:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.body-small}"
    rounded: "{rounded.lg}"
    padding: "2px"
  segmented-control-selected:
    backgroundColor: "{colors.saffron}"
    textColor: "{colors.on-saffron}"
    rounded: "{rounded.md}"
    height: "44px"
  tab-bar:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    height: "56px"
  tab-bar-current:
    textColor: "{colors.saffron-deep}"
  side-nav-current:
    backgroundColor: "{colors.saffron}"
    textColor: "{colors.on-saffron}"
    typography: "{typography.body-small}"
    rounded: "{rounded.sm}"
    height: "44px"
  menu-item:
    textColor: "{colors.ink}"
    typography: "{typography.body-small}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "44px"
  status-badge-ok:
    backgroundColor: "{colors.sage-tint}"
    textColor: "{colors.sage}"
    typography: "{typography.body-small}"
    rounded: "{rounded.full}"
  status-badge-danger:
    backgroundColor: "{colors.brick-tint}"
    textColor: "{colors.brick}"
    typography: "{typography.body-small}"
    rounded: "{rounded.full}"
  status-badge-info:
    backgroundColor: "{colors.dusty-blue-tint}"
    textColor: "{colors.dusty-blue}"
    typography: "{typography.body-small}"
    rounded: "{rounded.full}"
  planogram-tile:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
  fold-row:
    textColor: "{colors.ink}"
    typography: "{typography.body-small}"
    height: "44px"
  toast:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: Liminal Bloom

## Overview

**Creative North Star: "The Floor Plan"**

Liminal Bloom looks like a working drawing for the shop floor: warm paper, ink lines, measured grids, and one marker colour for what needs attention. The store map and the planogram grid are drawings in the literal sense (ink outlines on paper, muted zone washes, dashed outlines for selection and trouble), and the rest of the app is the margin around them, kept in the same ink-on-paper register. Light and dark themes are both first-class: dark is the same drawing on a warm-black sheet, not a different style.

The feel of every control is **"Sturdy and plain"**: built for a shift on the floor. Targets are big (44 px at every size), states are obvious (a check as well as colour, never colour alone), and nothing is there for flourish. Saffron is the marker pen. It marks the one primary action and the current selection, and nothing else; status colours (sage, brick, dusty blue) are muted and warm, and always travel with a word or an icon.

The system is flat. Depth comes from two paper tones (`paper` then `paper-raised`), 1 px warm lines, and a scrim behind overlays. Type is Allo for everything readable and DM Mono for monospace figures. Motion is short CSS only, behind `motion-safe:`, so reduced-motion users get instant state changes.

**Key Characteristics:**
- Warm paper and warm-black ink; one saffron marker colour.
- Flat on the page: tone and 1 px lines carry depth; only floating layers cast a shadow.
- 44 x 44 px minimum targets at every screen size; icon-first actions with name tooltips.
- Status always paired with a word or icon; selection marked by a check as well as saffron, never by a change of weight.
- Two typefaces: Allo (all text) and DM Mono (monospace figures only).
- Mobile first: the phone layout is the base, tablet and desktop only add.
- Colours come from role-named tokens with a light and a dark value; no literals, no `dark:` twins for colour.

## Colors

A restrained warm-neutral palette (paper, ink, lines) with a single saffron accent, muted status hues, and pale wash families for map zones and collaborator marks. Values below are the light theme and are canonical in OKLCH in the frontmatter; dark-theme values live in `.impeccable/design.json` (`colorMeta.*.dark`) and in `app/globals.css`.

### Primary
- **Saffron** (`saffron`, `--brand`): The one marker colour. The primary button fill, the current selection (selected segment, current side-nav item, the ring around a selected planogram tile, a selected map shape's dashed outline) and the brand mark. Always carries dark `on-saffron` text. Never a status.
- **Deep Saffron** (`saffron-deep`, `--brand-strong`): The dark golden-olive variant for saffron-coloured text and thin lines that must stay readable on paper in light mode, such as the current phone tab's label and top rule. In dark mode it becomes Saffron itself, because the deep value would vanish on the dark sheet.
- **Saffron Label Ink** (`on-saffron`, `--on-brand`): Warm-black text on a saffron fill, in both themes.

### Secondary (status, muted and warm)
- **Sage** (`sage`, `--ok`) on **Sage Tint** (`sage-tint`): In stock, success, Online presence.
- **Brick** (`brick`, `--danger`) on **Brick Tint** (`brick-tint`): Sold out, errors, validation, Do not disturb, destructive text. **Brick Fill** (`brick-fill`, `--danger-fill`) with **Brick Label** (`on-brick`, `--on-danger`) is the filled destructive button.
- **Dusty Blue** (`dusty-blue`, `--info`) on **Dusty Blue Tint** (`dusty-blue-tint`): On sale, informational.
- **Away Amber** (`away-amber`, `--away`): The Away presence dot only; it differs from the others in shape too.

### Tertiary (map and collaboration families)
- **Zone washes** (`zone-1` to `zone-8`): eight pale fills at one lightness (90%) on hues sage, blue, clay, ochre, lilac, teal, moss and rose. They colour store-map zones so ink labels read on all of them; in dark mode they become deep fills (34%) under cream ink.
- **Peer marks** (`peer-1` to `peer-6`): six mid-tone outline and initials colours (blue, violet, teal, magenta, green, orange) for other people's marks on the planogram editor. They are deliberately never saffron or ink, which belong to the app's own selection.

### Neutral
- **Warm Paper** (`paper`, `--surface`): The page background and the inside of a planogram tile. Dark: a warm near-black sheet.
- **Raised Paper** (`paper-raised`, `--raised`): Anything above the page: cards, inputs, dialogs, sheets, menus, the tab bar, the side nav. A touch lighter than paper in light mode; in dark mode it is the warm-black ink value, lifted from the darker sheet.
- **Warm-Black Ink** (`ink`, `--ink`): Body text, map outlines, the focus ring. In dark mode it becomes cream paper.
- **Ink Muted** (`ink-muted`, `--ink-muted`): Ink at 70%: secondary text, idle nav, hints.
- **Pencil Line** (`line`, `--line`): Ink at 20%: borders on menus, popovers and tile outlines.
- **Control Line** (`line-strong`, `--line-strong`): An opaque warm grey that reaches 3:1 on paper and raised paper in both themes: borders on inputs, checkboxes and secondary buttons.
- **Faint Line** (`line-subtle`, `--line-subtle`): Ink at 10%: dividers, card and dialog borders, hover fill on menu rows.
- **Scrim** (`scrim`, `--scrim`): Warm-black at 40% behind dialogs and sheets; stays dark in both themes (60% in dark).

### Named Rules
**The One Marker Rule.** Saffron means "this is the action" or "this is selected", never anything else. It is not a status, not decoration, and not a text colour (use `saffron-deep` for that).

**The Word And Icon Rule.** A status colour never stands alone: every ok, danger or info mark carries a word or an icon. Selection adds a check or weight to its saffron.

**The Tokens Not Literals Rule.** Colour comes from a role-named token written once with a light and a dark value (`bg-surface text-ink`). No hex in the app, no Tailwind palette colours, no `dark:` class for colour. A new token is added to `:root`, `.dark` and `@theme inline` together.

## Typography

**Display Font:** Allo (variable "Friendly" cut, weights 100 to 900, self-hosted, OFL)
**Body Font:** Allo
**Label/Mono Font:** DM Mono (weights 400 and 500, self-hosted), for monospace figures only

**Character:** Allo is friendly and legible at small sizes (its optical size follows the font size), which suits a phone read at arm's length mid-shift. DM Mono gives counts and prices a ledger-like column feel.

### Hierarchy
- **Headline** (600, 1.875rem, 1.2, -0.025em): The page title from tablet up.
- **Title** (600, 1.25rem, 1.4, -0.025em): Dialog and sheet titles. The phone page title in the top bar is 600 at 1.125rem.
- **Body** (400, 1rem, 1.5): Default text and every input (16 px so iOS never zooms a field). Medium weight (500) for button labels and row titles.
- **Body Small** (400, 0.875rem, 1.43): Field labels, hints, menu items, status badges, secondary lines.
- **Label** (500 when current, 0.75rem, 1.33): Tab-bar and rail labels, tile names.
- **Figure** (DM Mono, 400): Counts and prices in the product sheet and price summary.

### Named Rules
**The Two Faces Rule.** Allo for all text, DM Mono only for monospace figures. No system or third typeface.

**The Steady Figures Rule.** Numbers that change in place use `tabular-nums` so they do not jitter; existing DM Mono uses stay as they are.

## Layout

Mobile first: unprefixed classes are the phone layout, and `md:` and `lg:` only add. The shell has three forms, all rendered and chosen by CSS so the right one paints first: under 768 px each page's header is a sticky top bar (back, title, search, avatar) with a fixed bottom tab bar of five destinations (Hub, Products, Layout, Planograms, Store); from 768 px an 80 px icon rail with labels; from 1024 px a 240 px sidebar. Page content sits in a main area padded 16 px on the phone (with 112 px at the bottom to clear the tabs) and 32 px horizontally from 768 px; each page sets its own width, reading pages a column and the map the full area.

Spacing follows Tailwind's 4 px base; the repeated steps are 8, 12, 16 and 24 px (gaps, field and card padding). Every interactive element is at least 44 x 44 px; a half-foot planogram tile is smaller than that, so its resize handles and corner buttons put their 44 px targets outside or beside it. Overlays are bounded: dialogs are 28rem wide (80rem for Compare) and at most 85% of the viewport height; bottom sheets are at most 32rem wide and 85% tall.

## Elevation & Depth

Flat on the page, lifted only when floating. Surfaces in the page are flat at rest and depth is conveyed by tonal layering (`paper` page, `paper-raised` for anything above it), 1 px warm lines (`line-subtle` for containers, `line-strong` for controls) and the scrim behind overlays. Cards carry a border and no shadow. Selection is shown with a saffron ring or dashed outline, trouble with a brick dashed outline, never with a lift.

Floating layers are the one exception (proposal §5.5, "floating things get a shadow"; cards do not float): dialog, bottom sheet, peek panel, menus, popovers, toasts and the planogram corner discs use Tailwind's shadow scale (`shadow-sm` to `shadow-2xl`) to sit above the page.

### Named Rules
**The Flat Floor Rule.** Nothing on the page casts a shadow. Depth comes from the `paper` to `paper-raised` step, a 1 px warm line and the scrim; a shadow belongs only to a layer that floats above the page.

## Shapes

Small, practical corners, never pill-shaped controls. Buttons, inputs, menu items and nav items use a 4 px radius; planogram tiles and the inner segment of a segmented control use 6 px; cards, dialogs, menus, toasts and the segmented control's frame use 8 px; bottom sheets and the peek panel round only their top corners at 16 px. Fully round (9999 px) is reserved for status badges, the sheet grab handle and the planogram corner discs. Borders are 1 px `line-strong`, `line` or `line-subtle`; strong states use 2 px (tile status borders) or a 2 px to 3 px ring. Map fixtures are ink-outlined rectangles (2 px corner), circles and curved bands drawn with non-scaling strokes. Selection is a dashed outline (8 4), a problem is a dashed brick outline (6 4).

## Components

Sturdy and plain: big targets, obvious states, no flourish. There are no hover colour changes on buttons (the product is touch-first); state is carried by focus, selection, pressed and disabled treatments.

### Buttons
- **Shape:** 4 px radius, at least 44 px tall (`min-h-11`), 16 px horizontal padding, 8 px gap between icon and label; the icon-only button is a 44 px square.
- **Primary:** Saffron fill, `on-saffron` text, medium weight. The page's one main action.
- **Secondary:** Raised paper fill, 1 px `line-strong` border, ink text.
- **Ghost:** No fill, ink text, 4 px offset underline.
- **Danger:** Brick Fill with Brick Label text; disabled it turns to a brick tint with brick text and a border. **Quiet danger:** raised paper, `line-strong` border, brick text, for a destructive action that is not the page's main one.
- **Focus:** 2 px solid ink outline, 2 px offset, on every control. **Disabled:** 60% opacity (not on filled danger). **Loading:** a spinning loader icon plus a word naming the work, `aria-busy`.
- **Icon-only:** needs an accessible name, which is also a tooltip; on touch a ~500 ms hold shows the name without firing it. Icons are Lucide, stroke 1.75, 20 px (16 px inside small discs).

### Close button
One shared ghost 44 px icon button with an X and the name "Close", top-right of a title row. Dialogs, sheets, panels and toasts all use it; a non-close action (cancel, decline, remove) takes its own icon.

### Inputs / Fields
- **Style:** 44 px tall, raised paper fill, 1 px `line-strong` border, 4 px radius, 12 px side padding, 16 px text. The label is always visible above the field (14 px ink); a hint or error sits below at 14 px, linked to the field.
- **Focus:** 2 px ink outline, 2 px offset. **Error:** the border turns brick and the message is brick text. The browser's search clear control is redrawn in ink on a 44 px target.

### Navigation
- **Phone tab bar:** fixed bottom, raised paper, 1 px faint top border, five equal tabs at least 56 px tall with a 20 px icon over a 12 px label. The current tab has a 2 px saffron top rule and deep-saffron label; idle tabs are ink-muted with a transparent rule.
- **Tablet rail (80 px) and desktop sidebar (240 px):** raised paper with a faint right border. The current item is a saffron fill with `on-saffron` medium text; idle items are ink-muted. Sidebar items are 44 px tall with 12 px padding and a 4 px radius.
- **Page header:** sticky raised-paper top bar on the phone with a faint bottom border; on larger screens a plain transparent header with a back link and the 30 px headline.

### Segmented control / chips
- A bordered 8 px frame on paper with 2 px padding; each option is at least 44 px tall with 16 px padding. The selected option is a saffron fill with a leading check, at the same weight as the others, so it never relies on colour alone; others are ink-muted. Status badges are pills with a tinted fill, tone text, a 16 px icon and a word.

### Cards / Containers
- **Corner style:** 8 px. **Background:** `paper-raised`. **Border:** 1 px `line-subtle`. **Shadow:** none (see Elevation). **Padding:** 24 px, or 16 px for compact. Classes passed to a primitive are added, never merged: shape comes from props.
- **Fold row:** a 44 px header button with a chevron that rotates 90 degrees when open, the title in medium weight and the current value right-aligned in muted text, between faint top and bottom lines. Folded panels show what a section is set to without opening it.

### Overlays
- **Dialog:** centred, raised paper, 8 px radius, 24 px padding, faint border, title row with the CloseButton at the top right, scrim behind. **Bottom sheet / peek panel:** full-width on the phone up to 32rem, 16 px top corners, a 48 x 6 px grab handle in `line`, title row with the CloseButton. **Menus:** raised paper, 1 px `line` border, 4 px padding, 44 px items, highlighted item filled `line-subtle`; a selected radio item is saffron with a check. Menus are sheets on phones and dropdowns above.
- **Toast:** raised paper, 8 px radius, icon plus title plus optional description, CloseButton, auto-dismiss after 6 s, swipe right to dismiss. Used only when the result is out of sight or the work was long.

### Planogram tile (signature)
A planogram is a measured grid of tiles, each placement a 6 px-radius paper rectangle with a 1 px `line` border holding the product drawing, a stock count, and (from 2 ft wide) a name strip under the drawing separated by a faint line. Status is a 2 px border plus a badge: sold out brick, on sale dusty blue, replaced or changed ink, empty dashed and transparent, invalid or issue dashed brick with a warning icon. A selected or highlighted tile gets a 3 px saffron ring; a movable one lifts (grab cursor), grows resize handles with 44 px targets outside its edges, and carries a trash disc (top right, brick icon, 28 px drawn) and a pencil disc (bottom right, ink icon, 36 px drawn), each a 44 px target. Pressing scales to 97%; highlight pulses (scale 1.06, twice); tiles fade in; a removed tile fades and shrinks out in 150 ms. Layered hung tiles drop their card so the one behind shows.

### Store map
Zones are polygons filled with a zone wash and a 1 px `line` stroke; fixtures are paper-filled rectangles, circles or curved bands with a 1.25 px ink stroke, a short 3 px ink bar on each displaying face, and an ink 500-weight label placed only where it fits. A fixture in the focused zone takes that zone's tint; muted shapes drop to 35% opacity.

### Motion
Tokens are `--duration-fast` 120 ms, `--duration-base` 200 ms, `--duration-exit` 90 ms and curves `--ease-out-soft`, `--ease-enter`, `--ease-exit`, `--ease-move`. All new motion sits behind `motion-safe:`; exits are faster than entrances; selection moved by keyboard does not animate; CSS only, no animation library.

## Do's and Don'ts

### Do:
- **Do** use the role tokens (`surface`, `raised`, `ink`, `ink-muted`, `line`, `line-subtle`, `brand`, `brand-strong`, `on-brand`, status and tint tokens) and let a token's light and dark values do the theming.
- **Do** keep every target at least 44 x 44 px at every size; where a drawn element is smaller, extend its hit area outside it.
- **Do** make actions icons first (Lucide, stroke 1.75) with an `aria-label` that doubles as the tooltip; keep words only for a dialog's confirm, a form's submit, an empty state's call to action and navigation labels.
- **Do** use the one CloseButton, top right of the title row, for every close; give non-close actions their own icon (remove or cancel invite Trash, decline or reject Ban, leave zone focus ArrowLeft).
- **Do** pick edit icons by level: tile Pencil, product SquarePen, rename PenLine, store layout PencilRuler, planogram LayoutPanelTop, store outline PenTool, overflow menus Ellipsis.
- **Do** show feedback on the control that was used; reserve toasts for results out of sight or long work (publish, restore, discard, product save, password change) and for connection failures; show a quick action's refusal inline.
- **Do** auto-save small edits (select, stepper and toggle on change; text 600 ms after typing stops or on blur) with one "Saving / Saved" indicator; the long product form keeps its Save button.
- **Do** put new motion behind `motion-safe:` and take durations and curves from the motion tokens.
- **Do** pair every status with a word or icon, and test text colours at 4.5:1 or better on their tint, the page and cards in both themes.
- **Do** use Allo for text and DM Mono for monospace figures only; use `tabular-nums` on numbers that change in place.
- **Do** build with 16 px text in fields, a visible label above every field, and a 2 px ink focus outline with 2 px offset.

### Don't:
- **Don't** put a shadow on anything in the page (cards, rows, tiles, panels). Only floating layers (dialogs, sheets, menus, popovers, toasts, corner discs) cast one.
- **Don't** use saffron for status, decoration or text; use `brand-strong` for golden text that must read.
- **Don't** write hex or Tailwind palette colours (`text-red-700`) in the app, or a `dark:` class for colour.
- **Don't** convey state by colour alone: status needs a word or icon, selection needs a check.
- **Don't** use the X for anything but closing, and don't build a second icon-button wrapper or a second close button.
- **Don't** use a toast for a quick action whose result is already on screen (move, resize, add, remove, Undo, status change, "Link copied").
- **Don't** add an animation library, retime the older `--ease-out-soft` utilities, or animate a high-frequency change such as keyboard selection.
- **Don't** use a system font or a third typeface, or DM Mono outside monospace figures.
- **Don't** merge or override a primitive's classes from a caller (`px-0` does not undo `px-4`); use the primitive's props.
- **Don't** let a layout depend on a hover: this is a touch-first product, and hold-to-name replaces hover tooltips on touch.
