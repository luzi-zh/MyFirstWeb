function walk(node, visitor) {
  visitor(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      walk(child, visitor);
    }
  }
}

/**
 * 自动为 Markdown 正文中的站内根路径（`/images/...`、`/...`）拼接 Astro `base` 前缀。
 */
export default function remarkBaseUrl(base = '') {
  const prefix = typeof base === 'string' ? base.replace(/\/+$/, '') : '';

  return (tree) => {
    if (!prefix) return;

    walk(tree, (node) => {
      if ((node.type !== 'image' && node.type !== 'link') || typeof node.url !== 'string') {
        return;
      }

      const url = node.url;
      if (!url.startsWith('/') || url.startsWith('//')) {
        return;
      }
      if (url === prefix || url.startsWith(`${prefix}/`)) {
        return;
      }

      node.url = url === '/' ? `${prefix}/` : `${prefix}${url}`;
    });
  };
}
