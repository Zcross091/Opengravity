import fs from "node:fs";

const orig = fs.readFileSync(process.argv[2], "utf8");
const patched = fs.readFileSync(process.argv[3], "utf8");

const schemaRe = /('panel':\s*\{\s*type:\s*'array',\s*items:\s*viewsContainerSchema\s*\})/;
const caseRe = /(case 'panel':[\s\S]*?break;)/;

console.log("schema regex matches original:", schemaRe.test(orig));
console.log("case regex matches original:", caseRe.test(orig));
console.log("original has auxiliarybar:", orig.includes("auxiliarybar"));
console.log("patched has auxiliarybar case:", patched.includes("case 'auxiliarybar'"));
console.log("patched has auxiliarybar schema entry:", /'auxiliarybar':\s*\{/.test(patched));
console.log("patched has marker:", patched.includes("OPENGRAVITY_AUXILIARYBAR_SUPPORT"));
