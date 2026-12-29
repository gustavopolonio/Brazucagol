import { existsSync, readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import typescript from "typescript";

type ResolveContext = { parentURL?: string };
type ResolvedModule = { shortCircuit?: boolean; url: string };
type LoadedModule = { format: string; shortCircuit?: boolean; source: string };
type ModuleHooks = {
  load: (
    url: string,
    context: object,
    nextLoad: (url: string, context: object) => LoadedModule,
  ) => LoadedModule;
  resolve: (
    specifier: string,
    context: ResolveContext,
    nextResolve: (specifier: string, context: ResolveContext) => ResolvedModule,
  ) => ResolvedModule;
};

// Node 22.15 or newer. The types of this project are the ones of Node 20.
const { registerHooks } = nodeModule as unknown as {
  registerHooks: (hooks: ModuleHooks) => void;
};

const APP_URL = new URL("../", import.meta.url).href;

/**
 * Only for tests: lets Node import the components of the app, which it cannot do alone because of the "@/" imports, the
 * imports without an extension and the JSX. Call it before `await import()` of the component.
 * `fakeModules` has the source of the modules to replace, by the way that the app imports them.
 */
export function registerComponentLoader(
  fakeModules: Record<string, string>,
): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const { parentURL } = context;

      if (
        !parentURL?.startsWith(APP_URL) ||
        parentURL.includes("/node_modules/")
      ) {
        return nextResolve(specifier, context);
      }

      if (Object.hasOwn(fakeModules, specifier)) {
        return {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(fakeModules[specifier])}`,
        };
      }

      if (!specifier.startsWith("@/") && !specifier.startsWith(".")) {
        return nextResolve(specifier, context);
      }

      const { href } = specifier.startsWith("@/")
        ? new URL(specifier.slice(2), APP_URL)
        : new URL(specifier, parentURL);
      const extension =
        [".ts", ".tsx"].find((candidate) =>
          existsSync(new URL(href + candidate)),
        ) ?? "";

      return nextResolve(href + extension, context);
    },
    load(url, context, nextLoad) {
      if (!url.endsWith(".tsx")) {
        return nextLoad(url, context);
      }

      const { outputText } = typescript.transpileModule(
        readFileSync(new URL(url), "utf8"),
        {
          compilerOptions: {
            jsx: typescript.JsxEmit.ReactJSX,
            module: typescript.ModuleKind.ESNext,
            target: typescript.ScriptTarget.ESNext,
          },
        },
      );

      return { format: "module", shortCircuit: true, source: outputText };
    },
  });
}
