import {
  ActionRowBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type Guild,
  type GuildBasedChannel,
} from "discord.js";
import type { Question } from "./db.js";

/** Free tier limits. Discord modals hold at most 5 inputs, so 5 questions is also a hard cap. */
export const MAX_FORMS = 3;
export const MAX_QUESTIONS = 5;
export const MAX_QUESTION_LENGTH = 100; // a text input's placeholder holds 100 characters
export const LABEL_LENGTH = 45; // a text input's label holds 45 characters

export const BRAND_COLOR = 0x5865f2;

/** Parses "one question per line", where a leading "?" marks the question optional. */
export function parseQuestions(raw: string): { questions: Question[] } | { error: string } {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Add at least one question." };
  if (lines.length > MAX_QUESTIONS) {
    return { error: `Forms can have up to ${MAX_QUESTIONS} questions (you wrote ${lines.length}).` };
  }
  const questions: Question[] = [];
  for (const line of lines) {
    const optional = line.startsWith("?");
    const text = (optional ? line.slice(1) : line).trim();
    if (!text) return { error: "One of the lines is just a `?` with no question after it." };
    if (text.length > MAX_QUESTION_LENGTH) {
      return { error: `Questions can be up to ${MAX_QUESTION_LENGTH} characters. This one is too long:\n> ${text}` };
    }
    questions.push({ text, required: !optional });
  }
  return { questions };
}

export function questionsToText(questions: Question[]): string {
  return questions.map((q) => (q.required ? q.text : `? ${q.text}`)).join("\n");
}

export function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}

/** The admin-facing modal for writing a form's description and questions. */
export function buildEditorModal(customId: string, title: string, description = "", questions = ""): ModalBuilder {
  const desc = new TextInputBuilder()
    .setCustomId("description")
    .setLabel("Description (shown above the Apply button)")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(1000);
  if (description) desc.setValue(description);

  const qs = new TextInputBuilder()
    .setCustomId("questions")
    .setLabel(`Questions: one per line, up to ${MAX_QUESTIONS}`)
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(MAX_QUESTIONS * (MAX_QUESTION_LENGTH + 3))
    .setPlaceholder("Why do you want to join staff?\nHow old are you?\n? Anything else? (a leading ? = optional)");
  if (questions) qs.setValue(questions);

  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(truncate(title, 45))
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(desc),
      new ActionRowBuilder<TextInputBuilder>().addComponents(qs),
    );
}

/** The member-facing modal for filling in a form. */
export function buildAnswerModal(customId: string, formName: string, questions: Question[]): ModalBuilder {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(truncate(formName, 45));
  questions.forEach((q, i) => {
    const input = new TextInputBuilder()
      .setCustomId(`q${i}`)
      .setLabel(truncate(q.text, LABEL_LENGTH))
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(q.required)
      .setMaxLength(1000);
    // A long question doesn't fit the label, so show it in full as the placeholder.
    if (q.text.length > LABEL_LENGTH) input.setPlaceholder(q.text);
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  });
  return modal;
}

/** Returns a problem message if the bot can't post embeds in the channel, otherwise null. */
export function postingProblem(channel: GuildBasedChannel): string | null {
  const me = channel.guild.members.me;
  const perms = me && channel.permissionsFor(me);
  if (!perms) return `I can't check my permissions in ${channel}.`;
  const missing: string[] = [];
  if (!perms.has(PermissionFlagsBits.ViewChannel)) missing.push("View Channel");
  if (!perms.has(PermissionFlagsBits.SendMessages)) missing.push("Send Messages");
  if (!perms.has(PermissionFlagsBits.EmbedLinks)) missing.push("Embed Links");
  return missing.length ? `I need **${missing.join(", ")}** in ${channel}.` : null;
}

/** Returns a warning if the bot won't be able to give this role on accept, otherwise null. */
export function roleProblem(guild: Guild, roleId: string): string | null {
  const role = guild.roles.cache.get(roleId);
  const me = guild.members.me;
  if (!role) return "That role no longer exists.";
  if (role.managed || role.id === guild.id) return `${role} is managed by Discord or an integration, so I can't give it.`;
  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) return "I need the **Manage Roles** permission to give roles.";
  if (me.roles.highest.comparePositionTo(role) <= 0) {
    return `My highest role must be above ${role} in Server Settings → Roles, or I can't give it.`;
  }
  return null;
}
