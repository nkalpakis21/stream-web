/**
 * Small DOM for client-component tests. Enough for createRoot, focus, and clicks.
 */

type Listener = (event: DispatchEvent) => void;

type DispatchEvent = {
  type: string;
  key: string;
  shiftKey: boolean;
  target: DomNode;
  currentTarget: DomNode | null;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
  button: number;
  clientX: number;
  clientY: number;
  timeStamp: number;
  isTrusted: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
};

class Style {
  setProperty(name: string, value: string) {
    (this as unknown as Record<string, string>)[name] = value;
  }
}

export class DomNode {
  nodeType: number;
  nodeName: string;
  childNodes: DomNode[] = [];
  parentNode: DomNode | null = null;
  ownerDocument: DomDocument | null = null;
  style = new Style();
  attributes = new Map<string, string>();
  private classValue = '';
  private textValue = '';
  private listeners = new Map<string, Set<Listener>>();
  namespaceURI = 'http://www.w3.org/1999/xhtml';

  constructor(nodeType: number, nodeName: string) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
  }

  get tagName() {
    return this.nodeName;
  }

  get className() {
    return this.classValue;
  }

  set className(value: string) {
    this.classValue = String(value);
    this.attributes.set('class', this.classValue);
  }

  get id() {
    return this.getAttribute('id') ?? '';
  }

  set id(value: string) {
    this.setAttribute('id', String(value));
  }

  get disabled() {
    return this.attributes.has('disabled');
  }

  set disabled(value: boolean) {
    if (value) this.attributes.set('disabled', '');
    else this.attributes.delete('disabled');
  }

  get firstChild() {
    return this.childNodes[0] ?? null;
  }

  get nextSibling(): DomNode | null {
    if (!this.parentNode) return null;
    const index = this.parentNode.childNodes.indexOf(this);
    return this.parentNode.childNodes[index + 1] ?? null;
  }

  appendChild(child: DomNode) {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    child.ownerDocument = this.ownerDocument;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(child: DomNode, ref: DomNode | null) {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    child.ownerDocument = this.ownerDocument;
    const index = ref ? this.childNodes.indexOf(ref) : -1;
    this.childNodes.splice(index < 0 ? this.childNodes.length : index, 0, child);
    return child;
  }

  removeChild(child: DomNode) {
    const index = this.childNodes.indexOf(child);
    if (index >= 0) this.childNodes.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  contains(node: DomNode | null) {
    let current = node;
    while (current) {
      if (current === this) return true;
      current = current.parentNode;
    }
    return false;
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
    if (name === 'class') this.classValue = String(value);
  }

  getAttribute(name: string) {
    return this.attributes.has(name) ? (this.attributes.get(name) ?? '') : null;
  }

  hasAttribute(name: string) {
    return this.attributes.has(name);
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
    if (name === 'class') this.classValue = '';
  }

  set textContent(value: string) {
    this.textValue = String(value);
    this.childNodes = [];
  }

  get textContent() {
    if (this.nodeType === 3) return this.textValue;
    if (this.childNodes.length === 0) return this.textValue;
    return this.childNodes.map(child => child.textContent).join('');
  }

  addEventListener(type: string, fn: Listener) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener) {
    this.listeners.get(type)?.delete(fn);
  }

  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  blur() {
    if (this.ownerDocument?.activeElement === this) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
  }

  emit(type: string, init: { key?: string; shiftKey?: boolean } = {}) {
    const path: DomNode[] = [];
    let cursor: DomNode | null = this;
    while (cursor) {
      path.push(cursor);
      cursor = cursor.parentNode;
    }
    const event: DispatchEvent = {
      type,
      key: init.key ?? '',
      shiftKey: Boolean(init.shiftKey),
      target: this,
      currentTarget: null,
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      button: 0,
      clientX: 0,
      clientY: 0,
      timeStamp: Date.now(),
      isTrusted: true,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.bubbles = false;
      },
    };
    for (const node of path) {
      event.currentTarget = node;
      const fns = [...(node.listeners.get(type) ?? [])];
      for (const fn of fns) fn(event);
      if (!event.bubbles) break;
    }
  }

  click() {
    const path: DomNode[] = [];
    let cursor: DomNode | null = this;
    while (cursor) {
      path.push(cursor);
      cursor = cursor.parentNode;
    }
    const event: DispatchEvent = {
      type: 'click',
      key: '',
      shiftKey: false,
      target: this,
      currentTarget: null,
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      button: 0,
      clientX: 0,
      clientY: 0,
      timeStamp: Date.now(),
      isTrusted: true,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.bubbles = false;
      },
    };
    for (const node of path) {
      event.currentTarget = node;
      const fns = [...(node.listeners.get('click') ?? [])];
      for (const fn of fns) fn(event);
      if (!event.bubbles) break;
    }
  }

  querySelector(selector: string): DomNode | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): DomNode[] {
    const parts = selector.split(',').map(part => part.trim()).filter(Boolean);
    const out: DomNode[] = [];
    const walk = (node: DomNode) => {
      if (node.nodeType === 1 && parts.some(part => matches(node, part))) out.push(node);
      node.childNodes.forEach(walk);
    };
    this.childNodes.forEach(walk);
    return out;
  }
}

class DomDocument extends DomNode {
  body: DomNode;
  documentElement: DomNode;
  activeElement: DomNode | null = null;
  defaultView: Record<string, unknown>;

  constructor() {
    super(9, '#document');
    this.ownerDocument = this;
    this.documentElement = new DomNode(1, 'HTML');
    this.documentElement.ownerDocument = this;
    this.body = new DomNode(1, 'BODY');
    this.body.ownerDocument = this;
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
    this.defaultView = {};
  }

  createElement(name: string) {
    const node = new DomNode(1, name.toUpperCase());
    node.ownerDocument = this;
    return node;
  }

  createElementNS(_namespace: string, name: string) {
    return this.createElement(name);
  }

  createTextNode(text: string) {
    const node = new DomNode(3, '#text');
    node.ownerDocument = this;
    node.textContent = text;
    return node;
  }

  getElementById(id: string) {
    return this.querySelector(`[id="${id}"]`);
  }

  querySelector(selector: string) {
    return this.documentElement.querySelector(selector);
  }

  querySelectorAll(selector: string) {
    return this.documentElement.querySelectorAll(selector);
  }
}

function matches(node: DomNode, selector: string): boolean {
  let rest = selector.trim();
  if (!rest || node.nodeType !== 1) return false;
  const tag = /^[a-z]+/i.exec(rest);
  if (tag && !rest.startsWith('[')) {
    if (node.nodeName !== tag[0].toUpperCase()) return false;
    rest = rest.slice(tag[0].length);
  }
  if (!rest) return true;
  while (rest.length > 0) {
    if (rest.startsWith(':not(')) {
      const end = rest.indexOf(')');
      if (end < 0) return false;
      const inner = rest.slice(5, end);
      if (matches(node, inner)) return false;
      rest = rest.slice(end + 1);
      continue;
    }
    const attr = /^\[([^\]=~|^$*]+)(?:([~|^$*]?=)"([^"]*)")?\]/.exec(rest);
    if (attr) {
      const name = attr[1];
      if (!node.hasAttribute(name)) return false;
      if (attr[2] === '=' && node.getAttribute(name) !== attr[3]) return false;
      rest = rest.slice(attr[0].length);
      continue;
    }
    if (rest.startsWith('.')) {
      const cls = /^[^.#[:\s]+/.exec(rest.slice(1));
      if (!cls || !node.className.split(/\s+/).includes(cls[0])) return false;
      rest = rest.slice(1 + cls[0].length);
      continue;
    }
    return false;
  }
  return true;
}

export function installTestDom(): () => void {
  const doc = new DomDocument();
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
    Element: globalThis.Element,
    Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT,
  };
  const view = {
    document: doc,
    HTMLElement: DomNode,
    Element: DomNode,
    Node: DomNode,
    HTMLIFrameElement: class HTMLIFrameElement {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    queueMicrotask: globalThis.queueMicrotask.bind(globalThis),
    requestAnimationFrame: (cb: FrameRequestCallback) => globalThis.setTimeout(() => cb(0), 0),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    addEventListener() {},
    removeEventListener() {},
    navigator: { userAgent: 'node' },
  };
  doc.defaultView = view;
  Object.assign(globalThis, {
    document: doc,
    window: view,
    HTMLElement: DomNode,
    Element: DomNode,
    Node: DomNode,
  });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  return () => {
    Object.assign(globalThis, previous);
  };
}
