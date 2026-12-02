export interface ReadingStats {
  words: number;
  minutes: number;
}

/**
 * 统计中文文章字数并估算阅读时长（中文约 350 字/分，英文约 200 词/分）。
 */
export function getReadingStats(rawBody: string | undefined): ReadingStats {
  if (!rawBody) {
    return { words: 0, minutes: 1 };
  }

  // 去除代码块、行内代码、数学块、HTML 标签与 Markdown 符号干扰
  const cleaned = rawBody
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~|]/g, ' ');

  const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? [];
  const latinMatches = cleaned
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
    .match(/[A-Za-z0-9_'-]+/g) ?? [];

  const cjkCount = cjkMatches.length;
  const latinCount = latinMatches.length;
  const totalWords = cjkCount + latinCount;
  const minutes = Math.max(1, Math.ceil(cjkCount / 350 + latinCount / 200));

  return {
    words: totalWords,
    minutes,
  };
}
