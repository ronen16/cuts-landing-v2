// The page's own files in one scope, in the order index.html loads them, as a browser runs them:
// they are plain scripts that use each other's names. Nothing is drawn.
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { transform } from 'esbuild';

const ROOT = new URL('../', import.meta.url);
const read = (name) => readFile(new URL(name, ROOT), 'utf8');

const nothing = () => {};
const element = () => ({ style: {}, appendChild: nothing, setAttribute: nothing });

function emptyBrowser() {
  const page = {
    URLSearchParams, URL, console, setTimeout, clearTimeout, setInterval, clearInterval,
    location: { pathname: '/', search: '', origin: 'https://lp.cuts.co.il' },
    localStorage: { getItem: () => null, setItem: nothing },
    sessionStorage: { getItem: () => null, setItem: nothing },
    document: {
      body: element(), head: element(), documentElement: element(), readyState: 'complete',
      addEventListener: nothing, getElementById: () => null, querySelector: () => null,
      querySelectorAll: () => [], createElement: element,
    },
    addEventListener: nothing,
    React: { memo: (Component) => Component, createElement: nothing, Component: class {} },
    ReactDOM: { createRoot: () => ({ render: nothing }) },
  };
  page.window = page;
  return vm.createContext(page);
}

export async function pageFiles() {
  const html = await read('index.html');
  return [...html.matchAll(/<script[^>]* src="(src\/[^"]+)"/g)].map(([, name]) => name);
}

// `ask` runs one expression in the page's scope.
export async function openPage() {
  const page = emptyBrowser();
  for (const name of await pageFiles()) {
    if (name.endsWith('.jsx')) {
      const { code } = await transform(await read(name), { loader: 'jsx', sourcefile: name });
      vm.runInContext(code, page, { filename: name });
    } else if (/headline|audience/.test(name)) {
      vm.runInContext(await read(name), page, { filename: name });
    }
  }
  return (ask) => vm.runInContext(ask, page);
}
