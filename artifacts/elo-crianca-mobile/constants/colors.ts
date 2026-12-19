/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens mirror the naming conventions used in web artifacts (index.css)
 * so that multi-artifact projects share a cohesive visual identity.
 *
 * Replace the placeholder values below with values that match the project's
 * brand. If a sibling web artifact exists, read its index.css and convert the
 * HSL values to hex so both artifacts use the same palette.
 *
 * To add dark mode, add a `dark` key with the same token names.
 * The useColors() hook will automatically pick it up.
 */

const colors = {
  light: {
    // Legacy aliases (kept for backward compatibility)
    text: '#19324A',
    tint: '#32B8A6',

    // Core surfaces
    background: '#F7FAFC',
    foreground: '#19324A',

    // Cards / elevated surfaces
    card: '#FFFFFF',
    cardForeground: '#19324A',

    // Primary action color (buttons, links, active states)
    primary: '#32B8A6',
    primaryForeground: '#FFFFFF',

    // Secondary / less-emphasis interactive surfaces
    secondary: '#E3F4FB',
    secondaryForeground: '#19324A',

    // Muted / subdued elements (dividers, timestamps, placeholders)
    muted: '#DDE6EC',
    mutedForeground: '#657887',

    // Accent highlights (badges, selected items, focus rings)
    accent: '#DDF5EF',
    accentForeground: '#19324A',

    // Destructive actions (delete, error states)
    destructive: '#FF7C73',
    destructiveForeground: '#101820',

    // Borders and input outlines
    border: '#DDE6EC',
    input: '#DDE6EC',
    info: '#5CB8E6',
    warning: '#FFF5D8',
    lavender: '#EEEAFB',
  },

  // Border radius (in px). Sync from the sibling web artifact's --radius
  // CSS variable. This value applies to cards, buttons, inputs, and modals.
  radius: 13,
};

export default colors;
