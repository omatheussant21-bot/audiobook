export function formatDuration(words: number, wordsPerMinute = 145): string {
  const minutes = Math.max(1, Math.round(words / wordsPerMinute));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}min` : `${minutes} min`;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function calculateProgress(chapterSizes: number[], chapterIndex: number, paragraphIndex: number): number {
  const total = chapterSizes.reduce((sum, size) => sum + size, 0);
  if (!total) return 0;
  const safeChapter = Math.max(0, Math.min(chapterIndex, chapterSizes.length - 1));
  const before = chapterSizes.slice(0, safeChapter).reduce((sum, size) => sum + size, 0);
  const within = Math.max(0, Math.min(paragraphIndex + (chapterSizes[safeChapter] ? 1 : 0), chapterSizes[safeChapter] ?? 0));
  return Math.round(((before + within) / total) * 100);
}
