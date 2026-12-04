# Customization guide

This guide shows how to change the look of the Chess Trainer System.

## 🎨 Changing the colour palette

Every colour is defined as a CSS variable in `frontend/src/index.css`:

```css
:root { 
  --ink:#111311;        /* Main background */
  --muted:#8e918c;      /* Secondary text */
  --gold:#c99d52;       /* Primary accent */
  --gold-light:#e8c887; /* Secondary accent */
  --panel:#191c1a;      /* Panel background */
  --panel-2:#202420;    /* Secondary background */
  --line:#303530;       /* Borders */
  --cream:#f4f1e8;      /* Main text */
}
```

### Alternative palettes

#### Ocean blue
```css
:root { 
  --ink:#0a1628;
  --gold:#4a9eff;
  --gold-light:#7bb8ff;
  --panel:#0f1f3a;
  --cream:#e8f1ff;
}
```

#### Mystic purple
```css
:root { 
  --ink:#1a0d2e;
  --gold:#a855f7;
  --gold-light:#c084fc;
  --panel:#2d1b4e;
  --cream:#f3e8ff;
}
```

#### Classic green
```css
:root { 
  --ink:#0d1a0d;
  --gold:#86efac;
  --gold-light:#bbf7d0;
  --panel:#162c16;
  --cream:#ecfdf5;
}
```

## 🎯 Classification colours

Each classification has a class for its counter in the report (`.tag.<countClass>`) and one for the move list (`.moves .move-<id>`), both listed in [src/chess/classifications.ts](src/chess/classifications.ts). In `frontend/src/index.css`:

```css
.tag.great{background:#95bb4a;color:#fff}       /* Best Move counter */
.tag.best{background:#5c8bb0;color:#fff}        /* Good Move counter */
.tag.inaccuracy{background:#f0c15c;color:#222}  /* Inaccuracy ?! */
.tag.mistake{background:#e58f2a;color:#fff}     /* Mistake ? */
.tag.blunder{background:#ca3431;color:#fff}     /* Blunder ?? */

.moves .move-best{color:#95bb4a}                /* moves in the list, after the game */
.moves .move-good{color:#7fa8cc}
.moves .move-inaccuracy{color:#e9bd5a}
```

### Example: brighter badges
```css
.tag.great{background:#22c55e;color:#fff}
.tag.best{background:#0ea5e9;color:#fff}
.tag.inaccuracy{background:#f59e0b;color:#000}
.tag.mistake{background:#ef4444;color:#fff}
.tag.blunder{background:#dc2626;color:#fff}
```

## 🖼️ The board

### Square colours

The board is `react-chessboard`, rendered by [src/components/ChessBoardView.tsx](src/components/ChessBoardView.tsx) for every mode. Its squares are coloured through the component's options; add them to the `options` given to `<Chessboard>`:

```tsx
options={{
  // ...
  lightSquareStyle: { backgroundColor: '#e1c890' },
  darkSquareStyle: { backgroundColor: '#98733d' },
}}
```

### Board border

```css
.chessboard-container{
  box-shadow:0 14px 35px #0008;
  border:7px solid #28281f;  /* ← change the colour here */
}
```

### Example: minimalist board
```tsx
lightSquareStyle: { backgroundColor: '#ffffff' },
darkSquareStyle: { backgroundColor: '#769656' },
```
```css
.chessboard-container{
  box-shadow:0 4px 12px rgba(0,0,0,0.3);
  border:2px solid #333;
}
```

## 📝 Changing texts

Interface texts are not written in the components: they live in [src/i18n/locales/](src/i18n/locales), `pt.ts` and `en.ts`. Change a text in both files (TypeScript rejects a key missing from `en.ts`).

### Branding

The brand is in the header of each screen (`LandingPage`, `GameBoard`, `RepertoireTrainer`, `RepertoirePicker`, `LoadPGNPage`, `ProfilePage`); search the components for:

```tsx
<span>chess<span className="gold">trainer</span></span>
```

### The landing page's title

In `pt.ts` and `en.ts`, the `landing.title` key (it may hold `<br/>` and `<em>`):

```ts
title: 'Play better.<br/><em>Understand</em> more.',
```

Customised, for example:

```ts
title: 'Learn chess.<br/><em>Master</em> the game.',
```

## 🔧 Layout

### Width of the side panels

In `frontend/src/index.css`:

```css
.game-layout{
  display:grid;
  grid-template-columns:270px minmax(500px,1fr) 330px;
  /*                     ↑ history  ↑ board    ↑ coach */
}
```

### Maximum height of the move list

```css
.moves{
  padding:0 11px;
  max-height:calc(100vh - 400px);  /* ← adjust here */
  overflow-y:auto
}
```

## 🎭 Animations

### Smooth transition on buttons

Add to `frontend/src/index.css`:

```css
button {
  cursor: pointer;
  transition: all 0.2s ease;  /* ← new line */
}

.primary-action:hover {
  background: #f1d594;
  transform: translateY(-2px);  /* ← a "lift" effect */
  box-shadow: 0 12px 30px #b78c4060;
}
```

### Badges fading in

```css
.tag {
  font-size: 8px;
  padding: 2px 4px;
  border-radius: 3px;
  white-space: nowrap;
  animation: fadeIn 0.3s ease;  /* ← new line */
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: scale(0.8);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
```

## 🌙 Light mode

For a light theme, set these variables (and lighter board squares, as in "Square colours"):

```css
:root {
  --ink: #f5f5f5;
  --muted: #6b7280;
  --gold: #d97706;
  --gold-light: #f59e0b;
  --panel: #ffffff;
  --panel-2: #fafafa;
  --line: #e5e7eb;
  --cream: #1f2937;
}
```

## 📱 Mobile

The breakpoints are already set up, but you can adjust them:

```css
@media(max-width:780px){
  .hero h1{
    font-size: 48px;  /* ← reduce if needed */
    letter-spacing: -2px;
  }
  
  .game-layout{
    display: flex;
    flex-direction: column;
  }
}
```

## 🎨 Custom fonts

To use a custom font, add to `frontend/index.html`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
```

Then, in the CSS:

```css
body { 
  font-family: 'Inter', Arial, Helvetica, sans-serif; 
}

.hero h1 em {
  font-family: 'Playfair Display', Georgia, serif;
}
```

## 🚀 Applying the changes

After any change:

1. Save the file
2. Vite reloads automatically (hot reload)
3. See the changes in the browser at once

There is no need to restart the development server!

## 💡 Tips

- **Use CSS variables**: they make global changes easy
- **Test at several sizes**: use the browser's tools (F12 → responsive mode)
- **Keep the contrast**: make sure text stays readable against its background
- **Small steps**: make one change at a time and test it
