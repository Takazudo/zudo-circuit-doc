/** @jsxRuntime automatic */
/** @jsxImportSource @takazudo/zfb/zudo-react */

const PATHS = {
  layers: "M12 3 3 8l9 5 9-5-9-5ZM3 12.5l9 5 9-5M3 17l9 5 9-5",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M4 4l16 16M9.5 5.9A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 3.8-.8",
  ghost: "M12 4a8 8 0 1 0 0 16V4Zm3 .7v0m2.5 1.7v0m1.9 2.6v0m.6 3v0m-.6 3v0m-1.9 2.6v0M15 19.3v0",
  isolate: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9z",
  chevron: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  view: "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3ZM4 7.5l8 4.5 8-4.5M12 12v9",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  explode: "M12 8V2M9 5l3-3 3 3M12 16v6M9 19l3 3 3-3M5 12h14",
  section: "M12 2v20M12 6h8v12h-8M4 6h4M4 6v12h4M15 9l3 3M15 13l3 3",
  flip: "M12 3v18M8 8l-5 4 5 4zM16 8l5 4-5 4z",
  display: "M12 3a9 9 0 1 0 0 18V3ZM12 3a9 9 0 0 1 0 18",
  measure: "M3 16 16 3l5 5L8 21l-5-5ZM7 12l2 2M10 9l3 3M13 6l2 2",
  dimensions: "M3 7v10M21 7v10M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3",
  notes: "M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5",
  image: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  link: "M10 14a4 4 0 0 0 5.7 0l3.2-3.2a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.2-1.2",
  reset: "M4 5v5h5M4.5 10A8 8 0 1 1 4 13.5",
  fullscreen: "M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6",
  exitFullscreen: "M3 9h6V3M21 9h-6V3M3 15h6v6M21 15h-6v6",
  focus: "M11 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM15.5 15.5 21 21M11 8.5v5M8.5 11h5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { readonly name: IconName }) {
  return (
    <svg class="zcd-stage__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
