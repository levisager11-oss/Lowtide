// Hand-drawn icons, as if sketched with a brush on the hut's wall: slightly uneven lines, round ends.
// All on a 32x32 grid. "ink" is a stroke in currentColor, "fill" a solid shape, "soft" a light wash.
import type { ToolId } from "../core/catalog";
import { svg } from "./dom";

const wrap = (body: string, cls = "") =>
  `<svg class="icon ${cls}" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

export const TOOL_ICONS: Record<ToolId, string> = {
  scoop: `
    <path class="soft" d="M13.6 15.2c-4.3-2.1-9.4 1.6-8.7 7.2.4 3.6 4 5.2 7.4 4 4.6-1.8 6.8-6.6 4.8-10.3z"/>
    <path class="ink" d="M13.6 15.2c-4.3-2.1-9.4 1.6-8.7 7.2.4 3.6 4 5.2 7.4 4 4.6-1.8 6.8-6.6 4.8-10.3-1.1-.6-2.3-.9-3.5-.9z"/>
    <path class="ink" d="M16.2 16.3 25.4 6.6"/>
    <path class="ink" d="M22.9 4.4c1.4 1.7 3.1 3.3 4.9 4.6"/>
    <path class="ink" d="M8.6 20.5c1.2-1 2.6-1.6 4-1.7"/>`,
  pour: `
    <path class="soft" d="M6.5 6.8 18.6 4l2.6 11-11.4 3.3z"/>
    <path class="ink" d="M6.5 6.8 18.6 4l2.6 11.1-11.5 3.2z"/>
    <path class="ink" d="M6 6.4c3.7-1.2 9-2.6 13.2-2.9"/>
    <path class="ink" d="M9.7 9.6c2.6-.8 5.6-1.6 8.5-2"/>
    <path class="fill" d="M21.5 17.5a1 1 0 1 1 0 .1zM22.6 20.8a.9.9 0 1 1 0 .1zM21.2 23.5a1 1 0 1 1 0 .1z"/>
    <path class="soft" d="M14 28.5c2.4-3.4 5.5-5 8.2-5.1 2.9 0 5.4 2.3 6.5 5.2z"/>
    <path class="ink" d="M13.4 28.6c2.6-3.6 5.7-5.2 8.7-5.2 3 .1 5.3 2.3 6.6 5.3"/>`,
  pat: `
    <path class="soft" d="M6.6 12.1c-.3-4.2 3.3-7.5 8-7.6 4.6-.2 8.1 2.9 8.1 7 0 3.9-3.6 6.6-8.1 6.7-4.4.1-7.7-2.3-8-6.1z"/>
    <path class="ink" d="M6.6 12.1c-.3-4.2 3.3-7.5 8-7.6 4.6-.2 8.1 2.9 8.1 7 0 3.9-3.6 6.6-8.1 6.7-4.4.1-7.7-2.3-8-6.1z"/>
    <path class="ink" d="M19.6 16.9l5.6 6.6c.9 1.1 2.4 1.1 3 .2.5-.8.2-1.8-.6-2.6l-6-5.5"/>
    <path class="ink" d="M3.6 27.6h12.6M6.4 24.3h5.8"/>`,
  smooth: `
    <path class="soft" d="M4.7 25.3 18.4 13l7.5 8.2-17.4 6.3z"/>
    <path class="ink" d="M4.7 25.3 18.4 13l7.5 8.1-17.3 6.4z"/>
    <path class="ink" d="M18.9 13.8l2.8-4.2"/>
    <path class="ink" d="M20 8.2c1.6-2.7 3.4-4.1 5.6-4.2 1.4.1 2.1 1.3 1.5 2.7-1 2.1-3.3 3.4-6 4.1z"/>`,
  carve: `
    <path class="soft" d="M5.2 26.8 19.6 10.4l2.4 2.1L8.3 28.3z"/>
    <path class="ink" d="M5.2 26.8 19.6 10.4l2.5 2.1L8.4 28.4c-1.2.5-2.6-.2-3.2-1.6z"/>
    <path class="ink" d="M20.8 11.5l2.8-3.2"/>
    <path class="ink" d="M22.6 6.9c.9-1.4 2.5-2.7 3.9-2.9.9 0 1.5.8 1.3 1.6-.4 1.8-1.8 3.3-3.4 4.3z"/>
    <path class="ink" d="M11.2 20.2l3 2.4"/>`,
  level: `
    <path class="soft" d="M3.5 14.3h25.2v6.3H3.5z"/>
    <path class="ink" d="M3.3 14.4c8.3-.3 16.7-.2 25.4-.1l.1 6.3c-8.6.2-17 .1-25.5 0z"/>
    <path class="ink" d="M12.3 16.1c2.4-.2 4.9-.2 7.4 0v2.8c-2.4.2-4.9.2-7.4 0z"/>
    <path class="fill" d="M16.6 17.5a1.2 1 0 1 1 0 .1z"/>
    <path class="ink" d="M3 26.2c3.6-.6 6.6.6 10.1 0 3.6-.6 6.4.5 9.8.1 2.4-.3 4.3-.6 6.3-.2"/>`,
  trench: `
    <path class="ink" d="M24.6 3.6 12.7 19.9"/>
    <path class="soft" d="M8.7 16.5c2.3.2 4.6 1.7 5.9 3.7l-2.8 4.5c-1.6-2.2-4.6-3.6-7.6-3.4z"/>
    <path class="ink" d="M8.7 16.5c2.3.2 4.6 1.7 5.9 3.7l-2.8 4.5c-1.6-2.2-4.6-3.6-7.6-3.4z"/>
    <path class="ink" d="M2.8 28.6c2.2-1.6 3.4-.4 5.6-1.4M17 28.4c2.5.8 4.4-.6 6.9.2 1.7.5 3.4.1 5.1-.7"/>
    <path class="ink" d="M9 29.3c2.4-.3 4.6-.3 7 0" stroke-dasharray="1.5 2.5"/>`,
  wall: `
    <path class="soft" d="M4 12.5h3.8V9h4.3v3.5h4V9h4.3v3.5h4V9H28v18H4z"/>
    <path class="ink" d="M4 27V12.6h3.8V9.1h4.3v3.5h4V9h4.3v3.6h4V9.1h3.8V27z"/>
    <path class="ink" d="M4.4 18.2h23.2M4.4 22.7h23.2M11 12.9v5.1M21.2 12.9v5M15.9 18.4v4.2M8.4 23v3.8M23.4 23v3.8"/>`,
  water: `
    <path class="soft" d="M8.6 12.6h12.6l-1.1 13.1H9.8z"/>
    <path class="ink" d="M8.5 12.6c4.2-.4 8.4-.4 12.8 0l-1.2 13.1c-3.4.4-6.8.4-10.3 0z"/>
    <path class="ink" d="M21 15.6l6.4-4.6M25.7 9.2l3.2 3.6"/>
    <path class="ink" d="M11 12.4c-.4-3.4 1.3-5.5 4-5.6 2.7 0 4.2 2.1 3.9 5.5"/>
    <path class="fill" d="M28.6 16c.7 1.2 1 2 .5 2.5-.5.4-1.2.1-1.3-.6-.1-.6.3-1.2.8-1.9zM26.4 19.4c.6 1 .9 1.7.4 2.2-.5.4-1.1 0-1.1-.6 0-.5.3-1 .7-1.6z"/>`,
  drip: `
    <path class="soft" d="M10.6 28.2c.6-3.4 1.3-5 1.1-7.4 1.8.4 2.2-2.6 1.7-4.4 1.3-.7 1.9-2.3 1.6-3.9 1.5 1.6 1.4 3 1.3 4 1.4.6 1.8 2.2 1.2 4.1 1.1 1.6 1.4 4.3 1.7 7.6z"/>
    <path class="ink" d="M10.5 28.3c.7-3.4 1.4-5.2 1.2-7.5 1.8.3 2.3-2.6 1.7-4.4 1.4-.8 2-2.3 1.6-3.9 1.5 1.6 1.4 3 1.3 4 1.4.7 1.8 2.3 1.2 4.1 1.1 1.6 1.4 4.3 1.8 7.7"/>
    <path class="fill" d="M15.1 3.2c1.1 1.8 1.6 3 .9 3.8-.6.6-1.7.4-2-.4-.3-.9.3-2 1.1-3.4zM15.5 8.1c.7 1.1 1 1.9.6 2.4-.4.4-1.1.2-1.3-.3-.2-.6.2-1.3.7-2.1z"/>
    <path class="ink" d="M5.3 28.6h21.6"/>`,
  rake: `
    <path class="ink" d="M23.5 3.3 15.6 17.2"/>
    <path class="ink" d="M7.1 14.4c4.4 1.4 8.6 3.6 12.6 6.4"/>
    <path class="ink" d="M7.4 14.6 5.6 18.3M10.4 15.6l-1.9 3.7M13.5 17l-2 3.6M16.4 18.6l-2.1 3.5M19.4 20.6l-2.2 3.4"/>
    <path class="ink" d="M3 25.4c4.6 1.8 9.1 3.6 13.8 4.4M6 23.6c3.9 1.6 7.8 3 11.7 3.9" stroke-dasharray="2 2.4"/>`,
  finger: `
    <path class="soft" d="M14.3 16.6V5.8c0-1.4 2.9-1.5 2.9 0v7.4l5.9 1.2c1.9.5 2.8 1.7 2.5 3.6l-1.3 6.4c-.3 1.4-1.4 2.2-2.8 2.2h-5c-1.4 0-2.4-.6-3.2-1.8l-3.6-5.2c-.8-1.3.6-2.6 1.9-1.8z"/>
    <path class="ink" d="M14.3 16.6V5.8c0-1.4 2.9-1.5 2.9 0v7.4l5.9 1.2c1.9.5 2.8 1.7 2.5 3.6l-1.3 6.4c-.3 1.4-1.4 2.2-2.8 2.2h-5c-1.4 0-2.4-.6-3.2-1.8l-3.6-5.2c-.8-1.3.6-2.6 1.9-1.8z"/>
    <path class="ink" d="M2.6 8.6c1.3-2 2.7-2 3.8-.6 1.1 1.4 2.4 1.5 3.5-.3"/>`,
  sieve: `
    <path class="soft" d="M4.6 11.4c0-2.3 5-4.1 11.3-4.1s11.4 1.8 11.4 4.1l-1.2 3.6c-.9 2.2-5.1 3.7-10.2 3.7s-9.3-1.5-10.1-3.7z"/>
    <path class="ink" d="M4.6 11.4c0-2.3 5-4.1 11.3-4.1s11.4 1.8 11.4 4.1-5.1 4.1-11.4 4.1-11.3-1.8-11.3-4.1z"/>
    <path class="ink" d="M4.6 11.6l1.2 3.4c.9 2.2 5.1 3.7 10.2 3.7s9.3-1.5 10.1-3.7l1.2-3.4"/>
    <path class="ink" d="M9.2 10.4l13.4 2.2M8.6 12.6l12.6-3.6M13 9.2l3.8 5.6"/>
    <path class="fill" d="M10.8 22.4a.9.9 0 1 1 0 .1zM15.6 24.6a.9.9 0 1 1 0 .1zM20.2 22.2a.9.9 0 1 1 0 .1zM13 27.6a.8.8 0 1 1 0 .1zM18.4 27.8a.8.8 0 1 1 0 .1z"/>`,
  mold: `
    <path class="soft" d="M7.6 11.6h3.3V8.4h3.3v3.2h3.6V8.4h3.3v3.2h3.3l-1.5 16.2H9.1z"/>
    <path class="ink" d="M9.1 27.8 7.6 11.7h3.3V8.4h3.3v3.3h3.6V8.4h3.3v3.3h3.3l-1.6 16.1c-4.1.4-8 .4-11.7 0z"/>
    <path class="ink" d="M14.2 27.8c-.1-2 .5-3.7 1.9-3.8 1.3 0 2 1.7 1.9 3.8"/>
    <path class="ink" d="M10.3 16.8c3.8-.4 7.6-.4 11.4 0"/>`,
  place: `
    <path class="ink" d="M9.4 29V3.8"/>
    <path class="soft" d="M9.6 4.6c4.3-1.6 8.4 2.2 13.4.5l-1.8 5.7 2.6 4.9c-5 1.9-9.2-2-14.2-.4z"/>
    <path class="ink" d="M9.6 4.6c4.3-1.6 8.4 2.2 13.4.5l-1.8 5.7 2.6 4.9c-5 1.9-9.2-2-14.2-.4"/>
    <path class="ink" d="M4.4 29.1c3.2-1.7 7-1.9 10.4 0"/>`,
  hand: `
    <path class="soft" d="M9.6 18.2V9.1c0-1.6 2.6-1.6 2.6 0v6.4-9.5c0-1.6 2.7-1.6 2.7 0v9.2-8c0-1.6 2.7-1.6 2.7 0v8.4-5.5c0-1.6 2.6-1.6 2.6 0v10.5c0 5.2-3 9-7.6 9-3.3 0-5.3-1.8-7.1-4.8l-2.8-4.9c-.8-1.4 1-2.7 2.2-1.6z"/>
    <path class="ink" d="M9.6 18.2V9.1c0-1.6 2.6-1.6 2.6 0v6.4-9.5c0-1.6 2.7-1.6 2.7 0v9.2-8c0-1.6 2.7-1.6 2.7 0v8.4-5.5c0-1.6 2.6-1.6 2.6 0v10.5c0 5.2-3 9-7.6 9-3.3 0-5.3-1.8-7.1-4.8l-2.8-4.9c-.8-1.4 1-2.7 2.2-1.6z"/>`,
};

export const ICONS = {
  undo: `<path class="ink" d="M10.5 9.2 5.4 14.1l5.3 4.8"/><path class="ink" d="M5.8 14.1c6.3-.4 12.4-.6 16.4 2.2 3.4 2.4 3.2 7.6-.6 9.6-2.1 1.1-4.6 1.2-7 1.1"/>`,
  redo: `<path class="ink" d="M21.5 9.2l5.1 4.9-5.3 4.8"/><path class="ink" d="M26.2 14.1c-6.3-.4-12.4-.6-16.4 2.2-3.4 2.4-3.2 7.6.6 9.6 2.1 1.1 4.6 1.2 7 1.1"/>`,
  pause: `<path class="fill" d="M9.4 7.4c1.6-.3 3.2-.3 4.7 0l.2 17.4c-1.6.3-3.3.3-4.9 0zM18 7.3c1.6-.3 3.2-.2 4.7.1l-.1 17.4c-1.6.3-3.2.3-4.8 0z"/>`,
  play: `<path class="fill" d="M10.2 6.3c6.3 2.7 11.6 6 16 9.7-4.3 3.8-9.6 7-16 9.8-.6-6.5-.6-13 0-19.5z"/>`,
  close: `<path class="ink" d="M8 8.4c5.4 4.9 10.6 10.2 15.8 15.4M23.6 8c-5.1 5.2-10.3 10.5-15.6 15.6" stroke-width="3"/>`,
  back: `<path class="ink" d="M13.2 7.4 5.4 15.8l7.9 8.4" stroke-width="2.8"/><path class="ink" d="M6.2 15.9c6.7-.3 13.3-.3 20.2.1" stroke-width="2.8"/>`,
  shell: `<path class="soft" d="M16 27.4c-2.7 0-4.4-1-4.8-2.4L4.6 14.8C4 10 9.3 5.2 16 5.2s12 4.8 11.4 9.6L20.8 25c-.4 1.4-2.1 2.4-4.8 2.4z"/><path class="ink" d="M16 27.4c-2.7 0-4.4-1-4.8-2.4L4.6 14.8C4 10 9.3 5.2 16 5.2s12 4.8 11.4 9.6L20.8 25c-.4 1.4-2.1 2.4-4.8 2.4z"/><path class="ink" d="M16 26.6V6.2M12.6 26 9.8 6.9M19.4 26l2.8-19.1M10.8 24.2 5.6 11.4M21.2 24.2l5.2-12.8"/>`,
  gear: `<path class="ink" d="M16 4.2v3.4M16 24.4v3.4M4.2 16h3.4M24.4 16h3.4M7.6 7.6l2.4 2.4M22 22l2.4 2.4M7.6 24.4 10 22M22 10l2.4-2.4" stroke-width="3"/><circle class="ink" cx="16" cy="16" r="7.4"/><circle class="ink" cx="16" cy="16" r="2.8"/>`,
  bell: `<path class="soft" d="M7.4 23.4c1.6-2.1 1.9-4.5 2-8 .2-4.5 2.8-7.5 6.6-7.6 3.8 0 6.4 3.1 6.6 7.6.1 3.5.4 5.9 2 8z"/><path class="ink" d="M6.8 23.6c1.7-2.2 2.4-4.6 2.6-8.2.2-4.6 2.8-7.6 6.6-7.6s6.4 3 6.6 7.6c.2 3.6.9 6 2.6 8.2-6.1.7-12.3.7-18.4 0z"/><path class="ink" d="M14 26.2c.5 1.5 3.6 1.5 4 0M16 7.6V4.8"/>`,
  camera: `<path class="ink" d="M4.6 10.4h5.2l2.1-3.3h8.2l2.1 3.3h5.2v14.8H4.6z"/><circle class="ink" cx="16" cy="17.3" r="4.8"/>`,
  share: `<path class="ink" d="M16 20.4V4.8M10.4 10.1 16 4.4l5.6 5.7"/><path class="ink" d="M8.6 15.2H5.8v12.6h20.4V15.2h-2.8"/>`,
  lock: `<path class="ink" d="M7.4 14.6c5.7-.4 11.4-.4 17.2 0l-.4 12.6c-5.4.4-10.8.4-16.4 0z"/><path class="ink" d="M10.8 14.4V10c0-3.3 2.3-5.4 5.2-5.4s5.2 2.1 5.2 5.4v4.4"/><path class="ink" d="M16 19.2v3.6"/>`,
  check: `<path class="ink" d="M5.8 16.8c2.4 2.2 4.4 4.6 6 7.4 3.3-7.1 8-12.8 14.4-17.6" stroke-width="3.2"/>`,
  wave: `<path class="ink" d="M3 19.6c3.5-4.7 7.6-4.8 10.6-.8 1.8 2.3 4.8 2.6 6.6.6-2.6-.5-3.6-3.6-1.6-5.8 2.7-3 7.7-1.6 9.6 2.8"/><path class="ink" d="M3.4 25.6c3.6-2.2 6.4.6 9.6 0 3.4-.7 5-2.4 8.8-1 2.6 1 4.6.8 7-.6"/>`,
  sun: `<circle class="soft" cx="16" cy="16" r="6.4"/><circle class="ink" cx="16" cy="16" r="6.2"/><path class="ink" d="M16 3.4v3.4M16 25.2v3.4M3.4 16h3.4M25.2 16h3.4M7.1 7.1l2.4 2.4M22.5 22.5l2.4 2.4M7.1 24.9l2.4-2.4M22.5 9.5l2.4-2.4"/>`,
  moon: `<path class="soft" d="M20.6 4.8c-6.4.4-11.4 5.7-11.2 12 .2 6.3 5.6 11.2 12 10.8 2.4-.2 4.5-1 6.2-2.4-6.4-.3-10.6-5.4-10.4-11 .1-3.7 1.5-7.1 3.4-9.4z"/><path class="ink" d="M20.6 4.8c-6.4.4-11.4 5.7-11.2 12 .2 6.3 5.6 11.2 12 10.8 2.4-.2 4.5-1 6.2-2.4-6.4-.3-10.6-5.4-10.4-11 .1-3.7 1.5-7.1 3.4-9.4z"/>`,
  trash: `<path class="ink" d="M5.6 9h20.8M12.4 8.6V5.4h7.2v3.2M8.2 9.4l1.4 18c4.3.4 8.6.4 12.8 0l1.4-18M13.2 13.4l.4 10M18.8 13.4l-.4 10"/>`,
  rotate: `<path class="ink" d="M24.6 12.6c-1.8-4.4-6.4-6.8-11-5.6-4.8 1.2-7.6 6-6.4 10.8 1.2 4.8 6 7.6 10.8 6.4 2.4-.6 4.4-2.2 5.6-4.4"/><path class="ink" d="M25.6 5.6l-.8 7.4-7.2-1.4"/>`,
  book: `<path class="soft" d="M16 8.4c-3.6-2.2-7.4-2.6-11.4-1.6v18.4c4-1 7.8-.6 11.4 1.6 3.6-2.2 7.4-2.6 11.4-1.6V6.8c-4-1-7.8-.6-11.4 1.6z"/><path class="ink" d="M16 8.4c-3.6-2.2-7.4-2.6-11.4-1.6v18.4c4-1 7.8-.6 11.4 1.6 3.6-2.2 7.4-2.6 11.4-1.6V6.8c-4-1-7.8-.6-11.4 1.6zM16 8.6v18.2"/><path class="ink" d="M7.8 11.4c1.9-.3 3.8 0 5.6.8M7.8 15.4c1.9-.3 3.8 0 5.6.8"/>`,
  frame: `<path class="ink" d="M4.4 6.4c7.8-.4 15.6-.4 23.4 0l-.4 19.4c-7.6.4-15.2.4-22.8 0z"/><path class="ink" d="M5.6 22.4l6.4-7.6 4.8 5 3.6-3.4 6.4 6.2"/><circle class="fill" cx="21.4" cy="11.4" r="2.2"/>`,
  hut: `<path class="soft" d="M6.6 14.4h18.8v13H6.6z"/><path class="ink" d="M3.4 15.4 16 4.8l12.6 10.6"/><path class="ink" d="M6.6 13v14.6h18.8V13M13.2 27.4v-7.2h5.6v7.2"/><path class="ink" d="M8.6 17.8h3M20.4 17.8h3"/>`,
  bottle: `<path class="soft" d="M13.4 4.6h5.2v4.6c3 1.4 4.6 3.8 4.6 7.2v9.8c0 1.2-.8 1.8-2 1.8H10.8c-1.2 0-2-.6-2-1.8v-9.8c0-3.4 1.6-5.8 4.6-7.2z"/><path class="ink" d="M13.4 4.6h5.2v4.6c3 1.4 4.6 3.8 4.6 7.2v9.8c0 1.2-.8 1.8-2 1.8H10.8c-1.2 0-2-.6-2-1.8v-9.8c0-3.4 1.6-5.8 4.6-7.2zM13 3.4h6"/><path class="ink" d="M12.4 16.8c2.4-.6 4.8-.6 7.2 0M12.6 20.4c2-.4 4.8-.4 6.8 0"/>`,
  box: `<path class="soft" d="M4.8 12.6h22.4v14.2H4.8z"/><path class="ink" d="M4.6 12.4h22.8v14.6H4.6zM3.6 7.4h24.8v5H3.6z"/><path class="ink" d="M12.6 17h6.8"/>`,
  chest: `<path class="soft" d="M4.8 14h22.4v12.6H4.8z"/><path class="ink" d="M4.6 14c0-5 4.8-8 11.4-8s11.4 3 11.4 8v12.8H4.6zM4.6 14h22.8"/><path class="ink" d="M14 13.6h4v5h-4z"/>`,
  speaker: `<path class="soft" d="M5 12.4h5l7-6v19.2l-7-6H5z"/><path class="ink" d="M5 12.4h5l7-6v19.2l-7-6H5z"/><path class="ink" d="M21 11.4c1.6 2.8 1.6 6.4 0 9.2M24.6 8.6c3 4.4 3 10.4 0 14.8"/>`,
  music: `<path class="ink" d="M12.4 23.4V7.4l13-2.6v15.8"/><ellipse class="fill" cx="9.6" cy="23.6" rx="3.4" ry="2.6"/><ellipse class="fill" cx="22.6" cy="20.8" rx="3.4" ry="2.6"/>`,
  phone: `<path class="ink" d="M10.8 4.6h10.4v22.8H10.8z"/><path class="ink" d="M14.6 24.2h2.8M5.6 11c-1.4 3.4-1.4 6.6 0 10M26.4 11c1.4 3.4 1.4 6.6 0 10"/>`,
  globe: `<circle class="ink" cx="16" cy="16" r="11"/><path class="ink" d="M5.4 13h21.2M5.4 19.2h21.2M16 5.2c-3.6 3.4-4.6 7.2-4.6 10.8s1 7.4 4.6 10.8c3.6-3.4 4.6-7.2 4.6-10.8s-1-7.4-4.6-10.8z"/>`,
  battery: `<path class="soft" d="M5 10.8h17.6c1 0 1.8.8 1.8 1.8v6.8c0 1-.8 1.8-1.8 1.8H5c-1 0-1.8-.8-1.8-1.8v-6.8c0-1 .8-1.8 1.8-1.8z"/><path class="ink" d="M5 10.7h17.7c1 .1 1.7.9 1.7 1.9v6.7c0 1-.7 1.8-1.7 1.9H4.9c-1-.1-1.7-.9-1.7-1.9v-6.7c0-1 .8-1.8 1.8-1.9z"/><path class="ink" d="M26.3 14c1.3.1 2.1.8 2.1 2s-.8 1.9-2.1 2"/><path class="fill" d="M6.4 13.6h7.2v4.8H6.4z"/>`,
  eye: `<path class="ink" d="M3.6 16.2c3.4-5.4 7.6-8.2 12.4-8.2s9 2.8 12.4 8.2c-3.4 5.2-7.6 7.8-12.4 7.8s-9-2.6-12.4-7.8z"/><circle class="fill" cx="16" cy="16" r="3.6"/>`,
  infinity: `<path class="ink" d="M16 16c-2.8-3.8-5-5.6-7.6-5.6-3 0-5 2.4-5 5.4s2 5.4 5 5.4c2.6 0 4.8-1.6 7.6-5.2zm0 0c2.8 3.6 5 5.2 7.6 5.2 3 0 5-2.4 5-5.4s-2-5.4-5-5.4c-2.6 0-4.8 1.8-7.6 5.6z" stroke-width="2.8"/>`,
  flag: TOOL_ICONS.place,
  crab: `<path class="soft" d="M8.8 18.6c0-4.2 3.2-6.6 7.2-6.6s7.2 2.4 7.2 6.6c0 2.6-3.2 4-7.2 4s-7.2-1.4-7.2-4z"/><path class="ink" d="M8.8 18.6c0-4.2 3.2-6.6 7.2-6.6s7.2 2.4 7.2 6.6c0 2.6-3.2 4-7.2 4s-7.2-1.4-7.2-4z"/><path class="ink" d="M13.2 12.6l-1-3.2M18.8 12.6l1-3.2"/><circle class="fill" cx="12" cy="8.6" r="1.4"/><circle class="fill" cx="20" cy="8.6" r="1.4"/><path class="ink" d="M8.8 16.2c-2.6-.6-4.6-2.8-4.4-5.6 1.6.6 2.4 1.6 2.6 2.8.8-1.6 2.4-2 3.6-1.6M23.2 16.2c2.6-.6 4.6-2.8 4.4-5.6-1.6.6-2.4 1.6-2.6 2.8-.8-1.6-2.4-2-3.6-1.6M9.6 21l-3 2.8M11.6 22.4l-1.8 3.4M22.4 21l3 2.8M20.4 22.4l1.8 3.4"/>`,
  more: `<circle class="fill" cx="7.6" cy="16" r="2.4"/><circle class="fill" cx="16" cy="16.4" r="2.4"/><circle class="fill" cx="24.4" cy="15.8" r="2.4"/>`,
  minus: `<path class="ink" d="M7 16.2c6-.4 12-.4 18 0" stroke-width="3"/>`,
  plus: `<path class="ink" d="M7 16.2c6-.4 12-.4 18 0M16 7c.4 6 .4 12 0 18" stroke-width="3"/>`,
  arrow: `<path class="ink" d="M5 16.2c7-.4 14.2-.4 21.4 0M19.4 9.2l7.2 7-7.2 7" stroke-width="2.8"/>`,
  star: `<path class="ink" d="M16 4.6l3.4 7.4 8 .8-6 5.4 1.8 7.8-7.2-4.2-7 4.2 1.6-7.8-6-5.4 8-.8z"/>`,
  report: `<path class="ink" d="M8 28.4V4.6M8.4 5.6c5.4-2.2 9 2 15.6-.2l-.8 11c-6.4 2-10-2.2-14.8 0"/>`,
  remix: `<path class="ink" d="M4.6 10.4h5.6c5.6 0 6.2 11.4 12 11.4h5"/><path class="ink" d="M4.6 21.8h5.6c2.4 0 3.6-1.8 4.6-4M17.2 14c1-2 2.4-3.6 5-3.6h5"/><path class="ink" d="M24.2 7.2l3.4 3.2-3.4 3.2M24.2 18.6l3.4 3.2-3.4 3.2"/>`,
  save: `<path class="ink" d="M5.4 5.4h17l4.2 4.2v17H5.4z"/><path class="ink" d="M10 5.8v6.4h10.6V5.8M9.4 26.4v-8.6h13.2v8.6"/>`,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName | ToolId, cls = ""): SVGSVGElement {
  const body = (ICONS as Record<string, string>)[name] ?? TOOL_ICONS[name as ToolId] ?? "";
  return svg(wrap(body), cls);
}

/** A star burnt into wood: a scorched outline when not earned, deep char with an ember rim when earned. */
export function burntStar(lit: boolean, cls = ""): SVGSVGElement {
  const p = "M16 3.2l3.7 8.1 8.8.9-6.6 5.9 1.9 8.7L16 22.2l-7.8 4.6 1.9-8.7-6.6-5.9 8.8-.9z";
  return svg(
    `<svg class="star ${lit ? "is-lit" : ""} ${cls}" viewBox="0 0 32 32">
      <path class="unlit" d="${p}" fill="rgba(60,30,10,.14)" stroke="rgba(60,30,10,.45)" stroke-width="1.2" stroke-dasharray="2 1.6" stroke-linejoin="round"/>
      <g class="lit">
        <path d="${p}" fill="url(#lt-char)" filter="url(#lt-scorch)"/>
        <path d="${p}" fill="none" stroke="rgba(255,150,60,.55)" stroke-width=".9" stroke-linejoin="round" transform="translate(.3 .4)"/>
      </g>
    </svg>`,
  );
}

/** Shared gradients and filters, put on the page once. */
export function installDefs(): void {
  if (document.getElementById("lt-defs")) return;
  const el = svg(`<svg id="lt-defs" width="0" height="0" style="position:absolute;width:0;height:0" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="lt-char" cx="50%" cy="55%" r="55%">
        <stop offset="0" stop-color="#1a0d05"/><stop offset=".55" stop-color="#2e170a"/><stop offset=".85" stop-color="#5a2e12"/><stop offset="1" stop-color="#8a4a1c"/>
      </radialGradient>
      <filter id="lt-scorch" x="-30%" y="-30%" width="160%" height="160%">
        <feMorphology in="SourceAlpha" operator="dilate" radius="1.2" result="d"/>
        <feGaussianBlur in="d" stdDeviation="1.4" result="b"/>
        <feFlood flood-color="#6b3a16" flood-opacity=".55"/>
        <feComposite in2="b" operator="in" result="halo"/>
        <feMerge><feMergeNode in="halo"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <linearGradient id="lt-brass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff1b8"/><stop offset=".25" stop-color="#e2bd5a"/><stop offset=".6" stop-color="#a87d2a"/><stop offset="1" stop-color="#5e400f"/>
      </linearGradient>
      <radialGradient id="lt-brass-r" cx="35%" cy="30%" r="80%">
        <stop offset="0" stop-color="#fff4c8"/><stop offset=".2" stop-color="#e8c565"/><stop offset=".6" stop-color="#ad822c"/><stop offset="1" stop-color="#5a3c0e"/>
      </radialGradient>
      <linearGradient id="lt-tin" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#5ea595"/><stop offset=".3" stop-color="#a9ddd1"/><stop offset=".55" stop-color="#8fcfc0"/><stop offset="1" stop-color="#3f7f72"/>
      </linearGradient>
      <filter id="lt-rough" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/>
        <feDisplacementMap in="SourceGraphic" scale="1.6"/>
      </filter>
    </defs>
  </svg>`);
  el.removeAttribute("aria-hidden");
  el.setAttribute("aria-hidden", "true");
  document.body.appendChild(el);
}
