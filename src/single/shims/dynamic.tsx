import { createElement, lazy, Suspense, type ComponentType } from "react";

/** next/dynamic, for a build where every chunk is already inline. */
export default function dynamic<P extends object>(
  loader: () => Promise<ComponentType<P> | { default: ComponentType<P> }>,
) {
  const Lazy = lazy(async () => {
    const loaded = await loader();
    return "default" in loaded ? loaded : { default: loaded };
  });
  return function Dynamic(props: P) {
    return (
      <Suspense fallback={null}>
        {createElement(Lazy as unknown as ComponentType<P>, props)}
      </Suspense>
    );
  };
}
