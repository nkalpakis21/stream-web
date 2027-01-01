export const SONG_HELPER_COPY = {
  entry: 'Help me write it',
  makeASong: 'Make a song',
  makeANewVersion: 'Make a new version',
  title: 'Producer',
  firstOpenTitle: 'What should we write?',
  firstOpenBody:
    'Tell me a rough idea. I’ll suggest a prompt, style and lyrics. Nothing gets made until you tap Generate song.',
  starterQuestion: "What's the song about?",
  starters: [
    'Turn my idea into a song',
    'Write lyrics about…',
    'Which artist fits this?',
    'Make it sound more…',
  ],
  revisionStarters: ['Make it sound more…', 'Tighten the lyrics', 'Try a different artist'],
  composerPlaceholder: 'Message Producer',
  openProducer: 'Open Producer',
  send: 'Send message',
  close: 'Close Producer',
  resize: 'Resize Producer',
  writing: 'Producer is writing',
  proposal: 'Song proposal',
  nothingMade: 'Nothing is made yet',
  useThis: 'Use this',
  used: 'Used',
  keepChatting: 'Keep chatting',
  edited: 'Edited',
  showAll: 'Show all',
  showLess: 'Show less',
  showAllLyrics: 'Show all lyrics',
  showFewerLyrics: 'Show fewer lyrics',
  addedToForm: 'Added to the form',
  addedToFormDesktop: 'Added to the form. Edit anything you like, then tap Generate song.',
  shortened: 'Shortened to fit 1,000 characters',
  dailyCap: "You've hit today's limit. Your draft is saved. Try again tomorrow.",
  cappedComposer: 'Producer is back tomorrow',
  error: "Couldn't get a reply.",
  tryAgain: 'Try again',
  networkTitle: "Couldn't reach Producer",
  networkBody: 'Check your connection and try again. Your message is still here.',
  notSent: 'Not sent',
  offTopic: 'I can only help with your song.',
  revisionStay: 'The original stays as it is.',
  generate: 'Generate song',
  suggested: 'Suggested',
  styleOrMood: 'Style or mood',
  confirmReplace: 'Replace the edits in the form with this proposal?',
  replace: 'Replace',
  cancel: 'Cancel',
} as const;

export function startingFrom(title: string): string {
  return `Starting from ${title}`;
}

export function revisionHelper(title: string): string {
  return `This is a new version of ${title}. The original stays as it is. What should change?`;
}

export function makeASongLabel(artistName: string): string {
  return `Make a song with ${artistName}. Opens Producer.`;
}

export function makeANewVersionLabel(songTitle: string): string {
  return `Make a new version of ${songTitle}. The original stays as it is.`;
}

export function counterLabel(kind: 'Prompt' | 'Lyrics' | 'Style', count: number, max: number): string {
  if (count > max) return `${kind}, ${count} of ${max.toLocaleString('en-US')} characters, over the limit`;
  return `${kind}, ${count} of ${max.toLocaleString('en-US')} characters`;
}
