import React from 'react';

export type RichTextNode =
  | {type: 'text'; text: string}
  | {type: 'br'}
  | {
      type: 'element';
      tag: 'strong' | 'em' | 'u' | 's' | 'span';
      color?: string;
      backgroundColor?: string;
      children: RichTextNode[];
    };

export function rgbOrHexToHex(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const shortMatch = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i,
  );
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbMatch[1])));
    const g = Math.max(0, Math.min(255, Number(rgbMatch[2])));
    const b = Math.max(0, Math.min(255, Number(rgbMatch[3])));
    // Skip fully transparent rgba(..., ..., ..., 0)
    if (/rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(trimmed)) {
      return '';
    }
    return (
      '#' +
      [r, g, b]
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  }
  return '';
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeNodesToHtml(
  nodes: RichTextNode[],
  multiline: boolean,
): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') {
        return escapeHtmlText(node.text);
      }
      if (node.type === 'br') {
        return multiline ? '<br>' : ' ';
      }
      const inner = serializeNodesToHtml(node.children, multiline);
      if (!inner) return '';
      if (node.tag === 'span') {
        const styles: string[] = [];
        if (node.color) styles.push(`color:${node.color}`);
        if (node.backgroundColor) {
          styles.push(`background-color:${node.backgroundColor}`);
        }
        if (styles.length === 0) return inner;
        return `<span style="${styles.join(';')}">${inner}</span>`;
      }
      return `<${node.tag}>${inner}</${node.tag}>`;
    })
    .join('');
}

function convertDomNode(
  domNode: Node,
  multiline: boolean,
): RichTextNode[] {
  if (domNode.nodeType === Node.TEXT_NODE) {
    const text = (domNode.textContent || '').replace(/\u00a0/g, ' ');
    return text ? [{type: 'text', text}] : [];
  }
  if (domNode.nodeType !== Node.ELEMENT_NODE) {
    return [];
  }

  const el = domNode as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') {
    return [];
  }
  if (tag === 'br') {
    return multiline ? [{type: 'br'}] : [{type: 'text', text: ' '}];
  }

  const children = Array.from(el.childNodes).flatMap((child) =>
    convertDomNode(child, multiline),
  );

  // Handle block containers emitted by Enter/paste inside contentEditable
  if (tag === 'div' || tag === 'p') {
    if (!multiline) return children;
    const hasFollowing = Boolean(el.nextSibling);
    const endsWithBr =
      children.length > 0 && children[children.length - 1].type === 'br';
    if (children.length === 0) {
      return [{type: 'br'}];
    }
    return hasFollowing && !endsWithBr ? [...children, {type: 'br'}] : children;
  }

  if (tag === 'strong' || tag === 'b') {
    return children.length > 0
      ? [{type: 'element', tag: 'strong', children}]
      : [];
  }
  if (tag === 'em' || tag === 'i') {
    return children.length > 0
      ? [{type: 'element', tag: 'em', children}]
      : [];
  }
  if (tag === 'u') {
    return children.length > 0
      ? [{type: 'element', tag: 'u', children}]
      : [];
  }
  if (tag === 's' || tag === 'del' || tag === 'strike') {
    return children.length > 0
      ? [{type: 'element', tag: 's', children}]
      : [];
  }
  if (tag === 'mark') {
    const bg = rgbOrHexToHex(el.style?.backgroundColor) || '#FEF08A';
    return children.length > 0
      ? [{type: 'element', tag: 'span', backgroundColor: bg, children}]
      : [];
  }

  let wrapped = children;
  if (wrapped.length === 0) return [];

  const color =
    rgbOrHexToHex(el.style?.color) ||
    (tag === 'font' ? rgbOrHexToHex(el.getAttribute('color')) : '');
  const backgroundColor = rgbOrHexToHex(el.style?.backgroundColor);
  const fontWeight = (el.style?.fontWeight || '').toLowerCase();
  const fontStyle = (el.style?.fontStyle || '').toLowerCase();
  const textDecoration = (
    el.style?.textDecorationLine ||
    el.style?.textDecoration ||
    ''
  ).toLowerCase();

  if (fontWeight === 'bold' || Number(fontWeight) >= 600) {
    wrapped = [{type: 'element', tag: 'strong', children: wrapped}];
  }
  if (fontStyle === 'italic') {
    wrapped = [{type: 'element', tag: 'em', children: wrapped}];
  }
  if (textDecoration.includes('underline')) {
    wrapped = [{type: 'element', tag: 'u', children: wrapped}];
  }
  if (textDecoration.includes('line-through')) {
    wrapped = [{type: 'element', tag: 's', children: wrapped}];
  }
  if (color || backgroundColor) {
    wrapped = [
      {
        type: 'element',
        tag: 'span',
        ...(color ? {color} : {}),
        ...(backgroundColor ? {backgroundColor} : {}),
        children: wrapped,
      },
    ];
  }

  return wrapped;
}

export function parseRichInlineNodes(
  raw: string,
  multiline: boolean = true,
): RichTextNode[] {
  const input = (raw || '').replace(/\r\n/g, '\n');
  if (!input) return [];

  // Fast path for plain text without markup
  if (!input.includes('<') && !input.includes('&')) {
    if (!multiline) {
      return [{type: 'text', text: input.replace(/\n+/g, ' ')}];
    }
    const parts = input.split('\n');
    const nodes: RichTextNode[] = [];
    parts.forEach((part, idx) => {
      if (part) nodes.push({type: 'text', text: part});
      if (idx < parts.length - 1) nodes.push({type: 'br'});
    });
    return nodes;
  }

  if (typeof DOMParser === 'undefined') {
    return [{type: 'text', text: input.replace(/<[^>]*>/g, '')}];
  }

  const normalizedSource = multiline ? input.replace(/\n/g, '<br>') : input;
  try {
    const doc = new DOMParser().parseFromString(normalizedSource, 'text/html');
    const nodes = Array.from(doc.body.childNodes).flatMap((child) =>
      convertDomNode(child, multiline),
    );
    // Trim trailing synthetic <br>
    while (nodes.length > 0 && nodes[nodes.length - 1].type === 'br') {
      nodes.pop();
    }
    return nodes;
  } catch {
    return [{type: 'text', text: input.replace(/<[^>]*>/g, '')}];
  }
}

export function sanitizeRichInlineHtml(
  raw: string,
  multiline: boolean = true,
): string {
  if (!raw) return '';
  const nodes = parseRichInlineNodes(raw, multiline);
  const serialized = serializeNodesToHtml(nodes, multiline);
  return multiline ? serialized : serialized.replace(/\s*\n+\s*/g, ' ');
}

export function stripRichInlineText(raw: string): string {
  if (!raw) return '';
  if (!raw.includes('<') && !raw.includes('&')) return raw;
  const nodes = parseRichInlineNodes(raw, true);
  const collect = (list: RichTextNode[]): string =>
    list
      .map((node) => {
        if (node.type === 'text') return node.text;
        if (node.type === 'br') return '\n';
        return collect(node.children);
      })
      .join('');
  return collect(nodes);
}

function renderNodes(nodes: RichTextNode[], keyPrefix: string): React.ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    if (node.type === 'text') {
      return <React.Fragment key={key}>{node.text}</React.Fragment>;
    }
    if (node.type === 'br') {
      return <br key={key} />;
    }
    const children = renderNodes(node.children, key);
    if (node.tag === 'strong') {
      return (
        <strong key={key} className="font-bold">
          {children}
        </strong>
      );
    }
    if (node.tag === 'em') {
      return (
        <em key={key} className="italic">
          {children}
        </em>
      );
    }
    if (node.tag === 'u') {
      return (
        <u key={key} className="underline underline-offset-2">
          {children}
        </u>
      );
    }
    if (node.tag === 's') {
      return (
        <s key={key} className="line-through">
          {children}
        </s>
      );
    }
    const style: React.CSSProperties = {
      ...(node.color ? {color: node.color} : {}),
      ...(node.backgroundColor
        ? {
            backgroundColor: node.backgroundColor,
            padding: '0.06em 0.28em',
            borderRadius: '0.26em',
            boxDecorationBreak: 'clone',
            WebkitBoxDecorationBreak: 'clone',
          }
        : {}),
    };
    return (
      <span key={key} style={style}>
        {children}
      </span>
    );
  });
}

interface RichInlineTextProps {
  value: string;
  multiline?: boolean;
}

export const RichInlineText: React.FC<RichInlineTextProps> = ({
  value,
  multiline = true,
}) => {
  const nodes = React.useMemo(
    () => parseRichInlineNodes(value, multiline),
    [value, multiline],
  );
  return <>{renderNodes(nodes, 'rt')}</>;
};
