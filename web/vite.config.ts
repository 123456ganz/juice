import { defineConfig, type Plugin } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

/**
 * snarkjs and @nymproject/mix-fetch are strictly browser-WASM client libraries
 * (snarkjs's package.json exports lack a "workerd" condition, and neither should
 * ever bloat the Cloudflare Worker server bundle). Stub them cleanly on SSR/RSC.
 */
function browserOnlyStubsPlugin(): Plugin {
  const STUB_PREFIX = "\0juice-browser-only:";
  const TARGETS = new Set(["snarkjs", "@nymproject/mix-fetch"]);

  return {
    name: "juice-browser-only-stubs",
    enforce: "pre",
    resolveId(id) {
      if (this.environment?.name !== "client" && TARGETS.has(id)) {
        return `${STUB_PREFIX}${id}`;
      }
      return null;
    },
    load(id) {
      if (id.startsWith(STUB_PREFIX)) {
        return `
          export const groth16 = {};
          export async function setupMixTunnel() { throw new Error("Client-only Nym mix-fetch"); }
          export async function mixFetch() { throw new Error("Client-only Nym mix-fetch"); }
          export default {};
        `;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [
    browserOnlyStubsPlugin(),
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
