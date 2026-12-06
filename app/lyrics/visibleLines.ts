export function getVisibleLineRange(currentIndex: number, total: number, lineCount: number) {
  const safeIndex = currentIndex === -1 ? 0 : currentIndex;
  const surroundingLines = Math.floor(lineCount / 2);
  return {
    start: Math.max(0, safeIndex - surroundingLines),
    end: Math.min(total, safeIndex + surroundingLines + 1),
  };
}
