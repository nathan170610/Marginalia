const no = () => { throw new Error("paths go through the Obsidian vault API"); };
export default { join: no, resolve: no, relative: no, dirname: no, basename: no, sep: "/" };
