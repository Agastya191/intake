import {
  ChannelType,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { deleteForm, getFormByName, listForms } from "../db.js";
import { BRAND_COLOR, MAX_FORMS, buildEditorModal, postingProblem, questionsToText } from "../forms.js";
import type { Command } from "../types.js";

const formOption = (o: import("discord.js").SlashCommandStringOption) =>
  o.setName("form").setDescription("Which form").setRequired(true).setAutocomplete(true);

const command: Command = {
  data: new SlashCommandBuilder()
    .setName("form")
    .setDescription("Create and manage forms.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) =>
      s
        .setName("create")
        .setDescription("Create a form. You'll write its questions next.")
        .addStringOption((o) =>
          o.setName("name").setDescription("e.g. Staff Application").setRequired(true).setMaxLength(32),
        )
        .addChannelOption((o) =>
          o
            .setName("results")
            .setDescription("Private channel where responses are posted for staff")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true),
        )
        .addRoleOption((o) => o.setName("accept_role").setDescription("Role to give when a response is accepted")),
    )
    .addSubcommand((s) =>
      s
        .setName("edit")
        .setDescription("Edit a form's questions, description, results channel or role.")
        .addStringOption(formOption)
        .addChannelOption((o) =>
          o
            .setName("results")
            .setDescription("New results channel")
            .addChannelTypes(ChannelType.GuildText),
        )
        .addRoleOption((o) => o.setName("accept_role").setDescription("New role to give on accept"))
        .addBooleanOption((o) => o.setName("remove_role").setDescription("Stop giving a role on accept")),
    )
    .addSubcommand((s) => s.setName("delete").setDescription("Delete a form.").addStringOption(formOption))
    .addSubcommand((s) => s.setName("list").setDescription("List this server's forms.")),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({ content: "Use this in a server.", flags: MessageFlags.Ephemeral });
      return;
    }
    const sub = interaction.options.getSubcommand();
    if (sub === "create") return create(interaction);
    if (sub === "edit") return edit(interaction);
    if (sub === "delete") return remove(interaction);
    return list(interaction);
  },

  async autocomplete(interaction: AutocompleteInteraction) {
    if (!interaction.guildId) return interaction.respond([]);
    const typed = interaction.options.getFocused().toLowerCase();
    const choices = listForms(interaction.guildId)
      .filter((f) => f.name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((f) => ({ name: f.name, value: f.name }));
    await interaction.respond(choices);
  },
};

async function create(interaction: ChatInputCommandInteraction<"cached">) {
  const name = interaction.options.getString("name", true).replace(/\s+/g, " ").trim();
  const results = interaction.options.getChannel("results", true, [ChannelType.GuildText]);
  const role = interaction.options.getRole("accept_role");
  const ephemeral = { flags: MessageFlags.Ephemeral } as const;

  if (!name) return void (await interaction.reply({ content: "Give the form a name.", ...ephemeral }));
  if (getFormByName(interaction.guildId, name)) {
    return void (await interaction.reply({ content: `A form called **${name}** already exists.`, ...ephemeral }));
  }
  if (listForms(interaction.guildId).length >= MAX_FORMS) {
    return void (await interaction.reply({
      content: `This server already has ${MAX_FORMS} forms, the current limit. Delete one with \`/form delete\` first.`,
      ...ephemeral,
    }));
  }
  const problem = postingProblem(results);
  if (problem) return void (await interaction.reply({ content: problem, ...ephemeral }));

  await interaction.showModal(buildEditorModal(`formc:${results.id}:${role?.id ?? "0"}:${name}`, `New form: ${name}`));
}

async function edit(interaction: ChatInputCommandInteraction<"cached">) {
  const form = getFormByName(interaction.guildId, interaction.options.getString("form", true));
  if (!form) {
    return void (await interaction.reply({ content: "I couldn't find that form.", flags: MessageFlags.Ephemeral }));
  }
  const results = interaction.options.getChannel("results", false, [ChannelType.GuildText]);
  if (results) {
    const problem = postingProblem(results);
    if (problem) return void (await interaction.reply({ content: problem, flags: MessageFlags.Ephemeral }));
  }
  const role = interaction.options.getRole("accept_role");
  const removeRole = interaction.options.getBoolean("remove_role") ?? false;
  const roleId = removeRole ? "0" : (role?.id ?? form.accept_role_id ?? "0");

  await interaction.showModal(
    buildEditorModal(
      `forme:${form.id}:${results?.id ?? form.results_channel_id}:${roleId}`,
      `Edit: ${form.name}`,
      form.description ?? "",
      questionsToText(form.questions),
    ),
  );
}

async function remove(interaction: ChatInputCommandInteraction<"cached">) {
  const form = getFormByName(interaction.guildId, interaction.options.getString("form", true));
  if (!form) {
    return void (await interaction.reply({ content: "I couldn't find that form.", flags: MessageFlags.Ephemeral }));
  }
  deleteForm(form.id);
  await interaction.reply({
    content: `Deleted **${form.name}**. Its Apply buttons will now tell people the form is closed, so you can delete those panel messages.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function list(interaction: ChatInputCommandInteraction<"cached">) {
  const forms = listForms(interaction.guildId);
  if (forms.length === 0) {
    return void (await interaction.reply({
      content: "No forms yet. Make one with `/form create`.",
      flags: MessageFlags.Ephemeral,
    }));
  }
  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`Forms (${forms.length}/${MAX_FORMS})`)
    .addFields(
      forms.map((f) => ({
        name: f.name,
        value: [
          `${f.questions.length} question${f.questions.length === 1 ? "" : "s"} · results in <#${f.results_channel_id}>`,
          f.accept_role_id ? `Gives <@&${f.accept_role_id}> on accept` : "No role on accept",
        ].join("\n"),
      })),
    );
  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

export default command;
