/** 字素簇切分器：无状态可复用，避免每条出站消息都新建一个 */
const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * 将过长的文本按段落分块（微信单条消息有长度限制）。
 * 优先按换行分段，尽量在段落边界切分，避免破坏 markdown 结构。
 */
export function chunkText(text: string, maxLen = 4000): string[] {
  if (!Number.isSafeInteger(maxLen) || maxLen < 2) {
    throw new RangeError("分块长度必须为至少 2 的安全整数");
  }
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const paragraphs = text.split(/\n{2,}/);
  let current = "";
  for (const para of paragraphs) {
    if ((current + "\n\n" + para).length > maxLen && current) {
      chunks.push(current);
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (current) chunks.push(current);
  // 单段仍超长时硬切。
  // 不能用 charCodeAt 判断代理对：ZWJ 组合（👨‍👩‍👧）、肤色修饰（👋🏽）、
  // 区域指示符国旗（🇨🇳）都是多个码点组成的单个字素簇，切在中间同样会乱码。
  // Intl.Segmenter 按字素簇切分，从根本上避免拆散用户可见字符。
  const result: string[] = [];
  for (const chunk of chunks) {
    let current = "";
    let currentLen = 0;
    for (const { segment } of GRAPHEME_SEGMENTER.segment(chunk)) {
      if (currentLen + segment.length > maxLen && current) {
        result.push(current);
        current = "";
        currentLen = 0;
      }
      current += segment;
      currentLen += segment.length;
    }
    if (current) result.push(current);
  }
  return result;
}
