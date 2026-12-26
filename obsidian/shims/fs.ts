// The shared engine imports node:fs for the desktop app. Phones have no Node, and the plugin never calls it.
const no = () => { throw new Error("file access goes through the Obsidian vault API"); };
export default { readFileSync: no, writeFileSync: no, existsSync: no, mkdirSync: no, readdirSync: no, statSync: no, appendFileSync: no, copyFileSync: no };
