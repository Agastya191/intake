import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { getFormByName } from "../db.js";
import { BRAND_COLOR, postingProblem } from "../forms.js";
import type { Command } from "../types.js";
import formCommand from "./form.js";

const command: Command = {
  data: new SlashCommandBuilder()
    .setName("panel")
    .setDescription("Post a message with a button members click to fill in a form.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName("form").setDescription("Which form").setRequired(true).setAutocomplete(true))
    .addChannelOption((o) =>
      o
        .setName("channel")
        .setDescription("Where to post it (default: this channel)")
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    )
    .addStringOption((o) =>
      o.setName("button").setDescription('Button text (default: "Apply")').setMaxLength(80),
    ),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({ content: "Use this in a server.", flags: MessageFlags.Ephemeral });
      return;
    }
    const form = getFormByName(interaction.guildId, interaction.options.getString("form", true));
    if (!form) {
      await interaction.reply({ content: "I couldn't find that form.", flags: MessageFlags.Ephemeral });
      return;
    }
    const channel =
      interaction.options.getChannel("channel", false, [ChannelType.GuildText, ChannelType.GuildAnnouncement]) ??
      interaction.channel;
    if (!channel || !channel.isSendable() || channel.isDMBased()) {
      await interaction.reply({ content: "I can't post in this channel.", flags: MessageFlags.Ephemeral });
      return;
    }
    const problem = postingProblem(channel);
    if (problem) {
      await interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });
      return;
    }

    const embed = new EmbedBuilder().setColor(BRAND_COLOR).setTitle(form.name);
    if (form.description) embed.setDescription(form.description);
    const button = new ButtonBuilder()
      .setCustomId(`apply:${form.id}`)
      .setLabel(interaction.options.getString("button") || "Apply")
      .setStyle(ButtonStyle.Primary);

    await channel.send({ embeds: [embed], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)] });
    await interaction.reply({ content: `Posted the **${form.name}** panel in ${channel}.`, flags: MessageFlags.Ephemeral });
  },

  autocomplete: formCommand.autocomplete,
};

export default command;
