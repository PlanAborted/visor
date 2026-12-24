// The lint rule that holds every pane to the design system (app/ui): outside app/ui and components/ui, a file
// draws no raw button, input, textarea or select, and writes no colour value, no text size, no
// radius and no gap, padding or margin of its own. It takes them from app/ui's components and tokens instead.
//
// It guards against honest mistakes, read from the source as written: a class name in a string, a JSX element, a
// style object. It is not hardened against a class name built at run time, which Tailwind would not compile anyway.

const RAW_ELEMENTS = {
  button: "Button, ChoiceRow, Toggle, TextLink or Fold",
  input: "Field",
  textarea: "NoteField",
  select: "Choice or Toggle",
};
/** The vendored controls app/ui wraps: a pane that styles one in place escapes the design system. */
const VENDORED = new Set(["@/components/ui/input"]);
const COLOUR_NAMES = [
  // bb's theme colours
  "foreground", "background", "muted", "subtle", "primary", "secondary", "destructive", "warning", "success", "attention",
  "accent", "border", "input", "ring", "card", "popover", "sidebar", "surface", "state", "timeline", "readback", "pr", "diff", "black", "white",
  // Tailwind's palette
  "slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal", "cyan", "sky",
  "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose", "mauve", "olive", "mist", "taupe",
];
const COLOUR_PREFIX = "(?:text|bg|border(?:-[trblxyse])?|ring|ring-offset|fill|stroke|outline|divide|decoration|placeholder|caret|accent|shadow|from|via|to)";
const VARIANTS = "(?:[a-z0-9-]+:|\\[[^\\]]*\\]:)*";
const COLOUR_CLASS = new RegExp(`^!?${VARIANTS}${COLOUR_PREFIX}-(?:(?:${COLOUR_NAMES.join("|")})(?:-[a-z0-9-]+)?(?:/\\d+)?|\\[(?:#|rgb|hsl|oklch|oklab|lab|lch|color|var\\(--)[^\\]]*\\](?:/\\d+)?)$`);
const TEXT_SIZE = new RegExp(`^!?${VARIANTS}text-(?:xs|sm|base|lg|xl|[2-9]xl|\\[[0-9.]+(?:px|rem|em)\\](?:/[^\\s]+)?)$`);
const RADIUS = new RegExp(`^!?${VARIANTS}rounded(?:-[a-z0-9]+)*(?:-\\[[^\\]]+\\])?$`);
// A gap, padding or margin with a size: auto and 0 are layout, not a spacing value, and pass.
const SPACING = new RegExp(`^!?${VARIANTS}-?(?:gap(?:-[xy])?|space-[xy]|[pm][xytblrse]?)-(?:[1-9][0-9]*(?:\\.5)?|0\\.5|px|\\[[^\\]]+\\])$`);
const COLOUR_VALUE = /^(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\(.*\))$/;
const STYLE_KEYS = new Set([
  "color", "background", "backgroundColor", "borderColor", "fill", "stroke", "fontSize", "outlineColor", "borderRadius",
  "gap", "rowGap", "columnGap", "padding", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "paddingInline", "paddingBlock",
  "margin", "marginTop", "marginRight", "marginBottom", "marginLeft", "marginInline", "marginBlock",
]);

/** Whether a file is outside the design system and must use it. */
function bound(filename) {
  const path = filename.replaceAll("\\", "/");
  const app = /\/app\/(.+\.tsx?)$/.exec(path);
  return (app !== null && !app[1].startsWith("ui/")) || path.endsWith("/app.tsx");
}

function checkText(context, node, text) {
  if (COLOUR_VALUE.test(text.trim())) {
    context.report({ node, message: `A raw colour value "${text.trim()}": take a colour from app/ui's tokens (ink, tone, fill, surface, edge).` });
    return;
  }
  for (const word of text.split(/\s+/)) {
    if (TEXT_SIZE.test(word)) context.report({ node, message: `A raw text size "${word}": take one from app/ui's tokens (type.goal, ask, section, body, field, label, code).` });
    else if (SPACING.test(word)) context.report({ node, message: `A raw spacing "${word}": take it from app/ui's space token (a role or a grid step).` });
    else if (RADIUS.test(word)) context.report({ node, message: `A raw radius "${word}": take one from app/ui's tokens (radius.box, radius.dot).` });
    else if (COLOUR_CLASS.test(word)) context.report({ node, message: `A raw colour class "${word}": take a colour from app/ui's tokens (ink, tone, fill, surface, edge, line).` });
  }
}

const noRaw = {
  meta: { type: "problem", docs: { description: "Panes draw only from the design system in app/ui." } },
  create(context) {
    if (!bound(context.filename)) return {};
    return {
      ImportDeclaration(node) {
        if (VENDORED.has(node.source.value)) {
          context.report({ node, message: `An import of ${node.source.value}: build with Field from app/ui, which wraps it.` });
        }
      },
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && Object.hasOwn(RAW_ELEMENTS, node.name.name)) {
          context.report({ node, message: `A raw <${node.name.name}>: use ${RAW_ELEMENTS[node.name.name]} from app/ui.` });
        }
      },
      JSXAttribute(node) {
        if (node.name.name !== "style" || node.value?.type !== "JSXExpressionContainer" || node.value.expression.type !== "ObjectExpression") return;
        for (const property of node.value.expression.properties) {
          const key = property.type === "Property" ? (property.key.name ?? property.key.value) : null;
          if (key && STYLE_KEYS.has(key)) context.report({ node: property, message: `A raw style "${key}": take it from app/ui's tokens.` });
        }
      },
      Literal(node) {
        if (typeof node.value === "string") checkText(context, node, node.value);
      },
      TemplateElement(node) {
        checkText(context, node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};

// A one-sided accent: a side border of any width or colour, or an inset shadow offset to one side, draws a line down
// an item's edge, which the design system bans (app/ui/tokens.ts, its header). Two panes part with divide-x on their
// parent, which this rule leaves alone. A guardrail against honest mistakes, it reads class words and style keys, not
// every spelling of a side line.
const SIDE_STRIPE = /(?:^|:)!?(?:border-[lrse](?:-\S+)?$|shadow-\[inset_-?[\d.]+(?:px|rem)?_0[_\]])/;
const SIDE_STYLE_KEYS = new Set(["borderLeft", "borderLeftWidth", "borderRight", "borderRightWidth", "borderInlineStart", "borderInlineStartWidth", "borderInlineEnd", "borderInlineEndWidth"]);

/** Whether a file is the plugin's app, design system included. */
function inApp(filename) {
  return /\/app\/.+\.tsx?$/.test(filename.replaceAll("\\", "/"));
}

function checkStripe(context, node, text) {
  for (const word of text.split(/\s+/)) {
    if (SIDE_STRIPE.test(word)) context.report({ node, message: `A side stripe "${word}": mark an item with a tint from app/ui's tokens (surface.chosen, surface.box), never a bar down one edge.` });
  }
}

/** The files whose folds move to the one fold in a later step of the redesign: each leaves this list in its step. */
const OWN_FOLDS = ["/app/OverviewPage.tsx", "/app/Conversations.tsx"];

const oneFold = {
  meta: { type: "problem", docs: { description: "What opens in place is app/ui's one Fold." } },
  create(context) {
    const path = context.filename.replaceAll("\\", "/");
    if (!bound(path) || OWN_FOLDS.some((file) => path.endsWith(file))) return {};
    return {
      JSXOpeningElement(node) {
        const has = (name) => node.attributes.some((each) => each.type === "JSXAttribute" && each.name.name === name);
        // A press that names the field it opens, or that opens a menu, is no fold.
        if (has("aria-expanded") && !has("aria-controls") && !has("aria-haspopup")) {
          context.report({ node, message: "A fold of its own (aria-expanded): use Fold from app/ui, or name what the press opens with aria-controls or aria-haspopup." });
        }
      },
    };
  },
};

const noSideAccent = {
  meta: { type: "problem", docs: { description: "No pane draws an accent bar down one edge of an item." } },
  create(context) {
    if (!inApp(context.filename)) return {};
    return {
      JSXAttribute(node) {
        if (node.name.name !== "style" || node.value?.type !== "JSXExpressionContainer" || node.value.expression.type !== "ObjectExpression") return;
        for (const property of node.value.expression.properties) {
          const key = property.type === "Property" ? (property.key.name ?? property.key.value) : null;
          if (key && SIDE_STYLE_KEYS.has(key)) context.report({ node: property, message: `A side stripe style "${key}": mark an item with a tint from app/ui's tokens, never a bar down one edge.` });
        }
      },
      Literal(node) {
        if (typeof node.value === "string") checkStripe(context, node, node.value);
      },
      TemplateElement(node) {
        checkStripe(context, node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};

export default { meta: { name: "design-system" }, rules: { "no-raw": noRaw, "no-side-accent": noSideAccent, "one-fold": oneFold } };
