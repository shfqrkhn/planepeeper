import type { ImgHTMLAttributes } from "react";

type Props = ImgHTMLAttributes<HTMLImageElement> & {
  unoptimized?: boolean;
  priority?: boolean;
};

/** next/image without an image server. */
export default function Image({ unoptimized, priority, ...props }: Props) {
  void unoptimized;
  void priority;
  return <img alt="" {...props} />;
}
