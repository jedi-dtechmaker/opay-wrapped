// PDF.js uses this API in both the page and its worker; older browsers lack it.
if (typeof (Promise as PromiseConstructor & { withResolvers?: unknown }).withResolvers !== 'function') {
  Object.defineProperty(Promise, 'withResolvers', {
    configurable: true,
    writable: true,
    value: function withResolvers<T>(this: PromiseConstructor) {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new this<T>((fulfill, fail) => { resolve = fulfill; reject = fail; });
      return { promise, resolve, reject };
    },
  });
}
