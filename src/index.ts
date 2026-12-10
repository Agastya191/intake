import { Client, Collection, Events, GatewayIntentBits, MessageFlags, type Interaction } from "discord.js";
import { loadCommands } from "./commands/index.js";
import { deleteGuildData, storedGuildIds } from "./db.js";
import { handleAnswerSubmit, handleApplyButton } from "./interactions/apply.js";
import { handleEditorSubmit } from "./interactions/editor.js";
import { handleDecisionSubmit, handleReviewButton } from "./interactions/review.js";
import type { Command } from "./types.js";

const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is missing. Copy .env.example to .env and fill it in.");

// Guilds is the only intent needed: slash commands, buttons, modals, channel and role lookups.
// Members are fetched on demand when giving a role, so no privileged GuildMembers intent.
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const commands = new Collection<string, Command>();
for (const cmd of await loadCommands()) commands.set(cmd.data.name, cmd);

client.once(Events.ClientReady, (c) => {
  console.log(`Ready as ${c.user.tag} in ${c.guilds.cache.size} server(s) with ${commands.size} command(s)`);
  // Catch removals that happened while the bot was offline. Single-process only (no sharding).
  const gone = storedGuildIds().filter((id) => !c.guilds.cache.has(id));
  for (const id of gone) deleteGuildData(id);
  if (gone.length) console.log(`Deleted data for ${gone.length} server(s) intake was removed from while offline`);
});

client.on(Events.GuildCreate, () => {
  console.log(`Joined a server (now in ${client.guilds.cache.size})`);
});

// Delete a server's forms and response records when the bot is removed from it.
client.on(Events.GuildDelete, (guild) => {
  if (!guild.available) return;
  deleteGuildData(guild.id);
  console.log(`Removed from a server (now in ${client.guilds.cache.size}); its data was deleted`);
});

async function replyError(interaction: Interaction, label: string, err: unknown) {
  console.error(`[${label}]`, err);
  if (!interaction.isRepliable()) return;
  const msg = { content: "Something went wrong. Please try again.", flags: MessageFlags.Ephemeral } as const;
  if (interaction.replied || interaction.deferred) await interaction.followUp(msg).catch(() => {});
  else await interaction.reply(msg).catch(() => {});
}

const buttonHandlers: Record<string, (i: import("discord.js").ButtonInteraction) => Promise<void>> = {
  apply: handleApplyButton,
  review: handleReviewButton,
};
const modalHandlers: Record<string, (i: import("discord.js").ModalSubmitInteraction) => Promise<void>> = {
  formc: handleEditorSubmit,
  forme: handleEditorSubmit,
  answer: handleAnswerSubmit,
  decide: handleDecisionSubmit,
};

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isAutocomplete()) {
    await commands.get(interaction.commandName)?.autocomplete?.(interaction).catch((err) => {
      console.error(`[autocomplete /${interaction.commandName}]`, err);
    });
    return;
  }

  if (interaction.isButton()) {
    const prefix = interaction.customId.split(":")[0]!;
    await buttonHandlers[prefix]?.(interaction).catch((err) => replyError(interaction, `button ${prefix}`, err));
    return;
  }

  if (interaction.isModalSubmit()) {
    const prefix = interaction.customId.split(":")[0]!;
    await modalHandlers[prefix]?.(interaction).catch((err) => replyError(interaction, `modal ${prefix}`, err));
    return;
  }

  if (!interaction.isChatInputCommand()) return;
  const command = commands.get(interaction.commandName);
  if (!command) return;
  try {
    await command.execute(interaction);
  } catch (err) {
    await replyError(interaction, `/${interaction.commandName}`, err);
  }
});

await client.login(token);
