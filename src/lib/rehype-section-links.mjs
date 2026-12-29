// Makes each heading a link to its own section. The heading's words go inside
// the link and nothing is added to them: Nutshell finds a section by its
// heading's text, and the search index and screen readers read it too.
// Runs after rehypeHeadingIds.
export default function rehypeSectionLinks() {
  return (tree) => {
    for (const node of tree.children) {
      if (node.type !== 'element' || !/^h[2-6]$/.test(node.tagName) || !node.properties?.id) continue;
      if (node.children.some((c) => c.tagName === 'a')) continue; // a link cannot hold another
      node.children = [{ type: 'element', tagName: 'a', properties: { href: `#${node.properties.id}` }, children: node.children }];
    }
  };
}
