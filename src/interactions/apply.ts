import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { createResponse, deleteResponse, getForm, hasPending, setResponseMessage } from "../db.js";
import { buildAnswerModal, postingProblem, truncate } from "../forms.js";

export const PENDING_COLOR = 0xfee75c;

/** `apply:<formId>`: a member clicked a panel's Apply button. */
export async function handleApplyButton(interaction: ButtonInteraction) {
  const form = getForm(Number(interaction.customId.split(":")[1]));
  if (!form || form.guild_id !== interaction.guildId) {
    await interaction.reply({ content: "This form is closed.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (hasPending(form.id, interaction.user.id)) {
    await interaction.reply({
      content: "You already have a response waiting for review. You'll get a DM when staff decide.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.showModal(buildAnswerModal(`answer:${form.id}`, form.name, form.questions));
}

/** `answer:<formId>`: a member submitted their answers. */
export async function handleAnswerSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.inCachedGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const form = getForm(Number(interaction.customId.split(":")[1]));
  if (!form || form.guild_id !== interaction.guildId) {
    await interaction.editReply("This form was closed while you were filling it in, sorry.");
    return;
  }
  if (hasPending(form.id, interaction.user.id)) {
    await interaction.editReply("You already have a response waiting for review.");
    return;
  }
  const channel = interaction.guild.channels.cache.get(form.results_channel_id);
  if (channel?.type !== ChannelType.GuildText || postingProblem(channel)) {
    console.warn(`[answer] form ${form.id}: results channel missing or not writable`);
    await interaction.editReply(
      "I couldn't deliver your response because this form's results channel is missing or I can't post there. Please let the server staff know.",
    );
    return;
  }

  const responseId = createResponse(form, interaction.user.id);
  const user = interaction.user;
  const embed = new EmbedBuilder()
    .setColor(PENDING_COLOR)
    .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() })
    .setTitle(truncate(`New response: ${form.name}`, 256))
    .setDescription(`From ${user} (\`${user.id}\`)`)
    .addFields(
      form.questions.map((q, i) => ({
        name: truncate(q.text, 256),
        value: truncate(interaction.fields.getTextInputValue(`q${i}`).trim(), 1024) || "*No answer*",
      })),
    )
    .setFooter({ text: `Response #${responseId}` })
    .setTimestamp();
  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`review:accept:${responseId}`).setLabel("Accept").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`review:deny:${responseId}`).setLabel("Deny").setStyle(ButtonStyle.Danger),
  );

  try {
    const msg = await channel.send({ embeds: [embed], components: [buttons], allowedMentions: { parse: [] } });
    setResponseMessage(responseId, channel.id, msg.id);
  } catch (err) {
    deleteResponse(responseId); // don't leave them stuck as "pending" for a response staff never saw
    throw err;
  }
  await interaction.editReply(`Submitted! Staff will review your **${form.name}** response, and I'll DM you the result.`);
}
