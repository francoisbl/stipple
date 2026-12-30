# Playground accessibility

The editor uses native buttons and form controls with explicit field labels.
Pattern families, design contexts and segmented choices are named button groups;
their active buttons expose `aria-pressed`. They retain normal Tab/Space/Enter
behavior, with arrows and Home/End as shortcuts for changing a choice.

Text and SVG inspector tabs follow the [WAI tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/):
one tab stop per list, Left/Right and Home/End navigation, selected state and
associated labeled panels. Inactive panels are hidden. The higher-level Pattern
and Background buttons form a native button group controlling editor sections.

## Focus and announcements

- The first links skip to the style editor or map.
- Popovers focus their first action on opening. Escape closes them and returns
  focus to the trigger. Tab can leave them; they are not modal focus traps.
- Basemap and style action menus support arrows and Home/End. Expanded state
  stays synchronized when clicking outside or leaving the menu.
- The Layers table has native polygon-selection buttons. The legend provides
  the same selection workflow without requiring a click on map geometry.
- Rebuilding a legend or motif list preserves the focused choice. Reaching an
  add/remove limit transfers focus to the opposite action. Import completion
  restores focus when its Cancel button disappears.
- Selection and feedback use separate polite, atomic status regions. Identical
  selection messages are not repeatedly inserted during style updates. Toasts
  stay visible for five seconds and their text remains in the status region.
- Links, buttons, fields, disclosure summaries and the panel separator have a
  visible keyboard focus outline.

`ui/accessibility.js` supplies button-state synchronization, keyboard navigation,
popover behavior and focus preservation. It observes only active classes and
inserted choices, without duplicating editor state or changing pattern data.
Observers stay connected across browser back/forward caching.

## Contrast, reflow and motion

The default editor theme maintains at least 4.5:1 for secondary text and 3:1 for
control boundaries and focus indicators against its white, soft and panel
surfaces. Tests calculate these ratios from the computed theme. User-authored
pattern colors and external map tiles remain design content.

At narrow widths the map and editor stack. The editor and export drawer scroll
independently, retaining the export footer in the viewport. Tests exercise
720×450 CSS pixels (the reflow equivalent of zooming a 1440×900 view to 200%)
and a 320×568 viewport. This checks layout and keyboard reachability; it does
not emulate a browser's zoom UI or replace the manual zoom check below.

With `prefers-reduced-motion: reduce`, CSS transitions/animations are disabled
and application camera changes use zero duration. MapLibre also respects the
system preference. Keyboard panning remains available on the labeled map
canvas, with instructions attached via `aria-describedby`.

## Automated verification

```sh
npx playwright test test/e2e/accessibility.spec.ts
npm run test:e2e
```

The suite runs on Chromium, Firefox and WebKit. It scans the full page with axe:
single, categorized and graduated designs; all text/SVG tabs; custom SVG;
Resources, Layers, basemap and style action popovers; and export at desktop and
compact sizes. It expects no violations, without rule or element exclusions.
Keyboard tests cover editing, selection, clipboard feedback, panel resizing,
file choosers, SVG application, GeoJSON import and focus restoration. Motion
tests inspect actual camera options and computed CSS.

Firefox tests enable complete Tab navigation (`accessibility.tabfocus: 7`).
On macOS, WebKit tests use Option+Tab/Option+Shift+Tab, the native shortcuts for
full navigation when the host's default Tab behavior only visits form fields.
No host settings are changed. See [the Playwright discussion](https://github.com/microsoft/playwright/issues/5609).
Tests use Tab/Shift+Tab on other platforms and do not inject focus to bypass
keyboard reachability. They run in the existing browser CI job. Axe is a
development dependency; no scanner ships in the playground.

## Manual keyboard and assistive-technology recipe

Start with the neutral basemap and without saved workspace state. Repeat key
steps with imported data. On macOS, enable full keyboard navigation or use
Option+Tab in Safari. With VoiceOver, use its pass-through interaction mode for
arrow-key widgets.

1. Tab from the page start. Confirm the skip link is visible, then Enter to
   enter the editor. Use Tab/Shift+Tab and arrows in the choice groups; check
   that a screen reader announces the selected state.
2. Choose text. Navigate inspector tabs with Left/Right, Home and End. Tab into
   the active panel, edit text and adjust a slider with arrows. Check its label,
   current value and unit. Repeat for SVG.
3. Add a sample and select another polygon from the legend, then from Layers.
   Check its selection announcement and retained focus. Remove samples down
   to the minimum; focus should move to Add.
4. Open Resources, basemap and Copy/Paste style actions. Check entry focus,
   navigation, Escape restoration and Tab exit. Choose Neutral to keep network
   basemap loading out of this UI check.
5. In SVG → Custom, activate Choose SVG file with Enter, return from the native
   file picker and apply the SVG. Open data with Enter and import GeoJSON. For
   a slow import, Tab to Cancel and activate it; focus must return to Open data.
6. Open Export with Enter and visit every action and the text area. Copy a
   configuration or integration snippet, check its status announcement, then
   Escape back to Export. Download each ZIP using the keyboard.
7. Focus the desktop panel separator. Left/Right resize; Shift uses larger
   steps; Home/End reach limits; Enter restores the default. Check its announced
   pixel value. On the map, use arrows and +/-; use the legend for selection.
8. Use the browser zoom command to reach 200%. Repeat editing, menus and export.
   Check vertical scrolling, visible focus, uncut controls and the lack of
   page-level horizontal scrolling. Repeat with a narrow window.
9. Enable reduced motion in the operating system. Repeat zoom, fit and context
   changes; check that the camera and interface change without transitions.
   Also check keyboard focus with system high contrast.

Automated results are not a WCAG certification. Human VoiceOver/NVDA checks,
native browser zoom and system high-contrast checks remain part of this manual
recipe; they are not claimed as completed by Playwright. Reference:
[Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing).
