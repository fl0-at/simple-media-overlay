export function getVisibleLineRange(currentIndex: number, total: number, lineCount: number) {
  const safeIndex = currentIndex === -1 ? 0 : currentIndex;
  const previousLines = Math.floor((lineCount - 1) / 2);
  const nextLines = lineCount - previousLines - 1;
  return {
    start: Math.max(0, safeIndex - previousLines),
    end: Math.min(total, safeIndex + nextLines + 1),
  };
}
