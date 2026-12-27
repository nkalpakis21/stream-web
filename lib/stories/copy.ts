export const STORY_YOUR = 'Your story';
export const STORY_POST_AS = 'Post as';
export const STORY_CREATE_ARTIST_BODY = 'Create an artist to post a story.';
export const STORY_CREATE_ARTIST = 'Create artist';
export const STORY_ADD = 'Add to story';
export const STORY_RECENTS = 'Recents';
export const STORY_CAP_HINT = 'Up to 10 stories per artist';
export const STORY_CAMERA = 'Camera';
export const STORY_AA = 'Aa';
export const STORY_TYPE = 'Type something';
export const STORY_DONE = 'Done';
export const STORY_SHARE = 'Share to story';
export const STORY_DISCARD_TITLE = 'Discard this story?';
export const STORY_DISCARD = 'Discard';
export const STORY_KEEP_EDITING = 'Keep editing';
export const STORY_POST_FAILED = "Couldn't post your story.";
export const STORY_TRY_AGAIN = 'Try again';
export const STORY_LIMIT = 'This artist has 10 stories up. Try again when one expires.';
export const STORY_DELETE = 'Delete';
export const STORY_DELETE_TITLE = 'Delete this story?';
export const STORY_CANCEL = 'Cancel';
export const STORY_REPORT = 'Report story';
export const STORY_UNAVAILABLE = 'This story is no longer available.';
export const STORY_A11Y_ADD = 'Add to your story';
export const STORY_A11Y_NEXT = 'Next photo';
export const STORY_A11Y_PREV = 'Previous photo';
export const STORY_A11Y_CLOSE = 'Close story';
export const STORY_A11Y_TEXT = 'Add text';
export const STORY_A11Y_MORE = 'More options';

export function storyCountLabel(count: number): string {
  if (count <= 0) return 'No stories up';
  if (count === 1) return '1 story up';
  return `${count} stories up`;
}

export function postingAsLabel(artistName: string): string {
  return `Posting as ${artistName}`;
}

export function blockArtistLabel(name: string): string {
  return `Block ${name}`;
}

export function storyA11yLabel(artistName: string, seen: boolean): string {
  return seen ? `${artistName}'s story, seen` : `${artistName}'s story, new`;
}
