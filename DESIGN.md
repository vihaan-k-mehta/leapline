---
name: Leapline
description: Free vertical jump tester and trainer — dark, athletic, one lime tint.
colors:
  bg: "#0e1116"
  surface: "#171b22"
  surface-2: "#1e232c"
  border: "#262c36"
  border-input: "#6b7484"
  text: "#f1f3f6"
  muted: "#9aa3b2"
  accent: "#c8f04a"
  on-accent: "#10140a"
  danger: "#ff6b6b"
  success: "#4ade80"
typography:
  display:
    fontFamily: "Barlow Condensed, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.05
  number-hero:
    fontFamily: "Barlow Condensed, system-ui, sans-serif"
    fontSize: "84px"
    fontWeight: 700
    lineHeight: 0.9
  body:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: "system-ui, -apple-system, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
rounded:
  sm: "8px"
  md: "12px"
  lg: "18px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    height: "48px"
  chip-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
    height: "44px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

## Overview
A tool you use mid-workout, on a dark gym floor. Dark by use scene, not by category. One lime tint does all the pointing: primary action, selected state, progress, the goal line. Numbers are the hero; everything else stays quiet.

## Colors
`accent` is reserved for what you act on or what you're aiming at. Never decorative. `danger` only for pain, destructive actions and failed measurements. Tints (`accent` at 10%, `danger` at 10%) fill notice cards; no one-sided stripes. All text pairs pass WCAG AA (see `replica/design/tokens.json`, checked with contrast.py).

## Typography
Barlow Condensed (self-hosted, 400/700) for headings, big numbers, timers and the logo: condensed and athletic, so huge numbers fit on a phone. The system font (SF on iPhone) for body text and controls. Numbers use tabular figures. 11px floor.

## Layout
Single column, max 560px, 16px gutters, safe-area aware. Bottom tab bar for the five sections; hidden during onboarding, workouts and live tests. Tight grouping inside cards, 24–32px between groups.

## Elevation & Depth
Flat. Surfaces step up by colour (`bg` → `surface` → `surface-2`) with a 1px border. Blur only on the tab bar.

## Shapes
Rounded rectangles: 18px cards, 12px buttons and inputs, pill chips and badges. Set buttons are circles.

## Components
Segmented control (Standing / Approach) wherever data splits by jump type. iOS-style grouped list for settings. Line icons on a 24px grid at 2px stroke, matching the tab bar. Live view: camera frame, a giant cue word (JUMP / GO / countdown) and a status bar that turns lime on "go" and red on problems.

## Do's and Don'ts
- Do use voice and big type for anything the athlete reads from 3 m away.
- Do show the error bar with every measurement.
- Don't use emoji or Unicode glyphs as icons.
- Don't add a second accent colour or gradients.
- Don't add eyebrow labels above headings, or stripe-edged cards.
- Don't animate more than one moment per screen (the result count-up is the one).
