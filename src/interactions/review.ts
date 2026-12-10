import {
  ActionRowBuilder,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { decideResponse, getForm, getResponse } from "../db.js";
import { roleProblem, truncate } from "../forms.js";

const ACCEPT_COLOR = 0x57f287;
const DENY_COLOR = 0xed4245;

type Decision = "accept" | "deny";

/** Staff = Manage Server anywhere, or Manage Messages in the results channel. */
function isStaff(interaction: ButtonInteraction | ModalSubmitInteraction): boolean {
  const p = interaction.memberPermissions;
  return !!p && (p.has(PermissionFlagsBits.ManageGuild) || p.has(PermissionFlagsBits.ManageMessages));
}

function parse(customId: string): { decision: Decision; responseId: number } {
  const [, decision, id] = customId.split(":");
  return { decision: decision === "accept" ? "accept" : "deny", responseId: Number(id) };
}

/** `review:<accept|deny>:<responseId>`: opens the optional-reason modal. */
export async function handleReviewButton(interaction: ButtonInteraction) {
  if (!isStaff(interaction)) {
    await interaction.reply({
      content: "Only staff (Manage Server, or Manage Messages here) can review responses.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const { decision, responseId } = parse(interaction.customId);
  const response = getResponse(responseId);
  if (!response || response.status !== "pending") {
    await interaction.reply({
      content: response ? `This response was already ${response.status}.` : "This response no longer exists (its form was deleted).",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  const reason = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("Reason (optional, sent to the applicant)")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(500);
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(`decide:${decision}:${responseId}`)
      .setTitle(decision === "accept" ? "Accept response" : "Deny response")
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(reason)),
  );
}

/** `decide:<accept|deny>:<responseId>`: records the decision, gives the role, DMs the applicant. */
export async function handleDecisionSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.inCachedGuild() || !interaction.isFromMessage()) return;
  if (!isStaff(interaction)) {
    await interaction.reply({ content: "Only staff can review responses.", flags: MessageFlags.Ephemeral });
    return;
  }
  const { decision, responseId } = parse(interaction.customId);
  const reason = interaction.fields.getTextInputValue("reason").trim();
  const response = getResponse(responseId);
  const form = response && getForm(response.form_id);
  if (!response || !form) {
    await interaction.reply({ content: "This response no longer exists.", flags: MessageFlags.Ephemeral });
    return;
  }
  // Atomic: if two staff click at once, only the first decision counts.
  if (!decideResponse(responseId, decision === "accept" ? "accepted" : "denied", interaction.user.id)) {
    const latest = getResponse(responseId);
    await interaction.reply({ content: `Someone already ${latest?.status ?? "decided"} this response.`, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferUpdate();

  const notes: string[] = [];
  const guild = interaction.guild;

  if (decision === "accept" && form.accept_role_id) {
    const problem = roleProblem(guild, form.accept_role_id);
    const member = problem ? null : await guild.members.fetch(response.user_id).catch(() => null);
    if (problem) notes.push(`Role not given: ${problem}`);
    else if (!member) notes.push("Role not given: they're no longer in the server.");
    else {
      await member.roles
        .add(form.accept_role_id, `intake: ${form.name} accepted by ${interaction.user.username}`)
        .then(() => notes.push(`Gave <@&${form.accept_role_id}>.`))
        .catch((err) => {
          console.error("[decide] role add failed", err);
          notes.push("Role not given: Discord refused (check my role position and permissions).");
        });
    }
  }

  const verb = decision === "accept" ? "accepted" : "denied";
  const dm = [`Your **${form.name}** response in **${guild.name}** was **${verb}**.`];
  if (reason) dm.push(`Reason: ${reason}`);
  const dmSent = await interaction.client.users
    .send(response.user_id, { content: dm.join("\n"), allowedMentions: { parse: [] } })
    .then(() => true)
    .catch(() => false);
  notes.push(dmSent ? "Applicant was notified by DM." : "Couldn't DM the applicant (their DMs are closed).");

  const original = interaction.message.embeds[0];
  const embed = (original ? EmbedBuilder.from(original) : new EmbedBuilder())
    .setColor(decision === "accept" ? ACCEPT_COLOR : DENY_COLOR)
    .addFields(
      {
        name: decision === "accept" ? "✅ Accepted" : "❌ Denied",
        value: truncate(
          [`By ${interaction.user} <t:${Math.floor(Date.now() / 1000)}:R>`, reason && `Reason: ${reason}`]
            .filter(Boolean)
            .join("\n"),
          1024,
        ),
      },
      { name: "Notes", value: truncate(notes.join("\n"), 1024) },
    );
  await interaction.editReply({ embeds: [embed], components: [], allowedMentions: { parse: [] } });
}
