import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { BRAND_COLOR, MAX_FORMS, MAX_QUESTIONS } from "../forms.js";
import type { Command } from "../types.js";

const command: Command = {
  data: new SlashCommandBuilder()
    .setName("intake")
    .setDescription("How to set up forms and applications.")
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor(BRAND_COLOR)
      .setTitle("intake: forms for your server")
      .setDescription(
        [
          "**1.** `/form create` with a name and a private results channel. Optionally pick a role to give on accept.",
          `**2.** Write up to ${MAX_QUESTIONS} questions, one per line. Start a line with \`?\` to make it optional.`,
          "**3.** `/panel` posts an Apply button wherever you want it.",
          "**4.** Responses show up in the results channel. Staff click **Accept** or **Deny**, add an optional reason, and the applicant gets a DM.",
          "",
          "Staff need **Manage Server**, or **Manage Messages** in the results channel, to review responses.",
          `To give roles, I need **Manage Roles**, and my role must be above the role I'm giving. Up to ${MAX_FORMS} forms per server.`,
        ].join("\n"),
      );
    const support = process.env.SUPPORT_URL;
    if (support) embed.addFields({ name: "Need help?", value: support });
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};

export default command;
