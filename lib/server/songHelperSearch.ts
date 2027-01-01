const REFERENCE_HINT =
  /\b(like|similar to|inspired by|in the style of|sounds? like|sound like|cover of|remake of|tribute to|referenc(?:e|ing)|as made by|produced by|style of)\b/i;

const QUOTED_TITLE = /["“'][^"”']{2,80}["”']/;

const CAPITALIZED_NAME = /\b[A-Z][A-Za-z0-9'&.-]+(?:\s+[A-Z][A-Za-z0-9'&.-]+)+\b/;

/** True when the user names a reference song or artist that is worth looking up. */
export function songHelperMentionsReference(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  return REFERENCE_HINT.test(value) || QUOTED_TITLE.test(value) || CAPITALIZED_NAME.test(value);
}

export function songHelperShouldSearch(input: {
  userText: string;
  messages?: ReadonlyArray<{ role: string; content: string }>;
}): boolean {
  if (songHelperMentionsReference(input.userText)) return true;
  return (input.messages ?? []).some(
    message => message.role === 'user' && songHelperMentionsReference(message.content)
  );
}
