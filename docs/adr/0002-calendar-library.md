# ADR-0002: FullCalendar v7 for the calendar

Status: accepted (2026-12)

## Context

The calendar is the main surface (PRD §5.2, §6.5). It needs day, week, month and agenda views; RTL with Hebrew dates; Sun–Thu weeks with Fri/Sat on demand; an all-day lane for deadlines; dragging sidebar cards in; moving and resizing work blocks; and fully custom event rendering in our design tokens. The alternative was a custom time grid on `@dnd-kit/core`.

## Decision

Use **FullCalendar v7** (`@fullcalendar/react` 7.x) with the `daygrid`, `timegrid`, `list` and `interaction` plugins and the classic theme.

- Theming: the `--fc-classic-*` CSS variables are mapped to our tokens in `app/globals.css` (`.cfpp-cal`). Events render through `eventContent` with our own components, so no FullCalendar event styling ships.
- RTL: `direction="rtl"` and the `he` locale. Arrow-key paging is mirrored (← = next in RTL).
- Times display in the browser's own time zone (C11). The server computes week ranges and default due times in Asia/Jerusalem.
- External drag: one delegated `Draggable` on `document.body` with `itemSelector: ".cfpp-draggable"`; cards carry `data-ref-kind`, `data-ref-id`, `data-title`, `data-minutes`, `data-color`.
- Drops create work blocks optimistically (a pending event plus an Undo toast). Moves and resizes `PATCH` the block, with Undo restoring the old times.

## v7 details that differ from older docs

- Plugins come from subpaths of `@fullcalendar/react` (`/daygrid`, `/timegrid`, `/list`, `/interaction`, `/locales/he`). The CSS is `@fullcalendar/react/skeleton.css` + `themes/classic/theme.css`.
- `slotLabelFormat` is now `slotHeaderFormat`. Class hooks are `dayLaneClass`, `dayHeaderClass`, etc.
- The `drop` callback's `draggedEl` is typed `HTMLElement` but is `undefined` for a delegated `Draggable`. We track the grabbed card with a capture-phase `pointerdown` listener (`CalendarView.tsx`).
- The drag preview has no `extendedProps.item`, so `eventContent` must handle a missing item (`DragPreview`).

## Consequences

- Much less code than a custom grid: views, keyboard paging, now-indicator and hit testing come for free.
- The bundle is larger. CalendarView loads with `next/dynamic` (`ssr: false`), so it is not part of the prerendered shell.
- Upgrades need care: v7 is new, and the two workarounds above should be re-checked on each minor release.
- Accessibility of the grid relies on FullCalendar's markup. Every action also has a non-drag path: Shift+Enter or the schedule button opens suggested slots.
