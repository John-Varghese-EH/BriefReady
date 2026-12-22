"use client";

import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { type CSSProperties, useRef, useState } from "react";
import { GlassSwitchSurface, type UseGlassSwitchResult } from "./glass";
import { cx, type GlassOptions } from "./types";
import "./controls.css";

export type SwitchProps = Omit<
	BaseSwitch.Root.Props,
	"children" | "render" | "className" | "style" | "onCheckedChange"
> &
	GlassOptions & {
		onCheckedChange?: (
			checked: boolean,
			eventDetails?: BaseSwitch.Root.ChangeEventDetails,
		) => void;
		width?: number;
		height?: number;
		className?: string;
		style?: CSSProperties;
	};

export function Switch({
	checked,
	defaultChecked = false,
	onCheckedChange,
	width,
	height,
	theme,
	lens,
	liquid,
	className,
	style,
	...rootProps
}: SwitchProps) {
	const controls = useRef<UseGlassSwitchResult>(null);
	const [uncontrolled, setUncontrolled] = useState(defaultChecked);
	const current = checked ?? uncontrolled;

	const commit = (
		next: boolean,
		eventDetails?: BaseSwitch.Root.ChangeEventDetails,
	) => {
		if (checked === undefined) setUncontrolled(next);
		onCheckedChange?.(next, eventDetails);
	};

	const trackWidth = width ?? 74;
	const trackHeight = height ?? 28;
	return (
		<BaseSwitch.Root
			{...rootProps}
			checked={current}
			onCheckedChange={(next, eventDetails) => {
				if (controls.current?.consumeDragGuard()) {
					eventDetails.cancel();
					return;
				}
				commit(next, eventDetails);
				controls.current?.flash();
			}}
			className={cx(
				"glass-ui-root glass-ui-switch relative min-h-0 min-w-0 p-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:ring-offset-background after:content-[''] after:absolute after:-inset-2",
				className,
			)}
			style={{ width: trackWidth, height: trackHeight, ...style }}
		>
			<GlassSwitchSurface
				checked={current}
				onCheckedChange={(next) => commit(next)}
				width={width}
				height={height}
				disabled={rootProps.disabled}
				draggable={!rootProps.readOnly}
				lens={lens}
				theme={theme}
				liquid={liquid}
				controlsRef={controls}
			/>
		</BaseSwitch.Root>
	);
}
