# ✦ Orrery Mirror

**An AI that watches how you use AI and tells you who you are.**

**[Open the live demo](https://nathan170610.github.io/Marginalia/)**. It shows Alex, an invented 16-year-old. No real data.

![Six weeks of Alex, replayed day by day](docs/replay.gif)

You talk to Claude all day. Orrery keeps your own words in a diary on your computer, and the Mirror reads it. There is no form to fill in and no question to answer.

- **How you use AI.** When you write, how long, in which language, about what, and how often you change your mind.
- **What seems to disagree.** You plan every school week, but start your own projects without a plan. Orrery finds pairs like this and Claude explains them by their context. In the sky, a trembling line between two planets settles into a golden star.
- **A portrait.** A few honest sentences about you, dated, and compared with the last one: "a month ago… now…". No medical or psychological labels.
- **A replay.** Drag the slider or press play to watch your planets, numbers and portrait change since the first day.

![Two facts that disagree pull at each other; settled ones become a golden star](docs/tension.png)

## Install

You need [Node](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/nathan170610/Marginalia orrery && cd orrery
npm install --legacy-peer-deps
npm run build
node dist/cli.cjs init      # makes your vault in ~/Orrery
node dist/cli.cjs serve     # open http://localhost:4747
```

To try it with Alex first: `node demo/serve.mjs`, then open http://localhost:4799.

**Connect Claude Code**, so it can write the insights and the portrait:

```bash
claude mcp add orrery -- node /full/path/to/orrery/dist/mcp.cjs
```

**Fill the diary** by adding this to `~/.claude/settings.json`:

```json
{ "hooks": { "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node /full/path/to/orrery/dist/cli.cjs journal" }] }] } }
```

Then talk to Claude as usual. From time to time, ask it: "sort my diary messages, look at what disagrees, and write my portrait".

## How it works

1. A Claude Code hook saves each message you send in `Journal/`, one plain markdown file per day. Keys and passwords it recognises are hidden.
2. The app counts what can be counted. This part uses no AI.
3. Claude does the judging through a small MCP server: it sorts messages by type and topic, explains facts that disagree in `Core/Insights`, and writes the portrait in `Core/Portrait`.
4. The app draws the result: a WebGL sky where projects, people and goals orbit around you, and the Mirror tab.

Your notes stay on your computer as files you can read and delete. What Claude reads to write the insights and the portrait goes to Claude, like anything else you tell it.

Built with TypeScript, Electron, WebGL2 and the Model Context Protocol, with Claude Code writing most of the code. The rest of Orrery (memory for Claude, search, views, shortcuts) is in the [manual](docs/MANUAL.md).

MIT licensed.
