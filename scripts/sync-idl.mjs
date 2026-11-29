// Regenerates the typed IDL module from the single source of truth in
// `idl/stokvel.json`, so the SDK and the demo app never drift from the program.
import { readFileSync, writeFileSync } from "node:fs";

const source = new URL("../idl/stokvel.json", import.meta.url);
const target = new URL("../sdk/src/idl.ts", import.meta.url);

const idl = JSON.parse(readFileSync(source, "utf8"));

const header = `// Generated from idl/stokvel.json by scripts/sync-idl.mjs.
// Run \`npm run gen:idl\` in sdk/ after changing the IDL. Do not edit by hand.
import type { Idl } from "@coral-xyz/anchor";

export const STOKVEL_IDL = `;

writeFileSync(target, `${header}${JSON.stringify(idl, null, 2)} as unknown as Idl;\n`);
console.log(`wrote ${target.pathname}`);
