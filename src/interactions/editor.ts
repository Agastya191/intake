import { ChannelType, MessageFlags, type ModalSubmitInteraction } from "discord.js";
import { createForm, getForm, getFormByName, listForms, updateForm } from "../db.js";
import { MAX_FORMS, parseQuestions, postingProblem, roleProblem } from "../forms.js";

/** Handles the admin editor modal: `formc:<channelId>:<roleId|0>:<name>` and `forme:<formId>:<channelId>:<roleId|0>`. */
export async function handleEditorSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.inCachedGuild()) return;
  const [kind, ...parts] = interaction.customId.split(":");
  const description = interaction.fields.getTextInputValue("description").trim() || null;
  const rawQuestions = interaction.fields.getTextInputValue("questions");
  const reply = (content: string) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  const parsed = parseQuestions(rawQuestions);
  if ("error" in parsed) {
    // Echo their text back so they don't lose it.
    await reply(`${parsed.error}\n\nHere's what you wrote, so you can copy it and try again:\n\`\`\`\n${rawQuestions.slice(0, 1500)}\n\`\`\``);
    return;
  }

  let channelId: string;
  let roleId: string | null;
  let formName: string;

  if (kind === "formc") {
    const [cId, rId, ...nameParts] = parts;
    channelId = cId!;
    roleId = rId === "0" ? null : rId!;
    formName = nameParts.join(":");
    // Re-check: another admin may have created a form in the meantime.
    if (getFormByName(interaction.guildId, formName)) return void (await reply(`A form called **${formName}** already exists.`));
    if (listForms(interaction.guildId).length >= MAX_FORMS) {
      return void (await reply(`This server already has ${MAX_FORMS} forms, the current limit.`));
    }
    createForm({
      guildId: interaction.guildId,
      name: formName,
      description,
      questions: parsed.questions,
      resultsChannelId: channelId,
      acceptRoleId: roleId,
    });
  } else {
    const [fId, cId, rId] = parts;
    const form = getForm(Number(fId));
    if (!form || form.guild_id !== interaction.guildId) return void (await reply("That form was deleted."));
    channelId = cId!;
    roleId = rId === "0" ? null : rId!;
    formName = form.name;
    updateForm(form.id, { description, questions: parsed.questions, resultsChannelId: channelId, acceptRoleId: roleId });
  }

  const lines = [
    `${kind === "formc" ? "Created" : "Updated"} **${formName}** with ${parsed.questions.length} question${parsed.questions.length === 1 ? "" : "s"}. Responses go to <#${channelId}>.`,
  ];
  const channel = interaction.guild.channels.cache.get(channelId);
  const channelIssue = channel?.type === ChannelType.GuildText ? postingProblem(channel) : "The results channel is gone.";
  if (channelIssue) lines.push(`⚠️ ${channelIssue}`);
  if (roleId) {
    const issue = roleProblem(interaction.guild, roleId);
    lines.push(issue ? `⚠️ Accepting will give <@&${roleId}>, but: ${issue}` : `Accepting gives <@&${roleId}>.`);
  }
  if (kind === "formc") lines.push("Next: `/panel` to post the Apply button.");
  await interaction.reply({ content: lines.join("\n"), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}
