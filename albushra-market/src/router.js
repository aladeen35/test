// Tiny method+path router.
export class Router {
  constructor() {
    this.routes = [];
  }
  on(method, path, handler) {
    const keys = [];
    const re = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$");
    this.routes.push({ method, re, keys, handler });
    return this;
  }
  match(method, pathname) {
    for (const r of this.routes) {
      if (r.method !== method && !(r.method === "GET" && method === "HEAD")) continue;
      const m = r.re.exec(pathname);
      if (m) return { handler: r.handler, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  }
}
