export interface RichTextSegment {
  type: 'text' | 'mention' | 'hashtag';
  value: string;
}

const TOKEN_REGEX = /(@[A-Za-z0-9_]{3,60}|#[A-Za-z0-9_]+)/g;

export function parseRichText(value: string | null | undefined): RichTextSegment[] {
  if (!value) {
    return [];
  }

  const segments: RichTextSegment[] = [];
  let lastIndex = 0;

  for (const match of value.matchAll(TOKEN_REGEX)) {
    const token = match[0];
    const index = match.index ?? 0;

    if (index > lastIndex) {
      segments.push({ type: 'text', value: value.slice(lastIndex, index) });
    }

    segments.push({
      type: token.startsWith('@') ? 'mention' : 'hashtag',
      value: token
    });

    lastIndex = index + token.length;
  }

  if (lastIndex < value.length) {
    segments.push({ type: 'text', value: value.slice(lastIndex) });
  }

  return segments;
}
