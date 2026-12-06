import { m, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

interface Props {
	children: ReactNode;
}

const animations = {
	initial: { opacity: 0, y: 20 },
	animate: { opacity: 1, y: 0 },
	exit: { opacity: 0, y: -20 },
};

export const AnimatedPage = ({ children }: Props) => {
	const reduceMotion = useReducedMotion();
	return (
		<m.div
			variants={reduceMotion ? undefined : animations}
			initial={reduceMotion ? false : "initial"}
			animate={reduceMotion ? false : "animate"}
			exit={reduceMotion ? undefined : "exit"}
			transition={reduceMotion ? { duration: 0 } : { duration: 0.3 }}
		>
			{children}
		</m.div>
	);
};
