<p align="center"><img src="assets/icon.png" width="96" alt="intake icon"></p>

<h1 align="center">intake</h1>

<p align="center">by <a href="https://github.com/hearth-studio">hearth studio</a></p>

Forms and applications for Discord servers. Build a form (staff applications, event sign-ups, feedback, ban appeals), post a button, and members fill it in through a pop-up right inside Discord. Every response lands in a private staff channel with Accept and Deny buttons that can hand out a role and let the applicant know automatically.

**[Add intake to your server](https://discord.com/oauth2/authorize?client_id=1580686166703870055)**

Built with discord.js v14 and TypeScript.

## Run it

1. `npm install`
2. Copy `.env.example` to `.env` and fill in `DISCORD_TOKEN` and `CLIENT_ID` (and `GUILD_ID` for a test server).
3. `npm run deploy` registers commands.
4. `npm run dev` starts the bot with auto-reload.

## Commands

| Command | What it does |
| --- | --- |
| `/form create` | Create a form: name, private results channel, optional role on accept. Then write up to 5 questions (a leading `?` makes one optional). Needs Manage Server. |
| `/form edit` · `delete` · `list` | Manage forms. Needs Manage Server. |
| `/panel` | Post an Apply button for a form in any channel. Needs Manage Server. |
| `/intake` | Setup help. |

Staff review responses with the **Accept** / **Deny** buttons in the results channel (Manage Server, or Manage Messages in that channel). Accepting can give a role; either way the applicant gets a DM.

## Data stored

Form setup (name, description, questions, results channel, role) and, per response, the applicant's user ID, status, and who decided it. **Answers are not stored in the database**; they exist only in the results channel message. Everything for a server is deleted when intake is removed from it.

## Permissions

View Channels, Send Messages, Embed Links, and Manage Roles (only for giving a role on accept; intake's role must be above that role). Gateway intents: Guilds only.

Invite scopes: `bot applications.commands`, permissions integer `268454912`.

Invite: https://discord.com/oauth2/authorize?client_id=1580686166703870055
