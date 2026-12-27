import { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";

const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const number = formatter.format;
export const indexLabel = (index) => String(index + 1).padStart(2, "0");

export default function AnimatedNumber({ value }) {
  const reduced = useReducedMotion();
  const count = useMotionValue(reduced ? value : 0);
  const formatted = useTransform(count, number);

  useEffect(() => {
    if (reduced) {
      count.set(value);
      return;
    }
    const animation = animate(count, value, {
      duration: 0.55,
      ease: [0.22, 0.75, 0.28, 1],
    });
    return () => animation.stop();
  }, [count, value, reduced]);

  return (
    <span className="number">
      <span className="number-target">{number(value)}</span>
      <motion.span aria-hidden="true">{formatted}</motion.span>
    </span>
  );
}
