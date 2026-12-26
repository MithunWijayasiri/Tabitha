import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import eslintConfigPrettier from "eslint-config-prettier";

// These stores have no `set`: a direct write compiles fine, then throws at runtime.
const unsettableStore = /^\$(settings|sessions|selection|selected|session)$/;

// Follows only what is written to, so a store read in a computed key is not a write.
/** @param {any} node @returns {boolean} */
function writesStore(node) {
  switch (node?.type) {
    case "Identifier":
      return unsettableStore.test(node.name);
    case "MemberExpression":
      return writesStore(node.object);
    case "ChainExpression":
    case "TSAsExpression":
    case "TSNonNullExpression":
    case "TSSatisfiesExpression":
      return writesStore(node.expression);
    case "ArrayPattern":
      return node.elements.some(writesStore);
    case "ObjectPattern":
      return node.properties.some((/** @type {any} */ p) =>
        writesStore(p.value ?? p.argument),
      );
    case "AssignmentPattern":
      return writesStore(node.left);
    case "RestElement":
      return writesStore(node.argument);
    default:
      return false;
  }
}

/** @type {import("eslint").Rule.RuleModule} */
const noStoreWrite = {
  create(context) {
    const check = (/** @type {any} */ target) => {
      if (writesStore(target))
        context.report({
          node: target,
          message:
            "Write through the store API, e.g. settings.changeSetting().",
        });
    };

    return {
      AssignmentExpression: (/** @type {any} */ node) => check(node.left),
      UpdateExpression: (/** @type {any} */ node) => check(node.argument),
      "UnaryExpression[operator='delete']": (/** @type {any} */ node) =>
        check(node.argument),
      "SvelteDirective[kind='Binding']": (/** @type {any} */ node) =>
        check(node.expression),
    };
  },
};

export default tseslint.config(
  // `**/`: `npm run lint` runs from the repo root, editors from here.
  { ignores: ["**/dist/", "**/node_modules/", "**/test-results/"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs["flat/recommended"],
  {
    files: ["**/*.svelte"],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        projectService: true,
        extraFileExtensions: [".svelte"],
      },
    },
  },
  {
    files: ["**/*.ts", "**/*.svelte"],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        extraFileExtensions: [".svelte"],
      },
    },
    rules: {
      "no-undef": "off",
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["**/*.config.{js,ts}", "**/tests/**/*.ts", ".claude/**/*.js"],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ["**/*.svelte"],
    plugins: { local: { rules: { "no-store-write": noStoreWrite } } },
    rules: { "local/no-store-write": "error" },
  },
  eslintConfigPrettier,
);
