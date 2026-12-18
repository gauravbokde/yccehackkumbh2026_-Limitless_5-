---
name: "SYNAPSE — Generative Learning OS"
description: "A futuristic, precision-crafted dark-navy AI workspace design system with teal and cyan accents for live-mutating interactive learning."
---

## Overview

SYNAPSE is an intelligent, live-mutating educational workspace where every concept becomes its own interactive application. The design language merges the clarity of a modern AI SaaS platform, the precision of an interactive coding environment, and the focus of a scientific laboratory.

The aesthetic is **Corporate / Modern** meets **Technical Minimalism**: deep navy surfaces provide calm, distraction-free depth; crisp 1px borders establish clear boundaries between independent panels (AI Tutor, Interactive Canvas, and Live Telemetry); and restrained teal and cyan accents signal active AI generation, live state mutations, and interactive controls.

## Colors

The palette is anchored in a deep midnight canvas (`#00050d`) and oceanic navy surfaces (`#001026`), paired with luminous cobalt-blue (`#4dabff`) for primary actions and vibrant coral-rose (`#ff4d6d`) for live telemetry and highlights (with `#fcf5f7` / `#0047ab` / `#ff4d6d` in light mode).

- **Background & Surfaces:** `#00050d` forms the primary canvas, `#001026` defines cards and sidebars, and `#001a40` marks elevated interactive containers.
- **Primary (`#4dabff` dark / `#0047ab` light):** Reserved for primary CTAs, active navigation indicators, and slider/control fills, paired with crisp high-contrast foreground text.
- **Secondary (`#ff4d6d`):** Used for live AI highlights, telemetry badges, and active simulation states.
- **Text Hierarchy:** Pure white (`#ffffff`) for primary headings and body copy in dark mode (`#0a1931` in light mode), with slate (`#cbd5e1` dark / `#4a5568` light) for secondary labels and metadata.
- **Semantic Status:** Emerald (`#10B981`), amber (`#F59E0B`), and crimson (`#ff3333` dark / `#e11d48` light) communicate runtime health, self-repair states, and errors exclusively.

```yaml
colors:
  background: "#00050d"
  on-background: "#ffffff"
  surface: "#001026"
  on-surface: "#ffffff"
  surface-elevated: "#001a40"
  on-surface-elevated: "#ffffff"
  on-surface-muted: "#cbd5e1"
  primary: "#4dabff"
  on-primary: "#00050d"
  primary-container: "#001a40"
  on-primary-container: "#80bfff"
  secondary: "#ff4d6d"
  on-secondary: "#ffffff"
  secondary-container: "#4d0f22"
  on-secondary-container: "#ffb3c1"
  outline: "#021c45"
  outline-strong: "#003366"
  success: "#10B981"
  on-success: "#002113"
  warning: "#F59E0B"
  on-warning: "#2A1700"
  error: "#ff3333"
  on-error: "#ffffff"
```

## Typography

SYNAPSE uses **Playfair Display** for display and headline roles, **Montserrat** across title, body, and label roles for crisp legibility, and **Fira Code** for mathematical values, telemetry logs, code previews, and parameter readouts.

```yaml
typography:
  display-lg:
    fontFamily: "Playfair Display"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 56px
    letterSpacing: 0.01em
  display-lg-mobile:
    fontFamily: "Playfair Display"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: 0.01em
  headline-lg:
    fontFamily: "Playfair Display"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: 0.01em
  headline-md:
    fontFamily: "Playfair Display"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: 0.01em
  title-lg:
    fontFamily: "Montserrat"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0.02em
  title-md:
    fontFamily: "Montserrat"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0.02em
  body-lg:
    fontFamily: "Montserrat"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0.02em
  body-md:
    fontFamily: "Montserrat"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0.02em
  label-lg:
    fontFamily: "Montserrat"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: "Montserrat"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.02em
  mono-md:
    fontFamily: "Fira Code"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.02em
  mono-sm:
    fontFamily: "Fira Code"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.02em
```

## Layout & Spacing

Desktop-first **Fluid Grid** for the three-column Dynamic Learning Workspace and Dashboard, and a **12-column Fixed-Max-Width Grid** (max 1280px) for the Landing Page and Discovery views. A strict `4px` / `8px` spacing scale maintains alignment across sidebars, panels, and interactive cards.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is conveyed through **Tonal Layers** (`#101827` → `#192638` → `#243144`) paired with crisp **Low-Contrast Outlines** (`1px solid #293041`). Shadows are soft and subtle, used only on floating popovers, command inputs, and primary simulation frames.

**Do's and Don'ts:**
- **Do** keep the AI Tutor, Interactive Canvas, and Live Telemetry panels visually independent with clear borders and tonal separation.
- **Do not** use heavy neon glow blobs, excessive multi-stop gradients, or glassmorphism blur over text.
- **Do not** use cartoon-style illustrations; use clean geometric diagrams, charts, and technical schematics.

## Shapes

Modern rounded geometry (`12px`–`16px` for cards and workspace panels, `8px` for buttons and inputs, `9999px` for topic chips and status pills).

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and purposeful, signaling live AI mutation and parameter updates without distracting from learning.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  mutation-pulse:
    duration: 320ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

- **Tone:** Intelligent, encouraging, and precise — like a senior researcher guiding a curious student. Avoids hype and buzzwords.
- **Capitalisation:** Title Case for navigation items, buttons, and topic titles; Sentence case for explanations, AI tutor feedback, and telemetry descriptions.
- **Action Labels:** Specific and outcome-oriented (`Generate Learning Experience`, `Explain Simpler`, `Continue Learning`, `Return to Working State`).
- **Numbers & Telemetry:** Always use `tabular-nums` and `mono-md`/`mono-sm` for parameter values, timestamps, and event logs.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
