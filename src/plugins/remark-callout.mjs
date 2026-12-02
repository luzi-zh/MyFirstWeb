const CALLOUT_MAP = {
  NOTE: { cls: 'callout-note', title: '注记' },
  TIP: { cls: 'callout-tip', title: '提示' },
  IMPORTANT: { cls: 'callout-important', title: '要点' },
  WARNING: { cls: 'callout-warning', title: '注意' },
};

const MARKER_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING)\](?:\s+(.*))?$/i;

function walk(node, visitor) {
  visitor(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      walk(child, visitor);
    }
  }
}

/**
 * 识别 GitHub 风格的 `> [!NOTE]` / `> [!TIP]` / `> [!IMPORTANT]` / `> [!WARNING]` 引用块，
 * 将其转为带有语义类名与中文标题的 `<aside class="callout ...">`。
 */
export default function remarkCallout() {
  return (tree) => {
    walk(tree, (node) => {
      if (node.type !== 'blockquote' || !Array.isArray(node.children) || node.children.length === 0) {
        return;
      }

      const firstChild = node.children[0];
      if (firstChild.type !== 'paragraph' || !Array.isArray(firstChild.children) || firstChild.children.length === 0) {
        return;
      }

      const firstInline = firstChild.children[0];
      if (firstInline.type !== 'text' || typeof firstInline.value !== 'string') {
        return;
      }

      const lines = firstInline.value.split('\n');
      const match = lines[0].trim().match(MARKER_RE);
      if (!match) {
        return;
      }

      const kind = match[1].toUpperCase();
      const customTitle = match[2]?.trim();
      const meta = CALLOUT_MAP[kind];
      if (!meta) {
        return;
      }

      // 剥离首行标记，保留同一段落后续文本或后续子节点
      const remainingLines = lines.slice(1).join('\n').replace(/^\s+/, '');
      if (remainingLines.length > 0) {
        firstInline.value = remainingLines;
      } else {
        firstChild.children.shift();
        // 如果紧接着是 softbreak/text 换行，清掉开头空白
        if (firstChild.children[0]?.type === 'break') {
          firstChild.children.shift();
        }
        if (firstChild.children.length === 0) {
          node.children.shift();
        }
      }

      node.data = node.data || {};
      node.data.hName = 'aside';
      node.data.hProperties = {
        className: ['callout', meta.cls],
        'data-callout-title': customTitle || meta.title,
      };
    });
  };
}
